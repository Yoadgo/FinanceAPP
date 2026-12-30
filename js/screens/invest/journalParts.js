/* ================================================================
   JOURNAL PARTS — החלקים שמציגים טרייד מהיומן: התיעוד, הפעולות והסמל.
   משותף למסך היומן ולכרטיס הנייר. טקסט = textContent בלבד.
   ================================================================ */
import { h, num } from '../../ui/dom.js';
import { toast } from '../../ui/toast.js';
import { usd, pct, qty as fq, day, todayIso } from '../../core/format.js';
import { logoUrl } from '../../core/companies.js';
import { LEVEL_TYPES, LEVEL_ROLES, BY_PLAN, SOURCES } from '../../engines/journalTrades.js';
import { shapeName } from '../../engines/levels.js';
import { MISSING, formEvents, entryFacts } from '../../engines/journalView.js';
import { picture, removeEvents, saveEvents, voidEvents, valuesOf } from './journalData.js';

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
export function removeBtn(events, accounts, onDone, label = 'מחיקה', aria = null) {
  const b = h('button', { type: 'button', class: `btn sm ghost${label === '✕' ? ' ic' : ''}`, 'aria-label': aria, title: aria }, label);
  let armed = false;
  b.addEventListener('click', async () => {
    if (!armed) { armed = true; b.textContent = 'בטוח?'; setTimeout(() => { armed = false; b.textContent = label; }, 4000); return; }
    b.disabled = true;
    try { await removeEvents(events, accounts); toast('נמחק מהיומן'); onDone(); } catch (e) { b.disabled = false; toast(`המחיקה נכשלה: ${e.message || e}`); }
  });
  return b;
}

/* הערה שנכתבת ומתוקנת במקום, בלי לפתוח את הטופס. mode, fields — מה שהולך ל-formEvents.
   הנוסח הקודם נשאר במסד, כי כל תיקון הוא אירוע חדש. */
export function inlineNote({ t, mode, value, fields, entries, onChange, add, label }) {
  const box = h('div', { class: 'jr-note' });
  const read = () => box.replaceChildren(...(value ? [h('span', null, value), h('button', { type: 'button', class: 'btn sm ghost ic', 'aria-label': `עריכה: ${label}`, title: 'עריכה', onclick: write }, '✎')] : [h('button', { type: 'button', class: `btn sm ghost${add === '✎' ? ' ic' : ''}`, 'aria-label': label, title: add === '✎' ? 'להוסיף הערה' : null, onclick: write }, add)]));
  function write() {
    /* שמירה מציירת את המסך מחדש, ולכן פותחים הערה אחת בכל פעם */
    const other = document.querySelector('.jr-note textarea');
    if (other) { other.focus(); toast('קודם לשמור או לבטל את ההערה הפתוחה'); return; }
    const el = h('textarea', { rows: '2', maxlength: '4000', 'aria-label': label }), ok = h('button', { type: 'button', class: 'btn sm primary' }, 'שמירה');
    el.value = value;
    const save = async () => {
      if (ok.disabled) return;
      if (el.value.trim() === value.trim()) { read(); return; }
      const R = formEvents(t, mode, fields(el.value), entries);
      if (R.problems.length) { toast(R.problems.join('. ')); return; }
      ok.disabled = true; ok.textContent = 'שומר…';
      try { if (R.events.length) await saveEvents(R.events); await voidEvents(R.voids); } catch (e) { ok.disabled = false; ok.textContent = 'שמירה'; toast(`לא נשמר: ${e.message || e}`, { ms: 12000 }); return; }
      toast('נשמר ביומן'); value = el.value.trim(); await onChange(); read();
    };
    ok.addEventListener('click', save);
    el.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); read(); } if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) save(); });
    box.replaceChildren(el, h('span', { class: 'jr-in-b' }, ok, h('button', { type: 'button', class: 'btn sm ghost', onclick: read }, 'ביטול')));
    el.focus();
  }
  read();
  return box;
}
/* מחיר, אזור או קו, במילים */
export function levelText(l) {
  const s = shapeName(l), p = v => usd(v, { digits: 2 });
  if (s === 'אזור') return `אזור ${p(Math.min(l.price, l.to))} עד ${p(Math.max(l.price, l.to))}`;
  if (!s) return p(l.price);
  const v = valuesOf(l);
  return v ? [s, v.entry && `${p(v.entry)} ביום הכניסה`, v.last && `${p(v.last)} ${v.open ? 'היום' : 'ביום היציאה'}`].filter(Boolean).join(', ') : s;
}
export const levelLine = l => [LEVEL_TYPES[l.type], ' ', h('b', { class: 'jr-lt' }, levelText(l)), l.role ? h('small', null, ` ל${LEVEL_ROLES[l.role]}`) : null, l.note ? `: ${l.note}` : null];

const RISK = { late: 'הסטופ הראשון נרשם אחרי הכניסה, ולכן הסיכון בכניסה לא ידוע.', none: 'נכנסת בלי סטופ, ולכן אין סיכון מוגדר.', above: 'הסטופ הראשון לא מתחת למחיר הקנייה.' };
function riskText({ risk, r, open, qty }) {
  if (!risk) return null;
  if (risk.state !== 'known') return RISK[risk.state] ? h('p', { class: 'none' }, RISK[risk.state]) : null;
  return h('p', null, 'הסיכון בכניסה ', px(risk.amount), r === null ? '.' : r > 0 ? [', והרווח ', num(`${r.toFixed(1)}`), ' פעמים הסיכון.'] : [', וההפסד ', num(`${Math.abs(r).toFixed(1)}`), ' פעמים הסיכון.'],
    open && risk.qty > qty + 1e-6 ? [' הסיכון חושב על ', num(fq(risk.qty)), ' מניות, ונשארו ', num(fq(qty)), '.'] : null);
}

/* מה שתועד. onChange — אחרי מחיקה או הערה · entries — אוסף journal, לתיקון */
export function docBlocks(t, onChange, entries) {
  const note = (mode, value, fields, add, label) => inlineNote({ t, mode, value: value || '', fields, entries, onChange, add, label });
  const { doc } = t, none = x => h('p', { class: 'none' }, x), sec = (title, ...kids) => h('div', { class: 'jr-sec' }, h('h3', null, title), kids);
  const src = e => (e.source !== 'manual' ? SOURCES[e.source] : null), side = (...x) => h('small', null, x.filter(Boolean).join(', '));
  /* פעולת הכניסה לחוד: מה שקרה בפועל, מול הרמה שעליה בניתי */
  const entry = () => {
    const F = entryFacts(t), l = F && F.level, gap = l && pct(Math.abs(l.gap) * 100, { sign: false });
    return sec('פעולת הכניסה',
      F ? h('div', { class: 'ln' }, px(F.price), side(F.qty ? `${fq(F.qty)} מניות` : null, `ב-${day(t.start)}`)) : null,
      F && ((doc.entryPrice && Math.abs(doc.entryPrice - F.price) >= 0.005) || (doc.entryQty && F.qty && Math.abs(doc.entryQty - F.qty) > 1e-4)) ? h('p', { class: 'small muted' }, 'אתה רשמת: ', doc.entryQty ? `${fq(doc.entryQty)} מניות ` : '', doc.entryPrice ? ['ב-', px(doc.entryPrice)] : null) : null,
      l ? h('p', { class: 'small muted' }, l.gap === 0 ? 'על ' : [num(gap), l.gap > 0 ? ' מעל ' : ' מתחת ל'], `${l.gap === 0 ? '' : 'ה'}${LEVEL_TYPES[l.type]} `, px(l.price)) : null,
      doc.how ? h('span', { class: 'ln' }, h('span', { class: 'chip accent' }, doc.how)) : null, doc.howNote ? h('p', null, doc.howNote) : doc.how ? null : none('עוד לא נכתב איך נכנסתי.'));
  };
  /* המחיר שנרשם ביד מוצג רק כשהוא שונה ממה שבקובץ */
  const why = () => sec(t.active ? 'למה נכנסתי' : 'למה קניתי',
    t.active ? [doc.signal ? h('span', { class: 'ln' }, h('span', { class: 'chip accent' }, doc.signal)) : null, doc.why ? h('p', null, doc.why) : doc.signal ? null : none('עוד לא נכתב.')]
      : (() => { const w = t.events.filter(e => e.kind === 'buy' && e.why); return w.length ? w.map(e => h('p', null, `${day(e.date)}: ${e.why}`)) : none('עוד לא נכתב.'); })());
  const stops = () => (t.active || t.stops.length ? sec(t.open ? 'הסטופ עכשיו' : 'הסטופ האחרון', t.stops.length ? t.stops.slice(-1).map(e => h('div', { class: 'ln' }, e.stop.state === 'none' ? 'בלי סטופ' : px(e.stop.price), side(`מ-${day(e.date)}`, e.dateKind === 'seen' ? null : src(e), t.stops.length === 2 ? 'ועוד אחד בהיסטוריה' : t.stops.length > 2 ? `ועוד ${t.stops.length - 1} בהיסטוריה` : null), e.kind === 'stop' ? removeBtn([e], t.accounts, onChange, '✕', `מחיקת הסטופ מ-${day(e.date)}`) : null, e.kind === 'stop' ? note('row', e.why, x => ({ row: { event: e, kind: 'stop', date: e.date }, why: x }), '✎', `למה הסטופ מ-${day(e.date)}`) : null)) : none('עוד לא נרשם.'), riskText(t)) : null);
  /* ההערה של קו צמודה אליו, בתוך אותה מסגרת */
  const lines = () => (t.active || doc.levels.length ? sec('תמיכות והתנגדויות', doc.levels.length ? doc.levels.map(l => h('div', { class: 'ln jr-level' }, LEVEL_TYPES[l.type], h('b', { class: 'jr-lt' }, levelText(l)), l.role ? h('small', null, `ל${LEVEL_ROLES[l.role]}`) : null, note('level', l.note, x => ({ level: l, note: x }), '✎', `הערה על הקו ${usd(l.price, { digits: 2 })}`))) : none('עוד לא נרשמו.')) : null);
  const shots = () => (t.active || doc.images.length ? sec('הצילום שלך', doc.images.length ? h('div', { class: 'jr-shots' }, doc.images.map(i => picture(i))) : none('עוד לא צורף.')) : null);
  const exit = () => (doc.exit ? sec('היציאה', h('div', { class: 'ln' }, doc.exit.exitReason ? h('span', { class: 'chip accent' }, doc.exit.exitReason) : null, doc.exit.byPlan ? h('span', null, `לפי התוכנית: ${BY_PLAN[doc.exit.byPlan]}`) : null), doc.exit.lesson ? h('p', null, doc.exit.lesson) : null, doc.exit.why ? h('p', null, doc.exit.why) : null) : null);
  const plan = () => (doc.plan ? sec('מה אעשה כשארוויח', h('p', null, doc.plan)) : null);
  const notes = () => { const list = doc.notes.filter(e => (t.active || e.kind !== 'buy') && (e.why || e.signal || e.planProfit || !(e.levels || []).length)); return list.length ? sec('הערות', list.map(e => h('div', { class: 'ln' }, h('p', null, `${day(e.date)}: ${[e.signal, e.why, e.planProfit].filter(Boolean).join('. ') || 'תמונה'}`), e.kind === 'note' ? removeBtn([e], t.accounts, onChange) : null))) : null; };
  const claims = () => (t.claims.length ? sec('מה שרשמת ועוד לא בקובץ', t.claims.map(c => h('p', null, claimText(c)))) : null);
  /* פתוח: מה שקובע עכשיו למעלה (סטופ וקווים). סגור: איך זה נגמר ומה למדתי */
  const head = t.open ? [stops(), lines()] : [exit(), stops(), lines()];
  return h('div', { class: 'jr-docs' }, head, t.active && !t.pending ? entry() : null, why(), plan(), shots(), t.open ? exit() : null, notes(), claims());
}

export function claimText({ event, status, waitingFor }) {
  const c = event.claim, where = waitingFor && waitingFor.length ? ` מחכה לקובץ של ${waitingFor.join(' או ')}.` : status === 'unmatched' ? ' הקבצים כבר מכסים את היום הזה, והעסקה לא נמצאת בהם.' : '';
  return `${c.side === 'buy' ? 'קנייה' : 'מכירה'} של ${fq(c.qty)} ${event.symbol}${c.price ? ` ב-${usd(c.price, { digits: 2 })}` : ''}, ${day(event.date)}.${where}`;
}
