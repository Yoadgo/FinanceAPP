/* ================================================================
   HOME VIEW — המספרים של הבית. טהור, נבדק ב-node.
   (יועד, 24.12.2026: אישר את המסך לפי תמונה.)

   החודש נשען על engines/flowView.js, אותו מספר כמו ב"עו"ש ותזרים",
   ומוסיף לו את מה שעוד צפוי עד סוף החודש. כסף נזיל = התיק אחרי החוב
   לברוקר + קופות שאפשר למשוך היום. פנסיה מוצגת לבד, לא בסכום.
   ================================================================ */
import { averages, catOf, nextMonth } from './flowView.js';
import { fundGroups } from './fundsView.js';

const r2 = v => Math.round(v * 100) / 100;
const sum = (list, f) => r2(list.reduce((a, x) => a + f(x), 0));
export const OTHER = 'כל השאר';

/* החודש של היום; אם עוד לא נקלטה בו אף תנועה — האחרון שיש. */
export function homeMonth(months, today) {
  const now = today.slice(0, 7), past = months.filter(m => m <= now);
  return past.includes(now) || !past.length ? now : past[past.length - 1];
}

/* חיסכון צפוי לסוף החודש: מה שכבר קרה, ומה שקבוע ועוד לא הגיע. */
export function outlook(f) {
  const income = r2(f.income + f.expIncome), running = r2(f.running + f.expSpend), spend = r2(running + f.special);
  return { income, running, special: f.special, spend, specialIn: f.specialIn || 0, left: r2(income - spend), leftRunning: r2(income - (f.specialIn || 0) - running), expected: !!(f.expIncome || f.expSpend) };
}

/* עמודה לחודש. לחודש שמוצג למעלה — הצפי, כדי שהעמודה והמספר יהיו זהים. */
export function savingBars(flows, month) {
  return flows.map(f => { const o = f.month === month ? outlook(f) : f; return { month: f.month, left: o.left, leftRunning: o.leftRunning, expected: f.month === month && !!o.expected }; });
}

/* "מה צפוי": הכנסה ממוצעת שחוזרת (בלי מתנות והחזרי ביטוח) − חודש שוטף ממוצע − מה שתוכנן. שני הממוצעים מאותם
   חודשים, ולכן בלי תוכניות זה "נשאר בלי חד-פעמיות" של העו"ש. לא ההכנסה של
   החודש הנוכחי: בונוס במשכורת אחת היה נספר כאילו הוא חוזר כל חודש. */
export function plannedItems(doc) {
  return Object.entries((doc && doc.items) || {}).filter(([, v]) => v).map(([id, v]) => ({ id, month: v.month, label: v.label || '', amount: Number(v.amount) || 0 }))
    .sort((a, b) => a.month.localeCompare(b.month) || b.amount - a.amount);
}
/* full = flowView.fullMonths, אותם חודשים כמו בעו"ש ובתחזית. */
export function nextView({ full, planned, month }) {
  const avg = averages(full), next = nextMonth(month), all = plannedItems(planned);
  const items = all.filter(x => x.month === next), later = all.filter(x => x.month > next);
  const income = avg ? avg.steady : null, running = avg ? avg.running : null, extra = sum(items, x => x.amount);
  return { month: next, income, running, avg, items, later, planned: extra, left: income === null || running === null ? null : r2(income - running - extra) };
}

/* ההוצאות השוטפות לפי קטגוריה, מול הממוצע של החודשים שלפניו. חודש בלי
   פירוט אשראי לא בממוצע: כל הקניות בו הן סכום אחד בלי קטגוריה.
   מסתכם להוצאות השוטפות של החודש: מה שלא ברשימה נמצא ב"כל השאר". */
export function byCategory(flows, month, max = 6) {
  const f = flows.find(x => x.month === month), before = flows.filter(x => x.month < month && x.creditKnown !== false);
  if (!f) return { rows: [], months: 0 };
  const by = new Map(), at = k => by.get(k) || by.set(k, { cat: k, now: 0, avg: 0 }).get(k);
  f.runningRows.forEach(x => { at(catOf(x)).now += x.v; });
  before.forEach(b => b.runningRows.forEach(x => { at(catOf(x)).avg += x.v / before.length; }));
  const all = [...by.values()].map(g => ({ cat: g.cat, now: r2(g.now), avg: before.length ? r2(g.avg) : null })).sort((a, b) => b.now - a.now || b.avg - a.avg);
  const cut = all.length > max ? max - 1 : max, rest = all.slice(cut);
  const rows = all.slice(0, cut);
  if (rest.length) rows.push({ cat: OTHER, rest: true, now: sum(rest, x => x.now), avg: before.length ? sum(rest, x => x.avg) : null });
  return { rows, months: before.length };
}

/* netUsd = שווי התיק אחרי החוב, rate = שער הדולר. בלי אחד מהם — null, לא 0. */
export function assets({ netUsd, rate, pots, today }) {
  const g = fundGroups(pots.filter(p => !p.voided), today), of = l => sum(l, p => Number(p.balance) || 0);
  const portfolio = netUsd !== null && rate ? r2(netUsd * rate) : null;
  const funds = g.liquid.map(p => ({ id: p.id, name: p.name, value: Number(p.balance) || 0 })).filter(p => p.value);
  return { portfolio, funds, liquid: portfolio === null ? null : r2(portfolio + of(g.liquid)), pension: g.pension.length ? of(g.pension) : null, later: g.later.length ? of(g.later) : null };
}

/* נקודה לשבוע (האחרונה בכל שבוע) ל-12 החודשים האחרונים. */
export function yearLine(points) {
  if (!points.length) return [];
  const last = points[points.length - 1].time, from = `${Number(last.slice(0, 4)) - 1}${last.slice(4)}`;
  const week = t => Math.floor((Date.parse(t) / 86400000 + 4) / 7), cut = points.filter(p => p.time >= from);
  return cut.filter((p, i) => i === 0 || i === cut.length - 1 || week(cut[i + 1].time) !== week(p.time));
}
