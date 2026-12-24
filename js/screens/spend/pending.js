/* ================================================================
   PENDING — "לסיווג" (24.12.2026). מקום אחד לכל מה שמחכה להחלטה:
   עו"ש, אשראי, ומה שכלל סיווג לבד.

   מימין הרשימה, לפי כסף. הצעה קיימת מאושרת בלחיצה, "לא זוכר" סוגר
   שורה בלי לנחש (נספרת בצריכה תחת "לא ידוע"). משמאל הפריט שנבחר:
   כל השורות שלו עם סימון, כך שאפשר לסווג רק חלק ולהשאיר את השאר,
   ו"לדייק" לכל שורה לבד (קטגוריה, חד-פעמי, קיזוז).

   מה שלא השתנה: שמות שכנראה מקום ולא עסק — שום דבר לא מסומן מראש;
   כלל לעתיד רק כשכל הפריט אושר; כל כתיבה ניתנת לביטול.
   המנוע: engines/pendingView.js.
   ================================================================ */
import { h, mount, num } from '../../ui/dom.js';
import { emptyState, errorState, loading, kpi } from '../../ui/components.js';
import { toast } from '../../ui/toast.js';
import { ils, pct } from '../../core/format.js';
import { hrefOf } from '../../core/routes.js';
import * as store from '../../core/store.js';
import { docId } from '../../engines/hash.js';
import { offsetUsed, net, ONEOFF, UNKNOWN } from '../../engines/spend.js';
import * as V from '../../engines/pendingView.js';
import { loadSpend, applyLocal, markOneOff, setOffset } from './data.js';
import { head, catPicker, ensureCategory, dm, catColor } from './common.js';
import { fixCell } from './rowTools.js';

const ui = { sel: null, picked: new Map(), fine: new Set(), bankKind: new Map(), busy: false };
const ils0 = v => ils(v, { digits: 0 });
const signed = v => ils(v, { digits: 0, sign: true });
const wide = () => window.matchMedia('(min-width: 1100px)').matches;
const plural = (n, one, many) => (n === 1 ? one : `${n.toLocaleString('he-IL')} ${many}`);

export async function render(el, ctx) {
  mount(el, head('לסיווג'), loading('kpis'), loading('card'), loading('card'));
  let data;
  try { data = await loadSpend(); } catch (e) { mount(el, head('לסיווג'), errorState({ error: e, onRetry: () => render(el, ctx) })); return; }
  if (!data.rows.length && !data.bank.length) {
    mount(el, head('לסיווג'), emptyState({
      title: 'אין עדיין שורות אשראי או עו"ש במסד', text: 'השורות מגיעות מקליטת קובץ פירוט אשראי או דוח עו"ש.',
      actions: [h('a', { class: 'btn primary', href: hrefOf('ingest', 'upload') }, 'לקליטת קובץ')],
    }));
    return;
  }
  draw(el, data);
}

function draw(el, data) {
  const old = el.querySelector('.pn-list'), top = old ? old.scrollTop : 0;
  const redraw = () => draw(el, data);
  const bank = V.bankItems(data.bank, offsetUsed(data.expenses, data.offsets)), credit = V.creditItems(data.rows), auto = V.autoItems(data.rows);
  const items = [...bank, ...credit, ...auto], H = V.headline(credit, bank, data.rows);

  /* הפריט שנבחר נסגר → הבא אחריו ברשימה */
  if (ui.sel && !items.some(x => x.key === ui.sel.key)) ui.sel = items.length && wide() ? { key: items[Math.min(ui.sel.i, items.length - 1)].key } : null;
  if (!ui.sel && items.length && wide()) ui.sel = { key: items[0].key };
  const cur = ui.sel && items.find(x => x.key === ui.sel.key);
  if (cur) ui.sel.i = items.indexOf(cur);

  const strip = h('div', { class: 'strip lead' },
    kpi({ label: 'מחכה לסיווג באשראי', value: ils0(H.credit.total), ctx: H.credit.items ? `${plural(H.credit.items, 'החלטה אחת', 'החלטות')}, ${plural(H.credit.rows, 'שורה אחת', 'שורות')}` : 'הכול מסווג' }),
    kpi({ label: 'החלטות בעו"ש', value: String(H.bank.items), size: 'sm', ctx: H.bank.items ? plural(H.bank.rows, 'תנועה אחת', 'תנועות') : 'הכול מסווג' }),
    kpi({ label: 'כבר מסווג באשראי', value: pct(Math.floor(H.done.share * 100), { digits: 0, sign: false }), size: 'sm', ctx: `${H.done.rows.toLocaleString('he-IL')} מתוך ${H.done.of.toLocaleString('he-IL')} שורות` }));

  if (!items.length) {
    mount(el, head('לסיווג'), strip, h('section', { class: 'panel' }, emptyState({ title: 'הכול מסווג', text: 'שורות חדשות יופיעו כאן אחרי הקליטה הבאה.' })));
    return;
  }
  const detail = cur ? detailPanel(cur, data, redraw) : null;
  const pick = it => { ui.sel = !wide() && ui.sel && ui.sel.key === it.key ? null : { key: it.key }; redraw(); };
  const part = (title, list, hint) => {
    if (!list.length) return null;
    const max = Math.max(...list.map(x => Math.abs(x.total)));
    return h('div', { class: 'pn-part' }, h('div', { class: 'pn-sect' }, h('b', null, title), h('span', null, hint)),
      list.map(it => [itemRow(it, max, cur === it, data, pick, redraw), !wide() && cur === it ? detail : null]));
  };
  const list = h('div', { class: 'panel-b flush pn-list' },
    part('עו"ש', bank, 'לא נספר עד שמסווגים'), part('אשראי', credit, 'נספר, בלי קטגוריה'), part('סווגו לבד בקליטה', auto, 'נספר, מחכה לאישור'));
  mount(el, head('לסיווג'), strip,
    h('div', { class: 'one one-pend' }, h('section', { class: 'panel' }, h('div', { class: 'panel-h' }, h('h2', null, 'מה מחכה'), h('span', { class: 'chart-note' }, 'הסכומים הגדולים קודם')), list), wide() ? detail : null), tagList(data.rows));
  list.scrollTop = top;
}

/* ── שורה ברשימה ── */
function itemRow(it, max, on, data, pick, redraw) {
  const act = async (e, opts) => { e.currentTarget.disabled = true; await approve({ data, ids: it.rows.map(r => r.id), sub: '', tag: '', rule: null, ...opts }); redraw(); };
  return h('div', { class: `pn-row${on ? ' on' : ''}` },
    h('button', { type: 'button', class: 'pn-main', 'aria-pressed': String(on), onclick: () => pick(it) },
      h('span', { class: 'pn-n' }, h('b', { title: it.name }, it.name), it.n > 1 ? h('small', null, `${it.n} ${it.kind === 'bank' ? 'תנועות' : 'שורות'}`) : null),
      h('span', { class: 'pn-bar', 'aria-hidden': 'true' }, h('i', { style: { width: `${max ? (Math.abs(it.total) / max) * 100 : 0}%` } })),
      num(it.kind === 'bank' ? signed(it.total) : ils0(it.total))),
    h('div', { class: 'pn-act' },
      it.kind === 'credit' && it.quick ? h('button', { type: 'button', class: 'btn sm primary', title: `לאשר: ${catName(it.sug)}`, onclick: e => act(e, { cat: it.sug.cat, sub: it.sug.sub, rule: it.pattern }) }, dot(it.sug.cat), catName(it.sug)) : null,
      it.kind === 'auto' ? h('button', { type: 'button', class: 'btn sm primary', onclick: e => act(e, { cat: it.sug.cat, sub: it.sug.sub }) }, 'אישור') : null,
      it.kind === 'credit' ? h('button', { type: 'button', class: 'btn sm', title: `נסגר כ"${UNKNOWN}" ונשאר בהוצאות`, onclick: e => act(e, { cat: UNKNOWN }) }, 'לא זוכר') : null,
      it.kind === 'bank' ? h('button', { type: 'button', class: 'btn sm', onclick: () => pick(it) }, 'מה זה היה?') : null));
}
const catName = s => `${s.cat}${s.sub ? ' · ' + s.sub : ''}`;
const dot = c => h('i', { class: 'pn-dot', style: { background: catColor(c) } });

/* ── הפריט שנבחר ── */
function detailPanel(it, data, redraw) {
  const ids = it.rows.map(r => r.id);
  if (!ui.picked.has(it.key)) ui.picked.set(it.key, new Set(it.sure ? ids : []));
  const sel = ui.picked.get(it.key);
  [...sel].forEach(id => { if (!ids.includes(id)) sel.delete(id); });

  const foot = h('div', { class: 'pn-foot' }), boxes = [];
  const all = h('button', { type: 'button', class: 'btn sm ghost' });
  const sync = () => {
    boxes.forEach(b => { b.cb.checked = b.ids.every(i => sel.has(i)); b.cb.indeterminate = !b.cb.checked && b.ids.some(i => sel.has(i)); });
    all.textContent = sel.size === ids.length ? 'לנקות סימון' : 'לסמן הכול';
    foot.update();
  };
  all.addEventListener('click', () => { if (sel.size === ids.length) sel.clear(); else ids.forEach(i => sel.add(i)); sync(); });
  const box = (list, label) => {
    const cb = h('input', { type: 'checkbox', 'aria-label': label });
    cb.addEventListener('change', () => { list.forEach(i => (cb.checked ? sel.add(i) : sel.delete(i))); sync(); });
    boxes.push({ cb, ids: list });
    return cb;
  };

  const line = r => (it.kind === 'bank' ? bankLine(r) : creditLine(r));
  const bankLine = r => h('label', { class: 'pn-line' }, box([r.id], `${r.desc} ${dm(r.date)}`), num(dm(r.date), 'muted'), h('span', { class: 'pn-cut', title: r.desc }, r.desc,
    r.left !== r.amount ? h('small', null, ` נשאר מתוך ${ils0(r.amount)}, השאר קוזז`) : null), num(ils(r.left, { sign: true }), r.left > 0 ? 'up' : ''));
  const creditLine = r => {
    const fine = ui.fine.has(r.id);
    return h('div', { class: 'pn-lb' },
      h('div', { class: 'pn-line' }, box([r.id], `${r.norm} ${dm(r.date)}`), num(dm(r.date), 'muted'),
        h('span', { class: 'pn-cut', title: r.merchant }, r.norm, h('small', null, ` ${r.installments > 1 ? `תשלום ${r.installment} מתוך ${r.installments}` : r.noteKind === 'refund' ? 'זיכוי' : `כרטיס ${r.card}`}`)),
        num(ils(net(r)), r.charge < 0 ? 'up' : ''),
        h('button', { type: 'button', class: 'btn sm ghost', 'aria-expanded': String(fine), onclick: () => { if (fine) ui.fine.delete(r.id); else ui.fine.add(r.id); redraw(); } }, fine ? 'סגירה' : 'לדייק')),
      fine ? h('div', { class: 'pn-fine' }, fixCell(r, data, redraw)) : null);
  };
  /* כמה בתי עסק באותו פריט: כותרת לכל אחד, והסימון שלה תופס את כל השורות שלו */
  const byName = {};
  if (it.kind !== 'bank') it.rows.forEach(r => (byName[r.norm] = byName[r.norm] || []).push(r));
  const names = Object.keys(byName);
  const lines = names.length > 1
    ? names.map(n => (byName[n].length === 1 ? line(byName[n][0]) : h('div', null,
      h('label', { class: 'pn-line pn-shop' }, box(byName[n].map(r => r.id), n), h('b', null, n), h('small', null, `${byName[n].length} שורות`), num(ils(byName[n].reduce((a, r) => a + net(r), 0)))), byName[n].map(line))))
    : it.rows.map(line);

  const hint = it.kind === 'bank' ? (it.n > 1 ? 'לסמן את התנועות ששייכות יחד. מה שלא מסומן נשאר.' : null)
    : !it.sure ? `"${it.name}" הוא כנראה שם של מקום ולא של עסק, ולכן שום דבר לא סומן.`
      : it.n > 1 ? 'אפשר להוריד סימון: רק המסומן יסווג, והשאר נשאר כאן.' : null;
  if (it.kind === 'bank') bankFoot(foot, it, sel, data, redraw); else creditFoot(foot, it, sel, data, redraw);
  const panel = h('section', { class: 'panel pn-detail' },
    h('div', { class: 'panel-h' }, h('h2', { class: 'pn-cut' }, it.name), h('span', { class: 'chart-note' }, `${plural(it.n, it.kind === 'bank' ? 'תנועה אחת' : 'שורה אחת', it.kind === 'bank' ? 'תנועות' : 'שורות')}, `, num(it.kind === 'bank' ? signed(it.total) : ils0(it.total)))),
    foot,
    h('div', { class: 'panel-b' }, hint || it.n > 1 ? h('div', { class: 'pn-hint' }, h('span', null, hint), it.n > 1 ? all : null) : null, h('div', { class: 'pn-lines' }, lines)));
  sync();
  return panel;
}

/* אשראי: קטגוריה, תג, חד-פעמי, כלל */
function creditFoot(foot, it, sel, data, redraw) {
  const picker = catPicker({ cats: data.cats, cat: it.sug ? it.sug.cat : '', sub: it.sug ? it.sug.sub : '' });
  const tag = h('input', { class: 'btn sm', list: 'sp-taglist', placeholder: 'טיול או אירוע', 'aria-label': 'תג, לא חובה' });
  const once = h('input', { type: 'checkbox' }), memo = h('input', { class: 'btn sm', placeholder: 'על מה זה היה', hidden: true, 'aria-label': 'הערה להוצאה חד-פעמית' });
  const ruleCb = h('input', { type: 'checkbox' });
  ruleCb.checked = it.sure && !!it.pattern;
  const ruleBox = it.pattern ? h('label', { title: `כלל: שם בית העסק מכיל "${it.pattern}". חל רק על קליטות הבאות.` }, ruleCb, ' גם לקניות הבאות') : null;
  once.addEventListener('change', () => { memo.hidden = !once.checked; if (once.checked) { ruleCb.checked = false; memo.focus(); } });
  const go = h('button', { type: 'button', class: 'btn primary' });
  go.addEventListener('click', async () => {
    const { cat, sub } = picker.value();
    if (!cat && !once.checked) { toast('צריך לבחור קטגוריה, או לסמן כחד-פעמי.'); return; }
    const whole = sel.size === it.rows.length, want = it.pattern && ruleCb.checked;
    ui.busy = true; foot.update();
    /* כלל רק כשכל הפריט אושר: אחרת הוא היה תופס בקליטה הבאה גם את מה שהורד */
    await approve({ data, ids: [...sel], cat, sub, tag: tag.value.trim(), rule: cat && want && whole ? it.pattern : null, once: once.checked ? memo.value.trim() : null });
    ui.busy = false;
    redraw();
  });
  foot.update = () => {
    const picked = it.rows.filter(r => sel.has(r.id)), whole = sel.size === it.rows.length;
    go.textContent = picked.length ? `אישור ${plural(picked.length, 'שורה אחת', 'שורות')}, ${ils0(picked.reduce((a, r) => a + net(r), 0))}` : 'לא סומנו שורות';
    go.disabled = !picked.length || ui.busy;
    ruleCb.disabled = !whole;
  };
  foot.append(h('div', { class: 'pn-form' }, picker.el, tag, h('label', { title: 'נספר בצריכה כרגיל. קטגוריה לא חובה.' }, once, ' חד-פעמי'), memo, ruleBox || '', go));
}

/* עו"ש: מה זה היה, ואז פרט אחד לכל היותר */
function bankFoot(foot, it, sel, data, redraw) {
  const kinds = it.side === 'mixed' ? [...V.BANK_KINDS.in, ...V.BANK_KINDS.out] : V.BANK_KINDS[it.side];
  const state = { kind: ui.bankKind.get(it.key) || null };
  const extra = h('div', { class: 'pn-extra' }), chips = h('div', { class: 'pn-kinds', role: 'group', 'aria-label': 'מה זה היה' });
  const go = h('button', { type: 'button', class: 'btn primary' });
  let fields = () => null;                               // null = חסר פרט
  const pickKind = k => { state.kind = k; ui.bankKind.set(it.key, k); show(); foot.update(); };
  chips.append(...kinds.map(k => h('button', { type: 'button', class: 'btn sm', onclick: () => pickKind(k) }, k.label)));
  const show = () => {
    [...chips.children].forEach((b, i) => b.setAttribute('aria-pressed', String(kinds[i] === state.kind)));
    const k = state.kind;
    extra.replaceChildren();
    if (!k) return;
    if (k.offset) { refundBox(extra, it, sel, data, redraw); return; }
    if (k.pick) {
      const p = catPicker({ cats: data.cats });
      extra.append(p.el);
      fields = () => { const { cat, sub } = p.value(); return cat ? { category: cat, subcategory: sub } : null; };
    } else {
      const memo = h('input', { class: 'btn sm', placeholder: k.id === 'gift' ? 'ממי, למשל: ההורים' : 'פירוט, לא חובה', 'aria-label': 'פירוט' });
      extra.append(memo);
      fields = () => ({ category: k.category, subcategory: memo.value.trim() });
    }
    extra.append(go);
  };
  go.addEventListener('click', async () => {
    const f = fields();
    if (!f) { toast('צריך לבחור קטגוריה.'); return; }
    ui.busy = true; foot.update();
    await saveBank({ data, rows: it.rows.filter(r => sel.has(r.id)), fields: { ...f, bucket: state.kind.bucket }, label: state.kind.label, redraw });
    ui.busy = false;
    redraw();
  });
  foot.update = () => {
    const picked = it.rows.filter(r => sel.has(r.id));
    go.textContent = picked.length ? `אישור ${plural(picked.length, 'תנועה אחת', 'תנועות')}, ${signed(picked.reduce((a, r) => a + r.left, 0))}` : 'לא סומנו תנועות';
    go.disabled = !picked.length || ui.busy;
    if (state.kind && state.kind.offset) show();
  };
  show();
  foot.append(chips, extra);
}

async function saveBank({ data, rows, fields, label, redraw, undoFirst = null }) {
  const items = rows.map(r => ({ id: r.id, fields: { ...fields, status: 'ok' } }));
  const before = rows.map(r => ({ id: r.id, fields: { bucket: r.bucket || '', category: r.category || '', subcategory: r.subcategory || '', status: r.status || 'pending' } }));
  try {
    if (fields.bucket === 'צריכה') await ensureCategory(data, fields.category, fields.subcategory);
    await store.patchMany('bank', items);
    applyLocal('bank', items);
    toast(`${plural(rows.length, 'תנועה אחת', 'תנועות')}: ${label}`, { onUndo: async () => {
      try { await store.patchMany('bank', before); applyLocal('bank', before); if (undoFirst) await undoFirst(); redraw(); } catch (e) { toast(`הביטול נכשל: ${e.message || e}`); }
    } });
    return true;
  } catch (e) { toast(`השמירה נכשלה: ${e.message || e}`, { ms: 12000 }); return false; }
}

/* החזר: כסף שנכנס מול ההוצאה שהוא מחזיר. נשמר כמו "קזז" בשורת הוצאה
   (settings/offsets). התנועה נסגרת כשכל הסכום שלה שויך. */
function refundBox(extra, it, sel, data, redraw) {
  const picked = it.rows.filter(r => sel.has(r.id));
  if (picked.length !== 1) { extra.append(h('p', { class: 'small muted' }, 'קיזוז נעשה תנועה אחת בכל פעם. לסמן תנועה אחת.')); return; }
  const b = picked[0], q = h('input', { class: 'btn sm', type: 'search', placeholder: 'חיפוש הוצאה לפי שם', 'aria-label': 'חיפוש הוצאה' }), out = h('div', { class: 'pn-targets' });
  const link = async r => {
    const amount = Math.round(Math.min(b.left, r.charge) * 100) / 100, rest = Math.round((b.left - amount) * 100) / 100;
    try {
      const prev = await setOffset(data, r.id, { amount, src: b.id, note: '' });
      const undo = () => setOffset(data, r.id, prev);
      if (rest > 0) toast(`${r.norm}: קוזזו ${ils(amount)}. נשארו ${ils(rest)} לשייך.`, { onUndo: async () => { try { await undo(); redraw(); } catch (e) { toast(`הביטול נכשל: ${e.message || e}`); } } });
      else await saveBank({ data, rows: [b], fields: { bucket: 'העברה', category: 'כסף שחוזר אליי', subcategory: '' }, label: `קוזז מול ${r.norm}`, redraw, undoFirst: undo });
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
  extra.append(h('span', { class: 'small muted' }, 'על איזו הוצאה ההחזר?'), q, out);
}

/* ── הכתיבה: שורות → קטגוריה, ואופציונלית כלל לעתיד. עם ביטול. ── */
async function approve({ data, ids, cat, sub, tag, rule, once = null }) {
  const before = data.expenses.filter(d => ids.includes(d.id)).map(d => ({ id: d.id, fields: { category: d.category || '', subcategory: d.subcategory || '', tag: d.tag || '', status: d.status || 'pending', ruleId: d.ruleId || '' } }));
  let ruleId = '', ruleCreated = false, marksBefore = null;
  try {
    await ensureCategory(data, cat, sub);
    /* חד-פעמי בלי קטגוריה: השורה עצמה לא משתנה, רק הסימון (והתג) */
    const fields = cat ? { category: cat, subcategory: sub, status: 'ok' } : {};
    if (tag) fields.tag = tag;
    if (rule) {
      ruleId = await docId('r', `${rule.toUpperCase()}|${cat}|${sub}`);
      fields.ruleId = ruleId;
    }
    /* קודם השורות, אחר כך הכלל — כך כישלון בשורות לא משאיר כלל יתום */
    const items = ids.map(id => ({ id, fields }));
    if (Object.keys(fields).length) await store.patchMany('expenses', items);
    applyLocal('expenses', items);
    if (once !== null) marksBefore = await markOneOff(data, ids.map(id => ({ id, note: once })));
    if (rule) {
      const existing = data.rules.find(r => r.id === ruleId && !r.voided && r.active !== false);
      if (!existing) {
        await store.put('rules', ruleId, { active: true, priority: 50, field: 'merchant', match: 'contains', pattern: rule, card: '', category: cat, subcategory: sub, source: 'user' });
        data.rules = data.rules.filter(r => r.id !== ruleId);
        data.rules.push({ id: ruleId, pattern: rule, category: cat, subcategory: sub, source: 'user', active: true, priority: 50 });
        ruleCreated = true;
      }
    }
    toast(`${ids.length} שורות → ${cat || ONEOFF}${sub ? ' · ' + sub : ''}${cat && once !== null ? ` · ${ONEOFF}` : ''}${ruleCreated ? ` · נוצר כלל "${rule}"` : ''}`, {
      onUndo: async () => {
        try {
          if (marksBefore) await markOneOff(data, marksBefore);
          await store.patchMany('expenses', before);
          applyLocal('expenses', before);
          /* מבטלים רק כלל שנוצר באישור הזה — לא כלל שהיה קיים קודם */
          if (ruleCreated) { await store.voidDoc('rules', ruleId); data.rules = data.rules.filter(r => r.id !== ruleId); }
          toast('בוטל. השורות חזרו למצבן הקודם.');
          window.dispatchEvent(new HashChangeEvent('hashchange'));
        } catch (e) { toast(`הביטול נכשל: ${e.message || e}`); }
      },
    });
    return true;
  } catch (e) {
    toast(`השמירה נכשלה: ${e.message || e}.`, { ms: 12000 });
    return false;
  }
}

function tagList(rows) {
  const tags = [...new Set(rows.map(r => r.tag).filter(Boolean))].sort();
  return h('datalist', { id: 'sp-taglist' }, tags.map(t => h('option', { value: t })));
}
