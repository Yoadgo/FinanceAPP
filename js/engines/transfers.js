/* ================================================================
   TRANSFERS — מניות שעברו מתיק לתיק (איביאי ← IBKR). טהור.

   העברה אינה מכירה ואינה קנייה: אין רווח, אין עמלה ואין כסף שזז. המניות
   ממשיכות בתיק החדש עם **תאריך הקנייה והעלות המקוריים**.

   במסד יש שורה אחת להעברה, בתיק המקבל (סוג "העברת ניירות", הכמות, ומחיר
   השוק באותו יום), ובתוכה מאיזה תיק הגיעו (source.from). אילו קניות עברו
   לא נשמר, אלא מחושב כאן בכל טעינה: אם קובץ איביאי מאוחר מוסיף קנייה או
   מכירה שלפני ההעברה, גם ההעברה מתעדכנת.

   כאן כל העברה הופכת לשורות מפורשות, אחת לכל קנייה מקורית:
     TRANSFER_OUT בתיק המוסר · TRANSFER_IN בתיק המקבל, עם LotDate והעלות.
   לכן גם מסך שמסנן תיק אחד בלבד מקבל את העלות והתאריך הנכונים.

   ⚠️ הנחה: עוברות הקניות הישנות קודם (FIFO). לבדוק מול ההעברה האמיתית
   הראשונה. באותו יום: מכירה בתיק המוסר קודמת להעברה.
   ================================================================ */
import { PortfolioEngine } from './fifo.js';

export const TRANSFER_TYPE = 'העברת ניירות';
const num = v => parseFloat(String(v ?? '').replace(/[^\d.-]/g, '')) || 0;
const day = r => String(r.Date || '').slice(0, 10);
const sym = r => String(r.Symbol || '').trim().toUpperCase();
const port = r => String(r.Portfolio || '').trim();
export const isTransfer = r => r.subCategory === 'TRANSFER';
export const fromOf = r => String((r._src && r._src.from) || '').trim();

/* rows — שורות מסווגות, אחרי applyMarketSplits. מחזיר { rows, issues }.
   issues = העברות שלתיק המוסר לא היו מספיק מניות. המניות החסרות נכנסות
   לתיק המקבל לפי מחיר השוק ביום ההעברה, ומסומנות (noCost). */
export function resolveTransfers(rows) {
  const raw = (rows || []).filter(isTransfer);
  if (!raw.length) return { rows: rows || [], issues: [] };
  const issues = [];
  let out = rows.filter(r => !isTransfer(r));
  [...raw].sort((a, b) => day(a).localeCompare(day(b)) || String(a._id || '').localeCompare(String(b._id || ''))).forEach(t => {
    const s = sym(t), from = fromOf(t), to = port(t), date = day(t), want = num(t.Qty), market = Math.abs(num(t.ExecutionRate));
    if (!(want > 0)) return;
    const held = PortfolioEngine.computePositions(out.filter(r => sym(r) === s && port(r) === from && day(r) <= date))[0];
    const row = (sub, portfolio, qty, price, extra) => ({ ...t, Portfolio: portfolio, Qty: qty, ExecutionRate: price, MarketPrice: market, subCategory: sub, ...extra });
    let left = want;
    const add = [];
    (held ? held.lots : []).forEach(l => {
      const q = Math.min(l.qty, left);
      if (q <= 1e-9) return;
      left -= q;
      const lot = { LotDate: l.date, OriginPortfolio: l.origin || from };
      add.push(row('TRANSFER_OUT', from, q, l.costPerShare, lot), row('TRANSFER_IN', to, q, l.costPerShare, lot));
    });
    if (left > 1e-4) {
      issues.push({ symbol: s, date, from, to, qty: want, missing: left });
      add.push(row('TRANSFER_IN', to, left, market, { LotDate: date, OriginPortfolio: to, noCost: true }));
    }
    out = [...out, ...add];
  });
  return { rows: out, issues };
}

/* כמה מניות זזו בשורה, חתום: נכנסו חיובי, יצאו שלילי, אחרת 0. */
export const movedQty = r => (r.subCategory === 'TRANSFER_IN' ? Math.abs(num(r.Qty)) : r.subCategory === 'TRANSFER_OUT' ? -Math.abs(num(r.Qty)) : 0);
