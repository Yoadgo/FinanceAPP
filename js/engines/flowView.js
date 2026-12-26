/* ================================================================
   FLOW VIEW — "כמה נשאר בחודש". טהור, נבדק ב-node. משותף ל"עו"ש
   ותזרים" ולבית, כדי ששני המסכים יראו תמיד אותו מספר.

   החודש: engines/month.js, כמו engines/savings.js, והסכומים זהים לו (בדיקה).
   ההוצאות מתחלקות לשתיים בלבד (יועד, 24.12.2026):
     שוטפות     — כל מה שלא סומן אחרת.
     חד-פעמיות  — מה שסומן חד-פעמי, וכל מה ששייך לטיול (תג).
   הסימון: settings/oneOff, לשורת אשראי וגם לשורת עו"ש.
   וגם בהכנסה (יועד, 24.12.2026): מתנה והחזר מביטוח נספרים בחודש שבו נכנסו
   (income, left), אבל לא חוזרים כל חודש. לכן הם לא ב-leftRunning ולא בשום
   חישוב קדימה (specialIn = כמה כאלה היו בחודש).
   ================================================================ */
import { creditBucket } from './ingestPlan.js';
import { coverage, isFull, isSaving, monthOfBank, monthOfBill, nextMonth, prevMonth } from './month.js';
import { monthSavings, ONCE_IN } from './savings.js';
import { net, bankEffective, BUCKET, PENDING } from './spend.js';

const r2 = v => Math.round(v * 100) / 100;
const add = (list, f) => r2(list.reduce((a, x) => a + f(x), 0));
export { ONCE_IN, nextMonth, prevMonth };
const SALARY = 'משכורת';
const sig = d => String(d || '').replace(/\d+/g, '#').replace(/\s+/g, ' ').trim();

/* bank = spend.bankEffective · rows = spend.rowOf · oneOff = settings/oneOff */
export function monthFlow({ month, bank, rows, oneOff = null, goal = 0 }) {
  const marked = id => !!(oneOff && oneOff.items && oneOff.items[id]);
  const byId = Object.fromEntries(rows.map(r => [r.id, r]));
  const isSpecial = r => { const t = byId[r.offsetOf] || {}; return !!(r.oneOff || r.tag || t.oneOff || t.tag); };
  const mine = bank.filter(r => monthOfBank(r) === month);
  const income = mine.filter(r => r.effBucket === BUCKET.income).map(r => ({ row: r, v: r2(r.amount - (r.offsetUsed || 0)) })).filter(x => x.v);
  const spend = [
    ...mine.filter(r => r.effBucket === BUCKET.consume).map(r => ({ row: r, v: r2(-r.amount), credit: false, special: marked(r.id) })),
    ...rows.filter(r => monthOfBill(r.billing) === month && creditBucket(r.cat) === BUCKET.consume).map(r => ({ row: r, v: net(r), credit: true, special: isSpecial(r) })),
  ];
  const salary = add(income.filter(x => x.row.category === SALARY), x => x.v);
  const S = monthSavings({ month, bank, credit: rows.map(r => ({ billingKey: r.billing, charge: net(r), category: r.cat })), goal, creditBucket });
  /* saved = כמה מזה עבר לחיסכון או לתיק. מוצג בלבד: זו לא הוצאה */
  const saved = add(mine.filter(isSaving), r => -r.amount);
  const inSum = add(income, x => x.v), specialIn = add(income.filter(x => ONCE_IN.includes(x.row.category)), x => x.v), special = add(spend.filter(x => x.special), x => x.v), running = add(spend.filter(x => !x.special), x => x.v);
  return {
    month, saved, income: inSum, specialIn, salary, running, special, left: r2(inSum - running - special), leftRunning: r2(inSum - specialIn - running),
    incomeRows: income, runningRows: spend.filter(x => !x.special), specialRows: spend.filter(x => x.special),
    movedRows: mine.filter(r => r.effBucket === BUCKET.transfer || r.effBucket === BUCKET.capital),
    openRows: mine.filter(r => !r.effBucket),
    creditKnown: S.creditKnown, expIncome: r2(S.expIncome), expSpend: r2(S.expSpend), expected: S.parts,
    /* הכנסה קבועה לחודש שלם: מה שנכנס ומה שעוד צפוי, בלי חד-פעמי */
    fixedIncome: r2(S.income - S.oneTime),
  };
}


/* ── החודשים של כל המסכים ── data = מה ש-loadSpend מחזיר. הבית, העו"ש
   והתחזית בונים את החודשים כאן בלבד, ולא כל אחד לבד. */
export function flowsOf(data, upTo = null) {
  const eff = bankEffective(data.bank, data.expenses, data.offsets);
  const months = flowMonths(data.bank).filter(m => !upTo || m <= upTo);
  return { eff, flows: months.map(month => monthFlow({ month, bank: eff, rows: data.rows, oneOff: data.oneOff })) };
}

/* "חודש ממוצע" בכל המסכים: החודשים המלאים, עד 12 האחרונים. חודש שלא
   נקלט כולו (הנוכחי, הראשון במסד, או כזה שחסר בו פירוט אשראי) לא נכנס. eff = bankEffective. until = עד מתי נקלט העו"ש. */
export function fullMonths(flows, eff, until = '') {
  const cover = coverage(eff, until);
  return flows.filter(f => isFull(f.month, cover)).slice(-12);
}

/* כסף שסומן כהחזר על הוצאה ועוד לא קוזז מולה: לא הכנסה, וההוצאה עדיין
   נספרת במלואה. עד שמקזזים, החיסכון נראה נמוך ממה שהיה באמת. */
export const REFUND = 'כסף שחוזר אליי';
export function looseRefunds(eff) {
  const rows = eff.filter(r => r.amount > 0 && r.effBucket === BUCKET.transfer && r.category === REFUND)
    .map(row => ({ row, left: r2(row.amount - (row.offsetUsed || 0)) })).filter(x => x.left > 0.005);
  return { rows, n: rows.length, sum: add(rows, x => x.left) };
}

/* שם אחד לקטגוריה של הוצאה, בכל מסך: שורת אשראי או תנועת עו"ש. */
export const CARD_LUMP = 'כרטיס בלי פירוט';
const bankCat = row => (row.rec ? CARD_LUMP : row.category || PENDING);
export const catOf = x => (x.credit ? x.row.cat || PENDING : bankCat(x.row));

/* מה ששולם ישר מהחשבון, באותו מבנה כמו spend.consumeRows, כדי ש"על מה
   הוצאנו" יכלול גם אותו. r.bank = התנועה המקורית. */
export function bankConsume(eff, { oneOff = null, notes = null } = {}) {
  const at = (doc, id) => (doc && doc.items && doc.items[id]) || null;
  return eff.filter(r => r.effBucket === BUCKET.consume).map(b => {
    const mark = at(oneOff, b.id), note = at(notes, b.id), month = monthOfBank(b), v = r2(-b.amount), cat = bankCat(b), sub = b.rec ? '' : b.subcategory || '';
    const r = { id: b.id, bank: b, date: b.date, card: 'עו"ש', billing: month, merchant: String(b.desc || ''), norm: String(b.desc || '').replace(/\s*\d{3,}\s*$/, '').trim() || cat,
      charge: v, back: 0, cat, sub, tag: '', oneOff: !!mark, memo: (mark && mark.note) || (note && note.note) || '' };
    return { r, month, v, cat, sub, tag: '', kind: mark ? 'oneoff' : 'regular' };
  });
}

export const flowMonths = bank => [...new Set(bank.map(monthOfBank))].sort();

/* ממוצע לחודש שלם. steady = ההכנסה שחוזרת, בלי מתנות והחזרי ביטוח. אין אף חודש שלם → null, לא 0. */
export function averages(flows, partial = null) {
  const full = flows.filter(f => !partial || f.month !== partial.month), n = full.length;
  if (!n) return null;
  const avg = k => r2(full.reduce((a, f) => a + (f[k] || 0), 0) / n), income = avg('income'), specialIn = avg('specialIn');
  return { n, from: full[0].month, to: full[n - 1].month, left: avg('left'), leftRunning: avg('leftRunning'), income, specialIn, salary: avg('salary'), steady: r2(income - specialIn), running: avg('running'), special: avg('special') };
}

/* מאיפה נכנס הכסף: משכורת לפי המעסיק (התיאור בבנק), השאר לפי קטגוריה. */
export function incomeSources(flows, max = 6) {
  return typeTable(flows, f => f.incomeRows, max, 'מקורות', row => {
    const salary = row.category === SALARY, key = salary ? sig(row.desc) : row.category || 'אחר';
    return { key, label: salary ? `משכורת, ${String(row.desc).replace(/\s*\d{3,}\s*$/, '').trim()}` : key };
  });
}

/* תנועות העו"ש לפי סוג וחודש. out = הוצאות ששולמו מהחשבון, moved = כסף
   שזז בלי להיות הוצאה או הכנסה (הבית, חיסכון, תיק, הלוואות, העברות).
   חיובי כרטיס לא כאן: הפירוט שלהם ב"על מה הוצאנו". כרטיס בלי פירוט הוא
   הוצאה מרוכזת, ולכן כן נספר ב-out. */
const plain = row => { const key = row.cheque ? 'שיק שחזר' : row.category || row.effBucket || 'אחר'; return { key, label: key }; };
export function outTypes(flows, max = 9) {
  return typeTable(flows, f => [...f.runningRows, ...f.specialRows].filter(x => !x.credit), max, 'סוגים', row => { const key = bankCat(row); return { key, label: key }; });
}
export function movedTypes(flows, max = 12) {
  return typeTable(flows, f => f.movedRows.filter(r => !r.rec).map(row => ({ row, v: row.amount })), max, 'סוגים', plain);
}

/* שורה לסוג, עמודה לחודש, והתנועות עצמן ב-rows. הסכום הגדול קודם. */
function typeTable(flows, pick, max, many, nameOf) {
  const m = new Map();
  flows.forEach((f, i) => pick(f).forEach(({ row, v }) => {
    const { key, label } = nameOf(row);
    if (!m.has(key)) m.set(key, { key, label, per: flows.map(() => 0), rows: [] });
    const g = m.get(key); g.per[i] = r2(g.per[i] + v); g.rows.push(row);
  }));
  const all = [...m.values()].map(g => ({ ...g, sum: add(g.per, v => v) })).sort((a, b) => Math.abs(b.sum) - Math.abs(a.sum));
  if (all.length <= max) return all;
  const rest = all.slice(max - 1);
  return [...all.slice(0, max - 1), { key: '__rest', label: `עוד ${rest.length} ${many}`, per: flows.map((_, i) => add(rest, g => g.per[i])), sum: add(rest, g => g.sum), rows: rest.flatMap(g => g.rows) }];
}

/* הוצאות של חודש לפי קבוצה: שורות האשראי מתכווצות לשורה אחת לקטגוריה. */
export function compact(list) {
  const out = [], by = new Map();
  list.forEach(x => {
    if (!x.credit) { out.push({ kind: 'bank', row: x.row, v: x.v }); return; }
    const k = x.special ? x.row.tag || x.row.memo || x.row.norm : catOf(x);
    if (!by.has(k)) { const g = { kind: 'credit', label: k, v: 0, n: 0 }; by.set(k, g); out.push(g); }
    const g = by.get(k); g.v = r2(g.v + x.v); g.n++;
  });
  return out.sort((a, b) => b.v - a.v);
}
