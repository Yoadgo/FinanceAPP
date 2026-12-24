/* כמה נשאר בחודש: שוטפות מול חד-פעמיות. כל הנתונים מומצאים. */
import { section, ok, eq } from './lib.mjs';
import * as F from '../js/engines/flowView.js';
import { monthSavings } from '../js/engines/savings.js';
import { creditBucket } from '../js/engines/ingestPlan.js';
import { bankEffective, applyOffsets, rowOf } from '../js/engines/spend.js';

let n = 0;
const b = (date, desc, amount, bucket, o = {}) => ({ id: `b${++n}`, date, desc, amount, bucket, category: '', subcategory: '', status: 'ok', ...o });
const e = (billingKey, norm, charge, category, o = {}) => ({ id: `e${++n}`, date: `${billingKey}-01`, billingKey, card: '1111', merchant: norm, merchantNorm: norm, charge, category, status: 'ok', ...o });
const bank = [
  b('2026-10-01', 'חברה א', 10000, 'הכנסה', { category: 'משכורת', freq: 'קבוע' }), b('2026-10-05', 'ועד', -300, 'צריכה', { freq: 'קבוע' }), b('2026-10-08', 'לתיק', -2000, 'הון'),
  b('2026-11-01', 'חברה א', 10000, 'הכנסה', { category: 'משכורת', freq: 'קבוע' }), b('2026-11-02', 'ביט', 500, 'הכנסה', { category: 'העברה מאדם' }), b('2026-11-05', 'ועד', -300, 'צריכה', { freq: 'קבוע' }),
  b('2026-11-07', 'שיפוץ', -4000, 'צריכה'), b('2026-11-20', 'לא ברור', -50, ''),
];
const exp = [e('2026-10', 'סופר', 1000, 'מזון'), e('2026-11', 'סופר', 900, 'מזון'), e('2026-11', 'מלון', 3000, 'נסיעות', { tag: 'טיול' }), e('2026-11', 'דלת', 700, ''),
  e('2026-11', 'פייבוקס', 99, 'העברות'), e('2026-11', 'מסעדה', 200, 'מזון')];
exp.push(e('2026-11', 'זיכוי מלון', -100, 'נסיעות', { offsetOf: exp[2].id }));
const oneOff = { items: { [exp[3].id]: { note: 'דלת' }, [bank[6].id]: { note: '' } } };
const offsets = { items: { [exp[5].id]: { amount: 150, src: bank[4].id, note: '' } } };
const eff = bankEffective(bank, exp, null, offsets), rows = exp.map(d => rowOf(d, oneOff, offsets));
const flow = m => F.monthFlow({ month: m, bank: eff, rows, oneOff });

section('תזרים — שוטפות מול חד-פעמיות');
{
  const f = flow('2026-11');
  const S = monthSavings({ month: '2026-11', bank: eff, credit: applyOffsets(exp, offsets), creditBucket });
  eq(f.left, S.incomeActual - S.spendActual, 'מה שנשאר זהה לחישוב של הבית');
  eq(f.income, 10350, 'החלק שקוזז מול הוצאה לא נספר כהכנסה');
  eq(f.running, 300 + 900 + 50, 'שוטפות: עו"ש ואשראי, אחרי קיזוז');
  eq(f.special, 4000 + 3000 + 700 - 100, 'חד-פעמיות: סימון, טיול, שורת עו"ש מסומנת, וזיכוי שמקושר לטיול');
  eq(f.leftRunning, f.left + f.special, 'בלי חד-פעמיות = מה שנשאר ועוד החד-פעמיות');
  eq(`${f.movedRows.length}|${f.openRows.length}`, '0|1', 'מה שלא סווג לא נספר, ומוצג בנפרד');
  eq(flow('2026-10').movedRows.length, 1, 'העברה לתיק אינה הוצאה');
  const c = F.compact(f.specialRows), sum = c.reduce((a, x) => a + x.v, 0);
  eq(sum, f.special, 'הרשימה המקוצרת מסתכמת לאותו סכום');
  ok(c.some(x => x.label === 'טיול'), 'טיול הוא שורה אחת');
}

section('תזרים — ממוצעים ומקורות');
{
  const flows = F.flowMonths(bank).map(flow);
  eq(F.partialMonth(bank).month, '2026-11', 'החודש האחרון חלקי');
  eq(F.partialMonth([{ date: '2026-02-28' }]), null, 'סוף פברואר הוא חודש שלם');
  const a = F.averages(flows, F.partialMonth(bank));
  eq(`${a.n}|${a.left}`, `1|${flows[0].left}`, 'חודש חלקי לא נכנס לממוצע');
  eq(F.averages([flows[1]], F.partialMonth(bank)), null, 'אין חודש שלם: אין ממוצע');
  const src = F.incomeSources(flows);
  eq(src.reduce((s, g) => s + g.sum, 0), flows.reduce((s, f) => s + f.income, 0), 'המקורות מסתכמים להכנסות');
  eq(F.incomeSources(flows, 1).length, 1, 'מקורות קטנים מתאחדים לשורה אחת');
  const out = F.outTypes(flows), moved = F.movedTypes(flows), bankOut = eff.filter(r => r.effBucket === 'צריכה').reduce((a, r) => a - r.amount, 0);
  eq(out.reduce((a, g) => a + g.sum, 0), bankOut, 'הוצאות העו"ש לפי סוג מסתכמות להוצאות מהחשבון');
  eq(moved.reduce((a, g) => a + g.sum, 0), -2000, 'כסף שזז מופיע בנפרד, עם הכיוון');
  ok([...src, ...out, ...moved].every(g => g.rows.length), 'לכל סוג התנועות שלו');
  eq(F.nextMonth('2026-12'), '2027-01', 'החודש הבא חוצה שנה');
}
