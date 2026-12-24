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

section('לסיווג — סוגי עו"ש, הצעות והערכת סוג קיים');
{
  const K = (side, id) => V.BANK_KINDS[side].find(k => k.id === id);
  const flowOf = (k, amount) => cashflow(bankEffective([{ id: 'x', date: '2026-11-01', desc: 'א', amount, bucket: k.bucket, category: k.category, status: 'ok' }], [], null, null))[0];
  eq(flowOf(K('in', 'insurance'), 4000).income, 4000, 'החזר מביטוח נספר כהכנסה');
  eq(flowOf(K('out', 'cash'), -400).consume, 400, 'משיכת מזומן נספרת כהוצאה');
  for (const id of ['home', 'saving']) { const f = flowOf(K('out', id), -5000); eq(`${f.consume}|${f.capital}`, '0|-5000', `${K('out', id).label}: לא הוצאה`); }
  for (const side of ['in', 'out']) for (const k of V.BANK_KINDS[side]) {
    if (!k.category) continue;
    eq(V.kindOf({ amount: side === 'in' ? 1 : -1, bucket: k.bucket, category: k.category, desc: '' }).id, k.id, `${side}/${k.id}: הסוג מזוהה בחזרה אחרי שמירה`);
  }
  eq(V.kindOf({ amount: -5, bucket: 'צריכה', category: 'דיור', desc: 'ועד' }).id, 'spend', 'הוצאה עם קטגוריה = הוצאה');
  eq(V.kindOf({ amount: -5, bucket: 'צריכה', category: 'קניות', desc: 'סניפומט 1' }).id, 'cash', 'מזומן עם קטגוריה נשאר משיכת מזומן');
  eq(V.kindOf({ amount: 5, bucket: 'העברה', category: 'שיק', desc: '' }), null, 'סיווג בנק בלי כפתור: אין סוג, לא ניחוש');
  const g = (desc, amount, opCode = '') => { const x = V.guessBank({ desc, amount, opCode }); return x ? x.kind.id : null; };
  eq([g('כלל בטוח בריאות', 9), g('סניפומט 551', -9), g('תש.מיסי מקרקעין', -9), g('מס ר.זכות שח', -9), g('העברה מהחשבון', -9), g('סניפומט זיכוי', 9)].join(), 'insurance,cash,home,spend,,', 'הצעה רק כשהתיאור ודאי');
  const b = (id, desc, amount, o) => ({ id, date: '2026-11-0' + id, desc, amount, status: 'auto', bucket: 'הכנסה', category: 'העברה מאדם', ...o });
  const bank = [b(1, 'זיכוי מא', 100, { status: 'ok', category: 'מתנות' }), b(2, 'זיכוי מא', 200), b(3, 'זיכוי מא', 300), b(4, 'זיכוי מב', 50), b(5, 'כרטיס 1111', -70, { bucket: 'העברה', category: 'סילוק אשראי', settlesCard: '1111' }), b(6, 'קרן', -80, { bucket: 'הון', category: 'החזר הלוואה' })];
  const A = V.bankAutoItems(bank, { 3: 100 });
  eq(A.map(x => `${x.n}/${x.total}/${x.start.kind.id}/${x.quick}`).join(' '), '2/400/gift/false 1/50/person/true', 'קיבוץ לפי תיאור, הבחירה הקודמת מסומנת, בלי כרטיס והלוואות');
  eq(V.bankItems([{ id: 'c', date: '2026-11-01', desc: 'סניפומט 551', amount: -100, status: 'pending' }])[0].quick, false, 'מזומן לא נסגר בלחיצה: קודם שואלים על מה');
}
