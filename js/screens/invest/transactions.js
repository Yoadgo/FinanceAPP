/* ================================================================
   TRANSACTIONS — מה עשינו בתיקים. (נוקה 24.12.2026.)

     1. מה השתנה באחזקות בטווח: מה גדל ומה קטן, לפי כסף.
     2. הרשימה, שורה אחת לפעולה, עם הרווח במכירה. לחיצה פותחת את הדרך
        מהקנייה למכירה, הביצועים, העמלה ומה הברוקר רשם.

   הפקדות, דיבידנד, ריבית ומס — בלשוניות. רישומים פנימיים של הברוקר
   (מס עתידי) — רק ב"הכול". החישוב: engines/ledger.js.
   ================================================================ */
import { h, mount, num } from '../../ui/dom.js';
import { emptyState, errorState, loading, chip, note } from '../../ui/components.js';
import { usd, ils, pct, qty as fq, day, dirClass, todayIso } from '../../core/format.js';
import { hrefOf, stockHref } from '../../core/routes.js';
import { holdingChanges, tradeGroups, otherEntries, lastByPortfolio } from '../../engines/ledger.js';
import { rangeStart } from '../../engines/performanceView.js';
import { loadInvest } from './data.js';

const PAGE = 60, TOP = 6;
const RANGES = [['1M', 'חודש'], ['3M', '3 חודשים'], ['YTD', 'השנה'], ['ALL', 'הכול']];
const TABS = [['trades', 'קניות ומכירות'], ['cash', 'הפקדות והמרות'], ['div', 'דיבידנד'], ['tax', 'ריבית ומס'], ['all', 'הכול']];
const st = { portfolio: 'all', range: '3M', tab: 'trades', q: '', open: null, shown: PAGE };
let cache = null;                                        // { inv, trades, others }

export async function render(el, ctx) {
  mount(el, head(), loading('table', 10));
  let inv;
  try { inv = await loadInvest(); } catch (e) { mount(el, head(), errorState({ error: e, onRetry: () => render(el, ctx) })); return; }
  if (!inv.docs.length) {
    mount(el, head(), emptyState({ title: 'אין עדיין תנועות', text: 'התנועות מגיעות מקובץ הברוקר.', actions: [h('a', { class: 'btn primary', href: hrefOf('ingest', 'upload') }, 'לקליטת קובץ')] }));
    return;
  }
  if (!cache || cache.inv !== inv) cache = { inv, trades: tradeGroups(inv.rawRows, inv.rows), others: otherEntries(inv.rawRows) };
  draw(el);
}

function head(tools) {
  return h('div', { class: 'world-head' }, h('h1', { class: 'dup' }, 'תנועות'), tools || h('span', { class: 'question' }, 'מה קנינו, מכרנו, הפקדנו ושילמנו'));
}

const seg = (label, items, cur, onPick) => h('div', { class: 'seg', role: 'group', 'aria-label': label },
  items.map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(cur === v), onclick: () => onPick(v) }, t)));
const inPortfolio = p => st.portfolio === 'all' || p === st.portfolio;

function draw(el) {
  const { inv } = cache;
  const set = (k, v) => { st[k] = v; st.open = null; st.shown = PAGE; draw(el); };
  const from = rangeStart(st.range, todayIso());
  const unknown = cache.others.filter(x => x.tab === 'unknown').length;
  mount(el,
    head(seg('תיק', [['all', 'כל התיקים'], ...inv.portfolios.map(p => [p, p])], st.portfolio, v => set('portfolio', v))),
    h('div', { class: 'range-in' }, seg('טווח', RANGES, st.range, v => set('range', v)),
      h('span', { class: 'small muted upto' }, 'נקלט עד:', lastByPortfolio(inv.rawRows).filter(x => inPortfolio(x.portfolio)).map(x => h('span', null, `${x.portfolio} `, num(day(x.date)))))),
    unknown ? note(`${unknown} תנועות שהמערכת לא זיהתה. הן לא נספרות בחישובים.`, { action: h('button', { type: 'button', class: 'btn sm', onclick: () => set('tab', 'all') }, 'להצגה') }) : null,
    h('div', { class: 'one one-tx' }, changesPanel(holdingChanges(inv.rows.filter(r => inPortfolio(r.Portfolio)), from)),
      listPanel(from, set)));
}

/* ── 1. מה השתנה באחזקות ── */
function changesPanel(list) {
  const max = Math.max(1, ...list.map(x => Math.abs(x.value)));
  const row = x => h('div', { class: 'move' }, h('a', { class: 'sym', href: stockHref(x.symbol) }, x.symbol),
    h('span', { class: `track ${x.value < 0 ? 'out' : ''}`.trim(), 'aria-hidden': 'true' }, h('i', { style: { width: `${(Math.abs(x.value) / max) * 100}%` } })),
    num(usd(Math.abs(x.value), { digits: 0 })),
    h('span', { class: 'qty' }, !x.before ? chip('חדש', 'accent') : !x.after ? chip('נסגר') : null, num(`${fq(x.before, 1)} → ${fq(x.after, 1)}`, 'muted')));
  const col = (title, items) => h('div', null, h('h3', null, title),
    items.length ? items.slice(0, TOP).map(row) : h('p', { class: 'small muted' }, 'אין'),
    items.length > TOP ? h('details', { class: 'fold' }, h('summary', null, `עוד ${items.length - TOP}`), items.slice(TOP).map(row)) : null);
  return h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h2', null, 'מה השתנה באחזקות'), h('span', { class: 'chart-note' }, 'מתחילת הטווח ועד היום, בלי מה שנקנה ונמכר בתוכו')),
    h('div', { class: 'panel-b' }, h('div', { class: 'moves' }, col('גדלו', list.filter(x => x.after > x.before)), col('קטנו', list.filter(x => x.after < x.before)))));
}

/* ── 2. הרשימה ── */
function listPanel(from, set) {
  const box = h('div');
  const search = h('input', { type: 'search', class: 'btn sm', placeholder: 'חיפוש נייר', 'aria-label': 'חיפוש', value: st.q, style: { width: '130px', cursor: 'text' } });
  search.addEventListener('input', () => { st.q = search.value; st.open = null; st.shown = PAGE; fill(); });
  const fill = () => {
    const q = st.q.trim().toUpperCase();
    const hit = x => x.date >= from && inPortfolio(x.portfolio) && (!q || x.symbol.includes(q) || (x.name || '').toUpperCase().includes(q) || (x.kind || '').includes(q));
    const trades = cache.trades.filter(hit), others = cache.others.filter(hit);
    const items = st.tab === 'all' ? [...trades, ...others].sort((a, b) => b.date.localeCompare(a.date))
      : st.tab === 'trades' ? [...trades, ...others.filter(x => x.tab === 'trades')].sort((a, b) => b.date.localeCompare(a.date)) : others.filter(x => x.tab === st.tab);
    mount(box, items.length ? listTable(items, id => { st.open = st.open === id ? null : id; fill(); }) : h('p', { class: 'small muted more' }, 'אין תנועות כאלה בטווח הזה.'),
      items.length > st.shown ? h('div', { class: 'more' }, h('button', { type: 'button', class: 'btn sm', onclick: () => { st.shown += PAGE * 3; fill(); } }, `להציג עוד (${st.shown} מתוך ${items.length})`)) : null);
  };
  fill();
  return h('section', { class: 'panel ledger' },
    h('div', { class: 'panel-h' }, seg('סוג', TABS, st.tab, v => set('tab', v)), h('div', { class: 'tools' }, search)),
    h('div', { class: 'panel-b flush' }, box));
}

function listTable(items, onOpen) {
  const trades = st.tab === 'trades' || st.tab === 'all';
  const cols = trades ? ['תאריך', 'פעולה', 'נייר', 'כמות', 'מחיר', 'סכום', 'רווח במכירה', 'תיק'] : ['תאריך', 'סוג', 'פירוט', 'סכום', 'תיק'];
  const wide = trades ? new Set([3, 4, 7]) : new Set([2, 4]);                         // בנייד — רק בפירוט
  const td = (i, content, cls = '') => h('td', { class: `${cls} ${wide.has(i) ? 'wide' : ''}`.trim() }, content);
  const body = h('tbody');
  items.slice(0, st.shown).forEach(x => {
    const open = st.open === x.id;
    const cells = x.side ? [num(day(x.date)), h('span', null, x.side === 'sell' ? 'מכירה' : 'קנייה', x.fills.length > 1 ? h('small', null, ` ${x.fills.length} ביצועים`) : null), h('b', null, x.symbol),
      num(fq(x.qty)), num(usd(x.price, { digits: 2 })), num(usd(x.amount, { sign: true, digits: 0 })), x.side === 'sell' && x.pnl !== null ? num(usd(x.pnl, { sign: true, digits: 0 }), dirClass(Math.round(x.pnl))) : '', x.portfolio]
      : trades ? [num(day(x.date)), x.kind, x.symbol ? h('b', null, x.symbol) : '', x.shares ? num(fq(x.shares)) : '', '', amount(x), '', x.portfolio]
        : [num(day(x.date)), x.kind, detailText(x), amount(x), x.portfolio];
    const tr = h('tr', { class: `clickable ${open ? 'expanded' : ''}`.trim(), tabindex: '0', 'aria-expanded': String(open) }, cells.map((c, i) => td(i, c, trades && i >= 3 && i <= 6 ? 'num' : !trades && i === 3 ? 'num' : i === (trades ? 7 : 4) ? 'muted' : '')));
    tr.addEventListener('click', () => onOpen(x.id));
    tr.addEventListener('keydown', e => { if (e.key === 'Enter') onOpen(x.id); });
    body.append(tr);
    if (open) body.append(h('tr', { class: 'detail' }, h('td', { colspan: String(cols.length) }, x.side ? tradeDetail(x) : h('div', { class: 'trip' }, x.conv ? h('div', null, detailText(x)) : null, foot(x, [x.raw])))));
  });
  return h('div', { class: 'table-wrap' }, h('table', { class: 'dense' },
    h('thead', null, h('tr', null, cols.map((c, i) => h('th', { scope: 'col', class: `${trades && i >= 3 && i <= 6 ? 'num' : !trades && i === 3 ? 'num' : ''} ${wide.has(i) ? 'wide' : ''}`.trim() }, c)))), body));
}

const amount = x => (x.amount === null ? '' : num((x.cur === 'USD' ? usd : ils)(x.amount, { sign: true })));
function detailText(x) {
  if (x.conv) return h('span', null, x.conv.usd > 0 ? 'נקנו ' : 'נמכרו ', num(usd(Math.abs(x.conv.usd), { digits: 0 })), ' לפי ', num(ils(x.conv.rate, { digits: 3 })), ' לדולר');
  return x.symbol ? h('b', null, x.symbol) : h('span', { class: 'muted' }, x.name);
}

/* ── הפירוט: מהקנייה למכירה ── */
const stop = (label, price, sub) => h('div', { class: 'trip-stop' }, h('small', null, label), h('b', null, num(usd(price, { digits: 2 }))), h('small', null, sub));
const way = text => h('div', { class: 'trip-way' }, h('span', null, text));
const days = n => (n <= 0 ? 'באותו יום' : n === 1 ? 'יום אחד' : `${n} ימים`);

function tradeDetail(g) {
  const pnlEnd = label => h('div', { class: 'trip-end' }, h('small', null, label), h('b', null, num(usd(g.pnl, { sign: true, digits: 0 }), dirClass(Math.round(g.pnl)))), h('small', null, num(pct(g.pnlPct)), ' לפני עמלות'));
  let line;
  if (g.side === 'sell') {
    const b = g.bought;
    line = b ? [stop('נקנה', b.price, b.first === b.last ? day(b.first) : `${day(b.first)} עד ${day(b.last)}`), way(b.first === b.last ? days(b.days) : `${days(b.days)} בממוצע`), stop('נמכר', g.price, day(g.date)), pnlEnd('הרווח במכירה')]
      : [stop('נמכר', g.price, day(g.date)), h('p', { class: 'small muted' }, 'הקנייה של המניות האלה לא נמצאת בתנועות.')];
  } else {
    const held = g.heldQty > 1e-4, sold = g.pnl !== null;
    const state = !sold ? 'הכול עדיין בתיק' : held ? `נשארו ${fq(g.heldQty, 1)} מתוך ${fq(g.qty, 1)}` : g.soldLast === g.date ? 'נמכר באותו יום' : `נמכר עד ${day(g.soldLast)}`;
    line = [stop('נקנה', g.price, day(g.date)), way(state), sold ? pnlEnd(held ? 'הרווח ממה שנמכר' : 'הרווח מהמניות האלה') : null];
  }
  return h('div', { class: 'trip' }, h('div', { class: 'trip-line' }, line),
    g.fills.length > 1 ? h('div', { class: 'trip-fills' }, h('span', { class: 'muted' }, 'הביצועים:'), g.fills.map(f => num(`${fq(f.qty)} × ${usd(f.price, { digits: 2 })}`))) : null,
    foot(g, g.fills.map(f => f.raw), [h('span', null, num(fq(g.qty)), ' מניות'), h('span', null, 'עמלה ', num(usd(g.commission))), h('span', null, `תיק ${g.portfolio}`)]));
}

/* מה הברוקר רשם ומאיפה זה הגיע — לבדיקה מול הדוח */
function foot(x, raws, first = []) {
  const src = raws.map(r => r._src).filter(Boolean), at = src.map(s => s.sheetRow).filter(Boolean);
  const from = !src.length ? null : `${src[0].kind === 'ibi' ? 'קובץ הברוקר' : 'הגיליון הישן'}${at.length ? `, ${at.length > 1 ? 'שורות' : 'שורה'} ${at.join(', ')}` : ''}`;
  return h('div', { class: 'trip-foot' }, first, h('span', null, `אצל הברוקר: ${raws[0].Type}, `, h('bdi', null, raws[0].Name)), from ? h('span', null, from) : null,
    x.symbol ? h('a', { href: stockHref(x.symbol) }, `לכרטיס ${x.symbol}`) : null);
}
