/* ================================================================
   LOANS — מצב ההלוואות: כמה נשאר, מתי זה נגמר, וכמה זה עולה.
   (יועד, 24.12.2026.)

   ההלוואות מזוהות מהעו"ש. התנאים שלהן מחושבים מהתשלומים ומוצגים כהצעה
   עד אישור; הלוואה שאין לה עדיין תשלומים מבקשת פרטים. כרטיס להלוואה:
   #/spend/loans/<id> (loan.js). החישוב: engines/loans.js.
   ================================================================ */
import { h, mount, num } from '../../ui/dom.js';
import { emptyState, errorState, loading, kpi, note, chip } from '../../ui/components.js';
import { day, pct } from '../../core/format.js';
import { hrefOf } from '../../core/routes.js';
import { loansView, balanceSeries, balanceLines } from '../../engines/loans.js';
import { loadSpend } from './data.js';
import { head } from './common.js';
import { ils0, monthOf, ratePct, loanName, span, balanceChart, yearsPanel, simPanel, loanForm, saveLoan } from './loanParts.js';

export const loanHref = id => `${hrefOf('spend', 'loans')}/${encodeURIComponent(id)}`;
const QUESTION = 'כמה נשאר, מתי זה נגמר, וכמה זה עולה';

export async function render(el, ctx) {
  const id = decodeURIComponent(String(location.hash).split('/')[3] || '');
  mount(el, head('הלוואות', QUESTION), loading('kpis'), loading('card'));
  let data;
  try { data = await loadSpend(); } catch (e) { mount(el, head('הלוואות'), errorState({ error: e, onRetry: () => render(el, ctx) })); return; }
  if (id) { const { draw: card } = await import('./loan.js'); card(el, data, id); return; }
  draw(el, data);
}

function draw(el, data) {
  const V = loansView(data.bank, data.loans);
  const redraw = () => draw(el, data);
  const formBox = h('div', { class: 'ln-form' });
  const openForm = l => { mount(formBox, loanForm(data, l, redraw, () => formBox.replaceChildren())); formBox.scrollIntoView({ behavior: 'smooth', block: 'center' }); };
  const add = h('button', { type: 'button', class: 'btn sm', onclick: () => openForm(null) }, '+ הלוואה');
  if (!V.loans.length) {
    mount(el, head('הלוואות', QUESTION, add), formBox, emptyState({ title: 'אין הלוואות', text: 'הלוואה שמופיעה בעו"ש מזוהה לבד אחרי הקליטה. הלוואה ממקום אחר אפשר להוסיף ידנית.',
      actions: [h('a', { class: 'btn', href: hrefOf('ingest', 'upload') }, 'לקליטת עו"ש')] }));
    return;
  }
  const known = V.loans.filter(l => l.status !== 'needs');
  const partial = V.needs.length ? ` · בלי ${V.needs.length === 1 ? 'הלוואה אחת שחסרים לה פרטים' : `${V.needs.length} הלוואות שחסרים להן פרטים`}` : '';
  const parts = (list, f) => list.map(l => ({ label: loanName(l), src: l.ref ? `אסמכתא ${l.ref}` : 'הוזנה ידנית', valueText: ils0(f(l)) }));

  const strip = h('div', { class: 'strip ln-strip' },
    kpi({ label: 'נשאר להחזיר (קרן)', value: ils0(V.balance), asOf: V.asOf, ctx: V.unknownBalance ? `חסרה יתרה של ${V.unknownBalance}` : null,
      trace: { title: 'נשאר להחזיר', total: V.balance, totalText: ils0(V.balance), formula: 'לכל הלוואה: הסכום שהתקבל, פחות הקרן שכבר הוחזרה. בלי הריבית שעוד תשולם.', parts: parts(V.loans.filter(l => l.balance !== null), l => l.balance), partsSum: V.balance } }),
    kpi({ label: 'החזר חודשי', value: V.payment ? ils0(V.payment) : '—', ctx: (V.interestNow ? `מזה ${ils0(V.interestNow)} ריבית${V.viaSalary || partial ? ' · ' : ''}` : '') + (V.viaSalary ? (Math.abs(V.viaSalary - V.payment) < 1 ? 'מנוכה מהשכר' : `${ils0(V.viaSalary)} מנוכים מהשכר`) : '') + (V.viaSalary ? partial : partial.replace(' · ', '')) }),
    kpi({ label: 'סיום אחרון', value: monthOf(V.end), size: 'sm', ctx: V.end ? partial.replace(' · ', '') : null }),
    kpi({ label: 'ריבית', value: known.length ? ils0(V.interestLeft) : '—', size: 'sm', ctx: known.length ? `עוד צפויה · ${ils0(V.interestPaid)} כבר שולמה` : null }));

  const todo = [...V.needs, ...V.proposed];
  const chart = balanceChart(balanceSeries(V.loans, V.asOf), V.loans.length > 1 ? balanceLines(V.loans, V.asOf) : [], V.asOf);
  mount(el,
    head('הלוואות', QUESTION, add), strip,
    todo.length ? h('section', { class: 'panel ln-todo' },
      h('div', { class: 'panel-h' }, h('h2', null, `מחכה לך · ${todo.length}`), h('span', { class: 'chart-note' }, 'שום דבר לא נשמר בלי אישור')),
      h('div', { class: 'panel-b flush' }, h('div', { class: 'actionlist' }, todo.map(l => todoRow(l, data, openForm, redraw))))) : null,
    formBox,
    h('div', { class: 'one one-loans' },
      h('section', { class: 'panel' },
        h('div', { class: 'panel-h' }, h('h2', null, 'היתרה לאורך זמן'), h('span', { class: 'chart-note' }, 'כחול: הכול יחד · דק: כל הלוואה · מקווקו: צפוי')),
        h('div', { class: 'panel-b fit' }, chart.el, V.needs.length ? h('p', { class: 'small muted sb-note' }, 'הלוואה שחסרים לה פרטים נשארת בגרף בסכום קבוע, עד שיוזנו.') : null)),
      h('section', { class: 'panel' },
        h('div', { class: 'panel-h' }, h('h2', null, 'ההלוואות'), h('span', { class: 'chart-note' }, 'לחיצה פותחת את הלוח המלא')),
        h('div', { class: 'panel-b flush' }, V.loans.map(loanRow))),
      yearsPanel(known, V.asOf), simPanel(known)),
    V.orphans.length ? note(`${V.orphans.length} שורות ריבית בעו"ש לא שויכו לאף הלוואה.`) : null);
}

function todoRow(l, data, openForm, redraw) {
  const T = l.terms;
  const text = T
    ? `לפי ${l.check.total} תשלומים: ${ratePct(T.rate)} ${T.rateType === 'prime' ? 'משתנה' : 'קבועה'}, ${T.months} תשלומים, מ-${day(T.first)}`
    : l.pays.length ? 'אי אפשר לדעת את התנאים רק מהתשלומים. צריך סכום, ריבית ותקופה.' : 'עוד אין תשלומים. צריך ריבית, מספר תשלומים ותאריך התשלום הראשון.';
  return h('div', null,
    h('div', { class: 'txt' }, h('i', { class: 'dot' }), h('div', null, h('b', null, loanName(l)), l.ref ? h('span', { class: 'small muted' }, ` · אסמכתא ${l.ref}`) : null, h('div', { class: 'small muted' }, text))),
    h('div', { class: 'sp-auto-act' },
      h('button', { type: 'button', class: `btn sm${T ? '' : ' primary'}`, onclick: () => openForm(l) }, T ? 'לתקן' : 'להזין פרטים'),
      T ? h('button', { type: 'button', class: 'btn sm primary', onclick: ev => { ev.currentTarget.disabled = true; saveLoan(data, l, { ...T, name: l.name }, 'התנאים אושרו', redraw).then(ok => { if (!ok) redraw(); }); } }, 'מאשר') : null));
}

function loanRow(l) {
  const cell = (label, v, sub) => h('div', { class: 'ln-c' }, h('span', { class: 'label' }, label), v, sub ? h('span', { class: 'small muted' }, sub) : null);
  const done = l.balance !== null && l.balance <= 0.5;
  return h('a', { class: 'ln-row', href: loanHref(l.id) },
    h('div', { class: 'ln-n' }, h('b', null, loanName(l)),
      h('div', { class: 'ln-chips' }, l.ref ? h('span', { class: 'small muted' }, `אסמכתא ${l.ref}`) : null, done ? chip('סולקה', 'up') : null,
        l.status === 'proposed' ? chip('תנאים לאישור', 'attn') : l.status === 'needs' ? chip('חסרים פרטים', 'attn') : null,
        l.check && l.check.matched < l.check.total ? chip('תשלום לא תואם', 'down') : null, l.check && l.check.missing ? chip('תשלום חסר בעו"ש', 'down') : null)),
    h('div', { class: 'ln-prog' }, h('div', { class: 'ln-bar' }, h('i', { style: { width: `${l.paidPct || 0}%` } })),
      h('span', { class: 'small muted' }, l.terms ? [num(pct(l.paidPct, { digits: 0, sign: false })), ' מהקרן הוחזרו'] : 'עוד לא ידוע')),
    cell('נשאר', num(ils0(l.balance)), l.principal ? ['מתוך ', num(ils0(l.principal))] : null),
    cell('בחודש', num(ils0(l.payment))),
    cell('ריבית', num(ratePct(l.rate)), l.terms ? (l.terms.rateType === 'prime' ? 'משתנה' : 'קבועה') : null),
    cell('מסתיימת', h('span', null, monthOf(l.end)), l.left ? `עוד ${span(l.left)}` : null));
}
