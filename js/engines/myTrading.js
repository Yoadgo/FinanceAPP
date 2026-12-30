/* ================================================================
   MY TRADING — "איך אני סוחר?": כל הטריידים הסגורים של המסחר האקטיבי יחד.
   טהור. (מהתפיסה של 26.12.2026, על המדדים של תחקיר 2026.)

   הקלט הוא השורות של journalView: טרייד = מסחר בנייר באותם תיקים, מ-0 מניות
   עד 0. שום רווח לא מחושב כאן מחדש: pnl (אחרי עמלות), bench (המדד על אותו
   כסף, אותם ימים), size.max ו-peak מגיעים מהמנוע של היומן.

   הטווח לפי יום הכניסה: טרייד שנפתח לפני הטווח הוא החלטה מתקופה אחרת, ורווח
   של החזקה ישנה היה מעוות את התמונה. טרייד פתוח לא נספר.
   ================================================================ */
import { weekdaysBetween, RULES } from './tradeRules.js';

export const RANGES = [['year', 'השנה'], ['q', '3 חודשים'], ['all', 'הכול']];
/* last — היום האחרון שיש, כמחרוזת */
export function rangeFrom(range, last) {
  if (range === 'all' || !last) return '';
  if (range === 'year') return `${last.slice(0, 4)}-01-01`;
  const d = new Date(`${last}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - 3);
  return d.toISOString().slice(0, 10);
}

export const ownerOf = group => String(group[0] || '').split('-').pop();

export const DURATIONS = [['day', 'באותו יום', 0], ['week', 'עד שבוע', 5], ['month', 'שבוע עד חודש', 21], ['long', 'יותר מחודש', Infinity]];
export const SIZES = [['s', 'עד $5K', RULES.minSize], ['m', '$5K עד $10K', 10000], ['l', '$10K עד $20K', 20000], ['xl', 'מעל $20K', Infinity]];

const sum = (list, f) => list.reduce((s, t) => s + f(t), 0);
export function totalsOf(list) {
  const win = list.filter(t => t.pnl > 0), loss = list.filter(t => t.pnl <= 0), measured = list.filter(t => t.bench !== null && t.bench !== undefined);
  return {
    n: list.length, wins: win.length, pnl: sum(list, t => t.pnl),
    avgWin: win.length ? sum(win, t => t.pnl) / win.length : null, avgLoss: loss.length ? sum(loss, t => t.pnl) / loss.length : null,
    /* המדד רק כשהוא ידוע לכל הטריידים: סכום חלקי מול רווח מלא מטעה */
    bench: list.length && measured.length === list.length ? sum(list, t => t.bench) : null, benchMissing: list.length - measured.length,
  };
}
const row = (id, label, list) => ({ id, label, list, ...totalsOf(list) });

/* איך גדל הטרייד אחרי יום הכניסה: קנייה נוספת מתחת למחיר הממוצע של מה שמוחזק = בהפסד */
export function addKind(t) {
  let held = 0, cost = 0, kind = 'none';
  (t.actions || []).forEach(a => {
    if (a.side === 'buy') {
      if (a.date > t.start && held > 0) { if (a.price < cost / held) kind = 'loss'; else if (kind === 'none') kind = 'gain'; }
      held += a.qty; cost += a.qty * a.price;
    } else if (held > 0) { const left = Math.max(0, held - a.qty); cost *= left / held; held = left; }
  });
  return kind;
}
export const ADDS = [['none', 'בלי הגדלה'], ['gain', 'הוספתי רק ברווח'], ['loss', 'הוספתי גם בהפסד']];
export const TOP = 5;

/* יום שני של אותו שבוע */
const monday = date => { const d = new Date(`${date}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10); };
function weeksOf(list) {
  if (!list.length) return [];
  const by = {};
  list.forEach(t => { const w = monday(t.start), g = (by[w] = by[w] || { week: w, day: 0, longer: 0 }); g[t.end === t.start && !t.open ? 'day' : 'longer'] += 1; });
  const all = Object.keys(by).sort(), out = [];
  for (let w = all[0]; w <= all[all.length - 1];) {
    out.push(by[w] || { week: w, day: 0, longer: 0 });
    const d = new Date(`${w}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 7); w = d.toISOString().slice(0, 10);
  }
  return out;
}
/* רווח מצטבר לפי יום היציאה. המדד רק כשהוא ידוע לכל הטריידים */
function curveOf(list) {
  const known = list.every(t => t.bench !== null && t.bench !== undefined), by = {};
  list.forEach(t => { const g = (by[t.end] = by[t.end] || { pnl: 0, bench: 0 }); g.pnl += t.pnl; g.bench += known ? t.bench : 0; });
  let pnl = 0, bench = 0;
  return Object.keys(by).sort().map(date => { pnl += by[date].pnl; bench += by[date].bench; return { date, pnl, bench: known ? bench : null }; });
}

/* from — מיום כניסה · owner — ownerOf של קבוצת התיקים, או 'all' */
export function myTrading(rows, { from = '', owner = 'all' } = {}) {
  const all = rows.filter(t => t.active && !t.pending && (owner === 'all' || ownerOf(t.accounts) === owner));
  const closed = all.filter(t => !t.open && t.pnl !== null && t.start >= from).sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end));

  /* משך לפי ימי מסחר (שני עד שישי) מהכניסה ליציאה */
  const spent = t => weekdaysBetween(t.start, t.end);
  const durations = DURATIONS.map(([id, label, max], i) => row(id, label, closed.filter(t => { const d = spent(t); return d <= max && (!i || d > DURATIONS[i - 1][2]); })));

  const sized = closed.filter(t => t.size && t.size.max > 0);
  const sizes = SIZES.map(([id, label, max], i) => row(id, label, sized.filter(t => t.size.max < max && (!i || t.size.max >= SIZES[i - 1][2]))));

  /* חזרה מהירה: הטרייד הקודם באותו נייר ובאותם תיקים נסגר פחות מ-cooldown ימים לפני
     הכניסה. נבדק מול כל הטריידים, גם מלפני הטווח */
  const quick = t => all.some(x => x !== t && !x.open && x.symbol === t.symbol && x.accounts[0] === t.accounts[0] && x.start < t.start && x.end <= t.start && weekdaysBetween(x.end, t.start) < RULES.cooldown);
  const reached = sized.filter(t => t.peak !== null && t.peak !== undefined && t.peak / t.size.max >= RULES.protectAt);
  const habit = (id, label, list, of) => ({ ...row(id, label, list), of });
  const habits = [
    habit('quick', `חזרה לאותה מניה תוך ${RULES.cooldown} ימי מסחר`, closed.filter(quick), closed.length),
    habit('gaveBack', `היה ברווח של ${Math.round(RULES.protectAt * 100)}% ונסגר בלי רווח`, reached.filter(t => t.pnl <= 0), reached.length),
  ];

  const by = {};
  closed.forEach(t => (by[t.start.slice(0, 7)] = by[t.start.slice(0, 7)] || []).push(t));
  const months = Object.keys(by).sort().map(m => row(m, m, by[m]));

  const ranked = [...closed].sort((a, b) => b.pnl - a.pnl), top = ranked.slice(0, TOP).filter(t => t.pnl > 0);
  const best = { list: top, sum: sum(top, t => t.pnl), rest: sum(closed, t => t.pnl) - sum(top, t => t.pnl) };
  /* הגיעו לרווח של protectAt: השיא מול מה שנשאר */
  const peaks = [...reached].sort((a, b) => b.peak - a.peak);
  const longer = closed.filter(t => t.end > t.start);
  const adds = ADDS.map(([id, label]) => row(id, label, longer.filter(t => addKind(t) === id)));

  return { closed, total: totalsOf(closed), months, durations, sizes, unsized: closed.length - sized.length, habits, open: all.filter(t => t.open).length,
    curve: curveOf(closed), ranked, best, peaks, adds, weeks: weeksOf(all.filter(t => t.start >= from)) };
}
