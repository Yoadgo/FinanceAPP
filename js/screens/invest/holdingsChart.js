/* ================================================================
   HOLDINGS CHART — הגרף של מסך האחזקות. מצומצם בכוונה (יועד, 22.12.2026):
   מתג שווי / רווח, שלושה טווחים, וזהו. ההשוואה ל-IVV ולניירות, הירידה
   מהשיא, התאריכים החופשיים ו"ממה מורכב השינוי" — ב"ביצועים מול מדד"
   (chartPanel.js).

     שווי — ניירות + מזומן, לפני החוב לברוקר, מול הכסף שהופקד. המזומן בפנים
            כדי שמכירה לא תיראה כמו נפילה (מלכודת 15).
     רווח — אחרי החוב, פחות ההפקדות. אחרת כסף שנלווה היה נראה כמו רווח.
   ================================================================ */
import { h, mount } from '../../ui/dom.js';
import { emptyState, errorState } from '../../ui/components.js';
import { timeChart, legend } from '../../ui/charts.js';

const RANGES = [['3M', '3 חודשים', 3], ['1Y', 'שנה', 12], ['ALL', 'הכול', 0]];
const VIEWS = [['value', 'שווי'], ['pnl', 'רווח']];
const VIEW_KEY = 'holdings-chart:view';
const readView = () => { try { return localStorage.getItem(VIEW_KEY) === 'pnl' ? 'pnl' : 'value'; } catch { return 'value'; } };
const saveView = v => { try { localStorage.setItem(VIEW_KEY, v); } catch { /* מצב פרטי — לא נזכר */ } };
let range = '1Y';                                     // נשמר כשמחליפים תיק

const kUsd = v => { const a = Math.abs(v), s = v < 0 ? '−' : ''; return a >= 1000 ? `${s}$${(a / 1000).toFixed(0)}K` : `${s}$${a.toFixed(0)}`; };

/* series = holdingsSeries(...) · error = למה הגרף לא חושב · hasPrices = יש היסטוריית מחירים */
export function holdingsChart({ series, error, hasPrices }) {
  const body = h('div', { class: 'panel-b fit' });
  if (error || !hasPrices) {
    mount(body, error ? errorState({ title: 'הגרף לא חושב', error })
      : emptyState({ title: 'אין עדיין היסטוריית מחירים', text: 'הגרף יופיע אחרי משיכת ההיסטוריה במסך המיגרציה.' }));
    return h('section', { class: 'panel' }, h('div', { class: 'panel-h' }, h('h2', null, 'שווי לאורך זמן')), body);
  }
  let view = readView(), chart = null;
  const seg = (label, items, cur, pick) => {
    const el = h('div', { class: 'seg', role: 'group', 'aria-label': label });
    items.forEach(([v, t]) => el.append(h('button', { type: 'button', 'aria-pressed': String(v === cur), onclick: e => {
      [...el.children].forEach(b => b.setAttribute('aria-pressed', String(b === e.currentTarget))); pick(v); draw(); } }, t)));
    return el;
  };
  const box = h('div', { class: 'chart', style: { height: '260px' } }), key = h('div');
  mount(body, key, box);

  async function draw() {
    const months = RANGES.find(r => r[0] === range)[2];
    const last = series.assets.length ? series.assets[series.assets.length - 1].time : '';
    let from = '';
    if (months && last) { const d = new Date(`${last}T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() - months); from = d.toISOString().slice(0, 10); }
    const cut = a => a.filter(p => p.time >= from);
    const lines = view === 'pnl'
      ? [{ name: 'רווח מההתחלה, אחרי החוב לברוקר', color: '--s-1', kind: 'area', data: cut(series.pnl) }]
      : [{ name: 'שווי התיק, כולל מזומן', color: '--s-1', kind: 'area', data: cut(series.assets) },
        { name: 'הכסף שהפקדת', color: '--s-2', kind: 'line', dashed: true, data: cut(series.invested) }];
    mount(key, legend(lines.map(l => ({ label: l.name, color: l.color, dashed: l.dashed }))));
    if (chart) { chart.remove(); chart = null; }
    try { chart = await timeChart(box, { series: lines, format: kUsd, wheel: false }); }
    catch (e) { mount(box, errorState({ title: 'הגרף לא נטען', error: e })); }
  }
  draw();
  return h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, seg('תצוגה', VIEWS, view, v => { view = v; saveView(v); }),
      h('div', { class: 'tools' }, seg('טווח', RANGES, range, v => { range = v; }))), body);
}
