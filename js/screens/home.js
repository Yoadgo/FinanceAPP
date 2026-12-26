/* ================================================================
   HOME — הבית. "מה המצב ומה מחכה לי", בעמוד אחד.
   (יועד, 24.12.2026: אושר לפי תמונה. קודם: חיסכון מול יעד, גרף שווי
   ורשימת עולמות.)

   למעלה: החיסכון בחודש האחרון שהושלם (engines/month.js), בלי חד-פעמיות,
   ולאן הלכו ההכנסות.
   שורה ראשונה: חיסכון לפי חודש · מה צפוי בחודש הבא · על מה הוצאנו.
   שורה שנייה: כמה יש לנו · הלוואות · מה מחכה לך.

   המספרים: engines/homeView.js, מעל אותם מנועים של המסכים עצמם, ולכן
   כל מספר כאן זהה למסך שהוא מוביל אליו. יעד החיסכון (settings/goals)
   לא מוצג למעלה, ונשאר זמין ב"מה צפוי".
   ================================================================ */
import { h, mount, num } from '../ui/dom.js';
import { emptyState, errorState, loading, kpi, note } from '../ui/components.js';
import { toast } from '../ui/toast.js';
import { periodBars } from '../ui/periodBars.js';
import { timeChart } from '../ui/charts.js';
import { readout } from '../ui/scrub.js';
import { diff, indexAt } from '../engines/measure.js';
import { hrefOf } from '../core/routes.js';
import { ils, usd, todayIso } from '../core/format.js';
import * as store from '../core/store.js';
import * as live from '../core/live.js';
import { session } from '../core/auth.js';
import * as S from '../engines/spend.js';
import * as F from '../engines/flowView.js';
import * as H from '../engines/homeView.js';
import { creditItems, bankItems } from '../engines/pendingView.js';
import { loansView } from '../engines/loans.js';
import { houseView } from '../engines/house.js';
import { freshness } from '../engines/freshness.js';
import { withoutPrice } from '../engines/priceCoverage.js';
import { investSeries } from '../engines/series.js';
import { priceFrom, valuePositions, summarizeHoldings } from '../engines/holdingsSummary.js';
import { BENCHMARK } from '../config.js';
import { loadInvest, loadMarket, hasHistory } from './invest/data.js';
import { loadSpend, setPlanned } from './spend/data.js';
import { MONTHS, monthRule } from './spend/common.js';
import { loadJournal } from './invest/journalData.js';
import { pick } from '../engines/journalView.js';

const BARS = 6;
const COLORS = { running: 'var(--accent)', special: '#f2b45c' };
const LOAN_SHADES = ['100%', '72%', '48%', '32%', '20%', '12%'];
const ils0 = v => ils(v, { digits: 0 });
const signed = v => ils(v, { digits: 0, sign: true });
const kIls = v => (Math.abs(v) >= 1000 ? `${v < 0 ? '−' : '+'}${(Math.abs(v) / 1000).toFixed(1)}K` : `${v < 0 ? '−' : '+'}${Math.abs(Math.round(v))}`);
const dir = v => (v >= 0 ? 'up' : 'down');
const nameOf = m => MONTHS[Number(m.slice(5, 7)) - 1];
const shortOf = m => (nameOf(m).length > 4 ? `${nameOf(m).slice(0, 3)}׳` : nameOf(m));
const panel = (title, tools, ...body) => h('section', { class: 'panel' }, h('div', { class: 'panel-h' }, h('h2', null, title), tools || null), ...body);
const more = (text, ...to) => h('a', { class: 'small hm-more', href: hrefOf(...to) }, text);
const key = (color, text, cls = '') => h('span', null, h('i', { class: cls, style: { background: color } }), text);

export async function render(el) {
  mount(el, head(), loading('kpis'), loading('card'));
  let spend, inv, market, pots, goals, imports;
  try {
    [spend, inv, market, pots, goals, imports] = await Promise.all([
      loadSpend(), loadInvest(), loadMarket(), store.list('pots'), store.get('settings', 'goals'), store.list('imports'), live.ready(),
    ]);
  } catch (e) { mount(el, head(), errorState({ error: e, onRetry: () => render(el) })); return; }
  /* אחרי השאר, כי הוא נשען על אותם תנועות ומחירים. כישלון שלו לא עוצר את הבית */
  const journal = await loadJournal().catch(() => null);
  draw(el, { spend, inv, market, pots, goals, imports, journal, today: todayIso() });
}

function head(rule = null) {
  const greet = session.user ? session.user.name.split(' ')[0] : '';
  return h('div', { class: 'world-head' }, h('div', { class: 'sp-titles' }, h('h1', null, greet ? `שלום ${greet}` : 'הבית'), rule));
}

function draw(el, D) {
  const { spend, today } = D, redraw = () => draw(el, D);
  const { eff, flows: every } = F.flowsOf(spend), full = F.fullMonths(every, spend.bank, spend.bankTo);
  /* אין אף תנועה: החודש של היום, ריק */
  const month = H.homeMonth(every, full) || today.slice(0, 7);
  if (!every.length) every.push(F.monthFlow({ month, bank: eff, rows: spend.rows, oneOff: spend.oneOff }));
  const flows = every.filter(x => x.month <= month).slice(-BARS), f = flows[flows.length - 1], done = !!full.length, has = !!(spend.bank.length || spend.expenses.length);

  mount(el, head(has ? monthRule(month, done) : null),
    has ? strip(f) : h('section', { class: 'panel' }, emptyState({ title: 'החיסכון יופיע אחרי קליטת העו"ש והאשראי', text: 'כמה נכנס פחות כמה יצא, בכל חודש. העברות לתיק ההשקעות והחזר קרן הלוואה אינם הוצאה.', actions: [h('a', { class: 'btn sm', href: hrefOf('ingest', 'upload') }, 'לקליטת קובץ')] })),
    h('div', { class: 'one one-home' },
      h('div', { class: 'hm-row' }, savingPanel(flows), nextPanel(D, full, month, redraw), spendPanel(done ? full : every, month)),
      h('div', { class: 'hm-row hm-low' }, assetsPanel(D), loansPanel(D), waitingPanel(D, F.looseRefunds(eff)))));
}

/* ── למעלה ── */
function strip(f) {
  const o = { ...f, spend: f.running + f.special }, P = f.expected, top = Math.max(1, o.income, o.spend), part = v => `${Math.max(0, (v / top) * 100)}%`;
  const line = (list, src, sign) => list.map(p => ({ label: p.label, src, valueText: signed(sign * p.value), cls: sign > 0 ? 'up' : 'down' }));
  const seg = (v, color, light) => (v > 0 ? h('span', { class: light ? 'light' : null, style: { width: part(v), background: color } }, v / top > 0.12 ? num(ils0(v)) : null) : null);
  return h('div', { class: 'strip lead hm-strip' },
    kpi({ label: `חיסכון ב${nameOf(f.month)}`, value: signed(o.left), cls: dir(o.left), ctx: ['נכנס ', num(ils0(o.income)), ', יצא ', num(ils0(o.spend)), o.saved ? ['. לחיסכון ולתיק עברו ', num(ils0(o.saved))] : null],
      trace: { title: `חיסכון ב${nameOf(f.month)}`, total: o.left, totalText: signed(o.left),
        formula: 'מה שנכנס פחות ההוצאות. קניות האשראי של החודש, והחשבון עד ה-12 בחודש שאחריו. העברות לתיק והחזר קרן הלוואה אינם הוצאה.',
        parts: [...line(P.income, 'נכנס', 1), ...line(P.credit, 'אשראי', -1), ...line(P.spendBank, 'עו"ש', -1)],
        partsSum: o.left } }),
    kpi({ label: 'בלי חד-פעמיות', value: signed(o.leftRunning), cls: dir(o.leftRunning), size: 'sm', ctx: ['הוצאות: ', num(ils0(o.special)), o.specialIn ? [', מתנות והחזרי ביטוח: ', num(ils0(o.specialIn))] : null] }),
    h('div', { class: 'kpi' }, h('div', { class: 'label' }, 'לאן הלכו ההכנסות'),
      h('div', { class: 'hm-bar', role: 'img', 'aria-label': `נכנס ${ils0(o.income)}, הוצאות שוטפות ${ils0(o.running)}, חד-פעמיות ${ils0(o.special)}` },
        seg(o.running, COLORS.running, true), seg(o.special, COLORS.special), seg(o.left, 'var(--up-soft)'),
        o.left < 0 && o.income > 0 ? h('b', { style: { insetInlineStart: part(o.income) } }) : null),
      h('div', { class: 'hm-key' }, key(COLORS.running, 'שוטפות'), key(COLORS.special, 'חד-פעמיות'), o.left > 0 ? key('var(--up-soft)', 'נשאר') : null, o.left < 0 ? key('var(--fg)', 'כאן נגמרו ההכנסות', 'bar') : null,
        f.creditKnown ? null : h('span', null, 'פירוט האשראי של החודש עוד לא נקלט'))));
}

/* ── חיסכון לפי חודש ── */
function savingPanel(flows) {
  return panel('חיסכון לפי חודש', more('לעו"ש ותזרים', 'spend', 'cashflow'),
    h('div', { class: 'panel-b fit hm-saving' },
      periodBars({ items: flows.map(b => ({ key: b.month, label: shortOf(b.month), value: b.left, others: [b.leftRunning] })), colors: ['--s-2'],
        format: v => (v ? kIls(v).replace('+', '').replace('.0', '') : '0'), valueText: kIls, read: false, label: 'חיסכון לפי חודש' })),
    h('div', { class: 'hm-key hm-foot' }, h('span', null, h('i', { style: { background: 'var(--up)' } }), h('i', { style: { background: 'var(--down)' } }), 'חיסכון'), key('var(--s-2)', 'בלי חד-פעמיות')));
}

/* ── מה צפוי בחודש הבא ── */
function nextPanel(D, full, month, redraw) {
  const N = H.nextView({ full, planned: D.spend.planned, month });
  const goal = D.goals && Number(D.goals.monthly) > 0 ? Number(D.goals.monthly) : null;
  const body = h('div', { class: 'panel-b hm-next' });
  const main = () => mount(body,
    row('הכנסה ממוצעת', N.avg && N.avg.specialIn ? 'בלי מתנות והחזרי ביטוח' : null, N.income === null ? '—' : signed(N.income)),
    row('חודש שוטף', N.avg ? `ממוצע ${nameOf(N.avg.from)}${N.avg.n > 1 ? ` עד ${nameOf(N.avg.to)}` : ''}, כולל מנויים ותשלומים` : 'אין עדיין חודש שלם', N.running === null ? '—' : signed(-N.running)),
    h('div', { class: 'hm-line' }, h('b', null, 'הוצאות מתוכננות'), h('button', { class: 'btn sm ghost', type: 'button', onclick: () => mount(body, plannedForm(D, N, main, redraw)) }, '+ הוספה')),
    N.items.map(x => plannedRow(D, x, redraw)),
    N.items.length ? null : h('p', { class: 'small muted' }, 'עוד לא תוכננה הוצאה לחודש הזה.'),
    N.later.length ? h('details', { class: 'fold' }, h('summary', null, `בחודשים הבאים (${N.later.length})`), N.later.map(x => plannedRow(D, x, redraw, true))) : null);
  main();
  return panel(`מה צפוי ב${nameOf(N.month)}`, h('button', { class: 'btn sm ghost', type: 'button', onclick: () => mount(body, goalEditor(D.goals, async () => { D.goals = await store.get('settings', 'goals'); redraw(); }, main)) }, goal ? `יעד ${ils0(goal)}` : 'יעד חיסכון'),
    body,
    h('div', { class: 'hm-sum' }, h('b', null, 'חיסכון צפוי', goal && N.left !== null ? h('span', { class: 'small muted' }, N.left >= goal ? ' מעל היעד ב-' : ' מתחת ליעד ב-', num(ils0(Math.abs(N.left - goal)))) : null), num(N.left === null ? '—' : signed(N.left), N.left === null ? '' : dir(N.left))));
}
const row = (label, sub, value) => h('div', { class: 'hm-line' }, h('span', null, label, sub ? h('small', null, sub) : null), num(value));

function plannedRow(D, x, redraw, withMonth) {
  const drop = h('button', { class: 'btn sm ghost', type: 'button', 'aria-label': `הסרת ${x.label}` }, '✕');
  drop.addEventListener('click', async () => {
    drop.disabled = true;
    try {
      const before = await setPlanned(D.spend, x.id, null); redraw();
      toast(`הוסר: ${x.label}`, { onUndo: async () => { await setPlanned(D.spend, x.id, before); redraw(); } });
    } catch (e) { drop.disabled = false; toast(`ההסרה נכשלה: ${e.message || e}`); }
  });
  return h('div', { class: 'hm-line hm-plan' }, h('span', null, x.label, withMonth ? h('small', null, nameOf(x.month)) : null), h('span', null, num(signed(-x.amount)), drop));
}

function plannedForm(D, N, back, redraw) {
  const label = h('input', { class: 'btn sm', type: 'text', placeholder: 'למשל: ביטוח רכב', 'aria-label': 'על מה' });
  const amount = h('input', { class: 'btn sm num', type: 'number', min: '0', step: '50', placeholder: 'סכום ₪', 'aria-label': 'סכום בשקלים' });
  const months = [N.month]; while (months.length < 12) months.push(F.nextMonth(months[months.length - 1]));
  const month = h('select', { class: 'btn sm', 'aria-label': 'חודש' }, months.map(m => h('option', { value: m }, `${nameOf(m)} ${m.slice(0, 4)}`)));
  const save = h('button', { class: 'btn primary sm', type: 'submit' }, 'שמירה');
  const form = h('form', { class: 'hm-form' }, h('b', null, 'הוצאה מתוכננת'), label, h('div', { class: 'hm-two' }, amount, month),
    h('div', { class: 'hm-two' }, save, h('button', { class: 'btn sm ghost', type: 'button', onclick: back }, 'ביטול')));
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const v = Number(amount.value), text = label.value.trim();
    if (!text || !(v > 0)) { (text ? amount : label).focus(); return; }
    save.disabled = true;
    try { await setPlanned(D.spend, `p${Date.now().toString(36)}`, { month: month.value, label: text, amount: v }); redraw(); }
    catch (err) { save.disabled = false; toast(`השמירה נכשלה: ${err.message || err}`); }
  });
  setTimeout(() => label.focus(), 0);
  return form;
}

function goalEditor(goals, onSaved, back) {
  const cur = goals && goals.parts ? goals.parts : [{ label: 'החזר הלוואות', amount: '' }, { label: 'חיסכון והשקעה', amount: '' }];
  const inputs = cur.map((p, i) => ({
    label: h('input', { id: `goal-l-${i}`, class: 'btn sm', value: p.label, style: { flex: '1', textAlign: 'start' } }),
    amount: h('input', { id: `goal-a-${i}`, class: 'btn sm num', type: 'number', min: '0', step: '100', value: p.amount, style: { width: '110px' } }),
  }));
  const total = h('span', { class: 'num' });
  const upd = () => { total.textContent = ils(inputs.reduce((s, x) => s + (Number(x.amount.value) || 0), 0), { digits: 0 }); };
  inputs.forEach(x => x.amount.addEventListener('input', upd)); upd();
  const save = h('button', { class: 'btn primary sm', type: 'button' }, 'שמירה');
  save.addEventListener('click', async () => {
    const parts = inputs.map(x => ({ label: x.label.value.trim(), amount: Number(x.amount.value) || 0 })).filter(p => p.label || p.amount);
    const monthly = parts.reduce((s, p) => s + p.amount, 0);
    save.disabled = true;
    try { await store.put('settings', 'goals', { monthly, parts }, { isNew: !goals }); toast(`היעד נשמר: ${ils(monthly)} בחודש`); onSaved(); }
    catch (e) { save.disabled = false; toast(`השמירה נכשלה: ${e.message || e}`); }
  });
  return h('div', { style: { display: 'grid', gap: '8px' } },
    h('div', { class: 'eyebrow' }, 'יעד חיסכון חודשי, סכום קבוע בשקלים'),
    inputs.map(x => h('div', { class: 'hm-two' }, x.label, x.amount)),
    h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } }, h('span', null, 'סה"כ: ', total), h('span', null, save, ' ', h('button', { class: 'btn sm ghost', type: 'button', onclick: back }, 'ביטול'))),
    h('p', { class: 'small muted' }, 'החזר קרן שיורד מהחשבון נספר כחיסכון, כי הוא מקטין חוב. החזר שמנוכה מהשכר לא נספר: המשכורת נכנסת אחריו.'));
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

/* ── כמה יש לנו ── */
function assetsPanel({ inv, market, pots, today }) {
  const snap = live.snapshot(), quotes = (snap.data && snap.data.prices) || {};
  let net = null, line = [], debt = 0, problem = null;
  if (inv.docs.length) {
    try {
      const held = summarizeHoldings(valuePositions(inv.positions, s => priceFrom(quotes[s], market.history[s]))).value;
      const T = investSeries(inv.rows, market.history, market.fx, BENCHMARK), n = T.days.length - 1;
      /* הנקודה האחרונה לפי המחיר הנוכחי, כמו במסך האחזקות */
      const shift = held - T.holdings[n].value;
      net = T.value[n].value + shift; debt = T.debt[n].value;
      line = H.yearLine(T.value.map((p, i) => (i === n ? { time: p.time, value: net } : p)));
    } catch (e) { problem = e.message || String(e); }
  }
  const fx = snap.data && snap.data.fx && snap.data.fx.USDILS, last = market.fx.last;
  const rate = fx && fx.rate > 0 ? fx.rate : last ? market.fx.rateOn(last) : null;
  const A = H.assets({ netUsd: net, rate, pots, today });
  const parts = [{ name: 'תיק ההשקעות', value: A.portfolio, to: ['invest', 'holdings'], sub: debt >= 1 ? `אחרי חוב לברוקר, ${usd(debt, { digits: 0 })}` : null }, ...A.funds.map(p => ({ name: p.name, value: p.value, to: ['save', 'funds'] }))];
  const shade = i => (i ? `color-mix(in srgb, var(--accent) ${Math.max(20, 50 - (i - 1) * 15)}%, var(--card))` : 'var(--accent)');
  const box = h('div', { class: 'chart' }), key = h('div');
  const read = w => { const i = w ? indexAt(line, w.time) : line.length - 1, span = w && w.from, v = span ? diff(line, indexAt(line, w.from), i) : line[i] ? line[i].value : null; readout(key, [{ label: 'תיק ההשקעות', color: '--s-1', text: usd(v, { digits: 0, sign: !!span }), cls: span ? dir(v) : '' }], w, '12 חודשים'); };
  if (line.length > 1) read(null);
  if (line.length > 1) timeChart(box, { series: [{ name: 'תיק ההשקעות', color: '--s-1', kind: 'area', data: line }], format: v => `$${(v / 1000).toFixed(0)}K`, wheel: false, onScrub: read }).catch(e => mount(box, errorState({ title: 'הגרף לא נטען', error: e })));
  return panel('כמה יש לנו', h('span', { class: 'chart-note' }, 'כסף נזיל'),
    h('div', { class: 'hm-assets' },
      h('div', { class: 'hm-list' },
        h('div', { class: 'hm-big' }, num(A.liquid === null ? '—' : ils0(A.liquid))),
        A.liquid ? h('div', { class: 'hm-split' }, parts.map((p, i) => h('i', { style: { flexGrow: String(Math.max(0, p.value)), background: shade(i) } }))) : null,
        parts.map((p, i) => h('a', { class: 'hm-line', href: hrefOf(...p.to) }, h('span', null, h('i', { class: 'dot', style: { background: shade(i) } }), p.name, p.sub ? h('small', null, p.sub) : null), num(p.value === null ? '—' : ils0(p.value)))),
        A.pension !== null ? h('a', { class: 'hm-line muted', href: hrefOf('save', 'funds') }, h('span', null, 'פנסיה, לא נזיל, בנפרד'), num(ils0(A.pension))) : null,
        A.later !== null ? h('a', { class: 'hm-line muted', href: hrefOf('save', 'funds') }, h('span', null, 'נזיל בעתיד, בנפרד'), num(ils0(A.later))) : null,
        problem ? note(`שווי התיק לא חושב: ${problem}`, { kind: 'bad' }) : null),
      line.length > 1 ? h('div', { class: 'hm-year' }, key, h('div', { class: 'fit' }, box)) : null));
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
  return panel('הלוואות והתחייבויות', more('לפירוט', 'spend', 'loans'),
    open.length ? [
      h('div', { class: 'panel-b hm-list' },
        h('div', { class: 'hm-big' }, num(ils0(V.balance)), h('small', null, 'נשאר להחזיר')),
        h('div', { class: 'hm-split' }, open.map((l, i) => (l.balance ? h('i', { style: { flexGrow: String(l.balance), background: shade(i) } }) : null))),
        open.map((l, i) => h('a', { class: 'hm-line', href: `${hrefOf('spend', 'loans')}/${encodeURIComponent(l.id)}` }, h('span', null, h('i', { class: 'dot', style: { background: shade(i) } }), label(l)), num(l.balance === null ? '—' : ils0(l.balance))))),
      home,
      h('div', { class: 'hm-sum' }, h('b', null, 'החזר חודשי', subs.length ? h('small', null, subs.join(', ')) : null), num(ils0(V.payment)))]
      : h('div', { class: 'panel-b' }, h('p', { class: 'small muted' }, 'אין הלוואות פתוחות בעו"ש שנקלט.'), home));
}

/* ── מה מחכה לך: כל שורה עם הפעולה שלה ── */
function waitingPanel({ spend, inv, market, pots, imports, journal, today }, refunds) {
  const items = [], add = (main, sub, action, ...to) => items.push(h('div', { class: 'hm-wait' }, h('span', null, h('b', null, main), h('small', null, sub)), h('a', { class: 'btn sm', href: hrefOf(...to) }, action)));
  const n = (k, one, many) => (k === 1 ? one : `${k.toLocaleString('he-IL')} ${many}`);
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
  if (L.needs.length) add(n(L.needs.length, 'הלוואה אחת', 'הלוואות'), 'חסרים ריבית ותקופה', 'להשלים', 'spend', 'loans');
  if (L.proposed.length) add(n(L.proposed.length, 'הלוואה אחת', 'הלוואות'), 'התנאים חושבו ומחכים לאישור', 'לאשר', 'spend', 'loans');
  if (!pots.length) add('הקופות', 'עוד לא הוזנו', 'להוסיף', 'save', 'funds');
  const snap = live.snapshot(), old = freshness({ transactions: inv.docs, imports, expenses: spend.expenses, bank: spend.bank, pots, latest: snap.data, today }).filter(r => r.stale);
  if (old.length) add(old.map(r => r.label).join(', '), 'כדאי לעדכן', 'לקליטה', 'ingest', 'upload');
  const gap = withoutPrice(inv.docs, snap.data && snap.data.prices, inv.positions.map(p => p.symbol)).held;
  if (gap.length) add(gap.join(', '), 'מוחזק בלי מחיר, ונספר לפי העלות', 'למחירים', 'ingest', 'prices');
  return panel('מה מחכה לך', null, h('div', { class: 'panel-b flush hm-waits' }, items.length ? items : h('p', { class: 'small muted', style: { padding: '12px 16px' } }, 'אין כרגע משהו שמחכה לך.')));
}
