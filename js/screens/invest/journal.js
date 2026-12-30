/* ================================================================
   JOURNAL — יומן מסחר. (יועד אישר לפי דוגמה חיה, 25.12.2026.)
   למעלה שלושה מספרים, ומתחתם טבלת הטריידים (פתוחים, סגורים, חסר תיעוד)
   ולידה עמוד הטרייד שנבחר (יועד, 26.12.2026): הגרף, לידו המצב הנוכחי (למה
   נכנסתי, סטופים, רמות, צילום), ומתחת לגרף ההיסטוריה האחרונה עם הרחבה לכולה.
   הכללים אינם בעמוד: "הכללים" פותח אותם במגירה משמאל (journalRules.js).
   החישוב: engines/journalTrades.js, journalView.js. הטופס: journalForm.js.
   קישורים: #/invest/journal/missing · closed · open
   ================================================================ */
import { h, mount, num } from '../../ui/dom.js';
import { emptyState, errorState, loading } from '../../ui/components.js';
import { explain } from '../../ui/explain.js';
import { toast } from '../../ui/toast.js';
import { usd, pct, qty as fq, day, dirClass } from '../../core/format.js';
import { stockHref, hrefOf } from '../../core/routes.js';
import { tradeChart } from '../../ui/tradeChart.js';
import { pick, journalTotals, linkEvents, moveEvent, actionRows } from '../../engines/journalView.js';
import { tradeOutlook } from '../../engines/tradeOutlook.js';
import { outlookStrip } from './journalOutlook.js';
import { loadJournal, barsOf, saveEvents, whenCandles, setSkip } from './journalData.js';
import { openForm } from './journalForm.js';
import { symLogo, missingText, rangeText, about, shortDay, docBlocks, removeBtn, claimText } from './journalParts.js';
import { actionsTable } from './journalActions.js';
import { inboxRows, inboxTools, countText } from './journalInbox.js';
import { suggestPanel } from './journalSuggest.js';
import { openRules } from './journalRules.js';
import { showSheet } from '../../ui/gestures.js';
import { GROUPS } from '../../engines/strategy.js';
import { followPrices, stopFollow, asOfNote, asOfText } from '../liveView.js';

const usd0 = (v, sign) => usd(v, { digits: 0, sign }), px = v => num(usd(v, { digits: 2 })), short = shortDay;
const FILTERS = [['open', 'פתוחים'], ['closed', 'סגורים'], ['missing', 'חסר תיעוד']];
const RECENT = 8;                                                              // כמה שורות היסטוריה מוצגות לפני ההרחבה
let filter = 'open', selected = null, full = false, again = null;   // again — ציור חוזר של מה שמוצג עכשיו

/* קישור מ"המסחר שלי": איזה טרייד ייפתח */
export function focusTrade(key, list) { selected = key; filter = list; full = false; }

export async function render(el) {
  stopFollow(el);
  const head = h('div', { class: 'world-head' }, h('h1', { class: 'dup' }, 'יומן מסחר')), asked = String(location.hash).split('/')[3];
  if (FILTERS.some(f => f[0] === asked)) filter = asked;
  mount(el, head, loading('kpis'), loading('table'));
  let D;
  try { D = await loadJournal(); } catch (e) { mount(el, head, errorState({ error: e, onRetry: () => render(el) })); return; }
  draw(el, D);
  whenCandles(() => { if (el.isConnected && !el.querySelector('.jr-note textarea')) again(); });       // לא באמצע כתיבה
}

function draw(el, D) {
  again = () => draw(el, D);
  const reload = async key => { if (key) selected = key; try { D = await loadJournal(); } catch (e) { toast(`הרענון נכשל: ${e.message || e}`); return; } if (el.isConnected) { const t = D.list.find(x => x.key === selected); if (key && t && !pick(D.list, filter).includes(t)) filter = t.missing.length && filter === 'missing' ? 'missing' : t.open ? 'open' : 'closed'; draw(el, D); } };
  const edit = (t, mode) => openForm(t, D, reload, mode), top = el.querySelector('.one-jr .panel-b'), y = top ? top.scrollTop : 0;
  const shown = pick(D.list, filter), t = D.list.find(x => x.key === selected && shown.includes(x)) || shown[0] || null;
  selected = t ? t.key : null;
  const X = { D, el, t, shown, edit, reload, redraw: () => draw(el, D), show: x => { selected = x.key; full = false; if (!shown.includes(x)) filter = x.open ? 'open' : 'closed'; if (!pick(D.list, filter).includes(x)) filter = 'missing'; draw(el, D); if (innerWidth < 1100) el.querySelector('.jr-side').scrollIntoView({ behavior: 'smooth' }); } };
  mount(el, h('div', { class: 'world-head' }, h('h1', { class: 'dup' }, 'יומן מסחר'), h('div', { class: 'jr-tools' }, inboxTools(X), h('button', { type: 'button', class: 'btn primary', onclick: () => edit(null) }, '+ טרייד חדש'))),
    totals(D), inbox(X), h('div', { class: 'one one-jr' }, tablePanel(X), t ? tradePage(X) : null));
  const next = el.querySelector('.one-jr .panel-b'); if (next) next.scrollTop = y;
  followPrices(el, D.list.filter(x => x.open && !x.pending).map(x => x.symbol), () => draw(el, D.reprice()));
}

/* ── שלושת המספרים ── */
function totals(D) {
  const S = journalTotals(D.list), kpi = (label, info, value, ctx) => h('div', { class: 'kpi' }, h('div', { class: 'label' }, label, ' ', explain(label, ...info)), h('div', { class: 'value' }, value), h('div', { class: 'ctx' }, ctx));
  return h('div', { class: 'strip' },
    kpi('רווח בטריידים הפתוחים', ['כל הטריידים של המסחר האקטיבי שעדיין מוחזקים, בכל התיקים, אחרי עמלות.', 'ליבה, טווח ארוך וקריפטו לא כאן, כי הם לא מסחר.'], num(S.open ? usd0(S.pnl, true) : '—', dirClass(S.pnl)),
      [S.open === 1 ? 'טרייד אחד' : `${S.open} טריידים`, S.open ? `, מחירים ${asOfText(D.list.filter(x => x.open && !x.pending).map(x => x.symbol), D.market.history)}` : '', S.unpriced.length ? `. בלי מחיר: ${S.unpriced.join(', ')}` : '']),
    kpi('בלי סטופ רשום', ['טריידים פתוחים שאין להם סטופ ביומן. ייתכן שיש סטופ אצל הברוקר, ורק לא נרשם כאן.'], num(String(S.noStop.length)), S.noStop.length ? S.noStop.join(', ') : 'לכל הפתוחים יש סטופ'),
    kpi('חסר תיעוד', ['מסחר אקטיבי צריך ארבעה דברים: סיבה, רמה, סטופ ותמונה.', 'טווח ארוך וקריפטו צריכים רק סיבה לקנייה.', 'ליבה, ומה שסימנת "ללא תיעוד", לא נספרים.', 'מה שנקנה לפני 11.12.2026 לא נספר כחסר.'], num(String(S.missing), S.missing ? 'attn' : ''), 'מאז 11.12'));
}

/* ── מה מחכה ללחיצה: טרייד שנפתח אחרי תכנון, רישום שלא התחבר, הצעות הסוכן ── */
function inbox(X) {
  const { D, reload } = X, act = fn => async e => { const b = e.currentTarget; b.disabled = true; try { await fn(); toast('נשמר ביומן'); reload(selected); } catch (err) { b.disabled = false; toast(`לא נשמר: ${err.message || err}`, { ms: 12000 }); } };
  const row = (main, sub, ...btns) => h('div', { class: 'jr-in' }, h('span', null, main, sub ? h('small', null, sub) : null), h('span', { class: 'jr-in-b' }, btns));
  const rows = [
    ...D.offers.map(o => row(`נפתח טרייד ב-${o.symbol} ב-${day(o.entry)}. לחבר אליו את מה שכתבת לפני הקנייה?`, `${o.account}, ${o.events.map(e => (e.stop && e.stop.price ? `סטופ ${usd(e.stop.price, { digits: 2 })} מ-${short(e.date)}` : `רישום מ-${short(e.date)}`)).join(', ')}`,
      h('button', { type: 'button', class: 'btn sm primary', onclick: act(async () => { await saveEvents(linkEvents(o, D.entries)); const t = D.list.find(x => x.symbol === o.symbol && x.accounts.includes(o.account) && x.start === o.entry); if (t) selected = t.key; }) }, 'לחבר'), removeBtn(o.events, o.accounts, () => reload(), 'לא קשור, למחוק'))),
    ...D.orphans.map(o => row(o.claim ? claimText(o.claim) : `רישום על ${o.event.symbol} מ-${day(o.event.date)} לא התאים לאף טרייד`, o.event.stop && o.event.stop.price ? `סטופ ${usd(o.event.stop.price, { digits: 2 })}` : o.event.why || o.event.lesson || o.event.exitReason || '',
      o.near ? h('button', { type: 'button', class: 'btn sm primary', onclick: act(async () => { await saveEvents([moveEvent(o.event, o.near.end, D.entries)]); selected = o.near.key; }) }, `לחבר לטרייד שנסגר ב-${short(o.near.end)}`) : null, removeBtn([o.event], o.accounts, () => reload()))),
    ...inboxRows(X, row, act)];
  return rows.length ? h('section', { class: 'jr-inbox', 'aria-label': 'מחכה לאישור שלך' }, rows) : null;
}

/* ── ללא תיעוד ── */
function skipButton(t, reload) {
  const save = async (what, done) => { try { await setSkip(t, what); } catch (e) { toast(`השמירה נכשלה: ${e.message || e}`); return; } toast(done); await reload(); };
  if (t.skip) return h('button', { type: 'button', class: 'btn sm', onclick: () => save('back', `${t.symbol} חזר לתיעוד`) }, 'להחזיר לתיעוד');
  return h('button', { type: 'button', class: 'btn sm', onclick: () => openSkip(t, save) }, 'ללא תיעוד');
}

/* הבחירה: מה לא לתעד. נפתח מהצד, כמו "הכללים" */
function openSkip(t, save) {
  const root = document.getElementById('drawer-root'), title = `ללא תיעוד: ${t.symbol}`;
  const leave = () => { hide(); document.removeEventListener('keydown', onKey); window.removeEventListener('hashchange', leave); };
  const onKey = e => { if (e.key === 'Escape') leave(); };
  const choice = (label, text, what, done) => h('button', { type: 'button', class: 'jr-skip', onclick: () => { leave(); save(what, done); } }, h('b', null, label), h('small', null, text));
  const shut = h('button', { type: 'button', class: 'btn sm', onclick: leave }, 'סגירה');
  const body = h('div', { class: 'body' },
    choice('רק הטרייד הזה', 'לא יבקשו עליו תיעוד. הוא ממשיך להיספר ברווח וב"המסחר שלי".', 'trade', 'הטרייד סומן ללא תיעוד'),
    choice(`כל ${t.symbol}, גם בעתיד`, 'אף טרייד בנייר הזה לא יבקש תיעוד. הרווח ממשיך להיספר כרגיל.', 'ticker', `${t.symbol} סומן ללא תיעוד`),
    t.group === GROUPS[0].label ? null : choice(`${t.symbol} הוא חלק מהליבה, לא טרייד`, 'הנייר עובר לחלק "ליבה" גם במסך האסטרטגיה, ויוצא מהמסחר האקטיבי ומ"המסחר שלי", כולל העבר. אפשר להחזיר במסך האסטרטגיה.', 'core', `${t.symbol} עבר לליבה`));
  const hide = showSheet(root, h('div', { class: 'drawer-backdrop', onclick: leave }), h('aside', { class: 'drawer from-end', role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, h('header', null, h('h2', null, title), shut), body), leave);
  document.addEventListener('keydown', onKey); window.addEventListener('hashchange', leave);
  shut.focus({ preventScroll: true });
}

/* ── הטבלה ── */
function docButton(t, edit) {
  const [main, sub, cls] = t.skip ? ['—', 'ללא תיעוד', ''] : t.missing.length ? ['להשלים', missingText(t), ' miss'] : t.legacy && !t.events.length ? ['לא חובה', 'מלפני היומן', ''] : !t.active && !t.events.length ? ['לא חובה', 'מלפני היומן', ''] : ['✓ מתועד', '', ''];
  const n = t.suggest.length;
  return h('button', { type: 'button', class: `jr-doc${n ? ' sug' : cls}`, onclick: e => { e.stopPropagation(); edit(t); } }, h('b', null, n ? 'לאישור' : main), n ? h('small', null, countText(n)) : sub ? h('small', null, sub) : null);
}

function tablePanel({ D, t, shown, edit, redraw, el }) {
  const two = (a, b) => h('span', { class: 'c2' }, a, b ? h('small', null, b) : null), dash = '—';
  const go = x => { if (selected !== x.key) full = false; selected = x.key; redraw(); if (innerWidth < 1100) el.querySelector('.jr-side').scrollIntoView({ behavior: 'smooth' }); };
  const row = x => {
    const tr = h('tr', { class: `clickable${x === t ? ' sel' : ''}`, tabindex: '0', onclick: () => go(x), onkeydown: e => { if (e.key === 'Enter' && e.target === e.currentTarget) go(x); } },
      h('td', null, h('span', { class: 'jr-sym' }, symLogo(x.symbol), two(h('b', { class: 'num' }, x.symbol), [x.portfolios.join(', '), x.group].filter(Boolean).join(', ')))),
      h('td', null, two(x.avgBuy ? px(x.avgBuy) : dash, short(x.start))),
      h('td', { class: 'hide-m' }, x.qty ? num(fq(x.qty, 2)) : dash),
      h('td', null, x.pending ? dash : (about(x.size, v => usd0(v)) || dash)),
      h('td', { class: 'hide-m now' }, x.pending ? h('small', null, x.qty ? 'מחכה לקובץ' : 'מחכה לקנייה') : x.price ? two(px(x.price), x.open ? asOfNote([x.symbol], D.market.history) : short(x.asOf)) : dash),
      h('td', { class: 'hide-m' }, x.stop ? (x.stop.stop.price ? two(px(x.stop.stop.price), x.open && x.price ? ['במרחק ', num(pct(Math.abs(x.stop.stop.price / x.price - 1) * 100, { sign: false }))] : null) : h('small', null, 'בלי סטופ')) : dash),
      h('td', null, x.pnl === null || (x.open && !x.price) ? dash : two(num(usd0(x.pnl, true), dirClass(x.pnl)), x.ret ? about(x.ret, v => pct(v * 100)) : null)),
      h('td', null, docButton(x, edit)));
    return tr;
  };
  const empty = { open: ['אין טריידים פתוחים', 'מה שנקנה במסחר האקטיבי יופיע כאן אחרי קליטת הקובץ, או בלחיצה על "+ טרייד חדש".'], closed: ['אין טריידים סגורים', 'טרייד נסגר כשכל המניות נמכרו.'], missing: ['הכול מתועד', 'אין טרייד שחסר לו תיעוד.'] }[filter];
  return h('section', { class: 'panel' }, h('div', { class: 'panel-h' }, h('h2', null, 'הטריידים'),
    h('div', { class: 'seg', role: 'group', 'aria-label': 'מה מוצג' }, FILTERS.map(([k, l]) => h('button', { type: 'button', 'aria-pressed': String(filter === k), onclick: () => { filter = k; full = false; history.replaceState(null, '', hrefOf('invest', `journal/${k}`)); redraw(); } }, l)))),
  h('div', { class: 'panel-b flush' }, shown.length ? h('div', { class: 'table-wrap jr' }, h('table', { class: 'dense' }, h('thead', null, h('tr', null, ['נייר', 'כניסה', 'כמות', 'סכום', filter === 'open' ? 'מחיר עכשיו' : filter === 'closed' ? 'יציאה' : 'עכשיו או יציאה', 'סטופ', 'רווח', 'תיעוד'].map((c, i) => h('th', { scope: 'col', class: i === 4 ? 'hide-m now' : i === 2 || i === 5 ? 'hide-m' : null }, c)))),
    h('tbody', null, shown.map(row)))) : emptyState({ title: empty[0], text: empty[1] })));
}

/* ── עמוד הטרייד: ליד הטבלה ── */
function tradePage({ D, t, edit, reload, redraw }) {
  const when = t.pending ? `${day(t.start)}, ${t.qty ? 'מחכה לקובץ' : 'מחכה לקנייה'}` : t.open ? `מ-${day(t.start)}, פתוח` : t.sameDay ? `${day(t.start)}, יום אחד` : `${day(t.start)} עד ${day(t.end)}`, bars = t.pending ? [] : barsOf(D, t.symbol);
  const mini = (label, v, cls = '', info = null) => h('div', null, h('small', null, label, info ? [' ', explain(label, info)] : null), num(v, cls));
  const n = actionRows(t).length;
  return h('section', { class: 'panel jr-side jr-page', 'aria-label': `הטרייד ב-${t.symbol}` },
    h('div', { class: 'panel-h' }, h('div', { class: 'jr-who' }, symLogo(t.symbol), h('span', null, h('b', { class: 'num' }, t.symbol), h('small', null, `${t.portfolios.join(', ')}, ${when}`))),
      t.pending ? null : h('div', { class: 'jr-minis' }, mini('כניסה, בממוצע', usd(t.avgBuy, { digits: 2 })), h('div', null, h('small', null, t.open ? 'מחיר עכשיו' : 'יציאה, בממוצע'), num(usd(t.price, { digits: 2 })), t.open && t.price ? h('small', null, asOfNote([t.symbol], D.market.history)) : null),
        mini(t.sameDay ? 'סך הקניות ביום הכניסה' : 'גודל', rangeText(t.size, v => usd0(v)), '', !t.size ? 'המניות עברו בין תיקים, וסדר הקניות באותו יום לא ידוע. לכן אי אפשר לדעת כמה כסף היה בפנים.' : t.size.sure ? (t.sameDay ? 'כל מה שנקנה באותו יום, גם אם היו כמה כניסות ויציאות. לכן הוא יכול להיות גבוה ממה שהיה בפנים בבת אחת.' : 'הסכום הגבוה ביותר שהיה מושקע בטרייד בסוף יום.') : 'הברוקר לא רושם שעה. כשקנית פעמיים ומכרת חלק באותו יום, לא ידוע איזה חלק נמכר, ולכן הסכום הוא טווח.'),
        mini('רווח', t.open && !t.price ? '—' : usd0(t.pnl, true), t.open && !t.price ? '' : dirClass(t.pnl)), mini('הרווח בשיא', t.sameDay ? '—' : usd0(t.peak, true), '', 'הרווח הגבוה ביותר שהיה בטרייד, לפי מחיר הסגירה של כל יום ואחרי עמלות.')),
      h('div', { class: 'tools' }, h('button', { type: 'button', class: `btn sm${t.missing.length ? ' primary' : ''}`, onclick: () => edit(t) }, t.missing.length ? 'להשלים' : 'עדכון'), t.pending ? removeBtn(t.events, t.accounts, () => reload(), 'מחיקת הרישום') : h('a', { class: 'btn sm', href: stockHref(t.symbol) }, 'לכרטיס הנייר'),
        t.pending || !t.active ? null : h('button', { type: 'button', class: 'btn sm', title: 'נפתח משמאל. כפוף להמשך פיתוח', onclick: () => openRules(t, D) }, 'הכללים'),
        skipButton(t, reload))),
    h('div', { class: 'panel-b' }, suggestPanel(t, D, () => reload()),
      outlookStrip(t, tradeOutlook(t, D.list, bars.map(b => b.date))),
      h('div', { class: 'jr-cols' },
        h('div', { class: 'jr-now' }, h('h3', { class: 'jr-t' }, t.open ? 'המצב הנוכחי' : 'מה תועד'), docBlocks(t, () => reload(), D.entries)),
        h('div', { class: 'jr-main' }, bars.length ? tradeChart(t, bars) : t.pending ? null : h('p', { class: 'small muted' }, 'אין עדיין היסטוריית מחירים לנייר הזה, ולכן אין גרף.'),
      h('div', { class: 'jr-hist' },
        h('div', { class: 'jr-hist-h' }, h('h3', { class: 'jr-t' }, full || n <= RECENT ? 'היסטוריה' : 'היסטוריה אחרונה'),
          h('span', { class: 'jr-in-b' }, n > RECENT ? h('button', { type: 'button', class: 'btn sm', 'aria-expanded': String(full), onclick: () => { full = !full; redraw(); } }, full ? 'רק האחרונות' : `כל ההיסטוריה · ${n}`) : null, h('button', { type: 'button', class: 'btn sm', onclick: () => edit(t, 'note') }, '+ הערה'))),
        actionsTable(t, { entries: D.entries, onChange: () => reload(), last: full ? 0 : RECENT }))))));
}
