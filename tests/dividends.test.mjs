/* דיבידנדים: שיוך לנייר, מס, קיזוז תיקונים, והתאמה למסך "מס ועמלות". סינתטי. */
import { section, ok, eq } from './lib.mjs';
import { dividends, dividendYears, dividendSymbols, dividendYtd, dividendSymbol, sumDividends, NO_SYMBOL } from '../js/engines/dividends.js';
import { friction } from '../js/engines/friction.js';
import { Classifier } from '../js/engines/classifier.js';

const near = (a, b, msg) => ok(Math.abs(a - b) < 1e-9, `${msg} (${a} / ${b})`);
const R = o => ({ Portfolio: 'Y', Currency: '$', Commission: 0, Qty: 0, TotalFX: 0, TotalILS: 0, Symbol: '99028', Name: '', ...o });
const div = (Date, sym, v, o) => R({ Date, Type: 'הפקדה דיבידנד מטח', Name: `דיב/ ${sym} US`, TotalFX: v, ...o });
const tax = (Date, sym, v, o) => R({ Date, Type: 'משיכת מס חול מטח', Name: `מסח/ ${sym} US`, TotalFX: -v, ...o });
section('דיבידנדים');
{
  const rows = Classifier.enrichAll([
    div('2024-03-20', 'IVV', 100), tax('2024-03-20', 'IVV', 25),
    div('2026-03-20', 'IVV', 40), tax('2026-03-20', 'IVV', 10), div('2026-03-20', 'IVV', 20, { Portfolio: 'D' }), tax('2026-03-20', 'IVV', 5, { Portfolio: 'D' }),
    div('2026-05-01', 'QQQ', 8, { Portfolio: 'A' }), div('2026-05-01', 'QQQ', -8, { Portfolio: 'A' }), div('2026-05-01', 'QQQ', 7, { Portfolio: 'A' }),
    div('2026-06-01', 'NVDA', 3, { Portfolio: 'A' }), div('2026-06-01', 'NVDA', -3, { Portfolio: 'A' }),
    div('2026-07-01', 'X', 4, { Symbol: 'MSFT', Name: 'MSFT CASH DIVIDEND USD 0.83 PER SHARE' }),
    R({ Date: '2026-02-01', Type: 'קניה חול מטח', Symbol: 'IVV', Name: 'IVV US', Qty: 1, ExecutionRate: 500, TotalFX: -500 }),
  ]);
  const D = dividends(rows), T = sumDividends(D.list), F = friction(rows, {});
  eq(D.list.length, 5, 'תשלום לכל יום, תיק ונייר; שורה ותיקון שלה מתקזזים');
  eq(D.list.find(x => x.symbol === 'QQQ').gross, 7, 'תיקון באותו יום: נשאר הסכום הנכון');
  ok(!D.list.some(x => x.symbol === 'NVDA'), 'תשלום שבוטל לא מוצג');
  eq(D.list[0].symbol, 'MSFT', 'IBKR: הסימול מהשורה עצמה');
  near(T.gross, F.years.reduce((s, y) => s + y.income.dividend.usd, 0), 'לפני מס = הדיבידנד במסך מס ועמלות');
  near(T.tax, F.years.reduce((s, y) => s + y.costs.divTax.usd, 0), 'המס = מס הדיבידנד במסך מס ועמלות');
  const Y = dividendYears(D.list);
  eq(Y.map(y => y.key).join(), '2024,2025,2026', 'שנה בלי דיבידנד מופיעה, עם 0');
  near(Y.reduce((s, y) => s + y.net, 0), T.net, 'סכום השנים = הסך'); near(dividendSymbols(D.list).reduce((s, x) => s + x.net, 0), T.net, 'סכום הניירות = הסך');
  eq(dividendSymbols(D.list)[0].key, 'IVV', 'הנייר הגדול ראשון');
  const P = dividendYtd([...D.list, { date: '2025-01-05', gross: 9, tax: 0, net: 9 }, { date: '2025-12-30', gross: 50, tax: 0, net: 50 }], '2026-04-01');
  near(P.now.net, 45, 'השנה עד היום'); near(P.prev.net, 9, 'השנה שעברה עד אותו תאריך, לא כולה');
  eq(dividendSymbol({ Symbol: '99028', Name: 'משהו אחר' }), NO_SYMBOL, 'שם לא מוכר לא מנוחש');
}
