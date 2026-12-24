/* ================================================================
   STOCK CHART — הגרף הגדול של כרטיס הנייר. SVG שלנו: שני חלונות על
   אותו ציר זמן, רקע לכל טרייד וסימן במחיר של כל פעולה.

   · למעלה: המחיר, ממוצעים 50 ו-150, העלות הממוצעת שלי, והפעולות.
   · trades (לא חובה): רקע ופס צבעוני לכל טרייד; לחיצה על הפס בוחרת.
   · למטה: הרווח על הנייר, אחרי עמלות. focus = הרווח של טרייד אחד.
   · compare: הכול באחוזים מתחילת הטווח, בלי ציר שני.
   ================================================================ */
import { num, mount, h } from './dom.js';
import { s, ticks, tri, plot } from './svg.js';
import { usd, pct, day, qty as fq, dirClass } from '../core/format.js';

export const MA50 = '--cmp-2', MA150 = '--cmp-3';
const share = q => fq(q, 2);
const line = (c, dash) => h('i', { class: `sc-line${dash ? ' dash' : ''}`, style: { borderColor: `var(${c})` } });
const mark = buy => s('svg', { width: 13, height: 13, 'aria-hidden': 'true' }, tri(6.5, buy ? 1 : 12, 5, buy));

/* bars — מ-stockBars · actions — [{ date, side, qty, price }]
   trades — [{ n, start, end, pnl }] · sel — הטרייד שנבחר · focus — רק הוא
   compare — [{ sym, color, data: Map(תאריך → אחוז) }] · read — אלמנט שורת הקריאה */
export function stockChart({ bars, actions, trades = [], sel = null, focus = null, ma = true, compare = [], onPick = () => {}, read, label }) {
  if (compare.length) ma = false;                      // הקווים של ההשוואה והממוצעים באותם צבעים
  const n = bars.length, d0 = bars[0].date, d1 = bars[n - 1].date, rel = compare.length ? bars[0].px : 0;
  const val = v => (v === null ? null : rel ? (v / rel - 1) * 100 : v);          // מחיר, או אחוז מתחילת הטווח
  const P = bars.map(b => ({ date: b.date, px: val(b.px), avg: val(b.avg), m50: val(b.ma50), m150: val(b.ma150) }));
  const cmp = compare.map(c => ({ ...c, v: bars.map(b => c.data.get(b.date) ?? null) }));
  const ix = d => { let lo = 0, hi = n - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (bars[m].date < d) lo = m + 1; else hi = m; } return lo; };
  const acts = actions.filter(a => a.date >= d0 && a.date <= d1), shown = trades.filter(t => t.end >= d0 && t.start <= d1);
  const cum = bars.map(b => (focus ? (b.date < focus.start || b.date > focus.end ? null : b.cum - focus.base) : b.cum));
  let geo = null;

  const show = i => {
    if (i === null) {
      mount(read, h('span', null, mark(true), 'קנייה'), h('span', null, mark(false), 'מכירה'), h('span', null, line('--fg', true), 'העלות הממוצעת שלי'),
        ma ? [h('span', null, line(MA50), 'ממוצע 50 יום'), h('span', null, line(MA150), 'ממוצע 150 יום')] : null, cmp.map(c => h('span', null, line(c.color), c.sym)),
        rel ? h('span', { class: 'muted' }, 'הכול באחוזים מתחילת הטווח') : trades.length ? h('span', { class: 'muted' }, 'רקע ירוק: טרייד ברווח. אדום: בהפסד') : null);
      return;
    }
    const b = bars[i], did = acts.filter(a => ix(a.date) === i);
    mount(read, num(day(b.date), 'muted'), h('span', null, 'מחיר ', num(usd(b.px, { digits: 2 })), rel ? [' ', num(pct(P[i].px), dirClass(P[i].px))] : null),
      cmp.map(c => (c.v[i] === null ? null : h('span', null, line(c.color), c.sym, ' ', num(pct(c.v[i]), dirClass(c.v[i]))))),
      did.length ? did.map(a => h('b', null, a.side === 'buy' ? 'קנייה של ' : 'מכירה של ', num(share(a.qty)), ' ב-', num(usd(a.price, { digits: 2 }))))
        : b.qty > 0 ? h('span', null, 'מוחזקות ', num(share(b.qty)), ' מניות בעלות של ', num(usd(b.avg, { digits: 2 }))) : h('span', { class: 'muted' }, 'לא מוחזק'),
      cum[i] === null ? null : h('span', null, focus ? 'הרווח בטרייד ' : 'הרווח עד אז ', num(usd(cum[i], { sign: true, digits: 0 }), dirClass(cum[i]))));
  };

  const view = plot((W, H) => {
    const L = 8, R = 68, ribbon = trades.length ? 16 : 0, low = Math.round(H * 0.26), top = 8, y1 = H - low - ribbon - 36, q0 = y1 + ribbon + 28, q1 = H - 20;
    const dx = (W - R - L) / n, x = i => L + (i + 0.5) * dx, f = v => v.toFixed(1);
    const vals = P.flatMap(p => [p.px, p.avg, ...(ma ? [p.m50, p.m150] : [])]).concat(acts.map(a => val(a.price)), cmp.flatMap(c => c.v)).filter(v => v !== null);
    const min = Math.min(...vals), max = Math.max(...vals), air = focus ? (acts.length < 14 ? 30 : 16) : 12,
      zoom = (max - min || 1) / Math.max(20, y1 - top - 2 * air), lo = min - air * zoom, hi = max + air * zoom, y = v => y1 - ((v - lo) / (hi - lo)) * (y1 - top);   // air = מקום לסימן ולכמות שלידו
    const path = (get, attrs) => { let p = '', on = false; for (let i = 0; i < n; i++) { const v = get(i); if (v === null) { on = false; continue; } p += `${on ? 'L' : 'M'}${f(x(i))} ${f(y(v))}`; on = true; } return s('path', { d: p, fill: 'none', 'stroke-linejoin': 'round', ...attrs }); };
    const svg = s('svg', { width: W, height: H, role: 'img', 'aria-label': label });
    const span = t => { const a = x(ix(t.start)) - dx / 2; return [a, Math.max(4, x(ix(t.end)) + dx / 2 - a)]; }, col = t => `var(--${t.pnl > 0 ? 'up' : 'down'})`;

    shown.forEach(t => { const [a, w] = span(t); svg.append(s('rect', { x: a, y: top, width: w, height: y1 - top, fill: col(t), opacity: t.n === sel ? 0.14 : 0.055 })); });
    const end = P[n - 1].px;
    ticks(lo, hi, 5).forEach(v => { svg.append(s('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: rel && v === 0 ? 'zero' : 'grid' })); if (Math.abs(y(v) - y(end)) > 15) svg.append(s('text', { x: W - R + 8, y: y(v) + 4 }, rel ? pct(v, { digits: 0 }) : usd(v, { digits: v < 20 && v % 1 ? 1 : 0 }))); });
    /* חודשים, או שנים בטווח ארוך */
    const long = n > 420; let pm = '', lx = -99;
    bars.forEach((b, i) => { const k = b.date.slice(0, long ? 4 : 7); if (k === pm) return; if (pm && x(i) - lx > 58 && x(i) < W - R - 20) { svg.append(s('line', { x1: x(i), x2: x(i), y1: top, y2: q1, class: 'grid' }), s('text', { x: x(i), y: H - 5, 'text-anchor': 'middle' }, long ? k : `${k.slice(5)}.${k.slice(2, 4)}`)); lx = x(i); } pm = k; });

    cmp.forEach(c => svg.append(path(i => c.v[i], { stroke: `var(${c.color})`, 'stroke-width': 1.6 })));
    if (ma) svg.append(path(i => P[i].m50, { stroke: `var(${MA50})`, 'stroke-width': 1.2 }), path(i => P[i].m150, { stroke: `var(${MA150})`, 'stroke-width': 1.7, opacity: 0.85 }));
    svg.append(path(i => P[i].px, { stroke: 'var(--s-1)', 'stroke-width': 1.9 }), path(i => P[i].avg, { stroke: 'var(--fg)', 'stroke-width': 1.4, 'stroke-dasharray': '5 3' }));
    acts.slice().sort((a, b) => a.qty - b.qty).forEach(a => {
      const buy = a.side === 'buy', cx = x(ix(a.date)), cy = y(val(a.price));
      svg.append(tri(cx, cy + (buy ? 3 : -3), focus ? 7 : 4.6, buy));
      if (focus && acts.length < 14) svg.append(s('text', { x: cx, y: cy + (buy ? 28 : -20), 'text-anchor': 'middle', class: 'strong' }, `${buy ? '+' : '−'}${share(a.qty)}`));
    });
    svg.append(s('rect', { x: W - R + 2, y: y(end) - 9, width: R - 4, height: 18, rx: 4, fill: 'var(--s-1)' }), s('text', { x: W - R + 8, y: y(end) + 4, class: 'tag' }, rel ? pct(end) : usd(end, { digits: end < 1000 ? 2 : 0 })));

    if (ribbon) {
      svg.append(s('rect', { x: L, y: y1 + 6, width: W - R - L, height: 12, rx: 3, fill: 'var(--sunken)' }), s('text', { x: W - R + 8, y: y1 + 16, class: 'he' }, 'טריידים'));
      shown.forEach(t => { const [a, w] = span(t), on = t.n === sel, r = s('rect', { x: a, y: y1 + 6, width: w, height: 12, rx: 3, fill: col(t), stroke: on ? 'var(--accent)' : 'var(--card)', 'stroke-width': on ? 2.5 : 1, class: 'hit' }); r.addEventListener('click', () => onPick(t.n)); svg.append(r); });
    }

    /* הרווח: מעל האפס ירוק, מתחתיו אדום */
    const live = cum.filter(v => v !== null), pl = Math.min(0, ...live), ph = Math.max(0, ...live), py = v => q1 - ((v - pl) / (ph - pl || 1)) * (q1 - q0), zero = py(0);
    let p = '', first = null, last = null;
    cum.forEach((v, i) => { if (v === null) return; p += `${first === null ? 'M' : 'L'}${f(x(i))} ${f(py(v))}`; if (first === null) first = i; last = i; });
    if (first !== null) {
      const id = `sc${Math.random().toString(36).slice(2, 8)}`;
      [['up', 0, zero], ['down', zero, H]].forEach(([c, a, b]) => svg.append(s('clipPath', { id: id + c }, s('rect', { x: 0, y: a, width: W, height: Math.max(0, b - a) })), s('g', { 'clip-path': `url(#${id + c})` }, s('path', { d: `${p}L${f(x(last))} ${f(zero)}L${f(x(first))} ${f(zero)}Z`, fill: `var(--${c})`, opacity: 0.16 }), s('path', { d: p, fill: 'none', stroke: `var(--${c})`, 'stroke-width': 1.8 }))));
      if (first === last) svg.append(s('circle', { cx: x(first), cy: py(cum[first]), r: 4, fill: `var(--${cum[first] > 0 ? 'up' : 'down'})` }));
    }
    const k = v => (Math.abs(v) >= 1e4 ? `${usd(v / 1000, { sign: true, digits: 0 })}K` : usd(v, { sign: true, digits: 0 }));
    [ph, pl].forEach(v => { if (v !== 0 && Math.abs(py(v) - zero) > 12) svg.append(s('text', { x: W - R + 8, y: py(v) + 4 }, k(v))); });
    svg.append(s('line', { x1: L, x2: W - R, y1: zero, y2: zero, class: 'zero' }), s('text', { x: W - R + 8, y: zero + 4 }, '$0'), s('text', { x: L + 2, y: y1 + ribbon + 15, class: 'he strong' }, focus ? 'הרווח בטרייד הזה, אחרי עמלות' : 'הרווח על הנייר עד אותו יום, אחרי עמלות'));

    const cross = s('g', { 'pointer-events': 'none' }); svg.append(cross);
    geo = { L, dx, x, cross, y, top, q1 };
    return svg;
  });
  view.el.addEventListener('pointermove', e => {
    if (!geo) return;
    const i = Math.floor((e.clientX - view.el.getBoundingClientRect().left - geo.L) / geo.dx);
    if (i < 0 || i >= n) { geo.cross.replaceChildren(); show(null); return; }
    geo.cross.replaceChildren(s('line', { x1: geo.x(i), x2: geo.x(i), y1: geo.top, y2: geo.q1, stroke: 'var(--fg-2)', 'stroke-dasharray': '3 3' }), s('circle', { cx: geo.x(i), cy: geo.y(P[i].px), r: 3.5, fill: 'var(--s-1)', stroke: 'var(--card)', 'stroke-width': 1.5 }));
    show(i);
  });
  view.el.addEventListener('pointerleave', () => { if (geo) geo.cross.replaceChildren(); show(null); });
  show(null);
  return view.el;
}

/* הרווח באחוזים על מה שהוחזק בכל יום: מעל האפס ירוק, מתחתיו אדום. ימים בלי
   אחזקה נשארים ריקים. (24.12.2026, במקום "השווי מול הכסף ששילמתי": שם
   מכירה נראתה כמו נפילה.) */
export function gainChart({ bars, label }) {
  const G = bars.map(b => (b.gain === null ? null : b.gain * 100)), n = bars.length, live = G.filter(v => v !== null), hi = Math.max(0, ...live), lo = Math.min(0, ...live), pad = (hi - lo) * 0.06 || 1;
  return plot((W, H) => {
    const L = 8, R = 50, a = lo < 0 ? lo - pad : lo, b = hi > 0 ? hi + pad : hi, x = i => L + (i / Math.max(1, n - 1)) * (W - L - R), y = v => H - 20 - ((v - a) / (b - a || 1)) * (H - 30), f = v => v.toFixed(1), zero = y(0);
    const svg = s('svg', { width: W, height: H, role: 'img', 'aria-label': label });
    ticks(a, b, 4).forEach(v => svg.append(s('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: v ? 'grid' : 'zero' }), s('text', { x: W - R + 6, y: y(v) + 4 }, pct(v, { digits: 0 }))));
    const long = n > 420; let pm = '', lx = -99;
    bars.forEach((q, i) => { const k = q.date.slice(0, long ? 4 : 7); if (k !== pm && x(i) - lx > 46) { svg.append(s('text', { x: Math.max(18, x(i)), y: H - 5, 'text-anchor': 'middle' }, long ? k : `${k.slice(5)}.${k.slice(2, 4)}`)); lx = x(i); } pm = k; });
    /* קטע לכל תקופת החזקה רצופה */
    let line = '', area = '', from = null;
    G.forEach((v, i) => {
      if (v === null) return;
      const p = `${f(x(i))} ${f(y(v))}`, start = i === 0 || G[i - 1] === null, end = i === n - 1 || G[i + 1] === null;
      if (start) from = x(i);
      line += `${start ? 'M' : 'L'}${p}`; area += start ? `M${f(from)} ${f(zero)}L${p}` : `L${p}`;
      if (end) { if (start) line += `L${p}`; area += `L${f(x(i))} ${f(zero)}Z`; }
    });
    const id = `gc${Math.random().toString(36).slice(2, 8)}`;
    [['up', 0, zero], ['down', zero, H]].forEach(([c, t, u]) => svg.append(s('clipPath', { id: id + c }, s('rect', { x: 0, y: t, width: W, height: Math.max(0, u - t) })), s('g', { 'clip-path': `url(#${id + c})` }, s('path', { d: area, fill: `var(--${c})`, opacity: 0.16 }), s('path', { d: line, fill: 'none', stroke: `var(--${c})`, 'stroke-width': 1.8, 'stroke-linecap': 'round' }))));
    const w = (W - L - R) / n;
    bars.forEach((q, i) => svg.append(s('rect', { x: x(i) - w / 2, y: 0, width: w + 0.5, height: H, fill: 'transparent', 'data-tip': G[i] === null ? `${day(q.date)}: לא מוחזק` : `${day(q.date)}: ${pct(G[i])}. שווי ${usd(q.qty * q.px, { digits: 0 })}, שילמתי ${usd(q.cost, { digits: 0 })}` })));
    return svg;
  }).el;
}
