/* ================================================================
   TRADE CHART — הגרף של טרייד אחד ביומן: המחיר, ממוצעים 50 ו-150,
   קניות ומכירות ממוספרות, סטופים, רמות, והכמות שהוחזקה בתחתית.

   bars — [{ date, px, ma50, ma150, o, h, l, v }]. יש o/h/l = נרות ומחזור;
   אין = קו סגירות, והגרף אומר את זה. המחירים כולם במחירים של היום.
   lite — בתוך הטופס: בלי כמות, בלי ממוצע 150 ובלי מספרים.
   ================================================================ */
import { h } from './dom.js';
import { s, ticks, tri, plot } from './svg.js';
import { usd, qty as fq, day } from '../core/format.js';
import { isLine, lineOver } from '../engines/levels.js';

const show = { ma50: true, ma150: true, vol: true };                // נזכר כל עוד האפליקציה פתוחה
const short = d => `${Number(d.slice(8, 10))}.${Number(d.slice(5, 7))}`;
const candle = b => b.o > 0 && b.h > 0 && b.l > 0;
const tag = p => (p < 100 ? p.toFixed(1) : p.toFixed(0));

/* הימים שמוצגים: מעט לפני הכניסה, ועד שלושה שבועות אחרי היציאה */
function cutOf(bars, t, lead) {
  const at = d => { const i = bars.findIndex(b => b.date >= d); return i < 0 ? bars.length - 1 : i; };
  return bars.slice(Math.max(0, at(t.start) - lead), t.open ? bars.length : Math.min(bars.length, at(t.end) + 15));
}

function draw(t, bars, W, H, { lite, stops, levels, read }) {
  const B = cutOf(bars, t, lite ? 35 : W < 480 ? 28 : 48), n = B.length, full = B.filter(candle).length > n / 2, R = 52, held = lite ? 0 : 50, ph = H - 20 - held, st = (W - R) / (n + 0.5);
  const at = d => { const i = B.findIndex(b => b.date >= d); return i < 0 ? n - 1 : i; }, x = i => (i + 0.75) * st, first = B[0].date, acts = t.actions.filter(a => a.date >= first);
  const top = b => (full && candle(b) ? b.h : b.px), low = b => (full && candle(b) ? b.l : b.px);
  /* מחיר רחוק מהטווח (סטופ ישן, רמה רחוקה, ממוצע) לא מועך את הגרף */
  const p0 = Math.min(...B.map(low), ...acts.map(a => a.price)), p1 = Math.max(...B.map(top), ...acts.map(a => a.price)), far = (p1 - p0) * 0.5 || p1 * 0.05, ok = p => p > p0 - far && p < p1 + far;
  const lines = [show.ma50 ? ['ma50', 'var(--ma-50)', 1.5, '50'] : null, show.ma150 && !lite ? ['ma150', 'var(--accent)', 2.2, '150'] : null].filter(Boolean);
  const all = [p0, p1, ...B.flatMap(b => lines.map(l => b[l[0]])).filter(p => p && ok(p)), ...stops.map(q => q.price).filter(ok), ];
  /* קו משופע נמתח על ימי המסחר של כל ההיסטוריה; כאן רק החלק שבחלון. אזור = מלבן */
  const dates = bars.map(b => b.date), sloped = levels.filter(isLine).map(l => { const on = lineOver(l.line, dates); return B.map(b => on(b.date)); }), flat = levels.filter(l => !isLine(l));
  all.push(...[...sloped.flat(), ...flat.flatMap(l => [l.price, l.to])].filter(p => p > 0 && ok(p)));
  const vol = show.vol && full, pad = Math.max(...all) - Math.min(...all) || p1 * 0.05, hi = Math.max(...all) + pad * 0.06, lo = Math.min(...all) - pad * (vol ? 0.2 : 0.08), y = p => ((hi - p) / (hi - lo)) * ph;
  const word = (X, Y, txt, a) => s('text', { x: X, y: Y, ...a }, txt), f = v => v.toFixed(1), tags = [], svg = s('svg', { width: W, height: H, role: 'img', 'aria-label': `המחיר של ${t.symbol} בטרייד, עם הקניות, המכירות והסטופים` });
  const a = at(t.start), z = t.open ? n - 1 : at(t.end);
  svg.append(s('rect', { x: x(a) - st / 2, y: 0, width: x(z) - x(a) + st, height: ph, fill: 'var(--accent)', opacity: 0.07 }));

  if (vol) { const mv = Math.max(...B.map(b => b.v || 0)) || 1; B.forEach((b, i) => { if (b.v) { const k = (b.v / mv) * ph * 0.15; svg.append(s('rect', { x: f(x(i) - st * 0.36), y: f(ph - k), width: f(st * 0.72), height: f(k), fill: b.px >= b.o ? 'var(--up)' : 'var(--down)', opacity: 0.28 })); } }); }
  if (full) B.forEach((b, i) => {
    if (!candle(b)) return;
    const c = b.px >= b.o ? 'var(--up)' : 'var(--down)', y0 = y(Math.max(b.o, b.px)), y1 = y(Math.min(b.o, b.px));
    svg.append(s('path', { d: `M${f(x(i))} ${f(y(b.h))}V${f(y(b.l))}`, stroke: c }), s('rect', { x: f(x(i) - Math.max(1, st * 0.34)), y: f(y0), width: f(Math.max(2, st * 0.68)), height: f(Math.max(1, y1 - y0)), fill: c }));
  });
  else svg.append(s('path', { d: B.map((b, i) => `${i ? 'L' : 'M'}${f(x(i))} ${f(y(b.px))}`).join(''), fill: 'none', stroke: 'var(--fg-2)', 'stroke-width': 1.7, 'stroke-linejoin': 'round' }));

  lines.forEach(([k, c, w, name]) => {
    let d = '';
    B.forEach((b, i) => { if (b[k] && y(b[k]) > -20 && y(b[k]) < ph) d += `${d ? 'L' : 'M'}${f(x(i))} ${f(y(b[k]))}`; });
    if (!d) return;
    svg.append(s('path', { d, fill: 'none', stroke: c, 'stroke-width': w, 'stroke-linejoin': 'round' }));
    const v = B[n - 1][k]; if (v > lo && v < hi) tags.push([y(v), name, c, false]);
  });
  /* מה שחורג מהגרף נחתך בקצה */
  const frame = s('svg', { x: 0, y: 0, width: W - R, height: ph, overflow: 'hidden' });
  svg.append(frame);
  /* קו שמתחיל בתאריך מסוים מצויר ממנו והלאה */
  const from = l => (l.from > first ? x(at(l.from)) : 0);
  flat.filter(l => l.to > 0).forEach(l => {
    const y0 = y(Math.max(l.price, l.to)), y1 = y(Math.min(l.price, l.to));
    frame.append(s('rect', { x: f(from(l)), y: f(y0), width: f(W - R - from(l)), height: f(Math.max(1, y1 - y0)), fill: 'var(--cmp-3)', 'fill-opacity': 0.18, stroke: 'var(--cmp-3)', 'stroke-opacity': 0.5 }));
    [l.price, l.to].filter(p => p > lo && p < hi).forEach(p => tags.push([y(p), tag(p), 'var(--cmp-3)', true]));
  });
  sloped.forEach(P => {
    const d = P.map((p, i) => (p === null ? '' : `${i && P[i - 1] !== null ? 'L' : 'M'}${f(x(i))} ${f(y(p))}`)).join(''), end = P[n - 1];
    if (d) frame.append(s('path', { d, fill: 'none', stroke: 'var(--cmp-3)', 'stroke-width': 2, class: 'tc-line' }));
    if (end > lo && end < hi) tags.push([y(end), tag(end), 'var(--cmp-3)', true]);
  });
  flat.filter(l => !(l.to > 0) && l.price > lo && l.price < hi).forEach(l => { svg.append(s('line', { x1: from(l), x2: W - R, y1: y(l.price), y2: y(l.price), stroke: 'var(--cmp-3)', 'stroke-width': 2 })); tags.push([y(l.price), tag(l.price), 'var(--cmp-3)', true]); });
  stops.forEach((q, k) => {
    const X = x(at(q.date)), next = stops[k + 1], Y = y(q.price), end = next ? x(at(next.date)) : Math.max(x(z), X);
    if (Y < 0 || Y > ph) return;
    svg.append(s('path', { d: `M${f(X)} ${f(Y)}H${f(end)}${next && ok(next.price) ? `V${f(y(next.price))}` : ''}`, fill: 'none', stroke: 'var(--attn)', 'stroke-width': 1.5, 'stroke-dasharray': '4 3' }), s('path', { d: `M${f(X)} ${f(Y - 5.5)}l5.5 5.5-5.5 5.5-5.5-5.5Z`, fill: 'var(--attn)', stroke: 'var(--card)' }));
    if (!next) tags.push([Y, tag(q.price), 'var(--attn)', true]);
  });
  t.actions.forEach((q, k) => {
    if (q.date < first) return;
    const X = x(at(q.date)), Y = y(q.price), buy = q.side === 'buy';
    svg.append(tri(X, Y, 5.5, buy));
    if (!lite && t.actions.length > 1) svg.append(word(X, Y + (buy ? 22 : -14), String(k + 1), { 'text-anchor': 'middle', class: 'tc-n' }));
  });

  /* תוויות בצד: מה שמסומן קודם, ומחיר עגול רק במקום פנוי */
  tags.sort((p, q) => p[0] - q[0]);
  let py = -99;
  const at_ = tags.map(q => { py = Math.max(q[0], py + 18, 9); return py; });
  tags.forEach(([, txt, c, solid], i) => svg.append(s('rect', { x: W - R + 3, y: at_[i] - 8.5, width: R - 4, height: 17, rx: 3, fill: solid ? c : 'var(--card)', stroke: c }), word(W - R / 2 + 1, at_[i] + 4, txt, { 'text-anchor': 'middle', style: `font-weight:600;fill:${solid ? 'var(--card)' : c}` })));
  const grid = ticks(lo, hi, Math.max(3, Math.round(ph / 48))).filter(p => y(p) > 8 && y(p) < ph - 4);
  svg.prepend(...grid.map(p => s('line', { x1: 0, x2: W - R, y1: y(p), y2: y(p), class: 'grid' })));
  grid.filter(p => !at_.some(Y => Math.abs(Y - y(p)) < 15)).forEach(p => svg.append(word(W - R + 7, y(p) + 4, String(Number(p.toFixed(2))))));
  let lx = -99;
  B.forEach((b, i) => { if (x(i) - lx > 58 && x(i) > 16 && x(i) < W - R - 14) { lx = x(i); svg.append(word(lx, H - 5, short(b.date), { 'text-anchor': 'middle' })); } });

  if (held && t.actions.length) {
    const y0 = ph + 18, hh = held - 22, most = Math.max(...t.actions.map(q => q.held), 0.0001), Q = v => y0 + hh - (v / most) * hh, end = t.open ? x(n - 1) : x(z);
    let d = `M${f(x(at(t.actions[0].date)))} ${f(Q(0))}`;
    t.actions.forEach(q => { d += `H${f(x(at(q.date)))}V${f(Q(q.held))}`; });
    svg.append(s('line', { x1: 0, x2: W - R, y1: Q(0), y2: Q(0), class: 'grid' }), s('path', { d: `${d}H${f(end)}V${f(Q(0))}Z`, fill: 'var(--fg)', 'fill-opacity': 0.1, stroke: 'var(--fg)', 'stroke-width': 1.2 }), word(2, y0 + 8, 'כמות מוחזקת', { class: 'tc-l' }), word(W - R + 7, Q(most) + 6, fq(most, 1)));
  }

  if (read) {
    const hair = s('line', { y1: 0, y2: ph, stroke: 'var(--muted)', 'stroke-dasharray': '3 3', visibility: 'hidden' });
    const say = b => { read.textContent = full && candle(b) ? `${day(b.date)}  פתיחה ${usd(b.o, { digits: 2 })}  גבוה ${usd(b.h, { digits: 2 })}  נמוך ${usd(b.l, { digits: 2 })}  סגירה ${usd(b.px, { digits: 2 })}` : `${day(b.date)}  סגירה ${usd(b.px, { digits: 2 })}`; };
    say(B[n - 1]); svg.append(hair);
    svg.addEventListener('pointermove', e => { const i = Math.max(0, Math.min(n - 1, Math.round((e.clientX - svg.getBoundingClientRect().left) / st - 0.75))); ['x1', 'x2'].forEach(k => hair.setAttribute(k, x(i))); hair.setAttribute('visibility', 'visible'); say(B[i]); });
    svg.addEventListener('pointerleave', () => { hair.setAttribute('visibility', 'hidden'); say(B[n - 1]); });
  }
  return svg;
}

export function tradeChart(t, bars, { lite = false, stops = null, levels = null } = {}) {
  const data = { lite, stops: (stops || t.stops.map(e => ({ date: e.date, price: e.stop.price }))).filter(q => q.price > 0), levels: (levels || t.doc.levels).map(l => ({ ...l, to: Number(l.to) || 0 })).filter(l => l.price > 0) };
  const read = lite ? null : h('div', { class: 'tc-read', dir: 'rtl' }), view = plot((W, H) => draw(t, bars, W, H, { ...data, read }), lite ? 'tc-box lite' : 'tc-box');
  if (lite) return view.el;
  const full = cutOf(bars, t, 48).filter(candle).length > 0;
  const toggle = (k, label, c) => h('button', { type: 'button', 'aria-pressed': String(show[k]), onclick: e => { show[k] = !show[k]; e.currentTarget.setAttribute('aria-pressed', String(show[k])); view.paint(); } }, h('i', { style: { background: c } }), label);
  const mark = (kid, label) => h('span', null, s('svg', { width: 13, height: 13, 'aria-hidden': 'true' }, kid), label);
  return h('div', { class: 'tc' },
    h('div', { class: 'tc-key' }, toggle('ma50', 'ממוצע 50', 'var(--ma-50)'), toggle('ma150', 'ממוצע 150', 'var(--accent)'), full ? toggle('vol', 'מחזור', 'var(--line-strong)') : null,
      mark(tri(6.5, 1, 5, true), 'קנייה'), mark(tri(6.5, 12, 5, false), 'מכירה'), mark(s('path', { d: 'M6.5 1l5.5 5.5-5.5 5.5-5.5-5.5Z', fill: 'var(--attn)' }), 'סטופ'), full ? null : h('span', { class: 'muted' }, 'קו סגירות')),
    read, view.el);
}
