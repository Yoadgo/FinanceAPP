/* המספרים של מסך האחזקות: שווי לפני חוב, רווח, שינוי יומי, והגרף (engines/holdingsSummary.js). */
import { section, ok, eq } from './lib.mjs';
import { priceFrom, valuePositions, summarizeHoldings, holdingsSeries } from '../js/engines/holdingsSummary.js';
import { groupBySymbol } from '../js/engines/holdingsGroup.js';
import { Classifier } from '../js/engines/classifier.js';
import { makeFxSeries } from '../js/engines/fx.js';
import { investSeries } from '../js/engines/series.js';

const near = (a, b, msg) => ok(Math.abs(a - b) < 1e-6, `${msg} — קיבלתי ${a}, ציפיתי ${b}`);
const p = (portfolio, symbol, qty, avg) => ({ portfolio, symbol, qty, avgCost: avg, totalCost: qty * avg, lots: [], realizedPnl: 0 });
const Q = { AAA: { price: 110, change: 10, asOf: '2026-12-21' }, BBB: { price: 45, change: -10, asOf: '2026-12-21' } };

section('אחזקות — שלושת המספרים');
{
  const pos = valuePositions([p('Y', 'AAA', 10, 80), p('D', 'AAA', 10, 100), p('Y', 'BBB', 20, 50), p('D', 'NOPX', 5, 100)], s => Q[s] || null);
  const s = summarizeHoldings(pos);
  eq(s.value, 1100 + 1100 + 900 + 500, 'שווי: נייר בלי מחיר נספר לפי עלות');
  eq(s.cost, 800 + 1000 + 1000 + 500, 'עלות כוללת');
  eq(s.pnl, 300 + 100 - 100, 'רווח: רק ניירות עם מחיר');
  near(s.pnlPct, 300 / 2800 * 100, 'אחוז הרווח — על העלות של אותם ניירות');
  near(s.dayUsd, 100 + 100 - 100, 'שינוי היום בדולרים');
  near(s.dayPct, 100 / 3000 * 100, 'שינוי היום באחוזים — על השווי אתמול');
  eq(s.unpriced.join(), 'NOPX', 'הנייר בלי מחיר מדווח בשמו');
  near(pos.reduce((a, x) => a + x.weight, 0), 100, 'המשקלים (לפי שווי) מסתכמים ל-100');
  const g = groupBySymbol(pos);
  ok(g.find(x => x.symbol === 'NOPX').pnl === null, 'נייר לפי עלות: רווח מקף, לא 0');
  near(g[0].weight, 2200 / 3600 * 100, 'משקל נייר = סכום התיקים');
  const none = summarizeHoldings(valuePositions([p('Y', 'NOPX', 1, 5)], () => null));
  ok(none.pnl === null && none.dayUsd === null, 'בלי אף מחיר: רווח ושינוי יומי ריקים');
}

section('מחיר מההיסטוריה');
{
  const H = (a, b) => [{ date: a, close: 100 }, { date: b, close: 120 }];
  near(priceFrom(null, H('2026-12-17', '2026-12-18')).change, 20, 'סגירות סמוכות — שינוי יומי');
  ok(priceFrom(null, H('2026-11-12', '2026-12-16')).change === null, 'פער של חודש אינו שינוי יומי');
  eq(priceFrom({ price: 7, changePct: 1, asOf: 'x' }, H('2026-12-17', '2026-12-18')).price, 7, 'הציטוט גובר על ההיסטוריה');
  ok(priceFrom(null, undefined) === null, 'אין מחיר בכלל');
}

section('הגרף: שווי לפני חוב, רווח אחרי חוב');
{
  /* תיק Y: הפקדה 1,000$ (שער 4), קנייה ב-1,500$ → חוב 500$. תיק D: הפקדה 300$, מזומן. */
  const row = (o) => ({ Name: '', Symbol: '', Qty: 0, ExecutionRate: 0, Currency: '', Commission: 0, TotalFX: 0, TotalILS: 0, CashBalanceILS: 0, ...o });
  const rows = Classifier.enrichAll([
    row({ Commission: 0, Fees: 0, EstimatedTax: 0, Date: '2026-01-05', Portfolio: 'Y', Type: 'העברה מזומן בשח', Name: 'העברה רגילה', Symbol: '900', Currency: '₪', TotalILS: 4000, CashBalanceILS: 4000 }),
    row({ Commission: 0, Fees: 0, EstimatedTax: 0, Date: '2026-01-05', Portfolio: 'D', Type: 'העברה מזומן בשח', Name: 'העברה רגילה', Symbol: '900', Currency: '₪', TotalILS: 1200, CashBalanceILS: 1200 }),
    row({ Commission: 0, Fees: 0, EstimatedTax: 0, Date: '2026-01-06', Portfolio: 'Y', Type: 'קניה חול מטח', Name: 'AAA', Symbol: 'AAA', Qty: 15, ExecutionRate: 100, Currency: '$', TotalFX: -1500 }),
  ]);
  const fx = makeFxSeries(['2026-01-05', '2026-01-06', '2026-01-07'].map(date => ({ date, rate: 4 })));
  const S = investSeries(rows, { AAA: [{ date: '2026-01-06', close: 100 }, { date: '2026-01-07', close: 120 }] }, fx, 'IVV');
  const last = a => a[a.length - 1].value;
  near(last(S.holdings), 1800, 'סכום הניירות');
  near(last(S.debt), 500, 'החוב — רק של התיק שבמינוס');
  near(last(S.assets), 2100, 'שווי לפני חוב = ניירות + המזומן של התיק השני');
  near(last(S.value), 1600, 'השווי נטו לא השתנה');
  const C = holdingsSeries(S, 1950);
  near(last(C.assets), 2250, 'הנקודה האחרונה מתיישרת למחיר החי');
  near(last(C.pnl), 1600 + 150 - 1300, 'רווח = אחרי החוב, פחות ההפקדות');
  near(C.debt, 500, 'חוב'); near(C.cash, 300, 'מזומן');
  near(C.assets[C.assets.length - 2].value, 2100, 'רק הנקודה האחרונה זזה');
}
