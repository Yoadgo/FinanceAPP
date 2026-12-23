/* תנועות: שינוי באחזקות, שורה אחת לפעולה, ושאר הרישומים. */
import { section, ok, eq as same } from './lib.mjs';
import { holdingChanges, tradeGroups, otherEntries, lastByPortfolio } from '../js/engines/ledger.js';
import { PortfolioEngine } from '../js/engines/fifo.js';
import { Classifier } from '../js/engines/classifier.js';

const R = o => ({ Portfolio: 'A', Currency: '$', Commission: 0, Fees: 0, TotalFX: 0, TotalILS: 0, EstimatedTax: 0, ExecutionRate: 0, Qty: 0, Name: '', Symbol: '', ...o });
const buy = (Date, Symbol, Qty, p, o = {}) => R({ Date, Type: 'קניה חול מטח', Symbol, Name: `${Symbol} US`, Qty, ExecutionRate: p, TotalFX: -Qty * p - 5, Commission: 5, ...o });
const sell = (Date, Symbol, Qty, p, o = {}) => R({ Date, Type: 'מכירה חול מטח', Symbol, Name: `${Symbol} US`, Qty, ExecutionRate: p, TotalFX: Qty * p - 5, Commission: 5, ...o });
const eq = (a, b, m) => (typeof b === 'object' && b ? same(JSON.stringify(a), JSON.stringify(b), m) : same(a, b, m));
const near = (a, b, m) => ok(Math.abs(a - b) < 1e-6, `${m} — קיבלתי ${a}, ציפיתי ${b}`);
const rows = Classifier.enrichAll([
  buy('2026-08-01', 'QQQ', 10, 600), buy('2026-08-01', 'AMD', 20, 400), buy('2026-08-03', 'ETHA', 30, 10),
  buy('2026-11-02', 'QQQ', 4, 650), buy('2026-11-02', 'QQQ', 2, 660, { Portfolio: 'B' }),
  buy('2026-11-03', 'IREN', 400, 21), buy('2026-11-03', 'IREN', 400, 23),
  sell('2026-11-03', 'IREN', 500, 22), sell('2026-11-03', 'IREN', 300, 24),
  sell('2026-11-10', 'AMD', 15, 500),
  R({ Date: '2026-11-15', Type: 'הפחתת הון', Symbol: 'ETHA', Name: 'ETHA US', Qty: -20 }),
  sell('2026-11-20', 'ETHA', 4, 33),
  R({ Date: '2026-11-21', Type: 'קניה שח', Symbol: '99028', Name: 'B USD/ILS 3.400', Qty: 1000, ExecutionRate: 340, Currency: '₪', TotalILS: -3400 }),
  R({ Date: '2026-11-22', Type: 'הפקדה', Symbol: '9992985', Name: 'מגן מס', Qty: 120, ExecutionRate: 100, Currency: '₪' }),
  R({ Date: '2026-11-23', Type: 'הפקדה', Symbol: '9992985', Name: 'מס עתידי', Qty: 50, ExecutionRate: 100, Currency: '₪' }),
]);

section('תנועות: מה השתנה באחזקות');
{
  const C = holdingChanges(rows, '2026-10-01'), g = s => C.find(x => x.symbol === s);
  eq([g('QQQ').before, g('QQQ').after], [10, 16], 'QQQ בשני תיקים: 10 → 16');
  eq([g('AMD').before, g('AMD').after], [20, 5], 'AMD: 20 → 5');
  near(g('AMD').value, -7500, 'שווי השינוי: 15 × $500');
  ok(!g('IREN'), 'נפתח ונסגר בתוך הטווח — לא מופיע');
  near(g('ETHA').before, 10, 'איחוד 1:3 בתוך הטווח: גם הפתיחה ביחידות החדשות (30 → 10)');
  near(g('ETHA').after, 6, 'ETHA: 10 → 6, ולא ירידה של 24');
  eq(holdingChanges(rows, '2026-12-01'), [], 'אין עסקאות בטווח — ריק');
  ok(holdingChanges(rows).every(x => x.before === 0), 'כל ההיסטוריה: מתחילים מאפס');
}

section('תנועות: שורה אחת לפעולה');
{
  const T = tradeGroups(rows, rows), g = (s, side, d) => T.find(x => x.symbol === s && x.side === side && (!d || x.date === d));
  const iren = g('IREN', 'sell');
  eq(iren.fills.length, 2, 'שתי מכירות באותו יום — שורה אחת');
  eq(iren.qty, 800, 'הכמות נסכמת');
  near(iren.price, 22.75, 'מחיר ממוצע משוקלל');
  near(iren.pnl, 800 * (22.75 - 22), 'הרווח במכירה, לפני עמלות');
  eq(iren.commission, 10, 'העמלות נסכמות');
  eq(T.filter(x => x.symbol === 'QQQ' && x.date === '2026-11-02').length, 2, 'תיקים שונים לא מתאחדים');
  const amd = g('AMD', 'sell');
  eq([amd.bought.first, amd.bought.days], ['2026-08-01', 101], 'AMD: מתי נקנה וכמה זמן הוחזק');
  near(amd.pnlPct, 25, 'AMD: +25%');
  near(g('AMD', 'buy').heldQty, 5, 'קנייה: נשארו 5 מתוך 20');
  near(g('ETHA', 'sell').bought.price, 30, 'מחיר הקנייה ביחידות שאחרי האיחוד ($10 → $30)');
  near(g('ETHA', 'buy').heldQty, 18, 'ובשורת הקנייה — ביחידות שלה: 60% מ-30');
  const total = PortfolioEngine.computeClosedTrades(rows).reduce((a, t) => a + t.pnl, 0);
  near(T.filter(x => x.side === 'sell').reduce((a, x) => a + x.pnl, 0), total, 'סכום השורות = הרווח הממומש של המנוע');
  eq(g('QQQ', 'buy', '2026-08-01').pnl, null, 'לא נמכר — אין רווח, ולא 0');
}

section('תנועות: שאר הרישומים');
{
  const O = otherEntries(rows), k = t => O.find(x => x.kind.startsWith(t));
  near(k('המרת').conv.rate, 3.4, 'שער ההמרה בשקלים, לא באגורות');
  eq([k('המרת').conv.usd, k('המרת').amount, k('המרת').cur], [1000, -3400, 'ILS'], 'נקנו $1,000 ב-₪3,400');
  eq([k('זיכוי מס').tab, k('זיכוי מס').amount], ['tax', 120], 'מגן מס = זיכוי');
  eq(k('מס עתידי').tab, 'internal', 'מס עתידי — רישום פנימי, רק ב"הכול"');
  eq(k('פיצול').shares, -20, 'איחוד: השינוי בכמות');
  eq(O.length, 4, 'קניות ומכירות לא כאן');
  eq(lastByPortfolio(rows), [{ portfolio: 'A', date: '2026-11-23' }, { portfolio: 'B', date: '2026-11-02' }], 'עד מתי נקלט כל תיק');
}
