/* ================================================================
   JOURNAL ACTIONS — ההיסטוריה של טרייד אחד, לפי תאריך: קניות ומכירות מהקובץ,
   ומהיומן כל קביעה ושינוי של סטופ, הערות והסיבה לכל פעולה. (יועד, 26.12.2026.)
   לחיצה על "למה" כותבת או מתקנת הערה בשורה עצמה. משותף ליומן ולכרטיס הנייר.
   השורות: engines/journalView.js, actionRows.
   ================================================================ */
import { h, num } from '../../ui/dom.js';
import { usd, qty as fq, day } from '../../core/format.js';
import { SOURCES } from '../../engines/journalTrades.js';
import { actionRows } from '../../engines/journalView.js';
import { picture } from './journalData.js';
import { inlineNote, levelLine, shortDay } from './journalParts.js';

const TYPES = { buy: 'קנייה', add: 'הגדלה', part: 'מכירה חלקית', sell: 'מכירה', set: 'סטופ נקבע', up: 'הסטופ הועלה', down: 'הסטופ הורד', off: 'הסטופ בוטל', none: 'בלי סטופ', keep: 'הסטופ נשאר', note: 'הערה', ta: 'ניתוח טכני', in: 'פרטי כניסה', out: 'פרטי יציאה' };
const px = v => num(usd(v, { digits: 2 }));

/* last — רק השורות האחרונות, מהחדשה לישנה (0 = הכול, לפי הסדר) */
export function actionsTable(t, { entries, onChange, last = 0 }) {
  const all = actionRows(t), rows = last ? all.slice(-last).reverse() : all;   // האחרונות: החדשה למעלה
  return h('div', { class: 'ja-box' }, h('table', { class: 'dense ja' },
    h('thead', null, h('tr', null, ['תאריך', 'פעולה', 'פרטים', 'למה'].map(x => h('th', { scope: 'col' }, x)))),
    h('tbody', null, rows.map(r => row(t, r, entries, onChange)))));
}

function row(t, r, entries, onChange) {
  const e = r.event, images = [...new Set(r.doc.flatMap(x => x.images || []))], shots = h('div', { class: 'jr-shots', hidden: true });
  const sub = [r.held && (t.open || r.kind === 'sell') ? `נשארו ${fq(r.held)}` : r.kind === 'sell' && !r.claimed && r.qty ? 'הטרייד נסגר' : '', r.claimed ? 'נרשם ביד' : '', r.kind === 'stop' && e.dateKind === 'seen' ? '' : e && !r.held && !r.price && e.source !== 'manual' ? SOURCES[e.source] : '', r.seen && r.seen.length ? `גם ב-${r.seen.map(shortDay).join(', ')}` : ''].filter(Boolean).join(', ');
  const show = h('button', { type: 'button', class: 'btn sm ghost', 'aria-expanded': 'false', onclick: () => { shots.hidden = !shots.hidden; show.setAttribute('aria-expanded', String(!shots.hidden)); if (!shots.childElementCount) shots.append(...images.map(i => picture(i))); } }, images.length === 1 ? 'תמונה' : `${images.length} תמונות`);
  /* פרטי הכניסה כתובים פעם אחת, ב"המצב הנוכחי": כאן רק מה קרה, ומה שנכתב על הפעולה */
  const isEntry = t.active && !!t.doc.entry && !!e && e.id === t.doc.entry.id && r.kind === 'buy';
  const said = [...r.doc.map(x => x.exitReason), ...r.more, ...r.doc.flatMap(x => x.removed || []).map(l => ['הורד: ', levelLine(l)])].filter(Boolean);
  /* הרמות כבר כתובות ב"המצב הנוכחי", ולכן בשורה רק המספר שלהן, והפירוט בלחיצה */
  const levels = r.doc.flatMap(x => x.levels || []), list = levels.length ? h('div', { class: 'ja-levels', hidden: true }, levels.map(l => h('div', { class: 'ja-l' }, levelLine(l)))) : null;
  const more = list ? h('button', { type: 'button', class: 'btn sm ghost', 'aria-expanded': 'false', onclick: () => { list.hidden = !list.hidden; more.setAttribute('aria-expanded', String(!list.hidden)); } }, levels.length === 1 ? 'רמה אחת' : `${levels.length} רמות`) : null;
  return h('tr', null,
    h('td', { class: 'ja-d' }, num(shortDay(r.date))),
    h('td', { class: 'ja-a' }, h('b', null, TYPES[r.type]), sub ? h('small', null, sub) : null),
    h('td', { class: 'ja-p' }, r.kind === 'stop' ? [r.stop ? px(r.stop) : r.type === 'keep' ? '—' : 'אין', r.was && r.type !== 'keep' ? h('small', null, 'במקום ', px(r.was)) : null]
      : [r.qty ? num(fq(r.qty)) : null, r.qty && r.price ? ' × ' : null, r.price ? px(r.price) : null]),
    h('td', { class: 'ja-w' }, h('div', { class: 'ja-wb' }, said.map(x => h('div', null, x)),
      isEntry ? null : r.editable ? inlineNote({ t, mode: 'row', value: r.why, fields: why => ({ row: r, why }), entries, onChange, add: r.kind === 'note' ? '+ הערה' : '+ למה', label: `הערה על ${TYPES[r.type]} מ-${day(r.date)}` }) : h('small', null, 'נרשם עם פרטי הכניסה'),
      images.length ? show : null, more, images.length ? shots : null, list)));
}
