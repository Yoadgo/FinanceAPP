/* ================================================================
   CARD SITE — אקסל "פירוט עסקאות" מהאתר של חברת האשראי (אמריקן אקספרס
   וישראכרט) → אותן שורות בדיוק כמו מפענח האשראי של הבנק. טהור, נבדק ב-node.

   קובץ = כרטיס אחד וחודש חיוב אחד. נבדק 26.12.2026 מול קבצי הבנק:
   229 שורות בשני כרטיסים ובשני חיובים, אותם תאריכים ואותם סכומים.

   מה שונה מהקובץ של הבנק:
     "עסקאות שטרם נקלטו" — אושרו אבל עוד לא נכנסו לחיוב, והסכום לא סופי.
        לא נקלטות, רק מדווחות. הן יגיעו בקובץ הבא עם סכום סופי.
     השמות נכתבים אחרת ("דלק שיבא 6" מול "6 דלק שיבא"), ולכן המפתח לא
        תואם. sameRows מחבר שורה למה שכבר במסד לפי תאריך, סכום וספירה.
     הפירוט בלי שם המקבל בהעברת פייבוקס. אם הבנק יודע אותו, הוא מושלם.
   ================================================================ */
const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
const CURRENCY = { '₪': '', '$': 'דולר ארה"ב', '€': 'אירו' };
const HEAD = 'תאריך רכישה', VOUCHER = "מס' שובר";

const txt = v => (v === null || v === undefined ? '' : String(v)).replace(/[\u200e\u200f\u202a-\u202e]/g, '').replace(/\s+/g, ' ').trim();
const cents = x => Math.round(x * 100) / 100;
const dateOf = v => {
  if (v instanceof Date) return v;
  const m = txt(v).match(/^(\d{2})\.(\d{2})\.(\d{2})$/);
  return m ? new Date(2000 + Number(m[3]), Number(m[2]) - 1, Number(m[1])) : null;
};

export const isCardSite = values => values.slice(0, 60).some(r => txt(r[0]) === HEAD && r.some(c => txt(c) === VOUCHER));

/* הפירוט בנוסח של הבנק. "הוראת קבע" ו"בוצע בחו"ל" אינם מקבל של העברה. */
function noteOf(raw, charge) {
  const s = txt(raw), part = s.match(/תשלום \d+ מתוך \d+/), off = s.match(/הנחה ₪?\s*([\d.,]+)/);
  if (part) return part[0];
  if (charge < 0) return 'זיכוי';
  return off ? `הנחה ${off[1]} ש"ח` : '';
}

export function parseCardSite(values) {
  const out = { billingMonth: null, rows: [], sections: [], warnings: [], waiting: { n: 0, total: 0 } };
  const top = values.slice(0, 12).flat().map(txt);
  const card = (top.map(s => s.match(/-\s*(\d{4})$/)).find(Boolean) || [])[1];
  const issuer = top.some(s => /^אמריקן/.test(s)) ? 'אמקס' : 'ישראכרט';
  const due = top.map(s => s.match(/לחיוב ב-(\d{2})\.(\d{2})/)).find(Boolean);
  const title = top.map(s => s.match(/^(\S+) (\d{4})$/)).find(m => m && MONTHS.includes(m[1]));
  if (!card || !due || !title || MONTHS.indexOf(title[1]) + 1 !== Number(due[2])) {
    out.warnings.push('לא נמצאו בקובץ מספר הכרטיס וחודש החיוב.');
    return out;
  }
  const billing = `${due[1]}/${due[2]}/${title[2]}`;
  out.billingMonth = billing;

  let col = null, rows = [], from = 0;
  const close = (stated, at) => {
    const computed = cents(rows.reduce((s, r) => s + r.charge, 0));
    const balanced = stated !== null && Math.abs(computed - stated) < 0.02;
    out.sections.push({ card, issuer, billing, kind: 'ils', n: rows.length, computed, stated, balanced, fromRow: from, toRow: at });
    if (balanced) out.rows.push(...rows); else out.warnings.push(`כרטיס ${card}: סכום השורות ${computed} מול ${stated === null ? 'קובץ בלי סה"כ' : stated}. השורות לא נקלטו.`);
    rows = []; col = null;
  };
  values.forEach((r, i) => {
    const first = txt(r[0]);
    if (first === HEAD) {
      if (col && col.charge >= 0) close(null, i);
      const at = name => r.findIndex(c => txt(c) === name);
      col = { name: at('שם בית עסק'), amount: at('סכום עסקה'), cur: at('מטבע עסקה'), charge: at('סכום חיוב'), chargeCur: at('מטבע חיוב'), voucher: at(VOUCHER), note: at('פירוט נוסף') };
      from = i + 1;
      return;
    }
    if (!col) return;
    const date = dateOf(r[0]);
    if (date && col.charge < 0) { out.waiting.n++; out.waiting.total = cents(out.waiting.total + (txt(r[col.cur]) === '₪' ? Number(r[col.amount]) || 0 : 0)); return; }
    if (date) {
      const charge = r[col.charge], cur = txt(r[col.cur]), chargeCur = txt(r[col.chargeCur]);
      if (typeof charge !== 'number') { out.warnings.push(`שורה ${i + 1}: אין סכום חיוב`); return; }
      if (chargeCur !== '₪') out.warnings.push(`שורה ${i + 1}: חיוב במטבע ${chargeCur}`);
      rows.push({
        card, issuer, billing, kind: cur === '₪' ? 'ils' : 'fx', date, merchantRaw: txt(r[col.name]),
        amount: typeof r[col.amount] === 'number' ? Math.abs(r[col.amount]) : null, charge,
        origCurrency: cur in CURRENCY ? CURRENCY[cur] : cur, chargeCurrency: chargeCur === '₪' ? 'ש"ח' : chargeCur,
        note: noteOf(r[col.note], charge), voucher: txt(r[col.voucher]), sheetRow: i + 1,
      });
      return;
    }
    if (r.some(c => /^סה"כ/.test(txt(c)))) {
      if (col.charge >= 0) close(typeof r[col.charge] === 'number' ? cents(r[col.charge]) : null, i + 1); else col = null;
    }
  });
  if (col && col.charge >= 0) close(null, values.length);
  if (out.waiting.n) out.warnings.push(`${out.waiting.n === 1 ? 'עסקה אחת' : `${out.waiting.n} עסקאות`} שעוד לא נכנסו לחיוב לא נקלטות עכשיו. הן יגיעו בקובץ הבא, עם סכום סופי.`);
  return out;
}

/* כאל: "פירוט עסקאות לחשבון ... המסתיים ב-NNNN", סה"כ בשורת הכותרת, ובלי
   עמודת מטבע. נבדק 26.12.2026: סה"כ דצמבר = החיוב בעו"ש עד האגורה. */
const CAL_TITLE = /לכרטיס.*המסתיים ב-\s*(\d{4})/;
const CAL_TOTAL = /^עסקאות לחיוב ב-(\d{2}\/\d{2}\/\d{4}):\s*(-?[\d,.]+)/;
export const isCal = values => values.slice(0, 10).some(r => CAL_TITLE.test(txt(r[0])));

export function parseCal(values) {
  const out = { billingMonth: null, rows: [], sections: [], warnings: [], waiting: { n: 0, total: 0 } };
  const top = values.slice(0, 10).map(r => txt(r[0]));
  const card = (top.map(s => s.match(CAL_TITLE)).find(Boolean) || [])[1];
  const sum = top.map(s => s.match(CAL_TOTAL)).find(Boolean);
  const head = values.findIndex(r => /^תאריך עסקה$/.test(txt(r[0])));
  if (!card || !sum || head < 0) { out.warnings.push('לא נמצאו בקובץ מספר הכרטיס, החיוב או הכותרות.'); return out; }
  const billing = out.billingMonth = sum[1], stated = Number(sum[2].replace(/,/g, ''));
  const at = name => values[head].findIndex(c => txt(c) === name);
  const col = { name: at('שם בית עסק'), amount: at('סכום עסקה'), charge: at('סכום חיוב'), note: at('הערות') };
  const rows = [];
  values.slice(head + 1).forEach((r, i) => {
    const date = dateOf(r[0]);
    if (!date) return;
    const charge = r[col.charge], amount = typeof r[col.amount] === 'number' ? Math.abs(r[col.amount]) : null;
    if (typeof charge !== 'number') { out.warnings.push(`שורה ${head + i + 2}: אין סכום חיוב`); return; }
    const foreign = amount !== null && Math.abs(charge) > amount * 2;
    rows.push({ card, issuer: 'כאל', billing, kind: foreign ? 'fx' : 'ils', date, merchantRaw: txt(r[col.name]), amount, charge,
      origCurrency: foreign ? 'מט"ח' : '', chargeCurrency: 'ש"ח', note: noteOf(r[col.note], charge), sheetRow: head + i + 2 });
  });
  const computed = cents(rows.reduce((s, r) => s + r.charge, 0)), balanced = Math.abs(computed - stated) < 0.02;
  out.sections.push({ card, issuer: 'כאל', billing, kind: 'ils', n: rows.length, computed, stated, balanced, fromRow: head + 2, toRow: values.length });
  if (balanced) out.rows = rows; else out.warnings.push(`כרטיס ${card}: סכום השורות ${computed} מול ${stated}. השורות לא נקלטו.`);
  return out;
}

export const formatOf = doc => (doc.source && doc.source.format) || 'bank';
/* אותו שם בשני הניסוחים: בלי פיסוק ובלי סדר מילים. */
export const nameKey = s => String(s || '').replace(/["'׳״]/g, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean).sort().join(' ').toLowerCase();

/* שורות שכבר במסד מהמקור השני (בנק / חברת האשראי) מקבלות את המפתח שלו,
   וכך נספרות כקיימות. קודם התאמה מדויקת, ורק למה שנשאר: אותו כרטיס, חיוב,
   תאריך וסכום, קודם באותו שם. מחזיר את הזוגות שהותאמו כך. */
export function sameRows(rows, docs, { format, month, isoDay }) {
  const left = {}, pairs = [];
  (docs || []).filter(e => !e.voided && e.billingKey === month).forEach(e => { (left[e.key] = left[e.key] || []).push(e); });
  const rest = rows.filter(r => !(left[r.key] && left[r.key].shift()));
  const free = Object.values(left).flat().filter(e => formatOf(e) !== format);
  const take = test => rest.forEach(r => {
    if (r.twin) return;
    const i = free.findIndex(e => e.card === r.card && e.date === isoDay(r.date) && Math.abs(e.charge - r.charge) < 0.005 && test(r, e));
    if (i < 0) return;
    r.twin = free.splice(i, 1)[0]; r.key = r.twin.key; pairs.push({ rec: r, doc: r.twin });
  });
  take((r, e) => nameKey(r.merchantRaw) === nameKey(e.merchant));
  take(() => true);
  const seen = {};
  rows.forEach(r => { r.occ = seen[r.key] = (seen[r.key] || 0) + 1; });
  return pairs;
}
