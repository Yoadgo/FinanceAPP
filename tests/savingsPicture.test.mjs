/* תמונת החיסכון: אחורה והחודש שרץ. כל הנתונים מומצאים. */
import { section, ok, eq } from './lib.mjs';
import * as P from '../js/engines/savingsPicture.js';
import { flowsOf } from '../js/engines/flowView.js';
import { bankEffective, rowOf } from '../js/engines/spend.js';
import { withMonths } from '../js/engines/month.js';

let n = 0;
const b = (date, desc, amount, bucket, category) => ({ id: `b${++n}`, date, desc, amount, bucket, category, freq: 'קבוע' });
const c = (date, billingKey, merchant, charge, category, more = {}) => ({ id: `c${++n}`, date, billingKey, merchant, merchantNorm: merchant, amount: charge, charge, category, card: '1111', ...more });

/* חמישה חודשים מלאים (יוני–אוקטובר), נובמבר מלא, ודצמבר עד 23 */
const MONTHS = ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'];
const next = m => (m === '2026-12' ? '2027-01' : `2026-${String(Number(m.slice(5)) + 1).padStart(2, '0')}`);
const bank = [], expenses = [];
MONTHS.forEach((m, i) => {
  bank.push(b(`${next(m)}-01`, 'מעסיק בע"מ', 10000, 'הכנסה', 'משכורת'));
  bank.push(b(`${next(m)}-14`, 'העברה לפיקדון', -1000, 'הון', 'חיסכון'));
  bank.push(b(`${m}-20`, 'ועד בית 123456', -300, 'צריכה', 'בית'));
  expenses.push(c(`${m}-10`, next(m), 'סופר', 2000 + i * 100, 'מזון'));
  expenses.push(c(`${m}-28`, next(m), 'מסעדה', 400 + i * 100, 'מסעדות ובתי קפה'));
  expenses.push(c(`${m}-05`, next(m), 'מנוי', 50, 'תקשורת'));
});
/* נובמבר: משיכה מהתיק, טיול, ותשלום לבית */
bank.push(b('2026-11-20', 'משיכה מהתיק', 400, 'הון', 'השקעות'));
bank.push(b('2026-11-21', 'לקבלן', -700, 'הון', 'קניית הבית'));
expenses.push(c('2026-11-15', '2026-12', 'מלון', 900, 'חופשות', { tag: 'טיול' }));
bank.push(b('2026-06-13', 'תחילת הנתונים', -1, 'צריכה', 'אחר'));
/* דצמבר עד 23 */
bank.push(b('2026-12-13', 'ועד בית 999', -0.0001, 'צריכה', 'אחר'));
bank.push(b('2026-12-18', 'העברה לתיק ידנית', -500, 'הון', 'השקעות'));
bank.push(b('2026-12-23', 'חנות', -80, 'צריכה', 'צרכנות'));
expenses.push(c('2026-12-10', '2027-01', 'סופר', 1500, 'מזון'));
expenses.push(c('2026-10-02', '2027-01', 'תנור', 200, 'צרכנות', { noteKind: 'installment', installment: 2, installments: 6, amount: 1200 }));

const data = { bank, expenses, rows: expenses.map(d => rowOf(d)), oneOff: null, offsets: null };
const { eff, flows } = flowsOf(data);
const pots = [{ id: 's', kind: 'study', deposits: [{ sal: '2026-10', me: 100, er: 300, sev: 0, tot: 400 }, { sal: '2026-11', me: 100, er: 300, sev: 0, tot: 400 }] }, { id: 'p', kind: 'pension', deposits: [{ sal: '2026-11', tot: 999 }] }];
const loans = [{ id: 'l', status: 'ok', viaSalary: true, rows: [{ date: '2026-12-05', principal: 250, interest: 40, pay: 290, src: 'bank' }, { date: '2027-01-05', principal: 260, interest: 30, pay: 290, src: 'plan' }] }];
const today = '2026-12-26';
const past = P.pastView({ flows, eff, pots, loans, today });

section('חיסכון — אחורה');
{
  const nov = past.months.find(m => m.month === '2026-11');
  eq(P.currentMonth('2027-01-12'), '2026-12', 'עד ה-12 זה עדיין החודש הקודם');
  eq(past.months[past.months.length - 1].month, '2026-11', 'החודש שרץ לא בעבר');
  eq(nov.cash, 600, 'מזומן = מה שעבר לחיסכון פחות מה שנמשך');
  eq(`${nov.study}|${nov.principal}|${nov.interest}`, '400|250|40', 'השתלמות לפי חודש משכורת, וקרן בלבד; פנסיה לא');
  eq(nov.total, 1250, 'ביחד, בלי ריבית ובלי תשלום לבית');
  eq(nov.house, 700, 'תשלום ישיר לבית מוצג בנפרד');
  eq(nov.left, Math.round((nov.income - nov.spend - 700 - 600) * 100) / 100, 'מה שנשאר');
  eq(nov.odd.map(x => `${x.label}:${x.v}`).join(), 'טיול:900', 'חריג = חד-פעמי או טיול');
  eq(past.cash, past.months.filter(m => !m.partial).reduce((a, m) => a + m.cash, 0), 'המצטבר רק מחודשים מלאים');
}

section('חיסכון — החודש שרץ');
{
  const planned = { items: { p1: { month: '2026-12', label: 'ביטוח רכב', amount: 600 }, p2: { month: '2027-01', label: 'אחר', amount: 5 } } };
  const extra = { items: { x1: { month: '2026-12', kind: 'save', label: 'בונוס', amount: 200 } } };
  const F = P.forecastMonth({ flows, eff, rows: data.rows, pots, loans, planned, extra, today });
  const get = id => F.items.find(x => x.id === id), T = P.totals(F.items);
  eq(`${F.month}|${F.asOf}|${F.months}`, '2026-12|2026-12-23|6', 'החודש, עד מתי, וכמה חודשים נמדדו');
  eq(F.items.find(x => x.dir === 'in' && x.group === 'known').v, 10000, 'משכורת שעוד לא הגיעה');
  eq(get('standing'), undefined, 'ועד בית שכבר ירד החודש (אותה חתימה) לא נספר שוב');
  eq(get('done-credit').v, 1700, 'אשראי שנקלט, כולל התשלום שכבר בפירוט');
  eq(get('installments'), undefined, 'תשלום שכבר בפירוט החיוב לא נספר שוב');
  eq(get('subs').v, 50, 'מנוי שעוד לא חויב');
  eq(get('p1').v, 600, 'הוצאה מתוכננת של החודש בלבד');
  eq(get('p2'), undefined, 'ולא של חודש אחר');
  eq(F.items.filter(x => x.dir === 'save').map(x => x.v).join(), '500,1000,200', 'העברה שבוצעה, ההעברה הקבועה, והאילוץ');
  eq(T.saved, 1700, 'צפוי לעבור לחיסכון');
  eq(T.savedDone, 500, 'מזה בפועל');
  eq(get('est-מסעדות ובתי קפה').v, 650, 'אומדן: ממוצע מה שהוצא אחרי ה-23');
  eq(get('est-מזון'), undefined, 'קנייה מוקדמת בחודש לא באומדן של הסוף');
  const G = P.totals(F.items, new Set(), 250);
  eq(`${G.hi - G.before}|${G.before - G.lo}|${T.lo}`, '250|250|null', 'הטווח סביב היתרה לפני חיסכון; בלי מדידה אין טווח');
  eq(`${T.before}|${T.left}`, `${T.income - T.done - T.known - T.est}|${T.before - T.saved}`, 'כל שקל פעם אחת, לפני חיסכון ואחריו');
  eq(`${F.study}|${F.principal}`, `${F.study}|260`, 'קרן החודש לפי הלוח');
  const off = P.totals(F.items, new Set(['p1']));
  eq(off.left - T.left, 600, 'החרגה מחזירה את הסכום');
  /* תשלום שהחיוב שלו עוד לא נקלט */
  const without = data.rows.filter(r => r.merchant !== 'תנור').concat(rowOf(c('2026-10-02', '2026-12', 'תנור', 200, 'צרכנות', { noteKind: 'installment', installment: 1, installments: 6, amount: 1200 })));
  eq(P.forecastMonth({ flows, eff, rows: without, today }).items.find(x => x.id === 'installments').v, 200, 'תשלום פתוח שטרם הופיע');
  /* ביטוח שנתי שחוזר: הרכישה הישנה הסתיימה, החדשה ממשיכה */
  const yearly = (date, billing, installment) => rowOf(c(date, billing, 'ביטוח', 90, 'צרכנות', { noteKind: 'installment', installment, installments: 12, amount: 1080 }));
  eq(P.forecastMonth({ flows, eff, rows: [...data.rows, yearly('2025-11-01', '2026-11', 12), yearly('2026-11-01', '2026-12', 1)], today }).items.find(x => x.id === 'installments').v, 90, 'רכישה זהה שחוזרת לא נבלעת בקודמת');
  eq(P.nextUpdate('2026-12-26'), '2026-12-27', 'העדכון הבא'); eq(P.nextUpdate('2026-12-27'), '2027-01-04', 'מעבר שנה');
  eq(P.nextUpdate('2026-12-04'), '2026-12-16', 'באותו חודש');
}

section('חיסכון — מתנה שמגיעה כל חודש');
{
  /* בשבוע הראשון, ולכן שייכת לחודש שלפני. של נובמבר הגיעה באיחור, ב-14.12 */
  const gifts = MONTHS.map(m => b(m === '2026-11' ? '2026-12-14' : `${next(m)}-07`, 'זיכוי מסבא', 700, 'הכנסה', 'מתנות')), late = gifts[5];
  const others = [b('2026-10-20', 'זיכוי מדוד', 300, 'הכנסה', 'מתנות'), b('2026-11-20', 'זיכוי מדוד', 5000, 'הכנסה', 'מתנות'), b('2026-09-20', 'זיכוי מדוד', 300, 'הכנסה', 'מתנות')];
  const run = (list, at = today) => { const X = flowsOf({ ...data, bank: [...bank, ...list] }); return { X, F: P.forecastMonth({ flows: X.flows, eff: X.eff, rows: data.rows, today: at }) }; };
  const gift = R => R.F.items.filter(x => x.dir === 'in' && /סבא|דוד/.test(x.label)).map(x => `${x.group}:${x.v}`).join();
  const moved = withMonths(gifts, { items: { [late.id]: '2026-11' } }), R = run([...moved, ...others]);
  eq(gift(R), 'known:700', 'בצפי פעם אחת, והמתנה המאוחרת לא נספרת בחודש שרץ');
  eq(R.F.items.find(x => /סבא/.test(x.label)).sub.includes('ב-7 לחודש'), true, 'מועד: בשבוע הראשון');
  eq(R.X.flows.every(f => !('expIncome' in f)), true, 'לחודש בעו"ש אין צפי משלו: יש צפי אחד, forecastMonth');
  eq(gift(run([...moved, b('2027-01-05', 'זיכוי מסבא', 100, 'הכנסה', 'מתנות')], '2027-01-08')), 'done:100,known:700', 'סכום קטן מאותו שולח לא מבטל את המתנה הקבועה');
  eq(gift(run([...moved, b('2027-01-07', 'זיכוי מסבא', 700, 'הכנסה', 'מתנות')], '2027-01-08')), 'done:700', 'אחרי שהגיעה: בפועל, ולא שוב בצפי');
  eq(gift(run(moved.filter((_, i) => i !== 4))), '', 'חסרה באחד משלושת החודשים האחרונים: לא קבועה');
}

section('חיסכון — תיקוני המבקר');
{
  const loanBank = [...bank, b('2026-11-25', 'זיכוי הלוואה', 5000, 'הון', 'הלוואה שהתקבלה')];
  const L = flowsOf({ ...data, bank: loanBank }), nov = P.pastView({ flows: L.flows, eff: L.eff, today }).months.find(m => m.month === '2026-11');
  const may = [...bank, b('2026-06-02', 'משיכה מהתיק', 30000, 'הון', 'השקעות')];
  const M = flowsOf({ ...data, bank: may }), V = P.pastView({ flows: M.flows, eff: M.eff, today });
  eq(`${V.from}|${V.skipped.map(m => `${m.month}:${m.cash}`).join()}`, '2026-06|2026-05:-30000', 'חודש חלקי מוצג בנפרד');
  eq(V.cash, P.pastView({ flows, eff, today }).cash, 'ולא משנה את המצטבר');
  eq(nov.net, Math.round((nov.income - nov.spend - nov.house - nov.loanCash - nov.cash + 5000) * 100) / 100, 'סגירת החודש כוללת כסף שלא נספר, פעם אחת');
  const big = [...bank, b('2026-11-25', 'העברה לפיקדון', -50000, 'הון', 'חיסכון')];
  const G = flowsOf({ ...data, bank: big }), g = P.pastView({ flows: G.flows, eff: G.eff, today }).months.find(m => m.month === '2026-11');
  const before = P.pastView({ flows, eff, today }).months.find(m => m.month === '2026-11');
  eq(`${before.fromBefore}|${g.fromBefore}`, `|${g.cash + g.net <= 0 ? 'all' : 'part'}`, 'העברה גדולה מההכנסות באה מכסף קודם');
  const moves = [c('2026-10-06', '2026-11', 'פייבוקס', 250, 'העברות'), c('2026-12-02', '2027-01', 'פייבוקס', 80, 'העברות')];
  const all = [...data.rows, ...moves.map(d => rowOf(d))];
  const withCard = P.pastView({ flows, eff, rows: all, today }).months.find(m => m.month === '2026-10');
  const plain = P.pastView({ flows, eff, today }).months.find(m => m.month === '2026-10');
  eq(`${withCard.card}|${withCard.spend === plain.spend}|${Math.round((withCard.net - plain.net) * 100) / 100}`, '-250|true|-250', 'העברה מהכרטיס אינה הוצאה, אבל יורדת מהנשאר');
  eq(P.forecastMonth({ flows, eff, rows: all, today }).items.find(x => x.id === 'done-card-move').v, 80, 'גם בצפי של החודש שרץ');
  eq(nov.other.map(x => `${x.label}:${x.v}`).join(), 'הלוואה שהתקבלה:5000', 'כסף שלא נספר מוצג בהרכב החודש');

  /* כאל בלי מספר כרטיס: הסילוק לא מוצג כ"לא נספר" */
  const calBank = [...bank, b('2026-11-02', 'הרשאה כאל', -123, 'צריכה', 'כללי')];
  const K = flowsOf({ ...data, bank: calBank, expenses: [...expenses, c('2026-10-09', '2026-11', 'חנות', 123, 'צרכנות', { issuer: 'כאל', card: '9999', billing: '02/11/2026' })] });
  eq(P.pastView({ flows: K.flows, eff: K.eff, today }).months.flatMap(m => m.other).filter(x => x.label === 'כללי').length, 0, 'סילוק כאל לא מוצג כלא נספר');

  const rowsOf = list => list.map(([date, pay]) => ({ date, pay, principal: pay, interest: 0, src: date > today ? 'plan' : 'bank' }));
  const via = [{ id: 'v', viaSalary: true, rows: rowsOf([...MONTHS.map(m => [`${next(m)}-01`, 2918]), ['2027-01-01', 4263]]) }];
  const F = P.forecastMonth({ flows, eff, rows: data.rows, loans: via, today });
  eq(F.items.find(x => x.id === 'salary-loans').v, 1345, 'ניכוי גדול יותר מהמשכורת יורד מהצפי');

  /* חודשים בלי פירוט כאל ירדו כסכום אחד. כשפירוט החודש קיים, הוא לא נספר שוב */
  const lumps = [...bank, ...MONTHS.map((m, i) => b(`${m}-25`, 'הרשאה כאל', -(100 + i * 60), 'צריכה', 'כללי'))];
  const C = flowsOf({ ...data, bank: lumps }), cal = data.rows.filter(r => r.merchant === 'סופר').map(r => ({ ...r, id: `k${r.id}`, card: '9927' }));
  const rows = [...data.rows, ...cal];
  const sumOf = set => P.totals(P.forecastMonth({ flows: C.flows, eff: C.eff, rows, cal: set, today }).items);
  ok(sumOf(new Set()).est + sumOf(new Set()).known > sumOf(new Set(['9927'])).est + sumOf(new Set(['9927'])).known, 'כאל לא נספר פעמיים');
}

section('חיסכון — מה שהתממש יורד מהצפי');
{
  const est = (o, re = /./) => P.forecastMonth({ flows, eff, rows: data.rows, today, ...o }).items.filter(x => x.group === 'est' && re.test(x.label)).reduce((a, x) => a + x.v, 0);
  /* כל כרטיס לבד: כרטיס שני שלא נקלט החודש נשאר באומדן המלא שלו */
  const two = [...data.rows, ...MONTHS.map((m, i) => rowOf(c(`${m}-10`, next(m), 'דלק', 60 + i * 24, 'תחבורה ורכב', { card: '2222' })))];
  eq(est({ rows: two }, /תחבורה/), 120, 'קובץ של כרטיס אחד לא מקטין את האומדן של כרטיס אחר');
  eq(est({ rows: [...two, rowOf(c('2026-12-11', '2027-01', 'דלק', 90, 'תחבורה ורכב', { card: '2222' }))] }, /תחבורה/), 0, 'נקלט: בפועל במקום אומדן');
  /* אומדן הסוף: 650 ב-28 לחודש */
  const imp = (fileAt, more = {}) => P.creditSeen([{ kind: 'credit', status: 'ok', billingMonth: '02/01/2027', cards: ['1111'], fileAt, ...more }], '2026-12');
  eq(`${imp('2026-12-29T10:00')['1111']}|${imp('2027-01-04T10:00')['1111']}|${imp(null)['1111']}`, '2026-12-26|9999-12-31|9999-12-31', 'קובץ פתוח מכסה עד שלושה ימים לפניו; אחרי החיוב הפירוט סגור');
  eq(`${Object.keys(imp('2027-01-04', { voided: true })).length}|${Object.keys(P.creditSeen([{ kind: 'credit', status: 'ok', billingMonth: '02/12/2026', cards: ['1111'] }], '2026-12')).length}`, '0|0', 'קליטה שבוטלה, וחיוב של חודש אחר, לא נספרים');
  eq(`${est({})}|${est({ seen: { 1111: '2026-12-27' } })}|${est({ seen: { 1111: '2026-12-28' } })}|${est({ seen: imp('2027-01-04') })}`, '650|650|0|0', 'האומדן יורד כשהקובץ מכסה את היום, גם אם לא קנינו בו');
  /* תשלום מהחשבון שהקדים את מועדו: 600 ב-5 לחודש שאחרי, והחודש שולמו 400 ב-20 */
  const fees = MONTHS.map((m, i) => b(`${next(m)}-05`, `קורס ${'אבגדהו'[i]}`, -600, 'צריכה', 'לימודים'));
  const run = list => { const X = flowsOf({ ...data, bank: [...bank, ...list] }); return est({ flows: X.flows, eff: X.eff }, /לימודים/); };
  eq(`${run(fees)}|${run([...fees, b('2026-12-20', 'קורס ז', -400, 'צריכה', 'לימודים')])}|${run([...fees, b('2026-12-20', 'קורס ז', -900, 'צריכה', 'לימודים')])}`, '600|200|0', 'מה ששולם יורד מהאומדן של אותה קטגוריה, לא מתחת ל-0');
  /* הוצאה מתוכננת שכבר ירדה */
  const plan = (amount, rows = data.rows) => P.forecastMonth({ flows, eff, rows, today, planned: { items: { q: { month: '2026-12', label: 'מדפסת', amount }, q2: { month: '2026-12', label: 'עוד אחת', amount } } } }).items.filter(x => x.planned).map(x => `${x.v}:${!!x.met}`).join();
  eq(plan(777), '777:false,777:false', 'עוד לא ירדה: בצפי');
  eq(plan(777, [...data.rows, rowOf(c('2026-12-20', '2027-01', 'חנות', 775, 'צרכנות'))]), '0:true,777:false', 'ירדה באותו סכום: לא נספרת שוב, ורכישה אחת סוגרת הוצאה אחת');
  /* הכנסה והעברה לחיסכון שהוסיפו, לפני הקליטה ואחריה */
  const ex = (kind, amount, list = [], n = 1) => {
    const X = flowsOf({ ...data, bank: [...bank, ...list] });
    const f = P.forecastMonth({ flows: X.flows, eff: X.eff, rows: data.rows, today, extra: { items: Object.fromEntries(Array.from({ length: n }, (_, i) => [`e${i}`, { month: '2026-12', kind, label: 'אילוץ', amount }])) } });
    return { is: f.items.filter(x => x.extra).map(x => `${x.v}:${x.met}`).join(), t: P.totals(f.items) };
  };
  const bonusIn = b('2026-12-22', 'זיכוי פרס', 3010, 'הכנסה', 'אחר');
  eq(`${ex('in', 3000).is}|${ex('in', 3000, [bonusIn]).is}|${ex('in', 3000, [bonusIn], 2).is}`, '3000:false|0:true|0:true,3000:false', 'הכנסה שהוסיפו ונכנסה לא נספרת שוב, ותנועה אחת סוגרת אחת');
  eq(ex('in', 3010, [bonusIn]).t.before, ex('in', 3010).t.before, 'הצפי לא זז כשהיא נכנסת');
  eq(ex('in', 2900, [bonusIn]).is, '2900:false', 'סכום אחר: נשארת');
  const pay = b('2026-12-24', bank.find(r => r.category === 'משכורת').desc, 10000, 'הכנסה', 'משכורת');
  eq(`${ex('in', 10000, [pay]).is}|${ex('in', 3000, [pay, { ...bonusIn, desc: pay.desc, category: 'משכורת' }]).is}`, '10000:false|0:true', 'המשכורת הרגילה לא סוגרת הכנסה שהוסיפו; בונוס מאותו מעסיק כן');
  eq(`${ex('save', 500).is}|${ex('save', 700).is}|${ex('in', 500).is}`, '0:true|700:false|500:false', 'גם העברה לחיסכון, ורק באותו כיוון');
}

section('חיסכון — בדיקה לאחור ובלי נתונים');
{
  const point = P.forecastMonth({ flows, eff, rows: data.rows, loans, today }).point;
  eq(JSON.stringify(point), JSON.stringify({ month: '2026-12', today, bank: '2026-12-23', cards: { 1111: '2026-12-10' } }), 'הנקודה: עד מתי ראינו כל מקור');
  eq(JSON.stringify(P.stationPoint('2026-12', 16, ['a']).cards) + P.stationPoint('2026-12', 4, ['a']).bank, '{"a":"2026-12-13"}2027-01-04', 'תחנות העדכון');
  const back = (X, rows, at = P.stationPoint('2026-12', 16, ['1111'])) => P.backtest({ flows: X.flows, eff: X.eff, rows, point: at, past: P.pastView({ flows: X.flows, eff: X.eff, rows, today }) });
  const B = back({ flows, eff }, data.rows);
  eq(B.list.map(x => x.month).join(), '2026-08,2026-09,2026-10,2026-11', 'חודש נמדד רק כשיש לפניו שני חודשים מלאים');
  /* ב-16: מסעדה ב-28 עולה ב-100 לחודש. אוגוסט: 600 מול ממוצע 450; נובמבר: 900 מול 600 */
  eq(B.list.map(x => x.gap).join(), '-150,-200,-250,-300', 'הפער חושב ביד');
  eq(`${B.worst}|${B.typical}`, '300|225', 'הטווח = הפער הגדול ביותר');
  eq(B.list[3].eventsOut, 900, 'טיול אחרי הנקודה (האשראי נראה עד ה-13) הוא אירוע, לא טעות');
  /* אירועים אחרי הנקודה לא מרחיבים את הטווח */
  const odd = [b('2026-11-05', 'שכר לימוד א', -8000, 'צריכה', 'לימודים'), b('2026-12-06', 'שכר לימוד ב', -5000, 'צריכה', 'לימודים'), b('2026-10-18', 'זיכוי מדוד', 9000, 'הכנסה', 'מתנות'), b('2026-10-19', 'זיכוי ביטוח', 700, 'הכנסה', 'החזר מביטוח')];
  const X = flowsOf({ ...data, bank: [...bank, ...odd] }), O = back(X, data.rows);
  eq(O.list.map(x => x.gap).join(), B.list.map(x => x.gap).join(), 'לימודים, מתנה גדולה והחזר ביטוח מחוץ לפער');
  eq(O.list.slice(2).map(x => `${x.eventsIn}/${x.eventsOut}`).join(), '9700/8000,0/5900', 'והם מדווחים בנפרד');
  const bonus = flowsOf({ ...data, bank: bank.map(r => (r.date === '2026-12-01' ? { ...r, amount: 22000 } : r.date === '2026-11-01' ? { ...r, amount: 10400 } : r)) });
  eq(back(bonus, data.rows).list.map(x => x.gap).join(), '-150,-200,150,-300', 'תוספת חריגה למשכורת בחוץ, סטייה רגילה בפנים');

  /* תשלום גדול ונדיר: לאישור ולא ממוצע */
  const run = (o = {}, at = X) => P.forecastMonth({ flows: at.flows, eff: at.eff, rows: data.rows, today, ...o });
  const show = f => `${f.items.filter(x => /לימודים/.test(x.label)).map(x => `${x.group}:${x.v}`).join()}|${f.maybe.map(x => `${x.cat}:${x.list.map(y => y.v).join('+')}`).join()}`;
  eq(show(run()), '|לימודים:8000+5000', 'לא נספר, ומוצג לאישור');
  const yes = (more = {}) => ({ planned: { items: { q: { month: '2026-12', label: 'לימודים', amount: 6000, rare: 'לימודים', asked: '2026-12', ...more } } } });
  eq(show(run(yes())), 'known:6000|', 'אושר: נספר פעם אחת, בלי לשאול שוב');
  eq(show(run(yes({ month: '2027-01' }))), '|', 'אושר לחודש הבא: לא נספר החודש, ולא נשאל שוב');
  const no = run({ extra: { items: { z: { month: '2026-12', kind: 'no', rare: 'לימודים', label: 'לימודים', amount: 0 } } } });
  eq(`${show(no)}|${P.totals(no.items).before === P.totals(run().items).before}`, '||true', 'נדחה: לא מוצג ולא משנה סכום');
  const said = month => show(run({ extra: { items: { z: { month, kind: 'no', rare: 'לימודים', label: 'לימודים', amount: 0 } } } }));
  eq(`${said('2026-12')}#${said('2026-11')}`, '|#|לימודים:8000+5000', '"לא צפוי" בתוקף עד תשלום חדש: תשלום של נובמבר אחרי החלטה מנובמבר נשאל שוב');
  const paid = flowsOf({ ...data, bank: [...bank, ...odd, b('2026-12-20', 'שכר לימוד ג', -5500, 'צריכה', 'לימודים')] });
  eq(`${show(run({}, paid))}#${show(run(yes(), paid))}`, '|#known:0|', 'כבר ירד, גם בסכום אחר: רק בפועל');
  const often = flowsOf({ ...data, bank: [...bank, ...odd, b('2026-10-05', 'שכר לימוד ד', -5000, 'צריכה', 'לימודים')] });
  eq(`${show(run({}, often))}#${show(run(yes(), often))}`, 'est:3000|#known:6000|', 'במחצית החודשים זה כבר שוטף; ומה שאושר לא נספר גם באומדן');
  const jan = yes({ month: '2026-11', asked: '2026-11' });
  eq(show(run(jan, often)), '|לימודים:5000+8000+5000', 'קטגוריה שהוכרעה פעם נשארת נדירה: שוב לאישור, לא בממוצע');
  eq(P.bigAverage(X.flows.filter(f => f.month < '2026-12' && f.month > '2026-05'))['לימודים'], (8000 + 5000) / 6, 'החלק שכבר בתוך הממוצע החודשי');
  eq(run({}, flowsOf({ ...data, bank: [...bank, b('2026-12-06', 'שיעור', -300, 'צריכה', 'לימודים')] })).maybe.length, 0, 'סכום קטן נשאר בממוצע');
  const F = P.forecastMonth({ flows: [], eff: [], rows: [], today });
  eq(`${F.items.length}|${F.months}|${F.asOf}`, '0|0|', 'בלי נתונים אין אומדן ואין תאריך');
  eq(P.pastView({ flows: [], eff: [], today }).total, 0, 'ובעבר אין כלום');
  ok(bankEffective(bank, expenses).length === bank.length, 'הנתונים המומצאים תקינים');
}
