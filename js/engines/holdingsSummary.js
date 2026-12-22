/* ================================================================
   HOLDINGS SUMMARY — המספרים של מסך האחזקות. טהור, נבדק ב-node.
   (יועד, 22.12.2026 — ניקוי המסך: שלושה מספרים במקום חמישה.)

     שווי   = סכום הניירות, לפני החוב לברוקר. נייר בלי מחיר נספר לפי
              העלות שלו ומסומן (atCost) — לא מרוקן את כל המספר.
     רווח   = שווי − עלות, רק על ניירות שיש להם מחיר.
     היום   = השינוי בדולרים מאז הסגירה הקודמת, לפי אחוז השינוי היומי.
   ================================================================ */
const DAY = 86400000;
/* שינוי "יומי" מההיסטוריה — רק אם שתי הסגירות האחרונות סמוכות (עד סוף
   שבוע ארוך). סגירות נרשמות לא בכל יום, ופער של חודש אינו שינוי יומי. */
const MAX_GAP_DAYS = 4;

export function priceFrom(quote, history) {
  if (quote && isFinite(quote.price) && quote.price > 0) return { price: quote.price, asOf: quote.asOf, change: quote.changePct ?? null, src: quote.src };
  const last = history && history[history.length - 1], prev = history && history[history.length - 2];
  if (!last) return null;
  const gap = prev ? (Date.parse(last.date) - Date.parse(prev.date)) / DAY : Infinity;
  return { price: last.close, asOf: last.date, change: gap <= MAX_GAP_DAYS ? (last.close / prev.close - 1) * 100 : null };
}

/* positions = פוזיציות המנוע · priceOf(symbol) → { price, asOf, change, src } | null */
export function valuePositions(positions, priceOf) {
  const pos = positions.map(p => {
    const pr = priceOf(p.symbol);
    const value = pr ? p.qty * pr.price : p.totalCost;
    return { ...p, id: `${p.portfolio}|${p.symbol}`, atCost: !pr, price: pr ? pr.price : null, priceAsOf: pr ? pr.asOf : null,
      change: pr ? pr.change ?? null : null, priceSrc: pr ? pr.src : null, value, pnl: pr ? value - p.totalCost : null };
  });
  const total = sum(pos, p => p.value);
  pos.forEach(p => { p.weight = total ? (p.value / total) * 100 : 0; });
  return pos.sort((a, b) => b.value - a.value);
}

export function summarizeHoldings(pos) {
  const priced = pos.filter(p => !p.atCost), moved = priced.filter(p => p.change !== null && p.change > -100);
  const pricedCost = sum(priced, p => p.totalCost);
  const pnl = priced.length ? sum(priced, p => p.pnl) : null;
  const before = p => p.value / (1 + p.change / 100);
  const dayBase = sum(moved, before);
  const dayUsd = moved.length ? sum(moved, p => p.value - before(p)) : null;
  return {
    value: sum(pos, p => p.value), cost: sum(pos, p => p.totalCost),
    pnl, pnlPct: pnl !== null && pricedCost ? (pnl / pricedCost) * 100 : null,
    dayUsd, dayPct: dayUsd !== null && dayBase ? (dayUsd / dayBase) * 100 : null,
    unpriced: [...new Set(pos.filter(p => p.atCost).map(p => p.symbol))],
    asOf: priced.reduce((m, p) => (p.priceAsOf && p.priceAsOf > m ? p.priceAsOf : m), '') || null,
  };
}

/* שני הקווים של הגרף: שווי (ניירות + מזומן, לפני חוב) ורווח (אחרי חוב, פחות
   ההפקדות). S = investSeries. holdingsNow — סכום הניירות שמוצג למעלה: הנקודה
   האחרונה מתיישרת אליו, כדי שהגרף והמספר לא יחלקו זה על זה. */
export function holdingsSeries(S, holdingsNow = null) {
  const n = S.days.length;
  const shift = holdingsNow !== null && n ? holdingsNow - S.holdings[n - 1].value : 0;
  const at = i => (i === n - 1 ? shift : 0);
  return {
    assets: S.assets.map((p, i) => ({ time: p.time, value: p.value + at(i) })),
    pnl: S.value.map((p, i) => ({ time: p.time, value: p.value + at(i) - S.invested[i].value })),
    invested: S.invested,
    debt: n ? S.debt[n - 1].value : 0,
    cash: n ? S.assets[n - 1].value - S.holdings[n - 1].value : 0,
  };
}

function sum(a, f) { return a.reduce((s, x) => s + f(x), 0); }
