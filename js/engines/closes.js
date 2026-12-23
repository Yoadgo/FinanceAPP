/* ================================================================
   CLOSES — שמירת סגירה יומית בעצמנו. טהור.

   הרקע (30.9.2026): היסטוריית GOOGLEFINANCE לא נחשפת בפרסום, ולכן
   ההיסטוריה עד 29.9.2026 הועתקה פעם אחת כערכים (config: HISTORY_URL).
   מכאן והלאה, בכל פעם שהאפליקציה מושכת את שורות המחיר (שכן עובדות),
   היא רושמת סגירה אחת לכל נייר — פעם ביום לכל היותר.

   לאיזה יום שייך המחיר — לפי **זמן העסקה האחרונה שבגיליון** (tradeAt),
   לא לפי השעון. הבאג (22.12.2026): גוגל הגישה עותק ישן של הגיליון
   המפורסם, ומחירי 10.12 נרשמו כסגירה של 22.12 בכל 34 הניירות. מחיר בלי
   זמן עסקה לא נרשם בכלל.
     העסקה האחרונה ב-16:00 ומעלה → זו הסגירה של אותו יום = המחיר
     המסחר פתוח והעסקה מהיום → הסגירה הקודמת = מחיר ÷ (1 + שינוי%)
     אחרת (מחיר מאמצע יום שכבר נגמר) → לא יודעים, לא רושמים
   בחג אין עסקה חדשה, ולכן לא נרשמת סגירה מדומה.
   סגירה שכבר קיימת לא נדרסת לעולם — ההיסטוריה המקורית מנצחת.
   ================================================================ */
import { nyParts, usSession } from './marketHours.js';

const NY = 'America/New_York';
let FMT = null;
export function nyDate(d = new Date()) {
  if (!FMT) FMT = new Intl.DateTimeFormat('en-CA', { timeZone: NY, year: 'numeric', month: '2-digit', day: '2-digit' });
  return FMT.format(d);
}

const DAY = 86400000;
const dow = iso => new Date(`${iso}T12:00:00Z`).getUTCDay();
const shift = (iso, n) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * DAY).toISOString().slice(0, 10);
export function prevWeekday(iso) { let d = shift(iso, -1); while (dow(d) === 0 || dow(d) === 6) d = shift(d, -1); return d; }
export function lastWeekdayOnOrBefore(iso) { let d = iso; while (dow(d) === 0 || dow(d) === 6) d = shift(d, -1); return d; }

/* ימי מסחר מקוצרים (סגירה ב-13:00): 3.7, 24.12, ויום שישי שאחרי חג ההודיה. */
export function isHalfDay(iso) {
  const mmdd = iso.slice(5, 10);
  return mmdd === '07-03' || mmdd === '12-24' || (dow(iso) === 5 && mmdd >= '11-23' && mmdd <= '11-29');
}

/* יום המסחר האחרון שמחיר עדכני אמור להיות ממנו. חגים לא מוכרים — בחג
   המחיר ייראה "מאחור", וזה רק גורם לניסיון נוסף. */
export function expectedTradeDate(now = new Date()) {
  const today = nyDate(now), { dow: d, minutes } = nyParts(now);
  if (d === 0 || d === 6) return lastWeekdayOnOrBefore(today);
  return minutes < 600 ? prevWeekday(today) : today;      // עד 10:00: גוגל מעכבת ~20 דק' אחרי הפתיחה
}

/* איזו סגירה אפשר לדעת ממחיר שהעסקה האחרונה בו היא tradeAt, או null. */
export function closeTarget(tradeAt, now = new Date()) {
  if (!tradeAt) return null;
  const today = nyDate(now);
  if (tradeAt.date > today) return null;
  if (usSession(now) === 'open' && tradeAt.date === today) return { date: prevWeekday(today), mode: 'derive' };
  const end = isHalfDay(tradeAt.date) ? 780 : 960;
  return tradeAt.minutes >= end ? { date: tradeAt.date, mode: 'price' } : null;
}

const r4 = x => Math.round(x * 10000) / 10000;

/* prices = market/latest.prices ({ SYM: { price, changePct } }) → [{ sym, date, close }] */
export function closesFrom(prices, target) {
  const out = [];
  Object.entries(prices || {}).forEach(([sym, p]) => {
    if (!p || !(p.price > 0)) return;
    let close = p.price;
    if (target.mode === 'derive') {
      if (!Number.isFinite(p.changePct) || p.changePct <= -100) return;
      close = p.price / (1 + p.changePct / 100);
    }
    out.push({ sym, date: target.date, close: r4(close) });
  });
  return out;
}

/* מיזוג לתוך מסמכי px_{SYM}_{YEAR}. existing = { id: doc }. מחזיר רק
   מסמכים שהשתנו, כמו שייכתבו (המסמך כולו). */
export function mergeCloses(existing, closes) {
  const changed = {};
  closes.forEach(({ sym, date, close }) => {
    const year = Number(date.slice(0, 4)), id = `px_${sym}_${year}`, mmdd = date.slice(5, 10);
    const doc = changed[id] || (existing[id] ? { ...existing[id], closes: { ...(existing[id].closes || {}) } } : { symbol: sym, year, closes: {} });
    if (doc.closes[mmdd] !== undefined) return;            // לא דורסים
    doc.closes[mmdd] = close;
    changed[id] = doc;
  });
  return Object.entries(changed).map(([id, data]) => ({ id, data }));
}

/* היסטוריה מהגיליון + סגירות שנרשמו כאן. הגיליון מנצח בתאריכים שלו,
   וסגירות שנרשמו אחרי הצילום נשמרות. */
export function mergeHistoryDocs(existing, fresh) {
  return fresh.map(({ id, data }) => {
    const old = existing[id];
    return { id, data: old ? { ...data, closes: { ...(old.closes || {}), ...data.closes } } : data };
  });
}

/* ================================================================
   קובץ הסגירות הלילי (22.12.2026) — data/closes-{YEAR}.json בריפו.
   GitHub Actions רושם אליו כל לילה (tools/record-closes.mjs), בלי קשר
   לפתיחת האפליקציה. מחירי שוק ציבוריים בלבד, אין בו שום נתון אישי.
     { year, closes: { SYM: { 'MM-DD': close } }, fx: { 'MM-DD': rate } }
   המחיר הוא כפי שנסחר באותו יום (גולמי). התאמה לפיצולים — splits.js.
   ================================================================ */

/* הוספת סגירות של יום אחד. מחזיר כמה נוספו; קיים לא נדרס. */
export function addToFile(file, closes, fxRows = []) {
  let added = 0;
  closes.forEach(({ sym, date, close }) => {
    if (Number(date.slice(0, 4)) !== file.year) return;
    const c = (file.closes[sym] = file.closes[sym] || {}), k = date.slice(5, 10);
    if (c[k] === undefined) { c[k] = close; added++; }
  });
  fxRows.forEach(({ date, rate }) => {
    const k = date.slice(5, 10);
    if (Number(date.slice(0, 4)) === file.year && file.fx[k] === undefined) { file.fx[k] = rate; added++; }
  });
  return added;
}

/* מה חסר או שגוי במסד לעומת הקובץ. סגירה שונה ביותר מ-FIX_PCT מתוקנת:
   הקובץ נרשם רק אחרי בדיקת זמן העסקה, והמסד נרשם פעם בלעדיה (מלכודת 26).
   מחזיר { create: [{id, data}], update: [{id, fields}], added, fixed }.
   update נוגע רק בימים עצמם ('closes.12-22'), כדי לא לדרוס סגירה שנרשמת
   באותו רגע בלשונית אחרת. */
export const FIX_PCT = 0.5;
export function planFill(existing, file) {
  const create = [], update = [], fixed = [];
  let added = 0;
  const one = (id, field, fresh, base) => {
    const old = existing[id];
    if (!old) { if (Object.keys(fresh).length) { create.push({ id, data: { ...base, [field]: { ...fresh } } }); added += Object.keys(fresh).length; } return; }
    const cur = old[field] || {}, fields = {};
    Object.entries(fresh).forEach(([k, v]) => {
      if (!(v > 0)) return;
      if (cur[k] === undefined) { fields[`${field}.${k}`] = v; added++; }
      else if (Math.abs(cur[k] / v - 1) * 100 > FIX_PCT) { fields[`${field}.${k}`] = v; fixed.push({ id, day: k, from: cur[k], to: v }); }
    });
    if (Object.keys(fields).length) update.push({ id, fields });
  };
  Object.entries((file && file.closes) || {}).forEach(([sym, c]) => one(`px_${sym}_${file.year}`, 'closes', c, { symbol: sym, year: file.year }));
  if (file && file.fx) one(`fx_${file.year}`, 'rates', file.fx, { year: file.year });
  return { create, update, added, fixed };
}

/* ================================================================
   היסטוריה מלאה לנייר חדש (23.12.2026) — data/history/{SYM}.json.
   הסקריפט הלילי מושך פעם אחת את כל ההיסטוריה של נייר שנוסף לגיליון
   (מ-2022, או מיום ההנפקה), והאפליקציה משלימה ממנה את המסד. לפני כן
   לנייר חדש היו סגירות רק מהיום שבו נוסף.
     index.json: { SYM: 'YYYY-MM-DD' } — הסגירה הראשונה בקובץ;
                 null = נייר מהצילום המקורי, ההיסטוריה שלו כבר במסד.
     {SYM}.json: { 'YYYY-MM-DD': close }
   ================================================================ */

/* rows = [[date, close]] מהגיליון (מותאם לפיצולים) · known = { date: close }
   שכבר בקבצי הסגירות. מחזיר רק ימים שאינם ב-known. אם הסדרות על בסיס אחר
   (פיצול בין לבין: SNDK 8:1), הימים שלפני הסגירה המוכרת הראשונה מוכפלים
   ביחס שביום החופף, כדי שלא תיווצר קפיצה מדומה בנקודת החיבור. */
export function historyForSymbol(rows, known = {}) {
  const sheet = new Map(rows), days = Object.keys(known).sort(), join = days.find(d => sheet.has(d));
  const k = join ? known[join] / sheet.get(join) : 1, scale = Math.abs(k - 1) > 0.02 ? k : 1;
  const out = {};
  rows.forEach(([d, v]) => {
    if (known[d] !== undefined || !(v > 0)) return;
    if (scale !== 1 && d > join) return;                    // אחרי נקודת החיבור הבסיס לא ידוע
    out[d] = r4(v * scale);
  });
  return out;
}

/* אילו ניירות מהאינדקס חסרים במסד: אין להם סגירה כל כך מוקדמת. docs = אוסף market. */
export function symbolsToBackfill(docs, index) {
  const first = {};
  (docs || []).forEach(d => {
    if (!d || !d.symbol || !d.closes) return;
    const days = Object.keys(d.closes).sort(); if (!days.length) return;
    const iso = `${d.year}-${days[0]}`;
    if (!first[d.symbol] || iso < first[d.symbol]) first[d.symbol] = iso;
  });
  return Object.keys(index || {}).filter(s => index[s] && (!first[s] || first[s] > index[s]));
}

/* מוסיף היסטוריה של נייר לקבצי השנה (byYear = { 2026: file }), לפני planFill:
   כך כל מסמך שנה נכתב פעם אחת. סגירה מקובץ הלילה מנצחת. */
export function addHistoryToYears(byYear, sym, hist) {
  Object.entries(hist || {}).forEach(([d, v]) => {
    const y = Number(d.slice(0, 4)), f = (byYear[y] = byYear[y] || { year: y, closes: {} });
    const c = (f.closes[sym] = f.closes[sym] || {});
    if (c[d.slice(5, 10)] === undefined) c[d.slice(5, 10)] = v;
  });
  return byYear;
}
