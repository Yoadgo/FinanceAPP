/* ================================================================
   JOURNAL PARTS — החלקים שמציגים טרייד מהיומן: התיעוד, הפעולות והסמל.
   משותף למסך היומן ולכרטיס הנייר. טקסט = textContent בלבד.
   ================================================================ */
import { h, num } from '../../ui/dom.js';
import { toast } from '../../ui/toast.js';
import { usd, qty as fq, day, todayIso } from '../../core/format.js';
import { logoUrl } from '../../core/companies.js';
import { LEVEL_TYPES, LEVEL_ROLES, BY_PLAN, SOURCES } from '../../engines/journalTrades.js';
import { MISSING } from '../../engines/journalView.js';
import { picture, removeEvents } from './journalData.js';

const px = v => num(usd(v, { digits: 2 }));
export const symLogo = sym => { const url = logoUrl(sym); return h('span', { class: 'st-logo', 'aria-hidden': 'true' }, url ? h('img', { src: url, alt: '' }) : sym.slice(0, 4)); };
/* יום קצר; שנה רק כשהיא לא השנה הנוכחית */
export const shortDay = d => `${Number(d.slice(8, 10))}.${Number(d.slice(5, 7))}${d.slice(0, 4) === todayIso().slice(0, 4) ? '' : `.${d.slice(2, 4)}`}`;
export const missingText = t => (t.missing.length === 4 ? 'הכול' : t.missing.map(k => MISSING[k]).join(', '));
/* { min, max, sure } → סכום אחד, או טווח כשסדר הקניות באותו יום לא ידוע */
export const rangeText = (r, f) => (!r ? 'לא ידוע' : r.sure || f(r.min) === f(r.max) ? f(r.max) : `${f(r.min)}–${f(r.max)}`);

/* בטבלה הצרה: אמצע הטווח, מסומן בקירוב. הטווח עצמו בטרייד שנבחר */
export const about = (r, f) => (!r ? null : r.sure ? num(f(r.max)) : ['בערך ', num(f((r.min + r.max) / 2))]);

/* מחיקה בשתי לחיצות. האירוע נשאר במסד כמבוטל */
export function removeBtn(events, accounts, onDone, label = 'מחיקה') {
  const b = h('button', { type: 'button', class: 'btn sm ghost' }, label);
  let armed = false;
  b.addEventListener('click', async () => {
    if (!armed) { armed = true; b.textContent = 'בטוח?'; setTimeout(() => { armed = false; b.textContent = label; }, 4000); return; }
    b.disabled = true;
    try { await removeEvents(events, accounts); toast('נמחק מהיומן'); onDone(); } catch (e) { b.disabled = false; toast(`המחיקה נכשלה: ${e.message || e}`); }
  });
  return b;
}

export function actionsList(t) {
  return t.actions.length ? h('ol', { class: 'jr-acts' }, t.actions.map((q, k) => h('li', null, t.actions.length > 1 ? h('b', null, k + 1) : null, h('span', null, q.side === 'buy' ? (k ? 'הגדלה' : 'קנייה') : q.held ? 'מכירה חלקית' : 'מכירה'), num(fq(q.qty)), h('span', null, 'ב-', px(q.price)),
    h('small', null, day(q.date), q.held ? [', נשארו ', num(fq(q.held))] : ', נסגר')))) : null;
}

const RISK = { late: 'הסטופ הראשון נרשם אחרי הכניסה, ולכן הסיכון בכניסה לא ידוע.', none: 'נכנסת בלי סטופ, ולכן אין סיכון מוגדר.', above: 'הסטופ הראשון לא מתחת למחיר הקנייה.' };
function riskText({ risk, r, open, qty }) {
  if (!risk) return null;
  if (risk.state !== 'known') return RISK[risk.state] ? h('p', { class: 'none' }, RISK[risk.state]) : null;
  return h('p', null, 'הסיכון בכניסה ', px(risk.amount), r === null ? '.' : r > 0 ? [', והרווח ', num(`${r.toFixed(1)}`), ' פעמים הסיכון.'] : [', וההפסד ', num(`${Math.abs(r).toFixed(1)}`), ' פעמים הסיכון.'],
    open && risk.qty > qty + 1e-6 ? [' הסיכון חושב על ', num(fq(risk.qty)), ' מניות, ונשארו ', num(fq(qty)), '.'] : null);
}

/* מה שתועד. onChange — אחרי מחיקה */
export function docBlocks(t, onChange) {
  const { doc } = t, none = x => h('p', { class: 'none' }, x), sec = (title, ...kids) => h('div', { class: 'jr-sec' }, h('h3', null, title), kids);
  const src = e => (e.source !== 'manual' ? SOURCES[e.source] : null), fixed = e => (e.original ? 'תוקן' : null), side = (...x) => h('small', null, x.filter(Boolean).join(', '));
  return h('div', { class: 'jr-docs' },
    sec(t.active ? 'למה נכנסתי' : 'למה קניתי',
      t.active ? [doc.signal ? h('span', { class: 'ln' }, h('span', { class: 'chip accent' }, doc.signal)) : null, doc.why ? h('p', null, doc.why) : doc.signal ? null : none('עוד לא נכתב.')]
        : (() => { const w = t.events.filter(e => e.kind === 'buy' && e.why); return w.length ? w.map(e => h('p', null, `${day(e.date)}: ${e.why}`)) : none('עוד לא נכתב.'); })()),
    t.active || t.stops.length ? sec('סטופים', t.stops.length ? [...t.stops].reverse().map(e => h('div', { class: 'ln' }, e.stop.state === 'none' ? 'בלי סטופ' : px(e.stop.price), side(day(e.date), e.dateKind === 'seen' ? 'נראה בצילום' : src(e), fixed(e)), e.kind === 'stop' && e.why ? h('span', null, e.why) : null, e.kind === 'stop' ? removeBtn([e], t.accounts, onChange) : null)) : none('עוד לא נרשם.'), riskText(t)) : null,
    t.active || doc.levels.length ? sec('תמיכות והתנגדויות', doc.levels.length ? doc.levels.map(l => h('div', { class: 'ln' }, px(l.price), LEVEL_TYPES[l.type], l.role ? h('small', null, `ל${LEVEL_ROLES[l.role]}`) : null, l.note ? h('small', null, l.note) : null)) : none('עוד לא נרשמו.')) : null,
    t.active || doc.images.length ? sec('הצילום שלך', doc.images.length ? h('div', { class: 'jr-shots' }, doc.images.map(i => picture(i))) : none('עוד לא צורף.')) : null,
    doc.plan ? sec('מה אעשה כשארוויח', h('p', null, doc.plan)) : null,
    doc.exit ? sec('היציאה', h('div', { class: 'ln' }, doc.exit.exitReason ? h('span', { class: 'chip accent' }, doc.exit.exitReason) : null, doc.exit.byPlan ? h('span', null, `לפי התוכנית: ${BY_PLAN[doc.exit.byPlan]}`) : null), doc.exit.lesson ? h('p', null, doc.exit.lesson) : null) : null,
    t.active && doc.notes.length || !t.active && doc.notes.some(e => e.kind !== 'buy') ? sec('הערות', doc.notes.filter(e => t.active || e.kind !== 'buy').map(e => h('div', { class: 'ln' }, h('p', null, `${day(e.date)}: ${e.why || 'תמונה'}`), removeBtn([e], t.accounts, onChange)))) : null,
    t.claims.length ? sec('מה שרשמת ועוד לא בקובץ', t.claims.map(c => h('p', null, claimText(c)))) : null);
}

export function claimText({ event, status, waitingFor }) {
  const c = event.claim, where = waitingFor && waitingFor.length ? ` מחכה לקובץ של ${waitingFor.join(' או ')}.` : status === 'unmatched' ? ' הקבצים כבר מכסים את היום הזה, והעסקה לא נמצאת בהם.' : '';
  return `${c.side === 'buy' ? 'קנייה' : 'מכירה'} של ${fq(c.qty)} ${event.symbol}${c.price ? ` ב-${usd(c.price, { digits: 2 })}` : ''}, ${day(event.date)}.${where}`;
}
