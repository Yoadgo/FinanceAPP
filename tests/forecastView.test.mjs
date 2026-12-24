/* תחזית: יכולת חיסכון, תרחישים והשוואה. כל הנתונים מומצאים, והמספרים חושבו ביד. */
import { section, ok, eq } from './lib.mjs';
import * as V from '../js/engines/forecastView.js';
import { projectPot } from '../js/engines/forecast.js';

const near = (a, b, msg, tol = 0.01) => ok(Math.abs(a - b) < tol, `${msg} — קיבלתי ${a}, ציפיתי ${b}`);
const flow = (month, income, running, special) => ({ month, income, running, special, left: income - running - special, leftRunning: income - running });
const flows = [flow('2026-09', 1000, 400, 0), flow('2026-10', 1000, 600, 300), flow('2026-11', 1000, 500, 600), flow('2026-12', 200, 100, 0)];
const cap = V.capacity(flows, { skip: ['2026-12'] });
const fund = { id: 'f', kind: 'study', balance: 10000, monthly: 100, feeBalancePct: 0.12, feeDepositPct: 0, returns: [0, 0, 0] };
const ctx = { cap, funds: [fund], portfolio: null, start: '2026-12' };

section('תחזית — יכולת החיסכון');
{
  eq(`${cap.n}|${cap.from}|${cap.to}`, '3|2026-09|2026-11', 'רק חודשים מלאים, בלי החודש הנוכחי');
  eq(`${cap.actual}|${cap.regular}|${cap.special}`, '200|500|300', 'בפועל, חודש רגיל, והפער = חד-פעמיות');
  eq(cap.regular - cap.special, cap.actual, 'רגיל פחות חד-פעמיות = בפועל');
  eq(V.capacity([]).actual, null, 'בלי נתונים: null, לא 0');
  eq(V.monthlyOf({ base: 'actual' }, cap), 200, 'ממשיכים כמו היום = החיסכון בפועל');
  eq(V.monthlyOf({ base: 'regular', delta: -150 }, cap), 350, 'חודש רגיל פחות סכום');
  eq(V.monthlyOf({ base: 'fixed', amount: 777 }, cap), 777, 'סכום קבוע');
  eq(V.monthlyOf({ base: 'actual' }, V.capacity([])), null, 'בלי יכולת ובלי סכום: אין תרחיש');
  eq(V.monthlyOf({ base: 'fixed', amount: 50 }, V.capacity([])), 50, 'סכום קבוע עובד גם בלי נתוני עו"ש');
}

section('תחזית — תרחיש אחד');
{
  /* תשואה 0 על החיסכון (עו"ש ברמה שנבחרה ידנית): בודקים חשבון פשוט. */
  const zero = { id: 'z', base: 'fixed', amount: 100, into: 'invest', funds: 'keep', events: [] };
  const p = V.projectScenario(zero, { ...ctx, years: 1, level: 1 });
  eq(p.rows.length, 13, 'שורה לכל חודש ועוד נקודת ההתחלה');
  eq(`${p.rows[0].month}|${p.rows[12].month}`, '2026-12|2027-12', 'מהחודש הנוכחי ושנה קדימה');
  eq(p.rows[0].total, 10000, 'היום: רק הקופה, החיסכון מתחיל מ-0');
  /* 5% בשנה, הפקדה בסוף כל חודש: 100 × ((1.05 − 1) / (1.05^(1/12) − 1)) = 1227.26 */
  near(p.rows[12].saved, 100 * 0.05 / (Math.pow(1.05, 1 / 12) - 1), 'החיסכון אחרי שנה ב-5%');
  near(p.rows[12].saved, 1227.26, 'אותו מספר, מחושב ביד');
  /* הקופה: תשואה 0, דמי ניהול 0.12% בשנה = 0.01% בחודש, הפקדה 100. זהה ל-projectPot. */
  const alone = projectPot({ ...fund, asOf: '2026-12-01' }, { scenario: 1, until: '2027-12' });
  near(p.rows[12].funds, alone[12].value, 'הקופה מחושבת כמו במנוע הקופות');
  p.rows.forEach((r, i) => near(r.total, r.funds + r.saved, `חודש ${i}: הסכום = קופות + חיסכון`, 1e-6));
  const stop = V.projectScenario({ ...zero, funds: 'stop' }, { ...ctx, years: 1 });
  near(stop.rows[12].funds, 10000 * Math.pow(1 - 0.0001, 12), 'מפסיקים להפקיד: הקופה רק עם דמי הניהול');
  const cash = V.projectScenario({ ...zero, into: 'cash' }, { ...ctx, years: 1, level: 2 });
  ok(cash.rows[12].saved < 1200, 'כסף שנשאר בעו"ש נשחק מול האינפלציה');
  const lv = [0, 1, 2].map(level => V.projectScenario(zero, { ...ctx, years: 10, level }).rows[120].saved);
  ok(lv[0] < lv[1] && lv[1] < lv[2], 'שלוש רמות התשואה: נמוך < אמצע < גבוה');
}

section('תחזית — תיק ההשקעות ואירועים');
{
  const sc = { id: 's', base: 'fixed', amount: 0, into: 'invest', funds: 'stop', events: [] };
  const off = V.projectScenario(sc, { ...ctx, years: 1 }), on = V.projectScenario(sc, { ...ctx, portfolio: 50000, years: 1 });
  eq(off.rows[12].portfolio, null, 'בלי התיק: null');
  near(on.rows[12].portfolio, 52500, 'התיק גדל ב-5% בשנה');
  near(on.rows[12].total - off.rows[12].total, 52500, 'התיק מתווסף לסכום ולא משנה את השאר');
  /* משיכה של 3,000 בחודש 6, כשבחיסכון אין כלום: יורדת מהקופה. */
  const ev = V.projectScenario({ ...sc, events: [{ month: '2027-06', amount: -3000, label: 'רכב' }] }, { ...ctx, years: 1 });
  near(ev.rows[6].total, ev.rows[5].total * (1 - 0.0001) - 3000, 'משיכה מורידה את הסכום בדיוק בסכום שלה', 0.5);
  eq(ev.rows[6].saved, 0, 'החיסכון לא נשאר במינוס כשיש מאיפה לקחת');
  eq(ev.short, false, 'יש מספיק כסף');
  const big = V.projectScenario({ ...sc, events: [{ month: '2027-06', amount: -30000 }] }, { ...ctx, years: 1 });
  eq(big.short, true, 'משיכה גדולה ממה שיש: מסומן');
  ok(big.rows[6].total < 0 && big.rows[6].funds === 0, 'מה שחסר נשאר כמינוס, לא נעלם');
  const plus = V.projectScenario({ ...sc, events: [{ month: '2027-03', amount: 5000 }, { month: '2026-12', amount: 999 }, { month: '2050-01', amount: 999 }] }, { ...ctx, years: 1 });
  near(plus.rows[3].saved, 5000, 'כסף שנכנס מצטרף לחיסכון; אירוע מחוץ לטווח לא נספר');
}

section('תחזית — השוואה בין תרחישים');
{
  const doc = { items: { b: { name: 'שני', base: 'regular', delta: -100, at: '2' }, a: { name: 'ראשון', base: 'fixed', amount: 50, at: '1', events: [{ month: '2028-01', amount: -2000 }] }, gone: null } };
  const list = V.scenarioList(doc);
  eq(list.map(s => s.id).join(','), 'base,regular,a,b', 'שני הקבועים ראשונים, ואחריהם לפי סדר היצירה');
  eq(list[2].funds + list[2].into, 'keepinvest', 'ברירות מחדל לתרחיש שנשמר בלי כל השדות');
  const res = V.compareScenarios(list, ctx, { target: 60000 });
  eq(res.map(r => r.monthly).join(','), '200,500,50,400', 'החיסכון החודשי של כל תרחיש');
  eq(res[0].delta[10], 0, 'הבסיס מול עצמו: 0');
  near(res[1].delta[10], res[1].at[10].mid - res[0].at[10].mid, 'הפער = התרחיש פחות הבסיס');
  ok(res[1].at[10].low < res[1].at[10].mid && res[1].at[10].mid < res[1].at[10].high, 'טווח: נמוך < אמצע < גבוה');
  ok(res[1].reach && res[0].reach && res[1].reach < res[0].reach, 'מי שחוסך יותר מגיע ליעד קודם');
  eq(V.compareScenarios(list, ctx, { target: 1e12 })[0].reach, null, 'יעד שלא מושג בטווח: null');
  /* 20 שנה של 300 יותר בחודש, ב-5%: 300 × (1.05^20 − 1) / (1.05^(1/12) − 1) = 121,741 */
  near(res[1].delta[20], 300 * (Math.pow(1.05, 20) - 1) / (Math.pow(1.05, 1 / 12) - 1), 'הפער אחרי 20 שנה, מחושב ביד', 0.01);
  near(res[1].delta[20], 121741.35, 'אותו מספר', 1);
  const empty = V.compareScenarios(list, { ...ctx, cap: V.capacity([]) });
  eq(`${empty[0].monthly}|${empty[2].monthly}`, 'null|50', 'בלי נתוני עו"ש רק תרחיש עם סכום קבוע מחושב');
  eq(empty[2].delta[10], null, 'אין בסיס: אין פער');

  const bd = V.breakdown(res[2], 10, { funds: [fund] });
  near(bd.today + bd.deposits + bd.saving + bd.events + bd.growth, bd.total, 'היום + הפקדות + חיסכון + אירועים + רווח = הסכום', 1e-6);
  eq(`${bd.today}|${bd.deposits}|${bd.saving}|${bd.events}`, '10000|12000|6000|-2000', 'כל חלק בפירוק');
  near(bd.funds + bd.saved, bd.total, 'וגם: קופות + חיסכון = הסכום', 1e-6);
  const y = V.yearly(res[1], 10);
  eq(`${y.length}|${y[0].year}|${y[9].year}`, '10|2027|2036', 'שורה לכל שנה');
  near(y.reduce((a, r) => a + r.change, 0), res[1].at[10].mid - 10000, 'סכום השינויים השנתיים = הגידול כולו', 1e-6);
}
