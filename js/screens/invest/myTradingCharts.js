/* ================================================================
   "המסחר שלי", לשונית הגרפים: חמשת הגרפים מתחקיר 2026.
   SVG שלנו. כל המספרים מגיעים מ-engines/myTrading.js; כאן רק ציור.
   ================================================================ */
import { h } from '../../ui/dom.js';
import { plot, s, ticks } from '../../ui/svg.js';
import { explain } from '../../ui/explain.js';
import { usd, day, pct } from '../../core/format.js';
import { BENCHMARK } from '../../config.js';
import { TOP } from '../../engines/myTrading.js';

const money = v => usd(v, { sign: true, digits: 0 });
const axis = v => (Math.abs(v) >= 1000 ? `${v < 0 ? '−' : ''}$${+(Math.abs(v) / 1000).toFixed(1)}K` : usd(v, { digits: 0 }));
const dm = d => `${+d.slice(8)}.${+d.slice(5, 7)}`;
const tone = v => (v > 0 ? 'var(--up)' : 'var(--down)');
const L = 50, R = 10, T = 12, B = 20;

/* ציר y עם קווי רשת; מחזיר את הפונקציה y */
function yAxis(svg, W, H, lo, hi, format = axis) {
  if (hi === lo) hi = lo + 1;
  const list = ticks(lo, hi, H < 170 ? 3 : 5);
  const a = Math.min(lo, list[0]), b = Math.max(hi, list[list.length - 1]), y = v => T + ((b - v) / (b - a)) * (H - T - B);
  list.forEach(v => svg.append(s('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: v === 0 ? 'zero' : 'grid' }), s('text', { x: L - 6, y: y(v) + 4, 'text-anchor': 'end' }, format(v))));
  return y;
}
const frame = (W, H, label) => s('svg', { width: W, height: H, role: 'img', 'aria-label': label });
const key = (color, text) => h('span', null, h('i', { style: { background: color } }), text);
function panel(cls, title, info, chart, foot, note) {
  return h('section', { class: `panel ${cls}` }, h('div', { class: 'panel-h' }, h('h2', null, title, ' ', explain(title, ...info)), note ? h('span', { class: 'chart-note' }, note) : null),
    h('div', { class: 'panel-b fit' }, h('div', { class: 'mt-fit' }, chart, h('div', { class: 'pb-read' }, foot))));
}

/* ── 1. רווח מצטבר מול המדד ── */
function curve(A) {
  const C = A.curve, known = C.length && C[0].bench !== null, last = C[C.length - 1];
  const chart = plot((W, H) => {
    const svg = frame(W, H, 'רווח מצטבר מול המדד');
    const vals = C.flatMap(c => [c.pnl, known ? c.bench : 0]), y = yAxis(svg, W, H, Math.min(0, ...vals), Math.max(0, ...vals));
    const t0 = Date.parse(C[0].date), span = Date.parse(last.date) - t0 || 1, x = d => L + ((Date.parse(d) - t0) / span) * (W - L - R);
    const line = f => C.map((c, i) => `${i ? 'L' : 'M'}${x(c.date).toFixed(1)} ${y(f(c)).toFixed(1)}`).join('');
    const area = `${line(c => c.pnl)}L${x(last.date).toFixed(1)} ${y(0)}L${x(C[0].date).toFixed(1)} ${y(0)}Z`;
    /* המילוי ירוק מעל האפס ואדום מתחתיו */
    [['mt-up', 0, y(0), 'var(--up)'], ['mt-dn', y(0), H, 'var(--down)']].forEach(([id, a, b, color]) => svg.append(
      s('clipPath', { id }, s('rect', { x: 0, y: a, width: W, height: Math.max(0, b - a) })), s('path', { d: area, fill: color, opacity: 0.18, 'clip-path': `url(#${id})` })));
    if (known) svg.append(s('path', { d: line(c => c.bench), fill: 'none', stroke: 'var(--s-3)', 'stroke-width': 2 }));
    svg.append(s('path', { d: line(c => c.pnl), fill: 'none', stroke: 'var(--s-1)', 'stroke-width': 2.5, 'stroke-linejoin': 'round' }));
    svg.append(s('circle', { cx: x(last.date), cy: y(last.pnl), r: 4, fill: 'var(--s-1)' }));
    /* שם לכל חודש */
    let edge = -99;
    C.forEach((c, i) => { const px = x(c.date); if ((!i || c.date.slice(0, 7) !== C[i - 1].date.slice(0, 7)) && px - edge > 34 && px < W - 20) { svg.append(s('text', { x: px, y: H - 5 }, `${+c.date.slice(5, 7)}/${c.date.slice(2, 4)}`)); edge = px; } });
    C.forEach((c, i) => {
      const a = i ? (x(C[i - 1].date) + x(c.date)) / 2 : L, b = i < C.length - 1 ? (x(c.date) + x(C[i + 1].date)) / 2 : W - R;
      svg.append(s('rect', { x: a, y: 0, width: Math.max(1, b - a), height: H - B, fill: 'transparent', 'data-tip': `${day(c.date)} · שלי ${money(c.pnl)}${known ? ` · ${BENCHMARK} ${money(c.bench)}` : ''}` }));
    });
    return svg;
  }).el;
  return panel('mt-curve', 'רווח מצטבר', ['כל טרייד נוסף לקו ביום שבו נסגר, אחרי עמלות.', `הקו הכתום: מה היה עושה אותו כסף ב-${BENCHMARK}, באותם ימים.`], chart,
    [key('var(--s-1)', `הטריידים שלי ${money(last.pnl)}`), known ? key('var(--s-3)', `${BENCHMARK} על אותו כסף ${money(last.bench)}`) : h('span', null, `אין מחירי ${BENCHMARK} לכל הטריידים`)]);
}

/* ── 2. כל הטריידים מהטוב לגרוע ── */
function ranked(A, open) {
  const list = A.ranked, top = A.best.list.length;
  const chart = plot((W, H) => {
    const svg = frame(W, H, 'כל הטריידים מהטוב לגרוע'), y = yAxis(svg, W, H, Math.min(0, list[list.length - 1].pnl), Math.max(0, list[0].pnl));
    const dx = (W - L - R) / list.length, w = Math.max(1, Math.min(14, dx * 0.82));
    if (top) svg.append(s('rect', { x: L, y: T - 6, width: top * dx, height: H - T - B + 12, rx: 4, fill: 'var(--attn-soft)' }));
    list.forEach((t, i) => {
      const x = L + i * dx;
      svg.append(s('rect', { x: x + (dx - w) / 2, y: Math.min(y(t.pnl), y(0)), width: w, height: Math.max(1, Math.abs(y(t.pnl) - y(0))), fill: i < top ? 'var(--attn)' : tone(t.pnl) }));
      const hit = s('rect', { x, y: 0, width: dx, height: H - B, fill: 'transparent', class: 'hit', 'data-tip': `${t.symbol} · ${day(t.start)} · ${money(t.pnl)}` });
      hit.addEventListener('click', () => open(t));
      svg.append(hit);
    });
    return svg;
  }).el;
  return panel('mt-ranked', 'מהטוב לגרוע', [`עמודה לכל טרייד, ממוינות לפי הרווח. הכתומות: ${TOP} הטובים ביותר.`, 'לחיצה על עמודה פותחת את הטרייד ביומן.'], chart,
    [key('var(--attn)', `${top} הטובים ${money(A.best.sum)}`), key('var(--down)', `כל השאר ${money(A.best.rest)}`)]);
}

/* ── 3. שיא הרווח מול מה שנשאר ── */
function peaks(A, open) {
  const list = A.peaks, lost = list.filter(t => t.pnl <= 0).length;
  const chart = list.length ? plot((W, H) => {
    const svg = frame(W, H, 'שיא הרווח מול התוצאה'), y = yAxis(svg, W, H, Math.min(0, ...list.map(t => t.pnl)), Math.max(...list.map(t => Math.max(t.peak, t.pnl))));
    const dx = (W - L - R) / list.length, r = Math.max(2.5, Math.min(5.5, dx * 0.32));
    list.forEach((t, i) => {
      const cx = L + (i + 0.5) * dx;
      svg.append(s('line', { x1: cx, x2: cx, y1: y(t.peak), y2: y(t.pnl), stroke: tone(t.pnl), 'stroke-width': Math.max(1.5, r * 0.8), opacity: 0.35, 'stroke-linecap': 'round' }),
        s('circle', { cx, cy: y(t.peak), r, fill: 'var(--card)', stroke: 'var(--s-1)', 'stroke-width': 2 }), s('circle', { cx, cy: y(t.pnl), r, fill: tone(t.pnl) }));
      const hit = s('rect', { x: cx - dx / 2, y: 0, width: dx, height: H - B, fill: 'transparent', class: 'hit', 'data-tip': `${t.symbol} · שיא ${money(t.peak)} · נסגר ${money(t.pnl)}` });
      hit.addEventListener('click', () => open(t));
      svg.append(hit);
    });
    return svg;
  }).el : h('p', { class: 'muted small mt-none' }, 'אין בטווח טריידים שהגיעו לרווח של 10%.');
  return panel('mt-peaks', 'שיא הרווח מול מה שנשאר', ['רק טריידים שהגיעו לרווח של 10% לפחות, לפי מחירי הסגירה.', 'העיגול הריק הוא השיא, המלא הוא מה שנשאר. הקו ביניהם הוא הרווח שהוחזר.'], chart,
    [key('var(--s-1)', 'שיא'), key('var(--up)', 'נסגר ברווח'), key('var(--down)', `נסגר בלי רווח (${lost} מתוך ${list.length})`)]);
}

/* ── 4. טריידים חדשים בכל שבוע ── */
function weekly(A) {
  const W0 = A.weeks, n = W0.reduce((x, w) => x + w.day + w.longer, 0), days = W0.reduce((x, w) => x + w.day, 0);
  const chart = plot((W, H) => {
    const svg = frame(W, H, 'טריידים חדשים בכל שבוע'), y = yAxis(svg, W, H, 0, Math.max(1, ...W0.map(w => w.day + w.longer)), v => (Number.isInteger(v) ? String(v) : ''));
    const dx = (W - L - R) / W0.length, w = Math.max(1.5, Math.min(22, dx * 0.72));
    let edge = -99;
    W0.forEach((k, i) => {
      const x = L + i * dx + (dx - w) / 2;
      if (k.longer) svg.append(s('rect', { x, y: y(k.longer), width: w, height: y(0) - y(k.longer), rx: 2, fill: 'var(--s-1)' }));
      if (k.day) svg.append(s('rect', { x, y: y(k.longer + k.day), width: w, height: Math.max(1, y(k.longer) - y(k.longer + k.day) - (k.longer ? 2 : 0)), rx: 2, fill: 'var(--cmp-1)' }));
      if ((!i || k.week.slice(0, 7) !== W0[i - 1].week.slice(0, 7)) && x - edge > 34 && x < W - 36) { svg.append(s('text', { x, y: H - 5 }, `${+k.week.slice(5, 7)}/${k.week.slice(2, 4)}`)); edge = x; }
      svg.append(s('rect', { x: L + i * dx, y: 0, width: dx, height: H - B, fill: 'transparent', 'data-tip': `שבוע ${dm(k.week)} · ${k.day + k.longer} חדשים, ${k.day} תוך-יומיים` }));
    });
    return svg;
  }).el;
  return panel('mt-weeks', 'טריידים חדשים בכל שבוע', ['לפי יום הכניסה, כולל טריידים שעדיין פתוחים.', 'תוך-יומי: נפתח ונסגר באותו יום.'], chart,
    [key('var(--s-1)', `יותר מיום (${n - days})`), key('var(--cmp-1)', `תוך-יומי (${days})`)]);
}

/* ── 5. לפי אופן ההגדלה ── */
const ADD_COLOR = { none: 'var(--s-1)', gain: 'var(--cmp-2)', loss: 'var(--cmp-1)' };
function adds(A, openList) {
  const list = A.adds;
  const chart = plot((W, H) => {
    const svg = frame(W, H, 'רווח לפי אופן ההגדלה');
    const vals = list.map(r => r.pnl), lo = Math.min(0, ...vals), hi = Math.max(0, ...vals), pad = (hi - lo || 1) * 0.14;
    const y = yAxis(svg, W, H, lo < 0 ? lo - pad : 0, hi > 0 ? hi + pad : 0);
    const dx = (W - L - R) / list.length, w = Math.min(64, dx * 0.55);
    list.forEach((r, i) => {
      const cx = L + (i + 0.5) * dx;
      if (r.n) svg.append(s('rect', { x: cx - w / 2, y: Math.min(y(r.pnl), y(0)), width: w, height: Math.max(1, Math.abs(y(r.pnl) - y(0))), rx: 4, fill: ADD_COLOR[r.id] }),
        s('text', { x: cx, y: r.pnl >= 0 ? y(r.pnl) - 5 : y(r.pnl) + 14, 'text-anchor': 'middle', class: 'strong' }, money(r.pnl)));
      svg.append(s('text', { x: cx, y: H - 5, 'text-anchor': 'middle', class: 'he' }, `${r.n} טריידים`));
      const hit = s('rect', { x: cx - dx / 2, y: 0, width: dx, height: H, fill: 'transparent', class: 'hit', 'data-tip': `${r.label} · ${r.wins} ברווח מתוך ${r.n}` });
      if (r.n) hit.addEventListener('click', () => openList(r.label, r.list));
      svg.append(hit);
    });
    return svg;
  }).el;
  return panel('mt-adds', 'לפי אופן ההגדלה', ['רק טריידים של יותר מיום.', 'הגדלה היא קנייה נוספת אחרי יום הכניסה. "בהפסד": מחיר נמוך מהמחיר הממוצע של מה שהוחזק.'], chart,
    list.map(r => key(ADD_COLOR[r.id], `${r.label}${r.n ? ` · ${pct((r.wins / r.n) * 100, { sign: false, digits: 0 })} ברווח` : ''}`)));
}

export function charts(A, { open, openList }) {
  return h('div', { class: 'one one-mcharts' }, curve(A), peaks(A, open), ranked(A, open), weekly(A), adds(A, openList));
}
