/* רכישת הדירה. כל המספרים מומצאים וחושבו ביד. ריבית 0 בהלוואות ובמשכנתה
   כשרוצים מספרים עגולים. */
import { section, ok, eq } from './lib.mjs';
import * as H from '../js/engines/house.js';
import * as V from '../js/engines/forecastView.js';
import { knownOf, loansKnown } from '../js/engines/forecastKnown.js';
import { loansView } from '../js/engines/loans.js';

const near = (a, b, msg, tol = 0.02) => ok(Math.abs(a - b) < tol, `${msg} — קיבלתי ${a}, ציפיתי ${b}`);
const today = '2026-12-15', start = '2026-12';
/* 12,000 ב-24 תשלומים של 500, הראשון 1.1.2027 · 6,000 ב-60 תשלומים של 100 */
const items = {
  a: { name: 'א', principal: 12000, start: '2026-12-01', first: '2027-01-01', months: 24, rate: 0, rateType: 'fixed', method: 'spitzer' },
  b: { name: 'ב', principal: 6000, start: '2026-12-01', first: '2027-01-01', months: 60, rate: 0, rateType: 'fixed', method: 'spitzer' },
};
const bank = [
  { id: 't1', date: '2026-06-02', amount: -70000, category: 'קניית הבית', bucket: 'הון' },
  { id: 't2', date: '2026-06-20', amount: -5000, category: 'שונות', bucket: 'צריכה' },
  { id: 't3', date: '2026-07-20', amount: -900, category: 'קניית הבית', bucket: 'הון' },
  { id: 't4', date: '2026-07-21', amount: -40, category: 'מזון', bucket: 'צריכה' },
];
const doc = {
  deal: { price: 1000000, signed: '2026-06-01', permit: '2027-02', buildMonths: 20, exitMonths: 18 },
  stations: {
    sign: { label: 'חתימה', amount: 100000, rule: 'date', date: '2026-06-01' },
    slips: { label: 'שוברים', amount: 50000, rule: 'permit', months: 1 },
    big: { label: 'השלמה', amount: 750000, rule: 'delivery', months: 6, mortgage: true },
    keys: { label: 'מסירה', amount: 100000, rule: 'delivery', months: 0 },
  },
  costs: { tax: { label: 'מס', planned: 8000, final: 9000 }, law: { label: 'עו"ד', planned: 5200 }, gone: null },
  links: { t1: 'sign', t2: 'law', missing: 'law', x: null },
  paid: { p1: { target: 'sign', date: '2026-06-01', amount: 30000, note: 'חשבון אחר' }, p2: { target: 'tax', date: '2026-07-01', amount: 6000 }, p3: null },
  mortgage: { amount: 600000, rate: 0, years: 25, rent: 1500, close: { b: true } },
};
const loans = loansView(bank, { items }, today);
const view = (d = doc, l = loans) => H.houseView({ doc: d, bank, loans: l, today });

section('הדירה — תחנות ותאריכים');
{
  const v = view(), m = Object.fromEntries(v.stations.map(s => [s.id, s.month]));
  eq(JSON.stringify(m), JSON.stringify({ sign: '2026-06', slips: '2027-03', big: '2028-04', keys: '2028-10' }), 'נגזר מההיתר: חודש אחריו, 6 לפני המסירה, 20 חודשי בנייה');
  eq(`${v.delivery}|${v.exit}`, '2028-10|2027-12', 'מסירה, ונקודת היציאה 18 חודשים מהחתימה');
  eq(v.stations.map(s => s.status).join(), 'done,open,open,open', 'רק החתימה שולמה');
  eq(v.next.id, 'slips', 'התשלום הבא');
  eq(v.stations.map(s => s.pct).join(), '10,5,75,10', 'אחוז מהמחיר');
  ok(v.stations.find(s => s.id === 'slips').guess, 'בלי היתר בפועל התאריך הוא הנחה');
  const none = view({ ...doc, deal: { ...doc.deal, permit: '' } });
  eq(none.stations.filter(s => s.month).length, 1, 'בלי תאריך היתר אין תאריכים, לא מנחשים');
  eq(view({ ...doc, stations: { ...doc.stations, slips: { ...doc.stations.slips, date: '2027-09-10' } } }).stations.find(s => s.id === 'slips').month, '2027-09', 'תאריך ידוע גובר על הכלל');
  eq(H.houseView({ doc: null, bank, loans, today }), null, 'בלי עסקה: אין תצוגה');
  eq(H.houseView({ doc: { deal: {} }, bank, loans, today }), null, 'גם במסמך ריק');
}

section('הדירה — מה שולם ומי מימן');
{
  const v = view();
  eq(`${v.paid.price}|${v.paid.extra}|${v.paid.total}`, '100000|11000|111000', 'קישורים ורישום ידני; קישור לתנועה שלא קיימת לא נספר');
  eq(v.paid.total, [...v.stations, ...v.costs].flatMap(x => x.pays).reduce((a, p) => a + p.amount, 0), 'הסכום = כל התשלומים');
  eq(`${v.paid.debt}|${v.paid.own}`, '18000|93000', 'שלנו = שולם פחות יתרת ההלוואות');
  eq(view({ ...doc, loansOff: { b: true } }).paid.own, 99000, 'הלוואה שלא שייכת לדירה לא נספרת');
  eq(`${v.planned}|${v.due}|${v.total}`, '13200|14200|1014200', 'תוכנית מול בפועל, וכל העסקה');
  eq(v.costs.map(c => `${c.id}:${c.left}:${c.status}`).join(), 'tax:3000:part,law:200:part', 'מה נשאר בכל עלות');
  eq(v.unlinked.map(r => r.id).join(), 't3', 'סווגה "לקניית הבית" ועוד לא שויכה');
  eq(v.unsorted.map(r => r.id).join(), 't2', 'שויכה, אבל בעו"ש היא עדיין הוצאה רגילה');
}

section('הדירה — הלוואות: קרן וריבית כמו במסך ההלוואות');
{
  const L = loansView([], { items: { c: { ...items.a, rate: 6 } } }, today), v = view(doc, L);
  near(v.principalNow + v.interest.now, L.payment, 'קרן ועוד ריבית = ההחזר');
  near(v.interest.left, L.interestLeft, 'אותה ריבית צפויה');
}

section('הדירה — משכנתה וסגירת הלוואות');
{
  const v = view(), P = H.mortgagePlan(v, doc);
  /* אפריל 2028 = התשלום ה-16: נשארו ב-א 12,000−8,000=4,000, וב-ב 6,000−1,600=4,400 */
  eq(P.open.map(x => `${x.id}:${x.left}:${x.payment}`).join(), 'a:4000:500,b:4400:100', 'היתרות אחרי התשלום של אותו חודש, ההחזר הגבוה ביחס ליתרה ראשון');
  eq(`${P.month}|${P.pay}|${P.ltv}`, '2028-04|2000|60', '600,000 ל-300 חודשים');
  eq(`${P.closing}|${P.freed}|${P.kept}`, '4400|100|500', 'סוגרים את ב');
  eq(P.need, 6250, '(2,000 + 500) חלקי 40%');
  eq(P.own, 150000 + 4400 + 100000, 'הון עצמי: מה שהמשכנתה לא מכסה, הסגירה והמסירה');
  const w = view(doc, loansView([], { items: { ...items, b: { ...items.b, rate: 6 } } }, today)), Q = H.mortgagePlan(w, doc), lb = w.loans.find(l => l.id === 'b');
  near(Q.interestSaved, lb.rows.filter(r => r.date.slice(0, 7) > '2028-04').reduce((a, r) => a + r.interest, 0), 'ריבית שנחסכת: רק של ההלוואה שנסגרת, רק אחרי הסגירה', 0.01);
  ok(Q.interestSaved > 0 && P.interestSaved === 0, 'בלי ריבית אין מה לחסוך');
  eq(H.mortgagePlan(v, { ...doc, mortgage: null }), null, 'בלי משכנתה');
  eq(H.mortgagePlan(v, { ...doc, mortgage: { amount: 900000 } }).fromMortgage, 750000, 'המשכנתה לא מממנת יותר מהתחנה');
}

section('הדירה — בתחזית, כל תחנה פעם אחת');
{
  const v = view(), P = H.mortgagePlan(v, doc), K = H.houseKnown(v, P, start), LK = loansKnown(loans, ['2026-11'], start);
  eq(K.pays.map(p => `${p.id}:${p.month}:${p.amount}`).join(' '), 'house-tax:2027-01:3000 house-law:2027-01:200 house-slips:2027-03:50000 house-big:2028-04:150000 house-close:2028-04:4400 house-keys:2028-10:100000', 'מה ששולם לא חוזר, והמשכנתה יורדת מההשלמה');
  eq(K.steps.map(s => `${s.id}:${s.from}:${s.to}:${s.amount}`).join(' '), 'house-mortgage:2028-05:2053-04:-2000 house-rent:2028-11:null:1500', 'משכנתה 300 חודשים, שכר דירה אחרי המסירה');
  const known = knownOf({ doc: null, planned: null, loans: LK, start, house: K });
  const cap = { actual: 5000, regular: 5000, special: 0, months: [] }, sc = { id: 'base', base: 'actual', into: 'invest', funds: 'keep', events: [] };
  const ctx = { cap, funds: [], portfolio: 400000, start, known }, p = V.projectScenario(sc, { ...ctx, flat: true }), at = m => p.rows.find(r => r.month === m).total;
  /* בלי תשואה: 400,000 + 5,000 לחודש, פחות 600 החזר הלוואות */
  eq(at('2027-01'), 400000 + 4400 - 3200, 'ינואר: יתרות המס ועורך הדין');
  eq(at('2028-04'), 400000 + 16 * 4400 - 3200 - 50000 - 154400, 'ההשלמה, אחרי המשכנתה ועם הסגירה');
  eq(at('2028-05') - at('2028-04'), 5000 - 500 - 2000, 'אחריה: החזר משכנתה, וההלוואה שנסגרה התפנתה');
  eq(at('2028-11') - at('2028-10'), 5000 - 500 - 2000 + 1500, 'אחרי המסירה נכנס שכר דירה');
  const R = H.readiness({ P, H: v, known, levels: [0, 1, 2].map(level => V.projectScenario(sc, { ...ctx, level })), flat: p, income: 1 });
  eq(R.haveFlat, 400000 + 16 * 4400 - 53200, 'לפני ההשלמה');
  eq(R.afterFlat, at('2028-10'), 'אחרי המסירה');
  ok(R.have > R.haveFlat && R.after[2] > R.after[0], 'עם תשואה יש יותר');
  const own = H.ownPath(v, K, p.rows.map(r => r.month)), o = m => own.find(x => x.month === m).value;
  eq(o('2027-01'), 93000 + 3200 + 600, 'שלנו בדירה: העלויות ששולמו והקרן של החודש');
  eq(o('2030-01'), 111000 + 3200 + 50000 + 150000 + 100000, 'בסוף: כל מה ששולם, בלי חוב ובלי מה שהמשכנתה מימנה');
  const check = V.paymentCheck({ levels: [p, p, p] }, known);
  eq(check.map(x => `${x.month}:${x.amount}`).join(' '), '2027-01:3200 2027-03:50000 2028-04:154400 2028-10:100000', 'לוח התשלומים: שורה לחודש');
  const off = knownOf({ doc: { known: { off: { house: true } } }, planned: null, loans: LK, start, house: K });
  eq(`${off.pays.length}|${off.steps.length}|${Object.keys(off.loans[1].pays).length}`, '0|0|60', 'כיבוי בתחזית מוציא הכול, וההלוואה ממשיכה');
  const late = H.houseKnown(view({ ...doc, deal: { ...doc.deal, permit: '2026-06' } }), null, start);
  eq(late.pays.find(x => x.id === 'house-slips').month, '2027-01', 'מועד שעבר ולא שולם: בחודש הבא, לא נעלם');
}

section('לאן הולך מה שנחסך');
{
  const s = H.savingSplit({ left: 3000, inAvg: 400, loans: { payment: 1000, interestNow: 150 }, funds: [{ monthly: 700 }] });
  eq(`${s.cash}|${s.house}|${s.funds}|${s.total}|${s.interest}`, '2400|850|700|3950|150', 'הקרן לדירה, הריבית בחוץ, וההחזר נספר פעם אחת');
  eq(H.savingSplit({ left: null }), null, 'בלי נתוני עו"ש');
}

section('הדירה — שיק שחזר');
{
  const cheque = (id, date, desc, amount, category) => ({ id, date, desc, amount, category, bucket: 'הון' });
  const paid = bank2 => H.houseView({ doc: { ...doc, links: { ...doc.links, q1: 'sign' } }, bank: bank2, loans, today }).paid.total;
  const q = [...bank, cheque('q1', '2026-08-01', 'משיכת שיק 555', -1000, 'קניית הבית')];
  eq(paid(q) - paid(bank), 1000, 'שיק ששויך לתחנה נספר כתשלום');
  eq(paid([...q, cheque('q2', '2026-09-01', 'החזרת שיק 555', 1000, 'שיק')]) - paid(bank), 0, 'וכשהוא חוזר, הוא כבר לא תשלום');
}
