/* ================================================================
   PERFORMANCE CHART — התיק מול IVV באחוזים, לאורך זמן.
   (יועד, 23.12.2026.) מתג תשואה / ירידה מהשיא, שלושה טווחים, והשם בקצה
   הקו במקום מקרא. "+ השוואה" נשאר: עד 3 ניירות על אותו ציר.

     תשואה של התיק = TWR (engines/drawdown.js): הפקדות ומשיכות לא נספרות.
     הירידה נמדדת מהשיא של כל ההיסטוריה, לא מתחילת הטווח.
   ================================================================ */
import { h, mount } from '../../ui/dom.js';
import { emptyState, errorState } from '../../ui/components.js';
import { timeChart } from '../../ui/charts.js';
import { readout, stopScrub } from '../../ui/scrub.js';
import { comparePicker } from '../../ui/comparePicker.js';
import { pct, dirClass } from '../../core/format.js';
import { growth, diff, indexAt } from '../../engines/measure.js';
import { pnlDrawdown } from '../../engines/drawdown.js';
import { compareSymbols } from '../../engines/compare.js';
import { returnLines, rangeStart } from '../../engines/performanceView.js';
import { BENCHMARK } from '../../config.js';

const VIEWS = [['ret', 'תשואה'], ['dd', 'ירידה מהשיא']];
const RANGES = [['3M', '3 חודשים'], ['YTD', 'השנה'], ['ALL', 'הכול']];
let view = 'ret', range = 'YTD';                      // נשמר כשמחליפים תיק

/* S = investSeries(...) · deposits = depositsUsd(...) · error = למה לא חושב */
export function performanceChart({ S, deposits, history, error }) {
  const body = h('div', { class: 'panel-b fit' });
  const panel = tools => h('section', { class: 'panel' }, h('div', { class: 'panel-h' }, h('h2', null, 'תשואה לאורך זמן'), tools), body);
  if (error || !S || !S.days.length) {
    mount(body, error ? errorState({ title: 'הגרף לא חושב', error }) : emptyState({ title: 'אין נתונים לגרף' }));
    return panel(null);
  }
  const points = pnlDrawdown({ value: S.value, invested: S.invested, deposits });
  const last = S.days[S.days.length - 1];
  const box = h('div', { class: 'chart', style: { height: '290px' } });
  const key = h('div');
  let chart = null, seq = 0;

  const seg = (label, items, cur, pick) => {
    const el = h('div', { class: 'seg', role: 'group', 'aria-label': label });
    items.forEach(([v, t]) => el.append(h('button', { type: 'button', 'aria-pressed': String(v === cur), onclick: ev => {
      [...el.children].forEach(b => b.setAttribute('aria-pressed', String(b === ev.currentTarget))); pick(v); draw(); } }, t)));
    return el;
  };
  const picker = comparePicker({ key: 'performance', symbols: compareSymbols(history, { exclude: [BENCHMARK] }), onChange: () => draw() });
  mount(body, key, box);

  async function draw() {
    const mine = ++seq, cmp = picker.selected();
    const syms = [BENCHMARK, ...cmp.map(c => c.sym)];
    const L = returnLines(points, Object.fromEntries(syms.map(s => [s, history[s] || []])), rangeStart(range, last), last);
    if (chart) { stopScrub(box); chart.remove(); chart = null; }
    if (!L.portfolio) { key.replaceChildren(); mount(box, emptyState({ title: 'אין נתונים בטווח הזה' })); return; }
    box.replaceChildren();
    const lines = [];
    if (L.others[BENCHMARK]) lines.push({ title: BENCHMARK, color: '--s-2', kind: 'line', data: L.others[BENCHMARK][view] });
    cmp.forEach(c => { if (L.others[c.sym]) lines.push({ title: c.sym, color: c.color, kind: 'line', data: L.others[c.sym][view] }); });
    lines.unshift({ title: 'התיק', color: '--s-1', kind: 'line', data: L.portfolio[view] });
    /* גרירה בעכבר: התשואה בין שני הימים. בירידה מהשיא: בכמה נקודות האחוז היא השתנתה */
    const between = view === 'ret' ? growth : diff;
    const read = w => readout(key, lines.map(l => {
      const i = w ? indexAt(l.data, w.time) : l.data.length - 1, v = !w || !w.from ? (l.data[i] ? l.data[i].value : null) : between(l.data, indexAt(l.data, w.from), i);
      return { label: l.title, color: l.color, text: pct(v), cls: dirClass(v) };
    }), w);
    read(null);
    try {
      const made = await timeChart(box, { series: lines, format: v => pct(v), wheel: false, onScrub: read });
      if (mine !== seq) made.remove(); else chart = made;   // נלחץ כפתור אחר בינתיים
    } catch (e) { mount(box, errorState({ title: 'הגרף לא נטען', error: e })); }
  }
  draw();
  return panel(h('div', { class: 'tools' }, picker.el, seg('תצוגה', VIEWS, view, v => { view = v; }), seg('טווח', RANGES, range, v => { range = v; })));
}
