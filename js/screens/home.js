/* ================================================================
   HOME — הבית. "מה המצב ומה מחכה לי", בעמוד אחד.
   (יועד, 26.12.2026: תמונת החיסכון אושרה לפי דוגמה חיה.)

   למעלה: כמה חסכנו · החודש הקרוב (תמציות; הפירוט ב"חיסכון") · תיק ההשקעות.
   למטה: כמה יש לנו · על מה הוצאנו · הלוואות · מה מחכה לך.

   המספרים: engines/savingsPicture.js ו-engines/homeView.js, מעל אותם
   מנועים של המסכים עצמם.
   ================================================================ */
import { h, mount, num } from '../ui/dom.js';
import { emptyState, errorState, loading, note } from '../ui/components.js';
import { toast } from '../ui/toast.js';
import { pastSummary, nextSummary } from './homeSaving.js';
import { timeChart } from '../ui/charts.js';
import { readout, stopScrub } from '../ui/scrub.js';
import { diff, indexAt } from '../engines/measure.js';
import { hrefOf } from '../core/routes.js';
import { ils, usd, pct, todayIso } from '../core/format.js';
import * as store from '../core/store.js';
import * as live from '../core/live.js';
import { followPrices, asOfNote } from './liveView.js';
import { session } from '../core/auth.js';
import * as S from '../engines/spend.js';
import * as F from '../engines/flowView.js';
import * as H from '../engines/homeView.js';
import { currentMonth } from '../engines/savingsPicture.js';
import { creditItems, bankItems } from '../engines/pendingView.js';
import { loansView } from '../engines/loans.js';
import { houseView } from '../engines/house.js';
import { freshness } from '../engines/freshness.js';
import { loadAutoReport, verdictOf, autoItems } from './ingest/autoReport.js';
import * as folder from '../ingest/folder.js';
import { withoutPrice } from '../engines/priceCoverage.js';
import { investSeries } from '../engines/series.js';
import { priceFrom, valuePositions, summarizeHoldings } from '../engines/holdingsSummary.js';
import { BENCHMARK } from '../config.js';
import { loadInvest, loadMarket, hasHistory } from './invest/data.js';
import { loadSpend } from './spend/data.js';
import { MONTHS, monthRule } from './spend/common.js';
import { loadJournal } from './invest/journalData.js';
import { pick } from '../engines/journalView.js';

const COLORS = { running: 'var(--accent)' };
const LOAN_SHADES = ['100%', '72%', '48%', '32%', '20%', '12%'];
const ils0 = v => ils(v, { digits: 0 });
const dir = v => (v >= 0 ? 'up' : 'down');
const nameOf = m => MONTHS[Number(m.slice(5, 7)) - 1];
const panel = (title, tools, ...body) => h('section', { class: 'panel' }, h('div', { class: 'panel-h' }, h('h2', null, title), tools || null), ...body);
const more = (text, ...to) => h('a', { class: 'small hm-more', href: hrefOf(...to) }, text);
const key = (color, text, cls = '') => h('span', null, h('i', { class: cls, style: { background: color } }), text);

export async function render(el) {
  mount(el, head(), loading('kpis'), loading('card'));
  let spend, inv, market, pots, imports;
  try {
    [spend, inv, market, pots, imports] = await Promise.all([
      loadSpend(), loadInvest(), loadMarket(), store.list('pots'), store.list('imports'), live.ready(),
    ]);
  } catch (e) { mount(el, head(), errorState({ error: e, onRetry: () => render(el) })); return; }
  /* אחרי השאר, כי הוא נשען על אותם תנועות ומחירים. כישלון שלו לא עוצר את הבית */
  const journal = await loadJournal().catch(() => null);
  /* הדוח האוטומטי של IBKR. כמו היומן: כישלון לא עוצר את הבית */
  const auto = await loadAutoReport().catch(() => null);
  const verdict = auto ? await verdictOf(auto).catch(() => null) : null;
  /* קבצים שמחכים בתיקיית הקליטה, רק כשכבר יש אליה גישה */
  const files = await waitingFiles(imports).catch(() => 0);
  draw(el, { spend, inv, market, pots, imports, journal, auto, verdict, files, today: todayIso() });
}

async function waitingFiles(imports) {
  const linked = await folder.current();
  if (!linked || linked.state !== 'granted') return 0;
  return (await folder.pending(linked.handle, new Set(imports.filter(i => i.status === 'ok').map(i => i.hash)))).length;
}

function head(rule = null) {
  const greet = session.user ? session.user.name.split(' ')[0] : '';
  return h('div', { class: 'world-head' }, h('div', { class: 'sp-titles' }, h('h1', null, greet ? `שלום ${greet}` : 'הבית'), rule));
}

function draw(el, D) {
  const { spend, today } = D, redraw = () => draw(el, D);
  const { eff, flows: every } = F.flowsOf(spend), full = F.fullMonths(every, eff, spend.bankTo);
  /* אין אף תנועה: החודש של היום, ריק */
  const month = H.homeMonth(every, full) || today.slice(0, 7);
  if (!every.length) every.push(F.monthFlow({ month, bank: eff, rows: spend.rows, oneOff: spend.oneOff }));
  const done = !!full.length, has = !!(spend.bank.length || spend.expenses.length);
  const V = loansView(spend.bank, spend.loans, today), house = houseView({ doc: spend.house, bank: spend.bank, loans: V, today });
  const S = { D, eff, flows: every, loans: V.loans, stations: house ? house.stations : [], redraw };

  const P = portfolioOf(D);
  mount(el, head(has ? monthRule(currentMonth(today), false) : null),
    h('div', { class: 'one one-home' },
      has ? h('div', { class: 'hm-row hm-top' }, pastSummary(S), nextSummary(S), portfolioPanel(P, D))
        : h('section', { class: 'panel' }, emptyState({ title: 'החיסכון יופיע אחרי קליטת העו"ש והאשראי', text: 'כמה עבר לחיסכון בכל חודש, וכמה צפוי לעבור בחודש הקרוב.', actions: [h('a', { class: 'btn sm', href: hrefOf('ingest', 'upload') }, 'לקליטת קובץ')] })),
      h('div', { class: 'hm-row hm-low' }, assetsPanel(D, P), spendPanel(done ? full : every, month), loansPanel(D), waitingPanel(D, F.looseRefunds(eff)))));
  follow(el, D, has ? P : null);
}

/* מחיר שזז מחליף רק את שני החלקים שתלויים בו: התיק וכמה יש לנו */
function follow(el, D, shown) {
  let portfolio = shown;
  followPrices(el, D.inv.positions.map(p => p.symbol), () => {
    const P = portfolioOf(D), assets = el.querySelector('.hm-low > .panel');
    if (portfolio && portfolio.panel && portfolio.panel.isConnected) {
      const old = portfolio, next = portfolioPanel(P, D);
      old.panel.replaceWith(next);
      if (old.chart) old.chart.then(c => { if (c) { stopScrub(old.box); c.remove(); } });
      portfolio = P;
    }
    if (assets) assets.replaceWith(assetsPanel(D, P));
    follow(el, D, portfolio);
  });
}

/* ── על מה הוצאנו ── */
function spendPanel(flows, month) {
  const V = H.byCategory(flows, month), max = Math.max(1, ...V.rows.map(r => Math.max(r.now, r.avg || 0)));
  const w = v => `${Math.max(0, (v / max) * 100)}%`;
  return panel(`על מה הוצאנו ב${nameOf(month)}`, h('a', { class: 'small hm-more', href: `${hrefOf('spend', 'breakdown')}/${month}` }, 'הוצאות שוטפות, לפירוט'),
    h('div', { class: 'panel-b hm-cats' }, V.rows.length ? V.rows.map(r => h('div', { class: 'hm-cat' }, h('span', { title: r.cat }, r.cat),
      h('span', { class: 'hm-pair' }, h('i', { style: { width: w(r.now), background: COLORS.running } }), r.avg === null ? null : h('i', { class: 'thin', style: { width: w(r.avg) } })), num(ils0(r.now))))
      : h('p', { class: 'small muted' }, 'עוד אין הוצאות בחודש הזה.')),
    h('div', { class: 'hm-key hm-foot' }, key(COLORS.running, nameOf(month)), V.months ? key('var(--s-2)', V.months === 1 ? 'החודש הקודם' : `ממוצע ${V.months} חודשים קודמים`) : null));
}

/* ── תיק ההשקעות, פעם אחת לשני החלקים שמשתמשים בו ── */
function portfolioOf({ inv, market }) {
  const snap = live.snapshot(), quotes = (snap.data && snap.data.prices) || {};
  let net = null, line = [], debt = 0, held = null, problem = null;
  if (inv.docs.length) {
    try {
      held = summarizeHoldings(valuePositions(inv.positions, s => priceFrom(quotes[s], market.history[s])));
      const T = investSeries(inv.rows, market.history, market.fx, BENCHMARK), n = T.days.length - 1;
      /* הנקודה האחרונה לפי המחיר הנוכחי, כמו במסך האחזקות */
      const shift = held.value - T.holdings[n].value;
      net = T.value[n].value + shift; debt = T.debt[n].value;
      line = H.yearLine(T.value.map((p, i) => (i === n ? { time: p.time, value: net } : p)));
    } catch (e) { problem = e.message || String(e); }
  }
  const fx = snap.data && snap.data.fx && snap.data.fx.USDILS, last = market.fx.last;
  const rate = fx && fx.rate > 0 ? fx.rate : last ? market.fx.rateOn(last) : null;
  return { net, line, debt, held, problem, rate };
}

function portfolioPanel(P, D) {
  const { net, line, held, problem } = P, box = h('div', { class: 'chart' }), key = h('div');
  const read = w => { const i = w ? indexAt(line, w.time) : line.length - 1, span = w && w.from, v = span ? diff(line, indexAt(line, w.from), i) : line[i] ? line[i].value : null; readout(key, [{ label: 'שווי', color: '--s-1', text: usd(v, { digits: 0, sign: !!span }), cls: span ? dir(v) : '' }], w, '12 חודשים'); };
  if (line.length > 1) {
    read(null);
    P.box = box;
    P.chart = timeChart(box, { series: [{ name: 'תיק ההשקעות', color: '--s-1', kind: 'area', data: line }], format: v => `$${(v / 1000).toFixed(0)}K`, wheel: false, onScrub: read }).catch(e => mount(box, errorState({ title: 'הגרף לא נטען', error: e })));
  }
  const change = (label, v, p) => (v === null ? null : h('div', { class: 'hm-sec' }, h('small', null, label), h('span', { class: dir(v) }, num(usd(v, { digits: 0, sign: true })), p === null ? null : h('small', { class: 'num' }, pct(p, { sign: true })))));
  return (P.panel = panel('תיק ההשקעות', more('לפירוט', 'invest', 'holdings'),
    h('div', { class: 'panel-b hm-past' },
      net === null ? h('p', { class: 'small muted' }, problem ? `שווי התיק לא חושב: ${problem}` : 'עוד לא נקלטו תנועות השקעה.')
        : [h('div', { class: 'hm-hero' },
          h('div', { class: 'hm-main' }, h('small', null, 'שווי התיק'), h('span', { class: 'hm-v' }, num(usd(net, { digits: 0 }))), asOfNote(D.inv.positions.map(p => p.symbol), D.market.history)),
          change('שינוי היום', held.dayUsd, held.dayPct),
          change('רווח על מה שמוחזק', held.pnl, held.pnlPct)),
        line.length > 1 ? h('div', { class: 'hm-year hm-grow' }, key, h('div', { class: 'hm-plot' }, box)) : null])));
}

/* ── כמה יש לנו ── */
function assetsPanel({ pots, today }, P) {
  const { net, debt, problem, rate } = P;
  const A = H.assets({ netUsd: net, rate, pots, today });
  const parts = [{ name: 'תיק ההשקעות', value: A.portfolio, to: ['invest', 'holdings'], sub: debt >= 1 ? `אחרי חוב לברוקר, ${usd(debt, { digits: 0 })}` : null }, ...A.funds.map(p => ({ name: p.name, value: p.value, to: ['save', 'funds'] }))];
  const shade = i => (i ? `color-mix(in srgb, var(--accent) ${Math.max(20, 50 - (i - 1) * 15)}%, var(--card))` : 'var(--accent)');
  return panel('כמה יש לנו', h('span', { class: 'chart-note' }, 'כסף נזיל'),
    h('div', { class: 'panel-b hm-list' },
      h('div', { class: 'hm-big' }, num(A.liquid === null ? '—' : ils0(A.liquid))),
      A.liquid ? h('div', { class: 'hm-split' }, parts.map((p, i) => h('i', { style: { flexGrow: String(Math.max(0, p.value)), background: shade(i) } }))) : null,
      parts.map((p, i) => h('a', { class: 'hm-line', href: hrefOf(...p.to) }, h('span', null, h('i', { class: 'dot', style: { background: shade(i) } }), p.name, p.sub ? h('small', null, p.sub) : null), num(p.value === null ? '—' : ils0(p.value)))),
      A.pension !== null ? h('a', { class: 'hm-line muted', href: hrefOf('save', 'funds') }, h('span', null, 'פנסיה, לא נזיל, בנפרד'), num(ils0(A.pension))) : null,
      A.later !== null ? h('a', { class: 'hm-line muted', href: hrefOf('save', 'funds') }, h('span', null, 'נזיל בעתיד, בנפרד'), num(ils0(A.later))) : null,
      problem ? note(`שווי התיק לא חושב: ${problem}`, { kind: 'bad' }) : null));
}

/* ── הלוואות ── */
function loansPanel({ spend, today }) {
  const V = loansView(spend.bank, spend.loans, today), open = V.loans.filter(l => l.balance === null || l.balance > 0.5);
  const my = iso => `${Number(iso.slice(5, 7))}/${iso.slice(2, 4)}`;
  const label = l => l.name || (l.end ? `הלוואה עד ${my(l.end)}` : l.start ? `הלוואה מ-${my(l.start)}` : 'הלוואה');
  const shade = i => `color-mix(in srgb, var(--accent) ${LOAN_SHADES[Math.min(i, LOAN_SHADES.length - 1)]}, var(--line-strong))`;
  const house = houseView({ doc: spend.house, bank: spend.bank, loans: V, today }), next = house && house.next;
  const home = next ? h('a', { class: 'hm-line hm-house', href: hrefOf('save', 'house') }, h('span', null, 'הדירה, התשלום הבא', h('small', null, `${next.label}, ${next.month ? `${nameOf(next.month)} ${next.month.slice(0, 4)}${next.guess ? ' (הנחה)' : ''}` : 'עוד בלי תאריך'}`)), num(ils0(next.left))) : null;
  const missing = open.filter(l => l.status === 'needs').length;
  const subs = [V.interestNow ? `מזה ${ils0(V.interestNow)} ריבית` : null, V.viaSalary >= V.payment - 1 && V.payment ? 'מנוכה מהשכר' : null, missing ? `בלי ${missing === 1 ? 'הלוואה אחת שחסרים לה' : `${missing} הלוואות שחסרים להן`} פרטים` : null].filter(Boolean);
  return panel('הלוואות והתחייבויות', more('לפירוט', 'save', 'loans'),
    open.length ? [
      h('div', { class: 'panel-b hm-list' },
        h('div', { class: 'hm-big' }, num(ils0(V.balance)), h('small', null, 'נשאר להחזיר')),
        h('div', { class: 'hm-split' }, open.map((l, i) => (l.balance ? h('i', { style: { flexGrow: String(l.balance), background: shade(i) } }) : null))),
        open.map((l, i) => h('a', { class: 'hm-line', href: `${hrefOf('save', 'loans')}/${encodeURIComponent(l.id)}` }, h('span', null, h('i', { class: 'dot', style: { background: shade(i) } }), label(l)), num(l.balance === null ? '—' : ils0(l.balance))))),
      home,
      h('div', { class: 'hm-sum' }, h('b', null, 'החזר חודשי', subs.length ? h('small', null, subs.join(', ')) : null), num(ils0(V.payment)))]
      : h('div', { class: 'panel-b' }, h('p', { class: 'small muted' }, 'אין הלוואות פתוחות בעו"ש שנקלט.'), home));
}

/* ── מה מחכה לך: כל שורה עם הפעולה שלה ── */
function waitingPanel({ spend, inv, market, pots, imports, journal, auto, verdict, files, today }, refunds) {
  const items = [], add = (main, sub, action, ...to) => items.push(h('div', { class: 'hm-wait' }, h('span', null, h('b', null, main), h('small', null, sub)), h('a', { class: 'btn sm', href: hrefOf(...to) }, action)));
  const n = (k, one, many) => (k === 1 ? one : `${k.toLocaleString('he-IL')} ${many}`);
  autoItems(auto, verdict).forEach(a => add(a.main, a.sub, a.action, 'ingest', 'upload'));
  if (files) add(n(files, 'קובץ אחד בתיקייה', 'קבצים בתיקייה'), 'ירדו ועוד לא נקלטו', 'לאישור', 'ingest', 'upload');
  if (!inv.docs.length) add('תנועות ההשקעה', 'עוד לא נקלטו', 'לקליטה', 'ingest', 'upload');
  else if (!hasHistory(market)) add('היסטוריית המחירים', 'חסרה, והגרפים לא מלאים', 'למשוך', 'ingest', 'migrate');
  if (!spend.expenses.length && !spend.bank.length) add('אשראי ועו"ש', 'עוד לא נקלט קובץ', 'לקליטה', 'ingest', 'upload');
  const bank = bankItems(spend.bank, S.offsetUsed(spend.expenses, spend.offsets)).reduce((a, x) => a + x.n, 0), credit = creditItems(spend.rows);
  if (bank) add(n(bank, 'תנועה אחת בעו"ש', 'תנועות בעו"ש'), 'עוד לא סווגו, ולא נספרות', 'לסיווג', 'spend', 'pending');
  if (credit.length) add(n(credit.length, 'בית עסק אחד', 'בתי עסק'), `בלי קטגוריה, ${ils0(credit.reduce((a, x) => a + x.total, 0))}`, 'לסיווג', 'spend', 'pending');
  if (refunds.n) add(`${ils0(refunds.sum)} שחזרו אליכם`, 'עוד לא קוזזו, וההוצאה נספרת במלואה', 'לקזז', 'spend', 'cashflow');
  const undone = journal ? pick(journal.list, 'missing') : [];
  if (undone.length) add(n(undone.length, 'טרייד אחד', 'טריידים'), `חסר תיעוד ביומן: ${[...new Set(undone.map(t => t.symbol))].join(', ')}`, 'להשלים', 'invest', 'journal/missing');
  const L = loansView(spend.bank, spend.loans, today);
  if (L.needs.length) add(n(L.needs.length, 'הלוואה אחת', 'הלוואות'), 'חסרים ריבית ותקופה', 'להשלים', 'save', 'loans');
  if (L.proposed.length) add(n(L.proposed.length, 'הלוואה אחת', 'הלוואות'), 'התנאים חושבו ומחכים לאישור', 'לאשר', 'save', 'loans');
  if (!pots.length) add('הקופות', 'עוד לא הוזנו', 'להוסיף', 'save', 'funds');
  const snap = live.snapshot(), old = freshness({ transactions: inv.docs, imports, expenses: spend.expenses, bank: spend.bank, pots, latest: snap.data, auto: verdict, today }).filter(r => r.stale);
  if (old.length) add(old.map(r => r.label).join(', '), 'כדאי לעדכן', 'לקליטה', 'ingest', 'upload');
  const gap = withoutPrice(inv.docs, snap.data && snap.data.prices, inv.positions.map(p => p.symbol)).held;
  if (gap.length) add(gap.join(', '), 'מוחזק בלי מחיר, ונספר לפי העלות', 'למחירים', 'ingest', 'prices');
  return panel('מה מחכה לך', null, h('div', { class: 'panel-b flush hm-waits' }, items.length ? items : h('p', { class: 'small muted', style: { padding: '12px 16px' } }, 'אין כרגע משהו שמחכה לך.')));
}
