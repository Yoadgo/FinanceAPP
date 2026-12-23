/* ================================================================
   PRICE COVERAGE — אילו ניירות שנסחרו אין להם מחיר. טהור, נבדק ב-node.

   הרקע (23.12.2026): נייר מקבל מחיר רק אם יש לו עמודות בגיליון המחירים.
   קנייה של נייר חדש לא מוסיפה אותן, ושום מסך לא אמר את זה בזמן הקליטה:
   ניירות הוצגו לפי מחיר הקנייה עד שמישהו שם לב.

   trades = [{ symbol, type }] · prices = market/latest.prices · held = סימולים מוחזקים.
   רק קנייה או מכירה של מניה בחו"ל. סימולים מספריים (מזומן, מס, מט"ח) אינם ניירות.
   ================================================================ */
const isTicker = s => /^[A-Z]{1,5}$/.test(s);

export function withoutPrice(trades, prices, held = []) {
  const have = prices || {}, open = new Set(held);
  const out = new Set();
  (trades || []).forEach(t => {
    const s = String(t.symbol || '').trim().toUpperCase();
    if (isTicker(s) && /^(קניה|מכירה)/.test(String(t.type || '').trim()) && !(have[s] && have[s].price > 0)) out.add(s);
  });
  const all = [...out].sort();
  return { held: all.filter(s => open.has(s)), sold: all.filter(s => !open.has(s)) };
}
