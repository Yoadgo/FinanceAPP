/* לסיווג: מה מחכה, ומה אפשר לאשר בלחיצה. כל הנתונים מומצאים. */
import { section, ok, eq } from './lib.mjs';
import * as V from '../js/engines/pendingView.js';
import { rowOf, decisions, undecided, net, UNKNOWN, cashflow, bankEffective } from '../js/engines/spend.js';
import { creditBucket } from '../js/engines/ingestPlan.js';

let n = 0;
const d = (norm, charge, o = {}) => ({ id: `e${++n}`, date: '2026-11-10', billingKey: '2026-12', card: '1111', merchant: norm, merchantNorm: norm, charge, amount: charge, status: 'pending', ...o });
const off = { items: {} };
const docs = [d('גלידה כחולה', 900), d('סופר אורן', 200), d('סופר אורן', 100), d('מוזאון', 50), d('זיכוי מוזר', -40), d('סגור', 70, { category: 'מזון', status: 'ok' }), d('אוטומט', 30, { category: 'בית', status: 'auto' })];
off.items[docs[0].id] = { amount: 300, src: '', note: '' };
const rows = docs.map(x => rowOf(x, null, off));

section('לסיווג — אשראי');
{
  const C = V.creditItems(rows), a = V.autoItems(rows), H = V.headline(C, [], rows);
  eq(H.credit.total, rows.filter(undecided).reduce((s, r) => s + net(r), 0), 'הסכום שמחכה = סכום השורות אחרי קיזוז');
  eq(H.credit.rows, 5, 'כל שורה ממתינה מופיעה פעם אחת');
  eq(new Set(C.flatMap(x => x.rows.map(r => r.id))).size, 5, 'בלי כפילויות בין הפריטים');
  ok(C.every((x, i) => !i || Math.abs(C[i - 1].total) >= Math.abs(x.total)), 'ממוין לפי כסף');
  eq(C[0].total, 600, 'הסכום של פריט הוא אחרי הקיזוז');
  eq(`${a.length}|${a[0].total}`, '1|30', 'מה שכלל סיווג מופיע בנפרד');
  eq(H.done.rows, 2, 'כבר מסווג: אושר + אוטומטי');
}

section('לסיווג — "לא זוכר"');
{
  const docs2 = [d('קפה רימון', 20, { category: UNKNOWN, status: 'ok' }), d('רימון ירוק', 35)];
  const g = decisions(docs2.map(x => rowOf(x)));
  eq(g.singles[0].sug.cat, '', 'שורה שנסגרה כ"לא ידוע" לא הופכת להצעה');
  eq(creditBucket({ category: UNKNOWN }), 'צריכה', '"לא ידוע" נספר בצריכה');
}

section('לסיווג — עו"ש');
{
  const bank = [
    { id: 'b1', date: '2026-11-20', desc: 'העברה 123', amount: 1000, status: 'pending' }, { id: 'b2', date: '2026-11-22', desc: 'העברה 456', amount: 500, status: 'pending' },
    { id: 'b3', date: '2026-11-01', desc: 'מס', amount: -3000, status: 'pending' }, { id: 'b4', date: '2026-11-01', desc: 'שכר', amount: 9000, status: 'ok', bucket: 'הכנסה' }];
  const B = V.bankItems(bank, { b1: 400 });
  eq(B.map(x => `${x.n}/${x.total}/${x.side}/${x.sure}`).join(' '), '1/-3000/out/true 2/1100/in/false', 'קבוצות, כיוון, ומה שכבר קוזז ירד מהסכום');
  const T = V.refundTargets({ date: '2026-11-20', left: 210 }, rows);
  eq(T[0].norm + T[0].charge, 'סופר אורן200', 'ההוצאה הקרובה בסכום ראשונה');
  ok(!T.some(r => r.back || r.charge < 0), 'בלי זיכויים ובלי הוצאה שכבר קוזזה');
  eq(V.refundTargets({ date: '2026-11-20', left: 210 }, rows, { query: 'מוזא' }).length, 1, 'חיפוש לפי שם');
  eq(V.refundTargets({ date: '2026-10-01', left: 210 }, rows).length, 0, 'הוצאה שאחרי ההחזר לא מוצעת');
  const gift = V.BANK_KINDS.in.find(k => k.id === 'gift');
  const f = cashflow(bankEffective([{ ...gift, ...bank[0], status: 'ok' }], [], null, null))[0];
  eq(`${f.income}|${f.pending}`, '1000|0', 'מתנה נספרת כהכנסה');
  const ex = [{ ...docs[1] }], used = { items: { [docs[1].id]: { amount: 200, src: 'b1' } } };
  const g = cashflow(bankEffective([{ ...gift, ...bank[0], status: 'ok' }], ex, null, used))[0];
  eq(`${g.income}|${g.transfer}`, '800|200', 'חלק שקוזז לא נספר כהכנסה');
}
