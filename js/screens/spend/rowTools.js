/* ================================================================
   ROW TOOLS — השורות שמרכיבות סכום ב"על מה הוצאנו", והתיקונים לכל
   שורה: קטגוריה, חד-פעמי, קיזוז החזר.
   ================================================================ */
import { h, num } from '../../ui/dom.js';
import { chip, table } from '../../ui/components.js';
import { toast } from '../../ui/toast.js';
import { ils } from '../../core/format.js';
import * as store from '../../core/store.js';
import * as S from '../../engines/spend.js';
import { applyLocal, markOneOff, setOffset } from './data.js';
import { catPicker, ensureCategory, monthName, dm } from './common.js';
import { hrefOf } from '../../core/routes.js';

/* הגדולות קודם, לפי מה שנספר (אחרי קיזוז). */
export function rowsTable(list, data, redraw, { max: MAX = 60 } = {}) {
  const rows = list.slice().sort((a, b) => S.net(b) - S.net(a));
  return h('div', { class: 'sp-drill' },
    table({
      columns: [
        { key: 'date', label: 'תאריך', render: r => num(dm(r.date), 'muted') },
        { key: 'norm', label: 'סוחר', render: r => h('div', null, h('span', { class: 'sp-clip', title: r.merchant }, r.norm, r.tag ? chip(r.tag, 'accent') : null, r.oneOff ? chip(S.ONEOFF, 'attn') : null, r.back ? chip('קוזז', 'up') : null, r.status === 'auto' ? chip('אוטומטי', '') : null), r.memo ? h('div', { class: 'small muted sp-memo' }, r.memo) : null, r.backNote ? h('div', { class: 'small muted sp-memo' }, `החזר: ${r.backNote}`) : null,
          r.installments && r.installment ? h('div', { class: 'small muted sp-memo' }, `תשלום ${r.installment} מתוך ${r.installments} · חיוב ${monthName(r.billing)}`) : null) },
        { key: 'card', label: 'כרטיס', render: r => num(r.card, 'muted') },
        { key: 'charge', label: 'חיוב', num: true, render: r => (r.back
          ? h('div', null, num(ils(S.net(r))), h('div', { class: 'small muted' }, `${ils(r.charge)} פחות ${ils(r.back)}`))
          : num(ils(r.charge), r.charge < 0 ? 'up' : '')) },
        { key: 'fix', label: 'קטגוריה', render: r => fixCell(r, data, redraw) },
      ],
      rows: rows.slice(0, MAX),
    }),
    rows.length > MAX ? h('p', { class: 'small muted' }, `מוצגות ${MAX} הגדולות מתוך ${rows.length}.`) : null);
}

/* תיקון שורה בודדת: בורר + שמירה. שורה שקושרה (offsetOf) מסווגת דרך
   ההוצאה שאליה קושרה — לא כאן. */
export function fixCell(r, data, redraw) {
  /* שולם ישר מהחשבון: מתקנים במסך העו"ש, בחודש של התנועה */
  if (r.bank) return h('span', { class: 'sp-fix' }, h('span', { class: 'small muted' }, r.sub ? `${r.cat} · ${r.sub}` : r.cat), h('a', { class: 'btn sm ghost', href: `${hrefOf('spend', 'cashflow')}/${r.billing}` }, 'לתיקון בעו"ש'));
  if (r.offsetOf && !r.cat) return h('span', { class: 'small muted' }, 'זיכוי מקושר');
  const picker = catPicker({ cats: data.cats, cat: r.cat, sub: r.sub, compact: true, placeholder: '— בחר —' });
  const save = h('button', { type: 'button', class: 'btn sm' }, 'שמור');
  save.addEventListener('click', async () => {
    const { cat, sub } = picker.value();
    if (!cat) return;
    save.disabled = true;
    const before = [{ id: r.id, fields: { category: r.cat, subcategory: r.sub, status: r.status } }];
    try {
      await ensureCategory(data, cat, sub);
      const items = [{ id: r.id, fields: { category: cat, subcategory: sub, status: 'ok' } }];
      await store.patchMany('expenses', items);
      applyLocal('expenses', items);
      toast(`${r.norm} → ${cat}${sub ? ' · ' + sub : ''}`, { onUndo: async () => { try { await store.patchMany('expenses', before); applyLocal('expenses', before); redraw(); } catch (e) { toast(`הביטול נכשל: ${e.message || e}`); } } });
      redraw();
    } catch (e) { save.disabled = false; toast(`השמירה נכשלה: ${e.message || e}`); }
  });
  const slot = h('span', { class: 'sp-fix' });
  const opened = () => slot.replaceChildren(picker.el, save, ...(r.cat ? [h('button', { type: 'button', class: 'btn sm ghost', title: 'ביטול', onclick: closed }, '✕')] : []));
  const closed = () => slot.replaceChildren(h('button', { type: 'button', class: 'btn sm ghost', title: 'לשנות קטגוריה', onclick: opened }, `${r.cat}${r.sub ? ' · ' + r.sub : ''}`));
  if (r.cat) closed(); else opened();
  return h('span', { class: 'sp-fix' }, slot, oneOffControl(r, data, redraw), r.charge > 0 ? offsetControl(r, data, redraw) : null);
}

/* "חד-פעמי": כפתור שנפתח להערה. שורה מסומנת — עריכת ההערה או הסרה. */
function oneOffControl(r, data, redraw) {
  const wrap = h('span', { class: 'sp-fix' });
  const write = async (note, msg) => {
    try {
      const before = await markOneOff(data, [{ id: r.id, note }]);
      toast(msg, { onUndo: async () => { try { await markOneOff(data, before); redraw(); } catch (e) { toast(`הביטול נכשל: ${e.message || e}`); } } });
      redraw();
    } catch (e) { toast(`השמירה נכשלה: ${e.message || e}`); closed(); }
  };
  const closed = () => wrap.replaceChildren(h('button', { type: 'button', class: 'btn sm ghost', onclick: opened }, r.oneOff ? 'ערוך הערה' : 'חד-פעמי…'));
  const opened = () => {
    const inp = h('input', { class: 'btn sm sp-new', placeholder: 'הערה — על מה זה היה', value: r.memo, 'aria-label': 'הערה להוצאה חד-פעמית' });
    const ok = h('button', { type: 'button', class: 'btn sm primary' }, r.oneOff ? 'שמור הערה' : 'סמן');
    const go = () => { ok.disabled = true; write(inp.value.trim(), `${r.norm} — חד-פעמי`); };
    ok.addEventListener('click', go);
    inp.addEventListener('keydown', e => { if (e.key === 'Enter' && !ok.disabled) go(); });
    wrap.replaceChildren(...[inp, ok, r.oneOff ? h('button', { type: 'button', class: 'btn sm', onclick: () => write(null, `${r.norm} — הסימון הוסר`) }, 'הסר סימון') : null,
      h('button', { type: 'button', class: 'btn sm ghost', title: 'ביטול', onclick: closed }, '✕')].filter(Boolean));
    inp.focus();
  };
  closed();
  return wrap;
}

/* "קזז": החזר שקיבלת על ההוצאה. מקור אפשרי — זיכוי בכרטיס (נשמר כקישור
   offsetOf, כל השורה), כסף שנכנס לעו"ש, או בלי שורה (ארנק פייבוקס, מזומן). */
function offsetControl(r, data, redraw) {
  const wrap = h('span', { class: 'sp-fix' });
  const fail = e => { toast(`השמירה נכשלה: ${e.message || e}`); closed(); };
  const undo = fn => ({ onUndo: async () => { try { await fn(); redraw(); } catch (e) { toast(`הביטול נכשל: ${e.message || e}`); } } });
  const linked = data.rows.filter(x => x.offsetOf === r.id);
  const setCredit = async (id, on) => {
    const items = [{ id, fields: on ? { offsetOf: r.id, status: 'ok' } : { offsetOf: '', status: 'pending' } }];
    await store.patchMany('expenses', items);
    applyLocal('expenses', items);
  };
  const closed = () => wrap.replaceChildren(h('button', { type: 'button', class: 'btn sm ghost', onclick: opened }, r.back || linked.length ? 'ערוך קיזוז' : 'קזז…'));
  const opened = () => {
    const wash = new Set(S.washPairs(data.rows).map(p => p.credit.id));
    const credits = data.rows.filter(x => x.charge < 0 && x.card === r.card && !x.offsetOf && !wash.has(x.id));
    const used = S.offsetUsed(data.expenses, data.offsets);
    if (r.backSrc) used[r.backSrc] -= r.back;          // בעריכה — מה שהשורה הזו תפסה פנוי שוב
    const incoming = S.refundCandidates(r, data.bank, used);
    const cur = r.backSrc && !incoming.some(b => b.id === r.backSrc) ? data.bank.find(b => b.id === r.backSrc) : null;
    if (cur) incoming.unshift({ ...cur, left: cur.amount });
    const src = h('select', { class: 'btn sm', 'aria-label': 'מאיפה הגיע ההחזר' },
      h('option', { value: '' }, 'בלי שורה (פייבוקס, מזומן)'),
      incoming.map(b => h('option', { value: `bank:${b.id}` }, `עו"ש ${dm(b.date)} · ${b.desc} · ${ils(b.left)}`)),
      credits.map(c => h('option', { value: `card:${c.id}` }, `זיכוי בכרטיס ${dm(c.date)} · ${c.norm} · ${ils(c.charge)}`)));
    if (r.backSrc) src.value = `bank:${r.backSrc}`;
    /* כסף שנכנס בדיוק בסכום הזה — נבחר מראש. עדיין צריך ללחוץ "קזז" */
    const exact = !r.back && incoming[0] && Math.abs(incoming[0].left - r.charge) < 0.01 ? incoming[0] : null;
    if (exact) src.value = `bank:${exact.id}`;
    const amt = h('input', { type: 'number', class: 'btn sm sp-amt', min: '0', step: '0.01', max: String(r.charge), value: String(r.back || r.charge), 'aria-label': 'סכום ההחזר' });
    const memo = h('input', { class: 'btn sm sp-new', placeholder: 'הערה (לא חובה)', value: r.backNote, 'aria-label': 'הערה לקיזוז' });
    src.addEventListener('change', () => {
      const [kind, id] = src.value.split(':');
      amt.disabled = kind === 'card';                   // זיכוי בכרטיס מקוזז תמיד במלואו
      const b = kind === 'bank' && incoming.find(x => x.id === id);
      const c = kind === 'card' && credits.find(x => x.id === id);
      if (b) amt.value = String(Math.min(b.left, r.charge));
      else amt.value = String(c ? -c.charge : r.charge);
    });
    const ok = h('button', { type: 'button', class: 'btn sm primary' }, 'קזז');
    ok.addEventListener('click', async () => {
      const [kind, id] = src.value.split(':');
      const amount = Math.round(Number(amt.value) * 100) / 100;
      const room = kind === 'bank' ? Math.min(r.charge, incoming.find(x => x.id === id).left) : r.charge;
      if (kind !== 'card' && !(amount > 0 && amount <= room)) { toast(`הסכום צריך להיות בין 0 ל-${ils(room)}.`); return; }
      ok.disabled = true;
      try {
        if (kind === 'card') {
          await setCredit(id, true);
          toast(`${r.norm} — קוזז מול זיכוי בכרטיס`, undo(() => setCredit(id, false)));
        } else {
          const before = await setOffset(data, r.id, { amount, src: kind === 'bank' ? id : '', note: memo.value.trim() });
          toast(`${r.norm} — קוזזו ${ils(amount)}`, undo(() => setOffset(data, r.id, before)));
        }
        redraw();
      } catch (e) { fail(e); }
    });
    const remove = async () => {
      try { const before = await setOffset(data, r.id, null); toast('הקיזוז הוסר', undo(() => setOffset(data, r.id, before))); redraw(); } catch (e) { fail(e); }
    };
    wrap.replaceChildren(...[src, amt, memo, ok,
      r.back ? h('button', { type: 'button', class: 'btn sm', onclick: remove }, 'הסר קיזוז') : null,
      ...linked.map(c => h('button', { type: 'button', class: 'btn sm', onclick: async () => { try { await setCredit(c.id, false); redraw(); } catch (e) { fail(e); } } }, `נתק זיכוי ${ils(c.charge)}`)),
      h('button', { type: 'button', class: 'btn sm ghost', title: 'ביטול', onclick: closed }, '✕')].filter(Boolean));
    amt.focus();
  };
  closed();
  return wrap;
}
