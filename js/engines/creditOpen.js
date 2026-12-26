/* ================================================================
   CREDIT OPEN — חיוב אשראי שנקלט לפני שנסגר. טהור, נבדק ב-node.

   האשראי נמשך שלוש פעמים בחודש, ולכן אותו חיוב נקלט כמה פעמים. בין
   קובץ לקובץ שורה יכולה להשתנות: סכום סופי במט"ח, שם בית העסק, או
   הפירוט ("12 מ - 48" הופך ל"תשלום 12 מתוך 48", נבדק 26.12.2026).
   המפתח נבנה מהשדות האלה, ולכן בלי טיפול השורה נכנסת פעמיים.

   הכלל: הקובץ החדש יותר של אותו חיוב הוא האמת, לכרטיסים שבו.
     שורה שהשתנתה  → מתעדכנת במקומה. המזהה, הסיווג, ההערות והקיזוזים
                      נשארים, כי הם נשמרים לפי המזהה.
     שורה שנעלמה   → מוצגת, ומסומנת כמבוטלת רק באישור.
   שני מקורות (בנק וחברת האשראי): אחד מתעדכן אחרי השני, ולכן שורה
   שחסרה בקובץ מהמקור האחר נשארת (kept) ולא מתבטלת.
   נוגעים רק בשורות מקובץ ישן יותר, שידוע מתי ירד מהבנק (fileAt).
   ================================================================ */
import { billingMonthKey } from './bankRules.js';
import { formatOf, nameKey } from './cardSite.js';

/* בחיוב פתוח תשלום כתוב "12 מ - 48". מיישרים לנוסח של החיוב הסגור. */
export const plainNote = note => String(note || '').replace(/^\s*(\d+)\s*מ\s*-\s*(\d+)\s*$/, 'תשלום $1 מתוך $2');

/* מתי הקובץ ירד: השעה שבשם הקובץ של הבנק, ואם אין, תאריך הקובץ. */
export function fileTime(name, lastModified) {
  const m = String(name || '').match(/^FibiSave(\d{13})/);
  const t = m ? Number(m[1]) : Number(lastModified);
  return t > 0 ? new Date(t).toISOString() : null;
}

const okCredit = i => i.kind === 'credit' && i.status === 'ok' && !i.voided && i.fileAt;

/* הכרטיסים שכבר נקלט להם קובץ חדש יותר של אותו חיוב, מהבנק או מחברת
   האשראי. שורה "חדשה" מהקובץ הישן היא הצורה הקודמת של שורה קיימת. */
export function coveredCards(imports, { billingMonth, cards, fileAt }) {
  const month = billingMonthKey(billingMonth);
  const newer = (imports || []).filter(i => okCredit(i) && fileAt && i.fileAt > fileAt && billingMonthKey(i.billingMonth) === month);
  return cards.filter(c => newer.some(i => (i.cards || []).includes(c)));
}

/* fileRows: כל שורות הקובץ (key) · add: מה שהמסד לא מכיר · existing:
   מסמכי expenses. מחזיר { add, update: [{ old, rec }], gone: [מסמך], kept }. */
export function supersede({ fileRows, add, existing, imports, billingMonth, cards, fileAt, format = 'bank', isoDay }) {
  const older = new Set((imports || []).filter(i => okCredit(i) && fileAt && i.fileAt < fileAt).map(i => i.id));
  if (!older.size) return { add, update: [], gone: [], kept: [] };
  const month = billingMonthKey(billingMonth), inFile = {}, inDb = {};
  fileRows.forEach(r => { inFile[r.key] = (inFile[r.key] || 0) + 1; });
  const mine = (existing || []).filter(e => !e.voided && e.billingKey === month && cards.includes(e.card));
  mine.forEach(e => { inDb[e.key] = (inDb[e.key] || 0) + 1; });
  const extra = {};
  Object.keys(inDb).forEach(k => { extra[k] = inDb[k] - (inFile[k] || 0); });
  const left = mine.slice().sort((a, b) => (b.occ || 0) - (a.occ || 0))
    .filter(e => older.has(e.source && e.source.importId) && extra[e.key]-- > 0);

  let rest = add.slice();
  const update = [];
  const pair = same => {
    for (let i = 0; i < left.length; i++) {
      const e = left[i];
      const hits = rest.filter(r => r.card === e.card && isoDay(r.date) === e.date && Math.sign(r.charge) === Math.sign(e.charge) && same(r, e));
      if (!hits.length) continue;
      const rec = hits.sort((a, b) => Math.abs(a.charge - e.charge) - Math.abs(b.charge - e.charge))[0];
      update.push({ old: e, rec });
      rest = rest.filter(r => r !== rec);
      left.splice(i--, 1);
    }
  };
  /* קודם אותו בית עסק ואותו סכום, אחר כך סכום שהשתנה, ולבסוף שם שהשתנה. */
  const sameName = (r, e) => nameKey(r.merchantRaw) === nameKey(e.merchant);
  pair((r, e) => !!r.voucher && !!e.source && r.voucher === e.source.voucher);
  pair((r, e) => sameName(r, e) && r.charge === e.charge);
  pair(sameName);
  pair((r, e) => r.charge === e.charge);
  return { add: rest, update, gone: left.filter(e => formatOf(e) === format), kept: left.filter(e => formatOf(e) !== format) };
}
