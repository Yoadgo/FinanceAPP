/* ================================================================
   תחזוקה — אילו נתונים מגיעים, ומה מצב הסוכנים. קריאה בלבד.
   החישוב ב-engines/maintenance.js. כל טעינה לבד: מה שנכשל מוצג
   כתקלה עם הסיבה, והשאר נשאר על המסך.
   ================================================================ */
import { h, mount, num } from '../../ui/dom.js';
import { friendlyError, loading } from '../../ui/components.js';
import { day, todayIso } from '../../core/format.js';
import * as store from '../../core/store.js';
import * as live from '../../core/live.js';
import * as folder from '../../ingest/folder.js';
import { CLOSES_URL } from '../../config.js';
import { freshness } from '../../engines/freshness.js';
import { maintenance, lastClose, STAGES } from '../../engines/maintenance.js';
import { loadSpend } from '../spend/data.js';
import { loadInvest } from '../invest/data.js';
import { loadImports } from './log.js';
import { loadAutoReport, verdictOf } from './autoReport.js';
import { countProposals } from '../invest/journalData.js';

async function closesDay(today) {
  const year = Number(today.slice(0, 4));
  for (const y of [year, year - 1]) {                       // בתחילת ינואר עוד אין קובץ לשנה החדשה
    const res = await fetch(CLOSES_URL(y), { cache: 'no-cache' });
    if (res.ok) return lastClose(await res.json());
    if (res.status !== 404) throw new Error(`GitHub החזיר ${res.status}`);
  }
  return null;
}

/* null = לא מחוברת או בלי הרשאה במכשיר הזה */
async function waitingFiles() {
  if (!folder.available()) return null;
  const linked = await folder.current();
  if (!linked || linked.state !== 'granted') return null;
  const imports = await store.list('imports', { includeVoided: true });
  return (await folder.pending(linked.handle, new Set(imports.filter(i => i.status === 'ok' && !i.voided).map(i => i.hash)))).length;
}

async function load() {
  const today = todayIso(), failed = {};
  const safe = (name, job, fallback = null) => job().catch(e => { console.warn(name, e); failed[name] = friendlyError(e); return fallback; });
  const [spend, inv, pots, imports, ibkr, agentBox, files, proposals, closes] = await Promise.all([
    safe('הוצאות ועו"ש', loadSpend, {}),
    safe('תנועות בתיק', loadInvest, {}),
    safe('קופות', () => store.list('pots'), []),
    safe('יומן הקליטות', loadImports, []),
    safe('הדוח של IBKR', loadAutoReport),
    safe('תיבת ההצעות', () => store.get('inbox', 'journal')),
    safe('תיקיית הקליטה', waitingFiles),
    safe('הצעות ליומן', countProposals),
    safe('קובץ הסגירות', () => closesDay(today)),
    live.ready().catch(() => null),
  ]);
  const verdict = ibkr ? await safe('בדיקת הדוח של IBKR', () => verdictOf(ibkr)) : null;
  const rows = freshness({ transactions: inv.docs, imports, expenses: spend.expenses, bank: spend.bank, pots, latest: live.snapshot().data, auto: verdict, today });
  return { today, m: maintenance({ rows, today, ibkr: ibkr && ibkr.doc, verdict, agentBox, files, proposals, closes, failed }) };
}

const dot = light => h('i', { class: `hl-dot ${light}`, role: 'img', 'aria-label': { green: 'תקין', yellow: 'לבדוק', red: 'תקלה', gray: 'לא פעיל' }[light] });
const kpi = (value, label, light) => h('div', { class: 'card hl-kpi' }, h('b', null, light ? dot(light) : null, num(value)), h('span', { class: 'small muted' }, label));
const panel = (title, body, cls = '') => h('section', { class: `panel ${cls}` }, h('div', { class: 'panel-h' }, h('h2', null, title)), h('div', { class: 'panel-b' }, body));

const source = s => h('a', { class: 'hl-src', href: s.href }, dot(s.light), h('b', null, s.name), h('span', { class: 'small muted' }, s.via), h('span', null, s.until), h('span', { class: 'small muted' }, s.next));
const agent = a => h('div', { class: `hl-agent ${a.light}` },
  h('div', { class: 'hl-name' }, dot(a.light), h('b', null, a.name)),
  h('span', { class: 'small muted' }, a.when), h('p', null, a.msg), a.last ? h('span', { class: 'small muted' }, a.last) : null);
const issue = i => h('article', { class: 'hl-issue' },
  h('h3', null, dot(i.light), i.who),
  [['מה קרה', i.what], ['למה', i.why], ['מה לא קורה בגלל זה', i.impact]].map(([k, v]) => h('div', null, h('span', { class: 'small muted' }, k), h('p', null, v))),
  h('div', null, h('span', { class: 'small muted' }, 'מה עושים'), h('p', null, i.href ? h('a', { href: i.href }, i.todo) : i.todo)));

function draw(el, { m, today }) {
  mount(el,
    h('div', { class: 'world-head' }, h('h1', { class: 'dup' }, 'תחזוקה')),
    h('div', { class: 'hl-kpis' },
      kpi(String(m.waiting), 'דברים מחכים לך', m.waiting ? 'yellow' : 'green'),
      kpi(String(m.faults), 'תקלות', m.faults ? 'red' : 'green'),
      kpi(`${m.fresh}/${m.known}`, 'מקורות מעודכנים'),
      kpi(day(m.nextRun), 'הריצה הבאה של סוכן המסמכים')),
    h('div', { class: 'one one-health' },
      panel('אילו נתונים מגיעים', m.sources.map(source), 'hl-sources'),
      panel('הסוכן הפיננסי', [
        h('p', { class: 'hl-boss' }, h('b', null, 'המתזמר'), ' רשימה בקוד, לא מודל: מי אמור לרוץ, מתי, ומה אמור להגיע ממנו'),
        h('div', { class: 'hl-flow' }, STAGES.map(([id, label]) => h('div', null, h('h3', null, label), m.agents.filter(a => a.stage === id).map(agent)))),
      ], 'hl-agents'),
      panel('מה לעשות עכשיו', m.issues.length ? m.issues.map(issue) : h('p', { class: 'muted' }, `אין שום דבר שמחכה לך. נבדק ב-${day(today)}.`), 'hl-todo')));
}

export async function render(el) {
  mount(el, loading('card'));
  draw(el, await load());
}
