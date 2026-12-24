/* הטריידים של נייר — מנוע. הבדיקה המרכזית: הסכום שלהם = הרווח של הכרטיס. */
import { section, ok, eq } from './lib.mjs';
import { stockTrades, stockBars, tradeStats, openBuys, costView, movingAverage, AFTER_DAYS } from '../js/engines/trades.js';
import { stockSummary, stockYears } from '../js/engines/stock.js';
import { efficiency } from '../js/engines/efficiency.js';
import { Classifier } from '../js/engines/classifier.js';

const near = (a, b, t) => ok(Math.abs(a - b) < 1e-6, `${t} (${a} מול ${b})`);
const T = o => ({ Portfolio: 'Y', Currency: '$', Fees: 0, TotalILS: 0, TotalFX: 0, EstimatedTax: 0, Commission: 5, Name: `${o.Symbol} US`, Symbol: 'ZS', ...o });
const buy = (Date, Qty, ExecutionRate, o) => T({ Date, Type: 'קניה חול מטח', Qty, ExecutionRate, TotalFX: -Qty * ExecutionRate - 5, ...o });
const sell = (Date, Qty, ExecutionRate, o) => T({ Date, Type: 'מכירה חול מטח', Qty, ExecutionRate, TotalFX: Qty * ExecutionRate - 5, ...o });
/* סגירה לכל יום חול */
const series = (from, n, f) => { const out = []; for (let t = Date.parse(from); out.length < n; t += 86400000) { const d = new Date(t); if (d.getUTCDay() % 6) out.push({ date: d.toISOString().slice(0, 10), close: f(out.length) }); } return out; };

section('טריידים: מ-0 מניות עד 0 מניות');
{
  const rows = Classifier.enrichAll([
    buy('2026-01-05', 10, 100), buy('2026-01-07', 10, 110, { Portfolio: 'D' }), sell('2026-01-12', 10, 120), sell('2026-01-14', 10, 90, { Portfolio: 'D' }),
    buy('2026-02-02', 20, 100), sell('2026-02-02', 20, 103),
    buy('2026-04-01', 10, 100),
  ]);
  const closes = series('2026-01-01', 75, i => 100 + (i % 7)), bench = series('2026-01-01', 75, i => 500 + i);
  const R = stockTrades('ZS', rows, closes, { price: 130, asOf: '2026-04-16', bench }), [a, b, c] = R.trades;
  eq(R.trades.length, 3, 'שלושה טריידים: שני תיקים ביחד, מסחר יומי, ואחד פתוח');
  eq(`${a.start} ${a.end} ${a.open}`, '2026-01-05 2026-01-14 false', 'הטרייד נסגר רק כשאין מניות באף תיק');
  near(a.pnl, 200 - 200 - 20, 'רווח אחרי עמלות');
  eq(a.size, 2100, 'הכסף שהיה בפנים בשיא: שתי הקניות יחד');
  eq(a.actions.map(x => x.held).join(), '10,20,10,0', 'כמה נשאר אחרי כל פעולה');
  eq(`${a.avgBuy}|${a.avgSell}|${a.lastSell}`, '105|105|90', 'מחירים ממוצעים, והמכירה האחרונה');
  ok(a.peak >= a.pnl && a.low <= a.pnl && a.peak > 0, 'התוצאה בין השפל לשיא');
  eq(`${b.start === b.end} ${b.calDays} ${b.size}`, 'true 0 2000', 'נכנס ויצא באותו יום: טרייד אחד, והכסף = הקנייה');
  near(b.pnl, 60 - 10, 'רווח במסחר יומי');
  ok(c.open && c.end === '2026-04-16', 'הפתוח נמדד עד המחיר החי');
  near(c.pnl, 300 - 5, 'הפתוח לפי המחיר החי, לא לפי הסגירה האחרונה');
  const S = stockSummary('ZS', rows, { price: 130 }), sum = k => R.trades.reduce((x, t) => x + t[k], 0);
  near(sum('pnl'), S.net, 'סכום הטריידים = הרווח של הכרטיס'); near(sum('fees'), S.commissions, 'סכום העמלות = העמלות של הכרטיס');
  const E = efficiency(rows, { ZS: closes, IVV: bench }, { bench: 'IVV' }).bySymbol.find(x => x.symbol === 'ZS');
  near(sum('bench'), E.benchPnl, 'סכום המדד לטריידים = המדד של הכרטיס');
  const i = closes.findIndex(x => x.date > a.end);
  near(a.after, closes[i + AFTER_DAYS - 1].close / 90 - 1, `המחיר ${AFTER_DAYS} ימי מסחר אחרי המכירה האחרונה`);
  eq(c.after, null, 'טרייד פתוח: אין "אחרי היציאה"');
  eq(stockTrades('ZS', rows, closes.filter(x => x.date < '2026-02-10'), { price: 130, asOf: '2026-02-09' }).trades[1].after, null, 'עוד לא עברו מספיק ימים: ריק, לא 0');
  eq(stockTrades('ZS', rows, closes, { price: 130 }).trades[0].bench, null, 'בלי מחירי מדד: ריק, לא 0');
  const st = tradeStats(R.trades); eq(`${st.closed}|${st.wins}|${st.avgWin}|${st.avgLoss}`, '2|1|50|-20', 'סטטיסטיקה רק על מה שנסגר');
  const B = stockBars(closes, R.days);
  eq(B[0].cum, 0, 'לפני הקנייה הראשונה הרווח 0'); near(B[B.length - 1].cum, S.net, 'קו הרווח נגמר ברווח של הכרטיס'); eq(B[B.length - 1].px, 130, 'והמחיר במחיר החי');
  near(B[B.length - 1].gain, 0.3, 'הרווח על מה שמוחזק: 130 מול עלות 100'); eq(B[0].gain, null, 'לא מוחזק: ריק, לא 0');
  const flat = series('2026-01-05', 20, () => 120), G = stockBars(flat, stockTrades('ZS', Classifier.enrichAll([buy('2026-01-05', 10, 100), sell('2026-01-20', 5, 120)]), flat).days).filter(q => q.gain !== null);
  ok(G.length > 5 && G.every(q => Math.abs(q.gain - 0.2) < 1e-9), 'מכירה חלקית לא מזיזה את הרווח באחוזים');
  eq(B[48].ma50, null, 'אין ממוצע 50 לפני 50 סגירות'); near(B[49].ma50, closes.slice(0, 50).reduce((x, q) => x + q.close, 0) / 50, 'ממוצע 50');
  eq(movingAverage(closes, 200).length, 0, 'פחות מ-n סגירות: אין ממוצע');
}

section('טריידים: בלי מחירים, ופיצול');
{
  const rows = Classifier.enrichAll([buy('2026-01-05', 10, 100), sell('2026-01-20', 4, 120)]);
  const R = stockTrades('ZS', rows, [], {});
  eq(R.trades.length, 1, 'בלי היסטוריה עדיין יש טרייד'); near(R.trades[0].pnl, stockYears('ZS', rows)[0].net + 6 * 20, 'לפי מחיר העסקה האחרונה');
  eq(stockTrades('QQQ', rows, []).trades.length, 0, 'נייר בלי עסקאות: ריק');
  /* נמכר לפני פיצול 1:3, ותיק אחר החזיק דרכו: המחירים של שניהם על אותו קו (TSLA, 2022) */
  const split = Classifier.enrichAll([buy('2026-01-05', 10, 300), sell('2026-01-20', 10, 330), buy('2026-01-05', 10, 300, { Portfolio: 'D' }), T({ Date: '2026-02-02', Type: 'הטבה', Qty: 20, ExecutionRate: 0, Commission: 0, Portfolio: 'D' }), sell('2026-03-02', 30, 120, { Portfolio: 'D' })]);
  const S = stockTrades('ZS', split, []), t = S.trades[0];
  eq(t.actions.map(a => `${a.side}:${a.qty}@${Math.round(a.price)}`).join(' '), 'buy:60@100 sell:30@110 sell:30@120', 'כמות ומחיר של היום גם במכירה שלפני הפיצול');
  near(t.pnl, 300 + 600 - 20, 'הכסף לא משתנה'); eq(stockSummary('ZS', split, {}).avgBuy, 100, 'גם מחיר הקנייה הממוצע');
}

section('מה מוחזק: כל קנייה, והמחיר מול העלות');
{
  const rows = Classifier.enrichAll([buy('2026-01-05', 10, 100), buy('2026-01-05', 10, 120), buy('2026-02-02', 20, 200)]);
  const L = openBuys('ZS', rows, 150);
  eq(L.map(l => `${l.date}:${l.qty}@${l.price}`).join(' '), '2026-01-05:20@110 2026-02-02:20@200', 'שורה אחת ליום קנייה'); near(L[1].gain, -0.25, 'מול המחיר היום');
  const c = costView(155, L, 150); eq(c.inProfit, 0.5, 'חצי מהמניות נקנו בפחות'); near(c.need, 155 / 150 - 1, 'כמה חסר כדי לחזור לעלות');
  eq(costView(155, L, null), null, 'בלי מחיר: ריק');
}
