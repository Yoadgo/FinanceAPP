/* ================================================================
   STOCK — כרטיס נייר (סבב שני, 24.12.2026). "מטרתו לסייע לי בניהול
   וניתוח טריידים", ולצד זה מבט על המניה כולה, כי יועד משלב מסחר
   והחזקה ארוכה. שתי תצוגות, אותה כותרת ואותם מספרים למעלה:
     · הטריידים — גרף עם רקע לכל טרייד, הטרייד שנבחר לידו, ולמטה
       השפל והשיא של כל טרייד ומה קרה למחיר אחרי היציאה.
     · המניה בכללותה — שנים של מחיר מול טיקר אחר, הרווח והעמלות לפי
       שנה, מספרי המסחר, וכל קנייה שעדיין מוחזקת.
   ליד כל כותרת "?" עם הסבר במילים (ui/explain.js).
   קישור ישיר: #/invest/stock/GOOGL. החישוב: engines/trades.js, stock.js,
   efficiency.js, journal.js, ledger.js. התזה: stockThesis.js.
   ================================================================ */
import { h, mount, num } from '../../ui/dom.js';
import { emptyState, errorState, loading, chip, note } from '../../ui/components.js';
import { toast } from '../../ui/toast.js';
import { explain } from '../../ui/explain.js';
import { itemBars, s } from '../../ui/svg.js';
import { stockChart, gainChart } from '../../ui/stockChart.js';
import { comparePicker } from '../../ui/comparePicker.js';
import { usd as money, pct, qty as fq, day, todayIso, dirClass } from '../../core/format.js';
import { hrefOf, stockHref } from '../../core/routes.js';
import { companyName, logoUrl } from '../../core/companies.js';
import * as store from '../../core/store.js';
import * as liveApi from '../../core/live.js';
import { followPrices, stopFollow, asOfNote } from '../liveView.js';
import { loadInvest, loadMarket, hasHistory, autoHistoryError } from './data.js';
import { efficiency } from '../../engines/efficiency.js';
import { symbolsIndex, currentThesis } from '../../engines/journal.js';
import { stockSummary, stockYears, TAX_RATE } from '../../engines/stock.js';
import { stockTrades, stockBars, tradeStats, openBuys, costView, AFTER_DAYS } from '../../engines/trades.js';
import { priceFrom } from '../../engines/holdingsSummary.js';
import { groupOf } from '../../engines/strategy.js';
import { tradeGroups } from '../../engines/ledger.js';
import { friction } from '../../engines/friction.js';
import { compareSymbols, rebasePct } from '../../engines/compare.js';
import { BENCHMARK } from '../../config.js';
import { thesisPanel, clearDraft } from './stockThesis.js';
import { paymentsTable } from './dividends.js';
import { loadJournal } from './journalData.js';
import { focusTrade } from './journal.js';
import { pick as journalPick } from '../../engines/journalView.js';
import { openForm } from './journalForm.js';
import { docBlocks } from './journalParts.js';
import { actionsTable } from './journalActions.js';
import { suggestPanel } from './journalSuggest.js';
import { dividends, dividendYears, sumDividends } from '../../engines/dividends.js';

const YEAR = 365 * 86400000;
const usd = (v, o = {}) => money(v, { digits: 0, ...o });                      // סכומים בלי סנטים; מחיר למניה עם
const px2 = v => num(money(v, { digits: 2 })), gain = v => num(usd(v, { sign: true }), dirClass(v)), share = q => fq(q, 2);
const pc = (v, digits = 1) => pct(v === null ? null : v * 100, { digits });
const shift = (iso, ms) => new Date(Date.parse(iso) + ms).toISOString().slice(0, 10);
const daysText = n => (n === 0 ? 'באותו יום' : n === 1 ? 'יום אחד' : `${fq(n)} ימים`);

/* mode: null = לפי האסטרטגיה (מסחר אקטיבי נפתח על הטריידים, השאר על המניה כולה) */
let selected = null, mode = null, pickN = null, ma = true;
const tab = { trades: 'trade', whole: 'sum' }, range = { trades: 'trade', whole: 'all' };

export async function render(el, ctx) {
  stopFollow(el);
  const fromHash = decodeURIComponent(String(location.hash).split('/')[3] || '').toUpperCase();
  if (/^[A-Z][A-Z0-9.]{0,9}$/.test(fromHash) && fromHash !== selected) open(fromHash);
  mount(el, h('div', { class: 'world-head' }, h('h1', { class: 'dup' }, 'כרטיס נייר')), loading('kpis'), loading('card'), loading('table'));
  let inv, market, live, entries, plan;
  try {
    [inv, market, live, entries, plan] = await Promise.all([loadInvest(), loadMarket(), liveApi.ready().catch(() => null), store.list('journal'), store.get('settings', 'strategy').catch(() => null)]);
  } catch (e) { mount(el, h('div', { class: 'world-head' }, h('h1', { class: 'dup' }, 'כרטיס נייר')), errorState({ error: e, onRetry: () => render(el, ctx) })); return; }
  const journal = await loadJournal().catch(() => null);
  entries = entries.map(e => ({ ...e, createdKey: e.createdAt && e.createdAt.toMillis ? String(e.createdAt.toMillis()).padStart(15, '0') : '' }));
  const index = symbolsIndex(entries, inv.positions, inv.rows);
  if (!index.length) {
    mount(el, h('div', { class: 'world-head' }, h('h1', { class: 'dup' }, 'כרטיס נייר')), emptyState({ title: 'אין עדיין ניירות', text: 'הכרטיס נבנה סביב הניירות שקנית. אחרי שיהיו תנועות, כל נייר יופיע כאן.', actions: [h('a', { class: 'btn primary', href: hrefOf('ingest', 'upload') }, 'לקליטת קובץ')] }));
    return;
  }
  if (!selected || !index.find(x => x.symbol === selected)) open(index[0].symbol);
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
  draw(el, ctx, { inv, market, live, entries, journal, index, eff, creditsUsd, creditNote, map: plan ? plan.map : null, cards: {} });
}

function open(sym) { selected = sym; mode = null; pickN = null; tab.trades = 'trade'; tab.whole = 'sum'; range.trades = 'trade'; range.whole = 'all'; clearDraft(); }

/* כל מה שמחושב על נייר, פעם אחת לכל נייר בכניסה למסך */
function card(data, sym) {
  if (data.cards[sym]) return data.cards[sym];
  const { inv, market, live, eff } = data, closes = market.history[sym] || [];
  const quote = priceFrom(live && live.data && live.data.prices ? live.data.prices[sym] : null, closes), price = quote ? quote.price : null;
  const S = stockSummary(sym, inv.rows, { price, creditsUsd: data.creditsUsd }), T = stockTrades(sym, inv.rows, closes, { price, asOf: quote && quote.asOf, bench: market.history[BENCHMARK] || [] });
  const found = eff && eff.bySymbol.find(x => x.symbol === sym), lots = openBuys(sym, inv.rows, price);
  data.div = data.div || dividends(inv.rows).list;
  return (data.cards[sym] = { div: data.div.filter(x => x.symbol === sym), sym, quote, price, S, trades: T.trades, stats: tradeStats(T.trades), bars: closes.length > 20 ? stockBars(closes, T.days) : null, actions: T.trades.flatMap(t => t.actions), lots,
    cost: costView(S.avgCost, lots, price), bench: found && !found.incomplete ? found.benchPnl : null, held: S.qty > 1e-9, unpriced: S.qty > 1e-9 && S.unrealized === null });
}

function draw(el, ctx, data) {
  const C = card(data, selected), redraw = () => draw(el, ctx, data), view = mode || (groupOf(selected, data.map) === 'active' ? 'trades' : 'whole');
  const go = sym => { open(sym); history.replaceState(null, '', stockHref(sym)); redraw(); };    // קישור שאפשר לשתף, בלי טעינה מחדש
  const pick = (n, at = 'trade') => { pickN = n; mode = 'trades'; tab.trades = at; range.trades = 'trade'; redraw(); };
  const X = { ...C, data, view, pick, redraw, thesis: currentThesis(selected, data.entries), T: C.trades.find(t => t.n === pickN) || C.trades[C.trades.length - 1] || null, reload: () => render(el, ctx) };
  mount(el, header(X, go), strip(X),
    h('div', { class: 'one one-stock' },
      h('div', { class: 'st-main' }, chartPanel(X), sidePanel(X)),
      h('div', { class: 'st-bot' }, view === 'trades' ? [rangesPanel(X), afterPanel(X)] : [C.lots.length > 1 && C.price ? lotsPanel(X) : rangesPanel(X), gainPanel(X)], thesisPanel(X))));
  /* מחיר שזז: הכרטיס מחושב ומצויר מחדש */
  followPrices(el, [selected], () => {
    data.live = liveApi.snapshot(); data.cards = {};
    if (data.journal) data.journal = data.journal.reprice();
    draw(el, ctx, data);
  });
}

/* ── הכותרת: מי הנייר, איזו תצוגה, ומעבר לנייר אחר ── */
function header({ sym, quote, held, trades, view, data, redraw }, go) {
  const stamp = quote ? asOfNote([sym], data.market.history) : null;
  const last = trades[trades.length - 1], logo = logoUrl(sym);
  const seg = [['trades', 'הטריידים'], ['whole', 'המניה בכללותה']].map(([k, l]) => h('button', { type: 'button', 'aria-pressed': String(view === k), onclick: () => { mode = k; redraw(); } }, l));
  return h('div', { class: 'world-head st-head' },
    h('span', { class: 'st-logo', 'aria-hidden': 'true' }, logo ? h('img', { src: logo, alt: '' }) : sym.slice(0, 2)),
    h('h1', null, num(sym), h('small', null, companyName(sym))),
    quote ? h('span', { class: 'st-px' }, px2(quote.price), quote.change === null ? null : num(pct(quote.change), dirClass(quote.change)), stamp) : h('span', { class: 'muted' }, 'אין מחיר'),
    last ? chip(held ? `מוחזק ${last.calDays ? daysText(last.calDays) : 'מהיום'}` : `לא מוחזק מ-${day(last.end)}`, held ? 'accent' : '') : null,
    h('div', { class: 'seg st-views', role: 'group', 'aria-label': 'תצוגה' }, seg), symbolPicker(data.index, go));
}

function symbolPicker(index, onPick) {
  const group = (label, list) => (list.length ? h('optgroup', { label }, list.map(x => h('option', { value: x.symbol, selected: x.symbol === selected ? true : null }, x.symbol))) : null);
  const el = h('select', { class: 'btn st-pick', 'aria-label': 'נייר' }, group('מוחזקים, הגדולים קודם', index.filter(x => x.qty > 0)), group('לא מוחזקים', index.filter(x => !(x.qty > 0)).sort((a, b) => a.symbol.localeCompare(b.symbol))));
  el.addEventListener('change', () => onPick(el.value));
  return el;
}

/* ── ארבעת המספרים ── */
const cell = (title, info, ...body) => h('div', { class: 'st-cell' }, h('span', { class: 'label' }, title, explain(title, ...info)), body);

function strip(X) {
  const { sym, S, bench, unpriced, view, held } = X, dash = !X.trades.length || (unpriced && !S.closedTrades), edge = bench === null ? null : S.net - bench;
  const part = (label, v) => h('span', null, h('small', null, label), v === null ? num('—') : gain(v)), cents = v => num(money(v, { digits: 2, sign: true }));
  const top = Math.max(Math.abs(S.net), Math.abs(bench || 0)) || 1, bar = (name, v, c) => [h('span', null, name), h('i', { style: { width: `${(Math.abs(v) / top) * 100}%`, background: c } }), gain(v)];
  return h('div', { class: 'strip st-strip' },
    cell('כמה הרווחתי על הנייר', ['כל הרווח וההפסד מהקנייה הראשונה ועד היום, אחרי שמורידים את העמלות. לפני מס.',
      h('table', null, h('tbody', null, [['ממכירות שכבר עשיתי', S.realized], ['על מה שאני מחזיק עכשיו, לפי המחיר היום', S.unrealized], ['עמלות ששילמתי', -S.commissions], ['ביחד', S.net]].filter(r => r[1] !== null).map(([l, v]) => h('tr', null, h('td', null, l), h('td', { class: 'num' }, cents(v)))))),
      'הרווח על מה שמוחזק עוד לא בכיס: הוא משתנה עם המחיר עד שמוכרים.', 'הדיבידנד מוצג אחרי מס, ולא נכלל במספר הגדול, כי גם מחירי המדד שמולו נמדד הנייר הם בלי דיבידנד.'],
      num(dash ? '—' : usd(S.net, { sign: true }), `st-big ${dash ? '' : dirClass(S.net)}`),
      h('div', { class: 'st-parts' }, part('ממכירות שעשיתי', S.realized), held ? part('על מה שמוחזק', S.unrealized) : null, part('עמלות', -S.commissions)),
      X.div.length ? h('small', null, 'ובנוסף, דיבידנד אחרי מס ', gain(sumDividends(X.div).net)) : null),
    cell(`מול ${BENCHMARK}`, [`כמה הייתי מרוויח אם בכל קנייה הייתי שם את אותו כסף ב-${BENCHMARK} (מדד S&P 500), ומוכר אותו באותו יום שבו מכרתי את ${sym}.`, 'המספר הגדול הוא ההפרש: ירוק = הנייר הרוויח יותר מהמדד, אדום = פחות.'],
      num(edge === null ? '—' : usd(edge, { sign: true }), `st-mid ${dirClass(edge)}`),
      edge === null ? h('small', null, !X.trades.length ? 'אין עדיין מה למדוד' : X.data.eff ? 'חסרים מחירים לחלק מהימים' : 'אין עדיין היסטוריית מחירים') : h('div', { class: 'st-vs' }, bar(sym, S.net, 'var(--s-1)'), bar(BENCHMARK, bench, 'var(--s-2)'))),
    view === 'whole' && X.cost ? costCell(X) : tradesCell(X),
    heldCell(X));
}

function tradesCell({ trades, stats, T, pick }) {
  const big = Math.max(1, ...trades.map(t => Math.abs(t.pnl)));
  return cell('הטריידים שלי, מהראשון לאחרון', ['טרייד מתחיל כשקונים נייר שלא היה מוחזק, ונגמר כשהכמות חוזרת ל-0. כל הקניות והמכירות באמצע הן חלק מאותו טרייד.', 'כל עמודה היא טרייד: למעלה בירוק = רווח, למטה באדום = הפסד. לחיצה פותחת אותו.'],
    h('div', { class: 'st-wl', dir: 'ltr' }, trades.map(t => h('button', { type: 'button', 'aria-pressed': String(T && t.n === T.n), 'aria-label': `טרייד ${t.n}: ${usd(t.pnl, { sign: true })}`, onclick: () => pick(t.n) },
      h('i', { style: { [t.pnl > 0 ? 'bottom' : 'top']: '50%', height: `${Math.max(4, Math.sqrt(Math.abs(t.pnl) / big) * 48)}%`, background: `var(--${t.pnl > 0 ? 'up' : 'down'})` } })))),
    h('small', null, stats.closed ? [num(String(stats.wins)), ' מתוך ', num(String(stats.closed)), ' שנסגרו היו ברווח', stats.avgWin === null ? '' : ['. בממוצע ', gain(stats.avgWin), ' בטרייד טוב'], stats.avgLoss === null ? '' : [stats.avgWin === null ? '. בממוצע ' : ', ', gain(stats.avgLoss), ' ברע']] : 'עוד אין טרייד שנסגר'));
}

function costCell({ cost, S, price }) {
  const up = cost.inProfit * 100;
  return cell('המחיר מול מה ששילמתי', ['כמה המחיר היום גבוה או נמוך מהמחיר הממוצע ששילמתי על המניות שאני מחזיק.', 'הפס: החלק הירוק הוא מניות שקניתי בזול יותר מהמחיר היום, והאדום מניות שקניתי ביוקר יותר.'],
    num(pc(cost.gap), `st-mid ${dirClass(cost.gap)}`), h('div', { class: 'st-split', role: 'img', 'aria-label': `${Math.round(up)}% מהמניות ברווח` }, up > 0 ? h('i', { style: { flexGrow: up, background: 'var(--up)' } }) : null, up < 100 ? h('i', { style: { flexGrow: 100 - up, background: 'var(--down)' } }) : null),
    h('small', null, px2(price), ' היום מול ', px2(S.avgCost), ' בממוצע', cost.need > 0 ? ['. כדי לחזור למחיר שלי צריך עלייה של ', num(pct(cost.need * 100, { sign: false }))] : ''));
}

function heldCell({ held, S, trades, price, data, sym }) {
  const last = trades[trades.length - 1], where = data.inv.positions.filter(p => p.symbol === sym);
  const info = ['כמה שוות המניות שיש לי עכשיו, בכל התיקים יחד. העלות הממוצעת היא המחיר ששילמתי למניה בממוצע, על המניות שעדיין מוחזקות.'];
  if (held) return cell('מוחזק עכשיו', info, num(usd(S.value ?? S.openCost), 'st-mid'), h('small', null, num(share(S.qty)), ' מניות, בעלות ממוצעת של ', px2(S.avgCost), S.value === null ? '. אין מחיר, ולכן השווי לפי העלות' : ''), where.length > 1 ? h('small', { class: 'muted' }, where.map(p => `${p.portfolio}: ${share(p.qty)}`).join(', ')) : null);
  const since = last && last.lastSell && price ? price / last.lastSell - 1 : null;
  return cell('מוחזק עכשיו', info, num('—', 'st-mid'), last ? h('small', null, 'מכרתי הכול ב-', num(day(last.end)), last.lastSell ? [', במחיר ', px2(last.lastSell)] : '', since === null ? '' : ['. מאז המחיר ', num(pc(since), dirClass(since))]) : null);
}

/* ── הגרף ── */
function chartPanel(X) {
  const { sym, view, bars, trades, T, actions, data, redraw } = X, W = view === 'whole', { inv, market } = data;
  const notes = [
    ...(market.splitsApplied || []).filter(x => x.symbol === sym).map(x => `${x.ratio < 1 ? `איחוד מניות ב-${day(x.date)}: כל ${Math.round(1 / x.ratio)} הפכו לאחת` : `פיצול מניות ב-${day(x.date)}: כל אחת הפכה ל-${Math.round(x.ratio)}`}. המחירים והכמויות שלפני הותאמו, כדי שהגרף יהיה רציף.`),
    ...(inv.splitFills || []).filter(x => x.symbol === sym).map(x => `בתיק ${x.portfolio} הפיצול מ-${day(x.date)} עוד לא רשום בקובץ של הברוקר. הכמות חושבה: ${fq(x.before)} הפכו ל-${fq(x.after)}.`),
    ...(inv.transferIssues || []).filter(x => x.symbol === sym).map(x => `ב-${day(x.date)} עברו ${fq(x.qty)} מניות מ-${x.from} ל-${x.to}, אבל ל-${fq(x.missing)} מהן אין קנייה רשומה בתיק ${x.from}. הן נספרות לפי המחיר ביום ההעברה, ולכן הרווח עליהן חלקי.`)];
  const title = h('h2', null, W ? 'המחיר לאורך השנים' : 'המחיר, הטריידים והרווח', explain(W ? 'המחיר לאורך השנים' : 'המחיר, הטריידים והרווח',
    'הקו הכחול הוא מחיר הנייר. משולש מלא = קניתי, משולש חלול = מכרתי, והקו המקווקו הוא העלות הממוצעת שלי באותו יום.', W ? '"+ השוואה" מוסיף נייר אחר. אז הכול מוצג באחוזים מתחילת הטווח, כדי שאפשר יהיה להשוות.' : 'הרקע הצבעוני הוא התקופה של כל טרייד. לחיצה על הפס הצבעוני שמתחת למחיר בוחרת טרייד.',
    'הקו התחתון: כמה כסף הרווחתי או הפסדתי עד אותו יום, אחרי עמלות.', 'ממוצע 50 ו-150: המחיר הממוצע ב-50 או ב-150 ימי המסחר האחרונים. בהשוואה לנייר אחר הם לא מוצגים.', ...notes));
  if (!bars) return h('section', { class: 'panel' }, h('div', { class: 'panel-h' }, title), h('div', { class: 'panel-b' }, note(hasHistory(market) ? `אין היסטוריית מחירים ל-${sym}. כדי שיהיה גרף צריך להוסיף את הנייר לגיליון המחירים.` : `אין עדיין היסטוריית מחירים${autoHistoryError ? ` (המשיכה האוטומטית נכשלה: ${autoHistoryError})` : ''}.`, { kind: 'info' })));

  const opts = W ? [['1y', 'שנה'], ['3y', '3 שנים'], ['all', 'הכול']] : [['trade', 'הטרייד'], ['1y', 'שנה'], ['all', 'הכול']], r = range[view];
  const last = bars[bars.length - 1].date, first = trades.length ? trades[0].start : bars[0].date, read = h('div', { class: 'st-read' }), body = h('div', { class: 'panel-b st-plot' }, read);
  let cut;
  if (r === 'trade' && T) {
    const i = Math.max(0, bars.findIndex(b => b.date >= T.start)), e = bars.findIndex(b => b.date >= T.end), j = e < 0 ? bars.length - 1 : e, pad = Math.max(22, Math.round((j - i) * 0.25));
    cut = bars.slice(Math.max(0, i - pad), j + pad + 1);
  } else { const from = r === 'all' ? shift(first, -YEAR) : shift(last, -(r === '1y' ? 1 : 3) * YEAR); cut = bars.filter(b => b.date >= from); }   // "הכול" = שנה לפני הקנייה הראשונה, לראות באיזו מגמה נקנה
  if (cut.length < 2) cut = bars;
  const picker = W ? comparePicker({ key: 'stock', symbols: compareSymbols(market.history, { exclude: [sym] }), onChange: () => paint() }) : null;
  const avgs = h('div', { class: 'seg' }, h('button', { type: 'button', 'aria-pressed': String(ma), onclick: () => { ma = !ma; redraw(); } }, 'ממוצעים'));
  const paint = () => {
    const compare = picker ? picker.selected().map(c => ({ ...c, data: new Map(rebasePct(market.history[c.sym] || [], cut[0].date).map(p => [p.time, p.value])) })) : [];
    avgs.hidden = compare.length > 0;
    /* שני הקווים מתחילים מ-0 באותו יום: הסגירה של היום הראשון בטווח */
    compare.forEach(c => { const b = [...c.data.values()][0]; if (b !== undefined) c.data.forEach((v, k) => c.data.set(k, ((1 + v / 100) / (1 + b / 100) - 1) * 100)); });
    mount(body, read, stockChart({ bars: cut, actions, trades: W ? [] : trades, sel: W || !T ? null : T.n, focus: r === 'trade' ? T : null, ma, compare, onPick: X.pick, read, label: `המחיר של ${sym}, הפעולות שלי והרווח` }));
  };
  paint();
  return h('section', { class: 'panel' }, h('div', { class: 'panel-h' }, title, h('div', { class: 'tools' }, picker && picker.el, avgs,
    h('div', { class: 'seg', role: 'group', 'aria-label': 'טווח' }, opts.map(([k, l]) => h('button', { type: 'button', 'aria-pressed': String(r === k), onclick: () => { range[view] = k; redraw(); } }, l))))), body);
}

/* ── החלק שליד הגרף ── */
function sidePanel(X) {
  const { view, S, T, trades } = X, { journal } = X.data, tabs = [view === 'trades' ? ['trade', 'הטרייד', tradeView] : ['sum', 'לפי שנה', yearsView], view === 'trades' && T && journal ? ['doc', 'התיעוד', docView] : null, ['acts', 'כל הפעולות', actionsView], X.div.length ? ['div', 'דיבידנד', dividendView] : null, S.sellNow ? ['sell', 'אם אמכור עכשיו', sellView] : null].filter(Boolean);
  const cur = tabs.find(t => t[0] === tab[view]) || tabs[0], step = (d, l) => h('button', { type: 'button', class: 'btn sm', disabled: !trades.some(t => t.n === T.n + d), onclick: () => { const at = tab.trades; X.pick(T.n + d, at); } }, l);
  return h('section', { class: 'panel' }, h('div', { class: 'panel-h' }, h('div', { class: 'st-tabs', role: 'group', 'aria-label': 'פירוט' }, tabs.map(t => h('button', { type: 'button', 'aria-pressed': String(t === cur), onclick: () => { tab[view] = t[0]; X.redraw(); } }, t[1]))),
    ['trade', 'doc'].includes(cur[0]) && trades.length > 1 ? h('div', { class: 'tools' }, step(-1, 'הקודם'), step(1, 'הבא')) : null), h('div', { class: 'panel-b' }, cur[2](X)));
}

/* מה שנכתב ביומן על הטרייד הזה. הכרטיס סופר את כל התיקים יחד והיומן כל בעלים
   לחוד, ולכן יכולים להיות כאן שני תיעודים. */
/* הטרייד של הכרטיס ביומן. הכרטיס סופר את כל התיקים יחד, ולכן יכולים להיות כאן שניים */
const journalOf = (D, sym, T) => (D && T ? D.list.filter(t => t.symbol === sym && !t.pending && t.start <= T.end && t.end >= T.start) : []);

/* כפתור לעמוד הטרייד, רק כשהטרייד מופיע באחת הרשימות של היומן */
function toTrade(D, t, label) {
  const list = D && ['open', 'closed', 'missing'].find(k => journalPick(D.list, k).includes(t));
  return list ? h('button', { type: 'button', class: 'btn sm', onclick: () => { focusTrade(t.key, list); location.hash = hrefOf('invest', `journal/${list}`); } }, label) : null;
}

/* מהטרייד שבכרטיס לעמוד הטרייד שלו ביומן */
function journalLinks(D, sym, T) {
  const list = journalOf(D, sym, T), links = list.map(t => toTrade(D, t, list.length > 1 ? `עמוד הטרייד: ${t.portfolios.join(', ')}` : 'לעמוד הטרייד')).filter(Boolean);
  return links.length ? h('div', { class: 'st-doc-b' }, links) : null;
}

function docView({ sym, T, data, redraw }) {
  const D = data.journal, mine = journalOf(D, sym, T);
  const again = async () => { try { data.journal = await loadJournal(); } catch (e) { toast(`הרענון נכשל: ${e.message || e}`); return; } redraw(); };
  return mine.map(t => h('div', { class: 'st-doc' }, h('div', { class: 'st-doc-h' }, h('b', null, `${t.portfolios.join(', ')}, מ-${day(t.start)}`), h('span', { class: 'st-doc-b' }, toTrade(D, t, 'לעמוד הטרייד'), h('button', { type: 'button', class: `btn sm${t.missing.length ? ' primary' : ''}`, onclick: () => openForm(t, D, again) }, t.missing.length ? 'להשלים' : 'עדכון'))), suggestPanel(t, D, again), docBlocks(t, again, D.entries), h('h3', { class: 'st-h' }, 'היסטוריה'), actionsTable(t, { entries: D.entries, onChange: again })));
}

function tradeView({ sym, T, price, data }) {
  if (!T) return h('p', { class: 'muted' }, 'אין עדיין טרייד בנייר הזה.');
  const buys = T.actions.filter(a => a.side === 'buy').length, sells = T.actions.length - buys, most = Math.max(...T.actions.map(a => a.held), 1);
  const lo = T.low, hi = T.peak, at = v => ((v - lo) / (hi - lo || 1)) * 100, zero = at(0), now = at(T.pnl), c = `var(--${T.pnl > 0 ? 'up' : 'down'})`;
  const fact = (l, v) => h('div', null, h('small', null, l), v);
  return [
    h('div', { class: 'st-res' }, num(usd(T.pnl, { sign: true }), `st-big ${dirClass(T.pnl)}`), h('small', null, `טרייד ${T.n}, `, T.open ? ['פתוח מ-', num(day(T.start))] : T.calDays ? [num(day(T.start)), ' עד ', num(day(T.end))] : num(day(T.start)), h('br'),
      num(pc(T.ret), dirClass(T.ret)), ' על ', num(usd(T.size)), ' שהושקעו', T.bench === null ? '' : [`. ${BENCHMARK} באותם ימים `, gain(T.bench)])),
    journalLinks(data.journal, sym, T),
    h('div', null, h('h3', { class: 'st-h' }, 'לאן הגיע הרווח בדרך', explain('לאן הגיע הרווח בדרך', 'השיא הוא הרווח הגבוה ביותר שהיה על הנייר במהלך הטרייד, והשפל הוא ההפסד העמוק ביותר. העיגול הוא איפה זה נגמר, או איפה זה עומד עכשיו.', 'רווח שהגיע לשיא ולא נשאר עד הסוף הוא רווח שהוחזר לשוק. נמדד לפי מחיר הסגירה של כל יום, אחרי עמלות.')),
      hi - lo < 1 || !T.calDays ? h('small', null, 'נפתח באותו יום, ולכן אין עדיין שיא ושפל בדרך.') : h('div', { class: 'st-trk', dir: 'ltr' },
        h('i', { style: { left: 0, width: `${zero}%`, background: 'var(--down-soft)' } }), h('i', { style: { left: `${zero}%`, right: 0, background: 'var(--up-soft)' } }), h('i', { style: { left: `${Math.min(zero, now)}%`, width: `${Math.abs(now - zero)}%`, background: c } }), h('u', { style: { left: `${zero}%` } }), h('b', { style: { left: `${now}%`, background: c } }),
        h('span', { class: 'l', dir: 'rtl' }, lo < 0 ? ['שפל ', num(usd(lo))] : 'לא היה בהפסד'), h('span', { class: 'r', dir: 'rtl' }, hi > 0 ? ['שיא ', num(usd(hi, { sign: true }))] : 'לא היה ברווח'), h('span', { class: 'm', dir: 'rtl', style: { left: `${Math.min(86, Math.max(14, now))}%` } }, T.open ? 'עכשיו ' : 'בסגירה ', num(usd(T.pnl, { sign: true }))))),
    h('div', { class: 'st-facts' }, fact(buys > 1 ? 'קניתי בממוצע ב-' : 'קניתי ב-', px2(T.avgBuy)), fact(T.open ? 'המחיר עכשיו' : sells > 1 ? 'מכרתי בממוצע ב-' : 'מכרתי ב-', px2(T.open ? price : T.avgSell)), fact('כמה זמן', h('span', null, daysText(T.calDays))), fact('עמלות', num(usd(-T.fees)))),
    h('div', null, h('h3', { class: 'st-h' }, 'הפעולות בטרייד', explain('הפעולות בטרייד', 'כל קנייה ומכירה, מהאחרונה לראשונה. אורך הפס הכחול הוא כמה מניות נשארו אחרי הפעולה.')), T.actions.slice().reverse().map(a => action(a, h('div', { class: 'st-q', title: `מוחזק אחרי הפעולה: ${share(a.held)}` }, h('i', { style: { width: `${(a.held / most) * 100}%` } }))))),
  ];
}
const action = (a, mid) => h('div', { class: 'st-act' }, num(day(a.date), 'muted'), h('span', null, a.side === 'buy' ? 'קנייה' : 'מכירה'), mid, h('span', null, num(share(a.qty)), ' ב-', px2(a.price)));

/* הרווח והעמלות לכל שנה, ומתחתיהם איך סחרתי */
function yearsView({ sym, S, stats, data }) {
  const Y = stockYears(sym, data.inv.rows), kv = (l, v, info) => h('div', { class: 'kv' }, h('span', null, l, info ? explain(l, info) : null), v);
  return [
    h('table', { class: 'dense st-years' }, h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'שנה'), ['ממכירות', 'עמלות', 'אחרי עמלות'].map(t => h('th', { scope: 'col', class: 'num' }, t)))),
      h('tbody', null, Y.map(y => h('tr', null, h('td', null, num(y.year)), h('td', { class: 'num' }, y.sales ? gain(y.realized) : num('—')), h('td', { class: 'num' }, num(usd(-y.commissions))), h('td', { class: 'num' }, gain(y.net)))),
        Y.length > 1 ? h('tr', { class: 'total' }, h('td', null, 'ביחד'), h('td', { class: 'num' }, gain(S.realized)), h('td', { class: 'num' }, num(usd(-S.commissions))), h('td', { class: 'num' }, gain(S.realized - S.commissions))) : null)),
    h('p', { class: 'small muted' }, 'רווח נספר בשנה שבה מכרתי. מה שעדיין מוחזק לא נמצא כאן.'),
    S.closedTrades ? h('div', { class: 'st-kvs' }, h('h3', { class: 'st-h' }, 'איך סחרתי בנייר'),
      kv('קניתי במחיר ממוצע של', px2(S.avgBuy), 'הממוצע של כל הקניות מההתחלה, גם של מניות שכבר נמכרו. לכן הוא שונה מהעלות הממוצעת של מה שמוחזק עכשיו.'), kv('מכרתי במחיר ממוצע של', px2(S.avgSell)),
      kv('מכירות ברווח', h('span', null, num(String(S.wins)), ' מתוך ', num(String(S.closedTrades))), 'כל חלק שנמכר נספר לבד, מול המחיר שבו הוא נקנה. לכן המספר גדול ממספר הטריידים.'),
      kv('רווח ממוצע במכירה טובה', S.avgWin === null ? num('—') : gain(S.avgWin)), kv('הפסד ממוצע במכירה רעה', S.avgLoss === null ? num('—') : gain(S.avgLoss)),
      kv('זמן ממוצע מקנייה עד מכירה', h('span', null, daysText(Math.round(S.avgHoldDays)))), stats.closed ? kv('טרייד ממוצע, מההתחלה עד הסוף', h('span', null, daysText(Math.round(stats.avgDays)))) : null) : null];
}

function actionsView({ sym, S, data }) {
  const T = tradeGroups(data.inv.rawRows, data.inv.rows).filter(t => t.symbol === sym), many = S.portfolios.length > 1;
  return [h('table', { class: 'dense' }, h('thead', null, h('tr', null, ['תאריך', 'פעולה', 'מניות', 'מחיר', 'רווח'].map((t, i) => h('th', { scope: 'col', class: i > 1 ? 'num' : '' }, t)))),
    h('tbody', null, T.map(t => h('tr', null, h('td', null, num(day(t.date))), h('td', null, t.side === 'buy' ? 'קנייה' : 'מכירה', many ? h('small', { class: 'muted' }, ` ${t.portfolio}`) : null), h('td', { class: 'num' }, num(share(t.qty))), h('td', { class: 'num' }, px2(t.price)), h('td', { class: 'num' }, t.pnl !== null && t.side === 'sell' ? gain(t.pnl) : ''))))),
  h('p', { class: 'small muted' }, 'הרווח בכל מכירה הוא לפני עמלות. כמה ביצועים באותו יום הם שורה אחת. הכמות והמחיר כפי שנרשמו אצל הברוקר, לפני פיצולים.')];
}

function dividendView({ div, S }) {
  const Y = dividendYears(div).filter(y => y.n).reverse(), T = sumDividends(div), row = (l, y, cls) => h('tr', { class: cls }, h('td', null, l), h('td', { class: 'num' }, num(usd(y.gross))), h('td', { class: 'num' }, num(y.tax ? usd(-y.tax) : '—')), h('td', { class: 'num' }, gain(y.net)));
  return [h('table', { class: 'dense st-years' }, h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'שנה'), ['לפני מס', 'מס', 'נכנס'].map(t => h('th', { scope: 'col', class: 'num' }, t)))),
    h('tbody', null, Y.map(y => row(num(y.key), y)), Y.length > 1 ? row('ביחד', T, 'total') : null)),
  h('h3', { class: 'st-h' }, 'כל התשלומים'), paymentsTable(div, { portfolio: S.portfolios.length > 1 }),
  h('p', { class: 'small muted' }, 'באלטשולר הדיבידנד נרשם אחרי מס. ', h('a', { href: hrefOf('invest', 'dividends') }, 'כל הדיבידנדים'))];
}

function sellView({ data, S }) {
  const N = S.sellNow, seg = [['נכנס ליד', N.cashOut, 'var(--s-1)'], ['מס משוער', N.tax, 'var(--s-3)'], ['עמלה', N.fee, 'var(--s-2)']].filter(x => x[1] > 0.5), kv = (l, v) => h('div', { class: 'kv' }, h('span', null, l), v);
  return [
    h('div', { class: 'st-res' }, num(usd(N.cashOut), 'st-big'), h('small', null, 'ייכנס ליד אם אמכור הכול עכשיו,', h('br'), 'אחרי מס ועמלה')),
    h('div', { class: 'st-split tall', role: 'img', 'aria-label': seg.map(x => `${x[0]} ${usd(x[1])}`).join(', ') }, seg.map(([, v, c]) => h('i', { style: { flexGrow: v, background: c } }))),
    h('div', { class: 'st-read' }, seg.map(([l, v, c]) => h('span', null, h('i', { class: 'dot', style: { background: c } }), l, ' ', num(usd(v))))),
    h('div', { class: 'st-kvs' }, kv('שווי עכשיו', num(usd(N.value))), N.creditUsed > 0.5 ? kv('מס שנחסך, בזכות הפסדים ממכירות השנה', gain(N.creditUsed)) : null, kv('הרווח על מה שמוחזק, אחרי הכול', gain(N.afterTax)), kv('הרווח מהנייר מההתחלה, אחרי הכול', gain(N.lifetimeAfterTax))),
    h('p', { class: 'small muted' }, `הערכה: מס של ${Math.round(TAX_RATE * 100)}% על הרווח בדולרים. בפועל הוא מחושב בשקלים וכולל את שינוי השער.${N.perPortfolio.length > 1 ? ' זיכוי מס מקזז רק באותו תיק.' : ''}${data.creditNote ? ` ${data.creditNote}` : ''}`)];
}

/* ── השורה התחתונה ── */
const small = (title, info, sub, body) => h('section', { class: 'panel' }, h('div', { class: 'panel-h' }, h('h2', null, title, explain(title, ...info)), sub ? h('small', { class: 'muted' }, sub) : null), h('div', { class: 'panel-b st-plot' }, body));
const axis = v => pct(v, { digits: 0 }), mmyy = d => `${d.slice(5, 7)}.${d.slice(2, 4)}`;

function rangesPanel({ trades, T, pick }) {
  const A = trades.filter(t => t.size).map(t => ({ ...t, lo: (t.low / t.size) * 100, hi: (t.peak / t.size) * 100, v: t.ret * 100 }));
  if (!A.length) return small('כל טרייד: השפל, השיא והתוצאה', [''], null, h('p', { class: 'muted' }, 'אין עדיין טריידים.'));
  return small('כל טרייד: השפל, השיא והתוצאה', ['כל עמודה היא טרייד, באחוזים מהכסף שהושקע בו. העמודה מראה בין איזה הפסד לאיזה רווח הוא נע בדרך, והעיגול הוא התוצאה הסופית.', 'עיגול ירוק הרבה מתחת לקצה העמודה = הרווח היה גדול יותר ולא נשאר. לחיצה פותחת את הטרייד.'], 'העיגול = התוצאה',
    itemBars({ items: A, lo: Math.min(-1, ...A.map(t => t.lo)), hi: Math.max(1, ...A.map(t => t.hi)), format: axis, name: t => String(t.n), isOn: t => T && t.n === T.n, onPick: t => pick(t.n), label: 'הטווח של כל טרייד',
      tip: t => `טרייד ${t.n}, ${day(t.start)}: שיא ${pct(t.hi)}, שפל ${pct(t.lo)}, ${t.open ? 'עכשיו' : 'נסגר'} ${pct(t.v)}`,
      body: (t, cx, w, y) => [s('rect', { x: cx - w / 4, y: y(t.hi), width: w / 2, height: Math.max(0, y(0) - y(t.hi)), rx: 2, fill: 'var(--up)', opacity: 0.28 }), s('rect', { x: cx - w / 4, y: y(0), width: w / 2, height: Math.max(0, y(t.lo) - y(0)), rx: 2, fill: 'var(--down)', opacity: 0.28 }), s('circle', { cx, cy: y(t.v), r: 5.5, fill: `var(--${t.pnl > 0 ? 'up' : 'down'})`, stroke: 'var(--card)', 'stroke-width': 2 })] }));
}

function afterPanel({ trades, T, pick }) {
  const A = trades.filter(t => !t.open).map(t => ({ ...t, v: t.after === null ? null : t.after * 100 })), v = A.map(t => t.v).filter(x => x !== null);
  const info = [`בכמה השתנה המחיר ${AFTER_DAYS} ימי מסחר (בערך חודש) אחרי המכירה האחרונה בטרייד.`, 'עמודה למעלה = המחיר המשיך לעלות בלעדיי. למטה = הוא ירד אחרי שיצאתי. עיגול ריק = עוד לא עבר מספיק זמן.'];
  return small('מה קרה למחיר אחרי שיצאתי', info, 'חודש אחרי המכירה', !A.length ? h('p', { class: 'muted' }, 'עוד אין טרייד שנסגר.') : itemBars({ items: A, lo: Math.min(v.length ? 0 : -1, ...v), hi: Math.max(v.length ? 0 : 1, ...v), format: axis, name: t => String(t.n), isOn: t => T && t.n === T.n, onPick: t => pick(t.n), label: 'שינוי המחיר אחרי כל יציאה',
    tip: t => `טרייד ${t.n}: ${t.v === null ? `עוד לא עברו ${AFTER_DAYS} ימי מסחר, או שחסר מחיר` : `המחיר ${t.v > 0 ? 'עלה' : 'ירד'} ${pct(Math.abs(t.v), { sign: false })} אחרי היציאה`}`,
    body: (t, cx, w, y) => (t.v === null ? s('circle', { cx, cy: y(0), r: 4, fill: 'var(--card)', stroke: 'var(--line-strong)', 'stroke-width': 1.5 }) : s('rect', { x: cx - w / 2, y: Math.min(y(0), y(t.v)), width: w, height: Math.max(2, Math.abs(y(t.v) - y(0))), rx: 2, fill: 'var(--s-1)', opacity: T && t.n === T.n ? 1 : 0.55 })) }));
}

function lotsPanel({ lots }) {
  const A = lots.map(l => ({ ...l, v: l.gain * 100 }));
  return small('כל קנייה שעדיין מוחזקת, מול המחיר היום', ['כל עמודה היא קנייה שעוד לא נמכרה, לפי תאריך. ירוק = היא ברווח במחיר של היום, אדום = בהפסד.', 'כשמוכרים, המניות שנקנו ראשונות נחשבות לראשונות שנמכרו.'], 'לפי תאריך הקנייה',
    itemBars({ items: A, lo: Math.min(0, ...A.map(l => l.v)), hi: Math.max(0, ...A.map(l => l.v)), format: axis, name: l => mmyy(l.date), label: 'הרווח בכל קנייה פתוחה', tip: l => `${day(l.date)}: ${share(l.qty)} מניות ב-${money(l.price, { digits: 2 })}, ${pct(l.v)}`,
      body: (l, cx, w, y) => s('rect', { x: cx - w / 2, y: Math.min(y(0), y(l.v)), width: w, height: Math.max(2, Math.abs(y(l.v) - y(0))), rx: 2, fill: `var(--${l.v > 0 ? 'up' : 'down'})` }) }));
}

function gainPanel({ bars, trades, held }) {
  const from = trades.length ? trades[0].start : '9999', B = bars ? bars.filter(b => b.date >= from && (held || b.date <= trades[trades.length - 1].end)) : [];
  return small('הרווח על מה שהחזקתי, באחוזים', ['בכל יום: בכמה אחוזים המחיר היה מעל או מתחת לעלות הממוצעת של המניות שהחזקתי באותו יום. ירוק = ברווח, אדום = בהפסד.', 'מכירה לא מפילה את הקו, כי היא לא משנה את הרווח על מה שנשאר. קנייה כן מזיזה אותו, כי העלות הממוצעת משתנה. לפני עמלות, ובלי הרווח ממכירות שכבר עשיתי.', 'ימים שבהם לא החזקתי כלום ריקים.'], held ? 'הנקודה האחרונה = היום' : null,
    B.length > 1 ? gainChart({ bars: B, label: 'הרווח באחוזים על מה שהוחזק לאורך הזמן' }) : h('p', { class: 'muted' }, 'אין מספיק מחירים לגרף.'));
}
