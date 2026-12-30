/* ================================================================
   SVG — עוזרים קטנים לגרפים שלנו. טקסט נכנס כ-textContent בלבד.
   ================================================================ */
import { h } from './dom.js';
import { switched } from './motion.js';

const NS = 'http://www.w3.org/2000/svg';
export function s(tag, attrs, ...kids) {
  const el = document.createElementNS(NS, tag);
  Object.entries(attrs || {}).forEach(([k, v]) => { if (v !== null && v !== undefined) el.setAttribute(k, v); });
  el.append(...kids.flat(Infinity).filter(k => k !== null && k !== undefined && k !== false));
  return el;
}

/* קפיצות עגולות לציר בין a ל-b, עד n */
export function ticks(a, b, n) {
  const r = (b - a) || 1, m = 10 ** Math.floor(Math.log10(r / n)), k = ([1, 2, 2.5, 5, 10].find(x => r / (m * x) <= n) || 10) * m, out = [];
  for (let v = Math.ceil(a / k) * k; v <= b + 1e-9; v += k) out.push(Math.abs(v) < 1e-9 ? 0 : v);
  return out;
}

/* קנייה = משולש מלא שמצביע למעלה, מכירה = חלול שמצביע למטה. הקודקוד במחיר. */
export function tri(x, y, r, buy, attrs) {
  return s('path', { d: `M${x.toFixed(1)} ${y.toFixed(1)}l${-r} ${buy ? r * 1.7 : -r * 1.7}h${2 * r}z`, fill: buy ? 'var(--fg)' : 'var(--card)', stroke: buy ? 'var(--card)' : 'var(--fg)', 'stroke-width': buy ? 1 : 1.6, ...attrs });
}

/* תיבת גרף: מציירת מחדש כשהגודל משתנה. draw(width, height) מחזיר svg. */
export function plot(draw, cls = '') {
  const tip = h('div', { class: 'sc-tip', hidden: true }), el = h('div', { class: `sc-plot ${cls}`.trim(), dir: 'ltr' }, tip);
  const paint = () => {
    const W = el.clientWidth, H = el.clientHeight;
    if (W < 60 || H < 40) return;
    const old = el.querySelector('svg'), next = draw(W, H);
    if (old) old.replaceWith(next); else el.prepend(next);
  };
  new ResizeObserver(paint).observe(el);
  if (switched()) { el.classList.add('reveal'); setTimeout(() => el.classList.remove('reveal'), 800); }
  /* רמז על עמודה: הטקסט יושב ב-data-tip */
  el.addEventListener('pointermove', e => {
    const t = e.target.closest('[data-tip]');
    tip.hidden = !t;
    if (!t) return;
    tip.textContent = t.getAttribute('data-tip');
    const r = el.getBoundingClientRect();
    tip.style.left = `${Math.max(4, Math.min(r.width - tip.offsetWidth - 4, e.clientX - r.left + 12))}px`;
    tip.style.top = `${Math.max(2, e.clientY - r.top - 38)}px`;
  });
  el.addEventListener('pointerleave', () => { tip.hidden = true; });
  return { el, paint };
}

/* עמודה לכל פריט, עם ציר בצד. body(item, מרכז, רוחב, y) מחזיר סימנים;
   tip(item) = הרמז; onPick(item) = לחיצה, לא חובה. */
export function itemBars({ items, lo, hi, format, name, tip, body, isOn = () => false, onPick = null, label }) {
  const m = (hi - lo) * 0.07 || 1;
  return plot((W, H) => {
    const L = 8, R = 50, T = 10, B = 20, dx = Math.min(64, (W - L - R) / items.length), off = L + (W - L - R - dx * items.length) / 2;
    const a = lo < 0 ? lo - m : lo, b = hi > 0 ? hi + m : hi, y = v => H - B - ((v - a) / (b - a || 1)) * (H - B - T);
    const svg = s('svg', { width: W, height: H, role: 'img', 'aria-label': label });
    ticks(a, b, 4).forEach(v => svg.append(s('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: v === 0 ? 'zero' : 'grid' }), s('text', { x: W - R + 6, y: y(v) + 4 }, format(v))));
    let last = -99;
    items.forEach((it, i) => {
      const cx = off + (i + 0.5) * dx, w = Math.min(18, dx * 0.55), on = isOn(it), t = name(it), tx = Math.max(cx, t.length * 3.6 + 2);
      if (on) svg.append(s('rect', { x: cx - w / 2 - 5, y: 4, width: w + 10, height: H - 8, rx: 6, fill: 'var(--accent-soft)' }));
      svg.append(...[body(it, cx, w, y)].flat());
      if (tx - last > t.length * 7 + 4 || on) { svg.append(s('text', { x: tx, y: H - 5, 'text-anchor': 'middle', class: on ? 'on' : null }, t)); last = tx; }
      const hit = s('rect', { x: cx - dx / 2, y: 0, width: dx, height: H, fill: 'transparent', 'data-tip': tip(it), class: onPick ? 'hit' : null });
      if (onPick) hit.addEventListener('click', () => onPick(it));
      svg.append(hit);
    });
    return svg;
  }).el;
}
