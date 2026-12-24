/* ================================================================
   LEDGER — המספרים של מסך "תנועות". טהור, נבדק ב-node.
   (יועד, 24.12.2026 — ניקוי המסך.)

     holdingChanges — מה השתנה באחזקות בטווח: כמה מניות היו בתחילתו וכמה
                      יש בסופו, לכל נייר. מסחר שנפתח ונסגר בתוך הטווח לא
                      משנה את האחזקות, ולכן לא מופיע.
     tradeGroups    — שורה אחת לפעולה: אותו יום, תיק, נייר וכיוון. למכירה —
                      מתי ובכמה נקנה ומה הרווח; לקנייה — מה קרה למניות מאז.
     otherEntries   — כל השאר (הפקדות, המרות, דיבידנד, ריבית, מס) עם שם
                      ברור, סכום חתום ולשונית.
     lastByPortfolio — עד איזה יום נקלטו תנועות בכל תיק.

   הכמות והמחיר המוצגים הם כפי שהברוקר רשם (inv.rawRows). הרווח והאחזקות
   מחושבים מהשורות אחרי התאמה לפיצולים (inv.rows).
   ================================================================ */
import { PortfolioEngine } from './fifo.js';
import { movedQty } from './transfers.js';

const n = v => parseFloat(String(v ?? '').replace(/[^\d.-]/g, '')) || 0;
const dayOf = r => String(r.Date).slice(0, 10);
const symOf = r => String(r.Symbol || '').trim().toUpperCase();
const portOf = r => String(r.Portfolio || '').trim();
const isTicker = s => /^[A-Z]{1,5}$/.test(s);
const isTrade = r => r.category === 'STOCKS';
const EPS = 1e-6;

/* rows = inv.rows. מחזיר [{ symbol, before, after, value }] מהשינוי הגדול לקטן;
   value = השינוי בכמות × מחיר העסקה האחרונה בטווח, בדולרים. */
export function holdingChanges(rows, from = '0000', to = '9999') {
  const S = {};
  const list = rows.filter(r => (isTrade(r) || r.subCategory === 'SPLIT' || movedQty(r)) && isTicker(symOf(r)) && dayOf(r) <= to)
    .map((r, i) => ({ r, i })).sort((a, b) => dayOf(a.r).localeCompare(dayOf(b.r)) || a.i - b.i);
  list.forEach(({ r }) => {
    const s = symOf(r), o = (S[s] = S[s] || { price: 0, traded: false, books: {} });
    const b = (o.books[portOf(r)] = o.books[portOf(r)] || { before: 0, now: 0 });
    const q = n(r.Qty), inside = dayOf(r) >= from;
    if (r.subCategory === 'SPLIT') {
      /* פיצול בתוך הטווח: גם נקודת הפתיחה עוברת ליחידות החדשות */
      if (b.now > EPS && b.now + q > EPS) { const k = (b.now + q) / b.now; b.now *= k; b.before *= k; }
      return;
    }
    if (movedQty(r)) { b.now += movedQty(r); if (inside) { o.traded = true; if (!o.price) o.price = r.MarketPrice || 0; } else b.before = b.now; return; }
    b.now += (r.subCategory === 'SELL_STOCK' ? -1 : 1) * Math.abs(q);
    if (inside) { o.traded = true; if (n(r.ExecutionRate)) o.price = Math.abs(n(r.ExecutionRate)); } else b.before = b.now;
  });
  return Object.entries(S).filter(([, o]) => o.traded).map(([symbol, o]) => {
    const books = Object.values(o.books), before = books.reduce((a, b) => a + b.before, 0), after = books.reduce((a, b) => a + b.now, 0);
    return { symbol, before: Math.abs(before) < 1e-4 ? 0 : before, after: Math.abs(after) < 1e-4 ? 0 : after, value: (after - before) * o.price };
  }).filter(x => Math.abs(x.after - x.before) > 1e-4).sort((a, b) => Math.abs(b.value) - Math.abs(a.value));
}

/* raw = inv.rawRows · rows = inv.rows (כל ההיסטוריה — ה-FIFO צריך את הקניות שלפני הטווח) */
export function tradeGroups(raw, rows) {
  const G = {};
  raw.filter(isTrade).forEach(r => {
    const side = r.subCategory === 'SELL_STOCK' ? 'sell' : 'buy', key = [dayOf(r), portOf(r), symOf(r), side].join('|');
    const g = (G[key] = G[key] || { id: key, date: dayOf(r), portfolio: portOf(r), symbol: symOf(r), side, qty: 0, gross: 0, amount: 0, commission: 0, fills: [] });
    const q = Math.abs(n(r.Qty)), p = Math.abs(n(r.ExecutionRate));
    g.qty += q; g.gross += q * p; g.amount += n(r.TotalFX); g.commission += Math.abs(n(r.Commission)) + Math.abs(n(r.Fees));
    g.fills.push({ qty: q, price: p, amount: n(r.TotalFX), raw: r });
  });
  const lots = {};
  PortfolioEngine.computeLotSlices(rows).forEach(s => {
    const add = (date, side) => { const k = [String(date).slice(0, 10), side === 'buy' ? s.origin || s.portfolio : s.portfolio, s.symbol, side].join('|'); (lots[k] = lots[k] || []).push(s); };
    add(s.buyDate, 'buy');
    if (!s.open) add(s.sellDate, 'sell');
  });
  return Object.values(G).map(g => {
    const price = g.qty ? g.gross / g.qty : 0, L = lots[g.id] || [], closed = L.filter(s => !s.open);
    const sum = (list, f) => list.reduce((a, s) => a + f(s), 0);
    const cost = sum(closed, s => s.qty * s.buyPrice), pnl = closed.length ? sum(closed, s => s.qty * (s.sellPrice - s.buyPrice)) : null;
    const out = { ...g, price, pnl, pnlPct: cost > 0 ? (pnl / cost) * 100 : null };
    if (g.side === 'sell') {
      if (!closed.length) return { ...out, bought: null };
      const dates = closed.map(s => String(s.buyDate).slice(0, 10)).sort(), q = sum(closed, s => s.qty);
      return { ...out, bought: { first: dates[0], last: dates[dates.length - 1],
        price: price / (1 + pnl / cost),                       // ביחידות של שורת המכירה, גם אם היה פיצול באמצע
        days: Math.round(sum(closed, s => s.qty * (Date.parse(g.date) - Date.parse(String(s.buyDate).slice(0, 10))) / 86400000) / q) } };
    }
    const all = sum(L, s => s.qty), held = all ? sum(L.filter(s => s.open), s => s.qty) / all : 0;
    const sold = closed.map(s => String(s.sellDate).slice(0, 10)).sort();
    return { ...out, heldQty: g.qty * held, soldLast: sold[sold.length - 1] || null };
  }).sort((a, b) => b.date.localeCompare(a.date) || a.symbol.localeCompare(b.symbol) || a.portfolio.localeCompare(b.portfolio) || (a.side === 'sell' ? -1 : 1));
}

/* לשונית ושם לכל סוג. "מגן מס" הוא זיכוי ולא עתודה (CLAUDE.md, מלכודת 13).
   internal = רישום פנימי של הברוקר שמתקזז לאפס — רק ב"הכול". */
const KIND = {
  DEPOSIT: ['cash', 'הפקדה'], WITHDRAWAL: ['cash', 'משיכה'], BROKER_CREDIT: ['cash', 'זיכוי מהברוקר'], FX_CONVERSION: ['cash', 'המרת מט"ח'],
  CASH_DIVIDEND: ['div', 'דיבידנד'], DIVIDEND_TAX: ['div', 'מס על דיבידנד'],
  TAX_PROVISION: ['tax', 'זיכוי מס (מגן מס)'], TAX_PAYMENT: ['tax', 'מס לשלם'],
  TAX_ACCRUAL: ['internal', 'מס עתידי, רישום'], TAX_ACCRUAL_REV: ['internal', 'מס עתידי, ביטול רישום'], TAX_RESET: ['internal', 'איפוס מגן מס'],
  TRANSFER: ['trades', 'העברה בין תיקים'],
  SPLIT: ['trades', 'פיצול או איחוד מניות'], BONUS: ['trades', 'מניות הטבה'],
};
const TAX_IN_QTY = { TAX_PROVISION: 1, TAX_PAYMENT: -1, TAX_ACCRUAL: -1, TAX_ACCRUAL_REV: 1, TAX_RESET: -1 };

export function otherEntries(raw) {
  return raw.map((r, i) => ({ r, i })).filter(({ r }) => !isTrade(r)).map(({ r, i }) => {
    const sub = r.subCategory, fx = n(r.TotalFX), il = n(r.TotalILS), q = n(r.Qty);
    let [tab, kind] = KIND[sub] || (r.category === 'UNCLASSIFIED' ? ['unknown', r.Type] : ['tax', r.label]);
    const usd = sub === 'FX_CONVERSION' && String(r.Symbol).trim() === '99028';
    if (sub === 'FX_CONVERSION' && !usd) { tab = 'tax'; kind = String(r.Name || '').trim() || kind; }   // "זיכוי מס" / "מס ששולם" — שקלים
    if (sub === 'DEPOSIT' && il < 0) kind = 'משיכה';
    const cur = fx ? 'USD' : 'ILS';
    let amount = fx || il || null;
    if (amount === null && TAX_IN_QTY[sub]) amount = TAX_IN_QTY[sub] * Math.abs(q);
    /* המרה: הברוקר רושם את השער באגורות (337.63). השער האמיתי = שקלים ÷ דולרים */
    const conv = usd && q && il ? { usd: -Math.sign(il) * Math.abs(q), rate: Math.abs(il / q) } : null;
    const shares = sub === 'SPLIT' || sub === 'BONUS' || sub === 'TRANSFER' ? q : null;
    return { id: r._id || `${dayOf(r)}|${i}`, date: dayOf(r), portfolio: portOf(r), symbol: isTicker(symOf(r)) ? symOf(r) : '', name: String(r.Name || '').trim(), tab, kind, cur, amount, conv, shares, raw: r };
  }).sort((a, b) => b.date.localeCompare(a.date));
}

export function lastByPortfolio(raw) {
  const by = {};
  raw.forEach(r => { const p = portOf(r), d = dayOf(r); if (p && d > (by[p] || '')) by[p] = d; });
  return Object.entries(by).map(([portfolio, date]) => ({ portfolio, date })).sort((a, b) => b.date.localeCompare(a.date));
}
