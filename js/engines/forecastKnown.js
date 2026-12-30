/* ================================================================
   FORECAST KNOWN — "ידוע מראש": מה שכבר יודעים על השנים הבאות.
   טהור, נבדק ב-node. (יועד, 24.12.2026: "אנחנו יודעים לדוגמא מה יהיו
   התשלומים הבאים על הבית שלנו, יודעים לצפות עליית שכר".)

   אלה עובדות, לא תרחיש: הן נכנסות לכל התרחישים, גם לבסיס.
     steps   — שינוי קבוע מחודש מסוים (שכר, משכנתה, שכירות): amount
               בכל חודש, מ-from ועד to כולל (בלי to = תמיד).
     pays    — תשלומים בחודש מסוים (הבית). יורדים מהכסף הנזיל.
     loans   — הלוואות, מהמסך שלהן. ר' loansKnown.
     planned — הוצאות מתוכננות, מהבית (settings/planned).
     cash    — כסף שכבר שמור בצד היום. מצטרף לחיסכון.
     house   — רכישת הדירה (engines/house.js): תחנות, עלויות, משכנתה
               ושכר דירה. נכנסים ל-steps ול-pays עם house: true.
   ================================================================ */
import { monthOfDay } from './month.js';
import { plannedItems } from './homeView.js';

const r2 = v => Math.round(v * 100) / 100;
const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
const num = v => Number(v) || 0;

/* ── הלוואות ── החיסכון הממוצע נמדד על חודשי העבר, ובהם ההחזר כבר ירד רק
   בחלק מהחודשים (הלוואה מיוני, ממוצע של שנה), או לא ירד בכלל: החזר ישר
   מהחשבון הוא הון ולא הוצאה, ולכן "נשאר בחודש" לא סופר אותו.
     inAvg = כמה מההחזר כבר בתוך הממוצע, לחודש: רק מה שחזר מהשכר (p.salary).
   בכל חודש עתידי התיקון הוא inAvg פחות מה שישולם באמת. כשההלוואה נגמרת
   נשאר inAvg, וזה מה שמתפנה. הלוואה בלי תנאים לא נכנסת: missing. */
export function loansKnown(view, capMonths, start) {
  const items = [];
  let missing = 0;
  view.loans.forEach(l => {
    if (l.status === 'needs') { if (l.balance === null || l.balance > 0.5) missing++; return; }
    const plan = l.rows.filter(r => r.src === 'plan' && r.date.slice(0, 7) > start);
    const inWindow = l.viaSalary ? l.pays.filter(p => capMonths.includes(monthOfDay(p.date))) : [];
    const inAvg = capMonths.length ? r2(sum(inWindow, p => p.salary) / capMonths.length) : 0;
    if (!plan.length && !inAvg) return;
    const pays = {};
    plan.forEach(r => { const m = r.date.slice(0, 7); pays[m] = (pays[m] || 0) + r.pay; });
    items.push({ id: l.id, name: l.name, end: l.end ? l.end.slice(0, 7) : null, payment: plan.length ? l.payment : 0, today: plan.length && l.pays.length ? l.payment : 0, inAvg, pays, viaSalary: l.viaSalary, proposed: l.status === 'proposed' });
  });
  return { items: items.sort((a, b) => (a.end || '').localeCompare(b.end || '')), missing };
}

/* הלוואה שנסגרת עם המשכנתה: אחרי אותו חודש אין החזר, ולכן הוא מתפנה */
const closed = (l, month) => (month ? { ...l, end: month, pays: Object.fromEntries(Object.entries(l.pays).filter(([m]) => m <= month)) } : l);

/* כל מה שידוע, מהמסמכים. off = מה שכובה ביד. all = הכול, לרשימה במסך. */
export function knownOf({ doc, planned, loans, start, house = null, inAverage = {} }) {
  const K = (doc && doc.known) || {}, off = K.off || {};
  const own = Object.entries(K.items || {}).filter(([, v]) => v).map(([id, v]) => ({ ...v, id, amount: num(v.amount) }));
  const home = house && !off.house ? house : { pays: [], steps: [], shut: {} };
  const steps = [...own.filter(x => x.kind === 'step'), ...home.steps].sort((a, b) => a.from.localeCompare(b.from));
  const pays = [...own.filter(x => x.kind === 'pay'), ...home.pays].sort((a, b) => a.month.localeCompare(b.month));
  const plan = plannedItems(planned).filter(x => x.month > start).map(x => (x.rare ? { ...x, inAvg: r2(inAverage[x.rare] || 0) } : x));
  const L = loans || { items: [], missing: 0 };
  return {
    cash: num(K.cash), steps, pays,
    loans: L.items.filter(l => !off[l.id]).map(l => closed(l, home.shut[l.id])), planned: off.planned ? [] : plan,
    all: { loans: L.items.map(l => ({ ...l, off: !!off[l.id] })), planned: plan, plannedOff: !!off.planned, missing: L.missing, house, houseOff: !!off.house },
  };
}

/* מה הידוע עושה בחודש אחד לתרחיש אחד: change = שינוי בחיסכון החודשי,
   event = סכום חד-פעמי (+נכנס / −יוצא).
   הוצאה מתוכננת בתרחיש "כמו בפועל": הממוצע שלו כבר כולל חד-פעמיות (special),
   ולכן נספר רק מה שמעליו. אחרת אותו טיול היה יורד פעמיים.
   תשלום נדיר (rare, למשל לימודים) נמצא בממוצע השוטף, ולכן בשני הבסיסים
   המדודים נספר רק מה שמעל החלק שלו שם (inAvg = savingsPicture.bigAverage).
   תרחיש בסכום קבוע: הסכום שהוקלד הוא אחרי ההחזר של היום (today). הלוואה
   שהתשלום הראשון שלה עוד לא ירד מקטינה גם אותו. */
export function knownAt(known, month, { base, special = 0 }) {
  if (!known) return { change: 0, event: 0 };
  const steps = sum(known.steps.filter(s => s.from <= month && (!s.to || month <= s.to)), s => s.amount);
  const loans = sum(known.loans, l => (base === 'fixed' ? l.today : l.inAvg) - (l.pays[month] || 0));
  const due = known.planned.filter(p => p.month === month), plan = sum(due.filter(p => !p.rare), p => p.amount);
  const rare = sum(due.filter(p => p.rare), p => (base === 'fixed' ? p.amount : Math.max(0, p.amount - (p.inAvg || 0))));
  const planned = base === 'actual' ? Math.max(0, plan - Math.max(0, special || 0)) : plan;
  return { change: steps + loans, event: 0 - sum(known.pays.filter(p => p.month === month), p => p.amount) - planned - rare };
}
