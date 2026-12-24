/* ================================================================
   FORECAST — תחזית: יכולת החיסכון, תרחישים והשוואה ביניהם.
   (יועד, 24.12.2026: אושר לפי תמונה. קודם: כל הקופות בגרף אחד,
   כולל הפנסיה, ושלושה תרחישי תשואה.)

   למעלה: כמה נשאר בחודש רגיל, כמה נחסך בפועל, הטווח של התרחיש
   שנבחר, והפער מול "ממשיכים כמו היום".
   (1) יכולת החיסכון לפי חודש · (2) התרחישים לאורך השנים ·
   (3) רשימת התרחישים · (4) מה שונה בתרחיש שנבחר · (5) בכל נקודת זמן.

   החישוב: engines/forecastView.js. יכולת החיסכון = engines/flowView.js,
   אותם מספרים כמו בבית. הפנסיה לא כאן: היא בכרטיס הקופה.
   ================================================================ */
import { h, mount, num } from '../../ui/dom.js';
import { emptyState, errorState, loading, kpi, note, table } from '../../ui/components.js';
import { toast } from '../../ui/toast.js';
import { periodBars } from '../../ui/periodBars.js';
import { timeChart, PALETTE } from '../../ui/charts.js';
import { hrefOf } from '../../core/routes.js';
import { ils, todayIso } from '../../core/format.js';
import * as S from '../../engines/spend.js';
import * as F from '../../engines/flowView.js';
import * as V from '../../engines/forecastView.js';
import { fundGroups } from '../../engines/fundsView.js';
import { effectiveMonthly } from '../../engines/harel.js';
import { loadSpend } from '../spend/data.js';
import { MONTHS } from '../spend/common.js';
import { loadForecast, loadPortfolio, setScenario, setTarget } from './forecastData.js';

const HORIZONS = [[5, '5 שנים'], [10, '10 שנים'], [20, '20 שנה']];
const BASE_COLOR = '#94a3b8';
const OWN_COLORS = [PALETTE[1], PALETTE[2], PALETTE[3], PALETTE[4], PALETTE[7], PALETTE[8]];
const KEY = { port: 'forecast:portfolio', hide: 'forecast:hidden', years: 'forecast:years' };
const remember = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* מצב פרטי: לא נזכר */ } };
const recall = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v === null ? d : v; } catch (e) { return d; } };
const st = { sel: 'regular', years: recall(KEY.years, 10), port: !!recall(KEY.port, false), hidden: new Set(recall(KEY.hide, [])) };

const ils0 = v => ils(v, { digits: 0 });
const signed = v => ils(v, { digits: 0, sign: true });
const short = v => { const a = Math.abs(v), s = v < 0 ? '−' : ''; return a >= 1e6 ? `${s}₪${(a / 1e6).toFixed(2).replace(/\.?0+$/, '')}M` : a >= 1000 ? `${s}₪${Math.round(a / 1000)}K` : `${s}₪${Math.round(a)}`; };
const shortSigned = v => (v > 0 ? `+${short(v)}` : short(v));
const kBar = v => (Math.abs(v) >= 1000 ? `${v < 0 ? '−' : '+'}${(Math.abs(v) / 1000).toFixed(1)}K` : `${v < 0 ? '−' : '+'}${Math.abs(Math.round(v))}`);
const dir = v => (v > 0 ? 'up' : v < 0 ? 'down' : '');
const monthName = m => `${MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
const shortMonth = m => { const n = MONTHS[Number(m.slice(5, 7)) - 1]; return n.length > 4 ? `${n.slice(0, 3)}׳` : n; };
const panel = (title, tools, ...body) => h('section', { class: 'panel' }, h('div', { class: 'panel-h' }, h('h2', null, title), tools || null), ...body);
const inYears = y => (y === 20 ? 'בעוד 20 שנה' : `בעוד ${y} שנים`);
const noteText = t => h('span', { class: 'chart-note' }, t);

export async function render(el) {
  mount(el, head(), loading('kpis'), loading('card'));
  let spend, fc;
  try { [spend, fc] = await Promise.all([loadSpend(), loadForecast()]); }
  catch (e) { mount(el, head(), errorState({ error: e, onRetry: () => render(el) })); return; }
  const D = { el, spend, fc, today: todayIso(), portfolio: null, portError: null, portLoaded: false };
  draw(D);
  if (st.port) withPortfolio(D);
}

function head(tools) {
  return h('div', { class: 'world-head' }, h('h1', null, 'תחזית'), tools || h('span', { class: 'question' }, 'הכסף הנזיל, בשקלים של היום'));
}

async function withPortfolio(D) {
  if (D.portLoaded) return;
  try { D.portfolio = await loadPortfolio(D.fc.pots, D.today); D.portLoaded = true; }
  catch (e) { D.portError = e.message || String(e); }
  draw(D);
}

function draw(D) {
  const { el, spend, fc, today } = D, redraw = () => draw(D);
  const start = today.slice(0, 7);
  /* יכולת החיסכון: כמו בבית, חודשים מלאים בלבד */
  const eff = S.bankEffective(spend.bank, spend.expenses, spend.loans, spend.offsets);
  const months = F.flowMonths(spend.bank).filter(m => m <= start), cut = F.partialMonth(spend.bank);
  const flows = months.map(m => F.monthFlow({ month: m, bank: eff, rows: spend.rows, oneOff: spend.oneOff }));
  const cap = V.capacity(flows, { skip: [start, cut ? cut.month : null] });

  const G = fundGroups(fc.pots.filter(p => !p.voided), today);
  const funds = [...G.liquid, ...G.later].map(p => ({ ...p, monthly: effectiveMonthly(p).value }));
  const portOn = st.port && D.portLoaded && D.portfolio !== null;
  const ctx = { cap, funds, portfolio: portOn ? D.portfolio : null, start };
  const target = fc.doc && fc.doc.target > 0 ? fc.doc.target : V.DEFAULT_TARGET;
  const list = V.scenarioList(fc.doc), res = V.compareScenarios(list, ctx, { target });
  res.forEach((r, i) => { r.color = i === 0 ? BASE_COLOR : i === 1 ? PALETTE[0] : OWN_COLORS[(i - 2) % OWN_COLORS.length]; });
  if (!res.some(r => r.sc.id === st.sel && r.levels)) st.sel = (res.find(r => r.levels && r.sc.id !== 'base') || res.find(r => r.levels) || res[0]).sc.id;
  const sel = res.find(r => r.sc.id === st.sel), base = res[0];
  /* עד MAX_SHOWN קווים: התרחיש שנבחר תמיד ביניהם */
  const visible = res.filter(r => r.levels && (!st.hidden.has(r.sc.id) || r === sel));
  const keep = new Set([sel, ...visible.filter(r => r !== sel).slice(0, V.MAX_SHOWN - 1)]), shown = visible.filter(r => keep.has(r));
  const X = { D, cap, funds, ctx, res, sel, base, shown, target, redraw, portOn };

  const tools = h('div', { class: 'fc-tools' },
    h('span', { class: 'chart-note' }, 'מה נכלל:'),
    funds.map(p => h('span', { class: 'chip accent' }, p.name)),
    h('span', { class: 'chip accent' }, 'החיסכון החודשי'),
    h('button', { class: `btn sm ${st.port ? 'primary' : ''}`.trim(), type: 'button', 'aria-pressed': String(st.port),
      onclick: () => { st.port = !st.port; remember(KEY.port, st.port); if (st.port && !D.portLoaded) { redraw(); withPortfolio(D); } else redraw(); } },
    st.port ? (D.portLoaded || D.portError ? 'תיק ההשקעות בפנים' : 'טוען את התיק…') : '+ תיק ההשקעות'),
    h('div', { class: 'seg', role: 'group', 'aria-label': 'טווח' }, HORIZONS.map(([y, l]) =>
      h('button', { type: 'button', 'aria-pressed': String(y === st.years), onclick: () => { st.years = y; remember(KEY.years, y); redraw(); } }, l))));

  mount(el, head(tools),
    D.portError && st.port ? note(`שווי התיק לא חושב, והתחזית בלעדיו: ${D.portError}`, { kind: 'bad' }) : null,
    strip(X),
    h('div', { class: 'one one-fc' }, capacityPanel(X), chartPanel(X), scenariosPanel(X), editPanel(X), pointsPanel(X)),
    h('div', { class: 'fc-feet' }, assumptions(X), byYear(X)));
}

/* ── למעלה ── */
function strip({ cap, sel, base }) {
  const y = st.years, at = sel.levels ? sel.at[y] : null, ret = V.INTO[sel.sc.into].returns;
  const d = sel.levels && base.levels ? sel.delta[y] : null;
  return h('div', { class: 'strip lead fc-strip' },
    kpi({ label: 'נשאר בחודש רגיל', value: cap.regular === null ? '—' : ils0(cap.regular), cls: cap.regular === null ? '' : dir(cap.regular),
      ctx: cap.n ? `הכנסות פחות הוצאות שוטפות, ממוצע ${cap.n} חודשים` : 'יופיע אחרי קליטת העו"ש והאשראי' }),
    kpi({ label: 'נחסך בפועל, בחודש', value: cap.actual === null ? '—' : signed(cap.actual), cls: cap.actual === null ? '' : dir(cap.actual), size: 'sm',
      ctx: cap.special === null ? null : ['חד-פעמיות: ', num(ils0(cap.special)), ' בחודש'] }),
    kpi({ label: `${inYears(y)} · ${sel.sc.name}`, value: at ? `${short(at.low)}–${short(at.high)}` : '—', size: 'sm',
      ctx: `תשואה של ${ret[0]}% עד ${ret[2]}% בשנה, אחרי אינפלציה` }),
    kpi({ label: `מול "${base.sc.name}"`, value: sel === base || d === null ? '—' : shortSigned(d), cls: sel === base || d === null ? '' : dir(d), size: 'sm',
      ctx: sel === base ? 'זה הבסיס להשוואה' : `${inYears(y)}, בתשואה של ${ret[1]}% בשנה` }));
}

/* ── (1) יכולת החיסכון ── */
function capacityPanel({ cap }) {
  const more = h('a', { class: 'small', href: hrefOf('spend', 'cashflow') }, 'לעו"ש ותזרים');
  if (!cap.n) return panel('יכולת החיסכון', more, emptyState({ title: 'אין עדיין חודש מלא', text: 'יכולת החיסכון מחושבת מהעו"ש ומהאשראי: מה שנכנס פחות מה שיצא, בכל חודש. בינתיים אפשר לבנות תרחיש עם סכום קבוע.' }));
  return panel('יכולת החיסכון', more,
    h('div', { class: 'panel-b fit fc-cap' },
      periodBars({ items: cap.months.map(m => ({ key: m.month, label: shortMonth(m.month), value: m.left, others: [m.leftRunning] })), colors: ['--s-2'],
        format: v => (v ? kBar(v).replace('+', '').replace('.0', '') : '0'), valueText: kBar, read: false, label: 'חיסכון לפי חודש' })),
    h('div', { class: 'fc-key' }, h('span', null, h('i', { style: { background: 'var(--up)' } }), h('i', { style: { background: 'var(--down)' } }), 'נחסך בפועל'), h('span', null, h('i', { style: { background: 'var(--s-2)' } }), 'בלי הוצאות חד-פעמיות')));
}

/* ── (2) הגרף ── */
function chartPanel({ shown, sel }) {
  const y = st.years, box = h('div', { class: 'chart' });
  const pts = (rows) => rows.slice(0, y * 12 + 1).map(r => ({ time: `${r.month}-01`, value: r.total }));
  const series = [];
  if (sel.levels) [0, 2].forEach(l => series.push({ name: '', color: sel.color, soft: true, data: pts(sel.levels[l].rows) }));
  shown.forEach(r => series.push({ name: r.sc.name, title: r.sc.name.length > 20 ? `${r.sc.name.slice(0, 19)}…` : r.sc.name, color: r.color, kind: 'line', data: pts(r.levels[1].rows),
    markers: r === sel ? (r.sc.events || []).filter(e => e.month > r.levels[1].rows[0].month && e.month <= r.levels[1].rows[y * 12].month)
      .map(e => ({ time: `${e.month}-01`, position: e.amount < 0 ? 'aboveBar' : 'belowBar', shape: e.amount < 0 ? 'arrowDown' : 'arrowUp', color: r.color, text: e.label || '' })) : [] }));
  if (series.length) timeChart(box, { series, format: v => short(v), wheel: false }).catch(e => mount(box, errorState({ title: 'הגרף לא נטען', error: e })));
  const ret = V.INTO[sel.sc.into].returns;
  return panel('התרחישים לאורך השנים', noteText(`הקו: ${ret[1]}% בשנה · הקווים הדקים: הטווח של התרחיש שנבחר`),
    h('div', { class: 'panel-b fit' }, series.length ? box : emptyState({ title: 'אין עדיין תרחיש לחשב', text: 'מוסיפים קופה במסך הקופות, או בונים תרחיש עם סכום קבוע.' })));
}

/* ── (3) התרחישים ── */
function scenariosPanel(X) {
  const { res, sel, base, D, redraw } = X, y = st.years;
  const toggle = (r, e) => {
    e.stopPropagation();
    if (X.shown.includes(r)) st.hidden.add(r.sc.id);
    else { if (X.shown.length >= V.MAX_SHOWN) { toast(`עד ${V.MAX_SHOWN} תרחישים על הגרף. מסתירים אחד כדי להציג אחר`); return; } st.hidden.delete(r.sc.id); }
    remember(KEY.hide, [...st.hidden]); redraw();
  };
  const row = r => {
    const on = r === sel, visible = X.shown.includes(r), d = r.levels && base.levels ? r.delta[y] : null;
    const sub = r.monthly === null ? 'מחכה לנתוני העו"ש' : [num(signed(r.monthly)), ' בחודש', (r.sc.events || []).length ? ` · ${r.sc.events.length} אירועים` : '', r.sc.funds === 'stop' ? ' · בלי הפקדות לקופות' : ''];
    return h('div', { class: `fc-sc ${on ? 'on' : ''}`.trim(), role: 'button', tabindex: '0', 'aria-pressed': String(on),
      onclick: () => { st.sel = r.sc.id; redraw(); }, onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); st.sel = r.sc.id; redraw(); } } },
    h('button', { class: `fc-dot ${visible ? '' : 'off'}`.trim(), type: 'button', style: `--c: ${r.color}`, disabled: !r.levels || on ? true : null,
      title: visible ? 'להסתיר מהגרף' : 'להציג בגרף', 'aria-label': `${visible ? 'להסתיר' : 'להציג'} את ${r.sc.name} בגרף`, onclick: e => toggle(r, e) }),
    h('div', null, h('b', null, r.sc.name), h('small', null, sub), r.short ? h('small', { class: 'fc-warn' }, 'המשיכה גדולה ממה שיהיה') : null),
    h('div', { class: 'fc-v' }, num(r.levels ? short(r.at[y].mid) : '—'), h('small', null, r === base ? 'הבסיס להשוואה' : d === null ? '' : num(shortSigned(d), dir(d)))));
  };
  const add = h('button', { class: 'btn sm fc-add', type: 'button', onclick: async () => {
    const id = `sc-${Date.now().toString(36)}`, from = sel.sc;
    const entry = { name: 'תרחיש חדש', base: from.base, delta: from.delta || 0, amount: from.amount || 0, into: from.into, funds: from.funds, events: (from.events || []).map(e => ({ ...e })), at: new Date().toISOString() };
    try { await setScenario(D.fc, id, entry); st.sel = id; st.hidden.delete(id); redraw(); } catch (e) { toast(`השמירה נכשלה: ${e.message || e}`); }
  } }, '+ תרחיש חדש');
  return panel('תרחישים', noteText(`${inYears(y)} · מול הבסיס`), h('div', { class: 'panel-b fc-list' }, res.map(row), add));
}

/* ── (4) מה שונה בתרחיש ── */
function editPanel(X) {
  const { sel, cap, D, redraw } = X, sc = sel.sc;
  const title = `מה שונה ב"${sc.name}"`;
  if (sc.builtIn) {
    return panel(title, null, h('div', { class: 'panel-b fc-edit' },
      h('p', { class: 'small' }, sc.id === 'base'
        ? ['החיסכון החודשי כמו בממוצע החודשים האחרונים, ', num(cap.actual === null ? '—' : signed(cap.actual)), ', כולל ההוצאות החד-פעמיות. זה הבסיס שכל תרחיש נמדד מולו.']
        : ['חודש רגיל בלבד, ', num(cap.regular === null ? '—' : signed(cap.regular)), ': כאילו אין הוצאות חד-פעמיות בכלל. זו התקרה של יכולת החיסכון, לא תוכנית.']),
      h('p', { class: 'small muted' }, 'התרחיש הזה מחושב מהנתונים ואי אפשר לערוך אותו. "+ תרחיש חדש" יוצר ממנו עותק לעריכה.')));
  }
  const save = async patch => {
    const { id, builtIn, ...cur } = sc;
    try { await setScenario(D.fc, id, { ...cur, ...patch }); redraw(); } catch (e) { toast(`השמירה נכשלה: ${e.message || e}`); }
  };
  const field = (label, input, hint) => h('label', { class: 'fc-f' }, h('small', null, label), input, hint ? h('small', { class: 'muted' }, hint) : null);
  const select = (value, options, onPick) => { const s = h('select', { class: 'btn sm' }, options.map(([v, l]) => h('option', { value: v, selected: v === value ? true : null }, l))); s.addEventListener('change', () => onPick(s.value)); return s; };
  const number = (value, onSet, attrs = {}) => { const i = h('input', { type: 'number', step: '100', value: String(value ?? 0), ...attrs }); i.addEventListener('change', () => onSet(Number(i.value) || 0)); return i; };
  const name = h('input', { type: 'text', value: sc.name, maxlength: '40' });
  name.addEventListener('change', () => { const v = name.value.trim(); if (v) save({ name: v }); });

  const fixed = sc.base === 'fixed', capOk = cap.n > 0;
  const baseSel = select(sc.base, [capOk ? ['actual', 'כמו בפועל'] : null, capOk ? ['regular', 'חודש רגיל'] : null, ['fixed', 'סכום קבוע']].filter(Boolean),
    v => save(v === 'fixed' ? { base: v, amount: sel.monthly === null ? 0 : Math.round(sel.monthly) } : { base: v, delta: 0 }));
  const amount = fixed ? number(sc.amount, v => save({ amount: v })) : number(sc.delta, v => save({ delta: v }));
  const events = (sc.events || []).map((e, i) => h('div', { class: 'fc-ev' },
    h('span', null, monthName(e.month), e.label ? ` · ${e.label}` : ''), num(signed(e.amount), dir(e.amount)),
    h('button', { class: 'btn sm ghost', type: 'button', 'aria-label': 'הסרת האירוע', onclick: () => save({ events: sc.events.filter((_, j) => j !== i) }) }, '×')));
  const eMonth = h('input', { type: 'month', class: 'btn sm', min: V.addMonths(X.ctx.start, 1), max: V.addMonths(X.ctx.start, V.MAX_YEARS * 12), value: V.addMonths(X.ctx.start, 12), 'aria-label': 'חודש' });
  const eKind = h('select', { class: 'btn sm', 'aria-label': 'כיוון' }, h('option', { value: '-1' }, 'יוצא'), h('option', { value: '1' }, 'נכנס'));
  const eAmount = h('input', { type: 'number', step: '1000', min: '0', placeholder: 'סכום', 'aria-label': 'סכום' });
  const eLabel = h('input', { type: 'text', placeholder: 'למשל: הון עצמי לדירה', maxlength: '30', 'aria-label': 'תיאור' });
  const addEvent = h('button', { class: 'btn sm', type: 'button', onclick: () => {
    const a = Math.abs(Number(eAmount.value) || 0);
    if (!a || !/^\d{4}-\d{2}$/.test(eMonth.value)) { toast('חסר סכום או חודש'); return; }
    save({ events: [...(sc.events || []), { month: eMonth.value, amount: a * Number(eKind.value), label: eLabel.value.trim() }].sort((p, q) => p.month.localeCompare(q.month)) });
  } }, 'הוספה');
  let armed = false;
  const del = h('button', { class: 'btn sm ghost', type: 'button', onclick: async () => {
    if (!armed) { armed = true; del.textContent = 'בטוח? לחיצה נוספת מסירה'; setTimeout(() => { armed = false; del.textContent = 'הסרת התרחיש'; }, 4000); return; }
    try { await setScenario(D.fc, sc.id, null); st.sel = 'regular'; redraw(); } catch (e) { toast(`ההסרה נכשלה: ${e.message || e}`); }
  } }, 'הסרת התרחיש');

  return panel(title, del, h('div', { class: 'panel-b fc-edit' },
    h('div', { class: 'fc-grid' },
      field('שם', name),
      field('חיסכון חודשי', h('div', { class: 'fc-pair' }, baseSel, amount), fixed ? 'סכום קבוע בחודש' : ['תוספת או הפחתה. יוצא ', num(sel.monthly === null ? '—' : signed(sel.monthly)), ' בחודש']),
      field('לאן הולך החיסכון', select(sc.into, Object.entries(V.INTO).map(([k, o]) => [k, `${o.label} · ${o.returns[0]}% עד ${o.returns[2]}%`]), v => save({ into: v }))),
      field('הקופות', select(sc.funds, [['keep', 'ממשיכים להפקיד'], ['stop', 'מפסיקים להפקיד']], v => save({ funds: v })))),
    h('div', { class: 'fc-events' }, h('small', null, 'אירועים חד-פעמיים'), events,
      h('div', { class: 'fc-new' }, eMonth, eKind, eAmount, eLabel, addEvent))));
}

/* ── (5) בכל נקודת זמן ── */
function pointsPanel({ shown, sel, target }) {
  const cell = y => ({ key: `y${y}`, label: inYears(y), num: true, render: r => num(ils0(r.at[y].mid)) });
  return panel('בכל נקודת זמן', h('span', { class: 'chart-note' }, `בתשואה של ${V.INTO[sel.sc.into].returns[1]}% בשנה · היעד `, num(short(target))),
    h('div', { class: 'panel-b flush' }, table({
      columns: [
        { key: 'name', label: 'תרחיש', render: r => h('span', { class: r === sel ? 'fc-name on' : 'fc-name' }, h('i', { style: { background: r.color } }), h('span', { title: r.sc.name }, r.sc.name)) },
        cell(5), cell(10), cell(20),
        { key: 'reach', label: 'מגיע ליעד', num: true, render: r => (r.reach ? num(r.reach === r.levels[1].rows[0].month ? 'כבר שם' : r.reach.slice(0, 4)) : h('span', { class: 'muted' }, 'לא בטווח')) },
      ],
      rows: shown, rowKey: r => r.sc.id,
    })));
}

/* ── בתחתית, בלחיצה ── */
function assumptions({ funds, target, D, redraw, portOn }) {
  const t = h('input', { type: 'number', step: '50000', min: '0', value: String(target), 'aria-label': 'יעד בשקלים' });
  t.addEventListener('change', async () => { const v = Number(t.value) || 0; if (v <= 0) return; try { await setTarget(D.fc, v); redraw(); } catch (e) { toast(`השמירה נכשלה: ${e.message || e}`); } });
  const li = (...c) => h('li', null, ...c);
  return h('details', { class: 'fold foot' }, h('summary', null, 'ההנחות: תשואה, דמי ניהול, אינפלציה ויעד'),
    h('ul', { class: 'small fc-notes' },
      li('כל הסכומים בשקלים של היום: התשואה היא אחרי אינפלציה. זו תחזית, לא נתון מדוד.'),
      li('החיסכון החודשי מתחיל מ-0 היום ומצטבר. הוא לא סופר כסף שכבר נמצא בעו"ש.'),
      li(Object.values(V.INTO).map(o => `${o.label}: ${o.returns[0]}% עד ${o.returns[2]}% בשנה`).join(' · '), '. הקו בגרף הוא האמצע.'),
      funds.length ? li('הקופות: ', funds.map(p => `${p.name}, הפקדה ${ils0(p.monthly)} בחודש, דמי ניהול ${Number(p.feeBalancePct) || 0}%`).join(' · '), '.') : li('אין קופה נזילה בתחזית. מוסיפים במסך הקופות.'),
      li(portOn ? 'תיק ההשקעות בפנים: השווי של היום אחרי החוב לברוקר, גדל באותה תשואה, בלי הפקדות נוספות.' : 'תיק ההשקעות לא בפנים. "+ תיק ההשקעות" למעלה מצרף אותו.'),
      li('משיכה יורדת קודם מהחיסכון, אחר כך מהקופות, ואז מהתיק. מס על משיכה לא מחושב.'),
      li('הפנסיה לא כאן: היא בכרטיס הקופה, עם הקצבה של הראל.'),
      li(h('label', { class: 'fc-target' }, 'היעד, בשקלים: ', t))));
}

function byYear({ sel, funds, portOn }) {
  if (!sel.levels) return null;
  const y = st.years, B = V.breakdown(sel, y, { funds, portfolio: portOn ? 1 : null });
  const cols = [
    { key: 'year', label: 'סוף שנה', render: r => num(String(r.year)) },
    { key: 'total', label: 'סך הכול', num: true, render: r => h('b', null, num(ils0(r.total))) },
    { key: 'change', label: 'השינוי בשנה', num: true, render: r => num(signed(r.change), dir(r.change)) },
    { key: 'funds', label: 'קופות', num: true, render: r => num(ils0(r.funds)) },
    { key: 'saved', label: 'החיסכון החודשי', num: true, render: r => num(ils0(r.saved)) },
    portOn ? { key: 'portfolio', label: 'תיק ההשקעות', num: true, render: r => num(ils0(r.portfolio)) } : null,
  ].filter(Boolean);
  return h('details', { class: 'fold foot' }, h('summary', null, `"${sel.sc.name}" לפי שנה: הפקדות, רווח ויתרה`),
    h('p', { class: 'small' }, `${inYears(y)}: `, num(ils0(B.total)), ' = היום ', num(ils0(B.today)), ' + הפקדות לקופות ', num(ils0(B.deposits)), ' + חיסכון ', num(ils0(B.saving)),
      B.events ? [' + אירועים ', num(signed(B.events))] : null, ' + רווח ', num(signed(B.growth)), '.'),
    table({ columns: cols, rows: V.yearly(sel, y), rowKey: r => r.year }));
}
