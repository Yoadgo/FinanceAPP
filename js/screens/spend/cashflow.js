/* ================================================================
   CASHFLOW — "עו"ש ותזרים": כמה נשאר בחודש, ולאן הלך השאר.
   (יועד, 24.12.2026: הוצאות שוטפות מול חד-פעמיות. טיול הוא חלק
   מהחד-פעמיות, לא עניין בפני עצמו.)

   (1) מה נשאר בחודש ממוצע; (2) נכנס מול יצא, עמודה לחודש; (3) החודש
   שנבחר בארבע שורות; (4) העו"ש לפי סוג וחודש: נכנס, הוצאות, ומה שלא
   נספר; (5) התנועות של השורה או הסוג שנבחרו, ושם גם
   מתקנים. בתחתית, בלחיצה: כסף שזז, וחיובי הכרטיס.

   המספרים: engines/flowView.js, אותו חישוב כמו בבית. כללי הדליים:
   · סילוק כרטיס שיש לו פירוט = העברה. בלי פירוט = הוצאה מרוכזת.
   · ריבית הלוואה = חלק מההחזר, לא הוצאה.
   · תנועה שלא סווגה לא נספרת, ומחכה ב"לסיווג".
   ================================================================ */
import { mergeBounced } from '../../engines/cheques.js';
import { h, mount, num } from '../../ui/dom.js';
import { emptyState, errorState, loading, kpi, chip, table } from '../../ui/components.js';
import { stackBars } from '../../ui/stackBars.js';
import { swipeMonth } from '../../ui/gestures.js';
import { ils, todayIso } from '../../core/format.js';
import { hrefOf } from '../../core/routes.js';
import * as S from '../../engines/spend.js';
import * as F from '../../engines/flowView.js';
import { coverage, daysOf, isFull } from '../../engines/month.js';
import { kindOf, guessBank } from '../../engines/pendingView.js';
import { loadSpend, bankNote } from './data.js';
import { bankForm, noteForm } from './bankTools.js';
import { monthForecast, rangeNote } from '../homeSaving.js';
import { currentMonth } from '../../engines/savingsPicture.js';
import { loansView } from '../../engines/loans.js';
import { houseView } from '../../engines/house.js';
import { head, monthRule, seg, monthName, monthShort, dm } from './common.js';

const ui = { month: null, range: 6, line: 'all', dir: 'in', type: null, moved: false, cards: false };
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
  /* קישור לחודש: #/spend/cashflow/2026-11 */
  const m = String(location.hash).split('/')[3];
  if (/^\d{4}-\d{2}$/.test(m || '')) Object.assign(ui, { month: m, type: null, line: 'all', range: F.flowMonths(data.bank).slice(-6).includes(m) ? ui.range : 0 });
  draw(el, data);
}

function draw(el, data) {
  const set = patch => { Object.assign(ui, patch); draw(el, data); };
  const { eff, flows: all } = F.flowsOf(data), every = all.map(f => f.month);
  const flows = ui.range && ui.range < every.length ? all.slice(-ui.range) : all, months = flows.map(f => f.month);
  const cover = coverage(eff, data.bankTo), isDone = m => isFull(m, cover), full = F.fullMonths(all, eff, data.bankTo);
  /* נפתח על החודש האחרון שהושלם */
  if (!months.includes(ui.month)) ui.month = full.length && months.includes(full[full.length - 1].month) ? full[full.length - 1].month : months[months.length - 1];
  const avg = F.averages(full), back = F.looseRefunds(eff);
  const f = flows.find(x => x.month === ui.month);
  const open = S.bankPending(data.bank).reduce((a, g) => a + g.rows.length, 0);
  const span = avg && (avg.n === 1 ? monthName(avg.from) : `${monthName(avg.from)} עד ${monthName(avg.to)}`);

  /* הצפי של החודש שרץ: אותו חישוב ואותם מספרים כמו ב"חיסכון" */
  const today = todayIso(), next = f.month === currentMonth(today) ? nextOf(data, eff, all, today) : null;

  mount(el,
    head('עו"ש ותזרים', monthRule(ui.month, isDone(ui.month)), every.length > 6 ? seg([[6, '6 חודשים'], [0, 'הכול']], ui.range, v => set({ range: v }), 'טווח') : null),
    h('div', { class: `strip lead${back.n ? ' four' : ''}` },
      kpi({ label: 'נשאר בחודש ממוצע', value: avg ? signed(avg.left) : '—', cls: avg ? dir(avg.left) : '', ctx: [span || 'אין עדיין חודש שלם', avg && avg.specialIn ? ['. מזה ', num(ils0(avg.specialIn)), ' מתנות והחזרי ביטוח'] : null] }),
      kpi({ label: 'בלי חד-פעמיות', value: avg ? signed(avg.leftRunning) : '—', cls: avg ? dir(avg.leftRunning) : '', size: 'sm', ctx: avg ? ['הוצאות: ', num(ils0(avg.special)), avg.specialIn ? [', הכנסות: ', num(ils0(avg.specialIn))] : null, ' בחודש ממוצע'] : null }),
      kpi({ label: 'תנועות שעוד לא סווגו', value: String(open), size: 'sm', cls: open ? 'attn' : '', ctx: open ? ['לא נספרות עד שמחליטים. ', h('a', { href: hrefOf('spend', 'pending') }, 'לסיווג')] : 'הכול סווג' }),
      back.n ? kpi({ label: 'החזרים שעוד לא קוזזו', value: ils0(back.sum), size: 'sm', cls: 'attn', ctx: ['ההוצאה שלהם נספרת במלואה. ', h('button', { type: 'button', class: 'linkish', onclick: () => set({ dir: 'moved', type: F.REFUND, range: 0 }) }, 'להציג')] }) : null),
    h('div', { class: 'one one-flow' },
      chartPanel(flows, isDone, set), monthPanel(f, isDone(f.month), (cover && cover.short[f.month]) || [], set, months, el, next), typesPanel(flows, set), rowsPanel(f, flows, data, set, () => draw(el, data))),
    h('div', { class: 'feet' }, movedPanel(eff, every), cardsPanel(eff)));
}

/* ── נכנס מול יצא ── */
function chartPanel(flows, isDone, set) {
  const items = flows.map(f => ({ key: f.month, name: monthName(f.month), label: monthShort(f.month), total: f.running + f.special,
    parts: { running: f.running, special: f.special }, mark: f.income, foot: !isDone(f.month) ? { text: 'חלקי' } : { text: `${f.left > 0 ? '+' : '−'}${short(Math.abs(f.left))}`, cls: dir(f.left) } }));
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
      onPick: k => set({ month: k, type: null }), onHover: k => show(k || ui.month),
      tip: { name: k => PART[k][0], format: ils0, total: 'יצא', mark: 'נכנס' }, label: 'נכנס מול יצא לפי חודש' })),
    h('p', { class: 'small muted sb-note' }, `העמודה היא מה שיצא, הקו הוא מה שנכנס, ומתחת: כמה נשאר.`));
}

function nextOf(data, eff, flows, today) {
  const V = loansView(data.bank, data.loans, today), house = houseView({ doc: data.house, bank: data.bank, loans: V, today });
  const { base, back } = monthForecast({ spend: data, eff, flows, loans: V.loans, stations: house ? house.stations : [], today });
  return { ...base, note: rangeNote(back) };
}

/* ── החודש שנבחר: ארבע שורות, לחיצה מציגה את התנועות שלהן ── */
/* short = כרטיסים שהחיוב שלהם ירד, והפירוט שלהם במסד חלקי */
function monthPanel(f, done, short, set, months, root, next) {
  const max = Math.max(1, f.income, f.running, f.special);
  const line = (key, label, v, color, text, cls = '') => h('button', { type: 'button', class: 'fl-line', 'aria-pressed': String(ui.line === key && !ui.type), onclick: () => set({ line: ui.line === key && !ui.type ? 'all' : key, type: null }) },
    h('span', null, label), h('span', { class: 'sp-track' }, v > 0 ? h('i', { style: { width: `${Math.max(1, (v / max) * 100)}%`, background: color } }) : null), num(text, cls));
  const panel = h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h2', null, monthName(f.month)), !done ? h('span', { class: 'chart-note' }, 'חלקי, עוד לא נקלט כולו') : null),
    h('div', { class: 'panel-b' },
      line('in', 'נכנס', f.income, 'var(--up)', signed(f.income), 'up'),
      line('running', 'הוצאות שוטפות', f.running, PART.running[1], signed(-f.running)),
      line('special', 'הוצאות חד-פעמיות', f.special, PART.special[1], signed(-f.special)),
      h('div', { class: 'fl-line sum' }, h('b', null, 'נשאר'), h('span'), done ? num(signed(f.left), dir(f.left)) : h('span', { class: 'small muted' }, short.length ? 'ייוודע אחרי השלמת הפירוט' : `ייוודע אחרי ${dm(daysOf(f.month).to)}`)),
      short.length ? h('p', { class: 'small muted' }, `חסר פירוט אשראי: ${short.map(x => `${x.card === 'כאל' ? 'כאל' : `כרטיס ${x.card}`}, ${ils0(x.missing)}`).join('. ')}. הסכום ירד בבנק, אבל עוד לא נספר בהוצאות.`) : null,
      f.saved ? h('p', { class: 'small muted' }, 'לחיסכון ולתיק עברו ', num(ils0(f.saved)), '. זו לא הוצאה.') : null,
      f.specialIn ? h('p', { class: 'small muted' }, 'מתוך מה שנכנס, ', num(ils0(f.specialIn)), ' הם מתנות והחזרי ביטוח. הם נספרים בחודש הזה, ולא ממשיכים לתחזית.') : null,
      next ? h('p', { class: 'small muted' }, 'צפוי להיכנס בכל החודש: ', num(ils0(next.income)), '. עוד צפוי לצאת: ', num(ils0(next.known + next.est)), ' (ידוע מראש ', num(ils0(next.known)), ', אומדן ', num(ils0(next.est)), '). צפוי להישאר, לפני העברה לחיסכון: ', num(signed(next.before)), next.lo === null ? '' : [' (בין ', num(signed(next.lo)), ' ל-', num(signed(next.hi)), `, ${next.note})`], '. ', h('a', { href: hrefOf('save', 'saving') }, 'לפירוט הצפי')) : null,
      f.creditKnown ? null : h('p', { class: 'small muted' }, !done ? 'קניות האשראי של החודש עוד לא נקלטו.' : 'אין פירוט אשראי לחודש הזה. חיובי הכרטיס נספרים כסכום אחד, בשוטפות.')));
  const i = months.indexOf(f.month), go = m => (m ? () => set({ month: m, type: null }) : null);
  panel.querySelector('h2').append(swipeMonth(panel, { older: go(months[i - 1]), newer: go(months[i + 1]), root }));
  return panel;
}

/* ── תנועות העו"ש לפי סוג וחודש. לחיצה על סוג מציגה את התנועות שלו ── */
const DIRS = { in: ['נכנס', F.incomeSources, 'מקור', 'לא נכנס כסף בחודשים האלה.'], out: ['הוצאות מהחשבון', F.outTypes, 'הוצאה', 'אין הוצאות ששולמו מהחשבון.'],
  moved: ['לא נספר', F.movedTypes, 'לאן עבר הכסף', 'אין כסף שזז.'] };
function typesPanel(flows, set) {
  const [, make, title, none] = DIRS[ui.dir], list = make(flows), show = v => (ui.dir === 'moved' ? signed(v) : ils0(v));
  return h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h2', null, 'העו"ש לפי סוג'), h('div', { class: 'tools' }, seg(Object.entries(DIRS).map(([k, v]) => [k, v[0]]), ui.dir, v => set({ dir: v, type: null }), 'איזה כסף'))),
    h('div', { class: 'panel-b flush' }, list.length ? table({
      columns: [{ key: 'label', label: title, render: g => h('span', { class: 'sp-clip', title: g.label }, ui.type === g.key ? h('b', null, g.label) : g.label) },
        ...flows.map((f, i) => ({ key: f.month, label: monthShort(f.month), num: true, render: g => num(g.per[i] ? show(g.per[i]) : '—', g.per[i] ? '' : 'muted') })),
        { key: 'sum', label: 'סה"כ', num: true, render: g => h('b', null, num(show(g.sum))) }],
      rows: list, rowKey: g => g.key, onRow: g => set({ type: ui.type === g.key ? null : g.key }),
    }) : h('p', { class: 'small muted', style: { padding: '12px 16px' } }, none)),
    ui.dir === 'out' ? h('p', { class: 'small muted sb-note' }, 'בלי חיובי הכרטיס. הכול יחד, לפי קטגוריה: ב"על מה הוצאנו".') : null);
}

/* ── התנועות של החודש ── */
const LINES = [['all', 'כל תנועות העו"ש'], ['in', 'נכנס'], ['running', 'שוטפות'], ['special', 'חד-פעמיות']];
function rowsPanel(f, flows, data, set, redraw) {
  const type = ui.type && DIRS[ui.dir][1](flows).find(g => g.key === ui.type);
  const bankRows = [...f.incomeRows.map(x => x.row), ...[...f.runningRows, ...f.specialRows].filter(x => !x.credit).map(x => x.row), ...f.movedRows, ...f.openRows];
  const byDate = (a, b) => b.date.localeCompare(a.date) || a.amount - b.amount;
  const asBank = r => ({ id: r.id, bank: r, date: r.date, desc: r.desc, v: r.amount });
  /* שיק שחזר: שורה אחת של 0, במקום השיק וההחזרה */
  const lines = list => mergeBounced(list.sort(byDate)).map(({ row, bounced: b }) => (b ? { ...asBank(row), desc: `שיק ${b.no} שחזר`, v: 0, sub: `${ils0(b.amount)}, ירד ${dm(b.out)} וחזר ${dm(b.back)}` } : asBank(row)));
  const parts = k => F.compact(f[`${k}Rows`]).map(x => (x.kind === 'bank' ? asBank(x.row) : { id: `c-${x.label}`, date: '', desc: x.label, n: x.n, v: -x.v }));
  const rows = type ? lines(type.rows.slice()) : ui.line === 'all' ? lines(bankRows) : ui.line === 'in' ? f.incomeRows.map(x => x.row).sort(byDate).map(asBank) : parts(ui.line);
  const col = {
    date: { key: 'date', label: 'תאריך', render: r => (r.bank ? num(dm(r.date), 'muted') : h('span', { class: 'small muted' }, 'אשראי')) },
    desc: { key: 'desc', label: 'תיאור', render: r => h('span', { class: 'sp-clip', title: r.desc }, r.desc, r.n ? h('span', { class: 'small muted' }, r.n === 1 ? ' שורה אחת' : ` ${r.n} שורות`) : null, r.sub ? h('span', { class: 'small muted' }, ` ${r.sub}`) : null, r.bank && r.bank.forMonth ? h('span', { class: 'small muted' }, ` שויכה ל${monthName(r.bank.forMonth)}`) : null, r.bank && bankNote(data, r.id) ? h('span', { class: 'small muted' }, ` ${bankNote(data, r.id)}`) : null) },
    v: { key: 'v', label: 'סכום', num: true, render: r => num(ils(r.v, { sign: true }), r.v > 0 ? 'up' : '') },
    b: { key: 'b', label: 'נספר כ', render: r => { const b = r.bank && r.bank.effBucket; return r.sub ? chip('לא נספר') : b ? chip(BUCKET_NAME[b] || b, BUCKET_KIND[b]) : chip(r.bank ? 'לא סווג' : 'הוצאה', r.bank ? 'attn' : ''); } },
  };
  const credit = rows.some(r => !r.bank);
  return h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h2', null, type ? `התנועות, ${type.label}` : `התנועות, ${monthName(f.month)}`), h('div', { class: 'tools' }, type
      ? h('button', { type: 'button', class: 'btn sm', onclick: () => set({ type: null }) }, `חזרה ל${monthName(f.month)}`) : seg(LINES, ui.line, v => set({ line: v }), 'מה מוצג'))),
    h('div', { class: 'panel-b flush' }, rows.length ? table({ columns: ui.line === 'all' && !type ? [col.date, col.desc, col.v, col.b] : [col.date, col.desc, col.v], rows,
      onRow: (r, tr) => (r.bank ? editRow(r.bank, tr, data, redraw) : (location.hash = `${hrefOf('spend', 'breakdown').slice(1)}/${f.month}`)) })
      : h('p', { class: 'small muted', style: { padding: '12px 16px' } }, 'אין תנועות כאלה בחודש הזה.')),
    h('p', { class: 'small muted sb-note' }, credit ? 'לחיצה על תנועת עו"ש פותחת תיקון. שורות אשראי מתקנים ב"על מה הוצאנו".' : 'לחיצה על תנועה פותחת תיקון: סוג, הערה, קיזוז וחד-פעמית.'));
}

function editRow(r, tr, data, redraw) {
  const next = tr.nextElementSibling;
  if (next && next.classList.contains('detail')) { next.remove(); return; }
  tr.parentElement.querySelectorAll('tr.detail').forEach(x => x.remove());
  const doc = data.bank.find(x => x.id === r.id), row = { ...doc, left: Math.round((doc.amount - (r.offsetUsed || 0)) * 100) / 100 };
  const kind = kindOf(doc), guess = kind ? null : guessBank(doc);
  const body = doc.settlesCard || (r.cheque && r.cheque.state === 'bounced') ? noteForm(row, data, redraw)
    : bankForm({ picked: () => [row], side: doc.amount > 0 ? 'in' : 'out', start: kind ? { kind, cat: doc.category, sub: doc.subcategory } : !doc.bucket ? guess : null, data, redraw }).el;
  const now = doc.bucket && !kind && !doc.settlesCard ? `עכשיו: ${[BUCKET_NAME[doc.bucket] || doc.bucket, doc.category].filter(Boolean).join(', ')}` : '';
  const why = [now, r.effWhy || (doc.status === 'ok' || !doc.ruleId ? '' : `סווג לבד לפי ${doc.ruleId}`), doc.settlesCard ? `חיוב כרטיס ${doc.settlesCard}: הסוג נקבע מול הפירוט` : ''].filter(Boolean).join('. ');
  const box = h('tr', { class: 'detail' }, h('td', { colspan: String(tr.children.length) }, body, why ? h('p', { class: 'small muted' }, why) : null));
  tr.after(box);
  box.scrollIntoView({ block: 'nearest' });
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
  h('p', { class: 'small muted' }, 'היתרות והתנאים: ', h('a', { href: hrefOf('save', 'loans') }, 'למסך ההלוואות'))));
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
