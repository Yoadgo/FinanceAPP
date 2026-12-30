/* ================================================================
   LOAN PARTS — מה שמשותף למסך ההלוואות ולכרטיס הלוואה: שם, גרף היתרה,
   קרן מול ריבית, סימולטור ההקדמה, וטופס התנאים. החישוב: engines/loans.js.
   ================================================================ */
import { h, mount, num } from '../../ui/dom.js';
import { errorState } from '../../ui/components.js';
import { timeChart, legend } from '../../ui/charts.js';
import { stackBars } from '../../ui/stackBars.js';
import { toast } from '../../ui/toast.js';
import { ils, day } from '../../core/format.js';
import { simulate, byYear, balanceAt, totalAt } from '../../engines/loans.js';
import { setLoan } from './data.js';
import { monthName } from './common.js';

export const ils0 = v => ils(v, { digits: 0 });
export const short = v => (Math.abs(v) >= 1000 ? `₪${(v / 1000).toFixed(v % 1000 ? 1 : 0)}K` : `₪${Math.round(v)}`);
export const monthOf = iso => (iso ? monthName(iso.slice(0, 7)) : '—');
export const ratePct = r => (r === null || r === undefined ? '—' : `${Number(r.toFixed(2))}%`);
export const loanName = l => l.name || (l.principal ? `הלוואה ${ils0(l.principal)} · ${monthOf(l.start)}` : `הלוואה ${l.ref}`);
/* "3 שנים ו-4 חודשים" */
export function span(months) {
  const y = Math.floor(months / 12), m = months % 12;
  const Y = y === 1 ? 'שנה' : y === 2 ? 'שנתיים' : `${y} שנים`, M = m === 1 ? 'חודש' : m === 2 ? 'חודשיים' : `${m} חודשים`;
  return y && m ? `${Y} ו${m <= 2 ? '' : '-'}${M}` : y ? Y : M;
}

/* ── היתרה לאורך זמן: קו מלא = קרה, מקווקו = צפוי ──
   lines (balanceLines) — קו דק לכל הלוואה מתחת לקו הכולל. השמות והיתרות
   בשורה שמעל הגרף, ולא בקצה הקו: כל ההלוואות נגמרות באפס, והתוויות היו
   נערמות. מעבר עם העכבר מחליף את היתרות ליום שעליו עומדים. */
const LINE_COLORS = ['--cmp-3', '--s-3', '--cmp-1', '--muted'];
const groupName = g => (g.loans.length === 1 || g.loans.some(l => l.name) ? g.loans.map(loanName).join(' + ')
  : `${g.loans.length} הלוואות של ${ils0(g.loans[0].principal)} · ${monthOf(g.loans[0].start)}`);
export function balanceChart(series, lines = [], asOf = null) {
  const box = h('div', { class: 'chart', style: { height: '280px' } });
  const colorOf = i => LINE_COLORS[Math.min(i, LINE_COLORS.length - 1)];
  const key = lines.length ? h('div', { class: 'ln-key' }) : null;
  const say = time => {
    const on = time || asOf, all = lines.flatMap(g => g.loans);
    const item = (color, name, v, cls, sub) => h('span', { class: cls }, h('i', { style: { background: `var(${color})` } }), name, ' ', num(ils0(v)), sub ? h('small', null, ` ${sub}`) : null);
    mount(key, h('span', { class: 'when' }, day(on)),
      item('--s-1', 'סך הכול', totalAt(all, on), 'all'),
      lines.map((g, i) => item(colorOf(i), groupName(g), balanceAt(g.loans[0], on), null, g.loans.length > 1 ? 'כל אחת' : null)));
  };
  if (key) say(null);
  let chart = null, seq = 0;
  async function draw(sim) {
    const mine = ++seq;
    const soft = lines.flatMap((g, i) => [{ data: g.past }, { data: g.plan, dashed: true }].map(s => ({ ...s, color: colorOf(i), kind: 'line', soft: true })));
    const main = [{ title: 'צפוי', color: '--s-1', kind: 'line', dashed: true, data: series.plan }];
    if (sim) main.push({ title: 'עם הקדמה', color: '--cmp-2', kind: 'line', data: sim });
    if (series.past.length) main.push({ name: 'יתרה', title: '', color: '--s-1', kind: 'area', data: series.past });
    try {
      const made = await timeChart(box, { series: [...soft, ...main].filter(l => l.data.length), format: short, wheel: false, zero: true, onHover: key ? say : null });
      if (mine !== seq) { made.remove(); return; }
      if (chart) chart.remove();
      chart = made;
    } catch (e) { mount(box, errorState({ title: 'הגרף לא נטען', error: e })); }
  }
  draw(null);
  return { el: key ? h('div', null, key, box) : box, draw };
}

/* ── קרן מול ריבית לפי שנה ── */
export function yearsPanel(loans, asOf) {
  const Y = byYear(loans);
  if (!Y.length) return null;
  const say = h('div', { class: 'pnl-readout small' });
  const cur = asOf.slice(0, 4);
  const show = key => {
    const y = Y.find(x => x.year === key) || Y.find(x => x.year === cur) || Y[0];
    mount(say, h('b', null, y.year), h('span', null, 'קרן ', num(ils0(y.principal))), h('span', null, 'ריבית ', num(ils0(y.interest))), h('span', null, 'ביחד ', num(ils0(y.principal + y.interest))));
  };
  show(null);
  return h('section', { class: 'panel ln-years' },
    h('div', { class: 'panel-h' }, h('h2', null, 'קרן מול ריבית, לפי שנה'), legend([{ label: 'קרן', color: '--s-1' }, { label: 'ריבית', color: '--s-3' }])),
    h('div', { class: 'panel-b fit' }, say,
      stackBars({ items: Y.map(y => ({ key: y.year, label: y.year, name: y.year, total: y.principal + y.interest, parts: y })), order: ['principal', 'interest'],
        color: k => (k === 'principal' ? 'var(--s-1)' : 'var(--s-3)'), format: v => short(Math.round(v / 100) * 100), onPick: show, onHover: show, label: 'קרן וריבית לפי שנה', from: 'start', tip: { name: k => (k === 'principal' ? 'קרן' : 'ריבית'), format: ils0, total: 'ביחד' } }),
      h('p', { class: 'small muted sb-note' }, 'קרן מקטינה את החוב. ריבית היא העלות. מה שעוד לא שולם מחושב לפי הריבית של היום.')));
}

/* ── מה קורה אם מקדימים ── onChange(rows | null) — לקו בגרף */
export function simPanel(loans, onChange) {
  const open = loans.filter(l => l.left).sort((a, b) => b.rate - a.rate);
  if (!open.length) return null;
  let cur = open[0], monthly = 0, once = 0;
  const out = h('div', { class: 'ln-sim-out', 'aria-live': 'polite' });
  const slider = (label, max, step, set) => {
    const val = num(ils0(0)), inp = h('input', { type: 'range', min: 0, max, step, value: 0, 'aria-label': label });
    inp.addEventListener('input', () => { val.textContent = ils0(Number(inp.value)); set(Number(inp.value)); calc(); });
    return h('label', { class: 'ln-slide' }, h('span', { class: 'kv' }, h('span', null, label), val), inp);
  };
  const sliders = h('div', { class: 'ln-slides' });
  const build = () => {
    monthly = 0; once = 0;
    mount(sliders,
      slider('תוספת לכל חודש', Math.max(1000, Math.ceil((cur.payment * 2) / 500) * 500), 50, v => { monthly = v; }),
      slider('סכום חד-פעמי עכשיו', Math.floor(cur.balance / 500) * 500, 500, v => { once = v; }));
    calc();
  };
  function calc() {
    const S = simulate(cur, { monthly, once }), on = monthly > 0 || once > 0;
    mount(out,
      h('div', null, h('span', { class: 'small muted' }, 'מסתיימת'), h('b', null, S.end ? monthOf(S.end) : 'עכשיו'), h('span', { class: 'small' }, on && S.sooner ? `${span(S.sooner)} קודם` : 'לפי הלוח הקיים')),
      h('div', null, h('span', { class: 'small muted' }, 'ריבית שנחסכת'), h('b', null, num(on ? ils0(S.saved) : '—')), h('span', { class: 'small' }, 'מתוך ', num(ils0(cur.interestLeft)))));
    if (onChange) onChange(on ? S.rows : null);
  }
  const pick = open.length > 1 ? h('select', { class: 'btn sm', 'aria-label': 'הלוואה' }, open.map(l => h('option', { value: l.id }, `${loanName(l)} · ${ratePct(l.rate)}`))) : null;
  if (pick) pick.addEventListener('change', () => { cur = open.find(l => l.id === pick.value); build(); });
  build();
  return h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h2', null, 'מה קורה אם מקדימים תשלום'), pick),
    h('div', { class: 'panel-b' }, sliders, out,
      h('p', { class: 'small muted' }, 'ההחזר החודשי נשאר, והתקופה מתקצרת. לא כולל עמלת פירעון מוקדם: צריך לבדוק אותה מול הבנק.')));
}

/* ── שמירה ── */
export async function saveLoan(data, l, fields, msg, redraw) {
  const entry = { ...(l && l.saved ? l.saved : {}), anchor: l ? l.anchor || null : null, ...fields };
  const id = l ? l.id : `m${Date.now().toString(36)}`;
  try {
    const before = await setLoan(data, id, entry);
    toast(msg, { onUndo: async () => { try { await setLoan(data, id, before); redraw(); } catch (e) { toast(`הביטול נכשל: ${e.message || e}`); } } });
    redraw(id);
    return true;
  } catch (e) { toast(`השמירה נכשלה: ${e.message || e}`); return false; }
}

const METHODS = [['spitzer', 'תשלום חודשי קבוע (שפיצר)'], ['equal', 'קרן שווה כל חודש'], ['bullet', 'ריבית בלבד, הקרן בסוף']];
const TYPES = [['fixed', 'קבועה'], ['prime', 'משתנה (צמודה לפריים)']];

/* טופס התנאים. l = null → הלוואה חדשה שלא נמצאת בעו"ש */
export function loanForm(data, l, redraw, onClose) {
  const T = (l && l.terms) || { principal: l && l.principal, start: l && l.start, rateType: 'fixed', method: 'spitzer' };
  const rep = (l && l.saved && l.saved.reported) || {};
  const inp = (type, value, attrs = {}) => h('input', { type, value: value ?? '', ...attrs });
  const sel = (items, v) => h('select', { class: 'btn' }, items.map(([k, t]) => h('option', { value: k, selected: k === v ? true : null }, t)));
  const I = {
    name: inp('text', l && l.name, { placeholder: 'למשל: רכב, שיפוץ, השקעה' }), principal: inp('number', T.principal, { min: 0, step: 'any' }),
    rate: inp('number', T.rate, { min: 0, step: '0.01', placeholder: '5.25' }), months: inp('number', T.months, { min: 1, step: 1, placeholder: '60' }),
    start: inp('date', T.start), first: inp('date', T.first), rateType: sel(TYPES, T.rateType), method: sel(METHODS, T.method),
    repBal: inp('number', rep.balance, { min: 0, step: 'any', placeholder: 'לא חובה' }), repDate: inp('date', rep.date),
  };
  const f = (label, el) => h('label', { class: 'small' }, label, el);
  const save = h('button', { type: 'button', class: 'btn sm primary' }, 'שמירה');
  save.addEventListener('click', async () => {
    const n = x => (x.value === '' ? null : Number(x.value));
    const t = { principal: n(I.principal), rate: n(I.rate), months: n(I.months), start: I.start.value, first: I.first.value };
    const miss = [['סכום ההלוואה', t.principal > 0], ['ריבית', t.rate !== null && t.rate >= 0], ['מספר תשלומים', Number.isInteger(t.months) && t.months > 0 && t.months <= 480], ['תאריך קבלה', t.start], ['תשלום ראשון', t.first && t.first >= t.start]].filter(x => !x[1]).map(x => x[0]);
    if (miss.length) { toast(`חסר או לא תקין: ${miss.join(', ')}`); return; }
    if ((n(I.repBal) === null) !== !I.repDate.value) { toast('יתרה לפי הבנק: צריך גם סכום וגם תאריך'); return; }
    save.disabled = true;
    const ok = await saveLoan(data, l, { ...t, name: I.name.value.trim(), rateType: I.rateType.value, method: I.method.value,
      reported: I.repDate.value ? { balance: n(I.repBal), date: I.repDate.value } : null }, 'ההלוואה נשמרה', redraw);
    if (!ok) save.disabled = false;
  });
  return h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h2', null, l ? `פרטי ההלוואה · ${loanName(l)}` : 'הלוואה חדשה'), h('div', { class: 'tools' }, h('button', { type: 'button', class: 'btn sm ghost', onclick: onClose }, 'סגירה'), save)),
    h('div', { class: 'panel-b' },
      h('div', { class: 'grid cols-4' }, f('שם', I.name), f('סכום ההלוואה (₪)', I.principal), f('ריבית שנתית בהתחלה (%)', I.rate), f('סוג הריבית', I.rateType),
        f('מספר תשלומים (חודשים)', I.months), f('התקבלה בתאריך', I.start), f('תשלום ראשון', I.first), f('שיטת ההחזר', I.method),
        f('יתרה לפי הבנק (₪)', I.repBal), f('נכון לתאריך', I.repDate)),
      h('p', { class: 'small muted' }, 'הפרטים נמצאים באישור ההלוואה או באתר הבנק. יתרה לפי הבנק משמשת לבדיקה: אם היא שונה מהחישוב, המסך מראה את הפער.')));
}
