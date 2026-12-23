/* ================================================================
   LOAN — כרטיס הלוואה. קישור ישיר: #/spend/loans/<id>.
   היתרה עד הסוף (עם קו "עם הקדמה"), הבדיקה מול מה שהבנק גבה, איך השתנתה
   הריבית, ולוח הסילוקין המלא בלחיצה.
   ================================================================ */
import { h, mount, num } from '../../ui/dom.js';
import { emptyState, kpi, note, chip, table } from '../../ui/components.js';
import { ils, day, pct } from '../../core/format.js';
import { hrefOf } from '../../core/routes.js';
import { loansView, balanceSeries, rateShock } from '../../engines/loans.js';
import { head, seg } from './common.js';
import { ils0, monthOf, ratePct, loanName, span, balanceChart, yearsPanel, simPanel, loanForm, saveLoan } from './loanParts.js';

const SRC = { bank: ['שולם', 'up'], calc: ['לפי הלוח', ''], missing: ['לא נמצא בעו"ש', 'down'], plan: ['צפוי', ''] };

export function draw(el, data, id) {
  const V = loansView(data.bank, data.loans), l = V.loans.find(x => x.id === id);
  const back = h('a', { class: 'btn sm', href: hrefOf('spend', 'loans') }, 'כל ההלוואות');
  if (!l) { mount(el, head('הלוואה', '', back), emptyState({ title: 'ההלוואה לא נמצאה', text: 'אולי הוסרה, או שהקישור ישן.' })); return; }
  const redraw = () => draw(el, data, id);
  const formBox = h('div', { class: 'ln-form' });
  const openForm = () => { mount(formBox, loanForm(data, l, redraw, () => formBox.replaceChildren())); formBox.scrollIntoView({ behavior: 'smooth', block: 'center' }); };
  const tools = h('div', { class: 'sp-tools' }, back, h('button', { type: 'button', class: 'btn sm', onclick: openForm }, 'פרטי ההלוואה'),
    l.anchor ? null : h('button', { type: 'button', class: 'btn sm ghost', onclick: () => saveLoan(data, l, { hidden: true }, 'ההלוואה הוסרה', () => { location.hash = hrefOf('spend', 'loans'); }) }, 'הסרה'));
  const title = head(loanName(l), l.ref ? `אסמכתא ${l.ref}` : 'הוזנה ידנית', tools);

  if (!l.terms) {
    mount(el, title,
      h('div', { class: 'strip' }, kpi({ label: 'נשאר להחזיר (קרן)', value: ils0(l.balance), asOf: V.asOf }), kpi({ label: 'התקבלה', value: day(l.start), size: 'sm' }), kpi({ label: 'תשלומים בעו"ש', value: String(l.pays.length), size: 'sm' })),
      loanForm(data, l, redraw, () => { location.hash = hrefOf('spend', 'loans'); }));
    return;
  }

  const T = l.terms, up = T.rateType === 'prime' ? rateShock(l, 0.5) : null;
  const strip = h('div', { class: 'strip ln-strip' },
    kpi({ label: 'נשאר להחזיר (קרן)', value: ils0(l.balance), asOf: V.asOf, ctx: `${pct(l.paidPct, { digits: 0, sign: false })} מתוך ${ils0(l.principal)} הוחזרו` }),
    kpi({ label: 'החזר חודשי', value: ils(l.payment, { digits: 2 }), ctx: l.viaSalary ? 'מנוכה מהשכר' : null }),
    kpi({ label: 'מסתיימת', value: monthOf(l.end), size: 'sm', ctx: l.left ? `עוד ${span(l.left)}` : 'סולקה' }),
    kpi({ label: `ריבית ${T.rateType === 'prime' ? 'משתנה' : 'קבועה'}`, value: ratePct(l.rate), size: 'sm', ctx: up ? `עלייה של 0.5% = עוד ${ils0(up)} בחודש` : null }),
    kpi({ label: 'עלות הריבית', value: ils0(l.interestPaid + l.interestLeft), size: 'sm', ctx: `${ils0(l.interestPaid)} שולמו · ${ils0(l.interestLeft)} צפויים` }));

  const chart = balanceChart(balanceSeries([l], V.asOf));
  let first = true;
  const sim = simPanel([l], rows => { if (first) { first = false; return; } chart.draw(rows && [{ time: V.asOf, value: l.balance }, ...rows]); });

  mount(el, title, strip,
    l.status === 'proposed' ? note(`התנאים חושבו מתוך ${l.check.total} תשלומים: ${ils0(T.principal)}, ${ratePct(T.rate)} בהתחלה, ${T.months} תשלומים. כדאי להשוות לאישור ההלוואה.`,
      { action: h('button', { type: 'button', class: 'btn sm primary', onclick: () => saveLoan(data, l, { ...T, name: l.name }, 'התנאים אושרו', redraw) }, 'מאשר') }) : null,
    formBox,
    h('section', { class: 'panel' }, h('div', { class: 'panel-h' }, h('h2', null, 'היתרה לאורך זמן'), h('span', { class: 'chart-note' }, 'קו מלא: מה שקרה · מקווקו: צפוי')), h('div', { class: 'panel-b' }, chart.el)),
    h('div', { class: 'grid cols-2 ln-two' }, sim, yearsPanel([l], V.asOf)),
    checkPanel(l, data, redraw),
    schedule(l));
}

/* הבדיקה שיכולה להגיד "לא" */
function checkPanel(l, data, redraw) {
  const c = l.check, rep = l.reported, interestRows = l.pays.some(p => p.notes.length);
  const line = (label, v, cls) => h('div', { class: 'kv' }, h('span', null, label), typeof v === 'string' ? h('span', { class: cls || '' }, v) : v);
  return h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h2', null, 'מול הבנק')),
    h('div', { class: 'panel-b' },
      c.total ? line('תשלומים שתואמים ללוח', chip(`${c.matched} מתוך ${c.total}`, c.matched === c.total ? 'up' : 'down')) : line('תשלומים בעו"ש', 'אין'),
      c.total ? line('ההפרש הגדול ביותר בתשלום', num(ils(c.maxGap, { digits: 2 }))) : null,
      c.missing ? line('תשלומים שלא נמצאו בעו"ש', chip(String(c.missing), 'down')) : null,
      rep ? line(`יתרה לפי הבנק ב-${day(rep.date)}`, h('span', null, num(ils(rep.balance, { digits: 0 })), ' ', chip(Math.abs(rep.gap) < 1 ? 'תואמת' : `פער ${ils(rep.gap, { digits: 0, sign: true })}`, Math.abs(rep.gap) < 1 ? 'up' : 'down')))
        : line('יתרה לפי הבנק', 'לא הוזנה. אפשר להוסיף ב"פרטי ההלוואה"', 'small muted'),
      l.rates.length > 1 ? h('div', null, h('div', { class: 'small muted' }, 'הריבית לאורך הדרך'), h('div', { class: 'ln-rates' }, l.rates.map(r => h('span', null, num(ratePct(r.rate)), h('span', { class: 'small muted' }, ` מ-${day(r.from)}`))))) : null,
      interestRows ? h('div', { class: 'ln-exp' }, h('span', null, 'שורות "ריבית על הלוואה" בעו"ש נספרות כ:'),
        seg([[true, 'הוצאה'], [false, 'חלק מההלוואה']], l.interestIsExpense, v => saveLoan(data, l, { ...(l.saved ? {} : { name: l.name }), interestIsExpense: v }, v ? 'הריבית נספרת כהוצאה' : 'הריבית לא נספרת כהוצאה', redraw), 'הריבית היא'),
        l.viaSalary ? h('p', { class: 'small muted' }, 'ההחזר מנוכה מהשכר, כלומר המשכורת שנכנסת כבר נמוכה יותר. "הוצאה" סופרת את השורות האלה פעם שנייה.') : null) : null));
}

function schedule(l) {
  const box = h('div', { class: 'panel-b flush' });
  const d = h('details', { class: 'panel ln-sched' }, h('summary', { class: 'panel-h' }, h('h2', null, `לוח הסילוקין · ${l.rows.length} תשלומים`), h('span', { class: 'chart-note' }, 'לחיצה פותחת')), box);
  d.addEventListener('toggle', () => {
    if (!d.open || box.childElementCount) return;
    mount(box, table({
      columns: [
        { key: 'k', label: '#', render: r => num(String(r.k), 'muted') },
        { key: 'date', label: 'תאריך', render: r => num(day(r.date)) },
        { key: 'pay', label: 'תשלום', num: true, render: r => num(ils(r.pay, { digits: 2 })) },
        { key: 'p', label: 'קרן', num: true, render: r => num(ils(r.principal, { digits: 2 })) },
        { key: 'i', label: 'ריבית', num: true, render: r => num(ils(r.interest, { digits: 2 })) },
        { key: 'b', label: 'נשאר', num: true, render: r => num(ils(r.balance, { digits: 0 })) },
        { key: 'rate', label: '%', num: true, render: r => num(ratePct(r.rate), 'muted') },
        { key: 's', label: 'מצב', render: r => (r.src === 'bank' && !r.match ? chip(`הלוח: ${ils(r.expected, { digits: 2 })}`, 'down') : chip(...SRC[r.src])) },
      ], rows: l.rows, rowKey: r => r.k,
    }));
  });
  return d;
}
