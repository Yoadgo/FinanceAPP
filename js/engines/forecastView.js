/* ================================================================
   FORECAST VIEW — מסך "תחזית": יכולת חיסכון, תרחישים והשוואה.
   טהור, נבדק ב-node. (יועד, 24.12.2026: "לנתח יכולת חסכון, לשלב חסכון
   כללי עם קרן השתלמות, הוספת תרחישים, השוואה בין תרחישים".)

   הכסף הנזיל בתחזית = שלושה חלקים, וכל תרחיש מסתכם אליהם (בדיקה):
     funds     — הקופות שאינן פנסיה: היתרה, ההפקדה ודמי הניהול שלהן.
     saved     — החיסכון החודשי: מתחיל מ-0 היום ומצטבר.
     portfolio — תיק ההשקעות הקיים, רק כשמבקשים לצרף אותו.
   פנסיה לא כאן (כרטיס הקופה, הקצבה של הראל).

   יכולת החיסכון באה מ-engines/flowView.js — אותם מספרים כמו בבית
   וב"עו"ש ותזרים": "בפועל" = נשאר אחרי הכול, "חודש רגיל" = בלי
   הוצאות חד-פעמיות. ממוצע של חודשים מלאים בלבד.

   תשואה ריאלית (אחרי אינפלציה) → הכול בשקלים של היום. שלוש רמות
   לכל תרחיש: [נמוך, אמצע, גבוה]. הקו = האמצע, הפס = נמוך עד גבוה.

   תרחיש = { id, name, base: 'actual' | 'regular' | 'fixed', delta, amount,
             into: 'invest' | 'deposit' | 'cash', funds: 'keep' | 'stop',
             events: [{ month: 'YYYY-MM', amount (+נכנס / −יוצא), label }] }
   ================================================================ */
import { averages } from './flowView.js';
import { DEFAULT_RETURNS } from './forecast.js';

const r2 = v => Math.round(v * 100) / 100;
export const MAX_YEARS = 20;
export const MAX_SHOWN = 4;
export const DEFAULT_TARGET = 1000000;

/* לאן הולך החיסכון החודשי. הנחות, לא נתון מדוד: מוצגות ב"ההנחות". */
export const INTO = {
  invest: { label: 'תיק ההשקעות', returns: DEFAULT_RETURNS.study },
  deposit: { label: 'פיקדון', returns: [0, 1, 2] },
  cash: { label: 'נשאר בעו"ש', returns: [-3, -2, -1] },
};

/* שני תרחישים שתמיד קיימים, מהנתונים עצמם: הרצפה והתקרה של היכולת. */
export const BUILT_IN = [
  { id: 'base', name: 'ממשיכים כמו היום', base: 'actual', builtIn: true },
  { id: 'regular', name: 'בלי הוצאות חד-פעמיות', base: 'regular', builtIn: true },
];

export const addMonths = (ym, k) => {
  const [y, m] = ym.split('-').map(Number), t = y * 12 + (m - 1) + k;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
};
const monthsBetween = (a, b) => { const [ya, ma] = a.split('-').map(Number), [yb, mb] = b.split('-').map(Number); return (yb - ya) * 12 + (mb - ma); };

/* ── יכולת החיסכון ── flows = flowView.monthFlow לכל חודש, מהישן לחדש.
   skip = חודשים שלא נכנסים לממוצע (הנוכחי, וחודש שנקלט חלקית). */
export function capacity(flows, { skip = [], months = 12 } = {}) {
  const full = flows.filter(f => !skip.includes(f.month)).slice(-months), avg = averages(full);
  return {
    months: full.map(f => ({ month: f.month, left: f.left, leftRunning: f.leftRunning, special: f.special })),
    n: full.length, from: avg ? avg.from : null, to: avg ? avg.to : null,
    actual: avg ? avg.left : null, regular: avg ? avg.leftRunning : null, special: avg ? avg.special : null,
    income: avg ? avg.income : null, running: avg ? avg.running : null,
  };
}

/* החיסכון החודשי של תרחיש. בלי נתוני עו"ש (cap ריק) ובלי סכום קבוע → null. */
export function monthlyOf(sc, cap) {
  if (sc.base === 'fixed') return r2(Number(sc.amount) || 0);
  const b = sc.base === 'regular' ? cap.regular : cap.actual;
  return b === null || b === undefined ? null : r2(b + (Number(sc.delta) || 0));
}

export function scenarioList(doc) {
  const own = Object.entries((doc && doc.items) || {}).filter(([, v]) => v).map(([id, v]) => ({ into: 'invest', funds: 'keep', events: [], ...v, id }))
    .sort((a, b) => (a.at || '').localeCompare(b.at || '') || a.id.localeCompare(b.id));
  return [...BUILT_IN.map(s => ({ into: 'invest', funds: 'keep', events: [], ...s })), ...own];
}

/* ── תרחיש אחד, ברמת תשואה אחת (0/1/2) ──
   funds: [{ id, name, balance, monthly, feeBalancePct, feeDepositPct, returns }]
   portfolio: שווי התיק בשקלים, או null כשלא מצרפים.
   סדר החודש: תשואה ← הפקדות ← אירועים. משיכה יורדת קודם מהחיסכון, אחר כך
   מהקופות (לפי הסדר), ואז מהתיק. מה שחסר נשאר כמינוס בחיסכון (short). */
export function projectScenario(sc, { cap, funds = [], portfolio = null, start, years = MAX_YEARS, level = 1 }) {
  const monthly = monthlyOf(sc, cap);
  if (monthly === null) return null;
  const mr = pct => Math.pow(1 + pct / 100, 1 / 12) - 1;
  const rSave = mr((INTO[sc.into] || INTO.invest).returns[level]), rPort = mr(INTO.invest.returns[level]);
  const F = funds.map(p => ({
    r: mr((p.returns || DEFAULT_RETURNS[p.kind] || DEFAULT_RETURNS.other)[level]), fee: (Number(p.feeBalancePct) || 0) / 100 / 12,
    dep: sc.funds === 'stop' ? 0 : (Number(p.monthly) || 0) * (1 - (Number(p.feeDepositPct) || 0) / 100), v: Number(p.balance) || 0,
  }));
  const events = new Map();
  (sc.events || []).forEach(e => { const k = monthsBetween(start, e.month); if (k >= 1 && k <= years * 12) events.set(k, (events.get(k) || 0) + (Number(e.amount) || 0)); });
  let saved = 0, port = portfolio === null ? 0 : Number(portfolio) || 0, short = false;
  const row = i => { const fv = F.reduce((a, f) => a + f.v, 0); return { month: addMonths(start, i), total: fv + saved + port, funds: fv, saved, portfolio: portfolio === null ? null : port }; };
  const rows = [row(0)];
  for (let i = 1; i <= years * 12; i++) {
    F.forEach(f => { f.v = f.v * (1 + f.r - f.fee) + f.dep; });
    saved = (saved > 0 ? saved * (1 + rSave) : saved) + monthly;
    port *= 1 + rPort;
    if (events.has(i)) saved += events.get(i);
    if (saved < 0) {
      for (const f of F) { const take = Math.min(f.v, -saved); f.v -= take; saved += take; }
      const take = Math.min(port, -saved); port -= take; saved += take;
      if (saved < -0.005) short = true;
    }
    rows.push(row(i));
  }
  return { id: sc.id, monthly, rows, short };
}

/* ── כל התרחישים, בשלוש הרמות, והשוואה לבסיס (הראשון ברשימה) ── */
export function compareScenarios(list, ctx, { points = [5, 10, 20], target = DEFAULT_TARGET } = {}) {
  const out = list.map(sc => {
    const lv = [0, 1, 2].map(level => projectScenario(sc, { ...ctx, level }));
    if (!lv[1]) return { sc, monthly: null, levels: null, at: {}, reach: null, short: false };
    const at = Object.fromEntries(points.map(y => [y, { low: lv[0].rows[y * 12].total, mid: lv[1].rows[y * 12].total, high: lv[2].rows[y * 12].total }]));
    const hit = target > 0 ? lv[1].rows.find(r => r.total >= target) : null;
    return { sc, monthly: lv[1].monthly, levels: lv, at, reach: hit ? hit.month : null, short: lv[1].short };
  });
  const base = out[0];
  out.forEach(o => { o.delta = Object.fromEntries(points.map(y => [y, o.levels && base.levels ? o.at[y].mid - base.at[y].mid : null])); });
  return out;
}

/* פירוק של תרחיש לנקודת זמן: הפקדות מול רווח, ומה מכל חלק. מסתכם ל-total. */
export function breakdown(res, years, { funds = [], portfolio = null } = {}) {
  const r = res.levels[1].rows[years * 12], start = res.levels[1].rows[0];
  const fundDeposits = res.sc.funds === 'stop' ? 0 : funds.reduce((a, p) => a + (Number(p.monthly) || 0), 0) * years * 12;
  const events = (res.sc.events || []).filter(e => e.month > start.month && e.month <= r.month).reduce((a, e) => a + (Number(e.amount) || 0), 0);
  const put = start.total + fundDeposits + res.monthly * years * 12 + events;
  return { total: r.total, funds: r.funds, saved: r.saved, portfolio: r.portfolio, today: start.total, deposits: fundDeposits, saving: res.monthly * years * 12, events, growth: r.total - put, hasPortfolio: portfolio !== null };
}

/* שורה לשנה, לטבלה שנפתחת בלחיצה. */
export function yearly(res, years) {
  const rows = res.levels[1].rows;
  return Array.from({ length: years }, (_, i) => { const a = rows[i * 12], b = rows[(i + 1) * 12]; return { year: Number(b.month.slice(0, 4)), month: b.month, total: b.total, funds: b.funds, saved: b.saved, portfolio: b.portfolio, change: b.total - a.total }; });
}
