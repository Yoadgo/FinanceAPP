/* ================================================================
   SAVINGS — המספר הראשי של הבית: כמה נחסוך החודש, מול היעד.
   (הוחלט 29.9.2026: שני המספרים; היעד סכום קבוע בשקלים; הכנסה
   חד-פעמית נכנסת לחישוב החודשי.)

   החודש: engines/month.js. האשראי לפי החודש שבו קנינו, והחשבון עד ה-12
   בחודש שייך לחודש הקודם (יועד, 26.12.2026; קודם: מועד החיוב).

     הכנסה צפויה  = הכנסות שכבר נכנסו + הכנסות קבועות מהחודש הקודם
                    שעוד לא הגיעו (בלי מתנות והחזרי ביטוח, ONCE_IN,
                    חוץ ממתנה שמגיעה כל חודש, monthlyGifts)
     צריכה צפויה  = צריכה שכבר יצאה + חיובים קבועים מהחודש הקודם שעוד
                    לא ירדו
     חיסכון צפוי  = הכנסה צפויה − צריכה צפויה
     נשאר להוציא  = חיסכון צפוי − יעד   (שלילי = היעד בסכנה)

   מודל ארבעת הדליים: "העברה" (סילוק אשראי, העברה לתיק) ו"הון" אינם
   צריכה — כסף שעבר לתיק ההשקעות הוא חיסכון, בדיוק כמו שצריך.

   ================================================================ */
import { monthOfBank, monthOfBill, prevMonth } from './month.js';

/* הדלי שבו השורה נספרת: effBucket (spend.bankEffective — ריבית של
   הלוואה, סילוק בלי פירוט = הוצאה מרוכזת) אם חושב, אחרת הדלי השמור. */
const bk = r => r.effBucket || r.bucket;
/* קטגוריות הכנסה שלא חוזרות (יועד, 24.12.2026): נספרות בחודש שלהן, ולא נכנסות
   לצפי, גם אם הכלל של הבנק סימן אותן "קבוע". השמות כמו ב-BANK_KINDS (בדיקה). */
export const ONCE_IN = ['מתנות', 'החזר מביטוח'];
const sig = desc => String(desc || '').replace(/\d+/g, '#').replace(/\s+/g, ' ').trim();
/* מתנה שמגיעה כל חודש (יועד, 29.12.2026): אותו שולח וכמעט אותו סכום בכל אחד
   מהחודשים שהתקבלו (שלושת האחרונים). רק היא נכנסת לצפי של החודש. מחזיר חתימות. */
export function monthlyGifts(bank, months) {
  const by = new Map();
  if (months.length < 3) return new Set();
  bank.forEach(r => {
    const i = months.indexOf(monthOfBank(r));
    if (i < 0 || r.category !== 'מתנות' || bk(r) !== 'הכנסה' || !(r.amount > 0)) return;
    const k = sig(r.desc), per = by.get(k) || by.set(k, months.map(() => 0)).get(k);
    per[i] += r.amount;
  });
  return new Set([...by].filter(([, per]) => Math.min(...per) > 0 && Math.max(...per) - Math.min(...per) <= Math.min(...per) * 0.1).map(([k]) => k));
}

/* bank:   [{ date, desc, amount (+נכנס/−יצא), bucket, freq }]
   credit: [{ billingKey 'YYYY-MM', charge, category }]  — דלי נגזר מהקטגוריה
   creditBucket: category → דלי (ingestPlan.creditBucket)              */
export function monthSavings({ month, bank = [], credit = [], goal = 0, creditBucket }) {
  const inMonth = r => monthOfBank(r) === month;
  const prev = prevMonth(month);
  const inPrev = r => monthOfBank(r) === prev;

  /* offsetUsed (spend.bankEffective): החלק שקוזז מול הוצאה אינו הכנסה */
  const incomeRows = bank.filter(r => inMonth(r) && bk(r) === 'הכנסה')
    .map(r => (r.offsetUsed ? { ...r, amount: Math.round((r.amount - r.offsetUsed) * 100) / 100 } : r))
    .filter(r => r.amount !== 0);
  const spendBank = bank.filter(r => inMonth(r) && bk(r) === 'צריכה');
  const creditRows = credit.filter(r => monthOfBill(r.billingKey) === month && creditBucket(r.category) === 'צריכה');

  const incomeActual = incomeRows.reduce((s, r) => s + r.amount, 0);
  const oneTime = incomeRows.filter(r => r.freq !== 'קבוע').reduce((s, r) => s + r.amount, 0);
  const spendActual = spendBank.reduce((s, r) => s - r.amount, 0) + creditRows.reduce((s, r) => s + r.charge, 0);

  /* קבועות מהחודש הקודם שעוד לא הופיעו החודש — לפי "חתימת" התיאור */
  const seen = new Set(bank.filter(inMonth).map(r => sig(r.desc)));
  const gifts = monthlyGifts(bank, [prevMonth(prevMonth(prev)), prevMonth(prev), prev]);
  const pendingFixed = bank.filter(r => inPrev(r) && r.freq === 'קבוע' && (!ONCE_IN.includes(r.category) || gifts.has(sig(r.desc))) && !seen.has(sig(r.desc)));
  const expIncome = pendingFixed.filter(r => bk(r) === 'הכנסה').reduce((s, r) => s + r.amount, 0);
  const expSpend = pendingFixed.filter(r => bk(r) === 'צריכה').reduce((s, r) => s - r.amount, 0);

  const creditKnown = creditRows.length > 0;
  const income = incomeActual + expIncome;
  const spend = spendActual + expSpend;
  const projected = income - spend;
  return {
    month, goal,
    income, incomeActual, oneTime, expIncome,
    spend, spendActual, expSpend,
    projected, left: projected - goal,
    onTrack: projected >= goal,
    creditKnown,
    parts: {
      income: incomeRows.map(r => ({ label: r.desc, date: r.date, value: r.amount, freq: r.freq })),
      expIncome: pendingFixed.filter(r => bk(r) === 'הכנסה').map(r => ({ label: r.desc, date: r.date, value: r.amount })),
      spendBank: spendBank.map(r => ({ label: r.desc, date: r.date, value: -r.amount })),
      credit: creditRows.length ? [{ label: `קניות באשראי (${creditRows.length} שורות צריכה)`, value: creditRows.reduce((s, r) => s + r.charge, 0) }] : [],
      expSpend: pendingFixed.filter(r => bk(r) === 'צריכה').map(r => ({ label: r.desc, date: r.date, value: -r.amount })),
    },
  };
}
