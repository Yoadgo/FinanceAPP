/* ================================================================
   STACK BARS — עמודה לכל שנה, מחולקת לחלקים (קרן וריבית). SVG שלנו.
   ריחוף או לחיצה על שנה קוראים ל-onHover(key | null).
   items: [{ key, label, parts: [מספרים, מלמטה למעלה] }] · colors: טוקן לכל חלק
   ================================================================ */
import { h } from './dom.js';

const NS = 'http://www.w3.org/2000/svg';
const s = (tag, attrs, ...kids) => {
  const el = document.createElementNS(NS, tag);
  Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
  el.append(...kids);
  return el;
};
const H = 230, TOP = 10, BOTTOM = 24, AXIS = 46;

export function stackBars({ items, colors, format, label, onHover }) {
  const plot = h('div', { class: 'stack-plot' });
  const max = Math.max(1, ...items.map(i => i.parts.reduce((a, v) => a + v, 0)));
  const raw = max / 4, pow = 10 ** Math.floor(Math.log10(raw)), m = raw / pow, st = (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * pow;
  const top = Math.ceil(max / st - 1e-9) * st, y = v => TOP + ((top - v) * (H - TOP - BOTTOM)) / top;
  const ticks = Array.from({ length: Math.round(top / st) + 1 }, (_, i) => i * st);
  const text = (t, attrs) => { const el = s('text', attrs); el.textContent = t; return el; };

  let drawn = 0;
  function draw(W) {
    if (W < 20 || W === drawn) return;
    drawn = W;
    const slot = W / items.length, B = Math.min(40, slot * 0.62), every = Math.ceil(40 / slot);
    const svg = s('svg', { width: W, height: H, role: 'img', 'aria-label': label },
      ...ticks.map(t => s('line', { x1: 0, x2: W, y1: y(t), y2: y(t), class: t ? 'grid' : 'zero' })));
    items.forEach((it, i) => {
      const x = i * slot + (slot - B) / 2, g = s('g', { class: 'slot' }, s('rect', { class: 'hit', x: i * slot, y: 0, width: slot, height: H }));
      let at = 0;
      it.parts.forEach((v, j) => {
        if (v <= 0) return;
        const y0 = y(at), y1 = y(at + v), gap = at > 0 ? 2 : 0;
        g.append(s('rect', { x: x.toFixed(1), width: B.toFixed(1), y: y1.toFixed(1), height: Math.max(1, y0 - y1 - gap).toFixed(1), rx: 2, style: `fill: var(${colors[j]})` }));
        at += v;
      });
      if (i % every === 0) g.append(text(it.label, { x: i * slot + slot / 2, y: H - 6, 'text-anchor': 'middle' }));
      g.addEventListener('pointerenter', () => onHover(it.key));
      g.addEventListener('click', () => onHover(it.key));
      svg.append(g);
    });
    svg.addEventListener('pointerleave', () => onHover(null));
    plot.replaceChildren(svg);
  }
  const axis = s('svg', { class: 'axis', width: AXIS, height: H, 'aria-hidden': 'true' },
    ...ticks.map(t => text(format(t), { x: AXIS - 6, y: y(t) + 4, 'text-anchor': 'end', direction: 'ltr' })));
  new ResizeObserver(e => draw(Math.floor(e[0].contentRect.width))).observe(plot);
  return h('div', { class: 'stack' }, axis, plot);
}
