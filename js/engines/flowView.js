/* ================================================================
   FLOW VIEW — "כמה נשאר בחודש". טהור, נבדק ב-node. משותף ל"עו"ש
   ותזרים" ולבית, כדי ששני המסכים יראו תמיד אותו מספר.

   בסיס: מועד החיוב, כמו engines/savings.js, והסכומים זהים לו (בדיקה).
   ההוצאות מתחלקות לשתיים בלבד (יועד, 24.12.2026):
     שוטפות     — כל מה שלא סומן אחרת.
     חד-פעמיות  — מה שסומן חד-פעמי, וכל מה ששייך לטיול (תג).
   הסימון: settings/oneOff, לשורת אשראי וגם לשורת עו"ש.
   ================================================================ */
import { creditBucket } from './ingestPlan.js';
import { monthSavings } from './savings.js';
import { net, BUCKET } from './spend.js';

const r2 = v => Math.round(v * 100) / 100;
const add = (list, f) => r2(list.reduce((a, x) => a + f(x), 0));
const sig = d => String(d || '').replace(/\d+/g, '#').replace(/\s+/g, ' ').trim();
export const nextMonth = m => { const [y, mo] = m.split('-').map(Number); return mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, '0')}`; };

/* bank = spend.bankEffective · rows = spend.rowOf · oneOff = settings/oneOff */
export function monthFlow({ month, bank, rows, oneOff = null, goal = 0 }) {
  const marked = id => !!(oneOff && oneOff.items && oneOff.items[id]);
  const byId = Object.fromEntries(rows.map(r => [r.id, r]));
  const isSpecial = r => { const t = byId[r.offsetOf] || {}; return !!(r.oneOff || r.tag || t.oneOff || t.tag); };
  const mine = bank.filter(r => String(r.date).slice(0, 7) === month);
  const income = mine.filter(r => r.effBucket === BUCKET.income).map(r => ({ row: r, v: r2(r.amount - (r.offsetUsed || 0)) })).filter(x => x.v);
  const spend = [
    ...mine.filter(r => r.effBucket === BUCKET.consume).map(r => ({ row: r, v: r2(-r.amount), credit: false, special: marked(r.id) })),
    ...rows.filter(r => r.billing === month && creditBucket(r.cat) === BUCKET.consume).map(r => ({ row: r, v: net(r), credit: true, special: isSpecial(r) })),
  ];
  const S = monthSavings({ month, bank, credit: rows.map(r => ({ billingKey: r.billing, charge: net(r), category: r.cat })), goal, creditBucket });
  const inSum = add(income, x => x.v), special = add(spend.filter(x => x.special), x => x.v), running = add(spend.filter(x => !x.special), x => x.v);
  return {
    month, income: inSum, running, special, left: r2(inSum - running - special), leftRunning: r2(inSum - running),
    incomeRows: income, runningRows: spend.filter(x => !x.special), specialRows: spend.filter(x => x.special),
    movedRows: mine.filter(r => r.effBucket === BUCKET.transfer || r.effBucket === BUCKET.capital),
    openRows: mine.filter(r => !r.effBucket),
    creditKnown: S.creditKnown, expIncome: r2(S.expIncome), expSpend: r2(S.expSpend), expected: S.parts,
    /* הכנסה קבועה לחודש שלם: מה שנכנס ומה שעוד צפוי, בלי חד-פעמי */
    fixedIncome: r2(S.income - S.oneTime),
  };
}

/* החודש האחרון חלקי כשהעו"ש נקלט לפני סופו: לא נכנס לממוצע. */
export function partialMonth(bank) {
  const last = bank.reduce((m, r) => (r.date > m ? r.date : m), '');
  if (!last) return null;
  const [y, m] = last.split('-').map(Number);
  return Number(last.slice(8, 10)) < new Date(Date.UTC(y, m, 0)).getUTCDate() ? { month: last.slice(0, 7), until: last } : null;
}

export const flowMonths = bank => [...new Set(bank.map(r => String(r.date).slice(0, 7)))].sort();

/* ממוצע לחודש שלם. אין אף חודש שלם → null, לא 0. */
export function averages(flows, partial = null) {
  const full = flows.filter(f => !partial || f.month !== partial.month), n = full.length;
  if (!n) return null;
  const avg = k => r2(full.reduce((a, f) => a + f[k], 0) / n);
  return { n, from: full[0].month, to: full[n - 1].month, left: avg('left'), leftRunning: avg('leftRunning'), income: avg('income'), running: avg('running'), special: avg('special') };
}

/* מאיפה נכנס הכסף: משכורת לפי המעסיק (התיאור בבנק), השאר לפי קטגוריה. */
export function incomeSources(flows, max = 6) {
  const m = new Map();
  flows.forEach((f, i) => f.incomeRows.forEach(({ row, v }) => {
    const salary = row.category === 'משכורת', key = salary ? sig(row.desc) : row.category || 'אחר';
    if (!m.has(key)) m.set(key, { key, label: salary ? `משכורת, ${String(row.desc).replace(/\s*\d{3,}\s*$/, '').trim()}` : key, per: flows.map(() => 0) });
    const g = m.get(key); g.per[i] = r2(g.per[i] + v);
  }));
  const all = [...m.values()].map(g => ({ ...g, sum: add(g.per, v => v) })).sort((a, b) => b.sum - a.sum);
  if (all.length <= max) return all;
  const rest = all.slice(max - 1);
  return [...all.slice(0, max - 1), { key: '__rest', label: `עוד ${rest.length} מקורות`, per: flows.map((_, i) => add(rest, g => g.per[i])), sum: add(rest, g => g.sum) }];
}

/* הוצאות של חודש לפי קבוצה: שורות האשראי מתכווצות לשורה אחת לקטגוריה. */
export function compact(list) {
  const out = [], by = new Map();
  list.forEach(x => {
    if (!x.credit) { out.push({ kind: 'bank', row: x.row, v: x.v }); return; }
    const k = x.special ? x.row.tag || x.row.memo || x.row.norm : x.row.cat || 'בלי קטגוריה';
    if (!by.has(k)) { const g = { kind: 'credit', label: k, v: 0, n: 0 }; by.set(k, g); out.push(g); }
    const g = by.get(k); g.v = r2(g.v + x.v); g.n++;
  });
  return out.sort((a, b) => b.v - a.v);
}
