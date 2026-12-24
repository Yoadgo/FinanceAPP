/* ================================================================
   STOCK — כרטיס נייר (24.12.2026). "מה עשיתי עם הנייר, מה יצא לי,
   ומה אם אמכור עכשיו". כולל את יומן המחקר. הכול במסך אחד:
     1. שלושה מספרים: הרווח אחרי עמלות, מול IVV בתקופת ההחזקה, ומה
        מוחזק עכשיו.
     2. המחיר, עם נקודה לכל חודש שבו פעלתי וקו העלות הממוצעת.
     3. שורת כרטיסים מצומצמת. לחיצה פותחת את הפירוט ליד הגרף: התזה,
        ההיסטוריה (מומש, עמלות, פעולות), סטטיסטיקות, אם אמכור עכשיו,
        והקניות שעדיין מוחזקות.
   קישור ישיר: #/invest/stock/GOOGL. החישוב: engines/stock.js,
   journal.js, efficiency.js, ledger.js. טקסט = textContent בלבד.
   ================================================================ */
import { h, mount, num } from '../../ui/dom.js';
import { emptyState, errorState, loading, chip, note, kpi } from '../../ui/components.js';
import { toast } from '../../ui/toast.js';
import { usd, pct, qty as fq, day, todayIso, dirClass } from '../../core/format.js';
import { hrefOf, stockHref } from '../../core/routes.js';
import { session } from '../../core/auth.js';
import * as store from '../../core/store.js';
import * as liveApi from '../../core/live.js';
import { loadInvest, loadMarket, hasHistory, autoHistoryError } from './data.js';
import { efficiency } from '../../engines/efficiency.js';
import { KINDS, normalizeEntry, currentThesis, entriesFor, targetGap, symbolsIndex } from '../../engines/journal.js';
import { stockSummary, stockYears, tradeMarkers, monthDots, TAX_RATE } from '../../engines/stock.js';
import { tradeGroups } from '../../engines/ledger.js';
import { friction } from '../../engines/friction.js';
import { tradeChart } from '../../ui/charts.js';
import { comparePicker } from '../../ui/comparePicker.js';
import { compareSymbols, rebasePct, closeBefore } from '../../engines/compare.js';
import { BENCHMARK } from '../../config.js';
import { lotsPanel } from './lots.js';

const DAY = 86400000;
const RANGES = [['1y', 'שנה'], ['3y', '3 שנים'], ['all', 'מהקנייה הראשונה']];
let selected = null, view = null, range = 'all';
/* מה שהוקלד ולא נשמר, לנייר שמוצג: לא נמחק כשעוברים בין הכרטיסים */
let draft = {};

export async function render(el, ctx) {
  const fromHash = decodeURIComponent(String(location.hash).split('/')[3] || '').toUpperCase();
  if (/^[A-Z][A-Z0-9.]{0,9}$/.test(fromHash)) selected = fromHash;
  mount(el, head(), loading('kpis'), loading('card'), loading('table'));
  let inv, market, live, entries;
  try {
    [inv, market, live, entries] = await Promise.all([loadInvest(), loadMarket(), liveApi.ready().catch(() => null), store.list('journal')]);
  } catch (e) { mount(el, head(), errorState({ error: e, onRetry: () => render(el, ctx) })); return; }
  entries = entries.map(e => ({ ...e, createdKey: e.createdAt && e.createdAt.toMillis ? String(e.createdAt.toMillis()).padStart(15, '0') : '' }));
  const index = symbolsIndex(entries, inv.positions, inv.rows);
  if (!index.length) {
    mount(el, head(), emptyState({ title: 'אין עדיין ניירות', text: 'היומן נבנה סביב הניירות שקנית. אחרי שיהיו תנועות, כל נייר יופיע כאן.', actions: [h('a', { class: 'btn primary', href: hrefOf('ingest', 'upload') }, 'לקליטת קובץ')] }));
    return;
  }
  if (!selected || !index.find(s => s.symbol === selected)) selected = index[0].symbol;
  let eff = null;
  try { if (hasHistory(market)) eff = efficiency(inv.rows, market.history, { bench: BENCHMARK, fx: market.fx }); } catch (e) { eff = null; }
  /* זיכוי מס פתוח השנה, לכל תיק (מגן המס) — בדולרים לפי שער היום */
  const creditsUsd = {};
  let creditNote = null;
  try {
    const fx = market.fx && market.fx.size ? market.fx : null;
    const Y = friction(inv.rows, { fx }).years.find(y => y.year === todayIso().slice(0, 4));
    if (Y) Y.portfolios.forEach(p => { if (p.unusedCredit > 0) { if (fx) creditsUsd[p.portfolio] = p.unusedCredit / fx.rateOn(todayIso()); else creditNote = 'יש זיכוי מס פתוח, אבל חסר שער דולר–שקל כדי לקזז אותו בהערכה.'; } });
  } catch (e) { creditNote = 'הזיכוי הפתוח לא חושב (חסר שער דולר–שקל).'; }
  draw(el, ctx, { inv, market, live, entries, index, eff, creditsUsd, creditNote });
}

function head(tools) {
  return h('div', { class: 'world-head' }, h('h1', null, 'כרטיס נייר'), tools || null);
}

function priceOf(sym, live, market) {
  const p = live && live.data && live.data.prices && live.data.prices[sym];
  if (p && isFinite(p.price)) return { price: p.price, asOf: p.asOf };
  const hist = market.history[sym];
  if (hist && hist.length) return { price: hist[hist.length - 1].close, asOf: hist[hist.length - 1].date };
  return null;
}

function symbolPicker(index, onPick) {
  const group = (label, list) => (list.length ? h('optgroup', { label }, list.map(s => h('option', { value: s.symbol, selected: s.symbol === selected ? true : null }, s.symbol))) : null);
  const held = index.filter(s => s.qty > 0), rest = index.filter(s => !(s.qty > 0)).sort((a, b) => a.symbol.localeCompare(b.symbol));
  const el = h('select', { class: 'btn st-pick', 'aria-label': 'נייר' }, group('מוחזקים, הגדולים קודם', held), group('לא מוחזקים', rest));
  el.addEventListener('change', () => onPick(el.value));
  return el;
}

function draw(el, ctx, data) {
  const { inv, market, live, entries, index, eff } = data, sym = selected;
  const redraw = () => draw(el, ctx, data);
  const go = s => { selected = s; draft = {}; history.replaceState(null, '', stockHref(s)); redraw(); };   // קישור שאפשר לשתף, בלי טעינה מחדש
  const px = priceOf(sym, live, market);
  const S = stockSummary(sym, inv.rows, { price: px ? px.price : null, creditsUsd: data.creditsUsd });
  const found = eff && eff.bySymbol.find(x => x.symbol === sym), E = found && !found.incomplete ? found : null;
  const edge = E ? S.net - E.benchPnl : null, held = S.qty > 1e-9;
  const thesis = currentThesis(sym, entries), lots = inv.positions.filter(p => p.symbol === sym);
  const X = { el, ctx, data, sym, px, S, thesis, lots, redraw };

  const strip = h('div', { class: 'strip lead' },
    kpi({ label: held ? 'הרווח על הנייר, אחרי עמלות' : 'הרווח על הנייר, אחרי עמלות. לא מוחזק', value: S.unrealized === null && held && !S.closedTrades ? '—' : usd(S.net, { sign: true }), cls: dirClass(S.net),
      ctx: held ? (S.unrealized === null ? 'אין מחיר לנייר, ולכן אין רווח על מה שמוחזק' : ['מומש ', num(usd(S.realized, { sign: true })), ', על הנייר ', num(usd(S.unrealized, { sign: true })), ', עמלות ', num(usd(-S.commissions))]) : ['מומש ', num(usd(S.realized, { sign: true })), ', עמלות ', num(usd(-S.commissions))] }),
    kpi({ label: `מול ${BENCHMARK} בתקופת ההחזקה`, value: edge === null ? '—' : usd(edge, { sign: true }), size: 'sm', cls: dirClass(edge),
      ctx: E ? [`${BENCHMARK} על אותו כסף ובאותם ימים: `, num(usd(E.benchPnl, { sign: true }))] : found ? 'חסרים מחירים לחלק מהעסקאות' : 'אין עדיין מה למדוד' }),
    kpi({ label: 'מוחזק עכשיו', value: held ? usd(S.value ?? S.openCost) : '—', size: 'sm',
      ctx: held ? [num(fq(S.qty)), ' מניות, עלות ממוצעת ', num(usd(S.avgCost, { digits: 2 })), S.value === null ? ', לפי עלות' : ''] : 'אין אחזקה פתוחה' }));

  /* הכרטיסים: מספר אחד לכל אחד, והפירוט ליד הגרף */
  const gap = thesis && px ? targetGap(px.price, thesis.target) : null;
  const tiles = [
    { id: 'thesis', label: 'התזה שלי', value: thesis ? (thesis.target ? `יעד ${usd(thesis.target)}` : 'נכתבה') : 'עוד לא נכתבה', ctx: thesis ? (gap === null ? day(thesis.date) : gap > 0 ? `עוד ${pct(gap * 100, { sign: false })} ליעד` : 'היעד הושג') : 'למה אני מחזיק, ומתי אצא', body: thesisView },
    { id: 'history', label: 'ההיסטוריה של הנייר', value: usd(S.realized, { sign: true }), cls: dirClass(S.realized), ctx: `מומש. עמלות ${usd(S.commissions)}`, body: historyView },
    S.closedTrades ? { id: 'stats', label: 'סטטיסטיקות מסחר', value: pct(S.winRate * 100, { sign: false, digits: 0 }), ctx: 'מהמכירות היו ברווח', body: statsView } : null,
    S.sellNow ? { id: 'sell', label: 'אם אמכור עכשיו', value: usd(S.sellNow.cashOut), ctx: 'נכנס ליד, אחרי מס ועמלה', body: sellView } : null,
    lots.length ? { id: 'lots', label: 'הקניות שעדיין מוחזקות', value: String(lots.reduce((a, p) => a + p.lots.length, 0)), ctx: S.firstDate ? `הראשונה ${day(lots.flatMap(p => p.lots.map(l => String(l.date).slice(0, 10))).sort()[0])}` : '', body: lotsView } : null,
  ].filter(Boolean);
  const cur = tiles.find(t => t.id === view) || tiles[thesis ? 0 : 1]   // בלי תזה: ההיסטוריה, לא טופס ריק;

  mount(el, head(symbolPicker(index, go)), strip,
    h('div', { class: 'one one-stock' }, chartPanel(X),
      h('section', { class: 'panel' }, h('div', { class: 'panel-h' }, h('h2', null, cur.label), cur.id === 'thesis' && thesis ? h('span', { class: 'chart-note' }, `${day(thesis.date)}, ${session.nameOf(thesis.createdBy)}`) : null), h('div', { class: 'panel-b' }, cur.body(X))),
      h('div', { class: 'st-tiles', role: 'group', 'aria-label': 'פירוט' }, tiles.map(t => h('button', { type: 'button', class: 'st-tile', 'aria-pressed': String(t === cur), onclick: () => { view = t.id; redraw(); } },
        h('span', { class: 'label' }, t.label), /[א-ת]/.test(t.value) ? h('b', null, t.value) : num(t.value, t.cls || ''), h('small', null, t.ctx))))));
}

/* ── המחיר והפעולות ── */
function chartPanel({ data, sym, S }) {
  const { inv, market } = data, hist = market.history[sym] || [];
  const notes = [
    ...(market.splitsApplied || []).filter(x => x.symbol === sym).map(x => note(`${x.ratio < 1 ? `איחוד מניות ב-${day(x.date)}: כל ${Math.round(1 / x.ratio)} הפכו לאחת` : `פיצול מניות ב-${day(x.date)}: כל אחת הפכה ל-${Math.round(x.ratio)}`}. המחירים שלפני הותאמו כדי שהגרף יהיה רציף.`, { kind: 'info' })),
    ...(inv.splitFills || []).filter(x => x.symbol === sym).map(x => note(`בתיק ${x.portfolio} הפיצול מ-${day(x.date)} עוד לא רשום בקובץ של הברוקר. הכמות חושבה: ${fq(x.before)} הפכו ל-${fq(x.after)}.`, { kind: 'info' }))];
  const title = h('h2', null, 'המחיר והפעולות שלי');
  if (hist.length <= 20) {
    return h('section', { class: 'panel' }, h('div', { class: 'panel-h' }, title), h('div', { class: 'panel-b' },
      note(hasHistory(market) ? `אין היסטוריית מחירים ל-${sym}. כדי שיהיה גרף צריך להוסיף את הנייר לגיליון המחירים.` : `אין עדיין היסטוריית מחירים${autoHistoryError ? ` (המשיכה האוטומטית נכשלה: ${autoHistoryError})` : ''}.`, { kind: 'info' }), notes));
  }
  const box = h('div', { class: 'chart', style: { height: '280px' } }), read = h('div', { class: 'st-read' });
  const dots = monthDots(tradeMarkers(sym, inv.rows)), last = data.market.history[sym][hist.length - 1];
  const picker = comparePicker({ key: 'stock', symbols: compareSymbols(market.history, { exclude: [sym] }), onChange: () => paint() });
  const seg = h('div', { class: 'seg', role: 'group', 'aria-label': 'טווח' }, RANGES.map(([k, l]) => h('button', { type: 'button', 'aria-pressed': String(range === k), onclick: ev => { range = k; [...seg.children].forEach(b => b.setAttribute('aria-pressed', String(b === ev.currentTarget))); paint(); } }, l)));
  let chart = null, seq = 0;
  const key = (c, t) => h('span', null, h('i', { style: { background: `var(${c})` } }), t);
  const say = (cmp, at) => {
    const did = at && !cmp.length ? dots.filter(d => d.date.slice(0, 7) === at.time.slice(0, 7)) : [];
    mount(read, at ? [num(day(at.time), 'muted'), h('b', null, sym, ' ', num(cmp.length ? pct(at.value) : usd(at.value, { digits: 2 }))), did.map(d => h('span', { class: d.side === 'buy' ? 'up' : 'down' }, `${d.side === 'buy' ? 'קנייה' : 'מכירה'} החודש: ${fq(d.qty)} ב-`, num(usd(d.price, { digits: 2 }))))]
      : [key('--up', 'קנייה'), key('--down', 'מכירה'), h('span', { class: 'muted' }, 'נקודה לכל חודש, גדולה יותר = יותר מניות'), ...cmp.map(c => key(c.color, `${c.sym}, באחוזים`))]);
  };
  const paint = async () => {
    const my = ++seq, cmp = picker.selected(), end = Date.parse(last.date);
    /* מהקנייה הראשונה = שנה לפניה, כדי לראות באיזו מגמה נקנה (יועד, 23.12.2026) */
    const start = range === 'all' ? (S.firstDate ? Date.parse(S.firstDate) - 365 * DAY : 0) : end - (range === '1y' ? 365 : 3 * 365) * DAY;
    const from = new Date(start).toISOString().slice(0, 10), cut = hist.filter(x => x.date >= from), closes = cut.length > 1 ? cut : hist, f0 = closes[0].date;
    let opts = { closes, markers: dots.filter(d => d.date >= f0), avgCost: S.qty > 0 ? S.avgCost : null, height: null, onHover: at => say(cmp, at) };
    if (cmp.length) {
      const base = closeBefore(hist, f0) || closes[0].close;
      opts = { ...opts, format: v => `${v > 0 ? '+' : ''}${v.toFixed(Math.abs(v) < 10 ? 1 : 0)}%`, closes: rebasePct(hist, f0).map(x => ({ date: x.time, close: x.value })),
        avgCost: S.qty > 0 ? (S.avgCost / base - 1) * 100 : null, overlays: cmp.map(c => ({ color: c.color, data: rebasePct(market.history[c.sym] || [], f0) })) };
    }
    say(cmp, null);
    if (chart) { chart.remove(); chart = null; }
    try { const made = await tradeChart(box, opts); if (my !== seq) made.remove(); else chart = made; }
    catch (e) { mount(box, note(`הגרף לא נטען: ${e.message || e}`, { kind: 'bad' })); }
  };
  setTimeout(paint, 0);                                  // ולא rAF: הוא לא רץ בלשונית מוסתרת
  return h('section', { class: 'panel' }, h('div', { class: 'panel-h' }, title, h('div', { class: 'tools' }, picker.el, seg)),
    h('div', { class: 'panel-b fit' }, read, box), notes.length ? h('details', { class: 'fold st-notes' }, h('summary', null, 'פיצול מניות: איך זה חושב'), notes) : null);
}

const kv = (label, value, cls = '') => h('div', { class: 'kv' }, h('span', null, label), /[א-ת]/.test(value) ? h('span', null, value) : num(value, cls));

/* ── ההיסטוריה: לפי שנה, ואז כל הפעולות ── */
function historyView({ data, sym, S }) {
  const Y = stockYears(sym, data.inv.rows), T = tradeGroups(data.inv.rawRows, data.inv.rows).filter(t => t.symbol === sym), many = S.portfolios.length > 1;
  const money = v => num(usd(v, { sign: true }), dirClass(Math.round(v)));
  return [
    h('table', { class: 'dense st-years' }, h('thead', null, h('tr', null, ['שנה', 'מומש', 'עמלות', 'אחרי עמלות'].map((t, i) => h('th', { scope: 'col', class: i ? 'num' : '' }, t)))),
      h('tbody', null, Y.map(y => h('tr', null, h('td', null, y.year), h('td', { class: 'num' }, y.sales ? money(y.realized) : '—'), h('td', { class: 'num' }, num(usd(-y.commissions))), h('td', { class: 'num' }, money(y.net)))),
        Y.length > 1 ? h('tr', { class: 'total' }, h('td', null, 'ביחד'), h('td', { class: 'num' }, money(S.realized)), h('td', { class: 'num' }, num(usd(-S.commissions))), h('td', { class: 'num' }, money(S.realized - S.commissions))) : null)),
    h('h3', { class: 'st-h' }, 'הפעולות'),
    h('table', { class: 'dense' }, h('thead', null, h('tr', null, ['תאריך', 'פעולה', 'מניות', 'מחיר', 'רווח'].map((t, i) => h('th', { scope: 'col', class: i > 1 ? 'num' : '' }, t)))),
      h('tbody', null, T.map(t => h('tr', null, h('td', null, num(day(t.date))), h('td', null, t.side === 'buy' ? 'קנייה' : 'מכירה', many ? h('small', { class: 'muted' }, ` ${t.portfolio}`) : null), h('td', { class: 'num' }, num(fq(t.qty))), h('td', { class: 'num' }, num(usd(t.price, { digits: 2 }))), h('td', { class: 'num' }, t.pnl !== null && t.side === 'sell' ? money(t.pnl) : ''))))),
    h('p', { class: 'small muted' }, 'הרווח בכל מכירה הוא לפני עמלות. פעולה שבוצעה בכמה חלקים באותו יום היא שורה אחת.')];
}

/* ── סטטיסטיקות: רק מה שאומר משהו על איך סחרתי ── */
function statsView({ S }) {
  const max = Math.max(Math.abs(S.avgWin || 0), Math.abs(S.avgLoss || 0));
  const bar = (label, v, cls) => h('div', { class: 'st-bar' }, h('span', null, label), h('div', null, h('i', { class: cls, style: { width: `${max ? (Math.abs(v || 0) / max) * 100 : 0}%` } })), num(v === null ? '—' : usd(v, { sign: true }), v === null ? '' : cls));
  return [
    bar('רווח ממוצע במכירה טובה', S.avgWin, 'up'), bar('הפסד ממוצע במכירה רעה', S.avgLoss, 'down'),
    h('div', { class: 'st-kvs' },
      kv('מכירות ברווח', `${S.wins} מתוך ${S.closedTrades}`), kv('זמן החזקה ממוצע עד מכירה', `${Math.round(S.avgHoldDays)} ימים`),
      kv('קניתי במחיר ממוצע', usd(S.avgBuy, { digits: 2 })), kv('מכרתי במחיר ממוצע', usd(S.avgSell, { digits: 2 }), dirClass(S.avgSell - S.avgBuy))),
    h('p', { class: 'small muted' }, 'לפני עמלות. המחירים מותאמים לפיצולים.')];
}

/* ── אם אמכור עכשיו ── */
function sellView({ data, S }) {
  const N = S.sellNow, seg = [['נכנס ליד', N.cashOut, 'var(--accent)'], ['מס משוער', N.tax, 'var(--s-3)'], ['עמלה', N.fee, 'var(--s-2)']].filter(x => x[1] > 0.5);
  return [
    h('div', { class: 'fr-bar', role: 'img', 'aria-label': seg.map(x => `${x[0]} ${usd(x[1])}`).join(', ') }, seg.map(([, v, c]) => h('i', { style: { flexGrow: String(v), background: c } }))),
    h('div', { class: 'st-read' }, seg.map(([l, v, c]) => h('span', null, h('i', { style: { background: c } }), l, ' ', num(usd(v))))),
    h('div', { class: 'st-kvs' },
      kv('שווי עכשיו', usd(N.value)), kv('הרווח על מה שמוחזק, אחרי מס ועמלה', usd(N.afterTax, { sign: true }), dirClass(N.afterTax)),
      kv('כל הרווח מהנייר מההתחלה, אחרי הכול', usd(N.lifetimeAfterTax, { sign: true }), dirClass(N.lifetimeAfterTax)),
      N.creditUsed > 0.5 ? kv('מזה נחסך במס, בזכות הפסדים שמומשו השנה', usd(N.creditUsed), 'up') : null),
    h('p', { class: 'small muted' }, `הערכה: מס של ${Math.round(TAX_RATE * 100)}% על הרווח בדולרים. בפועל הוא מחושב בשקלים וכולל את שינוי השער.${N.perPortfolio.length > 1 ? ' זיכוי מס מקזז רק באותו תיק.' : ''}${data.creditNote ? ` ${data.creditNote}` : ''}`)];
}

const lotsView = ({ data, lots, px }) => lots.map(p => lotsPanel(p, data.inv, px ? px.price : null));

/* ── התזה: שלושה שדות. שמירה מוסיפה רשומה ליומן, הקודמת נשארת בו. ── */
function thesisView(X) {
  const { sym, px, thesis, data } = X, was = { text: thesis ? thesis.text : '', target: thesis && thesis.target ? String(thesis.target) : '', exit: thesis ? thesis.exit || '' : '' };
  const field = (k, el) => { el.value = draft[k] ?? was[k]; el.addEventListener('input', () => { draft[k] = el.value; sync(); }); return el; };
  const text = field('text', h('textarea', { rows: '4', maxlength: '4000', placeholder: 'עוד לא נכתב' })), target = field('target', h('input', { type: 'number', step: '0.01', min: '0', placeholder: px ? `עכשיו ${px.price.toFixed(2)}` : '' })), exit = field('exit', h('input', { type: 'text', maxlength: '500', placeholder: 'למשל: סגירה מתחת לתמיכה' }));
  const save = h('button', { type: 'submit', class: 'btn primary sm' }, thesis ? 'שמירת תזה מעודכנת' : 'שמירה');
  const sync = () => { save.disabled = !text.value.trim() || (text.value === was.text && target.value === was.target && exit.value === was.exit); };
  sync();
  const f = h('form', { class: 'st-form' }, h('label', null, 'למה אני מחזיק', text), h('div', { class: 'st-two' }, h('label', null, 'מחיר יעד, בדולרים', target), h('label', null, 'מה יגרום לי לצאת', exit)), save);
  f.addEventListener('submit', async e => { e.preventDefault(); save.disabled = true; if (!await saveEntry(X, { kind: 'thesis', text: text.value, target: target.value, exit: exit.value })) save.disabled = false; });
  const others = entriesFor(sym, data.entries).filter(e => !thesis || e.id !== thesis.id).sort((a, b) => b.date.localeCompare(a.date));
  return [f, h('details', { class: 'fold', open: draft.more ? true : null, ontoggle: e => { draft.more = e.currentTarget.open; } }, h('summary', null, others.length ? `עוד מהיומן · ${others.length}` : 'הוספת עדכון או לקח'), noteForm(X), others.map(e => noteItem(X, e)))];
}

async function saveEntry({ el, ctx, sym }, input) {
  const { entry, problems } = normalizeEntry({ symbol: sym, date: todayIso(), ...input });
  if (problems.length) { toast(problems.join(', ')); return false; }
  try {
    await store.put('journal', `j-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`, entry);
    draft = { more: draft.more }; toast('נשמר ביומן'); render(el, ctx);
    return true;
  } catch (err) { toast(`השמירה נכשלה: ${err.message || err}`, { ms: 12000 }); return false; }
}

function noteForm(X) {
  const kind = h('select', { class: 'btn sm', 'aria-label': 'סוג' }, ['update', 'lesson'].map(k => h('option', { value: k }, KINDS[k])));
  const date = h('input', { type: 'date', class: 'btn sm', value: todayIso(), max: todayIso(), 'aria-label': 'תאריך' }), text = h('input', { type: 'text', class: 'btn sm', maxlength: '4000', placeholder: 'מה השתנה, או מה למדתי', 'aria-label': 'טקסט' });
  text.value = draft.note || ''; text.addEventListener('input', () => { draft.note = text.value; });
  const f = h('form', { class: 'st-note' }, kind, date, text, h('button', { type: 'submit', class: 'btn sm' }, 'הוספה'));
  f.addEventListener('submit', e => { e.preventDefault(); saveEntry(X, { kind: kind.value, date: date.value, text: text.value }); });
  return f;
}

function noteItem({ el, ctx }, e) {
  const del = h('button', { class: 'btn sm ghost', type: 'button' }, 'מחיקה');
  let armed = false;
  del.addEventListener('click', async () => {
    if (!armed) { armed = true; del.textContent = 'בטוח?'; setTimeout(() => { armed = false; del.textContent = 'מחיקה'; }, 4000); return; }
    del.disabled = true;
    try { await store.voidDoc('journal', e.id); toast('הרשומה נמחקה (נשמרת במסד כמבוטלת)'); render(el, ctx); }
    catch (err) { del.disabled = false; toast(`המחיקה נכשלה: ${err.message || err}`); }
  });
  return h('div', { class: 'st-entry' }, h('div', null, num(day(e.date), 'muted'), chip(KINDS[e.kind] || e.kind, e.kind === 'lesson' ? 'attn' : ''), h('span', { class: 'small muted' }, session.nameOf(e.createdBy)), e.target ? h('span', { class: 'small' }, 'יעד ', num(usd(e.target, { digits: 2 }))) : null, del),
    h('p', { class: 'journal-text' }, e.text), e.exit ? h('p', { class: 'small muted' }, `יציאה: ${e.exit}`) : null);
}
