/* ================================================================
   TRADE OUTLOOK — "מה עומד על הפרק" בטרייד פתוח. טהור. (יועד, 26.12.2026.)

   אם הסטופ יופעל = הרווח של הטרייד כשמה שעוד מוחזק נמכר במחיר הסטופ.
                    t.pnl כבר כולל את השווי לפי המחיר עכשיו, ולכן ההפרש הוא
                    כמות × (סטופ − מחיר). בלי עמלת היציאה, שעוד לא ידועה.
                    המחיר כבר מתחת לסטופ = אי אפשר למכור בסטופ, ומחשבים
                    לפי המחיר עכשיו.
   עד היעד        = מקו היעד הקרוב שמעל המחיר. באזור: הקצה הקרוב. בקו משופע:
                    ערכו ביום האחרון. ratio = המרחק ליעד ÷ המרחק לסטופ.
   טריידים קודמים = טריידים סגורים באותו נייר ובאותה קבוצת תיקים (טרייד הוא
                    לפי תיקים), שנסגרו עד תחילת הטרייד הזה.
   ================================================================ */
import { lineValues } from './levels.js';

/* המחיר שבו היעד "מתחיל" מול המחיר עכשיו. null = אין ערך (קו בלי ימים) */
function targetPrice(level, price, dates, start) {
  if (level.line) return lineValues(level.line, dates, start, '').last;
  if (level.to === undefined) return level.price;
  const lo = Math.min(level.price, level.to), hi = Math.max(level.price, level.to);
  return price < lo ? lo : hi;
}

function atStop(t) {
  const s = t.stop && t.stop.stop;
  if (!s) return { state: 'missing' };
  if (s.state !== 'set') return { state: 'none' };
  const profit = t.pnl + t.qty * (Math.min(s.price, t.price) - t.price);
  return { state: 'set', stop: s.price, profit, giveBack: t.pnl > 0 ? t.pnl - Math.max(0, profit) : 0, gap: s.price / t.price - 1, below: t.price <= s.price };
}

function toTarget(t, dates) {
  const all = t.doc.levels.filter(l => l.role === 'target').map(l => targetPrice(l, t.price, dates, t.start)).filter(p => p > 0);
  if (!all.length) return null;
  const above = all.filter(p => p > t.price).sort((a, b) => a - b);
  if (!above.length) return { reached: true, target: Math.max(...all) };
  const target = above[0], s = t.stop && t.stop.stop, risk = s && s.state === 'set' ? t.price - s.price : 0;
  return { reached: false, target, amount: t.qty * (target - t.price), gap: target / t.price - 1, ratio: risk > 0 ? (target - t.price) / risk : null };
}

function earlier(t, list) {
  const done = list.filter(x => x !== t && x.symbol === t.symbol && x.accounts[0] === t.accounts[0] && !x.pending && !x.open && x.pnl !== null && x.end <= t.start).sort((a, b) => a.end.localeCompare(b.end));
  const last = done[done.length - 1];
  return { n: done.length, wins: done.filter(x => x.pnl > 0).length, pnl: done.reduce((s, x) => s + x.pnl, 0), last: last ? { end: last.end, pnl: last.pnl } : null };
}

/* t — טרייד מ-journalView · list — כל השורות · dates — ימי המסחר של הנייר.
   null = לא טרייד פתוח עם מחיר, ואז לא מוצג כלום */
export function tradeOutlook(t, list, dates = []) {
  if (!t.open || t.pending || !t.active || !(t.price > 0) || !(t.qty > 0) || t.pnl === null) return null;
  return { stop: atStop(t), target: toTarget(t, dates), before: earlier(t, list) };
}
