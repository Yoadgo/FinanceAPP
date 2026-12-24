/* מסך הקופות — כל קופה בקבוצה אחת, והצמיחה מסתכמת ליתרה שבדוח. נתונים סינתטיים. */
import { section, ok, eq } from './lib.mjs';
import { fundGroups, growthOf, fundView } from '../js/engines/fundsView.js';

section('קופות — נזיל מול פנסיה');
{
  const pots = [
    { id: 'p', kind: 'pension', balance: 900 }, { id: 's', kind: 'study', balance: 100, liquidFrom: '2025-05-31' },
    { id: 'f', kind: 'study', balance: 50, liquidFrom: '2029-01-01' }, { id: 'h', kind: 'house', balance: 300 },
  ];
  const g = fundGroups(pots, '2026-12-24');
  eq(g.liquid.map(p => p.id).join(), 'h,s', 'נזיל: לפי גודל, בלי פנסיה');
  eq(g.later.map(p => p.id).join(), 'f', 'השתלמות שעוד לא נזילה — בנפרד');
  eq(g.pension.map(p => p.id).join(), 'p', 'פנסיה בנפרד');
  eq(g.liquid.length + g.later.length + g.pension.length, pots.length, 'כל קופה בקבוצה אחת בדיוק');
  eq(fundGroups([{ id: 's', kind: 'study', liquidFrom: '2026-12-24' }], '2026-12-24').liquid.length, 1, 'נזילה כבר ביום עצמו');
}

section('קופות — ממה צמחה, והפקדות');
{
  const rep = { asOf: '2026-09-29', startBalance: 1000, depositsYtd: 200, gainsYtd: 100, feesYtd: 5, balance: 1292, ytdPct: 5.5, ytdThrough: '2026-08' };
  const g = growthOf(rep);
  eq(g.down, 8, 'ירידות = דמי ניהול 5 + הפרש עיגול 3');
  eq(g.start + g.deposits + g.gains - g.down, g.end, 'החלקים מסתכמים ליתרה שבדוח');
  eq(growthOf({ startBalance: 1000, depositsYtd: 200, gainsYtd: -150, balance: 1050 }).down, 0, 'שנת הפסד נשארת ברווחים, לא בירידות');
  eq(growthOf(null), null, 'בלי דוח אין פירוט');
  eq(growthOf({ balance: 10 }), null, 'דוח בלי יתרת פתיחה — אין פירוט, לא 0');
  const dep = (sal, me, er, sev) => ({ dep: `${sal}-28`, depMonth: sal, sal, me, er, sev, tot: me + er + sev });
  const v = fundView({ kind: 'pension', balance: 1292, asOf: '2026-08-01', reports: [rep], deposits: [dep('2026-07', 10, 11, 9), dep('2026-08', 10, 11, 9), dep('2026-08', 1, 1, 1)] }, '2026-12-24');
  eq(v.months.length, 2, 'עמודה לחודש משכורת');
  eq(v.months[1].total, 33, 'תיקון נכנס לחודש המשכורת שלו');
  ok(v.months.every(m => Math.abs(m.parts.me + m.parts.employer - m.total) < 0.01), 'אני + מעסיק (עם פיצויים) = הכול');
  eq(v.stale, true, 'יתרה בת יותר מארבעה חודשים מסומנת');
  eq(v.gains, 100, 'הרווח מהדוח');
  const empty = fundView({ kind: 'house', balance: 5, monthly: 7, asOf: '2026-12-01' }, '2026-12-24');
  eq(empty.gains, null, 'בלי דוח — אין רווח, לא 0');
  eq(empty.monthly.value, 7, 'בלי הפקדות מהקובץ — מה שהוזן');
  eq(empty.stale, false, 'יתרה טרייה לא מסומנת');
}
