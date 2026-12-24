/* המספרים של הבית. כל הנתונים מומצאים. */
import { section, ok, eq } from './lib.mjs';
import * as H from '../js/engines/homeView.js';

const c = (cat, v) => ({ credit: true, row: { cat }, v }), b = (category, v) => ({ credit: false, row: { category }, v });
const flow = (month, o) => { const f = { month, income: 0, special: 0, expIncome: 0, expSpend: 0, fixedIncome: 0, runningRows: [], ...o };
  f.running = f.runningRows.reduce((a, x) => a + x.v, 0); f.left = f.income - f.running - f.special; f.leftRunning = f.income - f.running; return f; };
const flows = [
  flow('2026-10', { income: 1000, runningRows: [c('מזון', 200), b('דיור', 100)] }),
  flow('2026-11', { income: 1000, runningRows: [c('מזון', 400), c('בריאות', 50)] }),
  flow('2026-12', { income: 700, expIncome: 300, expSpend: 40, special: 900, fixedIncome: 1000, runningRows: [c('מזון', 100), b('דיור', 100), c('קניות', 30), c('', 5)] }),
];
const bank = [{ date: '2026-12-20' }];

section('בית — החודש והחודש הבא');
{
  eq(H.homeMonth(['2026-11', '2026-12'], '2026-12-24'), '2026-12', 'החודש של היום');
  eq(H.homeMonth(['2026-11', '2026-12'], '2027-01-03'), '2026-12', 'חודש בלי תנועות: האחרון שיש');
  const o = H.outlook(flows[2]);
  eq(`${o.income}|${o.running}|${o.left}|${o.leftRunning}`, '1000|275|-175|725', 'צפי: מה שקרה ומה שעוד צפוי');
  const bars = H.savingBars(flows, '2026-12');
  eq(`${bars[2].left}|${bars[2].expected}|${bars[0].left}|${bars[0].expected}`, '-175|true|700|false', 'העמודה של החודש זהה למספר הראשי');
  const planned = { items: { a: { month: '2027-01', label: 'ביטוח', amount: 80 }, z: { month: '2027-03', label: 'טיול', amount: 500 }, gone: null } };
  const n = H.nextView({ flows, bank, planned, month: '2026-12' });
  eq(`${n.month}|${n.income}|${n.running}|${n.planned}|${n.left}`, '2027-01|1000|375|80|545', 'הכנסה ממוצעת פחות חודש ממוצע פחות מה שתוכנן');
  const bonus = flows.map(f => f.month === '2026-12' ? { ...f, income: 9000, fixedIncome: 9000 } : f);
  eq(H.nextView({ flows: bonus, bank, planned, month: '2026-12' }).income, 1000, 'בונוס החודש לא נחשב הכנסה של החודש הבא');
  eq(`${n.items.length}|${n.later.length}`, '1|1', 'מה שתוכנן לחודש אחר לא נספר, ומה שהוסר נעלם');
  eq(H.nextView({ flows: [], bank: [], planned: null, month: '2026-12' }).left, null, 'בלי נתונים: לא 0');
}

section('בית — קטגוריות');
{
  const V = H.byCategory(flows, '2026-12', 3), s = V.rows.reduce((a, r) => a + r.now, 0);
  eq(s, flows[2].running, 'מסתכם להוצאות השוטפות');
  eq(V.rows.map(r => r.cat).join('|'), `מזון|דיור|${H.OTHER}`, 'מעל הגבול: כל השאר');
  eq(V.rows[0].avg, 300, 'הממוצע לפי כל החודשים שלפניו');
  eq(V.rows.reduce((a, r) => a + r.avg, 0), 375, 'גם הממוצע מסתכם');
  eq(H.byCategory(flows, '2026-10').rows[0].avg, null, 'בלי חודשים קודמים אין ממוצע');
}

section('בית — כמה יש לנו');
{
  const pots = [{ id: 's', name: 'השתלמות', kind: 'study', balance: 500, liquidFrom: '2025-05-31' }, { id: 'p', name: 'פנסיה', kind: 'pension', balance: 900 }];
  const a = H.assets({ netUsd: 100, rate: 3, pots, today: '2026-12-24' });
  eq(`${a.portfolio}|${a.liquid}|${a.pension}`, '300|800|900', 'פנסיה לא בסכום');
  eq(H.assets({ netUsd: null, rate: 3, pots, today: '2026-12-24' }).liquid, null, 'בלי שווי תיק: מקף, לא סכום חלקי');
  const pts = Array.from({ length: 500 }, (_, i) => ({ time: new Date(Date.UTC(2025, 7, 1) + i * 864e5).toISOString().slice(0, 10), value: i }));
  const y = H.yearLine(pts);
  ok(y[0].time >= '2025-12-13' && y[y.length - 1].value === 499 && y.length < 60, 'שנה אחת, נקודה לשבוע, והיום האחרון תמיד בפנים');
}
