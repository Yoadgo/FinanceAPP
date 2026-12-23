/* מסך "ביצועים מול מדד": קווי התשואה והניירות שיצרו את הפער. */
import { section, ok, eq } from './lib.mjs';
import { returnLines, topEdges } from '../js/engines/performanceView.js';
import { pnlDrawdown } from '../js/engines/drawdown.js';

const near = (a, b, m) => ok(Math.abs(a - b) < 1e-6, `${m} — קיבלתי ${a}, ציפיתי ${b}`);
const last = a => a[a.length - 1].value;

section('ביצועים — תשואה מול המדד, מאותה נקודת פתיחה');
{
  const V = [['2026-01-01', 100], ['2026-01-02', 110], ['2026-01-03', 220], ['2026-01-04', 198]].map(([time, value]) => ({ time, value }));
  const I = [100, 100, 210, 210].map((value, i) => ({ time: V[i].time, value }));
  const P = pnlDrawdown({ value: V, invested: I, deposits: [{ date: '2026-01-03', usd: 110 }] });
  const ivv = [{ date: '2026-01-01', close: 50 }, { date: '2026-01-02', close: 60 }, { date: '2026-01-04', close: 54 }];
  const all = returnLines(P, { IVV: ivv });
  near(last(all.portfolio.ret), -1, 'תיק: ‎+10% ואז ‎−10%, ההפקדה לא נספרת כתשואה');
  near(last(all.others.IVV.ret), 8, 'מדד: 50 → 54');
  near(last(all.portfolio.dd), -10, 'ירידה מהשיא של התיק');
  near(last(all.others.IVV.dd), -10, 'ירידה מהשיא של המדד');
  near(all.portfolio.ret[0].value, 0, 'מתחילים מ-0');
  eq(all.others.IVV.ret.length, 4, 'יום בלי סגירה מקבל את האחרונה הידועה');
  const cut = returnLines(P, { IVV: ivv }, '2026-01-03');
  near(cut.portfolio.ret[0].value, 0, 'טווח: הבסיס הוא היום שלפניו');
  near(last(cut.portfolio.ret), -10, 'טווח: תשואת התיק');
  near(last(cut.others.IVV.ret), -10, 'טווח: תשואת המדד מאותו בסיס');
  near(last(cut.others.IVV.dd), -10, 'השיא נמדד מכל התקופה, לא מתחילת הטווח');
  eq(returnLines(P, {}, '2027-01-01').portfolio, null, 'טווח ריק');
  ok(!returnLines(P, { NEW: [{ date: '2027-01-01', close: 5 }] }).others.NEW, 'נייר בלי מחירים בטווח לא מצויר');
}

section('ביצועים — מאיפה בא הפער');
{
  const S = [['A', -50], ['B', 30], ['C', -5], ['D', 2], ['E', -1], ['F', 0], ['G', -20], ['H', -7]].map(([symbol, edge]) => ({ symbol, edge }));
  const T = topEdges(S, { up: 1, down: 2 });
  eq(T.up.map(s => s.symbol).join(), 'B', 'למעלה');
  eq(T.down.map(s => s.symbol).join(), 'A,G', 'למטה, מהגדול');
  eq(T.rest.count, 5, 'שאר הניירות');
  near([...T.up, ...T.down, T.rest].reduce((a, s) => a + s.edge, 0), S.reduce((a, s) => a + s.edge, 0), 'סכום השורות = הפער כולו');
  eq(T.max, 50, 'קנה המידה');
  const one = topEdges([{ symbol: 'A', edge: 3 }]);
  ok(one.rest === null && !one.down.length, 'נייר אחד: בלי "שאר"');
}
