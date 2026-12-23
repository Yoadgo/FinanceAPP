/* ================================================================
   FRICTION VIEW — מה שמסך "מס ועמלות" מציג, מתוך שנה אחת של
   friction(). טהור, בלי חישוב מחדש: כל חלק מתחבר לסכום של המנוע.
   ================================================================ */
const sum = a => a.reduce((x, y) => x + y, 0);

/* הרווח והעלויות על פס אחד. left = מה שנשאר (שלילי: העלויות גדולות
   מהרווח). total = אורך הפס. null = חסר שער. */
export function profitSplit(Y) {
  if (Y.frictionIls === null || Y.profitBaseIls === null) return null;
  const c = k => Y.costs[k].total || 0;
  const parts = { commission: c('commission'), tax: c('cgTax'), interest: c('debitInterest'), other: c('divTax') + c('mgmtFee') };
  const left = Y.profitBaseIls - Y.frictionIls;
  return { base: Y.profitBaseIls, cost: Y.frictionIls, parts, left, total: Y.frictionIls + Math.max(0, left) };
}

/* עמלות וריבית לכל חודש, בשקלים. המס לא כאן: הברוקר גובה ומחזיר אותו
   בין חודשים, והוא נכון רק לשנה שלמה. שנה שעברה = 12 חודשים; השנה
   הנוכחית נגמרת בחודש של today. חודש שחסר בו שער: missing. */
export function costMonths(Y, today) {
  const n = today.slice(0, 4) === Y.year ? Number(today.slice(5, 7)) : 12;
  const out = Array.from({ length: n }, (_, i) => ({ month: `${Y.year}-${String(i + 1).padStart(2, '0')}`, parts: { commission: 0, interest: 0 }, total: 0, missing: false }));
  Y.items.forEach(it => {
    const k = it.bucket === 'commission' ? 'commission' : it.bucket === 'debitInterest' ? 'interest' : null;
    const m = k && out[Number(it.date.slice(5, 7)) - 1];
    if (!m) return;
    if (it.ils === null) { m.missing = true; return; }
    m.parts[k] += it.ils; m.total += it.ils;
  });
  return out;
}

/* ניירות ששולמה עליהם עמלה בשנה, מהגדולה לקטנה. net = הרווח שמומש
   פחות עמלות השנה (גם על קניות שעוד לא נמכרו). */
export function costSymbols(Y) {
  return Y.symbols.filter(s => s.commissionUsd > 0.005).map(s => ({ symbol: s.symbol, commission: s.commissionUsd, realized: s.realizedUsd, net: s.realizedUsd - s.commissionUsd }));
}

/* הזיכוי הפתוח, ובאילו תיקים הוא יושב (מגן המס הוא לכל חשבון). */
export function openCredit(Y) {
  const by = Y.portfolios.filter(p => p.unusedCredit > 0.5).map(p => ({ portfolio: p.portfolio, amount: p.unusedCredit }));
  return { amount: sum(by.map(x => x.amount)), by };
}
