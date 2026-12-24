/* ================================================================
   CASHFLOW — "עו"ש ותזרים": כמה נשאר בחודש, ולאן הלך השאר.
   (יועד, 24.12.2026: הוצאות שוטפות מול חד-פעמיות. טיול הוא חלק
   מהחד-פעמיות, לא עניין בפני עצמו.)

   (1) מה נשאר בחודש ממוצע; (2) נכנס מול יצא, עמודה לחודש; (3) החודש
   שנבחר בארבע שורות; (4) מאיפה נכנס הכסף; (5) התנועות של השורה
   שנבחרה, ושם גם מתקנים. בתחתית, בלחיצה: כסף שזז, וחיובי הכרטיס.

   המספרים: engines/flowView.js, אותו חישוב כמו בבית. כללי הדליים:
   · סילוק כרטיס שיש לו פירוט = העברה. בלי פירוט = הוצאה מרוכזת.
   · ריבית הלוואה לפי ההגדרה בכרטיס ההלוואה.
   · תנועה שלא סווגה לא נספרת, ומחכה ב"לסיווג".
   ================================================================ */
import { h, mount, num } from '../../ui/dom.js';
import { emptyState, errorState, loading, kpi, chip, table } from '../../ui/components.js';
import { stackBars } from '../../ui/stackBars.js';
import { toast } from '../../ui/toast.js';
import { ils } from '../../core/format.js';
import { hrefOf } from '../../core/routes.js';
import * as store from '../../core/store.js';
import * as S from '../../engines/spend.js';
import * as F from '../../engines/flowView.js';
import { loadSpend, applyLocal, markOneOff } from './data.js';
import { head, seg, monthName, monthShort, dm } from './common.js';

const ui = { month: null, range: 6, line: 'all', moved: false, cards: false };
const BUCKETS = ['הכנסה', 'צריכה', 'העברה', 'הון'];
const BUCKET_KIND = { 'הכנסה': 'up', 'צריכה': '', 'העברה': '', 'הון': 'accent' };
const BUCKET_NAME = { 'צריכה': 'הוצאה' };
export const PART = { running: ['שוטפות', 'var(--accent)'], special: ['חד-פעמיות', '#f2b45c'] };
const ils0 = v => ils(v, { digits: 0 });
const signed = v => ils(v, { digits: 0, sign: true });
const short = v => (Math.abs(v) >= 1000 ? `₪${Math.round(v / 100) / 10}K` : `₪${Math.round(v)}`);
const dir = v => (v >= 0 ? 'up' : 'down');

export async function render(el, ctx) {
  mount(el, head('עו"ש ותזרים', ctx.world.question), loading('kpis'), loading('table', 8));
  let data;
  try { data = await loadSpend(); } catch (e) { mount(el, head('עו"ש ותזרים'), errorState({ error: e, onRetry: () => render(el, ctx) })); return; }
  if (!data.bank.length) {
    mount(el, head('עו"ש ותזרים', ctx.world.question), emptyState({
      title: 'אין עדיין תנועות עו"ש במסד', text: 'אחרי קליטת דוח העו"ש יופיע כאן כמה נכנס, כמה יצא וכמה נשאר בכל חודש.',
      actions: [h('a', { class: 'btn primary', href: hrefOf('ingest', 'upload') }, 'לקליטת קובץ')],
    }));
    return;
  }
  draw(el, data);
}

function draw(el, data) {
  const set = patch => { Object.assign(ui, patch); draw(el, data); };
  const eff = S.bankEffective(data.bank, data.expenses, data.loans, data.offsets);
  const every = F.flowMonths(data.bank), months = ui.range && ui.range < every.length ? every.slice(-ui.range) : every;
  if (!months.includes(ui.month)) ui.month = months[months.length - 1];
  const flows = months.map(month => F.monthFlow({ month, bank: eff, rows: data.rows, oneOff: data.oneOff }));
  const partial = F.partialMonth(data.bank), avg = F.averages(flows, partial);
  const f = flows.find(x => x.month === ui.month);
  const open = S.bankPending(data.bank).reduce((a, g) => a + g.rows.length, 0);
  const span = avg && (avg.n === 1 ? monthName(avg.from) : `${monthName(avg.from)} עד ${monthName(avg.to)}`);

  mount(el,
    head('עו"ש ותזרים', null, every.length > 6 ? seg([[6, '6 חודשים'], [0, 'הכול']], ui.range, v => set({ range: v }), 'טווח') : null),
    h('div', { class: 'strip lead' },
      kpi({ label: 'נשאר בחודש ממוצע', value: avg ? signed(avg.left) : '—', cls: avg ? dir(avg.left) : '', ctx: span || 'אין עדיין חודש שלם' }),
      kpi({ label: 'בלי הוצאות חד-פעמיות', value: avg ? signed(avg.leftRunning) : '—', cls: avg ? dir(avg.leftRunning) : '', size: 'sm', ctx: avg ? ['חד-פעמיות: ', num(ils0(avg.special)), ' בחודש ממוצע'] : null }),
      kpi({ label: 'תנועות שעוד לא סווגו', value: String(open), size: 'sm', cls: open ? 'attn' : '', ctx: open ? ['לא נספרות עד שמחליטים. ', h('a', { href: hrefOf('spend', 'pending') }, 'לסיווג')] : 'הכול סווג' })),
    h('div', { class: 'one one-flow' },
      chartPanel(flows, partial, set), monthPanel(f, partial, set), sourcesPanel(flows), rowsPanel(f, data, set, () => draw(el, data))),
    h('div', { class: 'feet' }, movedPanel(eff, every), cardsPanel(eff)));
}

/* ── נכנס מול יצא ── */
function chartPanel(flows, partial, set) {
  const items = flows.map(f => ({ key: f.month, name: monthName(f.month), label: monthShort(f.month), total: f.running + f.special,
    parts: { running: f.running, special: f.special }, mark: f.income, foot: { text: `${f.left > 0 ? '+' : '−'}${short(Math.abs(f.left))}`, cls: dir(f.left) } }));
  const read = h('div', { class: 'sb-read' });
  const show = key => {
    const f = flows.find(x => x.month === key);
    read.replaceChildren(h('b', null, monthName(key)), h('span', null, h('i', { class: 'ln' }), 'נכנס ', num(ils0(f.income))),
      ...Object.keys(PART).map(k => h('span', null, h('i', { style: { background: PART[k][1] } }), PART[k][0], ' ', num(ils0(f[k])))));
  };
  show(ui.month);
  return h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h2', null, 'נכנס מול יצא'), read),
    h('div', { class: 'panel-b fit' }, stackBars({ items, order: ['running', 'special'], color: k => PART[k][1], format: short, selected: ui.month,
      onPick: k => set({ month: k }), onHover: k => show(k || ui.month), label: 'נכנס מול יצא לפי חודש' })),
    h('p', { class: 'small muted sb-note' }, `העמודה היא מה שיצא, הקו הוא מה שנכנס, ומתחת: כמה נשאר. לפי מועד החיוב.${partial && flows.some(f => f.month === partial.month) ? ` ${monthName(partial.month)} נקלט עד ${dm(partial.until)}.` : ''}`));
}

/* ── החודש שנבחר: ארבע שורות, לחיצה מציגה את התנועות שלהן ── */
function monthPanel(f, partial, set) {
  const max = Math.max(1, f.income, f.running, f.special);
  const line = (key, label, v, color, text, cls = '') => h('button', { type: 'button', class: 'fl-line', 'aria-pressed': String(ui.line === key), onclick: () => set({ line: ui.line === key ? 'all' : key }) },
    h('span', null, label), h('span', { class: 'sp-track' }, v > 0 ? h('i', { style: { width: `${Math.max(1, (v / max) * 100)}%`, background: color } }) : null), num(text, cls));
  const cut = partial && partial.month === f.month;
  return h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h2', null, monthName(f.month)), cut ? h('span', { class: 'chart-note' }, `נקלט עד ${dm(partial.until)}`) : null),
    h('div', { class: 'panel-b' },
      line('in', 'נכנס', f.income, 'var(--up)', signed(f.income), 'up'),
      line('running', 'הוצאות שוטפות', f.running, PART.running[1], signed(-f.running)),
      line('special', 'הוצאות חד-פעמיות', f.special, PART.special[1], signed(-f.special)),
      h('div', { class: 'fl-line sum' }, h('b', null, 'נשאר'), h('span'), num(signed(f.left), dir(f.left))),
      cut && (f.expIncome || f.expSpend) ? h('p', { class: 'small muted' }, 'עוד צפוי עד סוף החודש, לפי החודש הקודם: ',
        [f.expIncome ? ['נכנס ', num(ils0(f.expIncome))] : null, f.expIncome && f.expSpend ? ', ' : null, f.expSpend ? ['יוצא ', num(ils0(f.expSpend))] : null], '.') : null,
      f.creditKnown ? null : h('p', { class: 'small muted' }, 'אין פירוט אשראי לחודש הזה. חיובי הכרטיס נספרים כסכום אחד, בשוטפות.')));
}

/* ── מאיפה נכנס הכסף ── */
function sourcesPanel(flows) {
  const src = F.incomeSources(flows);
  return h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h2', null, 'מאיפה נכנס הכסף')),
    h('div', { class: 'panel-b flush' }, src.length ? table({
      columns: [{ key: 'label', label: 'מקור', render: g => h('span', { class: 'sp-clip', title: g.label }, g.label) },
        ...flows.map((f, i) => ({ key: f.month, label: monthShort(f.month), num: true, render: g => num(g.per[i] ? ils0(g.per[i]) : '—', g.per[i] ? '' : 'muted') }))],
      rows: src, rowKey: g => g.key,
    }) : h('p', { class: 'small muted', style: { padding: '12px 16px' } }, 'לא נכנס כסף בחודשים האלה.')));
}

/* ── התנועות של החודש ── */
const LINES = [['all', 'כל תנועות העו"ש'], ['in', 'נכנס'], ['running', 'שוטפות'], ['special', 'חד-פעמיות']];
function rowsPanel(f, data, set, redraw) {
  const bankRows = [...f.incomeRows.map(x => x.row), ...[...f.runningRows, ...f.specialRows].filter(x => !x.credit).map(x => x.row), ...f.movedRows, ...f.openRows];
  const byDate = (a, b) => b.date.localeCompare(a.date) || a.amount - b.amount;
  const asBank = r => ({ id: r.id, bank: r, date: r.date, desc: r.desc, v: r.amount });
  const parts = k => F.compact(f[`${k}Rows`]).map(x => (x.kind === 'bank' ? asBank(x.row) : { id: `c-${x.label}`, date: '', desc: x.label, n: x.n, v: -x.v }));
  const rows = ui.line === 'all' ? bankRows.sort(byDate).map(asBank) : ui.line === 'in' ? f.incomeRows.map(x => x.row).sort(byDate).map(asBank) : parts(ui.line);
  const col = {
    date: { key: 'date', label: 'תאריך', render: r => (r.bank ? num(dm(r.date), 'muted') : h('span', { class: 'small muted' }, 'אשראי')) },
    desc: { key: 'desc', label: 'תיאור', render: r => h('span', { class: 'sp-clip', title: r.desc }, r.desc, r.n ? h('span', { class: 'small muted' }, r.n === 1 ? ' שורה אחת' : ` ${r.n} שורות`) : null) },
    v: { key: 'v', label: 'סכום', num: true, render: r => num(ils(r.v, { sign: true }), r.v > 0 ? 'up' : '') },
    b: { key: 'b', label: 'נספר כ', render: r => { const b = r.bank && r.bank.effBucket; return b ? chip(BUCKET_NAME[b] || b, BUCKET_KIND[b]) : chip(r.bank ? 'לא סווג' : 'הוצאה', r.bank ? 'attn' : ''); } },
  };
  const credit = rows.some(r => !r.bank);
  return h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h2', null, `התנועות, ${monthName(f.month)}`), h('div', { class: 'tools' }, seg(LINES, ui.line, v => set({ line: v }), 'מה מוצג'))),
    h('div', { class: 'panel-b flush' }, rows.length ? table({ columns: ui.line === 'all' ? [col.date, col.desc, col.v, col.b] : [col.date, col.desc, col.v], rows,
      onRow: (r, tr) => (r.bank ? editRow(r.bank, tr, data, redraw) : (location.hash = hrefOf('spend', 'breakdown').slice(1))) })
      : h('p', { class: 'small muted', style: { padding: '12px 16px' } }, 'אין תנועות כאלה בחודש הזה.')),
    h('p', { class: 'small muted sb-note' }, credit ? 'לחיצה על תנועת עו"ש פותחת תיקון. שורות אשראי מתקנים ב"על מה הוצאנו".' : 'לחיצה על תנועה פותחת תיקון: סוג, קטגוריה, וסימון חד-פעמית.'));
}

function editRow(r, tr, data, redraw) {
  const next = tr.nextElementSibling;
  if (next && next.classList.contains('detail')) { next.remove(); return; }
  tr.parentElement.querySelectorAll('tr.detail').forEach(x => x.remove());
  const was = !!(data.oneOff && data.oneOff.items && data.oneOff.items[r.id]);
  const b = h('select', { class: 'btn sm', 'aria-label': 'סוג' }, h('option', { value: '' }, 'סוג…'), BUCKETS.map(x => h('option', { value: x, selected: x === r.bucket ? true : null }, BUCKET_NAME[x] || x)));
  const cat = h('input', { class: 'btn sm', value: r.category || '', placeholder: 'קטגוריה', 'aria-label': 'קטגוריה' });
  const sub = h('input', { class: 'btn sm', value: r.subcategory || '', placeholder: 'תת-קטגוריה', 'aria-label': 'תת-קטגוריה' });
  const once = h('input', { type: 'checkbox', checked: was ? true : null });
  const onceBox = h('label', { class: 'small fl-once' }, once, 'חד-פעמית');
  const sync = () => { onceBox.hidden = b.value !== S.BUCKET.consume; };
  b.addEventListener('change', sync); sync();
  const save = h('button', { type: 'button', class: 'btn sm primary' }, 'שמירה');
  save.addEventListener('click', async () => {
    if (!b.value) { toast('צריך לבחור סוג. בלי סוג התנועה לא נספרת.'); return; }
    save.disabled = true;
    const items = [{ id: r.id, fields: { bucket: b.value, category: cat.value.trim(), subcategory: sub.value.trim(), status: 'ok' } }];
    const mark = once.checked && b.value === S.BUCKET.consume;
    try {
      await store.patchMany('bank', items); applyLocal('bank', items);
      if (mark !== was) await markOneOff(data, [{ id: r.id, note: mark ? '' : null }]);
      toast('נשמר.'); redraw();
    } catch (e) { save.disabled = false; toast(`השמירה נכשלה: ${e.message || e}`); }
  });
  const why = [r.effWhy || (r.status === 'ok' ? '' : r.ruleId ? `סווג לפי כלל (${r.ruleId})` : ''), r.settlesCard ? `סילוק כרטיס ${r.settlesCard}: הסוג בפועל נקבע מול הפירוט` : ''].filter(Boolean).join('. ');
  tr.after(h('tr', { class: 'detail' }, h('td', { colspan: String(tr.children.length) }, h('div', { class: 'sp-fix' }, b, cat, sub, onceBox, save), why ? h('p', { class: 'small muted' }, why) : null)));
}

/* ── לא הכנסה ולא הוצאה ── */
function fold(key, title, body) {
  const box = h('details', { class: 'fold foot sp-extra', open: ui[key] ? true : null }, h('summary', null, title), body);
  box.addEventListener('toggle', () => { ui[key] = box.open; });
  return box;
}

function movedPanel(eff, months) {
  const flow = S.cashflow(eff).filter(x => months.includes(x.month));
  const cell = (k, label) => ({ key: k, label, num: true, render: x => num(x[k] ? signed(x[k]) : '—', 'muted') });
  return fold('moved', 'כסף שזז, לא הכנסה ולא הוצאה: העברות, תיקים והלוואות', h('div', null, table({
    columns: [{ key: 'month', label: 'חודש', render: x => monthName(x.month) }, cell('transfer', 'העברות וסילוק כרטיסים'), cell('capital', 'תיקי השקעות וקרן הלוואות'), cell('pending', 'עוד לא סווג')],
    rows: flow.slice().reverse(), rowKey: x => x.month }),
  h('p', { class: 'small muted' }, 'היתרות והתנאים: ', h('a', { href: hrefOf('spend', 'loans') }, 'למסך ההלוואות'))));
}

function cardsPanel(eff) {
  const rec = eff.filter(r => r.rec).map(r => ({ ...r.rec, id: r.id })).sort((a, b) => b.date.localeCompare(a.date));
  if (!rec.length) return null;
  const gaps = rec.filter(x => x.status === 'gap').length, bare = rec.filter(x => x.status === 'no-detail').length;
  const st = x => (x.status === 'match' ? chip('תואם', 'up') : x.status === 'gap' ? chip(`פער ${ils(x.gap)}`, 'down') : chip('בלי פירוט, נספר כסכום אחד', 'attn'));
  return fold('cards', `חיובי הכרטיס מול הפירוט: ${[gaps ? `${gaps} עם פער` : '', bare ? `${bare} בלי פירוט` : ''].filter(Boolean).join(', ') || 'הכול תואם'}`, table({
    columns: [
      { key: 'date', label: 'יום חיוב', render: x => num(dm(x.date)) }, { key: 'card', label: 'כרטיס', render: x => num(x.card) },
      { key: 'bank', label: 'בעו"ש', num: true, render: x => num(ils(x.bank)) },
      { key: 'detail', label: 'בפירוט', num: true, render: x => num(x.detail === null ? '—' : ils(x.detail), x.detail === null ? 'muted' : '') },
      { key: 'st', label: 'מצב', render: st }], rows: rec }));
}
