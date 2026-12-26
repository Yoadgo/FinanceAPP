/* ================================================================
   MARKET — מחירים, שינוי יומי, היסטוריה ושער דולר–שקל.

   המקור: הגיליון "FinanceAPP — מחירים" (נוסחאות GOOGLEFINANCE),
   מפורסם לאינטרנט כ-CSV. אין Apps Script ואין שרת.
   הדפדפן מושך אותו, ושומר את התוצאה ב-Firestore:
     market/latest           — מחיר ושינוי יומי לכל נייר + שער
     market/px_{SYM}_{YEAR}   — סגירות יומיות
     market/fx_{YEAR}         — שער יומי
   כך המשתמש השני לא מושך שוב, ויש מחיר (עם התאריך שלו) גם כשהגיליון
   לא זמין. כל מחיר נושא את התאריך שלו (חוק UX 3).
   ================================================================ */
import { PRICES_URL, PRICES_RANGE, HISTORY_URL, CLOSES_URL, SYMBOL_HISTORY_URL, SPLITS_URLS, CANDLES_URL } from '../config.js';
import * as store from './store.js';
import { parseCsv } from '../ingest/csv.js';
import { parsePricesSheet } from '../engines/pricesSheet.js';
import { parseCandles } from '../engines/candles.js';
import { docsFromHistory } from '../engines/series.js';
import { mergeFxDocs, fxFromLatest, fxHoleStart, parseFrankfurter } from '../engines/fx.js';
import { todayIso } from './format.js';
import { usSession } from '../engines/marketHours.js';
import { closeTarget, expectedTradeDate, closesFrom, mergeCloses, mergeHistoryDocs, planFill, symbolsToBackfill, addHistoryToYears } from '../engines/closes.js';

/* כמה זמן תמונת המחירים נחשבת עדכנית. בשעות המסחר live.js מבקש 5
   דקות; מחוצה להן 6 שעות (אין מה לרענן). */
const FRESH_MIN_DEFAULT = 360;

async function fetchSheet(latestOnly) {
  if (!PRICES_URL) throw new Error('כתובת גיליון המחירים עוד לא הוגדרה');
  /* המחיר העדכני — מהטאב החי (נוסחאות). ההיסטוריה — מהטאב הקבוע (ר' config). */
  const url = latestOnly ? `${PRICES_URL}${PRICES_URL.includes('?') ? '&' : '?'}range=${PRICES_RANGE}&cb=${Date.now()}` : (HISTORY_URL || PRICES_URL);
  const res = await fetch(url, { redirect: 'follow', cache: 'no-store' });
  if (!res.ok) throw new Error(`גיליון המחירים החזיר ${res.status}`);
  return parsePricesSheet(parseCsv(await res.text()));
}

/* גוגל שומרת עותק של ה-CSV המפורסם לכל כתובת בנפרד, ויכולה להגיש עותק
   בן שבועיים (22.12.2026: מחירי 10.12 הוצגו כמחירי היום). שלוש הגנות:
   cb= משתנה בכל בקשה; בדיקת זמן העסקה שבגיליון; ועד שני ניסיונות נוספים,
   כי הבקשה הראשונה מעירה את הגיליון והבאה אחריה כבר עדכנית. */
const RETRY_MS = 3000;
async function fetchLatest(expected) {
  let best = null;
  for (let i = 0; i < 3; i++) {
    if (i) await new Promise(r => setTimeout(r, RETRY_MS));
    const p = await fetchSheet(true);
    if (!Object.keys(p.latest).length) { best = best || p; continue; }
    if (p.tradeAt && (!best || !best.tradeAt || p.tradeAt.date >= best.tradeAt.date)) best = p;
    else best = best || p;
    if (p.tradeAt && p.tradeAt.date >= expected) break;
  }
  return best;
}

/* המחירים האחרונים. מרענן אם ישן, ולא נכשל בגלל זה: אם הגיליון לא
   עונה — מוחזר המחיר האחרון הידוע + הסיבה. */
export async function latest({ maxAgeMin = FRESH_MIN_DEFAULT } = {}) {
  const cached = await store.get('market', 'latest');
  const age = cached && cached.fetchedAt ? (Date.now() - Date.parse(cached.fetchedAt)) / 60000 : Infinity;
  /* תמונה בלי זמן עסקה (מלפני 22.12.2026) — אי אפשר לדעת של מתי היא. תמונה
     שמפגרת אחרי יום המסחר — מנסים שוב אחרי 5 דקות, לא אחרי 6 שעות. */
  const limit = !cached || !cached.tradeAt ? 0 : cached.behind ? Math.min(5, maxAgeMin) : maxAgeMin;
  if (!PRICES_URL || age < limit) return { data: cached, refreshError: PRICES_URL ? null : 'גיליון המחירים עוד לא מחובר' };
  try {
    const expected = expectedTradeDate();
    const p = await fetchLatest(expected);
    if (!Object.keys(p.latest).length) throw new Error(p.problems[0] || 'גיליון המחירים ריק');
    /* גוגל מחזירה לפעמים "מתבצעת טעינה..." בתא זמן העסקה (שרתים שונים, נמדד
       22.12). אם התמונה השמורה עדיין של היום הנכון — נשארים איתה. אחרת מציגים
       את המחירים בלי תאריך ועם הערה. בשני המקרים לא שומרים כלום. */
    if (!p.tradeAt) {
      const good = cached && cached.tradeAt && cached.tradeAt.date >= expected && (usSession() !== 'open' || age < 30);
      if (good) return { data: cached, refreshError: null, problems: p.problems };
      const prices = {};
      Object.entries(p.latest).forEach(([s, v]) => { prices[s] = { ...v, asOf: '' }; });
      return { data: { ...(cached || {}), asOf: '', prices, fetchedAt: new Date().toISOString() }, refreshError: 'הגיליון לא אמר של מתי המחירים', problems: p.problems };
    }
    if (cached && cached.tradeAt && p.tradeAt.date < cached.tradeAt.date) throw new Error('גוגל החזירה עותק ישן של הגיליון');
    /* asOf = יום המסחר שהמחיר ממנו, לא יום המשיכה */
    const asOf = p.tradeAt.date, behind = asOf < expected;
    const prices = {};
    /* נייר שעדיין "נטען" בתמונה הזו שומר את המחיר הקודם שלו, עם התאריך הקודם */
    if (cached && cached.tradeAt) Object.entries(cached.prices || {}).forEach(([s, v]) => { prices[s] = v; });
    Object.entries(p.latest).forEach(([s, v]) => { prices[s] = { ...v, asOf }; });
    const data = { asOf, tradeAt: p.tradeAt, behind, prices, fx: p.fx.USDILS ? { USDILS: { rate: p.fx.USDILS.rate, asOf: behind ? asOf : todayIso() } } : {}, fetchedAt: new Date().toISOString(),
      closesFor: (cached && cached.closesFor) || '', fxFor: (cached && cached.fxFor) || '' };
    await store.put('market', 'latest', data, { isNew: !cached });
    try { await recordDailyCloses(data); } catch (e) { /* לא קריטי: ננסה ברענון הבא */ }
    try { await recordDailyFx(data); } catch (e) { /* כנ"ל */ }
    return { data, refreshError: null, problems: p.problems };
  } catch (e) {
    return { data: cached, refreshError: e.message || String(e) };
  }
}

/* סגירה יומית — פעם ביום לכל היותר (הסימן closesFor ב-market/latest).
   כ-35 קריאות וכתיבות ביום, מתוך 50,000/20,000. */
export async function recordDailyCloses(data, now = new Date()) {
  const target = closeTarget(data.tradeAt, now);
  if (!target) return { written: 0, skipped: true };
  const key = `${target.date}|${target.mode}`;
  if (data.closesFor === key) return { written: 0, skipped: true };
  /* מחיר שנשאר מתמונה קודמת הוא לא הסגירה של היום הזה */
  const closes = closesFrom(Object.fromEntries(Object.entries(data.prices).filter(([, v]) => v.asOf === data.asOf)), target);
  const ids = [...new Set(closes.map(c => `px_${c.sym}_${c.date.slice(0, 4)}`))];
  const docs = await Promise.all(ids.map(id => store.get('market', id)));
  const existing = {};
  docs.forEach((d, i) => { if (d) existing[ids[i]] = d; });
  const changed = mergeCloses(existing, closes);
  if (changed.length) await store.putMany('market', changed);
  await store.patch('market', 'latest', { closesFor: key });
  data.closesFor = key;
  return { written: changed.length, target };
}

/* שער דולר–שקל יומי — פעם ביום לכל היותר (הסימן fxFor ב-market/latest).
   באג 19.12.2026: עד היום נרשמו רק סגירות ניירות, והשערים נעצרו בצילום
   של 29.9 — הפקדה מ-14.12 עצרה את הגרף. שער קיים לא נדרס. */
export async function recordDailyFx(data) {
  const rows = fxFromLatest(data, data.asOf);
  if (data.behind || !rows.length || data.fxFor === rows[0].date) return { written: 0, skipped: true };
  const id = `fx_${rows[0].date.slice(0, 4)}`;
  const old = await store.get('market', id);
  const changed = mergeFxDocs(old ? { [id]: old } : {}, rows, 'existing');
  if (changed.length) await store.putMany('market', changed);
  await store.patch('market', 'latest', { fxFor: rows[0].date });
  data.fxFor = rows[0].date;
  return { written: changed.length };
}

/* השלמת חורים בשערים משערי הייחוס של הבנק האירופי (frankfurter.dev:
   חינם, בלי מפתח, CORS פתוח, מטמון יום). בקשה אחת מתחילת החור הראשון
   עד היום. רק ימים בלי שער מקבלים — שער מהגיליון או מהיומי מנצח. */
export const FX_FILL_URL = 'https://api.frankfurter.dev/v1';
export async function fillFxGaps(fxDocs, today = todayIso()) {
  const existing = {}, dates = [];
  (fxDocs || []).forEach(d => {
    existing[d.id] = d;
    Object.keys(d.rates || {}).forEach(mmdd => dates.push(`${d.year}-${mmdd}`));
  });
  const from = fxHoleStart(dates, today);
  if (!from) return { written: 0, from: null };
  const res = await fetch(`${FX_FILL_URL}/${from}..${today}?base=USD&symbols=ILS`);
  if (!res.ok) throw new Error(`שירות השערים החזיר ${res.status}`);
  const rows = parseFrankfurter(await res.json());
  const changed = mergeFxDocs(existing, rows, 'existing');
  if (changed.length) await store.putMany('market', changed);
  return { written: changed.length, from, rates: rows.length };
}

/* השלמת סגירות מקובץ הלילה, והיסטוריה מלאה לנייר חדש. docs = כל אוסף
   market. בינואר בודקים גם את השנה הקודמת. קובץ שעוד לא קיים (404) = אין
   מה להשלים. */
async function repoJson(url) {
  const res = await fetch(url);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`קובץ הסגירות החזיר ${res.status}`);
  return res.json();
}
export async function fillPriceGaps(docs, today = todayIso()) {
  const existing = {};
  (docs || []).forEach(d => { existing[d.id] = d; });
  const year = Number(today.slice(0, 4)), years = today.slice(5, 7) === '01' ? [year - 1, year] : [year];
  const byYear = {};
  for (const y of years) { const f = await repoJson(CLOSES_URL(y)); if (f) byYear[y] = f; }
  let histError = null;
  try {
    for (const s of symbolsToBackfill(docs, await repoJson(SYMBOL_HISTORY_URL('index')))) addHistoryToYears(byYear, s, await repoJson(SYMBOL_HISTORY_URL(s)));
  } catch (e) { histError = e; }                            // הסגירות היומיות נרשמות גם אם ההיסטוריה נכשלה
  let added = 0, fixed = 0;
  for (const file of Object.values(byYear)) {
    const plan = planFill(existing, file);
    if (plan.create.length) await store.putMany('market', plan.create);
    if (plan.update.length) await store.patchMany('market', plan.update);
    added += plan.added; fixed += plan.fixed.length;
  }
  if (histError && !added && !fixed) throw histError;
  return { written: added + fixed, added, fixed };
}

/* הנרות: כ-500KB, נמשכים פעם אחת לטעינה ורק כשהיומן נפתח. לא נשמרים במסד.
   לפעמים הפרסום מחזיר "בטעינה" לחלק מהניירות, ולכן אוספים משלושה ניסיונות. */
let candlesJob = null;
export function candles() {
  return candlesJob || (candlesJob = (async () => {
    let out = {}, most = 0;
    for (let i = 0; CANDLES_URL && i < 3; i++) {
      if (i) await new Promise(r => setTimeout(r, RETRY_MS));
      try {
        const res = await fetch(`${CANDLES_URL}&cb=${Date.now()}`, { cache: 'no-store' });
        if (!res.ok) continue;
        const rows = parseCsv(await res.text());
        out = { ...out, ...parseCandles(rows) };
        most = Math.max(most, (rows[0] || []).slice(2).filter(s => s && s !== 'USDILS').length);
        if (most && Object.keys(out).length >= most) break;
      } catch (e) { /* הגרף נשאר קו סגירות, ואומר את זה */ }
    }
    if (!Object.keys(out).length) candlesJob = null;                   // הפתיחה הבאה של היומן תנסה שוב
    return out;
  })());
}

/* רשימת הפיצולים בשוק (engines/splits.js). שני המקורות נכשלו → שגיאה, ולא
   רשימה ריקה: בלי הרשימה כמויות ושווי של העבר היו משתנים בשקט. */
export async function marketSplits() {
  let err = null;
  for (const url of SPLITS_URLS) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`רשימת הפיצולים החזירה ${res.status}`);
      return await res.json();
    } catch (e) { err = e; }
  }
  throw err;
}

/* משיכת כל ההיסטוריה (כ-1.5MB) וכתיבתה למסד. פעם אחת במיגרציה, ואחר
   כך לפי לחיצה ("רענון היסטוריה"). */
export async function refreshHistory({ onProgress } = {}) {
  const p = await fetchSheet(false);
  if (!Object.keys(p.history).length) throw new Error(p.problems[0] || 'בגיליון לא נמצאה היסטוריה (אולי שוב "Loading..." — מלכודת 14 ב-CLAUDE.md)');
  let fxRows = [];
  const px = [];
  Object.entries(p.history).forEach(([sym, rows]) => {
    if (sym === 'USDILS') fxRows = rows.map(([date, rate]) => ({ date, rate }));
    else px.push(...docsFromHistory(sym, rows));
  });
  /* לא לדרוס סגירות ושערים שנרשמו כאן אחרי הצילום */
  const existing = {};
  (await store.list('market')).forEach(d => { if (/^(px_|fx_\d{4}$)/.test(d.id)) existing[d.id] = d; });
  const items = [...mergeFxDocs(existing, fxRows, 'fresh'), ...mergeHistoryDocs(existing, px)];
  await store.putMany('market', items, { onProgress });
  return { symbols: Object.keys(p.history).length, docs: items.length, problems: p.problems };
}
