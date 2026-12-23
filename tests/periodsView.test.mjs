/* מסך "רווח לפי תקופה": תשואת כל תקופה מול המדד, וממה הרווח מורכב. */
import { section, ok, eq } from './lib.mjs';
import { withReturns, sumContrib } from '../js/engines/periodsView.js';
import { rangeStart } from '../js/engines/performanceView.js';
import { pnlDrawdown } from '../js/engines/drawdown.js';

const near = (a, b, m) => ok(a !== null && Math.abs(a - b) < 1e-9, `${m} — קיבלתי ${a}, ציפיתי ${b}`);

section('רווח לפי תקופה — תשואה מול המדד');
{
  /* 100 → 110 → (הפקדה 110) 220 → 198 → (סוף שבוע 200) → 210 */
  const V = [['2026-01-01', 100], ['2026-01-02', 110], ['2026-01-05', 220], ['2026-01-06', 198], ['2026-01-10', 200], ['2026-01-12', 210]].map(([time, value]) => ({ time, value }));
  const P = pnlDrawdown({ value: V, invested: V, deposits: [{ date: '2026-01-05', usd: 110 }] });
  const per = [{ key: 'a', from: '2026-01-02', to: '2026-01-02' }, { key: 'b', from: '2026-01-05', to: '2026-01-06' }, { key: 'c', from: '2026-01-12', to: '2026-01-12' }];
  const ivv = [['2026-01-01', 50], ['2026-01-02', 55], ['2026-01-06', 44], ['2026-01-12', 66]].map(([date, close]) => ({ date, close }));
  const X = withReturns(per, P, { IVV: ivv, NEW: [{ date: '2026-01-05', close: 10 }, { date: '2026-01-06', close: 12 }, { date: '2026-01-12', close: 6 }], NONE: [] });
  near(X.periods[0].ret, 10, 'תקופה ראשונה: הבסיס הוא היום שלפניה');
  near(X.periods[1].ret, -10, 'ההפקדה לא נספרת כתשואה');
  near(X.periods[2].ret, (210 / 198 - 1) * 100, 'שינוי בין התקופות שייך לתקופה הבאה, לא נעלם');
  near(X.periods.reduce((a, p) => a * (1 + p.ret / 100), 1), 1 + X.ret / 100, 'התקופות מוכפלות בדיוק לתשואת הטווח');
  near(X.periods[1].others.IVV, -20, 'המדד באותה תקופה');
  near(X.others.IVV, 32, 'המדד בכל הטווח');
  eq(X.periods[0].others.NEW, null, 'נייר שעוד לא נסחר — חסר, לא 0');
  near(X.periods[1].others.NEW, 20, 'נייר חדש נמדד מהמחיר הראשון שלו');
  near(X.others.NEW, -40, 'נייר חדש: מהמחיר הראשון ועד הסוף');
  eq(X.others.NONE, null, 'נייר בלי מחירים');
  eq(withReturns(per, [], {}).ret, null, 'בלי מדד תשואה — מקף, לא 0');
  eq(withReturns([], P, { IVV: ivv }).ret, null, 'טווח ריק');
}

section('רווח לפי תקופה — ממה הרווח מורכב');
{
  const X = sumContrib([
    { contrib: { A: 10, B: -4 }, otherUsd: 1, missingPx: ['B'] },
    { contrib: { A: -2, C: 5 }, otherUsd: -3, missingPx: ['B', 'A'] }]);
  eq(X.bySymbol.map(s => `${s.symbol}${s.edge}`).join(), 'A8,C5,B-4', 'סכום לכל נייר, מהגדול');
  eq(X.other, -2, 'דיבידנד, מס וריבית');
  eq(X.missingPx.join(), 'A,B', 'חסר מחיר — בלי כפילויות');
  eq(rangeStart('1M', '2026-12-22'), '2026-11-22', 'חודש');
  eq(rangeStart('3M', '2026-12-22'), '2026-09-22', 'שלושה חודשים');
  eq(rangeStart('YTD', '2026-12-22'), '2026-01-01', 'מתחילת השנה');
}
