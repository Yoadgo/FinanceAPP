/* ================================================================
   STOCK THESIS — התזה והיומן של נייר, בתחתית כרטיס הנייר. שמירה
   מוסיפה רשומה ליומן, והקודמת נשארת בו. טקסט = textContent בלבד.
   ================================================================ */
import { h, num } from '../../ui/dom.js';
import { chip } from '../../ui/components.js';
import { explain } from '../../ui/explain.js';
import { toast } from '../../ui/toast.js';
import { usd, pct, day, todayIso } from '../../core/format.js';
import { session } from '../../core/auth.js';
import * as store from '../../core/store.js';
import { KINDS, normalizeEntry, entriesFor, targetGap } from '../../engines/journal.js';

/* מה שהוקלד ולא נשמר, לנייר שמוצג: לא נמחק כשעוברים בין התצוגות */
let draft = {};
export const clearDraft = () => { draft = {}; };

export function thesisPanel(X) {
  const { sym, thesis, data, redraw } = X, editing = !thesis || draft.edit;
  const others = entriesFor(sym, data.entries).filter(e => !thesis || e.id !== thesis.id);
  return h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h2', null, 'התזה והלקחים שלי', explain('התזה והלקחים שלי', 'למה הנייר הזה מעניין אותי, לאיזה מחיר אני מכוון, ומה יגרום לי לצאת. כל גרסה ששומרים נשארת ביומן עם תאריך.')),
      thesis ? h('button', { type: 'button', class: 'btn sm', onclick: () => { draft = { edit: !editing, more: draft.more }; redraw(); } }, editing ? 'ביטול' : 'עדכון') : null),
    h('div', { class: 'panel-b' }, editing ? form(X) : read(X),
      h('details', { class: 'fold', open: draft.more ? true : null, ontoggle: e => { draft.more = e.currentTarget.open; } }, h('summary', null, others.length ? `עוד מהיומן · ${others.length}` : 'הוספת עדכון או לקח'), noteForm(X), others.map(e => item(X, e)))));
}

function read({ thesis, price }) {
  const gap = price ? targetGap(price, thesis.target) : null;
  return h('div', { class: 'st-thesis' }, h('p', { class: 'journal-text' }, thesis.text),
    h('small', null, thesis.target ? ['יעד ', num(usd(thesis.target, { digits: 2 })), gap === null ? '' : gap > 0 ? [', עוד ', num(pct(gap * 100, { sign: false }))] : ', הושג', '. '] : '', thesis.exit ? `אצא אם: ${thesis.exit}` : ''),
    h('small', { class: 'muted' }, `${day(thesis.date)}, ${session.nameOf(thesis.createdBy)}`));
}

function form(X) {
  const { price, thesis } = X, was = { text: thesis ? thesis.text : '', target: thesis && thesis.target ? String(thesis.target) : '', exit: thesis ? thesis.exit || '' : '' };
  const field = (k, el) => { el.value = draft[k] ?? was[k]; el.addEventListener('input', () => { draft[k] = el.value; sync(); }); return el; };
  const text = field('text', h('textarea', { rows: '2', maxlength: '4000', placeholder: 'למה הנייר מעניין אותי', 'aria-label': 'למה הנייר מעניין אותי' })), target = field('target', h('input', { type: 'number', step: '0.01', min: '0', placeholder: price ? `עכשיו ${price.toFixed(2)}` : '' })), exit = field('exit', h('input', { type: 'text', maxlength: '500', placeholder: 'למשל: סגירה מתחת לתמיכה' }));
  const save = h('button', { type: 'submit', class: 'btn primary sm' }, 'שמירה');
  const sync = () => { save.disabled = !text.value.trim() || (text.value === was.text && target.value === was.target && exit.value === was.exit); };
  sync();
  const f = h('form', { class: 'st-form' }, text, h('div', { class: 'st-two' }, h('label', null, 'מחיר יעד, בדולרים', target), h('label', null, 'מה יגרום לי לצאת', exit), save));
  f.addEventListener('submit', async e => { e.preventDefault(); save.disabled = true; if (!await saveEntry(X, { kind: 'thesis', text: text.value, target: target.value, exit: exit.value })) save.disabled = false; });
  return f;
}

async function saveEntry({ sym, reload }, input) {
  const { entry, problems } = normalizeEntry({ symbol: sym, date: todayIso(), ...input });
  if (problems.length) { toast(problems.join(', ')); return false; }
  try {
    await store.put('journal', `j-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`, entry);
    draft = { more: draft.more }; toast('נשמר ביומן'); reload();
    return true;
  } catch (err) { toast(`השמירה נכשלה: ${err.message || err}`, { ms: 12000 }); return false; }
}

function noteForm(X) {
  const kind = h('select', { class: 'btn sm', 'aria-label': 'סוג' }, ['update', 'lesson'].map(k => h('option', { value: k }, KINDS[k])));
  const date = h('input', { type: 'date', class: 'btn sm', value: todayIso(), max: todayIso(), 'aria-label': 'תאריך' }), text = h('input', { type: 'text', class: 'btn sm', maxlength: '4000', placeholder: 'מה השתנה, או מה למדתי', 'aria-label': 'טקסט' });
  text.value = draft.note || ''; text.addEventListener('input', () => { draft.note = text.value; });
  const f = h('form', { class: 'st-note' }, kind, date, text, h('button', { type: 'submit', class: 'btn sm' }, 'הוספה'));
  f.addEventListener('submit', e => { e.preventDefault(); saveEntry(X, { kind: kind.value, date: date.value, text: text.value }); });
  return f;
}

function item({ reload }, e) {
  const del = h('button', { class: 'btn sm ghost', type: 'button' }, 'מחיקה');
  let armed = false;
  del.addEventListener('click', async () => {
    if (!armed) { armed = true; del.textContent = 'בטוח?'; setTimeout(() => { armed = false; del.textContent = 'מחיקה'; }, 4000); return; }
    del.disabled = true;
    try { await store.voidDoc('journal', e.id); toast('הרשומה נמחקה (נשמרת במסד כמבוטלת)'); reload(); }
    catch (err) { del.disabled = false; toast(`המחיקה נכשלה: ${err.message || err}`); }
  });
  return h('div', { class: 'st-entry' }, h('div', null, num(day(e.date), 'muted'), chip(KINDS[e.kind] || e.kind, e.kind === 'lesson' ? 'attn' : ''), h('span', { class: 'small muted' }, session.nameOf(e.createdBy)), e.target ? h('span', { class: 'small' }, 'יעד ', num(usd(e.target, { digits: 2 }))) : null, del),
    h('p', { class: 'journal-text' }, e.text), e.exit ? h('p', { class: 'small muted' }, `יציאה: ${e.exit}`) : null);
}
