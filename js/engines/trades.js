/* ================================================================
   TRADES — הטריידים של נייר אחד. טהור. (יועד, 24.12.2026: הכרטיס
   נועד "לסייע לי בניהול וניתוח טריידים".)

   טרייד = מהיום הראשון שבו הנייר נקנה ועד היום שבו הכמות חוזרת ל-0
   בסוף היום, בכל התיקים יחד. נכנס ויצא באותו יום = טרייד של יום אחד.
   החזקה של שנים בלי יציאה מלאה היא טרייד אחד פתוח.

   הרווח בכל יום = מה שמומש עד אותו יום + הכמות הפתוחה × (המחיר −
   מחיר הקנייה) − העמלות עד אותו יום, מפרוסות ה-FIFO. לכן סכום
   הטריידים = net של stockSummary (בדיקה), והוא נמדד כמו שאר הכרטיס.

   שיא ושפל: לפי מחיר הסגירה של כל יום. אין במסד גבוה ונמוך יומי.
   מול המדד: אותה שיטה כמו efficiency.js (כל פרוסה בחלון שלה), ולכן
   סכום הטריידים = המדד של הכרטיס כולו.
   ================================================================ */
import { adjustedSlices } from './stock.js';
import { Research } from './research.js';

const num = v => parseFloat(String(v ?? '').replace(/[^\d.-]/g, '')) || 0;
const day = v => String(v || '').slice(0, 10);
const EPS = 1e-6;
export const AFTER_DAYS = 20;

/* symbol · rows — שורות מנוע · closes — [{ date, close }] ממוין ומותאם פיצולים
   price, asOf — המחיר החי ויום המסחר שלו · bench — סגירות המדד
   מחזיר { days: [{ date, px, qty, avg, cost, cum }], trades: [...] }      */
export function stockTrades(symbol, rows, closes, { price = null, asOf = null, bench = [] } = {}) {
  const slices = adjustedSlices(symbol, rows);
  if (!slices.length) return { days: [], trades: [] };
  const mine = rows.filter(r => String(r.Symbol || '').trim().toUpperCase() === symbol && r.category === 'STOCKS');

  /* מה קרה בכל יום */
  const acts = {}, fees = {};
  const act = (d, side, qty, px) => {
    const k = `${d}|${side}`, g = (acts[k] = acts[k] || { date: d, side, qty: 0, value: 0 });
    g.qty += qty; g.value += qty * px;
  };
  slices.forEach(s => { act(day(s.buyDate), 'buy', s.qty, s.buyPrice); if (!s.open) act(day(s.sellDate), 'sell', s.qty, s.sellPrice); });
  mine.forEach(r => { const d = day(r.Date); fees[d] = (fees[d] || 0) + Math.abs(num(r.Commission)) + Math.abs(num(r.Fees)); });
  const actions = Object.values(acts).map(g => ({ date: g.date, side: g.side, qty: g.qty, price: g.value / g.qty }))
    .sort((a, b) => a.date.localeCompare(b.date) || (a.side === 'buy' ? -1 : 1));

  /* הימים: כל סגירה מהקנייה הראשונה, כל יום פעולה, והמחיר החי */
  const first = actions[0].date, px = new Map((closes || []).map(c => [c.date, c.close]));
  const lastClose = closes && closes.length ? closes[closes.length - 1].date : '';
  const lastAct = Object.keys(fees).concat(actions.map(a => a.date)).sort().pop();
  if (price > 0) px.set([day(asOf), lastClose, lastAct].sort().pop(), price);
  const dates = [...new Set([...[...px.keys()].filter(d => d >= first), ...actions.map(a => a.date), ...Object.keys(fees)])].sort();

  const byBuy = {}, bySell = {};
  slices.forEach(s => { (byBuy[day(s.buyDate)] = byBuy[day(s.buyDate)] || []).push(s); if (!s.open) (bySell[day(s.sellDate)] = bySell[day(s.sellDate)] || []).push(s); });
  let qty = 0, cost = 0, realized = 0, paid = 0, last = null;
  const days = dates.map(date => {
    (byBuy[date] || []).forEach(s => { qty += s.qty; cost += s.qty * s.buyPrice; last = s.buyPrice; });
    (bySell[date] || []).forEach(s => { qty -= s.qty; cost -= s.qty * s.buyPrice; realized += s.qty * (s.sellPrice - s.buyPrice); last = s.sellPrice; });
    if (qty < EPS) { qty = 0; cost = 0; }
    paid += fees[date] || 0;
    if (px.has(date)) last = px.get(date);              // יום בלי סגירה: מחיר העסקה האחרונה, או הסגירה שלפניו
    return { date, px: last, qty, avg: qty ? cost / qty : null, cost, cum: realized + (qty ? qty * last - cost : 0) - paid, paid };
  });

  /* המדד לכל פרוסה: Research.alpha, כמו בכרטיס כולו */
  const benchOf = new Map();
  let complete = bench.length > 0;
  if (complete) {
    const own = closes && closes.length ? closes : price > 0 ? [{ date: day(asOf) || lastAct, close: price }] : [];
    const map = Research.buildSeriesMap({ [symbol]: own, BENCH: bench });
    slices.forEach(s => { const r = Research.alpha([s], map, 'BENCH').rows[0]; if (r) benchOf.set(s, r.benchPnl); });
  }

  const trades = [];
  let open = null;
  const busy = new Set(actions.map(a => a.date));
  days.forEach((d, i) => {
    if (!open && busy.has(d.date)) open = { from: i };
    if (open && (d.qty < EPS || i === days.length - 1)) { trades.push(build(open.from, i, d.qty >= EPS)); open = null; }
  });

  function build(a, z, isOpen) {
    const base = a ? days[a - 1].cum : 0, basePaid = a ? days[a - 1].paid : 0, path = days.slice(a, z + 1), start = path[0].date, end = days[z].date;
    const did = actions.filter(x => x.date >= start && x.date <= end), buys = did.filter(x => x.side === 'buy'), sells = did.filter(x => x.side === 'sell');
    const avg = l => (l.length ? l.reduce((s, x) => s + x.qty * x.price, 0) / l.reduce((s, x) => s + x.qty, 0) : null);
    const mineSl = slices.filter(s => day(s.buyDate) >= start && day(s.buyDate) <= end);
    const pnl = days[z].cum - base;
    let best = path[0], worst = path[0];
    path.forEach(p => { if (p.cum > best.cum) best = p; if (p.cum < worst.cum) worst = p; });
    /* כמה כסף היה בפנים בשיא. נכנס ויצא באותו יום: מה שנקנה באותו יום */
    const size = Math.max(...path.map(p => p.cost)) || Math.max(...buys.map(b => b.qty * b.price));
    let held = 0;
    const steps = did.map(x => { held += x.side === 'buy' ? x.qty : -x.qty; return { ...x, held: held < EPS ? 0 : held }; });
    const out = sells.length ? sells[sells.length - 1].price : null;
    const later = isOpen ? [] : (closes || []).filter(c => c.date > end);
    return {
      n: trades.length + 1, start, end, open: isOpen, base,
      calDays: Math.round((Date.parse(end) - Date.parse(start)) / 86400000),
      pnl, ret: size ? pnl / size : null, size, fees: days[z].paid - basePaid,
      peak: Math.max(0, pnl, best.cum - base), low: Math.min(0, pnl, worst.cum - base),
      avgBuy: avg(buys), avgSell: avg(sells), lastSell: out,
      bench: complete && mineSl.every(s => benchOf.has(s)) ? mineSl.reduce((s, x) => s + benchOf.get(x), 0) : null,
      after: !isOpen && out && later.length >= AFTER_DAYS ? later[AFTER_DAYS - 1].close / out - 1 : null,
      actions: steps,
    };
  }
  return { days, trades };
}

/* כמה מהטריידים הסגורים ברווח, וכמה בממוצע לכל צד. אחרי עמלות. */
export function tradeStats(trades) {
  const closed = trades.filter(t => !t.open), win = closed.filter(t => t.pnl > 0), loss = closed.filter(t => t.pnl <= 0);
  const avg = l => (l.length ? l.reduce((s, t) => s + t.pnl, 0) / l.length : null);
  return { closed: closed.length, wins: win.length, avgWin: avg(win), avgLoss: avg(loss), avgDays: closed.length ? closed.reduce((s, t) => s + t.calDays, 0) / closed.length : null };
}

/* הקניות שעדיין מוחזקות, שורה אחת ליום קנייה, מול המחיר עכשיו. */
export function openBuys(symbol, rows, price) {
  const by = {};
  adjustedSlices(symbol, rows).filter(s => s.open).forEach(s => {
    const d = day(s.buyDate), g = (by[d] = by[d] || { date: d, qty: 0, cost: 0 });
    g.qty += s.qty; g.cost += s.qty * s.buyPrice;
  });
  return Object.values(by).map(g => ({ date: g.date, qty: g.qty, price: g.cost / g.qty, gain: price > 0 ? price / (g.cost / g.qty) - 1 : null }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/* ממוצע נע של n סגירות: [{ date, value }], מהיום שיש n סגירות. */
export function movingAverage(closes, n) {
  let sum = 0;
  const out = [];
  (closes || []).forEach((c, i) => { sum += c.close; if (i >= n) sum -= closes[i - n].close; if (i >= n - 1) out.push({ date: c.date, value: sum / n }); });
  return out;
}

/* שורה לכל יום מסחר לגרף: מחיר, ממוצעים, ומה הוחזק באותו יום. לפני
   הקנייה הראשונה הרווח הוא 0. gain = המחיר מול העלות הממוצעת של מה
   שהוחזק באותו יום; מכירה לא מזיזה אותו, ויום בלי אחזקה הוא null. */
export function stockBars(closes, days) {
  const px = new Map((closes || []).map(c => [c.date, c.close])), by = new Map((days || []).map(d => [d.date, d]));
  if (days && days.length) { const l = days[days.length - 1]; px.set(l.date, l.px); }
  const all = [...px.keys()].sort().map(date => ({ date, close: px.get(date) }));
  const m50 = new Map(movingAverage(all, 50).map(x => [x.date, x.value])), m150 = new Map(movingAverage(all, 150).map(x => [x.date, x.value]));
  let last = null;
  return all.map(c => {
    if (by.has(c.date)) last = by.get(c.date);
    return { date: c.date, px: c.close, ma50: m50.get(c.date) ?? null, ma150: m150.get(c.date) ?? null, qty: last ? last.qty : 0, avg: last ? last.avg : null, cost: last ? last.cost : 0, gain: last && last.avg ? c.close / last.avg - 1 : null, cum: last ? last.cum : 0 };
  });
}

/* המחיר מול העלות: כמה מעל או מתחת, כמה חסר כדי לחזור, ואיזה חלק
   מהמניות נקנה מתחת למחיר היום. */
export function costView(avgCost, lots, price) {
  if (!(price > 0) || !(avgCost > 0)) return null;
  const all = lots.reduce((a, l) => a + l.qty, 0), up = lots.reduce((a, l) => a + (l.price < price ? l.qty : 0), 0);
  return { gap: price / avgCost - 1, need: price < avgCost ? avgCost / price - 1 : 0, inProfit: all ? up / all : 0 };
}
