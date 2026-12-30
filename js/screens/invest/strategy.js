/* ================================================================
   STRATEGY — "האם כל חלק באסטרטגיה עושה את העבודה שלו".
   (יועד, 2.10.2026: ליבה · טווח ארוך · קריפטו · מסחר אקטיבי; נוקה
   24.12.2026 בשפה של "ביצועים מול מדד".)

     1. המסחר האקטיבי: הפער מול המדד והרווח, ולידם הרווח של כל התיק.
     2. ארבעת החלקים: רווח מול אותו כסף במדד. לחיצה בוחרת חלק.
     3. החלק שנבחר, חודש אחרי חודש.
     4. הניירות שהזיזו את הפער שלו; בלחיצה כל הניירות, ושם מעבירים
        נייר לחלק אחר (נשמר ב-settings/strategy).

   החישוב: engines/strategy.js (מעל engines/periods.js).
   ================================================================ */
import { h, mount, num } from '../../ui/dom.js';
import { emptyState, errorState, loading, kpi, table, note } from '../../ui/components.js';
import { usd, pct, day, dirClass } from '../../core/format.js';
import { hrefOf, stockHref } from '../../core/routes.js';
import * as store from '../../core/store.js';
import { toast } from '../../ui/toast.js';
import { loadInvest, loadMarket, hasHistory, autoHistoryError } from './data.js';
import { dailyPnl } from '../../engines/periods.js';
import { strategy, GROUPS } from '../../engines/strategy.js';
import { rangeStart, topEdges } from '../../engines/performanceView.js';
import { periodBars } from '../../ui/periodBars.js';
import { edgeBars } from '../../ui/edgeBars.js';
import { symLogo } from '../../ui/symLogo.js';
import { logoUrl } from '../../core/companies.js';
import { BENCHMARK } from '../../config.js';
import { compareSymbols } from '../../engines/compare.js';

const RANGES = [['1M', 'חודש'], ['3M', '3 חודשים'], ['YTD', 'השנה'], ['ALL', 'הכול']];
/* open = החלק שנבחר · all = הטבלה המלאה פתוחה (נשאר פתוח גם אחרי העברת נייר) */
const st = { portfolio: 'all', range: 'YTD', open: 'active', all: false, bench: null };
/* המדד להשוואה (יועד, 2.10.2026: "אסטרטגיה" — מול QQQ במקום מול IVV, למשל).
   ברירת מחדל IVV. הבחירה נזכרת במכשיר — נוחות, לא נתון. */
const BENCH_KEY = 'strategy:bench';
try { st.bench = localStorage.getItem(BENCH_KEY); } catch (e) { /* חסום — ברירת מחדל */ }
const bench = () => st.bench || BENCHMARK;
let cache = { key: '', D: null };
let settings = null;                                   // המסמך settings/strategy, או null

export async function render(el, ctx) {
  mount(el, head(), loading('kpis'), loading('card'));
  let inv, market;
  try { [inv, market, settings] = await Promise.all([loadInvest(), loadMarket(), store.get('settings', 'strategy')]); }
  catch (e) { mount(el, head(), errorState({ error: e, onRetry: () => render(el, ctx) })); return; }
  if (!inv.docs.length) { mount(el, head(), emptyState({ title: 'אין עדיין תנועות', text: 'האסטרטגיה נמדדת מהתנועות ומהמחירים.', actions: [h('a', { class: 'btn primary', href: hrefOf('ingest', 'upload') }, 'לקליטת קובץ')] })); return; }
  if (!hasHistory(market)) {
    mount(el, head(), emptyState({ title: `אין היסטוריית מחירים של ${BENCHMARK}`, text: `בלי הסגירות היומיות אי אפשר לדעת מה המדד היה עושה באותם ימים.${autoHistoryError ? ` המשיכה האוטומטית נכשלה: ${autoHistoryError}.` : ''} אפשר למשוך ידנית במסך המיגרציה.`, actions: [h('a', { class: 'btn primary', href: hrefOf('ingest', 'migrate') }, 'למשיכת היסטוריה')] }));
    return;
  }
  draw(el, inv, market);
}

function head(tools) {
  return h('div', { class: 'world-head' }, h('h1', { class: 'dup' }, 'אסטרטגיה'), tools || h('span', { class: 'question' }, 'האם כל חלק בתיק עושה את העבודה שלו'));
}

const seg = (label, items, cur, onPick) => h('div', { class: 'seg', role: 'group', 'aria-label': label },
  items.map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(cur === v), onclick: () => onPick(v) }, t)));

const money = v => usd(v, { sign: true, digits: 0 });
const axisMoney = v => (Math.abs(v) >= 1000 ? `${usd(v / 1000, { digits: Number.isInteger(v / 1000) ? 0 : 1 })}K` : usd(v, { digits: 0 }));

function draw(el, inv, market) {
  const set = (k, v) => { st[k] = v; draw(el, inv, market); };
  const portfolios = seg('תיק', [['all', 'כל התיקים'], ...inv.portfolios.map(p => [p, p])], st.portfolio, v => set('portfolio', v));
  const syms = compareSymbols(market.history);
  if (!syms.includes(bench())) st.bench = null;          // נייר שנבחר ואין לו היסטוריה — חזרה ל-IVV
  const rows = st.portfolio === 'all' ? inv.rows : inv.rows.filter(r => r.Portfolio === st.portfolio);
  const key = `${st.portfolio}|${inv.docs.length}|${Object.keys(market.history).length}`;
  let A;
  try {
    if (cache.key !== key) cache = { key, D: dailyPnl(rows, market.history, {}) };
    const days = cache.D.days, last = days.length ? days[days.length - 1].date : null;
    A = last ? strategy(days, market.history, rows, { from: rangeStart(st.range, last), to: last, map: (settings && settings.map) || null, bench: bench() }) : { days: 0 };
  } catch (e) { mount(el, head(portfolios), errorState({ title: 'החישוב נכשל', error: e })); return; }
  if (!A.days) { mount(el, head(portfolios), emptyState({ title: 'אין ימי מסחר בתיק הזה', text: '' })); return; }

  const benchSel = h('select', { class: 'cmp-add', style: { borderStyle: 'solid' }, 'aria-label': 'מדד להשוואה' },
    syms.map(sym => h('option', { value: sym, selected: sym === bench() }, sym)));
  benchSel.addEventListener('change', () => { try { localStorage.setItem(BENCH_KEY, benchSel.value); } catch (e) { /* לא נזכר */ } set('bench', benchSel.value); });
  const tools = h('div', { class: 'range-in' }, seg('טווח', RANGES, st.range, v => set('range', v)), h('label', { class: 'vs-sel small muted' }, 'מול:', benchSel));

  const G = A.groups.find(g => g.id === st.open);
  mount(el, head(h('div', { class: 'range-in' }, tools, portfolios)), strip(A),
    A.benchMissing ? note(`${A.benchMissing === 1 ? 'קנייה אחת היא' : `${A.benchMissing} קניות הן`} מלפני תחילת המחירים של ${bench()}, ולכן הפער בטווח הזה לא שלם.`, { kind: 'attn' }) : null,
    h('div', { class: 'one one-strat' }, partsPanel(A, id => set('open', id)),
      G.symbols.length ? [monthsPanel(G, A.total.months), gapPanel(G, () => draw(el, inv, market))]
      : note(`אין ניירות ב"${G.label}" בטווח הזה.`, { kind: 'info' })));
}

/* ── 1. שלושה מספרים ── */
function strip(A) {
  const act = A.groups.find(g => g.id === 'active'), has = act.symbols.length > 0;
  const vs = v => [`${bench()}: `, num(money(v))];
  return h('div', { class: 'strip lead' },
    kpi({ label: `המסחר האקטיבי: הפער מול ${bench()}`, value: has ? money(act.edge) : '—', cls: has ? dirClass(act.edge) : '', ctx: `${day(A.from)} עד ${day(A.to)}` }),
    kpi({ label: 'רווח המסחר האקטיבי', value: has ? money(act.pnl) : '—', size: 'sm', ctx: has ? vs(act.bench) : null }),
    kpi({ label: 'רווח כל התיק', value: money(A.total.pnl), size: 'sm', ctx: vs(A.total.bench) }));
}

const dot = c => h('i', { style: { background: `var(${c})` } });
const legend = name => h('div', { class: 'pb-read' }, h('span', null, dot('--up'), dot('--down'), name), h('span', null, dot('--s-2'), `${bench()} על אותו כסף, באותם ימים`));

/* ── 2. ארבעת החלקים ── */
function partsPanel(A, onPick) {
  const max = Math.max(1, ...A.groups.flatMap(g => [Math.abs(g.pnl), Math.abs(g.bench)]));
  const bar = (v, cls) => h('i', { class: cls, style: { width: `${(Math.abs(v) / max) * 50}%`, [v > 0 ? 'left' : 'right']: '50%' } });
  const cell = (label, v, cls) => h('span', { class: 'part-n' }, h('small', null, label), num(v === null ? '—' : money(v), cls));
  /* הסמלים של החלק, מהנייר שהזיז הכי הרבה */
  const logos = g => [...g.symbols].filter(s => logoUrl(s.symbol)).sort((a, b) => Math.abs(b.pnl) - Math.abs(a.pnl)).slice(0, 5).map(s => symLogo(s.symbol, 'xs'));
  const names = g => (!g.symbols.length ? 'אין ניירות' : g.symbols.length <= 3 ? g.symbols.map(s => s.symbol).join(', ') : `${g.symbols.length} ניירות`);
  return h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h2', null, 'ארבעת החלקים'), h('span', { class: 'chart-note' }, 'לחיצה על חלק מציגה אותו בגרפים')),
    h('div', { class: 'panel-b' },
      h('div', { class: 'parts' }, A.groups.map(g => h('button', { type: 'button', class: 'part', 'aria-pressed': String(g.id === st.open), onclick: () => onPick(g.id) },
        h('span', { class: 'part-t' }, h('b', null, g.label), h('small', { class: 'part-sub' }, logos(g), h('span', null, names(g), g.weight ? ` · ${pct(g.weight * 100, { sign: false, digits: 0 })} מהתיק` : ''))),
        h('span', { class: 'part-bars', 'aria-hidden': 'true' }, bar(g.pnl, g.pnl > 0 ? 'up' : 'down'), bar(g.bench, 'bench')),
        g.symbols.length ? [cell('רווח', g.pnl), cell(bench(), g.bench, 'muted'), cell('הפער', g.edge, dirClass(Math.round(g.edge)))]
          : [cell('רווח', null), cell(bench(), null), cell('הפער', null)]))),
      legend('החלק'),
      Math.abs(A.total.other) >= 0.5 ? h('p', { class: 'small muted' }, 'הרווח כאן כולל עמלות. דיבידנד, מס וריבית לא שייכים לחלק מסוים: ', num(money(A.total.other)), '.') : null));
}

/* ── 3. החלק שנבחר לפי חודש ── months = כל חודשי הטווח; חודש שהחלק לא הוחזק בו נשאר ריק */
function monthsPanel(G, months) {
  const by = new Map(G.months.map(m => [m.key, m]));
  const items = months.map(({ key }) => { const m = by.get(key); return { key, label: `${Number(key.slice(5))}/${key.slice(2, 4)}`, value: m ? m.pnl : null, others: [m ? m.bench : null] }; });
  const read = h('div'), title = `${G.label} לפי חודש`;
  const hover = key => {
    const m = by.get(key), it = items.find(x => x.key === key);
    if (!m) { mount(read, legend(G.label)); return; }
    mount(read, h('div', { class: 'pb-read' }, h('b', null, it.label), h('span', null, `${G.label} `, num(money(m.pnl), dirClass(m.pnl))),
      h('span', null, dot('--s-2'), `${bench()} `, num(money(m.bench))), h('span', null, 'הפער ', num(money(m.edge), dirClass(m.edge)))));
  };
  hover(null);
  return h('section', { class: 'panel' }, h('div', { class: 'panel-h' }, h('h2', null, title)),
    h('div', { class: 'panel-b fit' }, periodBars({ items, colors: ['--s-2'], format: axisMoney, onHover: hover, label: title, tip: { names: [G.label, bench()], format: money } }), read));
}

/* ── 4. מאיפה בא הפער, וכל הניירות בלחיצה ── */
function gapPanel(G, redraw) {
  const box = h('div', { class: 'part-syms' });
  const all = h('details', { class: 'fold', open: st.all }, h('summary', null, G.symbols.length === 1 ? 'פירוט הנייר, ושיוך לחלק אחר' : `כל ${G.symbols.length} הניירות, ושיוך נייר לחלק אחר`), box);
  const fill = () => { if (all.open && !box.childElementCount) mount(box, symbolsTable(G, redraw)); };
  all.addEventListener('toggle', () => { st.all = all.open; fill(); });
  fill();
  return h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h2', null, `${G.label}: מאיפה בא הפער`), G.id === 'active'
        ? h('a', { class: 'btn sm', href: hrefOf('invest', 'mytrading'), title: 'כל הטריידים של המסחר האקטיבי יחד' }, 'איך סחרתי')
        : h('span', { class: 'chart-note' }, `כל נייר מול ${bench()}`)),
    h('div', { class: 'panel-b' }, edgeBars(topEdges(G.symbols, { up: 6, down: 7 })), all));
}

function symbolsTable(G, redraw) {
  const pick = s => {
    const sel = h('select', { class: 'btn sm', 'aria-label': `החלק של ${s.symbol}` }, GROUPS.map(x => h('option', { value: x.id, selected: x.id === s.group }, x.label)));
    sel.addEventListener('click', e => e.stopPropagation());
    sel.addEventListener('change', async () => {
      const next = { ...((settings && settings.map) || {}), [s.symbol]: sel.value };
      sel.disabled = true;
      try {
        await store.put('settings', 'strategy', { map: next }, { isNew: !settings });
        settings = { ...(settings || {}), map: next };
        toast(`${s.symbol} עבר ל"${GROUPS.find(x => x.id === sel.value).label}"`);
        redraw();
      } catch (e) { sel.disabled = false; sel.value = s.group; toast(`השמירה נכשלה: ${e.message || e}`); }
    });
    return sel;
  };
  return table({
    columns: [
      { key: 's', label: 'נייר', render: s => h('a', { href: stockHref(s.symbol), class: 'sym sym-l' }, symLogo(s.symbol, 'sm'), s.symbol) },
      { key: 'pnl', label: 'רווח', num: true, render: s => num(money(s.pnl)) },
      { key: 'bench', label: bench(), num: true, render: s => num(money(s.bench), 'muted') },
      { key: 'edge', label: 'הפער', num: true, render: s => num(money(s.edge), dirClass(Math.round(s.edge))) },
      { key: 'fee', label: 'עמלות', num: true, render: s => num(usd(s.fees, { digits: 0 })) },
      { key: 'grp', label: 'חלק', render: pick },
    ],
    rows: G.symbols.map(s => ({ ...s, id: s.symbol })),
  });
}
