/* שפה אחת: אותו מושג, אותו מספר, בכל מסך. כל הנתונים מומצאים.
   הבית, "עו"ש ותזרים", "על מה הוצאנו" והתחזית מחושבים כאן יחד מאותם
   נתונים; אם מסך אחד יתחיל לספור אחרת, הבדיקה נכשלת. */
import { section, ok, eq } from './lib.mjs';
import * as F from '../js/engines/flowView.js';
import * as H from '../js/engines/homeView.js';
import * as S from '../js/engines/spend.js';
import { BANK_KINDS } from '../js/engines/pendingView.js';
import { capacity } from '../js/engines/forecastView.js';

let n = 0;
const r2 = v => Math.round(v * 100) / 100, add = (l, f) => r2(l.reduce((a, x) => a + f(x), 0));
const b = (date, desc, amount, bucket, category = '', o = {}) => ({ id: `b${++n}`, date, desc, amount, bucket, category, subcategory: '', status: 'ok', ...o });
const e = (date, billingKey, charge, category, o = {}) => ({ id: `e${++n}`, date, billingKey, card: '1111', merchant: `m${n}`, merchantNorm: `m${n}`, charge, category, status: 'ok', ...o });
const MONTHS = ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'];
const bank = MONTHS.flatMap((m, i) => [
  b(`${m}-01`, 'משכורת חברה 123456', 10000 + i * 10, 'הכנסה', 'משכורת'), b(`${m}-05`, 'ועד בית', -300, 'צריכה', 'דיור'),
  b(`${m}-06`, 'משיכה מכספומט', -200, 'צריכה', 'מזומן'), b(`${m}-08`, 'לתיק', -1000, 'הון', 'השקעות')]);
bank.push(b('2026-06-02', 'ישראכרט', -5000, 'העברה', 'סילוק אשראי', { settlesCard: '1111' }));          // בלי פירוט
bank.push(b('2026-08-11', 'ביט מאבא', 700, 'הכנסה', 'מתנות'), b('2026-09-12', 'החזר מביטוח', 400, 'הכנסה', 'החזר מביטוח'));
bank.push(b('2026-09-15', 'ביט', 250, 'העברה', F.REFUND), b('2026-10-15', 'פייבוקס', 150, 'העברה', F.REFUND));
bank.push(b('2026-10-20', 'מזגן', -2500, 'צריכה', 'בית'), b('2026-11-20', 'לא ברור', -900, ''), b('2026-11-22', 'ריבית', -70, 'הון', 'החזר הלוואה', { subcategory: 'ריבית' }));
bank.push(b('2026-11-28', 'סוף', 0, 'העברה'), b('2026-12-17', 'אחרון', 0, 'העברה'));
const exp = MONTHS.slice(1).flatMap((m, i) => [e(`${MONTHS[i]}-14`, m, 1000 + i, 'מזון'), e(`${MONTHS[i]}-20`, m, 300, ''), e(`${MONTHS[i]}-21`, m, 55, 'העברות')]);
exp.push(e('2026-09-10', '2026-10', 1800, 'נסיעות', { tag: 'טיול' }));
/* עסקה וביטול שחוצים חודש חיוב */
exp.push(e('2026-07-30', '2026-08', 135, 'קניות', { merchant: 'x', merchantNorm: 'x' }), e('2026-08-01', '2026-09', -135, 'קניות', { merchant: 'x', merchantNorm: 'x' }));
const oneOff = { items: { [bank.find(r => r.desc === 'מזגן').id]: { note: 'מזגן' } } };
const offsets = { items: { [exp[0].id]: { amount: 150, src: bank.find(r => r.desc === 'פייבוקס').id, note: '' } } };
const data = { bank, expenses: exp, offsets, oneOff, rows: exp.map(d => S.rowOf(d, oneOff, offsets)) };
const today = '2026-12-24', { eff, flows } = F.flowsOf(data, '2026-12'), full = F.fullMonths(flows, bank, today);

section('שפה אחת — "על מה הוצאנו" מול העו"ש');
{
  const wash = S.washPairs(data.rows);
  eq(wash.length, 1, 'יש בנתונים זוג מתקזז שחוצה חודש');
  const list = [...S.consumeRows(data.rows, { basis: 'billing', washPairs: wash }), ...F.bankConsume(eff, { oneOff })];
  flows.forEach(f => {
    const mine = list.filter(x => x.month === f.month), of = k => add(mine.filter(x => (x.kind === 'regular') === k), x => x.v);
    eq(`${of(true)}|${of(false)}`, `${f.running}|${f.special}`, `${f.month}: שוטפות וחד-פעמיות זהות`);
  });
  const cats = l => { const m = {}; l.forEach(([c, v]) => { m[c] = r2((m[c] || 0) + v); }); return JSON.stringify(Object.entries(m).filter(x => x[1]).sort()); };
  const f = flows.find(x => x.month === '2026-11');
  eq(cats(list.filter(x => x.month === '2026-11' && x.kind === 'regular').map(x => [x.cat, x.v])), cats(H.byCategory(flows, '2026-11', 99).rows.map(r => [r.cat, r.now])), 'אותן קטגוריות ואותם סכומים כמו בבית');
  ok(![...f.runningRows, ...f.specialRows].some(x => !x.credit && S.isInterest(x.row)) && f.movedRows.some(S.isInterest), 'ריבית על הלוואה: חלק מההחזר, לא הוצאה');
  const total = l => add(l, x => x.v), byDate = [...S.consumeRows(data.rows, { basis: 'date' }), ...F.bankConsume(eff, { basis: 'date', oneOff })];
  eq(total(byDate), add(flows, x => x.running + x.special), 'לפי קנייה: אותו כסף, בחודשים אחרים');
  eq(byDate.find(x => x.cat === F.CARD_LUMP).month, '2026-05', 'כרטיס בלי פירוט שייך לחודש שלפני החיוב');
}

section('שפה אחת — חודש ממוצע');
{
  eq(full.map(f => f.month).join(), MONTHS.slice(0, 6).join(), 'חודשים מלאים בלבד: בלי הנוכחי');
  eq(F.fullMonths(flows, bank.filter(r => r.date < '2026-11-21'), today).length, 5, 'חודש שנקלט חלקית לא נכנס');
  const avg = F.averages(full), cap = capacity(full), next = H.nextView({ full, planned: null, month: '2026-12' });
  eq(`${cap.actual}|${cap.regular}|${cap.special}`, `${r2(avg.left - avg.specialIn)}|${avg.leftRunning}|${avg.special}`, 'התחזית והעו"ש: אותו ממוצע');
  eq(next.left, avg.leftRunning, 'הצפי בבית, בלי הוצאות מתוכננות, הוא אותו מספר');
  ok(Math.abs(avg.leftRunning - avg.special + avg.specialIn - avg.left) < 0.02, 'ההפרש ביניהם הוא החד-פעמיות, בהוצאות ובהכנסות');
  /* מתנה (700) והחזר מביטוח (400): נשארים בחודש שלהם, ולא ממשיכים קדימה */
  eq(avg.specialIn, r2(1100 / 6), 'הכנסה שלא חוזרת, בממוצע');
  const without = bank.filter(r => !F.ONCE_IN.includes(r.category)), G = F.fullMonths(F.flowsOf({ ...data, bank: without }, '2026-12').flows, without, today), c2 = capacity(G);
  ok(Math.abs(c2.actual - cap.actual) < 0.02 && Math.abs(c2.regular - cap.regular) < 0.02 && Math.abs(c2.income - cap.income) < 0.02, 'קדימה: כאילו המתנה וההחזר לא היו');
  eq(r2(flows.find(f => f.month === '2026-08').left - F.flowsOf({ ...data, bank: without }, '2026-12').flows.find(f => f.month === '2026-08').left), 700, 'בחודש עצמו: המתנה נספרת במלואה');
  const o = H.outlook(flows.find(f => f.month === '2026-08'));
  eq(o.leftRunning, r2(o.left + o.special - 700), 'גם בבית: בלי חד-פעמיות = בלי המתנה');
  eq(F.ONCE_IN.filter(c => BANK_KINDS.in.some(k => k.category === c)).length, F.ONCE_IN.length, 'השמות זהים לסוגים שבוחרים ב"לסיווג"');
}

section('שפה אחת — כל שקל במקום אחד');
{
  flows.forEach(f => {
    const mine = eff.filter(r => r.date.startsWith(f.month)), ids = [...f.incomeRows.map(x => x.row), ...[...f.runningRows, ...f.specialRows].filter(x => !x.credit).map(x => x.row), ...f.movedRows, ...f.openRows].map(r => r.id);
    ok(ids.length === new Set(ids).size && ids.length === mine.length, `${f.month}: כל תנועה נספרת פעם אחת`);
  });
  const loose = F.looseRefunds(eff);
  eq(`${loose.n}|${loose.sum}`, '1|250', 'החזר שקוזז יורד מהרשימה, והשאר מחכה');
}
