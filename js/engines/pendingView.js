/* ================================================================
   PENDING VIEW — מה מחכה להחלטה, ברשימה אחת: עו"ש, אשראי, ומה
   שכלל סיווג לבד. טהור, בלי DOM ובלי מסד.
   פריט = { key, kind, name, rows, n, total, sug, quick, pattern }.
     rows   השורות עצמן: כל בחירה במסך היא קבוצת מזהים, כך שאפשר
            לסווג חלק מהפריט והשאר נשאר.
     quick  אפשר לאשר את ההצעה בלחיצה אחת, בלי לפתוח.
   ================================================================ */
import { chequeStates, CHEQUE } from './cheques.js';
import { decisions, autoReview, bankPending, bankSig, undecided, progress, net, BUCKET } from './spend.js';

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
    const rows = withLeft(g.rows, used), hints = rows.map(guessBank), h = hints[0];
    const start = h && hints.every(x => x && x.kind === h.kind) ? h : null;
    return { key: `b:${g.sig}`, kind: 'bank', cheque: rows[0].category === CHEQUE, name: g.sample, rows, n: rows.length, total: sum(rows, r => r.left), sug: null, sure: rows.length === 1 || !!start, start,
      quick: !!start && !start.kind.optional && !start.kind.offset, label: start ? start.cat || start.kind.label : '',      // מזומן: קודם שואלים על מה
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
   שתנועה שסווגה ביד ותנועה שכלל זיהה ייספרו יחד.
     hint   מה הסוג עושה למספרים, במילים.
     pick   בוחרים קטגוריית הוצאה. optional = יש ברירת מחדל (category). */
const IN = 'נספר כהכנסה.', ONCE = 'נספר כהכנסה של החודש, ולא ממשיך לתחזית.', NOT_SPEND = 'לא הוצאה: הכסף נשאר שלכם.', MOVED = 'לא נספר: כסף שזז.';
export const BANK_KINDS = {
  in: [
    { id: 'salary', label: 'משכורת', bucket: BUCKET.income, category: 'משכורת', hint: IN },
    { id: 'gift', label: 'מתנה', bucket: BUCKET.income, category: 'מתנות', hint: ONCE, ask: 'ממי, למשל: ההורים' },
    { id: 'insurance', label: 'החזר מביטוח', bucket: BUCKET.income, category: 'החזר מביטוח', hint: ONCE, ask: 'על מה, למשל: טיפול שיניים' },
    { id: 'person', label: 'העברה מאדם', bucket: BUCKET.income, category: 'העברה מאדם', hint: IN, ask: 'ממי ועל מה' },
    { id: 'other', label: 'הכנסה אחרת', bucket: BUCKET.income, category: 'הכנסה אחרת', hint: IN },
    { id: 'refund', label: 'החזר על הוצאה', offset: true, bucket: BUCKET.transfer, category: 'כסף שחוזר אליי', hint: 'לא הכנסה: מקטין את ההוצאה שהוא מחזיר.' },
    { id: 'saving', label: 'מחיסכון', bucket: BUCKET.capital, category: 'חיסכון', hint: 'לא הכנסה: כסף שכבר היה שלכם.' },
    { id: 'mine', label: 'מחשבון אחר שלי', bucket: BUCKET.transfer, category: 'בין חשבונות שלי', hint: MOVED },
    { id: 'invest', label: 'מתיק ההשקעות', bucket: BUCKET.capital, category: 'השקעות', hint: 'לא הכנסה: כסף שכבר היה שלכם.' },
    { id: 'loan', label: 'הלוואה שהתקבלה', bucket: BUCKET.capital, category: 'הלוואה שהתקבלה', hint: 'לא הכנסה: כסף שצריך להחזיר.' },
  ],
  out: [
    { id: 'spend', label: 'הוצאה', bucket: BUCKET.consume, pick: true, hint: 'נספר כהוצאה.' },
    { id: 'cash', label: 'משיכת מזומן', bucket: BUCKET.consume, pick: true, optional: true, category: 'מזומן', hint: 'נספר כהוצאה. בלי קטגוריה: תחת "מזומן".', ask: 'על מה שילמנו' },
    { id: 'home', label: 'לקניית הבית', bucket: BUCKET.capital, category: 'קניית הבית', hint: 'לא נספר בהוצאות החודש: הכסף הפך לבית.', ask: 'למשל: מס רכישה, מקדמה' },
    { id: 'saving', label: 'לחיסכון', bucket: BUCKET.capital, category: 'חיסכון', hint: NOT_SPEND, ask: 'לאיזה חיסכון' },
    { id: 'invest', label: 'לתיק ההשקעות', bucket: BUCKET.capital, category: 'השקעות', hint: NOT_SPEND },
    { id: 'mine', label: 'לחשבון אחר שלי', bucket: BUCKET.transfer, category: 'בין חשבונות שלי', hint: MOVED },
    { id: 'person', label: 'העברה לאדם', bucket: BUCKET.transfer, category: 'העברה לאדם', hint: MOVED, ask: 'למי ועל מה' },
    { id: 'loan', label: 'החזר הלוואה', bucket: BUCKET.capital, category: 'החזר הלוואה', hint: 'קרן וריבית ביחד, לא נספר כהוצאה. עלות הריבית מוצגת במסך ההלוואות.' },
  ],
};
const kindsFor = r => BANK_KINDS[r.amount > 0 ? 'in' : 'out'];
const byId = (r, id) => kindsFor(r).find(k => k.id === id) || null;
const isCash = r => String(r.opCode || '') === '271' || /סניפומט|כספומט|משיכת מזומן/.test(r.desc || '');

/* הסוג של תנועה שכבר סווגה. null = סיווג של כלל בנק שאין לו כפתור (שיק, ריבית). שיקים: cheques.js. */
export function kindOf(r) {
  if (!r.bucket) return null;
  const same = kindsFor(r).find(k => k.bucket === r.bucket && k.category === r.category);
  if (same) return same;
  return r.amount <= 0 && r.bucket === BUCKET.consume ? byId(r, isCash(r) ? 'cash' : 'spend') : null;
}

/* מה התיאור בבנק אומר בוודאות. הצעה בלבד, אף פעם לא נכתב לבד. */
const FEES = 'עמלות וריבית לבנק';
export function guessBank(r) {
  const d = String(r.desc || '');
  if (r.amount > 0) return /בי?טוח/.test(d) ? { kind: byId(r, 'insurance') } : null;
  if (isCash(r)) return { kind: byId(r, 'cash') };
  if (/מיסי מקרקעין|מס רכישה/.test(d)) return { kind: byId(r, 'home') };
  if (/^מס ר\.זכות|^ריבית על מסגרת|^עמל/.test(d)) return { kind: byId(r, 'spend'), cat: FEES };
  return null;
}

const sigOf = r => `${r.amount > 0 ? '+' : '-'}${bankSig(r.desc)}`;
const withLeft = (rows, used) => rows.map(r => ({ ...r, left: round2(r.amount - (used[r.id] || 0)) })).sort((a, b) => b.date.localeCompare(a.date));

/* עו"ש שכלל סיווג בקליטה, לפי תיאור: "העברה מאדם" יכולה להיות מתנה, שכר
   דירה או החזר. בלי חיובי כרטיס והלוואות, שהבנק מזהה בקוד משלהם.
   start = הסוג שבחרו באישור האחרון לאותו תיאור, אחרת מה שהכלל קבע. */
const BY_CODE = ['החזר הלוואה', 'הלוואה בניכוי שכר', 'הלוואה שהתקבלה'];
export function bankAutoItems(bank, used = {}) {
  const last = {}, m = {}, cheques = chequeStates(bank);
  bank.filter(r => r.status === 'ok' && r.bucket).forEach(r => { const k = sigOf(r); if (!last[k] || r.date > last[k].date) last[k] = r; });
  bank.filter(r => r.status === 'auto' && r.bucket && !r.settlesCard && !cheques.has(r.id) && !BY_CODE.includes(r.category)).forEach(r => { const k = `${sigOf(r)}|${r.bucket}|${r.category}`; (m[k] = m[k] || []).push(r); });
  return Object.entries(m).map(([k, list]) => {
    const rows = withLeft(list, used), prev = last[sigOf(rows[0])], now = kindOf(rows[0]), was = prev && kindOf(prev);
    const differs = !!(was && was !== now);
    return { key: `ba:${k}`, kind: 'bank', auto: true, counted: [BUCKET.income, BUCKET.consume].includes(rows[0].bucket), name: rows[0].desc, rows, n: rows.length, total: sum(rows, r => r.left), sure: true, side: rows[0].amount > 0 ? 'in' : 'out',
      label: rows[0].category || rows[0].bucket, start: differs ? { kind: was, cat: prev.category, sub: prev.subcategory } : now ? { kind: now, cat: rows[0].category, sub: rows[0].subcategory } : null, quick: !differs };
  }).sort(byTotal);
}

/* כסף שנכנס → ההוצאות שהוא יכול להחזיר: מ-120 יום לפניו עד 3 אחריו,
   שעוד לא קוזזו. בלי חיפוש: הקרובות בסכום קודם. */
export function refundTargets(b, rows, { query = '', limit = 7 } = {}) {
  const t = Date.parse(b.date) || 0, q = query.trim().toLowerCase();
  return rows.filter(r => r.charge > 0 && !r.back && !r.offsetOf)
    .filter(r => { const d = (t - (Date.parse(r.date) || 0)) / 86400000; return d >= -3 && d <= 120; })
    .filter(r => !q || r.norm.toLowerCase().includes(q) || r.merchant.toLowerCase().includes(q))
    .sort((x, y) => Math.abs(x.charge - b.left) - Math.abs(y.charge - b.left) || y.date.localeCompare(x.date)).slice(0, limit);
}
