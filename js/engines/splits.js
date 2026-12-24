/* ================================================================
   SPLITS — התאמת היסטוריית המחירים לפיצולים ולאיחודים שקרו אחריה.

   המנועים (fifo.computeEquityCurve, periods.dailyPnl) מניחים שההיסטוריה
   **מותאמת לאחור**: כמות לפני פיצול מוכפלת ביחס הפיצול, והמחיר
   שמולה כבר מחולק בו. היסטוריית GOOGLEFINANCE באמת כזו — אבל רק עד
   הרגע שבו הועתקה כערכים (29.9.2026, מלכודת 14). פיצול שקרה אחרי
   ההעתקה, והסגירות היומיות שנרשמו לפניו, נשארים גולמיים.

   מקרה ראשון: ETHA, איחוד 1:3 ב-6.10.2026 (הפחתת הון, מלכודת 21).
   בכרטיס הנייר הגרף "קפץ" מ-$20 ל-$45, וקו השווי נפל פי 3 לפני 6.10.

   לא מסתמכים על תאריך ההעתקה: לכל אירוע בודקים את המחירים סביבו.
   אם היחס בין הסגירה האחרונה לפני האירוע לראשונה אחריו קרוב יותר
   ל-1/יחס (= גולמי) מאשר ל-1 (= כבר מותאם), הסגירות שלפני מוכפלות
   ב-1/יחס. כך פיצול ישן שכבר מותאם לא מותאם פעמיים.
   ================================================================ */
import { isTransfer, fromOf, movedQty } from './transfers.js';

const num = v => parseFloat((v == null ? '0' : v).toString().replace(/[^\d.-]/g, '')) || 0;
const day = v => String(v || '').slice(0, 10);
const sym = r => String(r.Symbol || '').trim().toUpperCase();

/* אירועי פיצול מהתנועות: { SYM: [{ date, ratio }] }. היחס = (מוחזק + delta) / מוחזק,
   delta חתום (איחוד < 1). אותו נייר באותו יום בכמה תיקים = אירוע אחד — וגם
   כשהברוקרים רשמו אותו בהפרש של עד 7 ימים, אם התיק אחר והיחס כמעט זהה.
   אחרת היחס היה נספר פעמיים. התאריך הקובע = הרישום הראשון. */
const sameEvent = (e, p, d, ratio) => e.date === d
  || (!e.ports.has(p) && Date.parse(d) - Date.parse(e.date) <= 7 * 86400000 && Math.abs(Math.log(ratio / e.ratio)) < 0.02);

/* אירועי הפיצול של כל התיקים, על השורות עצמן (24.12.2026). מסך של תיק בודד מסנן
   שורות, ותיק שכבר התרוקן מהנייר לפני הפיצול לא מכיר אותו, אבל המחירים שלפני
   הפיצול כבר מותאמים: קנייה 10 ב-100 שנראית כאילו נקנתה ב-50. */
export function withSplitEvents(rows) {
  const ev = splitEvents(rows);
  return Object.keys(ev).length ? rows.map(r => (ev[sym(r)] ? { ...r, SplitEvents: ev[sym(r)] } : r)) : rows;
}

export function splitEvents(rows) {
  const sorted = (rows || []).filter(r => r.subCategory === 'SPLIT' || r.category === 'STOCKS' || movedQty(r))
    .map((r, i) => ({ r, i, d: day(r.Date) }))
    .sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : a.i - b.i));
  const held = {}, ev = {};
  sorted.forEach(({ r, d }) => {
    const s = sym(r); if (!s) return;
    const p = (r.Portfolio || '').trim(), k = `${p}|${s}`;
    const q = num(r.Qty), h = held[k] || 0;
    if (r.subCategory === 'SPLIT') {
      if (h > 1e-9 && q !== 0 && h + q > 1e-9) {
        const ratio = (h + q) / h, list = (ev[s] = ev[s] || []), same = list.find(e => sameEvent(e, p, d, ratio));
        if (same) same.ports.add(p); else list.push({ date: d, ratio, ports: new Set([p]) });
        held[k] = h + q;
      }
    } else if (movedQty(r)) held[k] = h + movedQty(r);
    else if (r.subCategory === 'BUY_STOCK') held[k] = h + Math.abs(q);
    else if (r.subCategory === 'SELL_STOCK') held[k] = h - Math.abs(q);
  });
  const out = Object.fromEntries(Object.entries(ev).map(([s, list]) => [s, list.map(({ date, ratio }) => ({ date, ratio }))]));
  (rows || []).forEach(r => { if (r.SplitEvents) out[sym(r)] = r.SplitEvents; });
  return out;
}

/* מחיר "אחרי" לבדיקה: הסגירה הראשונה מיום האירוע והלאה, ואם אין — מחיר
   העסקה הראשונה אחריו. */
function priceAfter(closes, rows, s, date) {
  const c = closes.find(x => x.date >= date);
  if (c) return c.close;
  const t = (rows || []).filter(r => sym(r) === s && r.category === 'STOCKS' && day(r.Date) >= date && num(r.ExecutionRate) > 0)
    .sort((a, b) => (day(a.Date) < day(b.Date) ? -1 : 1))[0];
  return t ? Math.abs(num(t.ExecutionRate)) : null;
}

/* ================================================================
   פיצולים שלא רשומים בתנועות (23.12.2026) — data/splits.json.
   הברוקר רושם פיצול רק למי שהחזיק את הנייר באותו יום, ורק אחרי שהקובץ
   נקלט. לכן נשארו שני חורים, ושניהם נסגרים כאן מתוך רשימה של פיצולים
   בשוק ({ symbol, date, ratio } — מניות אחרי ÷ מניות לפני):

   א. אף תיק לא רשם את הפיצול, כי הנייר נמכר לפניו (NVDA 2022, NFLX 2022,
      TQQQ 2023, SNDK 11.11.2026). המחירים מותאמים והכמויות לא, ולכן השווי
      בעבר יצא נמוך פי 2–10. העסקאות שלפני הפיצול מוסבות: כמות × יחס,
      מחיר ÷ יחס. הכסף (TotalFX) לא משתנה, ולכן גם לא הרווח.
   ב. תיק החזיק ביום הפיצול והוא לא רשום בו (הקובץ עוד לא נקלט). מוסיפים
      שורת SPLIT מחושבת. כשהקובץ האמיתי נקלט, השורה של הברוקר מחליפה אותה.

   כשתיק אחד רשם פיצול ותיק אחר מכר לפניו — לא מסבים: המנועים כבר מכפילים
   כמויות לפי האירוע של הנייר, בכל התיקים, והסבה הייתה סופרת פעמיים.
   ================================================================ */
const RECORD_WINDOW = 14;                                   // ימים: ברוקר רושם גם באיחור
const near = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) <= RECORD_WINDOW * 86400000;

/* rows — שורות מסווגות. מחזיר { rows, fills }; המקור לא משתנה. */
export function applyMarketSplits(rows, market) {
  let out = rows || [];
  const fills = [];
  [...(market || [])].sort((a, b) => (a.date < b.date ? -1 : 1)).forEach(({ symbol, date, ratio }) => {
    if (!(ratio > 0) || ratio === 1) return;
    const mine = out.filter(r => sym(r) === symbol && (r.category === 'STOCKS' || r.subCategory === 'SPLIT' || isTransfer(r)));
    if (!mine.some(r => day(r.Date) < date)) return;
    const isRec = r => sym(r) === symbol && r.subCategory === 'SPLIT' && near(day(r.Date), date);
    const recorded = new Set(mine.filter(isRec).map(r => (r.Portfolio || '').trim()));
    const held = {};
    mine.filter(r => day(r.Date) < date && !isRec(r)).forEach(r => {
      const p = (r.Portfolio || '').trim(), q = num(r.Qty);
      /* מניות שעברו תיק לפני הפיצול: הפיצול חסר (או רשום) בתיק שבו הן היו באותו יום */
      if (isTransfer(r)) { held[p] = (held[p] || 0) + q; held[fromOf(r)] = (held[fromOf(r)] || 0) - q; return; }
      held[p] = (held[p] || 0) + (r.subCategory === 'SPLIT' ? q : r.subCategory === 'BUY_STOCK' ? Math.abs(q) : -Math.abs(q));
    });
    const missing = Object.keys(held).filter(p => held[p] > 0.01 && !recorded.has(p));
    if (!recorded.size && !missing.length) {
      out = out.map(r => (sym(r) === symbol && day(r.Date) < date && (r.category === 'STOCKS' || r.subCategory === 'SPLIT' || isTransfer(r))
        ? { ...r, Qty: num(r.Qty) * ratio, ExecutionRate: num(r.ExecutionRate) / ratio } : r));
      return;
    }
    /* כל הרישומים של אותו פיצול עוברים ליום הפיצול בשוק: ברוקר רושם גם ימים אחרי, ואז
       אותו פיצול היה נספר כשני אירועים, והמחירים שסביב הרישום נראים "כבר מותאמים".
       בראש הרשימה: המנועים ממיינים לפי תאריך ואז לפי הסדר, והפיצול קודם לעסקאות של אותו יום. */
    out = [...missing.map(p => {
      fills.push({ symbol, date, ratio, portfolio: p, before: held[p], after: held[p] * ratio });
      return { Date: date, Type: 'פיצול', Name: symbol, Symbol: symbol, Portfolio: p, Qty: held[p] * (ratio - 1), ExecutionRate: 0, Currency: '$',
        Commission: 0, Fees: 0, TotalFX: 0, TotalILS: 0, CashBalanceILS: 0, EstimatedTax: 0, category: 'CASH', subCategory: 'SPLIT', label: 'פיצול מניות', computed: true };
    }), ...out.filter(isRec).map(r => ({ ...r, Date: date })), ...out.filter(r => !isRec(r))];
  });
  return { rows: out, fills };
}

/* זיהוי פיצול בלי שאף אחד יגיד לנו: raw = { date: close } כפי שנסחר, rows =
   [[date, close]] מהגיליון, מותאם לפיצולים. היחס ביניהם הוא 1 בלי פיצול,
   וקופץ ביום הפיצול. מחזיר [{ date, ratio }]; יחס לא עגול נזרק (unclear). */
export function detectSplits(raw, rows) {
  const pts = (rows || []).filter(([d, v]) => raw[d] > 0 && v > 0).map(([d, v]) => ({ d, k: raw[d] / v })).sort((a, b) => (a.d < b.d ? -1 : 1));
  const splits = [], unclear = [];
  for (let i = 2; i < pts.length; i++) {
    const r = pts[i - 1].k / pts[i].k;
    if (Math.abs(Math.log(r)) < 0.15) continue;
    /* יום בודד משובש אינו פיצול: היחס חייב להחזיק יומיים לפני, ויומיים אחרי אם
       כבר יש כאלה (בלילה של הפיצול עצמו עוד אין — שם מספיק יחס עגול) */
    if (Math.abs(pts[i - 2].k / pts[i - 1].k - 1) > 0.03 || (pts[i + 1] && Math.abs(pts[i + 1].k / pts[i].k - 1) > 0.03)) continue;
    const n = snapRatio(r);
    (n ? splits : unclear).push({ date: pts[i].d, ratio: n || r });
  }
  return { splits, unclear };
}
function snapRatio(r) {
  const up = r > 1 ? r : 1 / r;
  const n = [1.25, 1.5, ...Array.from({ length: 99 }, (_, i) => i + 2)].find(x => Math.abs(up / x - 1) < 0.015);
  return n ? (r > 1 ? n : 1 / n) : null;
}

/* history — { SYM: [{date, close}] } ממוין. מחזיר עותק מותאם + רשימת ההתאמות
   שנעשו (לתצוגה/בדיקה). ההיסטוריה המקורית לא משתנה. */
export function adjustHistory(history, rows, market = []) {
  const ev = splitEvents(rows);
  (market || []).forEach(({ symbol, date, ratio }) => {
    const list = (ev[symbol] = ev[symbol] || []);
    if (!list.some(e => near(e.date, date) && Math.abs(Math.log(e.ratio / ratio)) < 0.05)) list.push({ date, ratio });
  });
  Object.values(ev).forEach(l => l.sort((a, b) => (a.date < b.date ? -1 : 1)));
  const out = { ...(history || {}) }, applied = [];
  Object.entries(ev).forEach(([s, list]) => {
    let a = out[s]; if (!a || !a.length) return;
    list.forEach(({ date, ratio }) => {
      const before = a.filter(x => x.date < date);
      if (!before.length) return;
      const pre = before[before.length - 1].close, post = priceAfter(a, rows, s, date);
      if (!(pre > 0) || !(post > 0)) return;
      const obs = Math.log(post / pre), raw = Math.log(1 / ratio);
      let cut = Math.abs(obs - raw) < Math.abs(obs) ? before.length : 0;
      /* המחיר הגולמי יכול לקפוץ כמה ימים אחרי התאריך הרשום (INVZ 11.2026: יום מסחר
         אחד אחרי). רק קפיצה שמתאימה ממש ליחס, ורק בשבוע שאחרי. */
      for (let i = before.length + 1; !cut && i < a.length && Date.parse(a[i].date) - Date.parse(date) <= 7 * 86400000; i++) {
        if (Math.abs(Math.log(a[i].close / a[i - 1].close) - raw) < 0.25 * Math.abs(raw)) cut = i;
      }
      if (!cut) return;                                        // כבר מותאם
      a = a.map((x, i) => (i < cut ? { date: x.date, close: x.close / ratio } : x));
      applied.push({ symbol: s, date, ratio, points: cut });
    });
    out[s] = a;
  });
  return { history: out, applied };
}
