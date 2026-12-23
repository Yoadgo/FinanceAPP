/* התאמת היסטוריית מחירים לפיצול/איחוד שקרה אחרי צילום ההיסטוריה (19.12.2026, ETHA). */
import { section, ok, eq } from './lib.mjs';
import { splitEvents, adjustHistory, applyMarketSplits, detectSplits } from '../js/engines/splits.js';
import { PortfolioEngine } from '../js/engines/fifo.js';
import { dailyPnl } from '../js/engines/periods.js';
import { Classifier } from '../js/engines/classifier.js';

const T = o => ({ Portfolio: 'Y', Currency: '$', Commission: 0, Fees: 0, TotalFX: 0, TotalILS: 0, CashBalanceILS: 0, EstimatedTax: 0, ExecutionRate: 0, Qty: 0, Name: '', ...o });
const rows = Classifier.enrichAll([
  T({ Date: '2026-06-10', Type: 'קניה חול מטח', Symbol: 'ETHA', Qty: 1250, ExecutionRate: 20, TotalFX: -25000 }),
  T({ Date: '2026-06-10', Type: 'קניה חול מטח', Symbol: 'ETHA', Qty: 100, ExecutionRate: 20, TotalFX: -2000, Portfolio: 'D' }),
  T({ Date: '2026-10-06', Type: 'הפחתת הון', Symbol: 'ETHA', Qty: -833.33 }),
  T({ Date: '2026-10-06', Type: 'הפחתת הון', Symbol: 'ETHA', Qty: -66.67, Portfolio: 'D' }),
  T({ Date: '2026-10-14', Type: 'מכירה חול מטח', Symbol: 'ETHA', Qty: -0.67, ExecutionRate: 56, TotalFX: 37.52 }),
  // פיצול ישן שההיסטוריה כבר מותאמת אליו
  T({ Date: '2022-01-01', Type: 'קניה חול מטח', Symbol: 'TSLA', Qty: 10, ExecutionRate: 900, TotalFX: -9000 }),
  T({ Date: '2022-08-25', Type: 'הטבה', Symbol: 'TSLA', Qty: 20 }),
]);

section('פיצולים: אירועים מהתנועות');
{
  const ev = splitEvents(rows);
  eq(ev.ETHA.length, 1, 'איחוד באותו יום בשני תיקים = אירוע אחד');
  eq(Math.round(ev.ETHA[0].ratio * 1000) / 1000, 0.333, 'ETHA: יחס 1/3');
  eq(ev.TSLA[0].ratio, 3, 'TSLA: פיצול 1:3 → יחס 3');
}

section('פיצולים: התאמת היסטוריה');
{
  const history = {
    ETHA: [{ date: '2026-10-02', close: 20.1 }, { date: '2026-10-05', close: 20.4 }, { date: '2026-11-16', close: 45 }, { date: '2026-12-18', close: 33.84 }],
    TSLA: [{ date: '2022-08-24', close: 297 }, { date: '2022-08-25', close: 296 }, { date: '2022-08-26', close: 288 }],   // כבר מותאם
  };
  const { history: h, applied } = adjustHistory(history, rows);
  eq(applied.length, 1, 'רק ETHA הותאם');
  eq(Math.round(h.ETHA[1].close * 100) / 100, 61.2, 'ETHA לפני 6.10: $20.40 × 3 = $61.20');
  eq(h.ETHA[2].close, 45, 'אחרי האיחוד — בלי שינוי');
  eq(h.TSLA[0].close, 297, 'TSLA לא מותאם פעמיים');
  eq(history.ETHA[1].close, 20.4, 'המקור לא השתנה');
  // בלי סגירה אחרי האיחוד — מחיר העסקה הראשונה אחריו מכריע
  const r2 = adjustHistory({ ETHA: history.ETHA.slice(0, 2) }, rows);
  eq(r2.applied.length, 1, 'בלי סגירה אחרי — מחיר המכירה ($56) מכריע שזה גולמי');
  // היסטוריה שכבר מותאמת לאיחוד — לא נוגעים
  const r3 = adjustHistory({ ETHA: [{ date: '2026-10-05', close: 61 }, { date: '2026-10-06', close: 59 }] }, rows);
  eq(r3.applied.length, 0, 'היסטוריה שכבר מותאמת לאיחוד — לא נוגעים');
}

section('פיצולים שלא רשומים בתנועות');
{
  const B = (o) => T({ Type: 'קניה חול מטח', ...o }), S = (o) => T({ Type: 'מכירה חול מטח', ...o });
  const near = (a, b, m) => ok(Math.abs(a - b) < 1e-6, `${m} — קיבלתי ${a}, ציפיתי ${b}`);
  const last = (R, h) => { const x = dailyPnl(R, h).days; return Object.fromEntries(x.map(d => [d.date, d])); };

  /* א. נקנה ונמכר לפני הפיצול. בפועל: 6 × $200 = $1,200, נמכר ב-$250 → רווח $300 */
  const nv = Classifier.enrichAll([
    B({ Date: '2022-04-19', Symbol: 'NVDA', Qty: 6, ExecutionRate: 200, TotalFX: -1200 }),
    S({ Date: '2022-04-22', Symbol: 'NVDA', Qty: -6, ExecutionRate: 250, TotalFX: 1500 }),
    B({ Date: '2025-01-06', Symbol: 'NVDA', Qty: 3, ExecutionRate: 140, TotalFX: -420 }),
  ]);
  const hNv = { NVDA: [{ date: '2022-04-19', close: 20 }, { date: '2022-04-20', close: 22 }, { date: '2022-04-21', close: 24 }, { date: '2022-04-22', close: 25 }, { date: '2025-01-06', close: 140 }] };
  const mk = [{ symbol: 'NVDA', date: '2024-06-10', ratio: 10 }];
  near(last(nv, hNv)['2022-04-20'].mv, 132, 'הבאג: בלי הסבה השווי נמוך פי 10');
  const a = applyMarketSplits(nv, mk);
  near(last(a.rows, hNv)['2022-04-20'].mv, 1320, 'אחרי הסבה: 6 מניות × $220');
  near(last(a.rows, hNv)['2022-04-20'].pnlUsd, 120, 'רווח יומי: 6 × ($220 − $200)');
  near(PortfolioEngine.computeClosedTrades(a.rows)[0].pnl, 300, 'הרווח הממומש לא השתנה');
  near(PortfolioEngine.computePositions(a.rows)[0].qty, 3, 'קנייה אחרי הפיצול לא מוסבת');
  eq(nv[0].Qty, 6, 'שורות המקור לא השתנו');
  eq(a.fills.length, 0, 'אין השלמת כמות');

  /* ב. מוחזק ביום האיחוד, והקובץ עוד לא נקלט: 105 → 35 */
  const mE = [{ symbol: 'ETHA', date: '2026-10-06', ratio: 1 / 3 }];
  const withP = [...rows, ...Classifier.enrichAll([B({ Date: '2026-03-02', Symbol: 'ETHA', Qty: 105, ExecutionRate: 15, TotalFX: -1575, Portfolio: 'P' })])];
  const b = applyMarketSplits(withP, mE), pos = PortfolioEngine.computePositions(b.rows);
  const q = p => pos.find(x => x.symbol === 'ETHA' && x.portfolio === p);
  near(q('P').qty, 35, 'תיק שלא רשם: 105 ÷ 3');
  near(q('P').totalCost, 1575, 'העלות לא השתנתה');
  near(q('D').qty, 100 - 66.67, 'תיק שרשם — לפי הברוקר, לא פעמיים');
  eq(b.fills.map(x => x.portfolio).join(), 'P', 'רק P הושלם');
  eq(splitEvents(b.rows).ETHA.length, 1, 'עדיין אירוע אחד');
  const real = applyMarketSplits([...withP, ...Classifier.enrichAll([T({ Date: '2026-10-08', Type: 'הפחתת הון', Symbol: 'ETHA', Qty: -70, Portfolio: 'P' })])], mE);
  eq(real.fills.length, 0, 'הקובץ האמיתי נקלט (גם באיחור) → אין השלמה');
  /* קנייה באותו יום שבו הפיצול הושלם: כבר במחיר החדש, לא מוכפלת */
  const same = applyMarketSplits(Classifier.enrichAll([B({ Date: '2026-10-06', Symbol: 'ETHA', Qty: 10, ExecutionRate: 60, TotalFX: -600 }), B({ Date: '2026-03-02', Symbol: 'ETHA', Qty: 30, ExecutionRate: 15, TotalFX: -450 })]), mE);
  near(PortfolioEngine.computePositions(same.rows)[0].qty, 20, '30÷3 + 10 שנקנו ביום האיחוד');

  /* הברוקר של A רשם את הפיצול באיחור, ו-B לא רשם בכלל. 10 מניות ב-$800 בכל תיק, 8:1 */
  [['2026-11-19'], ['2026-11-20'], ['2026-11-23'], ['2026-12-01']].forEach(([rec]) => {
    const R = Classifier.enrichAll([
      B({ Date: '2026-11-12', Symbol: 'SNDK', Qty: 10, ExecutionRate: 800, TotalFX: -8000, Portfolio: 'A' }),
      B({ Date: '2026-11-12', Symbol: 'SNDK', Qty: 10, ExecutionRate: 800, TotalFX: -8000, Portfolio: 'B' }),
      T({ Date: rec, Type: 'הטבה', Symbol: 'SNDK', Qty: 70, Portfolio: 'A' }),
    ]);
    const ms = [{ symbol: 'SNDK', date: '2026-11-19', ratio: 8 }];
    const hr = { SNDK: ['12', '13', '16', '17', '18'].map(d => ({ date: `2026-11-${d}`, close: 800 })).concat(['11-19', '11-20', '11-23', '11-24', '12-01', '12-02'].map(d => ({ date: `2026-${d}`, close: 100 }))) };
    const x = applyMarketSplits(R, ms), hh = adjustHistory(hr, x.rows, ms).history, days = dailyPnl(x.rows, hh).days;
    ok(days.every(d => Math.abs(d.mv - 16000) < 1e-6), `רישום ב-${rec}: השווי $16,000 בכל יום, לפני ואחרי`);
    ok(PortfolioEngine.computeEquityCurve(x.rows, hh, 3.3, 'day').filter(p => p.marketValue > 0).every(p => Math.abs(p.marketValue - 16000) < 1e-6), `רישום ב-${rec}: גם גרף השווי`);
  });

  /* ג. תיק אחד רשם, תיק אחר מכר לפני: לא מסבים (המנוע כבר מכפיל לפי הנייר) */
  const mix = [...rows, ...Classifier.enrichAll([B({ Date: '2026-06-10', Symbol: 'ETHA', Qty: 9, ExecutionRate: 20, TotalFX: -180, Portfolio: 'Z' }), S({ Date: '2026-06-12', Symbol: 'ETHA', Qty: -9, ExecutionRate: 21, TotalFX: 189, Portfolio: 'Z' })])];
  eq(applyMarketSplits(mix, mE).rows.find(r => r.Portfolio === 'Z').Qty, 9, 'נשאר כמו שהוא');

  /* ד. SNDK: מחירים גולמיים בלי אירוע בתנועות → הגרף רציף */
  const h = adjustHistory({ SNDK: [{ date: '2026-11-17', close: 797.28 }, { date: '2026-11-18', close: 776.24 }, { date: '2026-11-19', close: 94.4 }] }, [], [{ symbol: 'SNDK', date: '2026-11-19', ratio: 8 }]);
  near(h.history.SNDK[1].close, 97.03, 'SNDK 18.11: $776.24 ÷ 8');
  eq(adjustHistory(h.history, [], [{ symbol: 'SNDK', date: '2026-11-19', ratio: 8 }]).applied.length, 0, 'לא מותאם פעמיים');
}

section('המחיר קופץ יום מסחר אחרי התאריך הרשום');
{
  const raw = [['2026-11-25', 0.116], ['2026-11-27', 0.13], ['2026-11-30', 2.6], ['2026-12-01', 2.85]].map(([date, close]) => ({ date, close }));
  const mk = [{ symbol: 'INVZ', date: '2026-11-27', ratio: 0.05 }], r = adjustHistory({ INVZ: raw }, [], mk);
  eq(r.history.INVZ.map(x => +x.close.toFixed(2)).join(), '2.32,2.6,2.6,2.85', 'INVZ 1:20 — רציף');
  eq(adjustHistory(r.history, [], mk).applied.length, 0, 'לא מותאם פעמיים');
}

section('זיהוי פיצול מהמחירים');
{
  const J = x => JSON.stringify(x);
  const raw = { '2026-11-16': 809.12, '2026-11-17': 797.28, '2026-11-18': 776.24, '2026-11-19': 94.4, '2026-11-20': 79.24 };
  const sheet = [['2026-11-16', 101.14], ['2026-11-17', 99.66], ['2026-11-18', 97.03], ['2026-11-19', 94.4], ['2026-11-20', 79.24]];
  eq(J(detectSplits(raw, sheet).splits), J([{ date: '2026-11-19', ratio: 8 }]), 'SNDK 8:1');
  eq(J(detectSplits(raw, sheet.slice(0, 4)).splits), J([{ date: '2026-11-19', ratio: 8 }]), 'כבר בלילה של הפיצול');
  eq(detectSplits(raw, sheet.map(([d, v]) => [d, raw[d]])).splits.length, 0, 'צניחה אמיתית בלי התאמה בגיליון אינה פיצול');
  eq(J(detectSplits({ a: 20, b: 20.4, c: 60.89, d: 58 }, [['a', 60], ['b', 61.2], ['c', 60.89], ['d', 58]]).splits), J([{ date: 'c', ratio: 1 / 3 }]), 'איחוד 1:3');
  eq(detectSplits({ a: 10, b: 10, c: 80, d: 10 }, [['a', 10], ['b', 10], ['c', 10], ['d', 10]]).splits.length, 0, 'סגירה בודדת משובשת אינה פיצול');
  eq(detectSplits({ a: 10, b: 10, c: 10, d: 10 }, [['a', 7.3], ['b', 7.3], ['c', 10], ['d', 10]]).unclear.length, 1, 'יחס לא עגול מדווח ולא נרשם');
}
