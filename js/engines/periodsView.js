/* ================================================================
   PERIODS VIEW — המספרים של מסך "רווח לפי תקופה". טהור, נבדק ב-node.
   (יועד, 23.12.2026 — ניקוי המסך.)

     withReturns — לכל תקופה: תשואת התיק (TWR) ותשואת כל נייר להשוואה.
                   הבסיס של תקופה = סוף התקופה שלפניה, כך שהתשואות
                   של כל התקופות מוכפלות בדיוק לתשואת הטווח.
     sumContrib  — ממה הרווח מורכב, על פני כמה תקופות.
   ================================================================ */
import { closeAt } from './series.js';
import { closeBefore } from './compare.js';

/* periods = aggregate(...).periods · points = pnlDrawdown(...) · closes = [{date, close}]
   מחזיר { periods: [{ ...p, ret, others: { SYM: % } }], ret, others }. חסר נתון → null. */
export function withReturns(periods, points, closesBySym = {}) {
  const idx = (points || []).map(p => ({ date: p.time, close: p.index }));
  const chain = rows => {
    if (!rows || !rows.length || !periods.length) return { each: periods.map(() => null), all: null };
    /* אין נתון לפני הטווח (התיק או הנייר התחילו בתוכו) → מודדים מהנקודה הראשונה שיש */
    let base = closeBefore(rows, periods[0].from);
    let first = base;
    const each = periods.map(p => {
      const end = closeAt(rows, p.to);
      if (end === null) return null;
      if (base === null) { base = rows.find(r => r.date >= p.from).close; first = base; }
      const r = (end / base - 1) * 100;
      base = end;
      return r;
    });
    return { each, all: first === null ? null : (base / first - 1) * 100 };
  };
  const mine = chain(idx);
  const oth = Object.fromEntries(Object.entries(closesBySym).map(([s, rows]) => [s, chain(rows)]));
  return {
    periods: periods.map((p, i) => ({ ...p, ret: mine.each[i], others: Object.fromEntries(Object.entries(oth).map(([s, c]) => [s, c.each[i]])) })),
    ret: mine.all,
    others: Object.fromEntries(Object.entries(oth).map(([s, c]) => [s, c.all])),
  };
}

/* { bySymbol: [{ symbol, edge }] (מהגדול לקטן), other, missingPx } — בדולרים.
   סכום הניירות + other = הרווח בדולרים של התקופות האלה. */
export function sumContrib(periods) {
  const by = {}, missing = new Set();
  let other = 0;
  periods.forEach(p => {
    Object.entries(p.contrib).forEach(([s, v]) => { by[s] = (by[s] || 0) + v; });
    other += p.otherUsd;
    p.missingPx.forEach(s => missing.add(s));
  });
  return { bySymbol: Object.entries(by).map(([symbol, edge]) => ({ symbol, edge })).sort((a, b) => b.edge - a.edge), other, missingPx: [...missing].sort() };
}
