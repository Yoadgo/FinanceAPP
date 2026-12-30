/* ================================================================
   PERIOD BARS — עמודה לכל תקופה, ולידה עמודה דקה לכל נייר להשוואה.
   SVG שלנו: ב-Lightweight Charts עמודות של שתי סדרות יושבות זו על זו.

   · התיק ירוק/אדום לפי הכיוון; ההשוואה בצבע אחד, בשליש מהעובי (יועד,
     23.12.2026).
   · יותר מדי תקופות לרוחב → הגרף נגלל לצד, ונפתח על החדשות. ציר
     המספרים נשאר במקום.
   · לחיצה על תקופה בוחרת אותה; ריחוף מציג את הערכים שלה (onHover).
   ================================================================ */
import { h } from './dom.js';
import { showTip, hideTip } from './tip.js';
import { switched } from './motion.js';

const NS = 'http://www.w3.org/2000/svg';
const s = (tag, attrs, ...kids) => {
  const el = document.createElementNS(NS, tag);
  Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
  el.append(...kids);
  return el;
};
const AXIS = 46, MIN_SLOT = 9, READ = 34;

/* קפיצות עגולות לציר: 1, 2, 5, 10, 20… */
function step(range, n = 5) {
  const raw = range / n, pow = 10 ** Math.floor(Math.log10(raw)), m = raw / pow;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * pow;
}

/* items: [{ key, label, value, others: [value|null] }] · colors: צבע לכל השוואה
   format(v) לציר · selected = key | null · scrollTo = מיקום הגלילה (null = החדשות) · onPick(key), לא חובה · valueText(v) = הסכום כתוב על העמודה · tip = { names: [ראשי, ...השוואות], format(v) } לכרטיס הריחוף · read: false = אין מתחת שורת קריאה · onHover(key | null) */
export function periodBars({ items, colors = [], format, selected = null, onPick, onHover = () => {}, label, scrollTo = null, valueText = null, read = true, tip = null }) {
  const scroll = h('div', { class: 'pb-scroll' });
  const root = h('div', { class: ['pb', selected && 'picked', !onPick && 'still', switched() && 'grow'].filter(Boolean).join(' ') }, scroll);
  /* הצמיחה קורית פעם אחת; ציור מחדש בשינוי גודל לא חוזר עליה */
  if (root.classList.contains('grow')) setTimeout(() => root.classList.remove('grow'), 800);
  const TOP = valueText ? 22 : 10, BOTTOM = valueText ? 40 : 26;
  const vals = items.flatMap(i => [i.value, ...i.others]).filter(v => v !== null);
  let hi = Math.max(0, ...vals), lo = Math.min(0, ...vals);
  if (hi === lo) hi = 1;
  const st = step(hi - lo);
  hi = Math.ceil(hi / st - 1e-9) * st; lo = Math.floor(lo / st + 1e-9) * st;
  /* הגובה: 270, ובתוך חלק שגובהו נקבע מהחלון (.fit) — כל מה שיש, פחות שורת הקריאה */
  let H = 270;
  const y = v => TOP + ((hi - v) * (H - TOP - BOTTOM)) / (hi - lo);
  const ticks = [];
  for (let i = Math.round(lo / st); i <= Math.round(hi / st); i++) ticks.push(i * st);

  let drawn = 0;
  function draw(width) {
    const host = root.closest('.fit'), fixed = host && getComputedStyle(host).containerType === 'size';
    const height = fixed ? Math.max(90, Math.floor(host.clientHeight - 32 - (read ? READ : 0))) : 270;
    if (width < 20 || (width === drawn && height === H)) return;
    H = height; drawAxis();
    const first = !drawn, kept = drawn ? scroll.scrollLeft / Math.max(1, scroll.scrollWidth - scroll.clientWidth) : 1;
    drawn = width;
    /* מקום בקצה, שהתווית האחרונה לא תיחתך כשהעמודות צפופות */
    const pad = width / items.length < 52 ? 20 : 0;
    const slot = Math.max(MIN_SLOT, (width - pad) / items.length), W = Math.max(width, slot * items.length + pad), k = colors.length;
    /* עמודה + k עמודות של שליש עם רווח קטן, בתוך 78% מהמקום */
    const gap = slot > 24 ? 2 : 0.5;
    const B = Math.min(34, (slot * 0.78 - gap * k) / (1 + k / 3)), thin = B / 3, group = B + k * (gap + thin);
    const every = Math.ceil(52 / slot);
    const rect = (v, x, w, attrs) => s('rect', { 'data-bar': '', 'transform-origin': `0 ${y(0)}`, x: x.toFixed(2), width: w.toFixed(2), y: Math.min(y(v), y(0)).toFixed(2), height: Math.max(1, Math.abs(y(v) - y(0))).toFixed(2), ...attrs });
    const svg = s('svg', { width: W, height: H, role: 'img', 'aria-label': label },
      ...ticks.map(t => s('line', { x1: 0, x2: W, y1: y(t), y2: y(t), class: Math.abs(t) < st / 2 ? 'zero' : 'grid' })));
    items.forEach((it, i) => {
      const x0 = i * slot, x = x0 + (slot - group) / 2;
      const g = s('g', { class: `slot ${it.key === selected ? 'on' : ''}`.trim(), 'data-key': it.key }, s('rect', { class: 'hit', x: x0, y: 0, width: slot, height: H }));
      if (it.value !== null) g.append(rect(it.value, x, B, { class: it.value >= 0 ? 'up' : 'down' }));
      it.others.forEach((v, j) => { if (v !== null) g.append(rect(v, x + B + gap + j * (thin + gap), thin, { style: `fill: var(${colors[j]})` })); });
      if (valueText && it.value !== null && slot > 40) {
        const t = s('text', { class: 'val', x: x + B / 2, y: (it.value >= 0 ? y(it.value) - 5 : y(it.value) + 14).toFixed(1), 'text-anchor': 'middle', direction: 'ltr' }); t.textContent = valueText(it.value); g.append(t);
      }
      if ((items.length - 1 - i) % every === 0 && x0 + slot / 2 > 14) {
        const t = s('text', { x: x0 + slot / 2, y: H - 6, 'text-anchor': 'middle' }); t.textContent = it.label; g.append(t);
      }
      if (onPick) g.addEventListener('click', () => onPick(it.key));
      g.addEventListener('pointerenter', () => onHover(it.key));
      if (tip) g.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') showTip(e.clientX, e.clientY, it.label, [it.value, ...it.others].map((v, j) => ({
        color: j ? colors[j - 1] : v === null ? '' : v >= 0 ? '--up' : '--down', label: tip.names[j], text: v === null ? '—' : tip.format(v) }))); });
      svg.append(g);
    });
    svg.addEventListener('pointerleave', () => { onHover(null); hideTip(); });
    scroll.replaceChildren(svg);
    scroll.scrollLeft = first && scrollTo !== null ? scrollTo : kept * (scroll.scrollWidth - scroll.clientWidth);
  }
  const axis = s('svg', { class: 'axis', width: AXIS, 'aria-hidden': 'true' });
  function drawAxis() {
    axis.setAttribute('height', H);
    axis.replaceChildren(...ticks.map(t => {
      const el = s('text', { x: AXIS - 6, y: y(t) + 4, 'text-anchor': 'end', direction: 'ltr' }); el.textContent = format(t); return el; }));
  }
  root.append(axis);
  const ro = new ResizeObserver(() => draw(Math.floor(scroll.getBoundingClientRect().width)));
  ro.observe(scroll);
  requestAnimationFrame(() => { const host = root.closest('.fit'); if (host) ro.observe(host); });
  return root;
}
