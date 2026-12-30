/* ================================================================
   SAVING PANELS — כמה חסכנו, והחודש הקרוב. מוצגים ב"חיסכון" (save/saving.js).
   (יועד, 26.12.2026: אושר לפי דוגמה חיה.)

   כל המספרים: engines/savingsPicture.js. כאן רק תצוגה.
   "הוסף אילוץ": הוצאה נשמרת ב-settings/planned (גם התחזית רואה אותה),
   הכנסה והעברה לחיסכון ב-settings/monthPlan. ההחרגה בתיבת הסימון היא
   "מה אם" בלבד ולא נשמרת. הצפי נרשם ב-settings/savingsLog פעם אחת לכל
   תאריך נתונים, כדי להשוות אותו לתוצאה אחרי שהחודש נסגר.
   ================================================================ */
import { h, mount, num } from '../ui/dom.js';
import { explain } from '../ui/explain.js';
import { toast } from '../ui/toast.js';
import { ils } from '../core/format.js';
import * as P from '../engines/savingsPicture.js';
import { nextMonth, BANK_DAY, SAVE_DAY } from '../engines/month.js';
import { plannedItems } from '../engines/homeView.js';
import { setPlanned, setMonthPlan, logForecast } from './spend/data.js';
import { hrefOf } from '../core/routes.js';
import { MONTHS } from './spend/common.js';

const SHOWN = 6;
const PARTS = [['cash', 'hm-s1', 'מזומן לחיסכון'], ['study', 'hm-s2', 'קרן השתלמות'], ['principal', 'hm-s3', 'קרן ההלוואות']];
const GROUPS = [['done', 'k1', 'בפועל', 'נקלט מהקבצים'], ['known', 'k2', 'ידוע מראש', 'משכורות, תשלומים, הוראות קבע'], ['est', 'k3', 'אומדן', 'לפי ששת החודשים האחרונים']];
const ils0 = v => ils(v, { digits: 0 });
const signed = v => ils(v, { digits: 0, sign: true });
const nameOf = m => MONTHS[Number(m.slice(5, 7)) - 1];
const dm = iso => `${Number(iso.slice(8, 10))}.${Number(iso.slice(5, 7))}`;
const kIls = v => (Math.abs(v) >= 1000 ? `${v < 0 ? '−' : ''}₪${(Math.abs(v) / 1000).toFixed(1)}K` : ils0(v));
const newId = () => `p${Date.now().toString(36)}`;
const tone = v => (v < 0 ? 'down' : 'up');

/* מה שנשאר בין ציורים: לא נשמר במסד */
const ui = { all: false, month: null, off: new Set(), open: new Set(), buy: '' };

const calCards = spend => new Set(spend.expenses.filter(e => e.issuer === 'כאל' && !e.voided).map(e => String(e.card)));
const run = async (action, fail) => { try { await action(); } catch (e) { toast(`${fail}: ${e.message || e}`); } };

/* ── כמה חסכתם ── */
export function pastPanel({ D, eff, flows, loans }) {
  const V = P.pastView({ flows, eff, pots: D.pots, loans, bankTo: D.spend.bankTo, rows: D.spend.rows, today: D.today });
  const box = h('div', { class: 'panel-b hm-past' });
  const head = h('div', { class: 'panel-h' }, h('h2', null, 'כמה חסכתם'));
  const panel = h('section', { class: 'panel' }, head, box);
  if (!V.months.length) { mount(box, h('p', { class: 'small muted' }, 'עוד אין חודש שהסתיים בנתונים.')); return panel; }
  const log = (D.spend.savingsLog && D.spend.savingsLog.items) || {};
  const study = D.pots.filter(p => p.kind === 'study' && !p.voided);
  const studyTo = study.flatMap(p => (p.deposits || []).map(d => d.sal)).sort().pop() || '';

  const draw = () => {
    const list = ui.all ? V.months : V.months.slice(-SHOWN);
    const sel = list.find(m => m.month === ui.month) || list[list.length - 1];
    const top = Math.max(1, ...list.map(m => PARTS.reduce((a, [k]) => a + Math.max(0, m[k]), 0)));
    const chart = h('div', { class: 'hm-cols' }, list.map(m => {
      const up = PARTS.reduce((a, [k]) => a + Math.max(0, m[k]), 0);
      return h('button', {
        type: 'button', class: 'hm-col', 'aria-pressed': String(m === sel), 'aria-label': `${nameOf(m.month)}: חיסכון במזומן ${ils0(m.cash)}, ביחד ${ils0(m.total)}`,
        onclick: () => { ui.month = m.month; draw(); } },
        h('span', { class: `hm-cash num${m.cash < 0 ? ' down' : ''}` }, kIls(m.cash)),
        h('small', null, 'ביחד ', h('span', { class: 'num' }, kIls(m.total))),
        h('span', { class: 'hm-area' }, h('span', { class: 'hm-stack' }, [...PARTS].reverse().map(([k, c]) => (m[k] > 0 ? h('i', { class: c, style: { flexGrow: String(m[k]), flexBasis: '0' } }) : null)),
          h('i', { style: { flexGrow: String(Math.max(0, top - up)), flexBasis: '0', order: '-1', background: 'none' } }))),
        h('span', { class: 'hm-nm' }, nameOf(m.month), m.partial ? h('small', null, ' חלקי') : null));
    }));

    const full = list.filter(m => !m.partial);
    head.replaceChildren(h('h2', null, 'כמה חסכתם'), V.months.length > SHOWN
      ? h('button', { type: 'button', class: 'btn sm ghost', 'aria-pressed': String(ui.all), onclick: () => { ui.all = !ui.all; draw(); } }, ui.all ? 'להציג חצי שנה' : 'להציג הכול') : null);
    mount(box,
      h('div', { class: 'hm-hero' },
        h('div', { class: 'hm-main' }, h('small', null, V.from ? `מזומן שעבר לחיסכון, מאז ${nameOf(V.from)} ${V.from.slice(0, 4)}` : 'מזומן שעבר לחיסכון, עוד אין חודש מלא'), h('span', { class: `hm-v ${tone(V.cash)}` }, num(ils0(V.cash)))),
        h('div', { class: 'hm-sec' }, h('small', null, 'ביחד עם ההשתלמות וקרן ההלוואות'), num(ils0(V.total))),
        h('div', { class: 'hm-sec' }, h('small', null, `מזומן ב-${full.length} החודשים המלאים`), num(ils0(full.reduce((a, m) => a + m.cash, 0))))),
      V.skipped.length ? h('p', { class: 'small muted' }, 'לא נספר במצטבר, כי החודש חלקי: ',
        V.skipped.flatMap((m, i) => [i ? ' · ' : '', `${nameOf(m.month)}, מזומן `, num(signed(m.cash)), ' וביחד ', num(signed(m.total))])) : null,
      h('div', { class: 'hm-key hm-leg' }, h('b', null, `${nameOf(sel.month)} ${sel.month.slice(0, 4)}`),
        PARTS.map(([k, c, label]) => h('span', null, h('i', { class: c }), `${label} `, num(ils0(sel[k])),
          k === 'study' && study.length && sel.month > studyTo ? ' (עוד לא נקלטה)' : null)),
        h('span', null, 'ריבית ', num(ils0(sel.interest)), ', עלות ולא חיסכון')),
      chart,
      detail(sel, log),
      h('p', { class: 'small muted' }, 'לחיצה על חודש מסבירה אותו. השתלמות: ההפקדות שלכם ושל המעסיק. הלוואות: רק הקרן. הריבית היא עלות. תשלום ישיר לבית הוא לא חיסכון.',
        V.noTerms ? ` ${V.noTerms === 1 ? 'הלוואה אחת בלי פרטים לא נספרת.' : `${V.noTerms} הלוואות בלי פרטים לא נספרות.`}` : null));
    requestAnimationFrame(() => { chart.scrollLeft = chart.scrollWidth; });
  };
  draw();
  return panel;
}

function detail(m, log) {
  const row = (label, value, sub, cls) => h('div', { class: 'hm-line' }, h('span', null, label, sub ? h('span', { class: 'muted' }, ' · ', sub) : null), h('span', { class: `num${cls ? ` ${cls}` : ''}` }, value));
  const names = l => l.slice(0, 3).flatMap((x, i) => [i ? ', ' : '', `${x.label} `, num(ils0(x.v))]);
  const saved = Object.values(log).filter(x => x && x.month === m.month).sort((a, b) => a.asOf.localeCompare(b.asOf));
  return h('div', { class: 'hm-det' }, h('b', null, `${nameOf(m.month)}: הרכב החודש`, m.partial ? h('small', { class: 'muted' }, ' · עוד לא נקלט כולו') : null),
    row('נכנס', ils0(m.income), m.once ? ['כולל מתנות והחזרי ביטוח ', num(ils0(m.once))] : null),
    row('הוצאות', ils0(m.spend), m.odd.length ? ['מזה חריג: ', names(m.odd)] : 'ללא חריגים'),
    m.house ? row('תשלום ישיר לבית', ils0(m.house), 'לא חיסכון') : null,
    Math.abs(m.loanCash) >= 1 ? row('החזרי הלוואה מהחשבון', ils0(m.loanCash)) : null,
    m.other.map(x => row(`${x.label}, ${x.v > 0 ? 'לא הכנסה' : 'לא הוצאה'}`, signed(x.v))),
    row(h('b', null, m.cash < 0 ? 'נמשך מהחיסכון או מהתיק' : 'עבר לחיסכון במזומן'), h('b', null, ils0(Math.abs(m.cash)))),
    h('div', { class: 'hm-end' }, h('span', null, m.net < 0 ? 'הגיע מכסף שהיה קודם בחשבון (או ממינוס)' : 'נשאר בחשבון, ולא הועבר לחיסכון'), h('span', { class: 'num' }, ils0(Math.abs(m.net)))),
    m.fromBefore ? h('p', { class: 'small muted' }, m.fromBefore === 'all' ? 'כלומר ההעברה לחיסכון לא באה מההכנסות של החודש, אלא מכסף שכבר היה.' : 'כלומר רק חלק מההעברה לחיסכון בא מההכנסות של החודש.') : null,
    /* הפער מול הצפי הראשון שנשמר: הצפי האחרון כבר כמעט שווה לתוצאה */
    saved.length && !m.partial ? h('p', { class: 'small muted' }, 'הצפי ליתרה: ', saved.slice(0, 3).flatMap((x, i) => [i ? ' · ' : '', `ב-${dm(x.asOf)} `, num(signed(x.left))]),
      '. בפועל: ', num(signed(m.left + m.card)), '. פער מהצפי הראשון: ', num(ils0(Math.abs(m.left + m.card - saved[0].left)))) : null);
}

/* ── החודש הקרוב ── */
/* הצפי של החודש שרץ, אחד לכל המסכים (גם "עו"ש ותזרים") */
export function monthForecast({ spend, pots = [], eff, flows, loans, stations, today }) {
  const F = P.forecastMonth({ flows, eff, rows: spend.rows, pots, loans, stations, planned: spend.planned, extra: spend.monthPlan, bankTo: spend.bankTo, cal: calCards(spend), seen: P.creditSeen(spend.imports, P.currentMonth(today)), today });
  return { F, base: P.totals(F.items) };
}
function forecastOf({ D, eff, flows, loans, stations }) {
  const { spend, today } = D, { F, base } = monthForecast({ spend, pots: D.pots, eff, flows, loans, stations, today });
  /* רק כשיש כבר אשראי של החודש: צפי מקובץ אחד בלבד הוא חצי צפי */
  if (F.months && F.creditTo) logForecast(spend, `${F.month}_${F.asOf}`, { month: F.month, asOf: F.asOf, left: base.left, lo: base.lo, hi: base.hi, saved: base.saved }).catch(() => {});
  return { F, base };
}

/* ── בבית: שתי תמציות. הפירוט ב"חיסכון" ── */
const full = () => h('a', { class: 'small hm-more', href: hrefOf('save', 'saving') }, 'לפירוט');
const card = (title, ...body) => h('section', { class: 'panel' }, h('div', { class: 'panel-h' }, h('h2', null, title), full()), h('div', { class: 'panel-b hm-past' }, ...body));

export function pastSummary({ D, eff, flows, loans }) {
  const V = P.pastView({ flows, eff, pots: D.pots, loans, bankTo: D.spend.bankTo, rows: D.spend.rows, today: D.today });
  if (!V.months.length) return card('כמה חסכתם', h('p', { class: 'small muted' }, 'עוד אין חודש שהסתיים בנתונים.'));
  const list = V.months.slice(-SHOWN), top = Math.max(1, ...list.map(m => m.cash));
  return card('כמה חסכתם',
    h('div', { class: 'hm-hero' },
      h('div', { class: 'hm-main' }, h('small', null, V.from ? `מזומן לחיסכון מאז ${nameOf(V.from)}` : 'מזומן לחיסכון'), h('span', { class: `hm-v ${tone(V.cash)}` }, num(ils0(V.cash)))),
      h('div', { class: 'hm-sec' }, h('small', null, 'ביחד עם השתלמות והלוואות'), num(ils0(V.total)))),
    h('div', { class: 'hm-mini' }, list.map(m => h('span', null,
      h('b', { class: `num${m.cash < 0 ? ' down' : ''}` }, kIls(m.cash)),
      h('span', null, m.cash > 0 ? h('i', { class: 'hm-s1', style: { height: `${(m.cash / top) * 100}%` } }) : null),
      h('small', null, nameOf(m.month))))));
}

export function nextSummary(S) {
  const { F, base: c } = forecastOf(S);
  const line = (label, v) => h('div', { class: 'hm-line' }, h('span', null, label), h('b', { class: 'num' }, v));
  return card(`החודש הקרוב: ${nameOf(F.month)}`,
    h('div', { class: 'hm-hero' },
      h('div', { class: 'hm-main' }, h('small', null, 'צפוי להישאר בחשבון'), h('span', { class: `hm-v ${tone(c.left)}` }, num(signed(c.left))),
        F.months ? h('small', null, 'בין ', num(signed(c.lo)), ' ל-', num(signed(c.hi))) : null)),
    h('div', null, line('נכנס', ils0(c.income)), line('יוצא', ils0(c.done + c.known + c.est)), line('צפוי לחיסכון', ils0(c.saved))),
    h('p', { class: 'small muted' }, F.asOf ? `מעודכן ל-${dm(F.asOf)} · ` : '', `העדכון הבא ב-${dm(P.nextUpdate(S.D.today))}`));
}

export function nextPanel(S) {
  const { D, eff, flows, loans, redraw } = S, { spend, today } = D;
  const { F, base } = forecastOf(S), month = F.month;

  const box = h('div', { class: 'panel-b hm-next' });
  const canIn = h('input', { id: 'hm-buy', class: 'btn sm num', type: 'number', min: '0', step: '100', placeholder: 'כמה? ₪', value: ui.buy, 'aria-label': 'סכום ההוצאה' });
  const verdict = h('p', { class: 'small', 'aria-live': 'polite' });
  const top = h('div');

  const judge = () => {
    const v = Number(canIn.value); ui.buy = canIn.value;
    if (!(v > 0)) { verdict.className = 'small muted'; mount(verdict, 'כתבו סכום, ותראו מה נשאר אחריו.'); return; }
    const c = P.totals(F.items, ui.off), left = c.left - v, lo = c.lo - v;
    verdict.className = `small ${left < 0 ? 'down' : lo < 0 ? '' : 'up'}`;
    mount(verdict, h('b', null, !F.months ? 'אין עדיין אומדן להוצאות המשתנות' : lo >= 0 ? 'כן. גם בקצה הגבוה של האומדן, ההוצאות לא יעברו את ההכנסות' : left >= 0 ? 'אפשרי, אבל בקצה הגבוה של האומדן ההוצאות יעברו את ההכנסות' : 'לא מתוך ההכנסות של החודש'),
      '. צפוי להישאר בחשבון ', num(signed(left)), ', והחיסכון לא משתנה. ',
      h('button', { type: 'button', class: 'btn sm ghost', onclick: () => run(async () => { await setPlanned(spend, newId(), { month, label: 'ההוצאה שבדקתם', amount: v }); ui.buy = ''; ui.open.add('known'); redraw(); }, 'השמירה נכשלה') }, 'להוסיף לצפי'));
  };

  const drawTop = () => {
    const c = P.totals(F.items, ui.off), diff = c.left - base.left;
    const whole = Math.max(1, c.income, c.done + c.known + c.est + c.saved);
    const segs = [['k1', c.done, 'יצא בפועל'], ['k2', c.known, 'ידוע מראש'], ['k3', c.est, 'אומדן'], ['kS', c.saved, 'לחיסכון'], ['k4', c.left, 'נשאר בחשבון']];
    mount(top,
      h('div', { class: 'hm-hero' },
        h('div', null, h('small', null, `צפוי לעבור לחיסכון ב${nameOf(month)}`), h('span', { class: `hm-v ${tone(c.saved)}` }, num(ils0(c.saved))),
          h('small', null, 'עבר בפועל: ', num(ils0(c.savedDone))),
          F.study || F.principal ? h('small', null, 'ועוד השתלמות וקרן הלוואות ', num(ils0(F.study + F.principal)), ', ביחד ', num(ils0(c.saved + F.study + F.principal))) : null),
        h('div', null, h('small', null, 'יתרה צפויה בחשבון, אחרי הוצאות וחיסכון'), h('span', { class: `hm-v ${tone(c.left)}` }, num(signed(c.left))),
          F.months ? h('small', null, c.lo >= 100 ? ['מרווח להעברה נוספת: עד ', num(ils0(c.lo))] : 'אין כרגע מרווח להעברה נוספת') : null),
        h('div', { class: 'hm-sec' }, h('small', null, 'טווח היתרה'), F.months ? h('span', null, 'בין ', num(signed(c.lo)), ' ל-', num(signed(c.hi))) : h('span', { class: 'small muted' }, 'אין עדיין חודש שלם לאומדן'))),
      ui.off.size ? h('div', { class: 'hm-changed' }, h('span', null, `עם השינויים: יישאר ${diff >= 0 ? 'עוד' : 'פחות'} ${ils0(Math.abs(diff))}. בלעדיהם: לחיסכון ${ils0(base.saved)}, ובחשבון ${signed(base.left)}.`),
        h('button', { type: 'button', class: 'btn sm ghost', onclick: () => { ui.off.clear(); drawAll(); } }, 'איפוס')) : null,
      h('div', null,
        h('div', { class: 'hm-barhead small muted' }, h('span', null, `לאן הולכות ההכנסות של ${nameOf(month)}`), h('span', null, 'נכנס ', num(ils0(c.income)))),
        h('div', { class: 'hm-flow', role: 'img', 'aria-label': segs.map(([, v, t]) => `${t} ${ils0(v)}`).join(', ') }, segs.map(([k, v, t]) => h('i', { class: k, title: `${t} ${ils0(v)}`, style: { width: `${(Math.max(0, v) / whole) * 100}%` } }))),
        h('div', { class: 'hm-key' }, segs.map(([k, , t]) => h('span', null, h('i', { class: k }), t)))));
  };

  const act = (label, action, fail) => h('button', { type: 'button', class: 'btn sm ghost', onclick: () => run(action, fail) }, label);
  const persisted = x => (x.planned ? [setPlanned, spend.planned.items[x.id]] : [setMonthPlan, spend.monthPlan.items[x.id]]);
  const remove = x => act('להסיר', async () => {
    const [set] = persisted(x), before = await set(spend, x.id, null); redraw();
    toast(`הוסר: ${x.label}`, { onUndo: async () => { await set(spend, x.id, before); redraw(); } });
  }, 'ההסרה נכשלה');
  const postpone = x => act(`לדחות ל${nameOf(nextMonth(month))}`, async () => {
    const before = await setPlanned(spend, x.id, { ...spend.planned.items[x.id], month: nextMonth(month) }); redraw();
    toast(`נדחה ל${nameOf(nextMonth(month))}: ${x.label}`, { onUndo: async () => { await setPlanned(spend, x.id, before); redraw(); } });
  }, 'הדחייה נכשלה');

  const item = x => {
    const off = ui.off.has(x.id);
    const check = x.group === 'done' ? h('span') : h('input', { type: 'checkbox', checked: !off, 'aria-label': `לכלול את ${x.label}`, onchange: () => { if (off) ui.off.delete(x.id); else ui.off.add(x.id); drawAll(); } });
    const out = x.dir === 'out';
    return h('div', { class: `hm-it${off ? ' off' : ''}` }, check, h('span', null, x.label, h('small', null, x.sub)),
      num(signed(out && x.v ? -x.v : x.v), x.dir === 'in' ? 'up' : ''),
      h('span', { class: 'hm-acts' }, x.planned ? [postpone(x), remove(x)] : x.extra ? remove(x) : null));
  };

  const drawGroups = () => GROUPS.map(([g, k, title, sub]) => {
    const list = F.items.filter(x => x.group === g), on = list.filter(x => !ui.off.has(x.id));
    const of = dir => on.filter(x => x.dir === dir).reduce((a, x) => a + x.v, 0), inc = of('in'), out = of('out'), sv = of('save');
    const later = g === 'known' ? plannedItems(spend.planned).filter(x => x.month > month) : [];
    const d = h('details', { class: 'hm-group', open: ui.open.has(g) },
      h('summary', null, h('i', { class: k }), h('span', null, h('b', null, title), ' ', h('small', null, sub)),
        h('span', null, inc ? [h('small', null, 'נכנס '), num(ils0(inc), 'up')] : null),
        h('span', null, h('small', null, 'יוצא '), num(ils0(out)), sv ? [h('small', null, ' לחיסכון '), num(ils0(sv))] : null)),
      h('div', { class: 'hm-rows' }, list.length ? list.map(item) : h('p', { class: 'small muted' }, 'אין כאן עדיין כלום.'),
        later.length ? h('details', { class: 'fold' }, h('summary', null, `בחודשים הבאים (${later.length})`),
          later.map(x => h('div', { class: 'hm-line' }, h('span', null, x.label, h('small', null, nameOf(x.month))), h('span', null, num(signed(-x.amount)), ' ', remove({ id: x.id, label: x.label, planned: true }))))) : null));
    d.addEventListener('toggle', () => { if (d.open) ui.open.add(g); else ui.open.delete(g); });
    return d;
  });

  const groups = h('div', { class: 'hm-groups' });
  const drawAll = () => { drawTop(); mount(groups, drawGroups()); judge(); };

  /* הוסף אילוץ */
  const kind = h('select', { class: 'btn sm', 'aria-label': 'סוג' }, h('option', { value: 'out' }, 'הוצאה'), h('option', { value: 'in' }, 'הכנסה'), h('option', { value: 'save' }, 'העברה לחיסכון'));
  const label = h('input', { class: 'btn sm', type: 'text', placeholder: 'על מה', 'aria-label': 'על מה', maxlength: '60' });
  const amount = h('input', { class: 'btn sm num', type: 'number', min: '0', step: '50', placeholder: 'סכום ₪', 'aria-label': 'סכום בשקלים' });
  const months = [month]; while (months.length < 12) months.push(nextMonth(months[months.length - 1]));
  const when = h('select', { class: 'btn sm', 'aria-label': 'חודש' }, months.map(m => h('option', { value: m }, nameOf(m))));
  const add = h('form', { class: 'hm-add' }, h('b', null, 'הוסף אילוץ:'), kind, label, amount, when, h('button', { class: 'btn sm', type: 'submit' }, 'הוספה'));
  add.addEventListener('submit', e => {
    e.preventDefault();
    const v = Number(amount.value), text = label.value.trim(), m = when.value, k = kind.value;
    if (!text || !(v > 0)) { (text ? amount : label).focus(); return; }
    run(async () => {
      if (k === 'out') await setPlanned(spend, newId(), { month: m, label: text, amount: v });
      else await setMonthPlan(spend, newId(), { month: m, kind: k, label: text, amount: v });
      ui.open.add('known'); redraw();
    }, 'השמירה נכשלה');
  });

  const logged = Object.values((spend.savingsLog && spend.savingsLog.items) || {}).filter(x => x && x.month === month && x.asOf !== F.asOf).sort((a, b) => a.asOf.localeCompare(b.asOf)).slice(-3);
  const trend = F.asOf ? h('p', { class: 'small muted' }, 'הצפי ליתרה לאורך החודש: ',
    [...logged, { asOf: F.asOf, left: base.left }].flatMap((x, i) => [i ? ' · ' : '', `ב-${dm(x.asOf)} `, num(signed(x.left))]), '. בסגירת החודש יוצג הפער מול התוצאה בפועל.') : null;

  const canForm = h('form', { class: 'hm-can' }, h('label', { for: 'hm-buy' }, h('b', null, 'אפשר להרשות הוצאה החודש?')), canIn);
  canForm.addEventListener('submit', e => e.preventDefault());
  canIn.addEventListener('input', judge);

  mount(box, top, groups, add, trend);
  drawAll();

  return h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h2', null, `החודש הקרוב: ${nameOf(month)}`, help(D, { eff, flows, loans }, F)),
      h('span', { class: 'chart-note' }, F.asOf ? `מעודכן ל-${dm(F.asOf)} · ` : '', `העדכון הבא ב-${dm(P.nextUpdate(today))}`)),
    box, h('div', { class: 'hm-canbox' }, canForm, verdict));
}

/* "?" — איך מחושב, ובדיקה לאחור של אותה שיטה. */
function help({ spend, today }, { eff, flows, loans }, F) {
  const m = F.month, B = P.backtest({ eff, rows: spend.rows, oneOff: spend.oneOff, loans, cal: calCards(spend), past: P.pastView({ flows, eff, loans, bankTo: spend.bankTo, rows: spend.rows, today }) });
  return explain('איך מחושב',
    `${nameOf(m)} = קניות האשראי של ${nameOf(m)}, והחשבון מ-${BANK_DAY + 1} ב${nameOf(m)} עד ${BANK_DAY} ב${nameOf(nextMonth(m))} (העברה לחיסכון עד ה-${SAVE_DAY}).`,
    'בפועל: מה שנקלט מהקבצים. ידוע מראש: משכורות, תשלומים, מנויים, הוראות קבע, העברה קבועה לחיסכון והוצאות שהוספתם.',
    `אומדן: ההוצאות המשתנות. מה שהוצא בכל אחד מ-${F.months || 6} החודשים המלאים האחרונים אחרי אותה נקודה בחודש; הממוצע הוא הצפי, והחודש הנמוך והגבוה הם הטווח.`,
    'כשנקלט קובץ, האומדן קטן בהתאם: לכל כרטיס נשאר רק מה שאחרי הקובץ האחרון שלו, ואחרי שהחיוב נסגר לא נשאר כלום. הוצאה מתוכננת שכבר ירדה באותו סכום לא נספרת שוב.',
    'מרווח להעברה נוספת: הקצה הנמוך של טווח היתרה.',
    B.error === null ? '' : `בדיקה לאחור: חישוב מחדש של הצפי ב-23 ב-${B.list.length} חודשים שנסגרו (החל מ${nameOf(B.list[0].month)}) טעה בממוצע ב-${ils0(B.error)} ביתרה (בלי תשלומים לבית).`);
}

