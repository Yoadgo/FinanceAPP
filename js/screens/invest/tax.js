/* ================================================================
   TAX — "כמה עלה לי המסחר". (30.9.2026; נוקה 24.12.2026)

     1. כמה עלה המסחר השנה, כמה זה מהרווח, וזיכוי המס הפתוח.
     2. הרווח והעלויות על פס אחד: מה לקח כל סוג, וכמה נשאר.
     3. עמלות וריבית לפי חודש (המס נכון רק לשנה שלמה).
     4. עמלות לפי נייר, ליד הרווח שמומש בו.
     5. שנה מול שנה. לחיצה מעבירה את כל המסך לשנה.
   בלחיצה: לפי תיק, ואיך המס מחושב.

   החישוב: engines/friction.js, והתצוגה שלו: engines/frictionView.js.
   ================================================================ */
import { h, mount, num } from '../../ui/dom.js';
import { emptyState, errorState, loading, kpi, table, note } from '../../ui/components.js';
import { stackBars } from '../../ui/stackBars.js';
import { ils, usd, pct, day, todayIso, dirClass } from '../../core/format.js';
import { hrefOf, stockHref } from '../../core/routes.js';
import { loadInvest, loadMarket } from './data.js';
import { friction, COSTS } from '../../engines/friction.js';
import { profitSplit, costMonths, costSymbols, openCredit } from '../../engines/frictionView.js';

const st = { portfolio: 'all', year: null, more: false, detail: false };
const TOP = 8;
const PART = { commission: ['עמלות', 'var(--accent)'], tax: ['מס רווח הון', '#f2b45c'], interest: ['ריבית לברוקר', '#8fb2f7'], other: ['מס דיבידנד ודמי טיפול', '#94a3b8'] };
const MONTHS = ['ינו׳', 'פבר׳', 'מרץ', 'אפר׳', 'מאי', 'יוני', 'יולי', 'אוג׳', 'ספט׳', 'אוק׳', 'נוב׳', 'דצמ׳'];
const ils0 = v => ils(v, { digits: 0 });
const usd0 = (v, sign = false) => usd(v, { digits: 0, sign });

export async function render(el, ctx) {
  mount(el, head(), loading('kpis'), loading('card'));
  let inv, market;
  try { [inv, market] = await Promise.all([loadInvest(), loadMarket()]); }
  catch (e) { mount(el, head(), errorState({ error: e, onRetry: () => render(el, ctx) })); return; }
  if (!inv.docs.length) {
    mount(el, head(), emptyState({ title: 'אין עדיין תנועות', text: 'העמלות והמסים נקראים מתנועות ההשקעה.', actions: [h('a', { class: 'btn primary', href: hrefOf('ingest', 'upload') }, 'לקליטת קובץ')] }));
    return;
  }
  draw(el, inv, market);
}

function head(tools) {
  return h('div', { class: 'world-head' }, h('h1', { class: 'dup' }, 'מס ועמלות'), tools || h('span', { class: 'question' }, 'כמה עלה לי המסחר, ולאן זה הלך'));
}

const seg = (label, items, current, onPick) => h('div', { class: 'seg', role: 'group', 'aria-label': label },
  items.map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(current === v), onclick: () => onPick(v) }, t)));

function draw(el, inv, market) {
  const set = patch => { Object.assign(st, patch); draw(el, inv, market); };
  const rows = st.portfolio === 'all' ? inv.rows : inv.rows.filter(r => r.Portfolio === st.portfolio);
  const portSeg = seg('תיק', [['all', 'כל התיקים'], ...inv.portfolios.map(p => [p, p])], st.portfolio, v => set({ portfolio: v }));
  let f;
  try { f = friction(rows, { fx: market.fx && market.fx.size ? market.fx : null }); }
  catch (e) { mount(el, head(portSeg), errorState({ title: 'החישוב נכשל', error: e })); return; }
  if (!f.years.length) { mount(el, head(portSeg), emptyState({ title: 'אין תנועות בתיק הזה', text: '' })); return; }

  const years = f.years.map(y => y.year), today = todayIso();
  if (!years.includes(st.year)) st.year = years[0];
  const Y = f.years.find(y => y.year === st.year);
  const missing = f.missingFx.filter(d => d.startsWith(Y.year));
  const tools = h('div', { class: 'range-in' }, seg('שנה', years.map(y => [y, y]), Y.year, v => set({ year: v })), portSeg);

  mount(el, head(tools), strip(Y, today),
    missing.length ? note(`חסר שער דולר–שקל ל-${missing.length} ימים ב-${Y.year} (הראשון ${day(missing[0])}), ולכן סכומים בשקלים שתלויים בו לא מוצגים.`, { kind: 'attn' }) : null,
    h('div', { class: 'one one-tax' }, splitPanel(Y), monthsPanel(Y, today), symbolsPanel(Y, set), yearsPanel(f.years, set)), details(Y));
}

/* ── 1. שלושה מספרים ── */
function strip(Y, today) {
  const cost = Y.frictionIls, base = Y.profitBaseIls, credit = openCredit(Y), now = today.slice(0, 4) === Y.year;
  const known = Object.keys(COSTS).map(k => [COSTS[k], Y.costs[k].total]);
  const names = credit.by.map(x => x.portfolio).join(', ');
  return h('div', { class: 'strip lead' },
    kpi({ label: `עלות המסחר ב-${Y.year}`, value: cost === null ? '—' : ils0(cost), ctx: 'עמלות, ריבית ומס',
      trace: cost === null ? null : { title: `עלות המסחר ב-${Y.year}`, total: cost, totalText: ils(cost), partsSum: known.reduce((a, [, v]) => a + v, 0),
        parts: known.map(([label, v]) => ({ label, valueText: ils(v) })), formula: 'סכום בדולרים מומר לשקלים לפי השער של אותו יום.' } }),
    kpi({ label: 'מתוך הרווח', value: Y.shareOfProfit === null ? '—' : pct(Y.shareOfProfit * 100, { sign: false, digits: 0 }), size: 'sm',
      ctx: base === null ? null : base > 0 ? ['הרווח לפני עלויות ', num(ils0(base))] : ['הפסד לפני עלויות ', num(ils0(Math.abs(base)))] }),
    kpi({ label: now ? 'זיכוי מס פתוח' : 'זיכוי מס שלא נוצל', value: ils0(credit.amount), size: 'sm',
      ctx: !credit.by.length ? 'אין' : now ? `${names}, עד 31.12` : names }));
}

const dot = c => h('i', { style: { background: c } });

/* ── 2. הרווח והעלויות ── */
function splitPanel(Y) {
  const S = profitSplit(Y);
  if (!S || S.total <= 0) return null;
  const list = Object.keys(PART).filter(k => S.parts[k] > 0.5).map(k => [PART[k][0], S.parts[k], PART[k][1]]);
  if (S.left > 0) list.push(['נשאר', S.left, 'var(--line)', 'left']);
  return h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h2', null, 'הרווח והעלויות'), h('span', { class: 'chart-note' }, 'רווח שמומש ודיבידנד')),
    h('div', { class: 'panel-b' },
      h('div', { class: 'fr-bar', 'aria-hidden': 'true' }, list.map(([, v, c, cls]) => h('i', { class: cls || '', style: { flexGrow: String(v), background: c } }, v / S.total > 0.13 ? num(ils0(v)) : null))),
      h('div', { class: 'sb-read' }, list.map(([n, v, c]) => h('span', null, dot(c), n, ' ', num(ils0(v))))),
      S.left < 0 ? h('p', { class: 'small muted' }, S.base > 0 ? ['העלויות גדולות מהרווח ב-', num(ils0(-S.left)), '.'] : ['לא היה רווח השנה, והעלויות נוספות להפסד של ', num(ils0(-S.base)), '.']) : null));
}

/* ── 3. עמלות וריבית לפי חודש ── */
function monthsPanel(Y, today) {
  const order = ['commission', 'interest'];
  const months = costMonths(Y, today);
  const items = months.map((m, i) => ({ ...m, key: m.month, label: MONTHS[i], name: `${MONTHS[i]} ${Y.year}` }));
  const read = h('div', { class: 'sb-read' });
  const show = key => {
    const it = items.find(x => x.key === key);
    read.replaceChildren(...(it ? [h('b', null, it.name)] : []), ...order.map(k => h('span', null, dot(PART[k][1]), k === 'interest' ? 'ריבית' : PART[k][0], it ? [' ', num(ils0(it.parts[k]))] : null)));
  };
  show(null);
  return h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h2', null, 'עמלות וריבית לפי חודש'), read),
    h('div', { class: 'panel-b fit fr-months' }, stackBars({ items, order, color: k => PART[k][1], format: ils0, onPick: show, onHover: show, label: 'עמלות וריבית לפי חודש', from: 'start', tip: { name: k => (k === 'interest' ? 'ריבית' : PART[k][0]), format: ils0, total: 'ביחד' } }),
      months.some(m => m.missing) ? h('p', { class: 'small muted' }, 'בחלק מהחודשים חסר שער דולר, והעמודה שלהם חלקית.') : null));
}

const track = (v, max) => h('span', { class: 'fr-track', 'aria-hidden': 'true' }, h('i', { style: { width: `${max > 0 ? Math.max(0.8, (v / max) * 100) : 0}%` } }));

/* ── 4. לפי נייר ── */
function symbolsPanel(Y, set) {
  const all = costSymbols(Y), list = st.more ? all : all.slice(0, TOP);
  if (!all.length) return null;
  const max = all[0].commission;
  return h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h2', null, 'עמלות לפי נייר'), h('span', { class: 'chart-note' }, 'לחיצה פותחת את כרטיס הנייר')),
    h('div', { class: 'panel-b' }, h('div', null,
      h('div', { class: 'fr-r top' }, h('span'), h('span', { class: 'fr-w' }), h('span', null, 'עמלות'), h('span', null, 'רווח שמומש'), h('span', null, 'אחרי עמלות')),
      list.map(s => h('a', { class: 'fr-r', href: stockHref(s.symbol) }, h('b', null, s.symbol), track(s.commission, max),
        num(usd0(s.commission)), num(usd0(s.realized, true), 'muted'), num(usd0(s.net, true), dirClass(Math.round(s.net)))))),
    all.length > list.length ? h('button', { type: 'button', class: 'btn sm fr-more', onclick: () => set({ more: true }) }, `להציג עוד ${all.length - list.length}`) : null,
    h('p', { class: 'small muted' }, 'העמלות הן של כל הפעולות השנה, גם על קניות שעוד לא נמכרו.')));
}

/* ── 5. לפי שנה ── */
function yearsPanel(years, set) {
  if (years.length < 2) return null;
  const max = Math.max(0, ...years.map(y => y.frictionIls || 0));
  const share = y => (y.shareOfProfit !== null ? num(pct(y.shareOfProfit * 100, { sign: false, digits: 0 })) : h('span', null, y.profitBaseIls !== null ? 'שנת הפסד' : '—'));
  return h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h2', null, 'לפי שנה'), h('span', { class: 'chart-note' }, 'לחיצה מעבירה את כל המסך לשנה')),
    h('div', { class: 'panel-b' }, h('div', null,
      h('div', { class: 'fr-r y top' }, h('span'), h('span', { class: 'fr-w' }), h('span', null, 'עלות המסחר'), h('span', null, 'מתוך הרווח')),
      years.map(y => h('button', { type: 'button', class: 'fr-r y', 'aria-pressed': String(y.year === st.year), onclick: () => set({ year: y.year, more: false }) },
        h('b', null, y.year), track(y.frictionIls || 0, max), num(y.frictionIls === null ? '—' : ils0(y.frictionIls)), share(y))))));
}

/* ── בלחיצה: לפי תיק, ואיך המס מחושב ── */
function details(Y) {
  const v = b => num(b.total === null ? '—' : ils0(b.total));
  const byPort = Y.portfolios.length > 1 ? table({
    columns: [
      { key: 'portfolio', label: 'תיק' },
      { key: 'comm', label: 'עמלות', num: true, render: p => v(p.commission) },
      { key: 'int', label: 'ריבית', num: true, render: p => v(p.debitInterest) },
      { key: 'tax', label: 'מס רווח הון', num: true, render: p => v(p.cgTax) },
      { key: 'total', label: 'סך הכול', num: true, render: p => num(Y.costsComplete ? ils0(p.totalIls) : '—') },
    ],
    rows: Y.portfolios.map(p => ({ ...p, id: p.portfolio })),
  }) : null;
  const box = h('details', { class: 'fold foot', open: st.detail ? true : null },
    h('summary', null, byPort ? 'לפי תיק, ואיך המס מחושב' : 'איך המס מחושב'), byPort,
    h('div', { class: 'small muted fr-how' },
      h('p', null, `ב-${Y.year} הברוקר גבה `, num(ils0(Y.tax.paid)), ' מס על רווחים, והחזיר ', num(ils0(Y.tax.credit)), ' כשהפסדים קיזזו אותו. המס כאן הוא ההפרש, לכל תיק בנפרד: זיכוי בתיק אחד לא מקטין מס בתיק אחר.'),
      h('p', null, 'זיכוי שלא נוצל עד סוף השנה מתאפס אצל הברוקר. את ההפסד אפשר לדווח בדוח השנתי למס הכנסה.'),
      h('p', null, 'באלטשולר הדיבידנד מדווח אחרי מס, ולכן המס עליו, סכום קטן, לא מופיע כאן.')));
  box.addEventListener('toggle', () => { st.detail = box.open; });
  return box;
}
