/* ================================================================
   MONTH — לאיזה חודש שייך הכסף. המקום היחיד שמחליט, לכל המסכים.
   (יועד, 26.12.2026: "החיוב של 2.12 הוא הוצאות של חודש נובמבר",
   "עד ה-12 לחודש הכסף שייך לחודש הקודם", והעברה לחיסכון עד ה-15.)

     אשראי            — החודש שלפני החיוב, כלומר החודש שבו קנינו.
     תנועה בחשבון     — עד ה-12 בחודש שייכת לחודש הקודם.
     העברה לחיסכון או לתיק — עד ה-15.
     תנועה ששויכה ביד לחודש אחר (forMonth, settings/bankMonth) — החודש שנבחר.
       לכסף שהגיע מאוחר מהרגיל (יועד, 29.12.2026). התאריך עצמו לא משתנה.

   נובמבר = קניות האשראי של נובמבר + החשבון מ-13.11 עד 12.12.
   חודש חלקי = חודש שהעו"ש עוד לא מכסה את כולו, או שחסר חלק מהפירוט של
   חיוב כרטיס שכבר ירד: מוצג ומסומן, ולא נכנס לאף ממוצע ולאף השוואה. טהור, נבדק ב-node.
   ================================================================ */
export const BANK_DAY = 12, SAVE_DAY = 15;
const SAVING = ['חיסכון', 'השקעות'];

export const nextMonth = m => { const [y, mo] = m.split('-').map(Number); return mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, '0')}`; };
export const prevMonth = m => { const [y, mo] = m.split('-').map(Number); return mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, '0')}`; };

/* כסף שיצא לחיסכון או לתיק. משיכה מהתיק (סכום חיובי) היא לא חיסכון. */
export const isSaving = r => r.amount < 0 && SAVING.includes(r.category);

export function monthOfDay(date, until = BANK_DAY) {
  const d = String(date), m = d.slice(0, 7);
  return Number(d.slice(8, 10)) <= until ? prevMonth(m) : m;
}
/* לפי התאריך בלבד, בלי השיוך הידני */
export const monthByDate = r => monthOfDay(r.date, isSaving(r) ? SAVE_DAY : BANK_DAY);
export const monthOfBank = r => r.forMonth || monthByDate(r);
/* doc = settings/bankMonth ‏{ items: { [מזהה תנועה]: 'YYYY-MM' } }. השדה נוסף
   בזיכרון בלבד: רשימת השדות של bank סגורה בכללים, וקליטה חוזרת לא דורסת אותו. */
export function withMonths(bank, doc) {
  const items = (doc && doc.items) || {};
  return bank.map(r => (items[r.id] ? { ...r, forMonth: items[r.id] } : r));
}
export const monthOfBill = billing => (billing ? prevMonth(billing) : '');

/* הימים בחשבון ששייכים לחודש */
export const daysOf = month => ({ from: `${month}-${BANK_DAY + 1}`, to: `${nextMonth(month)}-${BANK_DAY}` });

/* מה נקלט. eff = spend.bankEffective, לא תנועות גולמיות: רק שם כתוב כמה חסר
   בפירוט הכרטיס. until = סוף התקופה של הקובץ האחרון, אם הוא מאוחר מהתנועה
   האחרונה. short = חודש → הכרטיסים שהפירוט שלהם חלקי. */
export function coverage(eff, until = '') {
  const days = eff.map(r => String(r.date)).sort();
  if (!days.length) return null;
  const last = days[days.length - 1];
  const short = {};
  eff.filter(r => r.missing >= 1).forEach(r => { const m = monthOfBill(r.missingBill); (short[m] = short[m] || []).push({ card: r.settlesCard || 'כאל', missing: r.missing }); });
  return { from: days[0], until: (until || '') > last ? until : last, short };
}
export const isFull = (month, cover) => { const d = daysOf(month); return !!cover && cover.from <= d.from && cover.until >= d.to && !cover.short[month]; };
