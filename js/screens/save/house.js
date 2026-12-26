/* ================================================================
   HOUSE — הדירה: תחנות התשלום, מי מימן, העלויות, והמשכנתה.
   (יועד, 24.12.2026: אושר לפי דוגמה חיה.)

   למעלה: שולם עד היום, מזה שלנו, התשלום הבא, וכמה נשאר אחרי המסירה.
   (1) התחנות לפי הסדר, ולחיצה פותחת את הפרטים והתשלומים של תחנה ·
   (2) מי מימן את מה ששולם · (3) עלויות נלוות · (4) מוכנים למשכנתה? ·
   (5) הלוואות לסגירה עם המשכנתה.

   החישוב: engines/house.js. קרן וריבית = מסך ההלוואות, והתחזית = אותו
   תרחיש "ממשיכים כמו היום" של מסך התחזית, עם תיק ההשקעות.
   הטפסים: houseForms.js. נשמר ב-settings/house דרך setHouse.
   ================================================================ */
import { h, mount, num } from '../../ui/dom.js';
import { emptyState, errorState, loading, kpi, note } from '../../ui/components.js';
import { toast } from '../../ui/toast.js';
import { explain } from '../../ui/explain.js';
import { hrefOf } from '../../core/routes.js';
import { ils, day, todayIso } from '../../core/format.js';
import * as H from '../../engines/house.js';
import * as V from '../../engines/forecastView.js';
import { loadSpend, setHouse } from '../spend/data.js';
import { loanName } from '../spend/loanParts.js';
import { loadForecast, loadPortfolio, outlookOf } from './forecastData.js';
import { monthName } from './forecastKnown.js';
import { dealForm, payForm } from './houseForms.js';

const ils0 = v => ils(v, { digits: 0 });
const K = v => `${v < 0 ? '−' : ''}₪${Math.abs(Math.round(v / 1000)).toLocaleString('en-US')}K`;
const pc = v => `${Math.round(v * 10) / 10}%`;
const range = (a, b) => [num(K(a)), ' עד ', num(K(b))];
const panel = (cls, title, tools, ...body) => h('section', { class: `panel ${cls}` }, h('div', { class: 'panel-h' }, h('h2', null, title), tools || null), ...body);
const small = t => h('span', { class: 'chart-note' }, t);
const seg = (v, color) => (v > 0 ? h('i', { style: { flexGrow: String(v), background: color } }) : null);
const key = (color, text, v) => h('span', null, h('i', { style: { background: color } }), text, ' ', num(ils0(v)));
const st = { sel: null, form: false };

export async function render(el) {
  mount(el, head(), loading('kpis'), loading('card'));
  let spend, fc;
  try { [spend, fc] = await Promise.all([loadSpend(), loadForecast()]); }
  catch (e) { mount(el, head(), errorState({ error: e, onRetry: () => render(el) })); return; }
  const D = { el, spend, fc, today: todayIso(), portfolio: null, portError: null, portLoaded: false };
  st.form = false;
  draw(D);
  if (!H.hasHouse(spend.house)) return;
  try { D.portfolio = await loadPortfolio(fc.pots, D.today); }
  catch (e) { D.portError = e.message || String(e); }
  D.portLoaded = true;
  /* לא מוחקים טופס שנפתח בזמן הטעינה */
  if (!st.form && el.querySelector('.hs-strip')) draw(D);
}

function head(tools) { return h('div', { class: 'world-head' }, h('h1', { class: 'dup' }, 'הדירה'), tools || null); }

/* כתיבה, ציור מחדש, וביטול */
const saver = D => async (fields, text) => {
  const redraw = () => draw(D);
  try {
    const before = await setHouse(D.spend, fields);
    redraw();
    if (text) toast(text, { onUndo: async () => { try { await setHouse(D.spend, before); redraw(); } catch (e) { toast(`הביטול נכשל: ${e.message || e}`); } } });
    return true;
  } catch (e) { toast(`השמירה נכשלה: ${e.message || e}`, { ms: 12000 }); return false; }
};

function draw(D) {
  const { el, spend, fc, today } = D, save = saver(D), redraw = () => draw(D);
  const openForm = () => { st.form = true; redraw(); };
  if (st.form) {
    mount(el, head(), dealForm({ doc: spend.house, onSave: async fields => { if (await save(fields, 'העסקה נשמרה')) { st.form = false; redraw(); } }, onClose: () => { st.form = false; redraw(); } }));
    return;
  }
  if (!H.hasHouse(spend.house)) {
    mount(el, head(), emptyState({ title: 'עוד לא הוזנה עסקה', text: 'מחיר, תחנות התשלום מהחוזה, עלויות נלוות והמשכנתה המתוכננת. משם מחושבים התאריכים, מה שולם, ומה נכנס לתחזית.', actions: [h('button', { type: 'button', class: 'btn primary', onclick: openForm }, 'להזין את העסקה')] }));
    return;
  }
  const O = outlookOf({ spend, pots: fc.pots, doc: fc.doc, today, portfolio: D.portfolio });
  const X = { D, O, V: O.house, P: O.plan, doc: spend.house, save, redraw, R: null };
  if (D.portLoaded && X.P && O.cap.n) {
    const base = V.scenarioList(null)[0], run = o => V.projectScenario(base, { ...O.ctx, ...o });
    X.R = H.readiness({ P: X.P, H: X.V, known: O.ctx.known, levels: [0, 1, 2].map(level => run({ level })), flat: run({ flat: true }), income: O.income });
  }
  mount(el, head(h('button', { type: 'button', class: 'btn sm', onclick: openForm }, 'עריכת העסקה')),
    D.portError ? note(`שווי התיק לא חושב, והתחזית בלעדיו: ${D.portError}`, { kind: 'bad' }) : null,
    strip(X),
    h('div', { class: 'one one-house' }, stationsPanel(X), fundingPanel(X), costsPanel(X), readyPanel(X), closePanel(X)));
}

/* ── למעלה ── */
function strip({ V: v, P, R, D }) {
  const n = v.next, wait = !D.portLoaded ? 'טוען את התיק…' : null;
  return h('div', { class: 'strip lead four hs-strip' },
    kpi({ label: 'שולם עד היום', value: ils0(v.paid.total), ctx: [num(ils0(v.paid.price)), ' לקבלן, ', num(ils0(v.paid.extra)), ' עלויות'],
      trace: { title: 'שולם עד היום', total: v.paid.total, totalText: ils0(v.paid.total), formula: 'כל תנועה בעו"ש ששויכה לתחנה או לעלות, ועוד מה שנרשם ביד כי שולם מחשבון אחר.',
        parts: [...v.stations, ...v.costs].flatMap(x => x.pays.map(p => ({ label: x.label, src: `${p.date ? day(p.date) : ''}${p.manual ? ', נרשם ביד' : ''}`, valueText: ils0(p.amount) }))), partsSum: v.paid.total } }),
    kpi({ label: ['מזה הכסף שלנו ', explain('הכסף שלנו', 'מה ששולם על הדירה, פחות מה שעוד חייבים בהלוואות. גדל בכל חודש, כשהקרן של ההלוואות יורדת.')], value: ils0(v.paid.own), size: 'sm', ctx: v.principalNow ? ['השאר הלוואות. גדל בכ-', num(ils0(v.principalNow)), ' בחודש'] : 'השאר הלוואות' }),
    kpi({ label: 'התשלום הבא לקבלן', value: n ? ils0(n.left) : '—', size: 'sm', ctx: n ? [n.label, n.month ? `, ${monthName(n.month)}${n.guess ? ' (הנחה)' : ''}` : ', עוד בלי תאריך'] : 'הכול שולם' }),
    kpi({ label: ['נשאר נזיל אחרי המסירה ', explain('נשאר נזיל אחרי המסירה', 'הכסף הנזיל אחרי כל התשלומים, הסגירות והמשכנתה, אם ממשיכים לחסוך כמו היום.', 'ההערכה זהירה: התשואה היא אחרי אינפלציה, אבל התשלומים לקבלן, ההלוואות והמשכנתה נספרים בסכום המלא, בלי להפחית את האינפלציה. אם תהיה אינפלציה, הערך שלהם בשקלים של היום יהיה נמוך יותר. לא נכללים: מס על מכירת התיק ועמלת פירעון מוקדם.')], value: R && R.after[0] !== null ? h('span', { dir: 'rtl' }, range(R.after[0], R.after[2])) : '—', cls: R && R.after[1] < 0 ? 'down' : '', size: 'sm',
      ctx: wait || (R ? [`${monthName(v.delivery)}, בתשואה של ${V.INTO.invest.returns[0]}% עד ${V.INTO.invest.returns[2]}%`] : 'יופיע כשיהיו תאריך היתר ומשכנתה') }));
}

/* ── (1) התחנות ── לפי הסדר: תחנה, עלות ששולמה בחלקה, ונקודת היציאה */
function stationsPanel(X) {
  const { V: v, doc, save } = X, deal = v.deal;
  const items = [
    ...v.stations.map(s => ({ id: s.id, at: s.month || '9999', target: s, title: s.label.includes('%') ? s.label : [s.label, ', ', num(pc(s.pct))], value: s.amount, when: s.status === 'done' ? 'שולם' : s.month ? `${monthName(s.month)}` : 'עוד בלי תאריך', sub: s.status === 'done' ? (s.pays.length && s.pays[0].date ? monthName(s.pays[0].date.slice(0, 7)) : '') : s.status === 'part' ? ['נשארו ', num(ils0(s.left))] : s.guess && s.month ? 'הנחה' : '', cls: s.status === 'done' ? 'done' : s.status === 'part' ? 'now' : '' })),
    ...v.openCosts.map(c => ({ id: c.id, at: v.today.slice(0, 7), target: c, cost: true, title: [c.label], value: c.due, when: ['שולמו ', num(ils0(c.paid))], sub: ['נשארו ', num(ils0(c.left))], cls: 'now' })),
    ...(v.exit ? [{ id: 'exit', at: v.exit, title: ['נקודת יציאה'], value: null, when: monthName(v.exit), sub: `${deal.exitMonths} חודשים מהחתימה`, cls: v.exit < v.today.slice(0, 7) ? 'done' : '' }] : []),
  ].sort((a, b) => a.at.localeCompare(b.at));
  if (!items.some(i => i.id === st.sel) && !v.costs.some(c => c.id === st.sel)) st.sel = v.next ? v.next.id : items.length ? items[0].id : null;
  const cost = v.costs.find(c => c.id === st.sel), sel = items.find(i => i.id === st.sel) || (cost ? { id: cost.id, target: cost, cost: true } : null);
  const permit = h('input', { type: 'month', class: 'btn sm', value: deal.permit || '', 'aria-label': 'חודש היתר הבנייה' });
  permit.addEventListener('change', () => { if (!permit.value || /^\d{4}-\d{2}$/.test(permit.value)) save({ 'deal.permit': permit.value || null }, 'תאריך ההיתר עודכן, וכל התחנות אחריו'); });
  const sure = h('input', { type: 'checkbox', checked: deal.permitKnown ? true : null });
  sure.addEventListener('change', () => save({ 'deal.permitKnown': sure.checked }, null));
  /* תשלום שלא נספר כאן, או שנספר גם בהוצאות החודש: אומרים, לא מתעלמים */
  const loose = v.unlinked.length, twice = v.unsorted.length;
  const warn = [loose ? h('span', { class: 'hs-warn' }, loose === 1 ? 'תנועה אחת "לקניית הבית" עוד לא שויכה' : `${loose} תנועות "לקניית הבית" עוד לא שויכו`) : null,
    twice ? h('a', { class: 'hs-warn', href: hrefOf('spend', v.unsorted.some(r => !r.bucket) ? 'pending' : 'cashflow') }, twice === 1 ? 'תשלום אחד לא מסווג "לקניית הבית" בעו"ש' : `${twice} תשלומים לא מסווגים "לקניית הבית" בעו"ש`) : null];
  return panel('hs-st', 'תחנות התשלום', h('div', { class: 'hs-tools small' }, warn, h('label', null, 'היתר הבנייה ', permit), h('label', null, sure, ' כבר התקבל'),
    explain('היתר הבנייה', 'החוזה סופר את חודשי הבנייה מההיתר, ולכן כל התאריכים אחריו נגזרים ממנו. עד שההיתר מתקבל זו הנחה, ואפשר לשנות אותה ולראות מה זה עושה.')),
  h('div', { class: 'panel-b' },
    h('div', { class: 'hs-line', style: `--n: ${items.length}` }, items.map(i => h('button', { type: 'button', class: `hs-s ${i.cls}`, 'aria-pressed': String(i.id === st.sel), onclick: () => { st.sel = i.id; X.redraw(); } },
      h('span', { class: 'hs-dot' }, h('i')), h('b', null, i.title), h('span', { class: 'hs-v' }, num(i.value === null ? '—' : ils0(i.value))), h('small', null, i.when), h('small', { class: 'hs-x' }, i.sub)))),
    sel ? detail(X, sel) : null));
}

/* הפרטים של מה שנבחר: ההערה מהחוזה, מה שולם, ורישום תשלום */
function detail({ V: v, P, D, doc, save, redraw }, sel) {
  const t = sel.target;
  if (!t) return h('div', { class: 'hs-det' }, h('b', null, 'נקודת יציאה: '), doc.deal.exitNote || 'המועד שבו כל צד יכול לצאת מהחוזה, אם התנאים שבו לא התקיימו.');
  const big = P && P.station === t;
  return h('div', { class: 'hs-det' },
    h('div', null, h('b', null, `${t.label}: `), t.note || (t.status === 'done' ? 'שולם במלואו.' : ''), big ? [' ', num(ils0(P.fromMortgage)), ' מהמשכנתה', t.left - P.fromMortgage >= 1 ? [' ו-', num(ils0(t.left - P.fromMortgage)), ' מהכסף הנזיל'] : null, '.'] : null),
    h('div', { class: 'hs-pays small' }, t.pays.map(p => h('span', { class: 'chip' }, num(ils0(p.amount)), p.date ? ` ${day(p.date)}` : '', p.note ? `, ${p.note}` : p.manual ? ', נרשם ביד' : '',
      h('button', { type: 'button', class: 'hs-del', 'aria-label': `הסרת התשלום ${ils0(p.amount)}`, title: p.manual ? 'הסרה' : 'ביטול השיוך. התנועה בעו"ש נשארת.', onclick: () => save({ [`${p.manual ? 'paid' : 'links'}.${p.id}`]: null }, 'התשלום הוסר') }, '×'))),
    payForm({ target: t, view: v, data: D.spend, save, redraw })));
}

/* ── (2) מי מימן ── */
function fundingPanel({ V: v }) {
  const own = Math.max(0, v.paid.own), debt = v.paid.debt;
  return panel('', 'מי מימן את מה ששולם', small(num(ils0(v.paid.total))),
    h('div', { class: 'panel-b hs-fund' },
      h('div', { class: 'hs-bar', 'aria-hidden': 'true' }, seg(own, 'var(--accent)'), seg(debt, 'var(--line-strong)')),
      h('div', { class: 'hm-key' }, key('var(--accent)', 'הכסף שלנו', v.paid.own), key('var(--line-strong)', 'עוד חייבים בהלוואות', debt)),
      v.principalNow ? h('p', { class: 'small muted' }, 'בכל חודש החזר ההלוואות מעביר כ-', num(ils0(v.principalNow)), ' מהאפור לכחול: כך ההלוואה הופכת לחיסכון בדירה.') : null,
      v.paid.own < 0 ? h('p', { class: 'small muted' }, 'ההלוואות גדולות ממה ששולם עד עכשיו. ההפרש עוד לא שימש לדירה, או שחסר כאן תשלום.') : null,
      h('div', { class: 'hs-sub' }, h('b', null, 'כמה מהעסקה כבר שולם'), h('span', { class: 'small muted' }, 'מתוך ', num(ils0(v.total)))),
      h('div', { class: 'hs-bar thin', 'aria-hidden': 'true' }, seg(v.paid.pct, 'var(--accent)'), seg(100 - v.paid.pct, 'var(--grid)')),
      h('p', { class: 'small muted' }, num(pc(v.paid.pct)), ', כולל המס והעלויות הנלוות')));
}

/* ── (3) עלויות נלוות ── */
function costsPanel({ V: v, P, redraw }) {
  const tr = (cells, cls, on) => h('tr', { class: cls || null, onclick: on || null }, cells.map((c, i) => h('td', { class: i ? 'num' : null }, i && typeof c === 'string' ? num(c) : c)));
  const pick = c => () => { st.sel = c.id; redraw(); };
  return panel('', ['עלויות נלוות ', explain('עלויות נלוות', 'מס, עורכי דין וליווי הם מחיר העסקה, לא חיסכון. גם הריבית על ההלוואות היא מחיר הדירה. היא לא נספרת בהוצאות החודש, כי ההחזר ירד מהמשכורת לפני שהגיעה לעו"ש. הריבית שעוד צפויה לא כוללת את מה שנחסך בהלוואות שנסגרות עם המשכנתה.')], small('מחיר העסקה, לא חיסכון'),
    h('div', { class: 'panel-b flush' }, h('table', { class: 'dense hs-t' },
      h('thead', null, h('tr', null, h('th', null, 'סוג'), h('th', { class: 'num' }, 'תוכנית'), h('th', { class: 'num' }, 'בפועל'))),
      h('tbody', null,
        v.costs.map(c => tr([h('button', { type: 'button', class: 'hs-link', onclick: pick(c) }, c.label, c.status === 'part' ? h('small', { class: 'hs-warn' }, 'נשארו ', num(ils0(c.left))) : c.status === 'open' ? h('small', { class: 'muted' }, 'עוד לא שולם') : null), ils0(c.planned), ils0(c.final > 0 ? c.due : c.paid)])),
        tr(['סך הכול', ils0(v.planned), ils0(v.costs.reduce((a, c) => a + (c.final > 0 ? c.due : c.paid), 0))], 'total'),
        tr(['ריבית ההלוואות עד היום', '—', ils0(v.interest.paid)]),
        tr(['ריבית שעוד צפויה', '—', ils0(v.interest.left - (P ? P.interestSaved : 0))])))));
}

/* ── (4) מוכנים למשכנתה? ── */
function readyPanel({ V: v, P, R, O, D, save, doc }) {
  if (!P) return panel('', 'מוכנים למשכנתה?', null, h('div', { class: 'panel-b' }, h('p', { class: 'small muted' }, 'יופיע אחרי שיוזנו סכום משכנתה, התחנה שבה היא נלקחת, ותאריך היתר. "עריכת העסקה" למעלה.')));
  const rate = h('input', { type: 'number', step: '0.1', min: '0', max: '20', class: 'btn sm num', value: String(P.rate), 'aria-label': 'ריבית המשכנתה באחוזים' });
  rate.addEventListener('change', () => { const r = Number(rate.value); if (rate.value !== '' && r >= 0 && r <= 20) save({ 'mortgage.rate': r }, `הריבית עודכנה ל-${r}%`); });
  const check = (title, value, ok, have, mark, max, sub) => h('div', { class: 'hs-ck' }, h('span', null, title), h('b', { class: ok === null ? '' : ok ? 'up' : 'down' }, value),
    h('div', { class: 'hs-m' }, h('i', { style: { width: `${Math.max(0, Math.min(100, (have / max) * 100))}%` } }), h('u', { style: { insetInlineStart: `${Math.min(100, (mark / max) * 100)}%` } })), h('small', null, sub));
  const have = R && R.have, r0 = V.INTO.invest.returns[0];
  return panel('', ['מוכנים למשכנתה? ', explain('שלוש הבדיקות', 'הון עצמי: כמה כסף נזיל יהיה לפני ההשלמה, מול מה שהמשכנתה לא מכסה עד המסירה.', 'אחוז מימון: המשכנתה מתוך מחיר הדירה. לדירה יחידה מותר עד 75%.', 'הכנסה נדרשת: עד 40% מההכנסה להחזר המשכנתה ולהלוואות שנשארות. שכר הדירה הצפוי לא נספר כאן.')], h('label', { class: 'small hs-tools' }, 'ריבית % ', rate),
    h('div', { class: 'panel-b hs-ready' },
      check('הון עצמי להשלמה', have === null || have === undefined ? (D.portLoaded ? '—' : 'טוען…') : [num(K(have)), ', נדרש ', num(K(P.own))], have ? have >= P.own : null, have || 0, P.own, Math.max(have || 0, P.own) * 1.15,
        [P.closing ? ['כולל ', num(ils0(P.closing)), ' לסגירת הלוואות. '] : null, R ? [`בתשואה של ${r0}%. בלי תשואה בכלל: `, num(ils0(R.haveFlat))] : null]),
      check('אחוז מימון', [num(pc(P.ltv)), ', מותר עד ', num(`${H.MAX_LTV * 100}%`)], P.ltv <= H.MAX_LTV * 100, P.ltv, H.MAX_LTV * 100, 100, ['משכנתה של ', num(ils0(P.amount)), `, ל-${P.years} שנים`]),
      check('הכנסה נדרשת בחודש', num(ils0(P.need)), O.income === null ? null : O.income >= P.need, O.income || 0, P.need, Math.max(O.income || 0, P.need) * 1.3,
        [O.income === null ? 'ההכנסה תופיע אחרי קליטת העו"ש. ' : [`ממוצע ${O.cap.n} חודשים, לפני ההחזרים${O.cap.specialIn ? ' ובלי מתנות והחזרי ביטוח' : ''}: `, num(ils0(O.income)), O.salary < O.income - 1 ? [', מזה משכורות ', num(ils0(O.salary), O.salary < P.need && O.income >= P.need ? 'down' : '')] : null, '. '], 'משכנתה ', num(ils0(P.pay)), P.kept ? [' והלוואות ', num(ils0(P.kept))] : null, ', עד ', num(`${H.MAX_SHARE * 100}%`), ' מההכנסה'])));
}

/* ── (5) הלוואות לסגירה ── */
function closePanel({ P, V: v, save }) {
  const title = ['הלוואות לסגירה עם המשכנתה ', explain('סגירת הלוואות', 'הבנק בודק כמה מההכנסה הולך להחזרים. הלוואה שנסגרת מורידה את ההכנסה הנדרשת, אבל עולה כסף נזיל באותו חודש.', 'הסדר: קודם ההלוואות שמפנות הכי הרבה החזר על כל שקל. עמלת פירעון מוקדם לא נכללת, צריך לבדוק אותה מול הבנק.')];
  const missing = v.loans.filter(l => l.status === 'needs').length;
  if (!P || !P.open.length) return panel('', title, null, h('div', { class: 'panel-b' }, h('p', { class: 'small muted' }, P ? 'עד אז לא נשארות הלוואות פתוחות.' : 'יופיע אחרי שתוזן משכנתה.')));
  const row = x => {
    const box = h('input', { type: 'checkbox', checked: x.close ? true : null });
    box.addEventListener('change', () => save({ [`mortgage.close.${x.id}`]: box.checked ? true : null }, null));
    return h('tr', null, h('td', null, h('label', { class: 'hs-lb' }, box, h('span', null, loanName(x.loan)))), h('td', { class: 'num' }, num(ils0(x.left))), h('td', { class: 'num' }, num(ils0(x.payment))));
  };
  return panel('', title, small(monthName(P.month)),
    h('div', { class: 'panel-b flush' }, h('table', { class: 'dense hs-t' }, h('thead', null, h('tr', null, h('th', null, 'הלוואה'), h('th', { class: 'num' }, 'לסגירה'), h('th', { class: 'num' }, 'מתפנה בחודש'))), h('tbody', null, P.open.map(row)))),
    h('p', { class: 'hs-foot small' }, P.closing ? ['משלמים ', num(ils0(P.closing)), ', וההכנסה הנדרשת יורדת ב-', num(ils0(P.freed / H.MAX_SHARE)), ', ל-', num(ils0(P.need)), ' בחודש.'] : ['בלי לסגור, ההכנסה הנדרשת היא ', num(ils0(P.need)), ' בחודש.'],
      missing ? [' ', h('a', { href: hrefOf('save', 'loans') }, missing === 1 ? 'להלוואה אחת חסרים תנאים.' : `ל-${missing} הלוואות חסרים תנאים.`)] : null));
}
