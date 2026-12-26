/* ================================================================
   HOUSE FORMS — הטפסים של "הדירה": העסקה עצמה, ורישום תשלום.
   מה כל שדה אומר: engines/house.js.
   ================================================================ */
import { chequeStates } from '../../engines/cheques.js';
import { h, num } from '../../ui/dom.js';
import { toast } from '../../ui/toast.js';
import { ils, day, todayIso } from '../../core/format.js';
import * as store from '../../core/store.js';
import { BUCKET } from '../../engines/spend.js';
import { HOUSE_CAT } from '../../engines/house.js';
import { applyLocal, setHouse } from '../spend/data.js';

const ils0 = v => ils(v, { digits: 0 });
const newId = p => `${p}${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
const n = i => (i.value === '' ? null : Number(i.value));

/* ── שיוך תנועת עו"ש ── השיוך והסיווג "לקניית הבית" יחד: תנועה ששולמה על
   הדירה לא נשארת בהוצאות החודש. הביטול מחזיר את שניהם. */
async function linkBank({ data, row, target, redraw }) {
  const fields = { bucket: BUCKET.capital, category: HOUSE_CAT, status: 'ok' };
  const old = { bucket: row.bucket || '', category: row.category || '', status: row.status || 'pending' };
  const write = async f => { const items = [{ id: row.id, fields: f }]; await store.patchMany('bank', items); applyLocal('bank', items); };
  try {
    if (row.category !== HOUSE_CAT) await write(fields);
    const before = await setHouse(data, { [`links.${row.id}`]: target.id });
    redraw();
    toast(`${ils0(-row.amount)} שויכו ל${target.label}`, { onUndo: async () => { try { await setHouse(data, before); if (old.category !== HOUSE_CAT) await write(old); redraw(); } catch (e) { toast(`הביטול נכשל: ${e.message || e}`); } } });
  } catch (e) { toast(`השמירה נכשלה: ${e.message || e}`, { ms: 12000 }); redraw(); }
}

/* תנועות שיכולות להיות תשלום על הדירה: סווגו "לקניית הבית", או עוד לא סווגו */
function candidates(view, data) {
  const links = (data.house && data.house.links) || {}, from = view.deal.signed ? `${Number(view.deal.signed.slice(0, 4)) - 1}${view.deal.signed.slice(4)}` : '';
  const cheques = chequeStates(data.bank), state = r => (cheques.get(r.id) || {}).state;
  return data.bank.filter(r => r.amount <= -500 && !links[r.id] && state(r) !== 'bounced' && (r.category === HOUSE_CAT || ((!r.bucket || state(r) === 'open') && r.date >= from)))
    .sort((a, b) => (b.category === HOUSE_CAT) - (a.category === HOUSE_CAT) || b.date.localeCompare(a.date));
}

export function payForm({ target, view, data, save, redraw }) {
  const C = candidates(view, data), box = h('span', { class: 'hs-form' });
  const closed = () => box.replaceChildren(h('button', { type: 'button', class: 'btn sm', onclick: open }, '+ תשלום'));
  function open() {
    const pick = C.length ? h('select', { class: 'btn sm', 'aria-label': 'תנועה מהעו"ש' }, h('option', { value: '' }, 'תנועה מהעו"ש…'), C.map(r => h('option', { value: r.id }, `${day(r.date)} · ${ils0(-r.amount)} · ${r.desc || ''}`))) : null;
    if (pick) pick.addEventListener('change', () => { const row = C.find(r => r.id === pick.value); if (row) { pick.disabled = true; linkBank({ data, row, target, redraw }); } });
    const date = h('input', { type: 'date', class: 'btn sm', value: todayIso(), 'aria-label': 'תאריך התשלום' });
    const amount = h('input', { type: 'number', min: '0', class: 'btn sm num', placeholder: 'סכום ₪', 'aria-label': 'סכום בשקלים' });
    const memo = h('input', { type: 'text', maxlength: '40', class: 'btn sm', placeholder: 'הערה', 'aria-label': 'הערה' });
    const go = h('button', { type: 'button', class: 'btn sm primary', onclick: async () => {
      if (!(Number(amount.value) > 0) || !date.value) { toast('חסר סכום או תאריך'); return; }
      go.disabled = true;
      if (!await save({ [`paid.${newId('p')}`]: { target: target.id, date: date.value, amount: Number(amount.value), note: memo.value.trim() } }, 'התשלום נרשם')) go.disabled = false;
    } }, 'רישום');
    box.replaceChildren(...[pick, h('span', { class: 'muted' }, pick ? 'או תשלום מחשבון אחר:' : 'תשלום מחשבון אחר:'), date, amount, memo, go, h('button', { type: 'button', class: 'btn sm ghost', onclick: closed }, 'ביטול')].filter(Boolean));
  }
  closed();
  return box;
}

/* ── העסקה ── נשמרים רק שדות של הטופס. תשלומים, קישורים והלוואות שנסגרות
   לא נוגעים בהם כאן. onSave(fields) לפי נתיבי שדה. */
const RULES = [['date', 'בתאריך'], ['permit', 'חודשים אחרי ההיתר'], ['delivery', 'חודשים לפני המסירה']];
export function dealForm({ doc, onSave, onClose }) {
  const d = (doc && doc.deal) || {}, m = (doc && doc.mortgage) || {};
  const inp = (value, attrs = {}) => h('input', { class: `btn sm ${attrs.type === 'number' ? 'num' : ''}`.trim(), value: value ?? '', ...attrs });
  const numb = (value, attrs = {}) => inp(value, { type: 'number', min: '0', step: 'any', ...attrs });
  const f = (label, input, sub) => h('label', { class: 'hs-f' }, h('small', null, label), input, sub ? h('small', { class: 'muted' }, sub) : null);
  const I = {
    price: numb(d.price), signed: inp(d.signed, { type: 'date' }), permit: inp(d.permit, { type: 'month' }), build: numb(d.buildMonths, { step: '1' }), exit: numb(d.exitMonths, { step: '1' }), exitNote: inp(d.exitNote, { type: 'text', maxlength: '200' }),
    amount: numb(m.amount), rate: numb(m.rate), years: numb(m.years ?? 30, { step: '1' }), rent: numb(m.rent),
  };
  const rows = { stations: [], costs: [] }, gone = {};
  const boxes = { stations: h('div', { class: 'hs-rows' }), costs: h('div', { class: 'hs-rows' }) };
  const drop = (kind, r) => h('button', { type: 'button', class: 'btn sm ghost', 'aria-label': 'הסרה', onclick: () => { rows[kind] = rows[kind].filter(x => x !== r); if (r.old) gone[`${kind}.${r.id}`] = null; r.el.remove(); } }, '×');
  const addStation = (id, s = {}, old = false) => {
    const rule = h('select', { class: 'btn sm', 'aria-label': 'מתי' }, RULES.map(([v, l]) => h('option', { value: v, selected: (s.rule || 'date') === v ? true : null }, l)));
    const r = { id, old, label: inp(s.label, { type: 'text', placeholder: 'שם התחנה', maxlength: '40' }), amount: numb(s.amount, { placeholder: 'סכום' }), rule, months: numb(s.months, { step: '1', placeholder: 'כמה', min: null }), date: inp(s.date, { type: 'date' }), note: inp(s.note, { type: 'text', placeholder: 'מה כתוב בחוזה', maxlength: '300' }), mort: h('input', { type: 'radio', name: 'hs-mort', checked: s.mortgage ? true : null }) };
    r.el = h('div', { class: 'hs-row st' }, r.label, r.amount, rule, r.months, r.date, r.note, h('label', { class: 'small' }, r.mort, ' כאן המשכנתה'), drop('stations', r));
    const show = () => { r.months.disabled = rule.value === 'date'; };
    rule.addEventListener('change', show); show();
    rows.stations.push(r); boxes.stations.append(r.el);
  };
  const addCost = (id, c = {}, old = false) => {
    const r = { id, old, label: inp(c.label, { type: 'text', placeholder: 'שם העלות', maxlength: '40' }), planned: numb(c.planned, { placeholder: 'בתוכנית' }), final: numb(c.final, { placeholder: 'בפועל, כשידוע' }), note: inp(c.note, { type: 'text', placeholder: 'הערה', maxlength: '300' }) };
    r.el = h('div', { class: 'hs-row' }, r.label, r.planned, r.final, r.note, drop('costs', r));
    rows.costs.push(r); boxes.costs.append(r.el);
  };
  const live = o => Object.entries(o || {}).filter(([, v]) => v);
  live(doc && doc.stations).forEach(([id, s]) => addStation(id, s, true)); live(doc && doc.costs).forEach(([id, c]) => addCost(id, c, true));
  if (!rows.stations.length) addStation(newId('s'));
  if (!rows.costs.length) addCost(newId('c'));
  const save = h('button', { type: 'button', class: 'btn primary sm', onclick: async () => {
    if (!(n(I.price) > 0)) { toast('חסר מחיר הדירה'); I.price.focus(); return; }
    const S = rows.stations.filter(r => r.label.value.trim() || n(r.amount)), C = rows.costs.filter(r => r.label.value.trim() || n(r.planned) || n(r.final));
    if (S.some(r => !r.label.value.trim() || !(n(r.amount) > 0))) { toast('לכל תחנה צריך שם וסכום'); return; }
    if (C.some(r => !r.label.value.trim())) { toast('לכל עלות צריך שם'); return; }
    const total = Math.round(S.reduce((a, r) => a + n(r.amount), 0) * 100) / 100;
    if (Math.abs(total - n(I.price)) >= 1) { toast(`התחנות מסתכמות ל-${ils0(total)}, והמחיר הוא ${ils0(n(I.price))}`, { ms: 9000 }); return; }
    const fields = { ...gone,
      'deal.price': n(I.price), 'deal.signed': I.signed.value || null, 'deal.permit': I.permit.value || null, 'deal.buildMonths': n(I.build), 'deal.exitMonths': n(I.exit), 'deal.exitNote': I.exitNote.value.trim(),
      'mortgage.amount': n(I.amount), 'mortgage.rate': n(I.rate), 'mortgage.years': n(I.years), 'mortgage.rent': n(I.rent) };
    S.forEach(r => { fields[`stations.${r.id}`] = { label: r.label.value.trim(), amount: n(r.amount), rule: r.rule.value, months: n(r.months), date: r.date.value || null, note: r.note.value.trim(), mortgage: r.mort.checked }; });
    C.forEach(r => { fields[`costs.${r.id}`] = { label: r.label.value.trim(), planned: n(r.planned) || 0, final: n(r.final), note: r.note.value.trim() }; });
    save.disabled = true;
    await onSave(fields);
    save.disabled = false;
  } }, 'שמירה');
  const add = (label, fn) => h('button', { type: 'button', class: 'btn sm', onclick: fn }, label);
  return h('section', { class: 'panel' }, h('div', { class: 'panel-h' }, h('h2', null, 'העסקה'), h('div', { class: 'tools' }, h('button', { type: 'button', class: 'btn sm ghost', onclick: onClose }, 'ביטול'), save)),
    h('div', { class: 'panel-b hs-deal' },
      h('div', { class: 'hs-fields' }, f('מחיר הדירה, כולל מע"מ (₪)', I.price), f('תאריך חתימה', I.signed), f('היתר בנייה, או הנחה', I.permit), f('חודשי בנייה מההיתר', I.build), f('נקודת יציאה, חודשים מהחתימה', I.exit), f('מה קורה בנקודת היציאה', I.exitNote)),
      h('b', null, 'תחנות התשלום לקבלן'), boxes.stations, h('div', null, add('+ תחנה', () => addStation(newId('s'))), h('span', { class: 'small muted' }, ' תאריך שמוזן גובר על הכלל.')),
      h('b', null, 'עלויות נלוות'), boxes.costs, h('div', null, add('+ עלות', () => addCost(newId('c')))),
      h('b', null, 'המשכנתה המתוכננת'), h('div', { class: 'hs-fields' }, f('סכום (₪)', I.amount), f('ריבית שנתית (%)', I.rate), f('שנים', I.years), f('שכר דירה צפוי אחרי המסירה (₪ בחודש)', I.rent))));
}
