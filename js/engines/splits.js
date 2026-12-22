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

const num = v => parseFloat((v == null ? '0' : v).toString().replace(/[^\d.-]/g, '')) || 0;
const day = v => String(v || '').slice(0, 10);
const sym = r => String(r.Symbol || '').trim().toUpperCase();

/* אירועי פיצול מהתנועות: { SYM: [{ date, ratio }] }. היחס = (מוחזק + delta) / מוחזק,
   delta חתום (איחוד < 1). אותו נייר באותו יום בכמה תיקים = אירוע אחד — וגם
   כשהברוקרים רשמו אותו בהפרש של עד 7 ימים, אם התיק אחר והיחס כמעט זהה.
   אחרת היחס היה נספר פעמיים. התאריך הקובע = הרישום הראשון. */
const sameEvent = (e, p, d, ratio) => e.date === d
  || (!e.ports.has(p) && Date.parse(d) - Date.parse(e.date) <= 7 * 86400000 && Math.abs(Math.log(ratio / e.ratio)) < 0.02);

export function splitEvents(rows) {
  const sorted = (rows || []).filter(r => r.subCategory === 'SPLIT' || r.category === 'STOCKS')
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
    } else if (r.subCategory === 'BUY_STOCK') held[k] = h + Math.abs(q);
    else if (r.subCategory === 'SELL_STOCK') held[k] = h - Math.abs(q);
  });
  return Object.fromEntries(Object.entries(ev).map(([s, list]) => [s, list.map(({ date, ratio }) => ({ date, ratio }))]));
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

/* history — { SYM: [{date, close}] } ממוין. מחזיר עותק מותאם + רשימת ההתאמות
   שנעשו (לתצוגה/בדיקה). ההיסטוריה המקורית לא משתנה. */
export function adjustHistory(history, rows) {
  const ev = splitEvents(rows);
  const out = { ...(history || {}) }, applied = [];
  Object.entries(ev).forEach(([s, list]) => {
    let a = out[s]; if (!a || !a.length) return;
    list.forEach(({ date, ratio }) => {
      const before = a.filter(x => x.date < date);
      if (!before.length) return;
      const pre = before[before.length - 1].close, post = priceAfter(a, rows, s, date);
      if (!(pre > 0) || !(post > 0)) return;
      const obs = Math.log(post / pre), raw = Math.log(1 / ratio);
      if (Math.abs(obs - raw) >= Math.abs(obs)) return;        // כבר מותאם
      a = a.map(x => (x.date < date ? { date: x.date, close: x.close / ratio } : x));
      applied.push({ symbol: s, date, ratio, points: before.length });
    });
    out[s] = a;
  });
  return { history: out, applied };
}
