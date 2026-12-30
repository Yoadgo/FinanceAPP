/* ================================================================
   PERIODS — "כמה הרווחתי" ביום, בשבוע ובחודש. (יועד, 1.10.2026; נוקה
   23.12.2026 בשפה של "ביצועים מול מדד".)

     1. הרווח בטווח, התשואה, וכמה תקופות היו ברווח — ו-IVV ליד.
     2. עמודה לכל תקופה, ולידה עמודה דקה של IVV (ui/periodBars.js).
     3. ממה הרווח מורכב — של כל הטווח, או של התקופה שנבחרה בגרף.
     4. כל התקופות בטבלה, בלחיצה.

   הרווח = השינוי בשווי האחזקות, בלי הפקדות ומשיכות (engines/periods.js).
   התשואה = TWR, אותו מדד כמו ב"ביצועים מול מדד" (engines/periodsView.js).
   ================================================================ */
import { h, mount, num } from '../../ui/dom.js';
import { emptyState, errorState, loading, kpi, table, note, chip } from '../../ui/components.js';
import { usd, ils, pct, day, dirClass } from '../../core/format.js';
import { hrefOf, stockHref } from '../../core/routes.js';
import { loadInvest, loadMarket, hasHistory, autoHistoryError } from './data.js';
import { dailyPnl, aggregate } from '../../engines/periods.js';
import { withReturns, sumContrib } from '../../engines/periodsView.js';
import { topEdges, rangeStart } from '../../engines/performanceView.js';
import { investSeries, depositsUsd } from '../../engines/series.js';
import { pnlDrawdown } from '../../engines/drawdown.js';
import { compareSymbols } from '../../engines/compare.js';
import { periodBars } from '../../ui/periodBars.js';
import { edgeBars } from '../../ui/edgeBars.js';
import { comparePicker } from '../../ui/comparePicker.js';
import { BENCHMARK } from '../../config.js';

const RES = [['day', 'יום'], ['week', 'שבוע'], ['month', 'חודש']];
const MANY = { day: 'ימים', week: 'שבועות', month: 'חודשים' };
const UNITS = [['pct', '%'], ['usd', '$'], ['ils', '₪']];
const RANGES = [['3M', '3 חודשים'], ['YTD', 'השנה'], ['ALL', 'הכול']];
const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];

const st = { res: 'week', unit: 'pct', range: '3M', portfolio: 'all', picked: null };
let cache = { key: '', D: null, points: [], error: null };

export async function render(el, ctx) {
  mount(el, head(), loading('kpis'), loading('card'));
  let inv, market;
  try { [inv, market] = await Promise.all([loadInvest(), loadMarket()]); }
  catch (e) { mount(el, head(), errorState({ error: e, onRetry: () => render(el, ctx) })); return; }
  if (!inv.docs.length) { mount(el, head(), emptyState({ title: 'אין עדיין תנועות', text: 'הרווח מחושב מהתנועות ומהמחירים.', actions: [h('a', { class: 'btn primary', href: hrefOf('ingest', 'upload') }, 'לקליטת קובץ')] })); return; }
  if (!hasHistory(market)) {
    mount(el, head(), emptyState({ title: 'אין עדיין היסטוריית מחירים', text: `כדי לדעת כמה שווה היה התיק בכל יום צריך את מחירי הסגירה.${autoHistoryError ? ` המשיכה האוטומטית נכשלה: ${autoHistoryError}.` : ''} אפשר למשוך ידנית במסך המיגרציה.`, actions: [h('a', { class: 'btn primary', href: hrefOf('ingest', 'migrate') }, 'למשיכת היסטוריה')] }));
    return;
  }
  draw(el, inv, market);
}

function head(tools) {
  return h('div', { class: 'world-head' }, h('h1', { class: 'dup' }, 'רווח לפי תקופה'), tools || h('span', { class: 'question' }, 'כמה הרווחתי ביום, בשבוע ובחודש'));
}

const seg = (label, items, cur, onPick) => h('div', { class: 'seg', role: 'group', 'aria-label': label },
  items.map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(cur === v), onclick: () => onPick(v) }, t)));

function label(p) {
  if (st.res === 'day') return day(p.key);
  if (st.res === 'week') return `שבוע מ-${day(p.from)}`;
  return `${MONTHS[Number(p.key.slice(5, 7)) - 1]} ${p.key.slice(0, 4)}`;
}

/* תווית קצרה לציר: 16.11, בחודשים 11/26, ובטווח של כמה שנים 16.11.26 */
function tick(p) {
  const [y, m, d] = p.from.split('-').map(Number);
  const yy = String(y).slice(2);
  return st.res === 'month' ? `${m}/${yy}` : st.range === 'ALL' ? `${d}.${m}.${yy}` : `${d}.${m}`;
}

function compute(inv, market) {
  const rows = st.portfolio === 'all' ? inv.rows : inv.rows.filter(r => r.Portfolio === st.portfolio);
  const key = `${st.portfolio}|${inv.docs.length}|${Object.keys(market.history).length}`;
  if (cache.key === key) return cache;
  const D = dailyPnl(rows, market.history, { fx: market.fx && market.fx.size ? market.fx : null });
  /* בלי שער לאחד הימים אין מדד תשואה; הרווח בדולרים עדיין נכון */
  let points = [], error = null;
  try {
    const S = investSeries(rows, market.history, market.fx, BENCHMARK);
    points = pnlDrawdown({ value: S.value, invested: S.invested, deposits: depositsUsd(rows, market.fx, market.history) });
  } catch (e) { error = e; }
  return (cache = { key, D, points, error });
}

function draw(el, inv, market) {
  const set = (k, v) => { st[k] = v; if (k !== 'unit') st.picked = null; draw(el, inv, market); };
  const portfolios = seg('תיק', [['all', 'כל התיקים'], ...inv.portfolios.map(p => [p, p])], st.portfolio, v => set('portfolio', v));
  let C;
  try { C = compute(inv, market); }
  catch (e) { mount(el, head(portfolios), errorState({ title: 'החישוב נכשל', error: e })); return; }
  const last = C.D.days.length ? C.D.days[C.D.days.length - 1].date : null;
  const cur = st.unit === 'ils' ? 'ils' : 'usd', money = cur === 'ils' ? ils : usd;
  const A = last ? aggregate(C.D.days, { res: st.res, from: rangeStart(st.range, last), to: last, cur }) : { count: 0 };
  if (!A.count) { mount(el, head(portfolios), emptyState({ title: 'אין ימי מסחר בתיק הזה', text: '' })); return; }

  const picker = comparePicker({ key: 'periods', symbols: compareSymbols(market.history, { exclude: [BENCHMARK] }), onChange: () => draw(el, inv, market) });
  const lines = [{ sym: BENCHMARK, color: '--s-2' }, ...picker.selected()];
  const V = withReturns(A.periods, C.points, Object.fromEntries(lines.map(l => [l.sym, market.history[l.sym] || []])));

  const contribBox = h('div', { class: 'cell' });
  const showContrib = () => mount(contribBox, contribPanel(V.periods, () => pick(null)));
  const chart = chartPanel({ V, lines, picker, set, money, pick: k => pick(k) });
  function pick(key) {
    st.picked = key === st.picked ? null : key;
    chart.redraw(); showContrib();
  }
  showContrib();

  const gaps = [...new Set(V.periods.flatMap(p => p.splitGap))];
  mount(el, head(portfolios), strip(A, V, money),
    C.error ? note(`התשואה באחוזים לא חושבה: ${C.error.message}`, { kind: 'attn' }) : null,
    cur === 'ils' && A.total === null ? note('חסרים שערי דולר–שקל לחלק מהימים, ולכן אין סכום בשקלים. אפשר לעבור לדולר.', { kind: 'info' }) : null,
    gaps.length ? note(`פיצול או איחוד של ${gaps.join(', ')} לא רשום בכל התיקים. הקפיצה בכמות לא נספרה כרווח, אבל שווי האחזקות לא מדויק עד שייקלט הקובץ החסר.`, { kind: 'attn' }) : null,
    h('div', { class: 'one one-perf' }, chart.el, contribBox,
    allPeriods(V.periods, money, key => { if (st.picked !== key) pick(key); contribBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); })));
}

/* ── 1. שלושה מספרים ── */
function strip(A, V, money) {
  const bench = V.periods.map(p => p.others[BENCHMARK]).filter(v => v !== null);
  const vs = v => [`${BENCHMARK}: `, num(v)];
  return h('div', { class: 'strip lead' },
    kpi({ label: 'הרווח בתקופה', value: A.total === null ? '—' : money(A.total, { sign: true, digits: 0 }), cls: dirClass(A.total),
      ctx: `${day(V.periods[0].from)} עד ${day(V.periods[V.periods.length - 1].to)}` }),
    kpi({ label: 'תשואה', value: pct(V.ret), size: 'sm', ctx: vs(pct(V.others[BENCHMARK])) }),
    kpi({ label: `${MANY[st.res]} ברווח`, value: `${A.positive}/${A.count}`, size: 'sm', ctx: bench.length ? vs(`${bench.filter(v => v > 0).length}/${bench.length}`) : null }));
}

/* ── 2. הגרף ── */
function chartPanel({ V, lines, picker, set, money, pick }) {
  const asPct = st.unit === 'pct', shown = asPct ? lines : [];
  const box = h('div'), read = h('div', { class: 'pb-read' });
  const dot = c => h('i', { style: { background: `var(${c})` } });
  const legend = () => mount(read, h('span', null, dot('--up'), dot('--down'), 'התיק'),
    shown.map(l => h('span', null, dot(l.color), l.sym)),
    asPct ? null : h('span', { class: 'muted' }, 'ההשוואה מוצגת באחוזים'));
  const hover = key => {
    const p = V.periods.find(x => x.key === key);
    if (!p) { legend(); return; }
    mount(read, h('b', null, label(p)), h('span', null, 'התיק ', num(pct(p.ret), dirClass(p.ret))),
      h('span', null, num(money(p.pnl, { sign: true, digits: 0 }), dirClass(p.pnl))),
      shown.map(l => h('span', null, dot(l.color), `${l.sym} `, num(pct(p.others[l.sym])))));
  };
  const items = V.periods.map(p => ({ key: p.key, label: tick(p), value: asPct ? p.ret : p.pnl, others: shown.map(l => p.others[l.sym]) }));
  const format = asPct ? v => pct(v, { digits: Number.isInteger(v) ? 0 : 1 }) : v => axisMoney(v, money);
  const title = `${asPct ? 'תשואה' : 'רווח'} לפי ${RES.find(r => r[0] === st.res)[1]}`;
  let at = null;
  const redraw = () => {
    const old = box.querySelector('.pb-scroll');
    if (old) at = old.scrollLeft;
    mount(box, periodBars({ items, colors: shown.map(l => l.color), format, selected: st.picked, onPick: pick, onHover: hover, label: title, scrollTo: at,
      tip: { names: ['התיק', ...shown.map(l => l.sym)], format: asPct ? v => pct(v) : v => money(v, { sign: true, digits: 0 }) } }));
  };
  redraw(); legend();
  return { redraw, el: h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h2', null, title), h('div', { class: 'tools' }, picker.el,
      seg('אורך התקופה', RES, st.res, v => set('res', v)), seg('יחידות', UNITS, st.unit, v => set('unit', v)), seg('טווח', RANGES, st.range, v => set('range', v)))),
    h('div', { class: 'panel-b fit' }, box, read)) };
}

const axisMoney = (v, money) => (Math.abs(v) >= 1000 ? `${money(v / 1000, { digits: Number.isInteger(v / 1000) ? 0 : 1 })}K` : money(v, { digits: 0 }));

/* ── 3. ממה הרווח מורכב ── */
function contribPanel(periods, clear) {
  const one = periods.find(p => p.key === st.picked);
  const X = sumContrib(one ? [one] : periods), T = topEdges(X.bySymbol);
  const extras = Math.abs(X.other) >= 0.5 ? [{ label: 'דיבידנד, מס וריבית', value: X.other }] : [];
  const cut = T.rest && T.rest.count > 1;
  return h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h2', null, 'ממה הרווח מורכב'),
      one ? h('span', { class: 'pick-note' }, label(one), h('button', { type: 'button', class: 'btn sm', onclick: clear }, 'לכל הטווח'))
        : h('span', { class: 'chart-note' }, 'כל הטווח, בדולרים. לחיצה על עמודה בגרף מציגה תקופה אחת')),
    h('div', { class: 'panel-b' },
      X.bySymbol.length || extras.length ? edgeBars(T, extras) : h('p', { class: 'small muted' }, 'לא הוחזקו ניירות בתקופה הזו.'),
      X.missingPx.length ? h('p', { class: 'small muted' }, `חסר מחיר סגירה בחלק מהימים: ${X.missingPx.join(', ')}. השינוי נרשם ביום שבו הגיע מחיר חדש.`) : null,
      cut ? h('details', { class: 'fold' }, h('summary', null, `כל ${X.bySymbol.length} הניירות`),
        h('div', { class: 'decomp' }, X.bySymbol.map(s => h('div', { class: 'kv' }, h('a', { href: stockHref(s.symbol), class: 'sym' }, s.symbol), num(usd(s.edge, { sign: true, digits: 0 }), dirClass(Math.round(s.edge))))))) : null));
}

/* ── 4. כל התקופות ── הטבלה נבנית רק כשפותחים */
function allPeriods(periods, money, onPick) {
  const box = h('div');
  const all = h('details', { class: 'fold' }, h('summary', null, `כל ${periods.length} ה${MANY[st.res]}`), box);
  all.addEventListener('toggle', () => {
    if (!all.open || box.childElementCount) return;
    mount(box, table({
      columns: [
        { key: 'p', label: st.res === 'week' ? 'שבוע מ-' : RES.find(r => r[0] === st.res)[1], render: p => {
          const t = st.res === 'week' ? day(p.from) : label(p);
          return p.fallback ? h('span', { class: 'pb-miss' }, t, chip('חסר מחיר', 'attn')) : t;
        } },
        { key: 'pnl', label: 'רווח', num: true, render: p => num(money(p.pnl, { sign: true, digits: 0 }), dirClass(p.pnl)) },
        { key: 'ret', label: 'תשואה', num: true, render: p => num(pct(p.ret)) },
        { key: 'b', label: BENCHMARK, num: true, render: p => num(pct(p.others[BENCHMARK]), 'muted') },
      ],
      rows: [...periods].reverse().map(p => ({ ...p, id: p.key })),
      onRow: p => onPick(p.key),
    }));
  });
  return h('section', { class: 'panel' }, h('div', { class: 'panel-b' }, all));
}
