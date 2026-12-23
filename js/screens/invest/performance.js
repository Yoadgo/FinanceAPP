/* ================================================================
   PERFORMANCE — "האם הבחירות שלי שוות יותר מ-IVV". (יועד, 29.9.2026;
   נוקה 23.12.2026 בשפה של תחקיר המסחר.)

     1. התיק מול IVV — הפער, הרווח והתשואה השנתית, ו-IVV ליד כל מספר.
     2. תשואה לאורך זמן — שני קווים, השם בקצה הקו (performanceChart.js).
     3. מאיפה בא הפער — הניירות שהזיזו הכי הרבה; כל הניירות בלחיצה.
     4. ממה השווי מורכב — משפט אחד; הפירוט בלחיצה (valueBreakdown.js).

   הכותרות קבועות: שמות של מה שמוצג, לא מסקנות (יועד, 23.12.2026 —
   "כותרות שנכונות לכל זמן"). המסקנה נקראת מהמספרים.

   החישוב: engines/efficiency.js (הפער) + engines/performanceView.js.
   ================================================================ */
import { h, mount, num } from '../../ui/dom.js';
import { emptyState, errorState, loading, kpi, table, chip, note } from '../../ui/components.js';
import { usd, pct, dirClass } from '../../core/format.js';
import { hrefOf, stockHref } from '../../core/routes.js';
import { loadInvest, loadMarket, hasHistory, autoFxError } from './data.js';
import { performanceChart } from './performanceChart.js';
import { valueBreakdown } from './valueBreakdown.js';
import { efficiency, verdictText } from '../../engines/efficiency.js';
import { topEdges } from '../../engines/performanceView.js';
import { investSeries, depositsUsd } from '../../engines/series.js';
import { BENCHMARK } from '../../config.js';

let filter = 'all';

export async function render(el, ctx) {
  mount(el, head(), loading('card'), loading('table'));
  let inv, market;
  try { [inv, market] = await Promise.all([loadInvest(), loadMarket()]); }
  catch (e) { mount(el, head(), errorState({ error: e, onRetry: () => render(el, ctx) })); return; }
  if (!inv.docs.length) {
    mount(el, head(), emptyState({ title: 'אין עדיין תנועות', text: 'הניתוח נבנה מהתנועות אחרי המיגרציה.', actions: [h('a', { class: 'btn primary', href: hrefOf('ingest', 'migrate') }, 'למיגרציה')] }));
    return;
  }
  if (!hasHistory(market)) {
    mount(el, head(), emptyState({
      title: `אין היסטוריית מחירים של ${BENCHMARK}`,
      text: 'כדי לדעת מה המדד היה עושה באותם ימים בדיוק, צריך את הסגירות היומיות שלו. הן נמשכות מגיליון המחירים במסך המיגרציה, בלחיצה אחת.',
      actions: [h('a', { class: 'btn primary', href: hrefOf('ingest', 'migrate') }, 'למשיכת היסטוריה')],
    }));
    return;
  }
  draw(el, inv, market);
}

function head(tools) {
  return h('div', { class: 'world-head' }, h('h1', null, 'ביצועים מול מדד'), tools || h('span', { class: 'question' }, `האם הבחירות שלי שוות יותר מ-${BENCHMARK}`));
}

function draw(el, inv, market) {
  const rows = filter === 'all' ? inv.rows : inv.rows.filter(r => r.Portfolio === filter);
  let e;
  try { e = efficiency(rows, market.history, { bench: BENCHMARK, fx: market.fx }); }
  catch (err) { mount(el, head(), errorState({ title: 'החישוב נכשל', error: err })); return; }

  let S = null, deposits = null, error = null;
  try { S = investSeries(rows, market.history, market.fx, BENCHMARK); deposits = depositsUsd(rows, market.fx); }
  catch (err) { error = err && err.code === 'fx-missing' && autoFxError ? new Error(`${err.message}. ההשלמה האוטומטית של השערים נכשלה: ${autoFxError}.`) : err; }

  const filters = h('div', { class: 'seg', role: 'group', 'aria-label': 'תיק' },
    ['all', ...inv.portfolios].map(p => h('button', { type: 'button', 'aria-pressed': String(filter === p), onclick: () => { filter = p; draw(el, inv, market); } }, p === 'all' ? 'כל התיקים' : p)));
  const partial = e.bySymbol.filter(s => s.incomplete).map(s => s.symbol);

  mount(el,
    head(filters),
    strip(e.total),
    partial.length ? note(`ל-${partial.length} ניירות חסרים מחירים לחלק מהעסקאות (${partial.slice(0, 6).join(', ')}${partial.length > 6 ? '…' : ''}). הסך הכולל לא כולל את העסקאות האלה.`, { kind: 'info' }) : null,
    performanceChart({ S, deposits, history: market.history, error }),
    gapPanel(e),
    S ? valueBreakdown({ rows, market, S, deposits }) : null);
}

/* ── 1. התיק מול IVV: שלושה מספרים, ו-IVV ליד כל אחד ── */
function strip(t) {
  const vs = v => [`${BENCHMARK}: `, num(v)];
  return h('div', { class: 'strip lead' },
    kpi({ label: `הפער מול ${BENCHMARK}`, value: usd(t.edge, { sign: true, digits: 0 }), cls: dirClass(t.edge), ctx: 'מההתחלה, על אותו כסף ובאותם ימים',
      trace: { title: `הפער מול ${BENCHMARK}`, total: t.edge, totalText: usd(t.edge, { sign: true, digits: 0 }),
        formula: `הרווח של התיק אחרי עמלות, פחות מה ש-${BENCHMARK} היה מרוויח על אותו כסף, מיום כל קנייה ועד המכירה (או עד היום).`,
        parts: [{ label: 'התיק הרוויח', valueText: usd(t.net, { sign: true }) }, { label: `פחות מה ש-${BENCHMARK} היה מרוויח`, valueText: usd(-t.benchPnl, { sign: true }) }], partsSum: t.net - t.benchPnl,
        note: `ל-${BENCHMARK} לא חושבה עמלה, ולכן ההשוואה נוטה מעט לטובתו.` } }),
    kpi({ label: 'התיק הרוויח', value: usd(t.net, { sign: true, digits: 0 }), size: 'sm', ctx: vs(usd(t.benchPnl, { sign: true, digits: 0 })),
      trace: { title: 'התיק הרוויח', total: t.net, totalText: usd(t.net, { sign: true, digits: 0 }), formula: 'רווח ממומש ולא ממומש, פחות כל העמלות. לפני מס.',
        parts: [{ label: 'רווח (ממומש + לא ממומש)', valueText: usd(t.pnl, { sign: true }) }, { label: 'עמלות', valueText: usd(-t.commissions) }], partsSum: t.pnl - t.commissions } }),
    kpi({ label: 'תשואה שנתית על ההון', value: pct(t.annualPct), size: 'sm', ctx: vs(pct(t.benchAnnualPct)) }));
}

/* ── 3. מאיפה בא הפער ── */
function gapPanel(e) {
  const T = topEdges(e.bySymbol);
  const bar = (label, edge) => {
    const w = T.max ? (Math.abs(edge) / T.max) * 50 : 0;
    return h('div', { class: 'gap-row' }, label,
      h('div', { class: 'gap-track', 'aria-hidden': 'true' }, h('i', { class: edge > 0 ? 'up' : 'down', style: { width: `${w}%`, [edge > 0 ? 'left' : 'right']: '50%' } })),
      num(usd(edge, { sign: true, digits: 0 }), dirClass(Math.round(edge))));
  };
  const line = s => bar(h('a', { class: 'sym', href: stockHref(s.symbol) }, s.symbol), s.edge);
  const skipped = e.skipped.noPrice.length + e.skipped.noBench.length + e.skipped.badData.length;

  /* הטבלה המלאה נבנית רק כשפותחים אותה */
  const box = h('div');
  const all = h('details', { class: 'fold' }, h('summary', null, `כל ${e.bySymbol.length} הניירות`), box);
  all.addEventListener('toggle', () => {
    if (!all.open || box.childElementCount) return;
    mount(box, symbolTable(e), skipped ? h('p', { class: 'small muted' }, `לא נכללו: ${skipped} קניות שחסר להן מחיר או תאריך.`) : null);
  });
  return h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h2', null, 'מאיפה בא הפער'), h('span', { class: 'chart-note' }, `כל נייר מול ${BENCHMARK}, באותם ימים`)),
    h('div', { class: 'panel-b' },
      h('div', { class: 'gap-bars' }, T.up.map(line), T.up.length && T.down.length ? h('div', { class: 'gap-sep' }) : null, T.down.map(line),
        T.rest ? bar(h('span', null, T.rest.count === 1 ? 'עוד נייר אחד' : `עוד ${T.rest.count} ניירות`), T.rest.edge) : null),
      all));
}

function symbolTable(e) {
  return table({
    columns: [
      { key: 'symbol', label: 'נייר', render: s => h('span', { class: 'sym' }, s.symbol) },
      { key: 'edge', label: 'הפער', num: true, render: s => num(usd(s.edge, { sign: true, digits: 0 }), dirClass(s.edge)) },
      { key: 'net', label: 'הרוויח', num: true, render: s => num(usd(s.net, { sign: true, digits: 0 })) },
      { key: 'bench', label: BENCHMARK, num: true, render: s => (s.incomplete ? chip('חסר מחיר', 'attn') : num(usd(s.benchPnl, { sign: true, digits: 0 }), 'muted')) },
    ],
    rows: e.bySymbol.map(s => ({ ...s, id: s.symbol })),
    onRow: (s, tr) => {
      const next = tr.nextElementSibling, open = next && next.classList.contains('detail');
      tr.parentElement.querySelectorAll('tr.detail').forEach(x => x.remove());
      tr.parentElement.querySelectorAll('tr.expanded').forEach(x => x.classList.remove('expanded'));
      if (open) return;
      tr.classList.add('expanded');
      tr.after(h('tr', { class: 'detail' }, h('td', { colspan: '4' }, h('div', { style: { display: 'grid', gap: '6px' } },
        h('b', null, verdictText(s, BENCHMARK)),
        h('span', { class: 'small muted' }, `${s.entries} כניסות · ${s.exits ? `${s.wins} יציאות ברווח, ${s.losses} בהפסד` : 'עוד לא נמכר'} · עמלות ${usd(s.commissions)} · תיקים: ${s.portfolios.join(', ')}`),
        h('a', { class: 'btn sm', href: stockHref(s.symbol), style: { justifySelf: 'start' } }, `לכרטיס ${s.symbol} ←`)))));
    },
  });
}
