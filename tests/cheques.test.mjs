/* שיקים: שחזר, שנפרע, ושסווג ביד. כל הנתונים מומצאים. */
import { section, ok, eq } from './lib.mjs';
import { chequeStates, chequeNo, mergeBounced } from '../js/engines/cheques.js';
import { bankEffective, refundCandidates } from '../js/engines/spend.js';
import * as V from '../js/engines/pendingView.js';
import * as F from '../js/engines/flowView.js';

const c = (id, date, desc, amount, o = {}) => ({ id, date, desc, amount, bucket: 'העברה', category: 'שיק', status: 'auto', ...o });
const st = bank => { const m = chequeStates(bank); return bank.map(r => (m.get(r.id) || { state: '-' }).state).join(); };
const out = (o, d = '2026-10-15') => c('a', d, 'משיכת שיק 0001234', -500, o), back = (o, d = '2026-11-02') => c('b', d, 'החזרת שיק מסיבות טכניות 1234', 500, o);

section('שיקים — מה חזר ומה נפרע');
eq(chequeNo({ desc: 'משיכת שיק 0001234' }), '1234', 'מספר השיק בלי אפסים מובילים');
eq(st([out(), back()]), 'bounced,bounced', 'אותו מספר וסכום, חודשים שונים');
eq(st([out(), back({ amount: 499.99 })]), 'open,open', 'סכום שונה באגורה: לא אותו שיק');
eq(st([out(), back({ desc: 'החזרת שיק 1235' })]), 'open,open', 'מספר שונה: לא אותו שיק');
eq(st([out(), back({}, '2026-10-01')]), 'open,open', 'החזרה לפני השיק: לא שלו');
eq(st([out(), back(), c('c', '2026-11-09', 'משיכת שיק 1234', -500)]), 'bounced,bounced,open', 'הוצג שוב ונפרע: השני מחכה לסיווג');
eq(st([out(), c('c', '2026-10-20', 'משיכת שיק', -500), back({ desc: 'החזרת שיק' })]), 'open,open,open', 'בלי מספר לא מתאימים');
eq(st([out({ bucket: 'צריכה', category: 'בית', status: 'ok' })]), '-', 'שיק שסווג ביד נשאר כמו שסווג');
eq(st([out({ status: 'ok' })]), 'open', 'אישור של "שיק" לא אומר על מה הוא היה');
eq(st([c('x', '2026-10-01', 'העברה 1234', -500, { category: 'העברה לאדם' }), back()]), '-,open', 'תנועה שאינה שיק לא מותאמת');

section('שיקים — במסכים');
{
  const noise = { id: 'n', date: '2026-10-20', desc: 'משכורת', amount: 1000, bucket: 'הכנסה', category: 'משכורת', status: 'ok' };
  const flows = bank => F.flowsOf({ bank, expenses: [], rows: [], offsets: null, oneOff: null }).flows;
  const sums = bank => flows(bank).map(f => `${f.month}:${f.income}/${f.running}/${f.left}/${f.openRows.length}`).join(' ');
  eq(sums([noise, out(), back({}, '2026-11-20')]), '2026-10:1000/0/1000/0 2026-11:0/0/0/0', 'שיק שחזר לא מזיז אף חודש');
  eq(sums([noise, out({ bucket: 'צריכה', category: 'בית', status: 'ok' }), back({}, '2026-11-20')]), '2026-10:1000/0/1000/0 2026-11:0/0/0/0', 'גם כשהמשיכה סווגה ביד כהוצאה');
  eq(sums([noise, out()]), '2026-10:1000/0/1000/1', 'שיק שלא חזר מופיע כלא מסווג');
  eq(sums([noise, out({ bucket: 'צריכה', category: 'בית', status: 'ok' })]), '2026-10:1000/500/500/0', 'ואחרי סיווג נספר כהוצאה');
  const two = [out(), c('c', '2026-10-20', 'משיכת שיק 77777', -900)];
  eq(V.bankItems(two).map(x => `${x.total}/${x.sure}/${x.quick}/${x.cheque}/${x.side}`).join(' '), '-900/true/false/true/out -500/true/false/true/out', 'כל שיק הוא פריט משלו, בלי אישור בלחיצה');
  eq(new Set(V.bankItems(two).map(x => x.key)).size, 2, 'מפתח שונה לכל שיק');
  eq(V.bankItems([out(), back()]).length + V.bankAutoItems([out(), back()]).length + V.bankAutoItems(two).length, 0, 'שיק שחזר לא מחכה לכלום, ושיק פתוח לא ב"סווג לבד"');
  const auto = V.bankAutoItems([c('m', '2026-10-01', 'העברה לח.נוסף', -5, { category: 'בין חשבונות שלי' }), c('p', '2026-10-01', 'זיכוי מא', 5, { bucket: 'הכנסה', category: 'העברה מאדם' })]);
  eq(auto.map(x => x.counted).join(), 'false,true', 'רק הכנסה והוצאה מסומנות כנספרות');
  const eff = bankEffective([out(), back(), noise], [], null), M = mergeBounced(eff);
  eq(M.length, 2, 'השיק וההחזרה הם שורה אחת');
  eq(JSON.stringify(M.find(x => x.bounced).bounced), '{"no":"1234","amount":500,"out":"2026-10-15","back":"2026-11-02"}', 'עם שני התאריכים');
  eq(JSON.stringify(mergeBounced(eff.slice(1, 2))[0].bounced), JSON.stringify(M.find(x => x.bounced).bounced), 'גם בחודש שבו מופיע רק אחד מהשניים');
  eq(F.movedTypes(flows([out(), back()])).map(x => `${x.label}/${x.sum}`).join(), 'שיק שחזר/0', 'בטבלת הסוגים: סך 0');
  eq(refundCandidates({ date: '2026-10-30', charge: 500 }, [out(), back()]).length, 0, 'החזרת שיק לא מוצעת כהחזר על הוצאה');
}
