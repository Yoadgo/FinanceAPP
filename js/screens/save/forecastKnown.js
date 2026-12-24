/* ================================================================
   "ידוע מראש" במסך התחזית: שינוי קבוע, תשלומים, הלוואות והוצאות
   מתוכננות. עובדות שנכנסות לכל התרחישים, גם לבסיס.
   החישוב: engines/forecastKnown.js ו-forecastView.js. כאן רק תצוגה ושמירה.
   ================================================================ */
import { h, num } from '../../ui/dom.js';
import { table, emptyState } from '../../ui/components.js';
import { toast } from '../../ui/toast.js';
import { explain } from '../../ui/explain.js';
import { hrefOf } from '../../core/routes.js';
import { ils } from '../../core/format.js';
import { MONTHS } from '../spend/common.js';
import * as V from '../../engines/forecastView.js';
import { setKnown, setScenario } from './forecastData.js';

const ils0 = v => ils(v, { digits: 0 });
const signed = v => ils(v, { digits: 0, sign: true });
const dir = v => (v > 0 ? 'up' : v < 0 ? 'down' : '');
export const monthName = m => `${MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
const isMonth = v => /^\d{4}-\d{2}$/.test(v);
export const loanName = l => l.name || (l.end ? `הלוואה עד ${monthName(l.end)}` : 'הלוואה');

/* מה שמוקלד בטופס נשאר גם אחרי ציור מחדש: כך מוסיפים כמה תשלומים ברצף */
const form = { kind: 'step', label: '', dirStep: '1' };
const need = { goal: null, month: null };

const attempt = (redraw, job, undo) => async () => {
  try { const before = await job(); redraw(); if (undo) toast(undo.text, { onUndo: async () => { await undo.back(before); redraw(); } }); }
  catch (e) { toast(`השמירה נכשלה: ${e.message || e}`); }
};

export function knownBody({ D, ctx, redraw }) {
  const K = ctx.known, A = K.all, write = (path, value) => setKnown(D.fc, path, value);
  const remove = x => h('button', { class: 'btn sm ghost', type: 'button', 'aria-label': `הסרה: ${x.label || 'ללא תיאור'}`,
    onclick: attempt(redraw, () => write(`items.${x.id}`, null), { text: `הוסר: ${x.label || 'ללא תיאור'}`, back: b => write(`items.${x.id}`, b) }) }, '×');
  const line = (name, sub, value, action) => h('div', { class: 'fc-ev' }, h('span', null, name, sub ? h('small', { class: 'muted' }, sub) : null), value, action);
  const flip = (id, off, label) => { const i = h('input', { type: 'checkbox', checked: off ? null : true, 'aria-label': `לכלול בתחזית: ${label}` }); i.addEventListener('change', attempt(redraw, () => write(`off.${id}`, i.checked ? null : true))); return i; };

  const home = A.house && (A.house.pays.length || A.house.steps.length) ? line(h('a', { href: hrefOf('save', 'house') }, 'הדירה'), [A.house.pays.length === 1 ? 'תשלום אחד' : `${A.house.pays.length} תשלומים`, A.house.steps.length ? ', משכנתה' : null, A.house.steps.some(s => s.amount > 0) ? ' ושכר דירה' : null], num(ils0(-A.house.pays.reduce((a, p) => a + p.amount, 0)), A.houseOff ? 'muted' : 'down'), flip('house', A.houseOff, 'הדירה')) : null;
  const steps = K.steps.filter(s => !s.house).map(s => line(s.label || 'שינוי קבוע', `מ${monthName(s.from)}${s.to ? ` עד ${monthName(s.to)}` : ' והלאה'}`, h('span', null, num(signed(s.amount), dir(s.amount)), h('small', { class: 'muted' }, 'בחודש')), remove(s)));
  const pays = K.pays.filter(p => !p.house).map(p => line(p.label || 'תשלום', monthName(p.month), num(ils0(-p.amount), 'down'), remove(p)));
  const loans = A.loans.map(l => {
    const now = l.inAvg - l.payment, sub = !l.payment ? 'נגמרה, וההחזר שלה עוד בתוך הממוצע' : [`מתפנה אחרי ${monthName(l.end)}`, Math.abs(now) >= 1 ? [`. עד אז `, num(signed(now)), ' מול הממוצע'] : null, l.proposed ? '. התנאים מחכים לאישור' : null];
    return line(loanName(l), sub, h('span', null, num(signed(l.payment || l.inAvg), l.off ? 'muted' : 'up'), h('small', { class: 'muted' }, 'בחודש')), flip(l.id, l.off, loanName(l)));
  });
  const planSum = A.planned.reduce((a, p) => a + p.amount, 0);
  const planned = A.planned.length ? line(A.planned.length === 1 ? A.planned[0].label || 'הוצאה מתוכננת' : `${A.planned.length} הוצאות מתוכננות`,
    A.planned.length === 1 ? monthName(A.planned[0].month) : A.planned.map(p => p.label).filter(Boolean).join(', '), num(ils0(-planSum), A.plannedOff ? 'muted' : 'down'), flip('planned', A.plannedOff, 'הוצאות מתוכננות')) : null;

  const kind = h('select', { class: 'btn sm', 'aria-label': 'סוג' }, [['step', 'שינוי קבוע'], ['pay', 'תשלום']].map(([v, l]) => h('option', { value: v, selected: form.kind === v ? true : null }, l)));
  kind.addEventListener('change', () => { form.kind = kind.value; redraw(); });
  const isStep = form.kind === 'step', first = V.addMonths(ctx.start, 1), last = V.addMonths(ctx.start, V.MAX_YEARS * 12);
  const month = (value, label) => h('input', { type: 'month', class: 'btn sm', min: first, max: last, value, 'aria-label': label, title: label });
  const from = month(form.month && form.month >= first ? form.month : first, isStep ? 'מחודש' : 'בחודש'), to = month('', 'עד חודש, לא חובה');
  const way = h('select', { class: 'btn sm', 'aria-label': 'כיוון' }, h('option', { value: '1', selected: form.dirStep === '1' ? true : null }, 'נכנס יותר'), h('option', { value: '-1', selected: form.dirStep === '-1' ? true : null }, 'יוצא יותר'));
  const amount = h('input', { type: 'number', step: '100', min: '0', placeholder: isStep ? 'סכום בחודש' : 'סכום', 'aria-label': 'סכום בשקלים' });
  const label = h('input', { type: 'text', maxlength: '30', value: isStep ? '' : form.label, placeholder: isStep ? 'למשל: עליית שכר' : 'למשל: הבית', 'aria-label': 'תיאור' });
  const add = async () => {
    const a = Math.abs(Number(amount.value) || 0), text = label.value.trim();
    if (!a || !isMonth(from.value)) { toast('חסר סכום או חודש'); return; }
    if (from.value < first || from.value > last) { toast(`החודש צריך להיות מ${monthName(first)} ועד ${monthName(last)}`); return; }
    if (isStep && to.value && to.value < from.value) { toast('חודש הסיום לפני חודש ההתחלה'); return; }
    const entry = isStep ? { kind: 'step', from: from.value, to: to.value || null, amount: a * Number(way.value), label: text } : { kind: 'pay', month: from.value, amount: a, label: text };
    if (isStep) form.dirStep = way.value; else { form.label = text; form.month = from.value; }
    await attempt(redraw, () => write(`items.k${Date.now().toString(36)}`, entry))();
  };
  const cash = h('input', { type: 'number', step: '1000', min: '0', value: String(K.cash || 0), 'aria-label': 'כסף שכבר בצד, בשקלים' });
  cash.addEventListener('change', attempt(redraw, () => write('cash', Math.max(0, Number(cash.value) || 0))));
  const group = (title, help, ...rows) => h('div', { class: 'fc-events' }, h('small', null, title, help || null), ...rows);

  return h('div', { class: 'panel-b fc-edit' },
    h('div', { class: 'fc-events' },
      h('div', { class: `fc-new known ${isStep ? '' : 'pay'}`.trim() }, kind, isStep ? way : null, amount, label, from, isStep ? to : null, h('button', { class: 'btn sm', type: 'button', onclick: add }, 'הוספה')),
      isStep ? h('small', null, 'החודש השני הוא חודש הסיום. בלי תאריך סיום השינוי נשאר לתמיד.') : null),
    steps.length ? group('שינויים קבועים', null, ...steps) : null,
    pays.length ? group('תשלומים', null, ...pays) : null,
    group('כבר ידוע לאפליקציה', explain('כבר ידוע לאפליקציה',
      'הלוואות: כשהלוואה נגמרת, ההחזר שלה מתפנה לחיסכון. החיסכון הממוצע נמדד על חודשי העבר, ולא תמיד ההחזר היה בכולם, ולכן עד הסיום יש תיקון קטן.',
      'הדירה: התחנות שעוד לא שולמו, יתרת העלויות, החזר המשכנתה ושכר הדירה, מתוך מסך "הדירה". מה שהמשכנתה מממנת לא יורד מהכסף הנזיל.', 'הוצאות מתוכננות: מה שנרשם בבית. בתרחיש "ממשיכים כמו היום" הממוצע כבר כולל הוצאות חד-פעמיות, ולכן נספר רק מה שמעל הממוצע.', 'הורדת הסימון מוציאה את השורה מהתחזית בלבד.'),
      home, ...loans, planned,
      A.missing ? h('small', null, A.missing === 1 ? 'הלוואה אחת לא בפנים: ' : `${A.missing} הלוואות לא בפנים: `, h('a', { href: hrefOf('spend', 'loans') }, 'חסרים תנאים')) : null,
      !home && !loans.length && !planned && !A.missing ? h('small', null, 'אין כרגע הלוואות פעילות או הוצאות מתוכננות.') : null),
    h('label', { class: 'fc-target small' }, 'כסף שכבר בצד היום ', explain('כסף שכבר בצד', 'החיסכון בתחזית מתחיל מ-0. אם יש כסף בעו"ש או בפיקדון שמיועד לתשלומים, מזינים אותו כאן, והוא מצטרף לחיסכון מהיום ומקבל אותה תשואה.'), cash));
}

/* ── לוח התשלומים: האם יש מספיק בכל תשלום ── */
export function paymentsBody({ ctx, sel, portOn }) {
  const K = ctx.known;
  if (!K.pays.length || !sel.levels) return h('div', { class: 'panel-b' }, emptyState({ title: 'אין עדיין תשלומים', text: 'מוסיפים ב"ידוע מראש": סוג "תשלום", סכום וחודש. כאן יופיע לכל תשלום אם יש מספיק כסף נזיל, ומאיפה הוא יורד.' }));
  const rows = V.paymentCheck(sel, K), extra = V.requiredForPayments(sel.sc, ctx, K), missing = rows.some(r => r.missing);
  const status = r => {
    if (r.outside) return h('span', { class: 'muted' }, 'החודש או קודם');
    if (r.missing) return h('span', { class: 'fc-warn' }, 'חסר ', num(ils0(r.missing)));
    const from = [r.funds > 0.5 ? ['מהקופות ', num(ils0(r.funds))] : null, r.portfolio > 0.5 ? ['מהתיק ', num(ils0(r.portfolio))] : null].filter(Boolean);
    return from.length ? h('span', null, from.map((x, i) => [i ? ' · ' : '', x])) : 'מהחיסכון';
  };
  return [h('div', { class: 'panel-b flush' }, table({ columns: [
    { key: 'month', label: 'חודש', render: r => h('span', { class: 'fc-pay' }, monthName(r.month), r.label ? h('small', { class: 'muted' }, r.label) : null) },
    { key: 'amount', label: 'סכום', num: true, render: r => num(ils0(r.amount)) },
    { key: 'status', label: 'מאיפה', render: status },
    { key: 'left', label: 'נשאר אחריו', num: true, render: r => (r.outside ? '' : num(ils0(r.left), r.left < 0 ? 'down' : '')) },
  ], rows, rowKey: r => r.id })),
  h('p', { class: 'small fc-line' }, 'סך התשלומים ', num(ils0(rows.reduce((a, r) => a + r.amount, 0))), '. ',
    missing && extra ? ['כדי שלא יחסר, צריך לחסוך עוד ', h('b', null, num(ils0(Math.ceil(extra)))), ' בחודש.', portOn ? null : ' תיק ההשקעות לא נכלל כרגע.'] : missing ? 'גם חיסכון גדול יותר לא יספיק עד אז.' : `לפי "${sel.sc.name}" יש מספיק בכל תשלום.`)];
}

/* ── כמה צריך לחסוך כדי להגיע לסכום בתאריך ── */
export function requiredBody({ ctx, sel, target, D, redraw, select }) {
  const month = need.month || V.addMonths(ctx.start, 60), goal = need.goal || target;
  const g = h('input', { type: 'number', step: '10000', min: '0', value: String(goal) }), m = h('input', { type: 'month', class: 'btn sm', min: V.addMonths(ctx.start, 1), max: V.addMonths(ctx.start, V.MAX_YEARS * 12), value: month });
  g.addEventListener('change', () => { need.goal = Number(g.value) || null; redraw(); });
  m.addEventListener('change', () => { need.month = isMonth(m.value) ? m.value : null; redraw(); });
  const R = sel.levels ? V.requiredMonthly(sel.sc, ctx, { goal, month }) : null;
  const save = attempt(redraw, async () => {
    const id = `sc-${Date.now().toString(36)}`, { id: _, builtIn, ...sc } = sel.sc, up = Math.ceil(R.extra);
    await setScenario(D.fc, id, { ...sc, name: `יעד ל${monthName(month)}`, at: new Date().toISOString(), delta: Number(sc.delta) || 0, amount: Number(sc.amount) || 0, ...(sc.base === 'fixed' ? { amount: (Number(sc.amount) || 0) + up } : { delta: (Number(sc.delta) || 0) + up }) });
    select(id);
  });
  return h('div', { class: 'panel-b fc-edit' },
    h('div', { class: 'fc-grid' }, h('label', { class: 'fc-f' }, h('small', null, 'רוצים להגיע לסכום, בשקלים'), g), h('label', { class: 'fc-f' }, h('small', null, 'עד חודש'), m)),
    !R ? h('p', { class: 'small muted' }, sel.levels ? 'צריך סכום, וחודש שבין החודש הבא לעוד 20 שנה.' : 'יופיע אחרי שיהיה תרחיש שאפשר לחשב.')
      : R.monthly <= 0 ? h('p', null, 'מגיעים לסכום הזה גם בלי לחסוך בכל חודש.')
      : [h('div', { class: 'fc-need' }, num(ils0(R.monthly)), h('small', null, `לחסוך בחודש, ${R.months} חודשים`)),
        h('p', { class: 'small' }, R.extra > 0.5 ? [num(ils0(R.extra)), ` יותר מבתרחיש "${sel.sc.name}".`] : [`בתרחיש "${sel.sc.name}" נחסך יותר מזה, ב-`, num(ils0(-R.extra)), ' בחודש.'], ` כמו שהוא, הוא מגיע ל-`, num(ils0(R.reached)), '.'),
        h('p', { class: 'small muted' }, `באותה תשואה כמו הקו בגרף, כולל ${ctx.funds.length ? 'הקופות ו' : ''}מה שידוע מראש. בשקלים של היום.`),
        h('button', { class: 'btn sm fc-add', type: 'button', onclick: save }, 'לשמור כתרחיש')]);
}
