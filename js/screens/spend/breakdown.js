/* ================================================================
   BREAKDOWN — "על מה הוצאנו". העיצוב שיועד בחר (24.12.2026): צבע רק
   בנגיעות. (1) חודש רגיל; (2) חודשים, מחולקים לרגיל / טיולים / חד-פעמי;
   (3) טבלה אחת להשוואה: חודש מול הממוצע, 3 חודשים מול 3, או כל
   התקופה; (4) הקטגוריה שנבחרה, בחלק משלה.

   כל המספרים מאותה רשימה: שורות האשראי (S.consumeRows) ומה ששולם ישר
   מהחשבון (F.bankConsume). כל חודש שווה להוצאות ב"עו"ש ותזרים"
   (בדיקה). רק חודשים שיש להם פירוט אשראי. הטבלה
   נפתחת על ההוצאות הרגילות, כדי שטיול לא יסתיר את השוטף.

   לא נספרים: העברות, הון, זוג עסקה וביטול. סילוק כרטיס — הפירוט הוא
   ההוצאה. העברות והון מוצגים בתחתית, בלחיצה, ושם מתקנים ומקזזים.
   ================================================================ */
import { h, mount, num } from '../../ui/dom.js';
import { emptyState, errorState, loading, kpi, chip, table } from '../../ui/components.js';
import { stackBars } from '../../ui/stackBars.js';
import { swipeMonth } from '../../ui/gestures.js';
import { toast } from '../../ui/toast.js';
import { ils, pct } from '../../core/format.js';
import { hrefOf } from '../../core/routes.js';
import * as store from '../../core/store.js';
import * as S from '../../engines/spend.js';
import * as V from '../../engines/spendView.js';
import * as F from '../../engines/flowView.js';
import { coverage, isFull } from '../../engines/month.js';
import { loadSpend, applyLocal } from './data.js';
import { head, monthRule, seg, catColor, monthName, monthShort, dm, bar } from './common.js';
import { rowsTable } from './rowTools.js';

/* open: undefined = הקבוצה הגדולה פתוחה, null = נסגרה בלחיצה */
const ui = { range: 12, kind: 'regular', month: null, view: 'month', slice: 'cat', open: undefined, more: false, extra: false, moved: false };
const ils0 = v => ils(v, { digits: 0 });
const short = v => (Math.abs(v) >= 1000 ? `₪${Math.round(v / 100) / 10}K` : `₪${Math.round(v)}`);
const KIND = { regular: ['שוטפות', 'var(--accent)'], trip: ['טיולים', '#8fb2f7'], oneoff: ['חד-פעמיות', '#f2b45c'] };
const SLICE = [['cat', 'קטגוריה'], ['merchant', 'בית עסק'], ['trip', 'טיול'], ['card', 'כרטיס']];
const TOP = 10;

export async function render(el, ctx) {
  mount(el, head('על מה הוצאנו', ctx.world.question), loading('kpis'), loading('card'));
  let data;
  try { data = await loadSpend(); } catch (e) { mount(el, head('על מה הוצאנו'), errorState({ error: e, onRetry: () => render(el, ctx) })); return; }
  if (!data.rows.length) {
    mount(el, head('על מה הוצאנו', ctx.world.question), emptyState({
      title: 'אין עדיין הוצאות במסד', text: 'אחרי העברה מהגיליון או קליטת פירוט אשראי — כאן יופיע לאן הלך הכסף, לפי קטגוריה וחודש.',
      actions: [h('a', { class: 'btn primary', href: hrefOf('ingest', 'migrate') }, 'להעברה מהגיליון')],
    }));
    return;
  }
  /* קישור מהבית ומהעו"ש: #/spend/breakdown/2026-11 */
  const m = String(location.hash).split('/')[3];
  if (/^\d{4}-\d{2}$/.test(m || '')) Object.assign(ui, { month: m, view: 'month', slice: 'cat', kind: 'regular', open: undefined, range: S.months(data.rows, 'month').slice(-12).includes(m) ? ui.range : 0 });
  draw(el, data);
}

function draw(el, data) {
  const redraw = () => draw(el, data);
  const set = patch => { Object.assign(ui, patch); redraw(); };
  const wash = S.washPairs(data.rows);
  const eff = S.bankEffective(data.bank, data.expenses, data.offsets);
  const every = S.months(data.rows, 'month'), cover = coverage(eff, data.bankTo);
  /* חודש חלקי מוצג בגרף, אבל לא נכנס לאף ממוצע והשוואה. בלי אף חודש מלא: כל מה שיש */
  const whole = every.filter(m => isFull(m, cover)), base = whole.length ? whole : every;
  const range = ui.range < base.length ? ui.range : 0;
  const full = V.lastMonths(base, range), months = every.filter(m => m >= full[0]);
  if (!months.includes(ui.month)) ui.month = full[full.length - 1];
  if (ui.view === 'recent' && full.length < 4) ui.view = 'month';
  const all = [...S.consumeRows(data.rows, { basis: 'month', washPairs: wash }), ...F.bankConsume(eff, { oneOff: data.oneOff, notes: data.bankNotes })].filter(x => months.includes(x.month));
  /* לפי טיול אין משמעות ל"רגיל": כל ההוצאות שם הן טיולים */
  /* החודשים של ההשוואה: המלאים, ועוד החודש החלקי רק כשבחרו בו */
  const scope = ui.view === 'month' ? months.filter(m => full.includes(m) || m === ui.month) : full;
  const list = (ui.slice === 'trip' ? all : all.filter(V.KINDS[ui.kind])).filter(x => scope.includes(x.month));
  const span = ui.view === 'month' ? { now: [ui.month], before: full.filter(m => m !== ui.month) } : V.span(full, ui.view, ui.month);
  const items = V.compare(list, scope, V.SLICES[ui.slice], span);
  const open = ui.open === undefined ? items[0] : items.find(g => g.key === ui.open);

  const ranges = [3, 6, 12].filter(n => n < base.length).map(n => [n, `${n} חודשים`]);
  const tools = h('div', { class: 'sp-tools' },
    ranges.length ? seg([...ranges, [0, 'הכול']], range, v => set({ range: v }), 'טווח') : null);

  mount(el,
    head('על מה הוצאנו', monthRule(ui.month, full.includes(ui.month)), tools),
    strip({ ...V.headline(all.filter(x => full.includes(x.month)), full), month: V.headline(all, months, ui.month).month }, full, all),
    h('div', { class: `one one-spend${open ? '' : ' solo'}` },
      monthsPanel({ list: all, months, full, set }),
      comparePanel({ items, months: scope, all: months, full, span, open, set, root: el }),
      open ? groupPanel({ g: open, months: scope, span, data, redraw }) : null),
    h('div', { class: 'feet' }, movedPanel({ data, wash, redraw }), extras({ data, wash, redraw })));
}

/* ── שלושה מספרים: חודש רגיל, החודש שנבחר, וטיולים וחד-פעמי ── */
function strip(hl, months, list) {
  const name = `${monthName(ui.month)}${months.includes(ui.month) ? '' : ' (חלקי)'}`, n = `${months.length} חודשים`;
  /* החודש שנבחר יכול להיות חלקי; סכומי התקופה הם של החודשים המלאים בלבד */
  const by = (kind, key, m) => V.groups(list.filter(x => V.KINDS[kind](x) && (m ? x.month === m : months.includes(x.month))), m ? [m] : months, key, m).map(g => ({ label: g.key, valueText: ils(g.sum) }));
  const trace = (title, total, parts) => ({ title, total, totalText: ils(total), parts, partsSum: total,
    formula: 'שורות האשראי ומה ששולם ישר מהחשבון, אחרי קיזוז החזרים. לא כולל העברות, הון, וזוגות של עסקה וביטול.' });
  return h('div', { class: 'strip lead' },
    kpi({ label: 'הוצאות שוטפות, חודש ממוצע', value: ils0(hl.regularAvg), ctx: `${spanName(months)}, חודשים מלאים` }),
    kpi({ label: `${name}, שוטפות`, value: ils0(hl.month.regular), size: 'sm', ctx: `סך הכול ${ils0(hl.month.total)}`, trace: trace(`${name}, שוטפות`, hl.month.regular, by('regular', V.SLICES.cat, ui.month)) }),
    kpi({ label: `טיולים וחד-פעמיות, ${n}`, value: ils0(hl.special), size: 'sm', ctx: `מתוך ${ils0(hl.total)}`, trace: trace(`טיולים וחד-פעמיות, ${n}`, hl.special, by('special', x => (x.kind === 'trip' ? x.tag : S.ONEOFF))) }));
}

/* ── הוצאות לפי חודש: רגיל, טיולים וחד-פעמי. לחיצה בוחרת חודש. ── */
function monthsPanel({ list, months, full, set }) {
  const order = Object.keys(KIND);
  const items = V.monthly(list, months, x => x.kind).map(x => ({ ...x, key: x.month, name: monthName(x.month), label: monthShort(x.month), foot: full.includes(x.month) ? null : { text: 'חלקי' } }));
  const read = h('div', { class: 'sb-read' });
  const show = key => {
    const it = items.find(x => x.key === key);
    read.replaceChildren(h('b', null, it.name), ...order.map(k => h('span', null, h('i', { style: { background: KIND[k][1] } }), KIND[k][0], ' ', num(ils0(it.parts[k] || 0)))));
  };
  show(ui.month);
  return h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h2', null, 'הוצאות לפי חודש'), read),
    h('div', { class: 'panel-b fit' }, stackBars({ items, order, color: k => KIND[k][1], format: short, selected: ui.month,
      line: items.length > 1 ? { value: Math.max(0, V.headline(list.filter(x => full.includes(x.month)), full).regularAvg), label: 'שוטפות בממוצע' } : null,
      onPick: k => set({ month: k, view: 'month' }), onHover: k => show(k || ui.month), label: 'הוצאות לפי חודש', tip: { name: k => KIND[k][0], format: ils0, total: 'ביחד' } })));
}

const spanName = ms => (ms.length === 1 ? monthName(ms[0]) : `${monthShort(ms[0])} עד ${monthShort(ms[ms.length - 1])}`);

/* ── טבלה אחת לכל ההשוואות ── כחול = יותר, אפור = פחות. לא ירוק ואדום:
   הצבעים האלה שמורים לרווח והפסד. צבע הקטגוריה רק בנקודה ובחודש שמוצג. */
function comparePanel({ items, months, all, full, span, open, set, root }) {
  const total = ui.view === 'total', cat = ui.slice === 'cat';
  const shown = ui.more ? items : items.filter((g, i) => i < TOP || g === open);
  const vs = !total && span.before.length > 0;
  const max = Math.max(1, ...items.map(g => (total ? g.sum : Math.abs(g.diff || 0))));
  const sum = items.reduce((a, g) => a + (total ? g.sum : g.now), 0), before = items.reduce((a, g) => a + (g.before || 0), 0);
  const signed = v => (v === null ? '' : ils(v, { digits: 0, sign: true }));
  const diffBar = v => h('span', { class: 'sp-dt' }, v ? h('i', { class: v > 0 ? 'more' : 'less', style: { width: `${(Math.abs(v) / max) * 50}%` } }) : null);
  const row = g => h('button', { type: 'button', class: `sp-r${g === open ? ' open' : ''}`, 'aria-pressed': String(g === open), onclick: () => set({ open: g === open ? null : g.key }) },
    h('span', { class: 'sp-cat-n', title: g.key }, cat ? h('i', { style: { background: catColor(g.key) } }) : null, h('span', { class: 'sp-cut' }, g.key)),
    spark(g.per, months, span.now, cat ? catColor(g.key) : 'var(--accent)'),
    num(ils0(total ? g.sum : g.now), 'sp-now'),
    num(total ? ils0(g.avg) : vs ? ils0(g.before) : '', 'sp-was muted'),
    total ? bar(g.sum, max, 'var(--accent)') : vs ? diffBar(g.diff) : h('span'),
    num(total ? (sum > 0 ? pct((g.sum / sum) * 100, { sign: false, digits: 0 }) : '') : signed(g.diff)));
  const title = total ? `כל התקופה, ${months.length} חודשים` : ui.view === 'month' ? `${monthName(ui.month)}${full.includes(ui.month) ? '' : ', חלקי,'} מול הממוצע` : `${spanName(span.now)} מול ${spanName(span.before)}`;
  const pending = cat && items.find(g => g.key === S.PENDING);
  const panel = h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h2', null, title), h('div', { class: 'tools' },
      seg(SLICE, ui.slice, v => set({ slice: v, open: undefined, more: false, ...(v === 'trip' ? { view: 'total' } : {}) }), 'חלוקה לפי'))),
    h('div', { class: 'panel-b' },
      h('div', { class: 'sp-tools sp-views' },
        seg([['month', monthName(ui.month)], ...(full.length >= 4 ? [['recent', `${V.span(full, 'recent').now.length} חודשים אחרונים`]] : []), ['total', 'כל התקופה']], ui.view, v => set({ view: v }), 'מה משווים'),
        ui.slice === 'trip' ? null : seg([['regular', 'שוטפות'], ['special', 'טיולים וחד-פעמיות'], ['all', 'הכול']], ui.kind, v => set({ kind: v, open: undefined }), 'מה נכלל')),
      items.length ? h('div', null,
        h('div', { class: 'sp-r top' }, h('span'), h('span', { class: 'spark-h' }, `${months.length} חודשים`), h('span', { class: 'sp-now' }, total ? 'סכום' : span.now.length === 1 ? monthName(ui.month).split(' ')[0] : 'לחודש'),
          h('span', { class: 'sp-was' }, total ? 'לחודש' : !vs ? '' : ui.view === 'month' ? 'ממוצע' : 'קודם'), h('span', { class: 'sp-dh' }, vs ? 'פחות או יותר' : ''), h('span')),
        shown.map(row),
        h('div', { class: 'sp-r sum' }, h('b', null, 'הכול'), h('span', { class: 'spark' }), num(ils0(sum), 'sp-now'), num(total ? ils0(sum / months.length) : vs ? ils0(before) : '', 'sp-was muted'), h('span', { class: 'sp-dt none' }), num(vs ? signed(sum - before) : '')))
        : h('p', { class: 'muted small' }, 'אין הוצאות בבחירה הזו.'),
      items.length > shown.length ? h('button', { type: 'button', class: 'btn sm sp-more', onclick: () => set({ more: true }) }, `להציג עוד ${items.length - shown.length}`) : null,
      pending ? h('p', { class: 'small muted' }, `${ils0(pending.sum)} עדיין בלי קטגוריה. `, h('a', { href: hrefOf('spend', 'pending') }, 'לסיווג')) : null));
  if (ui.view === 'month') {
    const i = all.indexOf(ui.month), go = m => (m ? () => set({ month: m }) : null);
    panel.querySelector('h2').append(swipeMonth(panel, { older: go(all[i - 1]), newer: go(all[i + 1]), root }));
  }
  return panel;
}

function spark(per, months, lit, color) {
  const max = Math.max(1, ...per);
  return h('span', { class: 'spark', 'aria-hidden': 'true' }, per.map((v, i) =>
    h('i', { title: `${monthName(months[i])}: ${ils0(v)}`, style: { height: `${Math.max(5, (Math.max(0, v) / max) * 100)}%`, background: v > 0 && lit.includes(months[i]) && lit.length < months.length ? color : 'var(--line-strong)' } })));
}

/* ── מה שנבחר בטבלה, בחלק משלו: ממה מורכב, איפה, והשורות עצמן ── */
function groupPanel({ g, months, span, data, redraw }) {
  const cat = ui.slice === 'cat', shop = ui.slice === 'merchant';
  const color = cat ? catColor(g.key) : 'var(--accent)';
  const parts = shop ? [] : V.groups(g.rows, months, cat ? x => x.sub || 'בלי תת-קטגוריה' : V.SLICES.cat);
  const where = V.merchants(g.rows);
  const rows = g.rows.filter(x => span.now.includes(x.month)).map(x => x.r);
  const shopRow = m => h('div', { class: 'sp-w' }, h('span', { class: 'sp-cut', title: m.name }, m.name), num(ils0(m.sum)), h('span', { class: 'muted' }, m.count === 1 ? 'קנייה אחת' : `${m.count} קניות`),
    h('span', { class: 'muted' }, m.count > 1 ? [num(ils0(m.each)), ' לקנייה'] : ''));
  return h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h2', { class: 'sp-cat-n' }, cat ? h('i', { style: { background: color } }) : null, g.key), h('span', { class: 'chart-note' }, `${months.length} חודשים, ${ils0(g.sum)}`)),
    h('div', { class: 'panel-b' },
      h('div', { class: 'sp-two' },
        parts.length > 1 ? h('div', null, h('h3', null, 'ממה זה מורכב, ממוצע לחודש'), parts.slice(0, 8).map(x =>
          h('div', { class: 'sp-s' }, h('span', { class: 'sp-cut', title: x.key }, x.key), spark(x.per, months, span.now, color), num(ils0(x.avg))))) : null,
        h('div', null, h('h3', null, shop ? 'קניות' : 'איפה'), where.slice(0, 8).map(shopRow), where.length > 8 ? h('p', { class: 'small muted' }, `ועוד ${where.length - 8} בתי עסק`) : null)),
      h('h3', { class: 'sp-sub' }, `השורות, ${spanName(span.now)}`),
      rows.length ? rowsTable(rows, data, redraw) : h('p', { class: 'small muted' }, 'אין הוצאות כאן בחודש הזה.')));
}

/* ── העברות והון: לא נספרים, אבל השורות כאן — לתקן קטגוריה ולקזז ── */
function movedPanel({ data, wash, redraw }) {
  const opt = { washPairs: wash };
  const rows = ['העברות', 'הון'].flatMap(cat => S.rowsIn(data.rows, { ...opt, cat }));
  if (!rows.length) return null;
  const total = rows.reduce((a, r) => a + S.net(r), 0);
  const box = h('details', { class: 'fold foot sp-extra sp-moved', open: ui.moved ? true : null },
    h('summary', null, `העברות והון, לא נספרים: ${rows.length === 1 ? 'שורה אחת' : `${rows.length} שורות`}, ${ils0(total)}`),
    rowsTable(rows, data, redraw, { max: 500 }));
  box.addEventListener('toggle', () => { ui.moved = box.open; });
  return box;
}

/* ── מה שלא נספר או עוד פתוח: שורה אחת, הפירוט בלחיצה ── */
function extras({ data, wash, redraw }) {
  const inst = S.openInstallments(data.rows);
  const floating = S.unlinkedCredits(data.rows, wash);
  const owed = inst.reduce((a, x) => a + x.remaining, 0), loose = floating.reduce((a, r) => a - r.charge, 0);
  const box = h('details', { class: 'fold foot sp-extra', open: ui.extra ? true : null },
    h('summary', null, `עוד פתוח: תשלומים שנשארו ${ils0(owed)} · זיכויים שלא שויכו ${ils0(loose)}`),
    h('div', { class: 'grid cols-2' }, installmentsPanel(inst), creditsPanel(floating, wash, data, redraw)));
  box.addEventListener('toggle', () => { ui.extra = box.open; });
  return box;
}

function installmentsPanel(inst) {
  return h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h2', null, 'תשלומים פתוחים'), h('span', { class: 'chart-note' }, 'נספר רק מה שחויב בפועל. זה מה שעוד לפניך.')),
    h('div', { class: 'panel-b flush' }, inst.length ? table({
      columns: [
        { key: 'merchant', label: 'עסקה', render: x => h('span', { class: 'sp-clip' }, x.merchant) },
        { key: 'at', label: 'תשלום', num: true, render: x => num(`${x.at}/${x.of}`, 'muted') },
        { key: 'per', label: 'לחודש', num: true, render: x => num(ils(x.per)) },
        { key: 'remaining', label: 'נשאר', num: true, render: x => num(ils(x.remaining, { digits: 0 })) },
      ], rows: inst,
    }) : h('p', { class: 'muted small', style: { padding: '12px 16px' } }, 'אין עסקאות בתשלומים שעוד נמשכות.')));
}

/* ── זיכויים: זוגות שהתקזזו לבד, וזיכויים שמחכים לקישור ── */
function creditsPanel(floating, wash, data, redraw) {
  const body = h('div', { class: 'panel-b' });
  if (wash.length) body.append(h('div', { class: 'small muted' }, `התקזזו לבד (עסקה + ביטול, אותו כרטיס, עד 3 ימים): `,
    wash.map(p => h('span', { class: 'sp-pair' }, `${dm(p.debit.date)} ${p.debit.norm} ±${ils(p.amount)}`))));
  if (!floating.length) body.append(h('p', { class: 'small' }, 'כל זיכוי משויך. כסף לא נעלם בשקט.'));
  floating.forEach(r => {
    const cands = S.offsetCandidates(r, data.rows);
    const sel = h('select', { class: 'btn sm', 'aria-label': 'קשר להוצאה' },
      h('option', { value: '' }, 'קשר להוצאה…'),
      cands.map(c => h('option', { value: c.id }, `${dm(c.date)} · ${c.norm} · ${ils(c.charge)}`)));
    const link = h('button', { type: 'button', class: 'btn sm' }, 'קשר');
    link.addEventListener('click', async () => {
      if (!sel.value) return;
      link.disabled = true;
      try {
        const items = [{ id: r.id, fields: { offsetOf: sel.value, status: 'ok' } }];
        await store.patchMany('expenses', items);
        applyLocal('expenses', items);
        const target = data.rows.find(x => x.id === sel.value);
        toast(`הזיכוי קושר ל-${target ? target.norm : 'הוצאה'} ומקטין את הקטגוריה שלה.`, { onUndo: async () => { try { const b = [{ id: r.id, fields: { offsetOf: '', status: 'pending' } }]; await store.patchMany('expenses', b); applyLocal('expenses', b); redraw(); } catch (e) { toast(`הביטול נכשל: ${e.message || e}`); } } });
        redraw();
      } catch (e) { link.disabled = false; toast(`הקישור נכשל: ${e.message || e}`); }
    });
    body.append(h('div', { class: 'sp-credit' },
      h('div', null, h('b', null, r.norm), h('div', { class: 'small muted' }, `${dm(r.date)} · כרטיס ${r.card}`)),
      num(ils(r.charge), 'up'), h('span', { class: 'sp-fix' }, sel, link)));
  });
  body.append(h('p', { class: 'small muted' }, 'זיכוי שאין לו הוצאה מקבילה (החזר מאדם, הטבה) — לסווג אותו במסך "לסיווג" כמו כל שורה.'));
  return h('section', { class: 'panel' }, h('div', { class: 'panel-h' }, h('h2', null, 'זיכויים'), floating.length ? chip(`${floating.length} לא שויכו`, 'attn') : chip('הכול משויך', 'up')), body);
}
