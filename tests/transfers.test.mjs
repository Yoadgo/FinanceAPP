/* העברת מניות מתיק לתיק: אין מכירה, אין רווח ואין תזרים; העלות והתאריך נשמרים.
   הבדיקה המרכזית: אותן עסקאות בלי שום העברה (הכול בתיק אחד) נותנות אותם מספרים. */
import { section, ok, eq } from './lib.mjs';
import { Classifier } from '../js/engines/classifier.js';
import { PortfolioEngine as E } from '../js/engines/fifo.js';
import { resolveTransfers } from '../js/engines/transfers.js';
import { applyMarketSplits, splitEvents } from '../js/engines/splits.js';
import { investSeries, depositsUsd } from '../js/engines/series.js';
import { dailyPnl } from '../js/engines/periods.js';
import { efficiency } from '../js/engines/efficiency.js';
import { friction } from '../js/engines/friction.js';
import { stockSummary } from '../js/engines/stock.js';
import { stockTrades } from '../js/engines/trades.js';
import { holdingChanges, tradeGroups, otherEntries } from '../js/engines/ledger.js';
import { makeFxSeries } from '../js/engines/fx.js';

const A = 'איביאי-יועד', B = 'IBKR-יועד', S = 'GOOGL';
const t = (Date, side, Qty, px, Portfolio, x = {}) => ({ Date, Type: side === 'buy' ? 'קניה חול מטח' : 'מכירה חול מטח', Name: S, Symbol: S, Qty: side === 'buy' ? Qty : -Qty, ExecutionRate: px, Currency: '$',
  Commission: 2, Fees: 0, TotalFX: (side === 'buy' ? -1 : 1) * Qty * px - 2, TotalILS: 0, CashBalanceILS: 0, EstimatedTax: 0, Portfolio, ...x });
const move = (Date, Qty, px, from = A, to = B) => ({ ...t(Date, 'buy', Qty, px, to), Type: 'העברת ניירות', Commission: 0, TotalFX: 0, _id: `${Date}${from}`, _src: { from } });
const run = (list, splits = []) => resolveTransfers(applyMarketSplits(Classifier.enrichAll(list), splits).rows);
const near = (a, b, m) => ok(Math.abs(a - b) < 1e-6, `${m}: ${a} מול ${b}`);

/* איביאי: 10 ב-100, 10 ב-120, מכירת 5 ב-130 (רווח 150). עוברות 8: 5 מ-100 ו-3 מ-120.
   IBKR: קנייה 4 ב-150, מכירה 6 ב-160: 5×(160−100) + 1×(160−120) = 340. */
const TR = [t('2026-01-05', 'buy', 10, 100, A), t('2026-02-02', 'buy', 10, 120, A), t('2026-03-02', 'sell', 5, 130, A), t('2026-04-06', 'buy', 4, 150, B), t('2026-05-04', 'sell', 6, 160, B)];
const list = [...TR, move('2026-04-01', 8, 140)];
/* אותו דבר, כאילו הכול היה תמיד בחשבון אחד שבו העברה לא קיימת */
const merged = TR.map(r => ({ ...r, Portfolio: B }));
const fx = makeFxSeries(Array.from({ length: 400 }, (_, i) => ({ date: new Date(Date.UTC(2025, 11, 28 + i)).toISOString().slice(0, 10), rate: 3.5 })));
const days = Array.from({ length: 170 }, (_, i) => new Date(Date.UTC(2026, 0, 2 + i))).filter(d => d.getUTCDay() % 6).map(d => d.toISOString().slice(0, 10));
const H = { [S]: days.map((date, i) => ({ date, close: 100 + i * 0.6 })), IVV: days.map((date, i) => ({ date, close: 600 + i })) };

section('העברה — חלקית, מחושב ביד');
const { rows, issues } = run(list);
{
  eq(issues.length, 0, 'היו מספיק מניות');
  const P = Object.fromEntries(E.computePositions(rows).map(p => [p.portfolio, p]));
  eq(P[A].qty, 7, 'נשארו 7 באיביאי'); eq(P[A].totalCost, 840, 'כולן מהקנייה ב-120'); eq(P[B].qty, 6, '8+4−6 ב-IBKR'); eq(P[B].totalCost, 2 * 120 + 4 * 150, 'העלות עברה איתן');
  eq(P[B].lots[0].date, '2026-02-02', 'ותאריך הקנייה המקורי'); eq(P[A].realizedPnl, 150, 'אין מימוש בהעברה');
  const C = E.computeClosedTrades(rows);
  eq(C.length, 2, 'רק שתי המכירות האמיתיות'); eq(C.find(c => c.portfolio === B).pnl, 340, 'הרווח ב-IBKR מהעלות המקורית');
  const sl = E.computeLotSlices(rows).filter(s => s.portfolio === B && !s.open);
  eq(sl.map(s => s.buyDate).join(), '2026-01-05,2026-02-02', 'לפי סדר הקנייה, גם אחרי קנייה חדשה ב-IBKR');
}

section('העברה — כל המסכים נותנים מה שהיו נותנים בלי העברה');
{
  const M = run(merged).rows;
  const sum = (r, f) => r.reduce((s, x) => s + f(x), 0);
  near(sum(E.computeClosedTrades(rows), c => c.pnl), sum(E.computeClosedTrades(M), c => c.pnl), 'רווח ממומש');
  const a = investSeries(rows, H, fx), b = investSeries(M, H, fx);
  ok(a.value.length > 100 && a.value.every((p, i) => Math.abs(p.value - b.value[i].value) < 1e-6), 'קו השווי זהה בכל יום'); ok(a.invested.every((p, i) => Math.abs(p.value - b.invested[i].value) < 1e-6), 'וההון שהושקע');
  const da = dailyPnl(rows, H, { fx }).days, db = dailyPnl(M, H, { fx }).days;
  ok(da.length === db.length && da.every((d, i) => Math.abs(d.pnlUsd - db[i].pnlUsd) < 1e-6 && Math.abs(d.pnlIls - db[i].pnlIls) < 1e-6 && Math.abs((d.contrib[S] || 0) - (db[i].contrib[S] || 0)) < 1e-6), 'רווח בכל יום, ב-$ וב-₪, גם ביום ההעברה');
  const ea = efficiency(rows, H, { fx }), eb = efficiency(M, H, { fx });
  eq(JSON.stringify({ ...ea.bySymbol[0], portfolios: 0, slices: 0 }), JSON.stringify({ ...eb.bySymbol[0], portfolios: 0, slices: 0 }), 'מול המדד: אותו הון, אותם ימי החזקה (קנייה שהתחלקה בין תיקים נספרת כשתי פרוסות)');
  near(friction(rows, { fx }).years[0].frictionIls, friction(M, { fx }).years[0].frictionIls, 'עמלות');
  const sa = stockSummary(S, rows, { price: 170 }), sb = stockSummary(S, M, { price: 170 });
  ['net', 'realized', 'unrealized', 'commissions', 'avgBuy', 'avgHoldDays', 'entries', 'exits'].forEach(k => near(sa[k], sb[k], `כרטיס נייר, ${k}`));
  const ta = stockTrades(S, rows, H[S], { bench: H.IVV }), tb = stockTrades(S, M, H[S], { bench: H.IVV });
  eq(ta.trades.length, tb.trades.length, 'ההעברה לא סוגרת טרייד'); near(ta.days.at(-1).cum, tb.days.at(-1).cum, 'רווח הטרייד');
  near(holdingChanges(rows, '2026-03-20')[0].after, 13, 'אחזקות בסוף'); eq(holdingChanges(rows, '2026-03-30', '2026-04-02').length, 0, 'ההעברה עצמה לא שינתה את האחזקות');
  eq(depositsUsd(rows, fx, H).length, 0, 'ואין הפקדה או משיכה בכל התיקים יחד');
}

section('העברה — כשמסתכלים על תיק אחד');
{
  const only = p => rows.filter(r => r.Portfolio === p), day = '2026-04-01', px = H[S].find(x => x.date === day).close;
  const b = investSeries(only(B), H, fx), a = investSeries(only(A), H, fx), at = (s, d) => s.find(x => x.time === d).value;
  near(at(b.invested, day), 8 * px, 'ב-IBKR ההעברה היא הון שנכנס לפי השווי שלו'); near(at(b.value, day), 8 * px, 'ולכן אין רווח ביום הראשון');
  near(at(a.invested, day) - at(a.invested, '2026-03-31'), -8 * px, 'ובאיביאי הון שיצא');
  near(depositsUsd(only(B), fx, H)[0].usd, 8 * px, 'אותו מספר גם לתשואה');
  const p1 = dailyPnl(only(A), H, { fx }).days, p2 = dailyPnl(only(B), H, { fx }).days, all = dailyPnl(rows, H, { fx }).days;
  ok(all.every(d => { const g = L => (L.find(x => x.date === d.date) || { pnlUsd: 0 }).pnlUsd; return Math.abs(d.pnlUsd - g(p1) - g(p2)) < 1e-6; }), 'רווח של שני התיקים = הרווח הכולל, בכל יום');
  near(p2.find(d => d.date === day).pnlUsd, 0, 'יום ההעברה ב-IBKR: 0');
}

section('העברה — מסך התנועות');
{
  const raw = Classifier.enrichAll(list), g = tradeGroups(raw, rows);
  eq(g.length, 5, 'חמש פעולות, ההעברה לא אחת מהן');
  near(g.find(x => x.date === '2026-02-02').heldQty, 9, 'מהקנייה באיביאי: 7 נשארו שם ו-2 מוחזקות ב-IBKR'); eq(g.find(x => x.date === '2026-01-05').soldLast, '2026-05-04', 'הקנייה הישנה נגמרה במכירה ב-IBKR');
  const o = otherEntries(raw)[0]; eq(o.kind, 'העברה בין תיקים', 'שורה ברורה'); eq(o.amount, null, 'בלי סכום כסף'); eq(o.shares, 8, 'עם הכמות');
}

section('העברה — כמה פעמים, מכירה באותו יום, מלאה');
{
  const two = run([...TR.slice(0, 3), move('2026-04-01', 8, 140), move('2026-04-10', 7, 141)]).rows, P = E.computePositions(two);
  eq(P.length, 1, 'אחרי העברה מלאה התיק הישן ריק'); eq(P[0].qty, 15, 'הכול ב-IBKR'); eq(P[0].totalCost, 5 * 100 + 10 * 120, 'עם כל העלות');
  const same = E.computePositions(run([...TR.slice(0, 2), t('2026-04-01', 'sell', 5, 130, A), move('2026-04-01', 15, 140)]).rows);
  eq(same.length, 1, 'מכירה באיביאי ביום ההעברה קודמת לה'); eq(same[0].totalCost, 1700, 'והעלות נכונה');
  const back = E.computePositions(run([...TR.slice(0, 1), move('2026-04-01', 10, 140), move('2026-05-01', 4, 150, B, A)]).rows);
  eq(back.find(p => p.portfolio === A).lots[0].date, '2026-01-05', 'הלוך וחזור: התאריך המקורי נשמר');
}

section('העברה — עם פיצול');
{
  const base = [t('2026-01-05', 'buy', 10, 100, A), move('2026-02-10', 4, 110)], sp = { symbol: S, date: '2026-03-10', ratio: 2 };
  const check = (r, m) => { const P = Object.fromEntries(E.computePositions(r).map(p => [p.portfolio, p])); eq(P[A] && P[A].qty, 12, `${m}: איביאי`); eq(P[B] && P[B].qty, 8, `${m}: IBKR`); near(P[A].totalCost + P[B].totalCost, 1000, `${m}: העלות לא משתנה`); eq(splitEvents(r)[S].length, 1, `${m}: אירוע אחד`); near(splitEvents(r)[S][0].ratio, 2, `${m}: היחס`); };
  const rec = (p, q) => ({ ...t('2026-03-10', 'buy', q, 0, p), Type: 'הטבה', TotalFX: 0, Commission: 0 });
  check(run([...base, rec(A, 6), rec(B, 4)]).rows, 'שני התיקים רשמו');
  check(run(base, [sp]).rows, 'אף אחד עוד לא רשם');
  check(run([...base, rec(B, 4)], [sp]).rows, 'רק IBKR רשם');
  const before = run([t('2026-01-05', 'buy', 10, 100, A), rec(A, 10), move('2026-04-10', 8, 60)]).rows, P = E.computePositions(before);
  eq(P.find(p => p.portfolio === B).totalCost, 400, 'פיצול לפני ההעברה: 8 מניות ב-50');
}

section('העברה — אין מספיק מניות בתיק המוסר');
{
  const r = run([t('2026-01-05', 'buy', 5, 100, A), move('2026-04-01', 8, 140)]), P = E.computePositions(r.rows);
  eq(r.issues[0].missing, 3, 'מדווח כמה חסר'); eq(P[0].qty, 8, 'הכמות נכונה'); eq(P[0].totalCost, 500 + 3 * 140, 'החסרות לפי מחיר ההעברה, לא ב-0');
  const plain = Classifier.enrichAll(TR); ok(resolveTransfers(plain).rows === plain, 'בלי העברות: אותן שורות בדיוק');
}

section('העברה — תיק בודד: כל המספרים במסך נמדדים אותו דבר (ממצאי המבקר, 24.12)');
{
  /* הרווח בכל תיק, משלושה מנועים: הטבלה (efficiency), הרווח היומי, והגרף (שווי פחות הון).
     כאן בלי עמלות, ובלי מזומן: השווי = אחזקות + תמורת המכירות פחות הקניות. */
  const flat = (Date, side, q, px, p) => t(Date, side, q, px, p, { Commission: 0, TotalFX: (side === 'buy' ? -1 : 1) * q * px });
  const hist = f => ({ [S]: days.map(date => ({ date, close: f(date) })).filter(x => x.close), IVV: days.map(date => ({ date, close: 600 })) });
  const view = (rs, p, h) => {
    const r = p ? rs.filter(x => x.Portfolio === p) : rs, s = investSeries(r, h, fx), last = a => a[a.length - 1].value;
    return [efficiency(r, h, { fx }).total.net, dailyPnl(r, h, { fx }).days.reduce((x, d) => x + d.pnlUsd, 0), last(s.value) - last(s.invested)];
  };
  const same = (rs, h, want, m) => [[A, want[0]], [B, want[1]], [null, want[0] + want[1]]].forEach(([p, w]) => view(rs, p, h).forEach((v, i) => near(v, w, `${m} · ${p || 'כל התיקים'} · ${['טבלה', 'יומי', 'גרף'][i]}`)));

  /* קנייה 10 ב-100, הכול עובר ב-160, ואחר כך פיצול 1:2; בסוף 95 = 190 לפני הפיצול */
  const px = d => (d < '2026-04-01' ? 100 : d < '2026-05-01' ? 160 : 190), sp = [{ symbol: S, date: '2026-05-20', ratio: 2 }];
  const full = [flat('2026-01-05', 'buy', 10, 100, A), move('2026-04-01', 10, 160)];
  same(run(full, sp).rows, hist(d => px(d) / 2), [600, 300], 'פיצול אחרי שהתיק המוסר התרוקן');
  /* אותו מקרה בלי העברה: תיק אחד מכר הכול לפני הפיצול ותיק אחר עוד החזיק */
  same(run([flat('2026-01-05', 'buy', 10, 100, A), flat('2026-04-01', 'sell', 10, 160, A), flat('2026-04-01', 'buy', 10, 160, B)], sp).rows, hist(d => px(d) / 2), [600, 300], 'מכירה לפני פיצול');
  /* 3 קניות, מכירה, העברת 12 ב-160, קנייה ומכירה אחריה. ביד: איביאי 1,280, IBKR 400 */
  const mix = [flat('2026-01-05', 'buy', 10, 100, A), flat('2026-02-02', 'buy', 10, 120, A), flat('2026-03-02', 'buy', 10, 150, A), flat('2026-03-10', 'sell', 5, 130, A), move('2026-04-01', 12, 160),
    flat('2026-04-10', 'buy', 4, 155, B), flat('2026-05-05', 'sell', 3, 170, A), flat('2026-05-06', 'sell', 10, 180, B)];
  same(run(mix).rows, hist(px), [1280, 400], 'העברה חלקית');
  const eA = efficiency(run(mix).rows.filter(r => r.Portfolio === A), hist(px), { fx }).bySymbol[0]; eq(eA.exits, 2, 'ההעברה לא נספרת כמכירה'); eq(eA.entries, 3, 'ולא כקנייה');
  /* אין סגירה סביב ההעברה, והעסקה האחרונה (158) חדשה מהסגירה (100): אותו מחיר בשני הצדדים */
  const gap = [flat('2026-01-05', 'buy', 10, 100, A), flat('2026-03-31', 'buy', 2, 158, A), move('2026-04-01', 5, 160)];
  same(run(gap).rows, hist(d => (d > '2026-03-24' && d < '2026-04-04' ? 0 : px(d))), [804, 160], 'חור במחירים');
  same(run([flat('2026-01-05', 'buy', 10, 100, A), move('2026-04-01', 10, 160)]).rows, { IVV: hist(px).IVV }, [0, 0], 'נייר בלי שום מחיר: בלי הפסד מדומה');
}
