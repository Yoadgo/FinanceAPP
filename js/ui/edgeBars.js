/* ================================================================
   EDGE BARS — עמודות מימין ומשמאל לאפס: מה הזיז הכי הרבה, ובאיזה כיוון.
   משותף ל"מאיפה בא הפער" ול"ממה הרווח מורכב".
   T = topEdges(...) (engines/performanceView.js), סכומים בדולרים.
   extras = [{ label, value }] — שורות שאינן ניירות (דיבידנד, מס וריבית).
   ================================================================ */
import { h, num } from './dom.js';
import { usd, dirClass } from '../core/format.js';
import { stockHref } from '../core/routes.js';
import { symLogo } from './symLogo.js';

export function edgeBars(T, extras = []) {
  const max = Math.max(T.max, ...extras.map(x => Math.abs(x.value)));
  const bar = (label, v) => h('div', { class: 'gap-row' }, label,
    h('div', { class: 'gap-track', 'aria-hidden': 'true' }, h('i', { class: v > 0 ? 'up' : 'down', style: { width: `${max ? (Math.abs(v) / max) * 50 : 0}%`, [v > 0 ? 'left' : 'right']: '50%' } })),
    num(usd(v, { sign: true, digits: 0 }), dirClass(Math.round(v))));
  const line = s => bar(h('a', { class: 'sym', href: stockHref(s.symbol) }, symLogo(s.symbol, 'sm'), s.symbol), s.edge);
  return h('div', { class: 'gap-bars' }, T.up.map(line), T.up.length && T.down.length ? h('div', { class: 'gap-sep' }) : null, T.down.map(line),
    T.rest ? bar(h('span', null, T.rest.count === 1 ? 'עוד נייר אחד' : `עוד ${T.rest.count} ניירות`), T.rest.edge) : null,
    extras.map(x => bar(h('span', null, x.label), x.value)));
}
