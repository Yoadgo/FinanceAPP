/* תחזית: "ידוע מראש". כל הנתונים מומצאים, והמספרים חושבו ביד. בלי תשואה:
   into 'cash' ברמה הגבוהה הוא 1-, ולכן בודקים סכומים שנצברו או תשואה 0. */
import { section, ok, eq } from './lib.mjs';
import * as V from '../js/engines/forecastView.js';
import * as K from '../js/engines/forecastKnown.js';
import * as F from '../js/engines/flowView.js';
import { loansView } from '../js/engines/loans.js';

const near = (a, b, msg, tol = 0.01) => ok(Math.abs(a - b) < tol, `${msg} — קיבלתי ${a}, ציפיתי ${b}`);
const cap = { actual: 1000, regular: 1500, special: 500, n: 4, months: ['2026-08', '2026-09', '2026-10', '2026-11'].map(month => ({ month })) };
const start = '2026-12', none = { cash: 0, steps: [], pays: [], loans: [], planned: [] };
const zero = { id: 'z', kind: 'study', balance: 10000, monthly: 0, feeBalancePct: 0, returns: [0, 0, 0] };
/* פיקדון ברמה הנמוכה = 0% ריאלי: חשבון פשוט */
const flat = (sc, known, o = {}) => V.projectScenario({ into: 'deposit', funds: 'keep', events: [], ...sc }, { cap, start, funds: [], years: 2, level: 0, known: { ...none, ...known }, ...o });

section('תחזית — שינוי קבוע מתאריך');
{
  const steps = [{ id: 's', from: '2027-04', to: null, amount: 200 }];
  const p = flat({ base: 'actual' }, { steps });
  eq(p.rows[3].saved, 3000, 'עד מרץ: בלי שינוי');
  eq(p.rows[4].saved, 4200, 'מאפריל, כולל אפריל: 1,000 ועוד 200');
  eq(p.rows[24].saved, 24000 + 21 * 200, 'עד סוף הטווח: 21 חודשים');
  eq(flat({ base: 'regular' }, { steps }).rows[24].saved, 36000 + 4200, 'אותו שינוי בכל תרחיש');
  eq(flat({ base: 'fixed', amount: 100 }, { steps }).rows[24].saved, 2400 + 4200, 'גם בסכום קבוע');
  eq(flat({ base: 'actual' }, { steps: [{ from: '2027-04', to: '2027-06', amount: -200 }] }).rows[24].saved, 24000 - 600, 'עם תאריך סיום, כולל חודש הסיום');
  eq(flat({ base: 'actual' }, { steps: [{ from: '2026-01', to: null, amount: 10 }] }).rows[2].saved, 2020, 'תאריך שעבר: נספר מהחודש הבא');
  eq(flat({ base: 'actual' }, { cash: 700 }).rows[0].total, 700, 'כסף שכבר בצד: מהיום');
}

section('תחזית — לוח תשלומים');
{
  const known = { ...none, pays: [{ id: 'a', month: '2027-02', amount: 1500, label: 'הבית' }, { id: 'b', month: '2027-03', amount: 9000, label: 'הבית' }, { id: 'c', month: '2027-06', amount: 9000, label: 'הבית' }] };
  /* פברואר: 2,000 פחות 1,500 = 500. מרץ: 1,500 פחות 9,000: 7,500 מהקופה, נשארו בה 2,500.
     יוני: נצברו 3,000, ועוד 2,500 מהקופה, פחות 9,000: חסרים 3,500. */
  const row = flat({ base: 'actual' }, known, { funds: [zero] }), res = { levels: [row, row, row] };
  const [a, b, c] = V.paymentCheck(res, known);
  eq(`${a.funds}|${a.missing}|${a.left}`, '0|0|10500', 'התשלום הראשון: מהחיסכון');
  eq(`${b.funds}|${b.missing}|${b.left}`, '7500|0|2500', 'השני: רובו מהקופה');
  eq(`${c.funds}|${c.missing}|${c.left}`, '2500|3500|-3500', 'השלישי: חסר');
  ok(row.short, 'התרחיש מסומן');
  const later = flat({ base: 'actual' }, known, { funds: [{ ...zero, liquidFrom: '2027-05-01' }] });
  eq(later.rows[3].took.funds, 0, 'קופה שעוד לא נזילה לא מממנת תשלום');
  eq(later.rows[3].saved, -7500, 'והחסר נשאר גלוי');
  ok(V.paymentCheck(res, { ...known, pays: [{ month: '2026-12', amount: 1 }] })[0].outside, 'תשלום של החודש הנוכחי: מחוץ לתחזית, מסומן');

  const low = V.lowPoint(res, 2);
  eq(`${low.month}|${low.total}`, '2027-06|-3500', 'הנקודה הנמוכה: יוני');
  eq(V.lowPoint({ levels: [0, flat({ base: 'actual' }, {})] }, 2).index, 0, 'רק עולה: הנקודה הנמוכה היא היום');
  eq(V.lowPoint(res, 0).index, 0, 'רק בתוך הטווח שמוצג');

  const ctx = { cap, start, funds: [zero], portfolio: null, known }, sc = { base: 'actual', into: 'deposit', funds: 'keep', events: [] };
  const extra = V.requiredForPayments(sc, ctx, known);
  /* חסרים 3,500 אחרי 6 חודשים: מעט פחות מ-583.33, בגלל 1% תשואה */
  ok(extra > 560 && extra < 583.34, `תוספת לכל חודש שסוגרת את החסר (${extra})`);
  ok(!V.projectScenario({ ...sc, delta: extra + 0.01 }, { ...ctx, years: 1 }).short, 'עם התוספת לא חסר');
  ok(V.projectScenario({ ...sc, delta: extra - 1 }, { ...ctx, years: 1 }).short, 'שקל פחות: חסר');
  eq(V.requiredForPayments(sc, ctx, none), 0, 'בלי תשלומים: 0');
}

section('תחזית — הלוואות והוצאות מתוכננות');
{
  const plan = (from, n, pay) => Array.from({ length: n }, (_, i) => ({ src: 'plan', date: `${V.addMonths(from, i)}-01`, pay }));
  const past = ms => ms.map(m => ({ date: `${m}-01`, amount: 400, salary: 400, notes: [] }));
  const view = { loans: [
    { id: 'sal', name: 'א', status: 'ok', viaSalary: true, balance: 1, end: '2027-03-01', pays: past(['2026-10', '2026-11', '2026-12']), payment: 400, rows: plan('2026-12', 4, 400) },
    { id: 'dir', name: 'ב', status: 'proposed', viaSalary: false, balance: 1, end: '2027-02-01', pays: past(['2026-11']), payment: 300, rows: plan('2027-01', 2, 300) },
    { id: 'x', status: 'needs', viaSalary: true, balance: null, pays: [], rows: [], end: null },
  ] };
  const L = K.loansKnown(view, cap.months.map(m => m.month), start);
  eq(`${L.missing}|${L.items.length}`, '1|2', 'הלוואה בלי תנאים: לא נכנסת, ונספרת בנפרד');
  const [dir, sal] = L.items;
  eq(`${sal.id}|${sal.inAvg}|${dir.inAvg}`, 'sal|300|0', 'מהשכר: 3 מ-4 חודשי הממוצע (ההחזר ב-1 לחודש שייך לחודש הקודם), 400 × 3 ÷ 4. ישר מהחשבון: לא בממוצע');
  ok(!sal.pays['2026-12'], 'החודש הנוכחי לא נספר שוב');
  const at = (known, m, base) => K.knownAt({ ...none, ...known }, m, { base, special: cap.special }).change;
  eq(at({ loans: [sal] }, '2027-01', 'actual'), -100, 'עד הסיום: ההחזר המלא פחות מה שכבר בממוצע');
  eq(at({ loans: [sal] }, '2027-04', 'actual'), 300, 'אחרי הסיום: מה שהיה בממוצע מתפנה');
  eq(at({ loans: [dir] }, '2027-01', 'actual'), -300, 'החזר מהחשבון יורד מהחיסכון');
  eq(at({ loans: [dir] }, '2027-03', 'actual'), 0, 'ואחרי הסיום חוזר לממוצע');
  eq(`${at({ loans: [sal] }, '2027-01', 'fixed')}|${at({ loans: [sal] }, '2027-04', 'fixed')}`, '0|400', 'סכום קבוע: אחרי ההחזר של היום, ובסיום כולו מתפנה');

  const planned = [{ month: '2027-02', amount: 800 }], ev = base => K.knownAt({ ...none, planned }, '2027-02', { base, special: 500 }).event;
  eq(ev('regular'), -800, 'הוצאה מתוכננת: כולה בתרחיש בלי חד-פעמיות');
  eq(ev('actual'), -300, 'בתרחיש "כמו בפועל": רק מה שמעל הממוצע החד-פעמי');
  eq(K.knownAt({ ...none, planned: [{ month: '2027-02', amount: 300 }] }, '2027-02', { base: 'actual', special: 500 }).event, 0, 'קטנה מהממוצע: כבר נספרה');

  const study = K.knownOf({ doc: null, planned: { items: { a: { month: '2027-02', label: 'קורס', amount: 5000, rare: 'לימודים' }, b: { month: '2027-02', label: 'ט', amount: 800 } } }, loans: null, start, inAverage: { לימודים: 2000 } });
  eq(['actual', 'regular', 'fixed'].map(base => K.knownAt(study, '2027-02', { base, special: 500 }).event).join(), '-3300,-3800,-5800', 'תשלום נדיר שאושר: רק מה שמעל החלק שלו בממוצע; בסכום קבוע במלואו');
  const doc = { known: { cash: 50, items: { p2: { kind: 'pay', month: '2027-05', amount: 2 }, p1: { kind: 'pay', month: '2027-02', amount: 1 }, gone: null, s: { kind: 'step', from: '2027-01', amount: 5 } }, off: { sal: true, planned: true } } };
  const k = K.knownOf({ doc, planned: { items: { a: { month: '2027-02', label: 'ט', amount: 9 }, old: { month: '2026-12', amount: 1 } } }, loans: L, start });
  eq(`${k.cash}|${k.steps.length}|${k.pays.map(p => p.id)}`, '50|1|p1,p2', 'מה שהוזן: ממוין, ומה שהוסר לא מופיע');
  eq(`${k.loans.map(l => l.id)}|${k.planned.length}`, 'dir|0', 'מה שכובה לא נספר');
  eq(`${k.all.loans.length}|${k.all.planned.length}`, '2|1', 'אבל נשאר ברשימה; חודש שעבר לא');
}

section('תחזית — כמה צריך לחסוך, וההתאמה לפירוק');
{
  const ctx = { cap, start, funds: [{ ...zero, monthly: 100 }], portfolio: null, known: { ...none, cash: 500, steps: [{ from: '2027-04', to: null, amount: 200 }], pays: [{ month: '2027-06', amount: 3000 }] } };
  const sc = { id: 'q', base: 'actual', into: 'invest', funds: 'keep', events: [{ month: '2027-05', amount: 40, label: '' }] };
  const need = V.requiredMonthly(sc, ctx, { goal: 60000, month: '2028-06' });
  near(V.projectScenario({ ...sc, delta: need.extra }, { ...ctx, years: 2 }).rows[18].total, 60000, 'עם הסכום הזה מגיעים בדיוק ליעד', 0.5);
  near(need.monthly, 1000 + need.extra, 'הסכום = התרחיש ועוד התוספת');
  ok(V.requiredMonthly(sc, ctx, { goal: 11000, month: '2028-06' }).extra < 0, 'יעד נמוך: אפשר לחסוך פחות');
  eq(V.requiredMonthly(sc, ctx, { goal: 1, month: '2026-12' }), null, 'תאריך שכבר עבר: אין תשובה');
  eq(V.requiredMonthly(sc, { ...ctx, cap: V.capacity([]) }, { goal: 1, month: '2027-12' }), null, 'בלי נתוני עו"ש: אין תשובה');
  const [r] = V.compareScenarios([sc], ctx, { points: [2] }), B = V.breakdown(r, 2, { funds: ctx.funds });
  near(B.today + B.deposits + B.saving + B.changes + B.events + B.growth, B.total, 'הפירוק מסתכם');
  eq(`${B.today}|${B.changes}|${B.events}`, `10500|${21 * 200}|-2960`, 'היום כולל הכסף בצד; שינויים וסכומים חד-פעמיים בנפרד');
}

/* מקצה לקצה, משורות העו"ש (יועד, 24.12.2026: "כל ההלוואות האלה מנוכות מהשכר,
   בגלל זה המשכורת שלי יותר נמוכה"). ברוטו 10,000, הוצאות 6,000. ההחזר
   מוקטן מהמשכורת החל מספטמבר; בעו"ש רואים אותו יוצא וחוזר באותו סכום. */
section('תחזית — החזר שמנוכה מהשכר נספר פעם אחת');
{
  const terms = { principal: 12000, start: '2026-08-01', first: '2026-09-01', months: 8, rate: 0, rateType: 'fixed', method: 'spitzer' };   // 1,500 בחודש, עד 4/2027
  const bank = []; let n = 0;
  const add = (date, amount, bucket, category, o = {}) => bank.push({ id: `r${++n}`, date, amount, bucket, category, subcategory: '', desc: category, status: 'ok', ...o });
  ['07', '08', '09', '10', '11', '12'].forEach(m => {
    const on = m >= '09';
    add(`2026-${m}-01`, on ? 8500 : 10000, 'הכנסה', 'משכורת'); add(`2026-${m}-02`, -6000, 'צריכה', 'דיור');
    if (on) { add(`2026-${m}-01`, -1500, 'הון', 'החזר הלוואה', { opCode: '293', ref: '5', subcategory: 'קרן' }); add(`2026-${m}-01`, 1500, 'הון', 'הלוואה בניכוי שכר', { opCode: '212' }); }
  });
  add('2026-12-31', -1, 'הון', 'העברה');
  const anchor = { ref: '5', date: '2026-09-01', amount: -1500 }, fresh = { principal: 7000, start: '2026-11-03', first: '2027-01-01', months: 14, rate: 0, rateType: 'fixed', method: 'spitzer' };
  const settings = items => ({ items });
  const run = (items, base = 'actual') => {
    const data = { bank, expenses: [], rows: [], loans: settings(items), offsets: null, oneOff: null }, { flows } = F.flowsOf(data, '2026-12');
    const c = V.capacity(F.fullMonths(flows, bank)), L = K.loansKnown(loansView(bank, settings(items), '2026-12-31'), c.months.map(m => m.month), start);
    const known = { ...none, loans: L.items }, p = V.projectScenario({ base, amount: 2500, into: 'deposit', funds: 'keep', events: [] }, { cap: c, start, years: 2, level: 0, known });
    return { c, L, step: i => p.rows[i].saved - p.rows[i - 1].saved };
  };
  const a = run({ x: { ...terms, anchor } });
  ok(a.L.items[0].viaSalary, 'ההחזר מזוהה כמנוכה מהשכר');
  eq(`${a.c.n}|${a.c.actual}|${a.L.items[0].inAvg}`, '5|2800|1200', 'הממוצע: חודש של 4,000 ו-4 של 2,500 (המשכורת של ה-1 שייכת לחודש הקודם); ההחזר בתוכו 4 מ-5');
  near(a.step(1), 2500, 'ינואר: 10,000 פחות 6,000 פחות החזר אחד של 1,500');
  near(a.step(4), 2500, 'אפריל, ההחזר האחרון: עדיין פעם אחת');
  near(a.step(5), 4000, 'ממאי ההחזר חוזר למשכורת, במלואו ופעם אחת');
  /* הלוואה שהתקבלה וההחזר שלה מתחיל רק בינואר */
  const b = run({ x: { ...terms, anchor }, y: fresh });
  near(b.step(1), 2000, 'החזר חדש של 500 מוריד עוד 500, פעם אחת');
  near(b.step(15), 4000, 'ואחרי ששתיהן נגמרו: בלי החזרים');
  const f = run({ x: { ...terms, anchor }, y: fresh }, 'fixed');
  near(f.step(1), 2000, 'סכום קבוע: ההחזר של היום כבר בפנים, והחדש עוד לא');
  near(f.step(15), 4000, 'ובסוף משתחרר רק מה שהיה בפנים');
  /* ריבית על הימים הראשונים מגדילה תשלום אחד, לא את מה שמתפנה */
  /* הבנק זיכה את ההחזר של ספטמבר פעמיים, וביטל 2,000: חזרו נטו 1,000 מתוך 1,500 */
  bank.push({ ...bank.find(r => r.opCode === '212'), id: 'dup' }, { ...bank.find(r => r.opCode === '212'), id: 'rev', opCode: '262', amount: -2000 });
  const g = run({ x: { ...terms, anchor } });
  eq(`${g.L.items[0].viaSalary}|${g.L.items[0].inAvg}`, 'true|1100', 'זיכוי שבוטל: רק מה שחזר נטו נחשב מנוכה מהשכר, (1,000 + 1,500 × 3) ÷ 5');
  bank.splice(-2);
  const e = run({ y: { ...fresh, rate: 4.06 } }).L.items.find(l => l.id === 'y');
  ok(e.pays['2027-01'] > e.pays['2027-02'] + 1, 'התשלום הראשון גבוה יותר');
  near(e.payment, e.pays['2027-02'], 'ומה שמוצג הוא ההחזר הרגיל');
}
