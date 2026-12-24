/* ================================================================
   PENDING VIEW — מה מחכה להחלטה, ברשימה אחת: עו"ש, אשראי, ומה
   שכלל סיווג לבד. טהור, בלי DOM ובלי מסד.
   פריט = { key, kind, name, rows, n, total, sug, quick, pattern }.
     rows   השורות עצמן: כל בחירה במסך היא קבוצת מזהים, כך שאפשר
            לסווג חלק מהפריט והשאר נשאר.
     quick  אפשר לאשר את ההצעה בלחיצה אחת, בלי לפתוח.
   ================================================================ */
import { decisions, autoReview, bankPending, undecided, progress, net, BUCKET } from './spend.js';

const round2 = n => Math.round(n * 100) / 100;
const sum = (rows, f) => round2(rows.reduce((a, r) => a + f(r), 0));
const byTotal = (a, b) => Math.abs(b.total) - Math.abs(a.total);

export function creditItems(rows) {
  const g = decisions(rows);
  const of = {};
  rows.filter(undecided).forEach(r => (of[r.norm] = of[r.norm] || []).push(r));
  const item = (key, name, members, x, sure) => {
    const list = members.flatMap(m => of[m.norm] || []).sort((a, b) => b.date.localeCompare(a.date));
    const sug = x.sug && x.sug.cat ? x.sug : null;
    return { key, kind: 'credit', name, merchants: members.length, rows: list, n: list.length, total: sum(list, net), sug, sure, quick: !!(sug && sure), pattern: name };
  };
  return [...g.groups.map(x => item(`g:${x.token}`, x.token, x.members, x, x.confident)), ...g.singles.map(x => item(`s:${x.norm}`, x.norm, [x], x, true))].sort(byTotal);
}

/* used = כמה מכל תנועה כבר קוזז מול הוצאה (offsetUsed). כמה תנועות עם
   אותו תיאור הן בדרך כלל דברים שונים, ולכן sure רק כשיש אחת. */
export function bankItems(bank, used = {}) {
  return bankPending(bank).map(g => {
    const rows = g.rows.map(r => ({ ...r, left: round2(r.amount - (used[r.id] || 0)) })).sort((a, b) => b.date.localeCompare(a.date));
    return { key: `b:${g.sig}`, kind: 'bank', name: g.sample, rows, n: rows.length, total: sum(rows, r => r.left), sug: null, sure: rows.length === 1, quick: false,
      side: rows.every(r => r.amount > 0) ? 'in' : rows.every(r => r.amount <= 0) ? 'out' : 'mixed' };
  }).sort(byTotal);
}

export function autoItems(rows) {
  return autoReview(rows).map(g => ({ key: `a:${g.key}`, kind: 'auto', name: `${g.cat}${g.sub ? ' · ' + g.sub : ''}`, merchants: g.merchants.length, rows: g.rows, n: g.rows.length, total: sum(g.rows, net),
    sug: { cat: g.cat, sub: g.sub, via: 'rule' }, sure: true, quick: true, pattern: null })).sort(byTotal);
}

export function headline(credit, bank, rows) {
  const p = progress(rows);
  return { credit: { total: sum(credit, x => x.total), items: credit.length, rows: credit.reduce((a, x) => a + x.n, 0) },
    bank: { items: bank.length, rows: bank.reduce((a, x) => a + x.n, 0) },
    done: { rows: p.ok + p.auto, of: p.total, share: p.total ? (p.ok + p.auto) / p.total : 1 } };
}

/* מה התנועה בעו"ש יכולה להיות. הקטגוריות הן אלה של כללי הבנק, כדי
   שתנועה שסווגה ביד ותנועה שכלל זיהה ייספרו יחד. */
export const BANK_KINDS = {
  in: [
    { id: 'gift', label: 'מתנה', bucket: BUCKET.income, category: 'מתנות' },
    { id: 'refund', label: 'החזר על הוצאה', offset: true, bucket: BUCKET.transfer, category: 'כסף שחוזר אליי' },
    { id: 'person', label: 'העברה מאדם', bucket: BUCKET.income, category: 'העברה מאדם' },
    { id: 'salary', label: 'משכורת', bucket: BUCKET.income, category: 'משכורת' },
    { id: 'other', label: 'הכנסה אחרת', bucket: BUCKET.income, category: 'הכנסה אחרת' },
    { id: 'mine', label: 'מחשבון אחר שלי', bucket: BUCKET.transfer, category: 'בין חשבונות שלי' },
    { id: 'invest', label: 'מתיק ההשקעות', bucket: BUCKET.capital, category: 'השקעות' },
    { id: 'loan', label: 'הלוואה שהתקבלה', bucket: BUCKET.capital, category: 'הלוואה שהתקבלה' },
  ],
  out: [
    { id: 'spend', label: 'הוצאה', bucket: BUCKET.consume, pick: true },
    { id: 'invest', label: 'לתיק ההשקעות', bucket: BUCKET.capital, category: 'השקעות' },
    { id: 'mine', label: 'לחשבון אחר שלי', bucket: BUCKET.transfer, category: 'בין חשבונות שלי' },
    { id: 'person', label: 'העברה לאדם', bucket: BUCKET.transfer, category: 'העברה לאדם' },
    { id: 'loan', label: 'החזר הלוואה', bucket: BUCKET.capital, category: 'החזר הלוואה' },
  ],
};

/* כסף שנכנס → ההוצאות שהוא יכול להחזיר: מ-120 יום לפניו עד 3 אחריו,
   שעוד לא קוזזו. בלי חיפוש: הקרובות בסכום קודם. */
export function refundTargets(b, rows, { query = '', limit = 7 } = {}) {
  const t = Date.parse(b.date) || 0, q = query.trim().toLowerCase();
  return rows.filter(r => r.charge > 0 && !r.back && !r.offsetOf)
    .filter(r => { const d = (t - (Date.parse(r.date) || 0)) / 86400000; return d >= -3 && d <= 120; })
    .filter(r => !q || r.norm.toLowerCase().includes(q) || r.merchant.toLowerCase().includes(q))
    .sort((x, y) => Math.abs(x.charge - b.left) - Math.abs(y.charge - b.left) || y.date.localeCompare(x.date)).slice(0, limit);
}
