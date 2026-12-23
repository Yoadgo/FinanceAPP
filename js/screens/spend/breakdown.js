/* ================================================================
   BREAKDOWN — "על מה הוצאנו". נפתח על כל התקופה; חודש הוא בחירה
   בתוכה (לחיצה על עמודה), לא נקודת המוצא (יועד, 24.12.2026).

   כל המספרים מאותה רשימה (S.consumeRows → engines/spendView.js), ולכן
   קטגוריה שנפתחת מראה בדיוק את השורות שמסתכמות אליה. הסינון "רגיל /
   טיולים וחד-פעמי" חל על כל המסך, חוץ משלושת המספרים למעלה.

   לא נספרים: העברות, הון, זוג עסקה וביטול. סילוק כרטיס — הפירוט הוא
   ההוצאה. מוצגים בתחתית, בלחיצה.
   ================================================================ */
import { h, mount, num } from '../../ui/dom.js';
import { emptyState, errorState, loading, kpi, chip, table } from '../../ui/components.js';
import { stackBars } from '../../ui/stackBars.js';
import { toast } from '../../ui/toast.js';
import { ils, pct } from '../../core/format.js';
import { hrefOf } from '../../core/routes.js';
import * as store from '../../core/store.js';
import * as S from '../../engines/spend.js';
import * as V from '../../engines/spendView.js';
import { loadSpend, applyLocal } from './data.js';
import { head, seg, catColor, monthName, monthShort, dm, bar } from './common.js';
import { rowsTable } from './rowTools.js';

const ui = { basis: 'billing', range: 12, kind: 'all', month: null, slice: 'cat', open: null, more: false, extra: false, stack: 'cat' };
const ils0 = v => ils(v, { digits: 0 });
const short = v => (Math.abs(v) >= 1000 ? `₪${Math.round(v / 100) / 10}K` : `₪${Math.round(v)}`);
const KIND = { regular: ['רגיל', 'var(--accent)'], trip: ['טיולים', '#0ea5e9'], oneoff: [S.ONEOFF, '#f97316'] };
const SLICE = [['cat', 'קטגוריה'], ['merchant', 'בית עסק'], ['trip', 'טיול'], ['card', 'כרטיס']];
const TOP = 12;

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
  draw(el, data);
}

function draw(el, data) {
  const redraw = () => draw(el, data);
  const set = patch => { Object.assign(ui, patch); redraw(); };
  const wash = S.washPairs(data.rows);
  const every = S.months(data.rows, ui.basis);
  const range = ui.range < every.length ? ui.range : 0;
  const months = V.lastMonths(every, range);
  if (!months.includes(ui.month)) ui.month = null;
  const inRange = S.consumeRows(data.rows, { basis: ui.basis, washPairs: wash }).filter(x => months.includes(x.month));
  const list = inRange.filter(V.KINDS[ui.kind]);
  const keyOf = V.SLICES[ui.slice];
  const groups = V.groups(list, months, keyOf, ui.month);
  const cats = V.groups(list, months, V.SLICES.cat);

  const ranges = [3, 6, 12].filter(n => n < every.length).map(n => [n, `${n} חודשים`]);
  const tools = h('div', { class: 'sp-tools' },
    ranges.length ? seg([...ranges, [0, 'הכול']], range, v => set({ range: v }), 'טווח') : null,
    seg([['billing', 'לפי חיוב'], ['date', 'לפי עסקה']], ui.basis, v => set({ basis: v, month: null }), 'ציר זמן'));
  const filter = h('div', { class: 'sp-tools' },
    seg([['all', 'כל ההוצאות'], ['regular', 'רגיל'], ['special', 'טיולים וחד-פעמי']], ui.kind, v => set({ kind: v }), 'מה נכלל'),
    ui.month ? h('button', { type: 'button', class: 'btn sm', title: 'חזרה לכל התקופה', onclick: () => set({ month: null }) }, `${monthName(ui.month)} ✕`) : null);

  mount(el,
    head('על מה הוצאנו', null, tools),
    strip(V.headline(inRange, months, ui.month), months, inRange),
    filter,
    monthsPanel({ list, months, cats, set }),
    h('div', { class: 'grid main-side' },
      groupsPanel({ groups, months, data, set, redraw }),
      growthPanel(V.growth(list, months, keyOf, ui.month))),
    extras({ data, wash, redraw }));
}

/* ── שלושה מספרים: חודש רגיל, הכול, וטיולים וחד-פעמי ── */
function strip(hl, months, list) {
  const m = hl.month, name = m ? monthName(ui.month) : `${months.length} חודשים`;
  const sum = m ? m.total : hl.total;
  const trace = { title: `סך ההוצאות · ${name}`, total: sum, totalText: ils(sum),
    formula: 'סכום שורות האשראי, אחרי קיזוז החזרים. לא כולל העברות, הון, וזוגות של עסקה וביטול.',
    parts: V.groups(list, months, V.SLICES.cat, ui.month).map(g => ({ label: g.key, valueText: ils(g.sum) })), partsSum: sum };
  return h('div', { class: 'strip lead' },
    kpi({ label: m ? `${name}, רגיל` : 'חודש רגיל בממוצע', value: ils0(m ? m.regular : hl.regularAvg), ctx: m ? `חודש רגיל בממוצע: ${ils0(hl.regularAvg)}` : 'בלי טיולים וחד-פעמי' }),
    kpi({ label: 'סך הכול', value: ils0(sum), size: 'sm', trace, ctx: m ? `ממוצע לחודש: ${ils0(hl.avg)}` : `${name}, ${ils0(hl.avg)} לחודש` }),
    kpi({ label: 'טיולים וחד-פעמי', value: ils0(m ? m.special : hl.special), size: 'sm', ctx: name }));
}

/* ── הוצאות לפי חודש, בצבעי הקטגוריות. קטגוריה פתוחה נשארת צבועה. ── */
function monthsPanel({ list, months, cats, set }) {
  const byCat = ui.stack === 'cat';
  const order = byCat ? cats.map(g => g.key) : Object.keys(KIND);
  const color = k => (byCat ? catColor(k) : KIND[k][1]);
  const name = k => (byCat ? k : KIND[k][0]);
  const items = V.monthly(list, months, byCat ? V.SLICES.cat : x => x.kind).map(x => ({ ...x, key: x.month, name: monthName(x.month), label: monthShort(x.month) }));
  const whole = V.monthly(list.map(x => ({ ...x, month: 'all' })), ['all'], byCat ? V.SLICES.cat : x => x.kind)[0];
  const read = h('div', { class: 'sb-read' });
  const show = key => {
    const it = items.find(x => x.key === key) || { ...whole, name: 'כל התקופה' };
    read.replaceChildren(h('b', null, it.name), ...order.filter(k => Math.abs(it.parts[k] || 0) >= 1)
      .map(k => h('span', null, h('i', { style: { background: color(k) } }), name(k), ' ', num(ils0(it.parts[k])))));
  };
  show(ui.month);
  return h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h2', null, 'הוצאות לפי חודש'), h('div', { class: 'tools' },
      seg([['cat', 'לפי קטגוריה'], ['kind', 'לפי סוג']], ui.stack, v => set({ stack: v }), 'צבעי הגרף'))),
    h('div', { class: 'panel-b' }, stackBars({ items, order, color, format: short, selected: ui.month,
      focus: byCat && ui.slice === 'cat' && order.includes(ui.open) ? ui.open : null,
      line: items.length > 1 ? { value: Math.max(0, whole.total / items.length), label: 'ממוצע' } : null,
      onPick: k => set({ month: ui.month === k ? null : k }), onHover: k => show(k || ui.month), label: 'הוצאות לפי חודש' }), read,
    ui.basis === 'date' ? h('p', { class: 'small muted' }, 'לפי עסקה, החודש הראשון והאחרון יכולים להיות חלקיים.') : null));
}

/* ── החלוקה: עמודה צבועה, הסכום, והמהלך לאורך החודשים ── */
function groupsPanel({ groups, months, data, set, redraw }) {
  const shown = ui.more ? groups : groups.filter((g, i) => i < TOP || g.key === ui.open);
  const max = Math.max(1, ...groups.map(g => Math.max(g.sum, ui.month ? g.avg : 0)));
  const sum = groups.reduce((a, g) => a + g.sum, 0);
  /* בית עסק נצבע לפי הקטגוריה הגדולה שלו; טיול וכרטיס חוצים קטגוריות */
  const color = g => (ui.slice === 'cat' ? catColor(g.key) : ui.slice === 'merchant' ? catColor(V.groups(g.rows, months, V.SLICES.cat)[0].key) : 'var(--accent)');
  const body = h('div', { class: 'sp-cats' });
  shown.forEach(g => {
    const open = ui.open === g.key;
    const tint = color(g), track = bar(g.sum, max, tint);
    if (ui.month) track.append(h('b', { style: { insetInlineStart: `${Math.max(0, (g.avg / max) * 100)}%` } }));
    body.append(h('button', { type: 'button', class: `sp-cat wide${open ? ' open' : ''}`, 'aria-expanded': String(open), onclick: () => set({ open: open ? null : g.key }) },
      h('span', { class: 'sp-cat-n', title: g.key }, h('i', { style: { background: tint } }), h('span', { class: 'sp-cut' }, g.key)),
      track,
      h('span', { class: 'sp-cat-p small muted' }, sum > 0 ? pct((g.sum / sum) * 100, { sign: false, digits: 0 }) : ''),
      num(ils0(g.sum), 'sp-cat-v'),
      spark(g.per, tint, months),
      num(ils0(g.avg), 'sp-cat-a small muted')));
    if (open) body.append(detail(g, months, data, redraw));
  });
  const pending = ui.slice === 'cat' && groups.find(g => g.key === S.PENDING);
  return h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h2', null, `על מה · ${ui.month ? monthName(ui.month) : `${months.length} חודשים`}`), h('div', { class: 'tools' },
      seg(SLICE, ui.slice, v => set({ slice: v, open: null, more: false }), 'חלוקה לפי'))),
    h('div', { class: 'panel-b' }, groups.length ? [
      h('div', { class: 'sp-cat wide sp-cat-top small muted' }, h('span'), h('span', null, ui.month ? 'הקו השחור: ממוצע לחודש' : ''), h('span', { class: 'sp-cat-p' }), h('span', { class: 'sp-cat-v' }, 'סכום'), h('span', { class: 'spark-h' }, 'לפי חודש'), h('span', { class: 'sp-cat-a' }, 'לחודש')),
      body] : h('p', { class: 'muted small' }, ui.slice === 'trip' ? 'אין הוצאות עם תג של טיול בבחירה הזו.' : 'אין הוצאות בבחירה הזו.'),
    groups.length > shown.length ? h('button', { type: 'button', class: 'btn sm sp-more', onclick: () => set({ more: true }) }, `להציג עוד ${groups.length - shown.length}`) : null,
    pending ? h('p', { class: 'small muted' }, `${ils0(pending.sum)} עדיין בלי קטגוריה. `, h('a', { href: hrefOf('spend', 'pending') }, 'לסיווג')) : null));
}

function spark(per, color, months) {
  const max = Math.max(1, ...per);
  return h('span', { class: 'spark', 'aria-hidden': 'true' }, per.map((v, i) =>
    h('i', { title: `${monthName(months[i])}: ${ils0(v)}`, class: ui.month && months[i] !== ui.month ? 'dim' : '', style: { height: `${Math.max(5, (Math.max(0, v) / max) * 100)}%`, background: v > 0 ? color : 'var(--line-strong)' } })));
}

/* ── לחיצה על שורה: ממה זה מורכב, איפה קונים, והשורות עצמן ── */
function detail(g, months, data, redraw) {
  const cat = ui.slice === 'cat';
  const parts = ui.slice === 'merchant' ? [] : V.groups(g.rows, months, cat ? x => x.sub || 'בלי תת-קטגוריה' : V.SLICES.cat);
  const where = V.merchants(g.rows);
  const max = Math.max(1, ...parts.map(x => x.sum));
  return h('div', { class: 'sp-open' },
    h('div', { class: 'sp-two' },
      parts.length > 1 ? h('div', null, h('h3', null, 'ממה זה מורכב'), parts.slice(0, 8).map(x =>
        h('div', { class: 'sp-s' }, h('span', { class: 'sp-cut', title: x.key }, x.key), bar(x.sum, max, catColor(cat ? g.key : x.key)), num(ils0(x.sum))))) : null,
      h('div', null, h('h3', null, ui.slice === 'merchant' ? 'קניות' : 'איפה'), where.slice(0, 8).map(m =>
        h('div', { class: 'sp-w' }, h('span', { class: 'sp-cut', title: m.name }, m.name), num(ils0(m.sum)), h('span', { class: 'muted' }, m.count === 1 ? 'קנייה אחת' : `${m.count} קניות`),
          h('span', { class: 'muted' }, m.count > 1 ? [num(ils0(m.each)), ' לקנייה'] : ''))),
      where.length > 8 ? h('p', { class: 'small muted' }, `ועוד ${where.length - 8} בתי עסק`) : null)),
    rowsTable(g.rows.map(x => x.r), data, redraw));
}

/* ── מה גדל ומה קטן ── כחול = הוצאנו יותר, אפור = פחות. לא ירוק ואדום:
   הצבעים האלה שמורים לרווח והפסד. */
function growthPanel(gr) {
  const span = ms => (ms.length === 1 ? monthName(ms[0]) : `${monthShort(ms[0])} עד ${monthShort(ms[ms.length - 1])}`);
  const signed = v => ils(v, { digits: 0, sign: true });
  const top = gr ? gr.items.filter(g => Math.abs(g.diff) >= 1).sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff)).slice(0, 10).sort((a, b) => b.diff - a.diff) : [];
  const max = Math.max(1, ...top.map(g => Math.abs(g.diff)));
  return h('section', { class: 'panel sp-growth' },
    h('div', { class: 'panel-h' }, h('h2', null, 'מה גדל ומה קטן')),
    h('div', { class: 'panel-b' }, !gr ? h('p', { class: 'muted small' }, 'צריך לפחות ארבעה חודשים בטווח כדי להשוות.') : [
      h('p', { class: 'small muted' }, ui.month ? `${span(gr.now)} מול הממוצע של שאר החודשים` : `${span(gr.now)} מול ${span(gr.before)}, ממוצע לחודש`),
      top.map(g => h('div', { class: 'sp-d', title: `${g.key}: מ-${ils0(g.before)} ל-${ils0(g.now)}` }, h('span', { class: 'sp-cut' }, g.key),
        h('span', { class: 'sp-dt' }, h('i', { class: g.diff > 0 ? 'more' : 'less', style: { width: `${(Math.abs(g.diff) / max) * 50}%` } })), num(signed(g.diff)))),
      h('div', { class: 'sp-d total' }, h('b', null, 'הכול'), h('span'), num(signed(gr.diff)))]));
}

/* ── מה שלא נספר או עוד פתוח: שורה אחת, הפירוט בלחיצה ── */
function extras({ data, wash, redraw }) {
  const inst = S.openInstallments(data.rows);
  const floating = S.unlinkedCredits(data.rows, wash);
  const transfer = S.summarize(data.rows, { basis: ui.basis, washPairs: wash }).transfer;
  const owed = inst.reduce((a, x) => a + x.remaining, 0), loose = floating.reduce((a, r) => a - r.charge, 0);
  const box = h('details', { class: 'fold sp-extra', open: ui.extra ? true : null },
    h('summary', null, `לא נספר או עוד פתוח: העברות ${ils0(transfer)} · תשלומים שנשארו ${ils0(owed)} · זיכויים שלא שויכו ${ils0(loose)}`),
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
