/* ================================================================
   SERIES — סדרות זמן לגרפים. טהור, נבדק ב-node.

   שלוש סדרות בגרף הראשי של עולם ההשקעות (אפיון, "ביצועים מול מדד"):
     1. שווי התיק   — שווי שוק של האחזקות + מזומן בתיק (שקלים ודולרים), לפי יום.
     2. ההון שהושקע — סכום ההפקדות, כל אחת בשער הדולר של היום שלה.
     3. אותו כסף במדד — אותן הפקדות, באותם ימים, כאילו נקנה בהן IVV.
   הפער בין 1 ל-3 הוא התשובה לשאלה "האם הבחירות שלי הכו את המדד".

   מחירים ב-Firestore: market/px_{SYM}_{YEAR} = { symbol, year, closes: { 'MM-DD': close } }
   ================================================================ */
import { PortfolioEngine } from './fifo.js';
import { splitEvents } from './splits.js';
import { movedQty } from './transfers.js';

const DAY = 86400000;

/* מסמכי מחיר → { SYM: [{ date, close }] } ממוין. */
export function historyFromDocs(docs) {
  const out = {};
  (docs || []).forEach(d => {
    if (!d || !d.symbol || !d.closes) return;
    const sym = String(d.symbol).toUpperCase();
    Object.entries(d.closes).forEach(([mmdd, c]) => {
      if (isFinite(c) && c > 0) (out[sym] = out[sym] || []).push({ date: `${d.year}-${mmdd}`, close: Number(c) });
    });
  });
  Object.values(out).forEach(a => a.sort((x, y) => (x.date < y.date ? -1 : 1)));
  return out;
}

/* סדרה ← מסמכי שנה (לכתיבה אחרי משיכה מגיליון המחירים). */
export function docsFromHistory(symbol, rows) {
  const by = {};
  (rows || []).forEach(([date, close]) => {
    const y = String(date).slice(0, 4);
    (by[y] = by[y] || { symbol: String(symbol).toUpperCase(), year: Number(y), closes: {} }).closes[String(date).slice(5, 10)] = Number(close);
  });
  return Object.values(by).map(d => ({ id: `px_${d.symbol}_${d.year}`, data: d }));
}

/* הסגירה האחרונה ביום date או לפניו. */
export function closeAt(rows, date) {
  let lo = 0, hi = rows.length - 1, best = null;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (rows[mid].date <= date) { best = rows[mid].close; lo = mid + 1; } else hi = mid - 1; }
  return best;
}

const isoDay = t => new Date(t).toISOString().slice(0, 10);

/* מניות שעברו מתיק לתיק, לפי השווי שלהן באותו יום. כשמסתכלים על תיק אחד זה
   הון שנכנס או יצא (אחרת ההעברה נראית כמו רווח או הפסד). בכל התיקים יחד שני
   הצדדים מתקזזים, ולא נשארת אף שורה. */
export function transferFlows(rows, history = {}) {
  const moved = (rows || []).filter(movedQty);
  if (!moved.length) return [];
  const splits = splitEvents(rows), by = {};
  moved.forEach(r => {
    const s = String(r.Symbol || '').trim().toUpperCase(), date = String(r.Date).slice(0, 10);
    const later = (splits[s] || []).reduce((f, e) => (e.date > date ? f * e.ratio : f), 1), close = closeAt(history[s] || [], date);
    by[date] = (by[date] || 0) + movedQty(r) * (close ? close * later : r.MarketPrice || 0);
  });
  return Object.entries(by).filter(([, usd]) => Math.abs(usd) > 1e-6).map(([date, usd]) => ({ date, usd })).sort((a, b) => (a.date < b.date ? -1 : 1));
}

/* הפקדות בדולר, כל אחת בשער של היום שלה. rows = שורות מנוע מסווגות.
   history — כדי לכלול גם מניות שעברו לתיק או ממנו (transferFlows). */
export function depositsUsd(rows, fx, history = {}) {
  const out = [];
  rows.forEach(r => {
    if (r.subCategory !== 'DEPOSIT') return;
    const ils = parseFloat(String(r.TotalILS).replace(/[^\d.-]/g, '')) || 0;
    if (!ils) return;
    const date = String(r.Date).slice(0, 10);
    out.push({ date, usd: ils / fx.rateOn(date) });      // FxMissing אם אין שער — לא מנחשים
  });
  return [...out, ...transferFlows(rows, history)].sort((a, b) => (a.date < b.date ? -1 : 1));
}

/* "אותו כסף במדד": כל הפקדה קונה יחידות של המדד בסגירה של אותו יום. */
export function benchmarkSeries(deposits, benchRows, days) {
  let units = 0, di = 0;
  const out = [];
  days.forEach(date => {
    while (di < deposits.length && deposits[di].date <= date) {
      const px = closeAt(benchRows, deposits[di].date);
      if (px) units += deposits[di].usd / px;
      di++;
    }
    const px = closeAt(benchRows, date);
    if (px && units > 0) out.push({ time: date, value: units * px });
  });
  return out;
}

/* מזומן בדולרים — השינוי שכל תנועה עושה ביתרת הדולרים של התיק.
   הרקע (2.10.2026): הברוקר מדווח יתרה רצה רק בשקלים (CashBalanceILS),
   ומנוע ה-FIFO סופר רק אותה. תמורת מכירה של נייר אמריקאי נשארת בדולרים,
   ולכן "נעלמה" מהגרף עד הקנייה הבאה — בורות של עשרות אלפי דולרים.
   שלושה סוגי תנועות מזיזים את יתרת הדולרים:
     • כל שורה במטבע $ (קנייה, מכירה, דיבידנד, מס, ריבית) — TotalFX, עם הסימן.
     • המרה "קניה שח" של דולרים (קוד 99028) — +Qty.
     • המרה "מכירה שח" (מכירת דולרים)        — −Qty.
   היתרה יכולה להיות שלילית ליום-יומיים: קנייה נרשמת לפני ההמרה שמממנת
   אותה. זה נכון — באותם ימים היתרה השקלית עוד לא ירדה. */
/* המרת דולרים, ולא כל "קניה/מכירה שח" עם קוד מספרי: גם "מס ששולם" ו"זיכוי
   מס" (9993983 / 9992983) מסווגים FX_CONVERSION, והם שקלים. 99028 הוא קוד
   הדולר אצל הברוקרים (איביאי: "B USD/ILS 3.68"; אלטשולר: "המרת מט"ח"). */
const isUsdInstrument = r => String(r.Symbol || '').trim() === '99028' || /USD\/ILS/i.test(String(r.Name || ''));

export function usdCashDeltas(rows) {
  const out = [];
  (rows || []).forEach(r => {
    const t = new Date(r.Date).getTime();
    if (!isFinite(t)) return;
    const num = v => (typeof v === 'number' ? v : parseFloat(String(v == null ? '' : v).replace(/[^\d.-]/g, ''))) || 0;
    let usd = 0;
    if (String(r.Currency || '').trim() === '$') usd = num(r.TotalFX);
    else if (r.subCategory === 'FX_CONVERSION' && isUsdInstrument(r)) {
      const type = String(r.Type || '').trim(), q = Math.abs(num(r.Qty));
      usd = type === 'קניה שח' ? q : type === 'מכירה שח' ? -q : 0;
    }
    if (Math.abs(usd) > 0.0001) out.push({ t, usd, port: String(r.Portfolio || '').trim() });
  });
  return out.sort((a, b) => a.t - b.t);
}

/* יתרה שקלית בסוף כל יום, לכל תיק — בלי תלות בסדר השורות.
   הרקע (2.10.2026): הברוקר רושם בכל שורה את היתרה שאחריה. ביום עם כמה
   תנועות שקליות יש כמה יתרות שונות, ורק אחת מהן היא של סוף היום. מנוע
   ה-FIFO לוקח את "השורה האחרונה", אבל סדר השורות בתוך יום שרירותי (מזהי
   מסמכים) — ביום עם משיכה + המרה נבחרה יתרת ביניים, והגרף הראה בור של
   עשרות אלפי דולרים עד התנועה הבאה של אותו תיק.
   הכלל: יתרת סוף היום הצפויה = יתרת סוף היום הקודם + סך TotalILS של היום.
   בוחרים את היתרה המדווחת הקרובה ביותר לצפויה. משתמשים תמיד בערך שהברוקר
   דיווח (לא בחישוב), כך ששגיאה לא נצברת. נמדד על הנתונים האמיתיים: בכל
   39 הימים שבהם יש יותר מיתרה אחת, אחת מהן שווה לצפויה עד האגורה.
   יתרה 0 = "לא דווחה", אלא אם השורה עצמה הזיזה שקלים: אז החשבון באמת
   התרוקן. (23.12.2026, אלטשולר 2.6.2026: המרה ומשיכה של כל היתרה באותו
   יום. בלי זה נבחרה יתרת הביניים, ומזומן שכבר נמשך היה נשאר בשווי לתמיד.)
   מחזיר [{ t, port, ils }] ממוין לפי זמן. */
export function ilsCashByDay(rows) {
  const num = v => (typeof v === 'number' ? v : parseFloat(String(v == null ? '' : v).replace(/[^\d.-]/g, ''))) || 0;
  const groups = new Map();                                  // port|date → { port, date, t, sum, cands }
  (rows || []).forEach(r => {
    const t = new Date(r.Date).getTime();
    if (!isFinite(t)) return;
    const port = String(r.Portfolio || '').trim(), date = String(r.Date).slice(0, 10), key = `${port}|${date}`;
    let g = groups.get(key);
    if (!g) groups.set(key, g = { port, date, t, sum: 0, cands: [] });
    const moved = num(r.TotalILS), bal = num(r.CashBalanceILS);
    g.sum += moved;
    if (Math.abs(bal) > 0.0001 || Math.abs(moved) > 0.0001) g.cands.push(bal);
  });
  const prev = {}, out = [];
  [...groups.values()].sort((a, b) => a.t - b.t || (a.port < b.port ? -1 : a.port > b.port ? 1 : 0)).forEach(g => {
    if (!g.cands.length) return;
    const expected = (prev[g.port] || 0) + g.sum;
    const ils = g.cands.reduce((best, c) => (Math.abs(c - expected) < Math.abs(best - expected) ? c : best), g.cands[0]);
    prev[g.port] = ils;
    out.push({ t: g.t, port: g.port, ils });
  });
  return out;
}

/* שער לפי זמן — אותו כלל כמו במנוע ה-FIFO (_mkFxAt): השער האחרון עד אותו יום. */
function fxAtTime(series, t, fallback) {
  const d = series && series.d, r = series && series.r;
  if (!d || !d.length) return fallback;
  const day = Math.floor(t / DAY);
  if (day <= d[0]) return r[0];
  let lo = 0, hi = d.length - 1, best = r[0];
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (d[mid] <= day) { best = r[mid]; lo = mid + 1; } else hi = mid - 1; }
  return best;
}

/* שלוש הסדרות, לפי יום. */
export function investSeries(rows, historyMap, fx, bench = 'IVV') {
  const fxNow = fx.rateOn(fx.last);
  const pts = PortfolioEngine.computeEquityCurve(rows, historyMap, fxNow, 'day', fx.engineSeries);
  /* יתרת הדולרים בכל נקודה — אותו כלל חיתוך כמו במנוע (תנועה נכנסת
     כשהזמן שלה ≤ זמן הנקודה), כדי שהאחזקות והמזומן יזוזו באותו יום. */
  const deltas = usdCashDeltas(rows);
  /* היתרה השקלית — שלנו (ilsCashByDay), לא p.cash של המנוע: ר' ההסבר שם. */
  const ilsDays = ilsCashByDay(rows), ilsByPort = {}, usdByPort = {};
  let di = 0, usdCash = 0, ci = 0;
  const byDay = new Map();
  pts.forEach(p => {
    while (di < deltas.length && deltas[di].t <= p.t) { const d = deltas[di++]; usdCash += d.usd; usdByPort[d.port] = (usdByPort[d.port] || 0) + d.usd; }
    while (ci < ilsDays.length && ilsDays[ci].t <= p.t) { ilsByPort[ilsDays[ci].port] = ilsDays[ci].ils; ci++; }
    const ils = Object.values(ilsByPort).reduce((a, v) => a + v, 0);
    const rate = fxAtTime(fx.engineSeries, p.t, fxNow);
    /* התווית = היום האחרון שהנתונים שלו כבר בפנים. תנועות ומחירים נקראים
       כ-'YYYY-MM-DD' = חצות UTC, והנקודה כוללת כל מה שזמנו ≤ p.t. לכן
       התווית היא תאריך ה-UTC של p.t עצמו — בלי הזזה.
       (באג 2.10.2026: היה isoDay(p.t + 12h). בישראל רשת המנוע היא חצות
       מקומית = 21:00 UTC של אתמול, אז נקודה בשם X הכילה את המחירים של X−1:
       כל קו השווי איחר ביום אחד מול קו המדד, ומול כל טיקר להשוואה.) */
    /* חוב לברוקר = יתרה כוללת שלילית (שקל + דולר) של תיק. לפי תיק, כי מזומן
       בחשבון אחד לא מכסה חוב בחשבון אחר. */
    let debt = 0;
    new Set([...Object.keys(ilsByPort), ...Object.keys(usdByPort)]).forEach(k => {
      const net = (rate ? (ilsByPort[k] || 0) / rate : (ilsByPort[k] || 0)) + (usdByPort[k] || 0);
      if (net < 0) debt -= net;
    });
    byDay.set(isoDay(p.t), { p, usdCash, debt, ilsCash: rate ? ils / rate : ils });
  });
  const days = [...byDay.keys()].sort();
  const value = [], invested = [], cashUsd = [], holdings = [], assets = [], debts = [];
  const moves = transferFlows(rows, historyMap);
  let mi = 0, moved = 0;
  days.forEach(d => {
    while (mi < moves.length && moves[mi].date <= d) moved += moves[mi++].usd;
    const { p, usdCash: u, ilsCash, debt } = byDay.get(d);
    value.push({ time: d, value: p.marketValue + ilsCash + u });
    invested.push({ time: d, value: p.invested + moved });
    cashUsd.push({ time: d, value: u });
    holdings.push({ time: d, value: p.marketValue });
    assets.push({ time: d, value: p.marketValue + ilsCash + u + debt });      // לפני החוב
    debts.push({ time: d, value: debt });
  });
  const benchRows = historyMap[bench] || [];
  const benchmark = benchRows.length ? benchmarkSeries(depositsUsd(rows, fx, historyMap), benchRows, days) : [];
  return { value, invested, benchmark, cashUsd, holdings, assets, debt: debts, days };
}

/* 90 הסגירות האחרונות — לספארקליין. */
export function lastCloses(rows, n = 90) {
  return (rows || []).slice(-n).map(r => r.close);
}

export { DAY };
