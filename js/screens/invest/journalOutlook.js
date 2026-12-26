/* "מה עומד על הפרק" — שלושה מספרים לטרייד פתוח, מעל הגרף. החישוב: engines/tradeOutlook.js. */
import { h, num } from '../../ui/dom.js';
import { explain } from '../../ui/explain.js';
import { usd, pct, dirClass } from '../../core/format.js';
import { shortDay } from './journalParts.js';

const money = v => usd(v, { sign: true, digits: 0 }), dist = v => pct(Math.abs(v) * 100, { sign: false }), price = v => usd(v, { digits: 2 });
const cell = (title, info, ...body) => h('div', null, h('small', { class: 't' }, title, ' ', explain(title, info)), ...body);
const value = v => h('b', { class: `num ${dirClass(v)}` }, money(v));
const note = (...x) => h('small', null, ...x);
const none = x => h('b', { class: 'none' }, x);

function stopCell(s) {
  return cell('אם הסטופ יופעל', 'כמה הטרייד ירוויח או יפסיד אם מה שעוד מוחזק יימכר במחיר הסטופ (אם המחיר כבר מתחתיו, לפי המחיר עכשיו). בלי עמלת המכירה.',
    s.state === 'missing' ? none('אין סטופ רשום') : s.state === 'none' ? none('בלי סטופ, בכוונה') : [value(s.profit),
      note(s.below ? 'המחיר כבר מתחת לסטופ' : [s.giveBack > 0 ? (s.profit > 0 ? ['מחזיר ', num(usd(s.giveBack, { digits: 0 })), ' מהרווח, '] : 'כל הרווח הנוכחי חוזר, ') : null, 'סטופ ', num(dist(s.gap)), ' מתחת למחיר'])]);
}

function targetCell(g) {
  if (!g) return null;
  return cell('עד היעד', 'כמה עוד אפשר להרוויח מהמחיר עכשיו עד קו היעד הקרוב. היחס הוא המרחק ליעד חלקי המרחק לסטופ.',
    g.reached ? none(['המחיר כבר מעל היעד ', num(price(g.target))]) : [value(g.amount),
      note('עוד ', num(dist(g.gap)), ' עד ', num(price(g.target)), g.ratio === null ? null : [', פי ', num(g.ratio.toFixed(1)), ' מהסיכון'])]);
}

function beforeCell(t, b) {
  return cell(`טריידים קודמים ב-${t.symbol}`, 'הטריידים הסגורים במניה באותם תיקים, שנסגרו עד תחילת הטרייד הזה. המספר הגדול הוא הרווח של כולם יחד.',
    !b.n ? none('זה הטרייד הראשון') : [value(b.pnl), note(b.n === 1 ? (b.wins ? 'טרייד אחד, ברווח' : 'טרייד אחד, בלי רווח') : [num(b.n), ' טריידים, מהם ', num(b.wins), ' ברווח'], ', האחרון ', num(money(b.last.pnl)), ' ב-', num(shortDay(b.last.end)))]);
}

export function outlookStrip(t, o) {
  if (!o) return null;
  return h('div', { class: 'jr-out', 'aria-label': 'מה עומד על הפרק' }, stopCell(o.stop), targetCell(o.target), beforeCell(t, o.before));
}
