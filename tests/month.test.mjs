/* לאיזה חודש שייך הכסף (יועד, 26.12.2026). כל הנתונים מומצאים. */
import { section, ok, eq } from './lib.mjs';
import * as M from '../js/engines/month.js';
import * as F from '../js/engines/flowView.js';
import * as S from '../js/engines/spend.js';
import * as V from '../js/engines/spendView.js';

const r = (date, amount, category = '', bucket = amount > 0 ? 'הכנסה' : 'צריכה') => ({ id: date + amount, date, desc: `${category}${amount}`, amount, category, bucket, status: 'ok' });

section('חודש — הגבול');
{
  const of = (...a) => M.monthOfBank(r(...a));
  eq(`${of('2026-12-12', 100)}|${of('2026-12-13', 100)}`, '2026-11|2026-12', 'עד ה-12 לחודש הקודם, מה-13 לחודש עצמו');
  eq(of('2027-01-01', 100), '2026-12', 'חוצה שנה');
  eq(of('2026-11-30', 100, 'משכורת'), '2026-11', 'משכורת בסוף החודש נשארת בו');
  eq(`${of('2026-12-14', -6000, 'חיסכון', 'הון')}|${of('2026-12-15', -1, 'השקעות', 'הון')}|${of('2026-12-16', -1, 'חיסכון', 'הון')}`, '2026-11|2026-11|2026-12', 'העברה לחיסכון או לתיק: עד ה-15');
  eq(of('2026-12-14', 6000, 'השקעות', 'הון'), '2026-12', 'משיכה מהתיק היא לא חיסכון: עד ה-12');
  eq(`${M.monthOfBill('2026-12')}|${M.monthOfBill('2027-01')}|${M.monthOfBill('')}`, '2026-11|2026-12|', 'חיוב אשראי שייך לחודש שלפניו');
}

section('חודש — מלא או חלקי');
{
  const bank = [r('2026-10-13', 1), r('2026-12-10', 1)], full = (m, until) => M.isFull(m, M.coverage(bank, until));
  eq(`${full('2026-10')}|${full('2026-11')}|${full('2026-11', '2026-12-12')}|${full('2026-12', '2026-12-31')}`, 'true|false|true|false', 'מלא רק כשהעו"ש מכסה עד ה-12 שאחריו, גם בלי תנועה ביום האחרון');
  eq(full('2026-09'), false, 'חודש שהתחיל לפני הנתונים חלקי');
  eq(M.coverage([]), null, 'בלי עו"ש אין כיסוי');
}

section('חודש — כל המסכים, אותו חודש');
{
  const bank = [r('2026-10-13', 1, 'משכורת'), r('2026-11-30', 13000, 'משכורת'), r('2026-12-01', 9000, 'משכורת'), r('2026-12-02', -300, 'בית'), r('2026-12-14', -6000, 'חיסכון', 'הון'), r('2026-12-17', -250, 'בית')];
  const e = (id, date, billingKey, charge) => ({ id, date, billingKey, card: '1', merchant: id, merchantNorm: id, charge, category: 'מזון', status: 'ok' });
  const expenses = [e('a', '2026-10-20', '2026-11', 400), e('b', '2026-11-05', '2026-12', 5000), e('c', '2026-12-20', '2027-01', 70)];
  const data = { bank, expenses, rows: expenses.map(d => S.rowOf(d)), offsets: null, oneOff: null }, { eff, flows } = F.flowsOf(data), nov = flows.find(f => f.month === '2026-11'), dec = flows.find(f => f.month === '2026-12');
  eq(`${nov.income}|${nov.running}|${nov.left}|${nov.saved}`, '22000|5300|16700|6000', 'נובמבר: שתי המשכורות, האשראי שירד בדצמבר, והחיסכון של ה-14');
  eq(`${dec.income}|${dec.running}`, '0|320', 'דצמבר: רק מה ששייך לו, כולל חיוב שעוד לא ירד');
  eq(F.fullMonths(flows, bank).map(f => f.month).join(), '2026-10,2026-11', 'דצמבר חלקי ולא נכנס לממוצע');
  const list = [...S.consumeRows(data.rows, { basis: 'month' }), ...F.bankConsume(eff)], add = m => list.filter(x => x.month === m).reduce((a, x) => a + x.v, 0);
  eq(`${add('2026-11')}|${add('2026-12')}`, `${nov.running}|${dec.running}`, '"על מה הוצאנו" = העו"ש, בכל חודש');
  eq(V.headline(list.filter(x => x.month < '2026-12'), ['2026-10', '2026-11']).regularAvg, 2850, 'הממוצע בלי החודש החלקי');
}
