/* ================================================================
   BANK TOOLS — הטופס שמסווג תנועת עו"ש: מה זה היה, קטגוריה להוצאה,
   הערה, חד-פעמית, וקיזוז החזר. אותו טופס ב"לסיווג" (כמה תנועות יחד)
   וב"עו"ש ותזרים" (תיקון תנועה אחת, גם אחרי שכבר סווגה).

   הסוגים ומה כל אחד עושה למספרים: engines/pendingView.js (BANK_KINDS).
   ================================================================ */
import { h, num } from '../../ui/dom.js';
import { toast } from '../../ui/toast.js';
import { ils } from '../../core/format.js';
import * as store from '../../core/store.js';
import { BUCKET } from '../../engines/spend.js';
import * as V from '../../engines/pendingView.js';
import { applyLocal, markOneOff, setOffset, setBankNotes, bankNote, setHouse, setBankMonth } from './data.js';
import { hasHouse, HOUSE_CAT } from '../../engines/house.js';
import { monthByDate, nextMonth, prevMonth } from '../../engines/month.js';
import { catPicker, ensureCategory, dm, monthName } from './common.js';

const signed = v => ils(v, { digits: 0, sign: true });
const count = n => (n === 1 ? 'תנועה אחת' : `${n.toLocaleString('he-IL')} תנועות`);
const round2 = v => Math.round(v * 100) / 100;
const isOnce = (data, id) => !!(data.oneOff && data.oneOff.items && data.oneOff.items[id]);

/* picked() = התנועות שמסומנות עכשיו, עם left (מה שעוד לא קוזז).
   start = { kind, cat, sub } · onKind נקרא כשבוחרים סוג, כדי שהמסך יזכור.
   מחזיר { el, update }: update אחרי שהסימון השתנה. */
export function bankForm({ picked, side, start = null, data, redraw, onKind = () => {} }) {
  const kinds = side === 'mixed' ? [...V.BANK_KINDS.in, ...V.BANK_KINDS.out] : V.BANK_KINDS[side];
  let kind = start ? start.kind : null, picker = null, house = null, busy = false;
  const first = picked(), solo = first.length === 1 ? first[0] : null;
  const note = h('input', { class: 'btn sm bt-note', 'aria-label': 'הערה', value: solo ? bankNote(data, solo.id) : '' });
  const once = h('input', { type: 'checkbox', checked: solo && isOnce(data, solo.id) ? true : null });
  const go = h('button', { type: 'button', class: 'btn primary', onclick: () => save() });
  const chips = h('div', { class: 'pn-kinds', role: 'group', 'aria-label': 'מה זה היה' }), extra = h('div', { class: 'pn-extra' }), hint = h('p', { class: 'small muted bt-hint' });
  chips.append(...kinds.map(k => h('button', { type: 'button', class: 'btn sm', onclick: () => { kind = k; onKind(k); show(); } }, k.label)));

  /* שדה ריק מוחק הערה (או סימון) רק כשהטופס נפתח על התנועה הזו והציג אותה */
  const same = rows => !!solo && rows.length === 1 && rows[0].id === solo.id;
  const text = rows => note.value.trim() || (same(rows) ? '' : undefined);

  const show = () => {
    [...chips.children].forEach((b, i) => b.setAttribute('aria-pressed', String(kinds[i] === kind)));
    hint.textContent = kind ? kind.hint : '';
    picker = house = null;
    note.placeholder = kind && kind.ask ? kind.ask : 'הערה, לא חובה';
    if (!kind) { extra.replaceChildren(); return; }
    if (kind.offset) { extra.replaceChildren(note, ...refundParts()); return; }
    const parts = [];
    if (kind.pick) {
      const kept = start && start.kind === kind && start.cat && start.cat !== kind.category;
      picker = catPicker({ cats: data.cats, cat: kept ? start.cat : '', sub: kept ? start.sub || '' : '', placeholder: kind.optional ? 'על מה? לא חובה' : 'קטגוריה…' });
      parts.push(picker.el);
    }
    if (kind.id === 'home' && hasHouse(data.house)) { house = houseSelect(data, solo && linkOf(data, solo.id)); parts.push(house); }
    parts.push(note);
    if (kind.bucket === BUCKET.consume) parts.push(h('label', { class: 'fl-once small', title: 'נספרת בנפרד מההוצאות השוטפות.' }, once, 'חד-פעמית'));
    extra.replaceChildren(...parts, go);
    label();
  };
  const label = () => {
    const rows = picked();
    go.textContent = rows.length ? `אישור ${count(rows.length)}, ${signed(rows.reduce((a, r) => a + r.left, 0))}` : 'לא סומנו תנועות';
    go.disabled = !rows.length || busy;
  };
  async function save() {
    const rows = picked();
    let fields = { category: kind.category, subcategory: '' };
    if (picker) {
      const { cat, sub } = picker.value();
      if (!cat && !kind.optional) { toast('צריך לבחור קטגוריה.'); return; }
      if (cat) fields = { category: cat, subcategory: sub };
    }
    busy = true; label();
    const spend = kind.bucket === BUCKET.consume;
    await saveBank({ data, rows, fields: { ...fields, bucket: kind.bucket }, label: kind.label, note: text(rows), once: !spend ? false : once.checked || same(rows) ? once.checked : undefined, target: house ? house.value || (same(rows) ? '' : undefined) : undefined, redraw });
    busy = false;
    redraw();
  }

  /* החזר: כסף שנכנס מול ההוצאה שהוא מחזיר. נשמר כמו "קזז" בשורת הוצאה
     (settings/offsets). התנועה נסגרת כשכל הסכום שלה שויך. */
  function refundParts() {
    const rows = picked(), free = h('button', { type: 'button', class: 'btn sm', disabled: rows.length ? null : true, title: 'נסגר ככסף שחזר, בלי להקטין הוצאה מסוימת',
      onclick: async e => { e.currentTarget.disabled = true; await saveBank({ data, rows, fields: { bucket: kind.bucket, category: kind.category, subcategory: '' }, label: 'החזר, בלי שיוך להוצאה', note: text(rows), redraw }); redraw(); } }, 'לאשר בלי לשייך');
    if (rows.length !== 1) return [h('p', { class: 'small muted' }, 'קיזוז נעשה תנועה אחת בכל פעם. לסמן תנועה אחת.'), free];
    const b = rows[0];
    if (b.left <= 0) return [h('p', { class: 'small muted' }, 'כל הסכום כבר קוזז.'), free];
    const q = h('input', { class: 'btn sm', type: 'search', placeholder: 'חיפוש הוצאה לפי שם', 'aria-label': 'חיפוש הוצאה' }), out = h('div', { class: 'pn-targets' });
    const link = async r => {
      const amount = round2(Math.min(b.left, r.charge)), rest = round2(b.left - amount), memo = note.value.trim();
      try {
        const prev = await setOffset(data, r.id, { amount, src: b.id, note: memo });
        const undo = () => setOffset(data, r.id, prev);
        if (rest > 0) toast(`${r.norm}: קוזזו ${ils(amount)}. נשארו ${ils(rest)} לשייך.`, { onUndo: async () => { try { await undo(); redraw(); } catch (e) { toast(`הביטול נכשל: ${e.message || e}`); } } });
        else await saveBank({ data, rows: [b], fields: { bucket: kind.bucket, category: kind.category, subcategory: '' }, label: `קוזז מול ${r.norm}`, note: text(rows), redraw, undoFirst: undo });
      } catch (e) { toast(`השמירה נכשלה: ${e.message || e}`, { ms: 12000 }); }
      redraw();
    };
    const list = () => {
      const T = V.refundTargets(b, data.rows, { query: q.value });
      out.replaceChildren(...(T.length ? T.map(r => h('div', { class: 'pn-line' }, num(dm(r.date), 'muted'), h('span', { class: 'pn-cut', title: r.merchant }, r.norm, r.cat ? h('small', null, ` ${r.cat}`) : null), num(ils(r.charge)),
        h('button', { type: 'button', class: 'btn sm', onclick: e => { e.currentTarget.disabled = true; link(r); } }, 'קיזוז'))) : [h('p', { class: 'small muted' }, 'לא נמצאה הוצאה ב-120 הימים שלפני.')]));
    };
    q.addEventListener('input', list);
    list();
    return [q, free, out];
  }

  show();
  return { el: h('div', { class: 'bt-form' }, chips, hint, extra, solo ? linkedList(solo, data, redraw) : null, solo ? monthPick(solo, data, redraw) : null),
    update: () => { if (kind && kind.offset) show(); else label(); } };
}

/* על מה בדירה: תחנה או עלות. בלי בחירה התנועה מסווגת, ומחכה לשיוך במסך "הדירה". */
const linkOf = (data, id) => (data.house && data.house.links && data.house.links[id]) || '';
function houseSelect(data, now) {
  const list = o => Object.entries(o || {}).filter(([, v]) => v).map(([id, v]) => h('option', { value: id, selected: id === now ? true : null }, v.label));
  return h('select', { class: 'btn sm', 'aria-label': 'על מה בדירה' }, h('option', { value: '' }, 'על מה? לא חובה'),
    h('optgroup', { label: 'תשלום לקבלן' }, list(data.house.stations)), h('optgroup', { label: 'עלויות' }, list(data.house.costs)));
}

/* כסף שהגיע מאוחר או מוקדם מהרגיל: לשייך לחודש שלפני או אחרי. נשמר מיד. */
function monthPick(r, data, redraw) {
  const own = monthByDate(r), now = r.forMonth || own, months = [...new Set([prevMonth(own), own, nextMonth(own), now])].sort();
  const pick = h('select', { class: 'btn sm', 'aria-label': 'לאיזה חודש התנועה שייכת', onchange: async () => {
    const to = pick.value === own ? null : pick.value;
    pick.disabled = true;
    try {
      const before = await setBankMonth(data, r.id, to);
      toast(`התנועה נספרת ב${monthName(to || own)}`, { onUndo: async () => { try { await setBankMonth(data, r.id, before); redraw(); } catch (e) { toast(`הביטול נכשל: ${e.message || e}`); } } });
      redraw();
    } catch (e) { pick.disabled = false; pick.value = now; toast(`השמירה נכשלה: ${e.message || e}`); }
  } }, months.map(m => h('option', { value: m, selected: m === now ? true : null }, `${monthName(m)}${m === own ? ' (לפי התאריך)' : ''}`)));
  return h('label', { class: 'pn-extra small' }, 'נספרת בחודש', pick);
}

/* ההוצאות שהתנועה כבר קוזזה מולן, עם הסרה. */
function linkedList(b, data, redraw) {
  const items = Object.entries((data.offsets && data.offsets.items) || {}).filter(([, o]) => o && o.src === b.id);
  if (!items.length) return null;
  return h('div', { class: 'pn-targets' }, items.map(([id, o]) => {
    const r = data.rows.find(x => x.id === id);
    return h('div', { class: 'pn-line' }, h('span', { class: 'pn-cut' }, `קוזז מול ${r ? r.norm : 'הוצאה'}`), num(ils(o.amount)),
      h('button', { type: 'button', class: 'btn sm ghost', onclick: async e => {
        e.currentTarget.disabled = true;
        try { const prev = await setOffset(data, id, null); toast('הקיזוז הוסר', { onUndo: async () => { await setOffset(data, id, prev); redraw(); } }); } catch (x) { toast(`השמירה נכשלה: ${x.message || x}`); }
        redraw();
      } }, 'הסרת קיזוז'));
  }));
}

/* הערה בלבד, לתנועה שהסוג שלה לא נקבע ביד (חיוב כרטיס). */
export function noteForm(r, data, redraw) {
  const note = h('input', { class: 'btn sm bt-note', placeholder: 'הערה', 'aria-label': 'הערה', value: bankNote(data, r.id) });
  const go = h('button', { type: 'button', class: 'btn sm primary', onclick: async () => {
    go.disabled = true;
    try { await setBankNotes(data, [{ id: r.id, note: note.value.trim() }]); toast('ההערה נשמרה.'); redraw(); } catch (e) { go.disabled = false; toast(`השמירה נכשלה: ${e.message || e}`); }
  } }, 'שמירה');
  return h('div', { class: 'pn-extra' }, note, go);
}

/* fields = null: לאשר את הסיווג הקיים בלי לשנות אותו.
   note = טקסט לכל התנועות, '' מוחק · once = סימון חד-פעמי.
   undefined בשניהם: לא נוגעים.
   target = תחנה או עלות בדירה, '' מסיר, undefined לא נוגע. סיווג שאינו לקניית הבית
   מסיר את השיוך תמיד. */
export async function saveBank({ data, rows, fields, label, note, once, target, redraw, undoFirst = null }) {
  const items = rows.map(r => ({ id: r.id, fields: { ...(fields || {}), status: 'ok' } }));
  const before = rows.map(r => ({ id: r.id, fields: { bucket: r.bucket || '', category: r.category || '', subcategory: r.subcategory || '', status: r.status || 'pending' } }));
  /* אותו סוג ואותה קטגוריה: תת-קטגוריה של כלל הבנק (קרן, ריבית) נשארת */
  if (fields) rows.forEach((r, i) => { if (!fields.subcategory && r.bucket === fields.bucket && r.category === fields.category && BUCKET.consume !== r.bucket) items[i].fields.subcategory = r.subcategory || ''; });
  const notes = note === undefined ? [] : rows.filter(r => note !== bankNote(data, r.id)).map(r => ({ id: r.id, note }));
  const marks = once === undefined ? [] : rows.filter(r => once !== isOnce(data, r.id)).map(r => ({ id: r.id, note: once ? '' : null }));
  const to = fields && fields.category !== HOUSE_CAT ? '' : target;
  const links = fields && to !== undefined ? Object.fromEntries(rows.filter(r => linkOf(data, r.id) !== to).map(r => [`links.${r.id}`, to || null])) : {};
  let notesBefore = null, marksBefore = null, linksBefore = null;
  try {
    if (fields && fields.bucket === BUCKET.consume) await ensureCategory(data, fields.category, fields.subcategory);
    await store.patchMany('bank', items);
    applyLocal('bank', items);
    if (notes.length) notesBefore = await setBankNotes(data, notes);
    if (marks.length) marksBefore = await markOneOff(data, marks);
    if (Object.keys(links).length) linksBefore = await setHouse(data, links);
    toast(`${count(rows.length)}: ${label}`, { onUndo: async () => {
      try {
        await store.patchMany('bank', before); applyLocal('bank', before);
        if (notesBefore) await setBankNotes(data, notesBefore);
        if (marksBefore) await markOneOff(data, marksBefore);
        if (linksBefore) await setHouse(data, linksBefore);
        if (undoFirst) await undoFirst();
        redraw();
      } catch (e) { toast(`הביטול נכשל: ${e.message || e}`); }
    } });
    return true;
  } catch (e) { toast(`השמירה נכשלה: ${e.message || e}`, { ms: 12000 }); return false; }
}
