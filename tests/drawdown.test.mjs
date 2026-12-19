/* רווח נטו, השיא שלו, וירידה מהשיא (engines/drawdown.js).
   הבדיקה החשובה: יום משיכה לא יוצר נפילה — לא ברווח ולא בירידה מהשיא. */
import { section, ok, eq } from './lib.mjs';
import { Classifier } from '../js/engines/classifier.js';
import { makeFxSeries } from '../js/engines/fx.js';
import { investSeries, depositsUsd } from '../js/engines/series.js';
import { pnlDrawdown, drawdownSummary } from '../js/engines/drawdown.js';

const near = (a, b, msg, tol = 1e-6) => ok(a !== null && a !== undefined && Math.abs(a - b) <= tol, `${msg} — קיבלתי ${a}, ציפיתי ${b}`);
const pts = (arr, key = 'value') => arr.map(([time, v]) => ({ time, [key]: v }));

section('רווח נטו ושיא — סדרה מלאכותית');
{
  /* הפקדה 1,000 → עלייה ל-1,200 → משיכה 500 ביום שטוח → ירידה ל-600 → עלייה ל-800 */
  const value = pts([['2026-01-01', 1000], ['2026-01-02', 1200], ['2026-01-03', 700], ['2026-01-04', 600], ['2026-01-05', 800]]);
  const invested = pts([['2026-01-01', 1000], ['2026-01-02', 1000], ['2026-01-03', 500], ['2026-01-04', 500], ['2026-01-05', 500]]);
  const deposits = [{ date: '2026-01-01', usd: 1000 }, { date: '2026-01-03', usd: -500 }];
  const P = pnlDrawdown({ value, invested, deposits });
  const at = d => P.find(p => p.time === d);
  eq(P.length, 5, 'נקודה לכל יום');
  near(at('2026-01-01').pnl, 0, 'יום ההפקדה: רווח 0');
  near(at('2026-01-02').pnl, 200, 'עלייה ל-1,200: רווח 200');
  near(at('2026-01-03').pnl, 200, 'משיכה של 500 ביום שטוח: הרווח לא זז');
  near(at('2026-01-03').ddPct, 0, 'משיכה של 500 ביום שטוח: אין ירידה מהשיא');
  near(at('2026-01-03').flow, -500, 'התזרים של יום המשיכה נרשם');
  near(at('2026-01-04').pnl, 100, 'ירידה ל-600: רווח 100');
  near(at('2026-01-04').hwm, 200, 'השיא נשאר 200');
  near(at('2026-01-04').ddPct, (600 / 700 - 1) * 100, 'הירידה מהשיא = תשואת היום, לא הירידה בדולרים');
  near(at('2026-01-05').hwm, 300, 'רווח חדש של 300 = שיא חדש');
  /* 1.2 × 1 × (6/7) × (8/6) = 1.3714 > 1.2 → שיא חדש גם במדד */
  near(at('2026-01-05').ddPct, 0, 'מדד התשואה חזר לשיא');
  ok(P.every(p => p.ddPct <= 1e-9), 'הירידה מהשיא אף פעם לא חיובית');
}

section('תזרים ביום בלי נקודה (סוף שבוע) נכנס ליום הבא');
{
  const value = pts([['2026-01-02', 1000], ['2026-01-05', 1500]]);
  const invested = pts([['2026-01-02', 1000], ['2026-01-05', 1500]]);
  const P = pnlDrawdown({ value, invested, deposits: [{ date: '2026-01-02', usd: 1000 }, { date: '2026-01-03', usd: 500 }] });
  near(P[1].flow, 500, 'ההפקדה של שבת נספרת ביום שני');
  near(P[1].index, 1, 'הפקדה היא לא תשואה');
}

section('תיק ריק — אין חלוקה באפס');
{
  const value = pts([['2026-01-01', 0], ['2026-01-02', 1000], ['2026-01-03', 1100]]);
  const invested = pts([['2026-01-01', 0], ['2026-01-02', 1000], ['2026-01-03', 1000]]);
  const P = pnlDrawdown({ value, invested, deposits: [{ date: '2026-01-02', usd: 1000 }] });
  ok(P.every(p => isFinite(p.index) && isFinite(p.ddPct)), 'כל הערכים סופיים');
  near(P[2].index, 1.1, 'התשואה מתחילה מהיום שיש בו כסף');
  eq(pnlDrawdown({ value: [], invested: [], deposits: [] }).length, 0, 'בלי נתונים — מערך ריק');
}

section('סיכום לטווח');
{
  const value = pts([['2026-01-01', 1000], ['2026-01-02', 1200], ['2026-01-03', 900], ['2026-01-04', 1000]]);
  const invested = pts([['2026-01-01', 1000], ['2026-01-02', 1000], ['2026-01-03', 1000], ['2026-01-04', 1000]]);
  const P = pnlDrawdown({ value, invested, deposits: [{ date: '2026-01-01', usd: 1000 }] });
  const X = drawdownSummary(P, '2026-01-03', '2026-01-04');
  eq(X.peakDay, '2026-01-02', 'השיא נמדד מכל ההיסטוריה, גם לפני הטווח');
  near(X.offPeak, -200, 'רחוק מהשיא ב-200');
  near(X.worst.ddPct, -25, 'הירידה הגדולה בטווח: 25%');
  eq(drawdownSummary(P, '2027-01-01', '2027-02-01'), null, 'טווח בלי נתונים — null');
}

section('על הסדרות האמיתיות של investSeries — יום משיכה');
{
  const R = o => ({ Portfolio: 'Y', Currency: '$', Commission: 0, Fees: 0, TotalFX: 0, TotalILS: 0, EstimatedTax: 0, ExecutionRate: 0, Qty: 0, Name: '', Symbol: '', CashBalanceILS: 0, ...o });
  const fx = makeFxSeries(Array.from({ length: 60 }, (_, i) => ({ date: new Date(Date.UTC(2026, 7, 20 + i)).toISOString().slice(0, 10), rate: 4 })));
  const rows = Classifier.enrichAll([
    R({ Date: '2026-09-01', Type: 'העברה מזומן בשח', Currency: '₪', TotalILS: 4000, CashBalanceILS: 4000 }),          // +$1,000
    R({ Date: '2026-09-01', Type: 'קניה חול מטח', Symbol: 'XX', Name: 'XX US', Qty: 10, ExecutionRate: 100, TotalFX: -1000 }),
    R({ Date: '2026-09-03', Type: 'העברה מזומן בשח', Currency: '₪', TotalILS: -800, CashBalanceILS: 3200 }),          // −$200
  ]);
  const hist = { XX: [['2026-09-01', 100], ['2026-09-02', 110], ['2026-09-03', 110], ['2026-09-04', 99]].map(([date, close]) => ({ date, close })) };
  const S = investSeries(rows, hist, fx, 'XX');
  const P = pnlDrawdown({ value: S.value, invested: S.invested, deposits: depositsUsd(rows, fx) });
  const at = d => P.find(p => p.time === d) || {};
  near(at('2026-09-02').pnl, 100, '2.9: רווח $100');
  near(at('2026-09-03').pnl, 100, '3.9 (משיכה $200, מחיר לא זז): הרווח נשאר $100', 1e-4);
  near(at('2026-09-03').ddPct, 0, '3.9: המשיכה לא יוצרת ירידה מהשיא', 1e-6);
  near(at('2026-09-04').ddPct, (790 / 900 - 1) * 100, '4.9: הנייר ירד 10% — התיק (עם מזומן שלילי) ירד 12.2%', 1e-4);
  near(at('2026-09-04').hwm, 100, '4.9: השיא עדיין $100', 1e-4);
}
