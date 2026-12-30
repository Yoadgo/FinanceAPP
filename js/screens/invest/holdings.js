/* ================================================================
   HOLDINGS — "מה יש לי, וכמה זה שווה".

   נוקה עם יועד חלק אחר חלק (21–22.12.2026). על המסך רק:
     1. שלושה מספרים: שווי (לפני החוב לברוקר) · רווח אם אמכור · היום.
        לחיצה על מספר = ממה הוא מורכב.
     2. גרף אחד, מתג שווי / רווח (holdingsChart.js).
     3. עוגת חלוקה — הניירות הגדולים ו"אחרים".
     4. טבלה: נייר · שווי · רווח · היום · משקל. לחיצה על נייר פותחת
        תיק, כמות, עלות ממוצעת ומחיר, וקישור לכרטיס הנייר.
   ניתוח (מול IVV, ירידה מהשיא, ממה מורכב השינוי) — "ביצועים מול מדד".
   הקניות הפתוחות — בכרטיס הנייר.

   מחיר: מגיליון המחירים (market/latest); אם אין — הסגירה האחרונה
   בהיסטוריה. בלי שניהם — הנייר נספר לפי העלות ומסומן.
   ================================================================ */
import { h, mount, num } from '../../ui/dom.js';
import { emptyState, errorState, loading, kpi, table, note } from '../../ui/components.js';
import { usd, qty as fq, pct, day, dirClass, todayIso } from '../../core/format.js';
import { hrefOf, stockHref } from '../../core/routes.js';
import { loadInvest, loadMarket, hasHistory, autoFxError } from './data.js';
import { donut } from '../../ui/charts.js';
import { holdingsChart } from './holdingsChart.js';
import { investSeries } from '../../engines/series.js';
import { priceFrom, valuePositions, summarizeHoldings, holdingsSeries } from '../../engines/holdingsSummary.js';
import { groupBySymbol } from '../../engines/holdingsGroup.js';
import * as liveApi from '../../core/live.js';
import { asOfNote } from '../liveView.js';
import { BENCHMARK } from '../../config.js';

let filter = 'all';
let unsubLive = null;

export async function render(el, ctx) {
  mount(el, head(ctx), loading('kpis'), loading('card'), loading('table'));
  let inv, market, live;
  try {
    [inv, market, live] = await Promise.all([loadInvest(), loadMarket(), liveApi.ready()]);
  } catch (e) {
    mount(el, head(ctx), errorState({ error: e, onRetry: () => render(el, ctx) }));
    return;
  }
  if (!inv.docs.length) {
    mount(el, head(ctx), emptyState({
      title: 'אין עדיין תנועות השקעה במסד',
      text: 'האחזקות מחושבות מהתנועות. הן יועברו מהגיליון הישן בשלב 2 — מיגרציה חד-פעמית עם בדיקה מול דוח הברוקר.',
      actions: [h('a', { class: 'btn primary', href: hrefOf('ingest', 'migrate') }, 'למסך המיגרציה')],
    }));
    return;
  }
  draw(el, inv, market, live);
}

function head(ctx) {
  return h('div', { class: 'world-head' }, h('h1', { class: 'dup' }, 'אחזקות'), h('span', { class: 'question' }, ctx.world.question));
}

/* הפוזיציות עם המחיר הנוכחי. נקרא בכל ציור, וגם בכל עדכון מחיר חי. */
function positionsNow(inv, market, live) {
  const quotes = (live && live.data && live.data.prices) || {};
  return valuePositions(inv.positions.filter(p => filter === 'all' || p.portfolio === filter), sym => priceFrom(quotes[sym], market.history[sym]));
}

function draw(el, inv, market, live) {
  const rows = filter === 'all' ? inv.rows : inv.rows.filter(r => r.Portfolio === filter);
  const pos = positionsNow(inv, market, live);
  const sum0 = summarizeHoldings(pos);

  let series = null, error = null;
  try { series = holdingsSeries(investSeries(rows, market.history, market.fx, BENCHMARK), sum0.value); }
  catch (e) { error = e && e.code === 'fx-missing' && autoFxError ? new Error(`${e.message}. ההשלמה האוטומטית של השערים נכשלה: ${autoFxError}.`) : e; }

  const filters = h('div', { class: 'seg', role: 'group', 'aria-label': 'תיק' },
    ['all', ...inv.portfolios].map(p => h('button', { type: 'button', 'aria-pressed': String(filter === p), onclick: () => { filter = p; draw(el, inv, market, liveApi.snapshot()); } }, p === 'all' ? 'כל התיקים' : p)));

  let strip = buildStrip(pos, sum0, series, market.history);
  const warn = live && live.refreshError ? note(`המחירים לא רועננו: ${live.refreshError}.`, { kind: 'info' }) : null;
  const list = groupBySymbol(pos);
  const pie = l => donut(l.map(p => ({ label: p.symbol, value: p.value })), { label: 'חלוקת התיק' });
  let ring = pie(list);

  mount(el,
    h('div', { class: 'world-head' }, h('h1', { class: 'dup' }, 'אחזקות'), filters),
    strip, warn,
    h('div', { class: 'one one-hold' },
      holdingsChart({ series, error, hasPrices: hasHistory(market) }),
      h('section', { class: 'panel' }, h('div', { class: 'panel-h' }, h('h2', null, 'חלוקת התיק')), h('div', { class: 'panel-b' }, ring)),
      h('section', { class: 'panel' },
      h('div', { class: 'panel-h' }, h('h2', null, `הניירות · ${list.length}`), h('span', { class: 'chart-note' }, `תנועות עד ${day(inv.lastDate)}`)),
      h('div', { class: 'panel-b flush' }, holdingsTable(list)))));

  /* מחירים חיים: כל עדכון מחליף רק את המספרים למעלה ואת התאים — הגרף
     והטבלה לא נבנים מחדש, ושורה פתוחה נשארת פתוחה. */
  liveApi.prioritize(pos.map(p => p.symbol));
  if (unsubLive) unsubLive();
  let first = true;
  unsubLive = liveApi.subscribe(snap => {
    if (first) { first = false; return; }            // התמונה הראשונה כבר מצוירת
    if (!el.isConnected || !strip.isConnected) { if (unsubLive) { unsubLive(); unsubLive = null; } return; }
    const next = positionsNow(inv, market, snap);
    const ns = buildStrip(next, summarizeHoldings(next), series, market.history);
    strip.replaceWith(ns);
    strip = ns;
    const grouped = groupBySymbol(next), nr = pie(grouped);
    ring.replaceWith(nr);
    ring = nr;
    [...grouped, ...next].forEach(p => Object.keys(CELLS).forEach(f => {
      const cell = el.querySelector(`[data-live="${CSS.escape(`${p.id}|${f}`)}"]`);
      if (!cell) return;
      const fresh = liveCell(p, f);
      if (f === 'value' && cell.textContent !== fresh.textContent) {
        const tr = cell.closest('tr'), up = p.value >= Number(cell.dataset.v || 0);
        if (tr) { tr.classList.remove('flash-up', 'flash-down'); void tr.offsetWidth; tr.classList.add(up ? 'flash-up' : 'flash-down'); }
      }
      cell.replaceWith(fresh);
    }));
  });
}

/* ── שלושת המספרים ── */
function buildStrip(pos, s, series, history) {
  const missing = s.unpriced.length ? s.unpriced.join(', ') : null;
  const debt = series && series.debt >= 1 ? series.debt : 0;
  const cash = series && series.cash >= 1 ? series.cash : 0;
  const valueCtx = [debt ? `לפני חוב לברוקר של ${usd(debt, { digits: 0 })}` : null, missing ? `${missing} לפי עלות, אין מחיר` : null].filter(Boolean);
  const priced = pos.filter(p => !p.atCost), moved = priced.filter(p => p.change !== null);
  const stale = s.asOf && s.asOf !== todayIso() ? `, נכון ל-${day(s.asOf)}` : '';
  return h('div', { class: 'strip lead' },
    kpi({ label: 'שווי התיק', value: usd(s.value, { digits: 0 }), ctx: [h('div', null, asOfNote(pos.map(p => p.symbol), history)), ...valueCtx.map(t => h('div', null, t))], trace: {
      title: 'שווי התיק', total: s.value, totalText: usd(s.value, { digits: 0 }),
      formula: 'כמות × המחיר האחרון, לכל נייר. נייר בלי מחיר נספר לפי מה ששולם עליו.',
      parts: pos.map(p => ({ label: `${p.symbol} · ${p.portfolio}`, src: p.atCost ? 'לפי עלות, אין מחיר' : `${fq(p.qty)} × ${usd(p.price, { digits: 2 })} · ${day(p.priceAsOf)}`, valueText: usd(p.value) })),
      partsSum: pos.reduce((a, p) => a + p.value, 0),
      note: `העלות הכוללת של הניירות: ${usd(s.cost, { digits: 0 })}. לא נכללים בשווי: ${debt ? `חוב לברוקר ${usd(debt, { digits: 0 })}, ` : ''}מזומן בחשבון ${usd(cash, { digits: 0 })}.`,
    } }),
    kpi({ label: 'רווח אם אמכור הכול היום', value: usd(s.pnl, { sign: true, digits: 0 }), size: 'sm', cls: dirClass(s.pnl),
      ctx: s.pnl === null ? 'אין מחירים' : [num(pct(s.pnlPct)), ` על העלות, לפני מס ועמלות${missing ? `. בלי ${missing}` : ''}`],
      trace: s.pnl === null ? null : { title: 'רווח אם אמכור הכול היום', total: s.pnl, totalText: usd(s.pnl, { sign: true, digits: 0 }),
        formula: 'שווי פחות עלות, לכל נייר שיש לו מחיר. לפני מס ועמלות מכירה.',
        parts: priced.map(p => ({ label: `${p.symbol} · ${p.portfolio}`, src: `עלות ${usd(p.totalCost)}`, valueText: usd(p.pnl, { sign: true }), cls: dirClass(p.pnl) })),
        partsSum: priced.reduce((a, p) => a + p.pnl, 0) } }),
    kpi({ label: 'שינוי היום', value: usd(s.dayUsd, { sign: true, digits: 0 }), size: 'sm', cls: dirClass(s.dayUsd),
      ctx: s.dayUsd === null ? 'אין שינוי יומי' : [num(pct(s.dayPct, { digits: 2 })), stale],
      trace: s.dayUsd === null ? null : { title: 'שינוי היום', total: s.dayUsd, totalText: usd(s.dayUsd, { sign: true, digits: 0 }),
        formula: 'השווי עכשיו פחות השווי בסגירה הקודמת, לפי אחוז השינוי היומי של כל נייר.',
        parts: moved.map(p => ({ label: `${p.symbol} · ${p.portfolio}`, src: pct(p.change, { digits: 2 }), valueText: usd(p.value - p.value / (1 + p.change / 100), { sign: true }), cls: dirClass(p.change) })) } }));
}

/* ── הטבלה ── */
function holdingsTable(list) {
  const columns = [
    { key: 'symbol', label: 'נייר', render: p => h('span', { class: 'sym' }, p.symbol) },
    { key: 'value', label: 'שווי', num: true, render: p => liveCell(p, 'value') },
    { key: 'pnl', label: 'רווח', num: true, render: p => liveCell(p, 'pnl') },
    { key: 'change', label: 'היום', num: true, render: p => liveCell(p, 'change') },
    { key: 'weight', label: 'משקל', num: true, render: p => liveCell(p, 'weight') },
  ];
  const el = table({ columns, rows: list, onRow: (p, tr) => {
    const next = tr.nextElementSibling, open = next && next.classList.contains('detail');
    tr.parentElement.querySelectorAll('tr.detail').forEach(x => x.remove());
    tr.parentElement.querySelectorAll('tr.expanded').forEach(x => { x.classList.remove('expanded'); x.setAttribute('aria-expanded', 'false'); });
    if (open) return;
    tr.classList.add('expanded'); tr.setAttribute('aria-expanded', 'true');
    tr.after(h('tr', { class: 'detail' }, h('td', { colspan: String(columns.length) }, details(p))));
  } });
  el.classList.add('holdings');
  el.querySelectorAll('tbody tr').forEach(tr => {
    tr.tabIndex = 0; tr.setAttribute('aria-expanded', 'false');
    tr.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tr.click(); } });
  });
  return el;
}

/* שורה פתוחה: כל תיק שמחזיק בנייר */
function details(p) {
  const f = (label, node) => h('span', null, h('small', null, label), node);
  return h('div', { class: 'hold-detail' },
    h('div', null, p.children.map(c => h('div', { class: 'hold-port' },
      f('תיק', h('b', null, c.portfolio)), f('כמות', num(fq(c.qty))),
      f('עלות ממוצעת', num(usd(c.avgCost, { digits: 2 }))), f('מחיר', liveCell(c, 'price'))))),
    h('a', { class: 'btn sm', href: stockHref(p.symbol) }, `לכרטיס ${p.symbol} ←`));
}

/* תאים שמתעדכנים חי. data-live מזהה את התא, data-v שומר את הערך הקודם. */
const CELLS = {
  price: p => num(usd(p.price, { digits: 2 }), p.priceSrc === 'live' ? 'is-live' : ''),
  value: p => h('span', null, p.atCost ? h('small', { class: 'muted' }, 'לפי עלות ') : null, num(usd(p.value, { digits: 0 }))),
  pnl: p => (p.pnl === null ? h('small', { class: 'muted' }, 'אין מחיר')
    : h('span', { class: 'two' }, num(usd(p.pnl, { sign: true, digits: 0 }), dirClass(p.pnl)), num(pct((p.pnl / p.totalCost) * 100), `sub-n ${dirClass(p.pnl)}`))),
  change: p => num(pct(p.change, { digits: 2 }), dirClass(p.change)),
  weight: p => h('span', { class: 'wt' }, h('i', { 'aria-hidden': 'true' }, h('u', { style: { width: `${Math.min(100, p.weight)}%` } })), num(pct(p.weight, { sign: false }))),
};
function liveCell(p, f) {
  const n = CELLS[f](p);
  n.dataset.live = `${p.id}|${f}`;
  if (f === 'value') n.dataset.v = String(p.value);
  return n;
}
