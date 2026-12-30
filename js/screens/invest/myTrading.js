/* ================================================================
   MY TRADING — "המסחר שלי": איך אני סוחר. כל הטריידים הסגורים של המסחר
   האקטיבי יחד, מאותם נתונים כמו יומן המסחר (journalData.js).
   החישוב: engines/myTrading.js. כאן רק תצוגה.
   ================================================================ */
import { h, mount, num } from '../../ui/dom.js';
import { emptyState, errorState, loading, kpi } from '../../ui/components.js';
import { explain } from '../../ui/explain.js';
import { periodBars } from '../../ui/periodBars.js';
import { showSheet } from '../../ui/gestures.js';
import { usd, pct, day, dirClass } from '../../core/format.js';
import { hrefOf } from '../../core/routes.js';
import { BENCHMARK } from '../../config.js';
import { myTrading, rangeFrom, ownerOf, RANGES } from '../../engines/myTrading.js';
import { loadJournal } from './journalData.js';
import { focusTrade } from './journal.js';
import { charts } from './myTradingCharts.js';

const st = { range: 'year', owner: 'all', view: 'sum' };
const money = v => usd(v, { sign: true, digits: 0 });
const axisMoney = v => (Math.abs(v) >= 1000 ? `${usd(v / 1000, { digits: Number.isInteger(v / 1000) ? 0 : 1 })}K` : usd(v, { digits: 0 }));
const MONTHS = ['ינו', 'פבר', 'מרץ', 'אפר', 'מאי', 'יונ', 'יול', 'אוג', 'ספט', 'אוק', 'נוב', 'דצמ'];
const share = (a, b) => (b ? pct((a / b) * 100, { sign: false, digits: 0 }) : '—');

export async function render(el) {
  mount(el, head(), loading('kpis'), loading('card'));
  let D;
  try { D = await loadJournal(); } catch (e) { mount(el, head(), errorState({ error: e, onRetry: () => render(el) })); return; }
  draw(el, D);
}

function head(tools) {
  return h('div', { class: 'world-head' }, h('h1', { class: 'dup' }, 'המסחר שלי'), tools || null);
}
const seg = (label, items, cur, onPick) => h('div', { class: 'seg', role: 'group', 'aria-label': label },
  items.map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(cur === v), onclick: () => onPick(v) }, t)));

function draw(el, D) {
  const set = (k, v) => { st[k] = v; draw(el, D); };
  const owners = [...new Set(D.list.filter(t => t.active && !t.pending).map(t => ownerOf(t.accounts)))];
  if (st.owner !== 'all' && !owners.includes(st.owner)) st.owner = 'all';
  const last = D.list.reduce((m, t) => (!t.pending && t.end > m ? t.end : m), '');
  const from = rangeFrom(st.range, last), A = myTrading(D.list, { from, owner: st.owner });
  const tools = h('div', { class: 'range-in' }, seg('תצוגה', [['sum', 'תמונה'], ['charts', 'גרפים']], st.view, v => set('view', v)), seg('טווח', RANGES, st.range, v => set('range', v)),
    owners.length > 1 ? seg('תיקים', [['all', 'הכול'], ...owners.map(o => [o, o])], st.owner, v => set('owner', v)) : null);
  if (!A.closed.length) {
    mount(el, head(tools), emptyState({ title: 'אין טריידים סגורים שנפתחו בטווח הזה', text: 'המסך נבנה מהטריידים הסגורים של המסחר האקטיבי.' }));
    return;
  }
  const open = (title, list) => openList(title, list);
  if (st.view === 'charts') {
    mount(el, head(tools), charts(A, { openList: open, open: t => { focusTrade(t.key, 'closed'); location.hash = hrefOf('invest', 'journal/closed'); } }));
    return;
  }
  mount(el, head(tools), strip(A, from, last),
    h('div', { class: 'one one-mine' }, monthsPanel(A, open), groupPanel('לפי משך ההחזקה', 'כמה זמן עבר מהקנייה הראשונה עד המכירה האחרונה, בימי מסחר (שני עד שישי).', A.durations, open),
      habitsPanel(A, open), groupPanel('לפי גודל', 'הסכום הגבוה ביותר שהיה מושקע בטרייד.', A.sizes, open, A.unsized ? `${A.unsized} טריידים בלי גודל ידוע (העברה בין תיקים) לא נספרים כאן.` : '')));
}

/* ── 1. שלושה מספרים ── */
function strip(A, from, last) {
  const T = A.total;
  return h('div', { class: 'strip lead mt-strip' },
    kpi({ label: 'רווח מטריידים שנסגרו', value: money(T.pnl), cls: dirClass(Math.round(T.pnl)), ctx: T.bench === null ? `אין מחירי ${BENCHMARK} לכל הטריידים` : [`${BENCHMARK} על אותו כסף: `, num(money(T.bench))] }),
    kpi({ label: 'טריידים שנגמרו ברווח', value: share(T.wins, T.n), size: 'sm', ctx: `${T.wins} מתוך ${T.n} טריידים` }),
    kpi({ label: 'טרייד מרוויח מול מפסיד, בממוצע', size: 'sm', value: h('span', { dir: 'rtl' }, num(T.avgWin === null ? '—' : money(T.avgWin), 'up'), ' / ', num(T.avgLoss === null ? '—' : money(T.avgLoss), 'down')), ctx: from ? `כניסות מ-${day(from)}, נתונים עד ${day(last)}` : `נתונים עד ${day(last)}` }));
}

/* ── 2. לפי חודש היציאה ── */
function monthsPanel(A, open) {
  const items = A.months.map(m => ({ key: m.id, label: `${MONTHS[+m.id.slice(5) - 1]} ${m.id.slice(2, 4)}`, value: m.pnl, others: [m.bench] }));
  const read = h('div', { class: 'pb-read' });
  const hover = key => {
    const m = A.months.find(x => x.id === key);
    mount(read, m ? [h('span', null, `${MONTHS[+m.id.slice(5) - 1]} 20${m.id.slice(2, 4)}: ${m.n} טריידים, ${m.wins} ברווח`), h('span', null, num(money(m.pnl), dirClass(Math.round(m.pnl))), ' · ', BENCHMARK, ' ', num(m.bench === null ? '—' : money(m.bench)))]
      : [h('span', null, h('i', { style: { background: 'var(--up)' } }), h('i', { style: { background: 'var(--down)' } }), 'הטריידים שלי'), h('span', null, h('i', { style: { background: 'var(--s-2)' } }), `${BENCHMARK} על אותו כסף`)]);
  };
  hover(null);
  return h('section', { class: 'panel' }, h('div', { class: 'panel-h' }, h('h2', null, 'לפי חודש הכניסה'), h('span', { class: 'chart-note' }, 'לחיצה על חודש מציגה את הטריידים')),
    h('div', { class: 'panel-b fit' }, periodBars({ items, colors: ['--s-2'], format: axisMoney, onHover: hover, label: 'רווח לפי חודש הכניסה', tip: { names: ['הטריידים שלי', BENCHMARK], format: money }, onPick: key => { const m = A.months.find(x => x.id === key); if (m) open(`כניסות ב-${MONTHS[+key.slice(5) - 1]} 20${key.slice(2, 4)}`, m.list); } }), read));
}

/* שורה של קבוצה: שם, כמה, כמה ברווח, ועמודה של הכסף */
function bars(rows, open) {
  const max = Math.max(1, ...rows.map(r => Math.abs(r.pnl)));
  return h('div', { class: 'mt-rows' }, rows.map(r => h('button', { type: 'button', class: 'mt-row', disabled: !r.n, onclick: () => open(r.label, r.list) },
    h('span', { class: 'mt-t' }, h('b', null, r.label), h('small', null, !r.n ? (r.of ? `אף אחד מתוך ${r.of}` : 'אין טריידים') : r.id === 'gaveBack' ? `${r.n} מתוך ${r.of}` : `${r.of ? `${r.n} מתוך ${r.of}` : `${r.n} טריידים`} · ${r.wins} ברווח (${share(r.wins, r.n)})`)),
    h('span', { class: 'mt-bar', 'aria-hidden': 'true' }, r.n ? h('i', { class: r.pnl > 0 ? 'up' : 'down', style: { width: `${(Math.abs(r.pnl) / max) * 50}%`, [r.pnl > 0 ? 'left' : 'right']: '50%' } }) : null),
    num(r.n ? money(r.pnl) : '—', r.n ? dirClass(Math.round(r.pnl)) : 'muted'))));
}
function groupPanel(title, info, rows, open, note = '') {
  return h('section', { class: 'panel' }, h('div', { class: 'panel-h' }, h('h2', null, title, ' ', explain(title, info, 'המספר משמאל: הרווח של כל הטריידים בשורה יחד, אחרי עמלות.'))),
    h('div', { class: 'panel-b' }, bars(rows, open), note ? h('p', { class: 'small muted' }, note) : null));
}
function habitsPanel(A, open) {
  return h('section', { class: 'panel' }, h('div', { class: 'panel-h' }, h('h2', null, 'הרגלים', ' ', explain('הרגלים', 'חזרה מהירה: קנייה חוזרת של אותה מניה, באותם תיקים, זמן קצר אחרי שהטרייד הקודם בה נסגר.', 'היה ברווח ונסגר בלי רווח: לפי מחירי הסגירה של כל יום, ומתוך הטריידים שהגיעו לרווח כזה.', 'המספר משמאל: הרווח של הטריידים בשורה.'))),
    h('div', { class: 'panel-b' }, bars(A.habits, open)));
}

/* ── רשימת הטריידים של שורה, במגירה ── */
function openList(title, list) {
  const root = document.getElementById('drawer-root');
  const leave = () => { hide(); document.removeEventListener('keydown', onKey); window.removeEventListener('hashchange', leave); };
  const onKey = e => { if (e.key === 'Escape') leave(); };
  const shut = h('button', { type: 'button', class: 'btn sm', onclick: leave }, 'סגירה');
  const rows = [...list].reverse().map(t => h('a', { class: 'mt-trade', href: hrefOf('invest', 'journal/closed'), onclick: () => focusTrade(t.key, 'closed') },
    h('b', { class: 'num' }, t.symbol), h('small', null, `${t.start === t.end ? day(t.start) : `${day(t.start)} עד ${day(t.end)}`} · ${ownerOf(t.accounts)}`), num(money(t.pnl), dirClass(Math.round(t.pnl)))));
  const body = h('div', { class: 'body' }, h('p', { class: 'small muted' }, `${list.length} טריידים. לחיצה פותחת את הטרייד ביומן.`), h('div', { class: 'mt-trades' }, rows));
  const hide = showSheet(root, h('div', { class: 'drawer-backdrop', onclick: leave }), h('aside', { class: 'drawer', role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, h('header', null, h('h2', null, title), shut), body), leave);
  document.addEventListener('keydown', onKey); window.addEventListener('hashchange', leave);
  shut.focus({ preventScroll: true });
}
