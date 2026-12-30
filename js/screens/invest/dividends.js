/* ================================================================
   DIVIDENDS — "כמה דיבידנד קיבלתי, ועל מה". (24.12.2026)

     1. השנה עד היום מול השנה שעברה, מאז ההתחלה, והמס שנוכה.
     2. לפי שנה: מה נכנס ומה נוכה. לחיצה בוחרת שנה לשני החלקים האחרים.
     3. לפי נייר. לחיצה פותחת את כרטיס הנייר.
     4. כל התשלומים.
   הכול בדולרים. החישוב: engines/dividends.js.
   ================================================================ */
import { h, mount, num } from '../../ui/dom.js';
import { emptyState, errorState, loading, kpi, note } from '../../ui/components.js';
import { explain } from '../../ui/explain.js';
import { stackBars } from '../../ui/stackBars.js';
import { usd, day, todayIso, dirClass } from '../../core/format.js';
import { hrefOf, stockHref } from '../../core/routes.js';
import { loadInvest } from './data.js';
import { dividends, dividendYears, dividendSymbols, dividendYtd, sumDividends, NO_SYMBOL } from '../../engines/dividends.js';

const st = { portfolio: 'all', year: null };
const u0 = v => usd(v, { digits: 0 }), u2 = v => usd(v, { digits: 2 });
const COLOR = { net: 'var(--accent)', tax: '#94a3b8' }, NAME = { net: 'נכנס, אחרי מס', tax: 'מס שנוכה' };

const head = tools => h('div', { class: 'world-head' }, h('h1', { class: 'dup' }, 'דיבידנדים'), tools || h('span', { class: 'question' }, 'כמה דיבידנד קיבלתי, ועל מה'));

export async function render(el, ctx) {
  mount(el, head(), loading('kpis'), loading('card'));
  let inv;
  try { inv = await loadInvest(); }
  catch (e) { mount(el, head(), errorState({ error: e, onRetry: () => render(el, ctx) })); return; }
  draw(el, inv);
}

function draw(el, inv) {
  const set = patch => { Object.assign(st, patch); draw(el, inv); };
  const all = dividends(inv.rows), list = st.portfolio === 'all' ? all.list : all.list.filter(x => x.portfolio === st.portfolio);
  const tools = h('div', { class: 'seg', role: 'group', 'aria-label': 'תיק' }, [['all', 'כל התיקים'], ...inv.portfolios.map(p => [p, p])].map(([v, t]) =>
    h('button', { type: 'button', 'aria-pressed': String(st.portfolio === v), onclick: () => set({ portfolio: v, year: null }) }, t)));
  if (!list.length) {
    mount(el, head(inv.portfolios.length ? tools : null), emptyState({ title: 'אין עדיין דיבידנדים', text: 'הם נקראים מהקבצים של הברוקר, ויופיעו כאן אחרי שייקלט קובץ שיש בו דיבידנד.', actions: [h('a', { class: 'btn primary', href: hrefOf('ingest', 'upload') }, 'לקליטת קובץ')] }));
    return;
  }
  const years = dividendYears(list);
  if (!years.some(y => y.key === st.year)) st.year = null;
  const cut = st.year ? list.filter(x => x.date.startsWith(st.year)) : list;
  mount(el, head(tools), strip(list),
    all.skipped ? note(`${all.skipped} שורות דיבידנד בשקלים לא נספרות כאן.`, { kind: 'attn' }) : null,
    h('div', { class: 'one one-div' }, yearsPanel(years, set), symbolsPanel(cut), paymentsPanel(cut)));
}

function strip(list) {
  const Y = dividendYtd(list, todayIso()), T = sumDividends(list), first = list[list.length - 1].date;
  return h('div', { class: 'strip lead' },
    kpi({ label: `נכנס ב-${Y.year}, אחרי מס`, value: u0(Y.now.net), ctx: ['בשנה שעברה עד אותו תאריך ', num(u0(Y.prev.net))] }),
    kpi({ label: 'מאז ההתחלה, אחרי מס', value: u0(T.net), size: 'sm', ctx: ['מאז ', num(day(first)), ', ', num(String(T.n)), ' תשלומים'] }),
    kpi({ label: 'מס שנוכה', value: u0(T.tax), size: 'sm', ctx: ['מתוך ', num(u0(T.gross)), ' לפני מס'] }));
}

const yearNote = () => h('span', { class: 'chart-note' }, st.year ? num(st.year) : 'כל השנים');

function yearsPanel(years, set) {
  const items = years.map(y => ({ key: y.key, label: y.key, name: y.key, total: y.net, parts: { net: y.net, tax: y.tax } })), read = h('div', { class: 'sb-read' });
  const show = key => {
    const it = items.find(x => x.key === (key || st.year));
    read.replaceChildren(...(it ? [h('b', null, num(it.name))] : []), ...['net', 'tax'].map(k => h('span', null, h('i', { style: { background: COLOR[k] } }), NAME[k], it ? [' ', num(u0(it.parts[k]))] : null)));
  };
  show(null);
  return h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h2', null, 'לפי שנה', explain('לפי שנה', 'גובה העמודה הוא הדיבידנד לפני מס. החלק הכחול נכנס לחשבון, והאפור הוא המס שהברוקר ניכה. המספר מעל העמודה הוא מה שנכנס.', 'באלטשולר הדיבידנד נרשם אחרי מס, ולכן המס עליו, סכום קטן, לא מופיע כאן.', 'לחיצה על שנה מציגה בשאר המסך רק אותה. לחיצה נוספת מחזירה את כל השנים.')), read),
    h('div', { class: 'panel-b fit fr-months' }, stackBars({ items, order: ['net', 'tax'], color: k => COLOR[k], format: u0, selected: st.year, onPick: k => set({ year: st.year === k ? null : k }), onHover: show, label: 'דיבידנד לפי שנה', tip: { name: k => NAME[k], format: u0 } })));
}

function symbolsPanel(list) {
  const S = dividendSymbols(list), max = S.length ? S[0].net : 0, total = sumDividends(list).net;
  return h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h2', null, 'לפי נייר'), yearNote()),
    h('div', { class: 'panel-b' }, h('div', null,
      h('div', { class: 'fr-r y top' }, h('span'), h('span', { class: 'fr-w' }), h('span', null, 'אחרי מס'), h('span', null, 'תשלום אחרון')),
      S.map(x => h(x.key === NO_SYMBOL ? 'div' : 'a', { class: 'fr-r y', href: x.key === NO_SYMBOL ? null : stockHref(x.key) }, h('b', null, x.key),
        h('span', { class: 'fr-track', 'aria-hidden': 'true' }, h('i', { style: { width: `${max > 0 ? Math.max(0.8, (x.net / max) * 100) : 0}%` } })), num(u2(x.net)), num(day(x.last), 'muted'))),
      h('div', { class: 'fr-r y top' }, h('b', null, 'ביחד'), h('span', { class: 'fr-w' }), num(u2(total)), h('span')))));
}

function paymentsPanel(list) {
  return h('section', { class: 'panel dv-pays' },
    h('div', { class: 'panel-h' }, h('h2', null, 'כל התשלומים'), yearNote()),
    h('div', { class: 'panel-b' }, paymentsTable(list, { symbol: true, gross: true, portfolio: st.portfolio === 'all' })));
}

/* משותף עם כרטיס הנייר */
export function paymentsTable(list, { symbol = false, portfolio = false, gross = false } = {}) {
  const cols = ['תאריך', symbol ? 'נייר' : null, portfolio ? 'תיק' : null, gross ? 'לפני מס' : null, 'מס', 'נכנס'].filter(Boolean), text = cols.length - (gross ? 3 : 2);
  return h('table', { class: 'dense' }, h('thead', null, h('tr', null, cols.map((t, i) => h('th', { scope: 'col', class: `${i >= text ? 'num' : ''}${t === 'לפני מס' ? ' dv-x' : ''}` }, t)))),
    h('tbody', null, list.map(x => h('tr', null, h('td', null, num(day(x.date))), symbol ? h('td', null, x.symbol) : null, portfolio ? h('td', { class: 'muted' }, x.portfolio) : null,
      gross ? h('td', { class: 'num dv-x' }, num(u2(x.gross))) : null, h('td', { class: 'num' }, num(x.tax ? u2(-x.tax) : '—')), h('td', { class: 'num' }, num(u2(x.net), dirClass(x.net)))))));
}
