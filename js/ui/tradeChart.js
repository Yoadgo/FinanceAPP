/* ================================================================
   TRADE CHART — הגרף של טרייד אחד ביומן: המחיר, ממוצעים 50 ו-150,
   קניות ומכירות ממוספרות, סטופים, רמות, והכמות שהוחזקה בתחתית.

   bars — [{ date, px, ma50, ma150, o, h, l, v }]. יש o/h/l = נרות ומחזור;
   אין = קו סגירות, והגרף אומר את זה. המחירים כולם במחירים של היום.
   lite — בתוך הטופס: בלי כמות, בלי ממוצע 150 ובלי מספרים.

   מזיזים בגרירה, מתקרבים בגלגלת או בצביטה, ובוחרים רזולוציה וטווח
   (engines/chartView.js). הגובה מתאים את עצמו למה שרואים.
   ================================================================ */
import { h } from './dom.js';
import { s, ticks, tri, plot } from './svg.js';
import { usd, qty as fq, day } from '../core/format.js';
import { isLine, lineOver } from '../engines/levels.js';
import { RES, RANGES, resample, indexOf, zoomView, panView, clampView, rangeView, openView, remapView } from '../engines/chartView.js';

const show = { ma50: true, ma150: true, vol: true };                // נזכר כל עוד האפליקציה פתוחה
const views = new Map();                                            // לכל טרייד: רזולוציה, טווח ומה על המסך
const short = d => `${Number(d.slice(8, 10))}.${Number(d.slice(5, 7))}`, monthly = d => `${Number(d.slice(5, 7))}/${d.slice(2, 4)}`;
const candle = b => b.o > 0 && b.h > 0 && b.l > 0;
const tag = p => (p < 100 ? p.toFixed(1) : p.toFixed(0));

/* S = { all: עמודות הרזולוציה, days: תאריכי המסחר, win: [a, b] } */
function draw(t, S, W, H, { lite, stops, levels, read }) {
  const all_ = S.all, N = all_.length, [wa, wb] = S.win, i0 = Math.max(0, Math.floor(wa)), i1 = Math.min(N, Math.ceil(wb)), B = all_.slice(i0, i1), n = B.length;
  const full = B.filter(candle).length > 0, R = 52, held = lite ? 0 : 50, ph = H - 20 - held, st = (W - R) / (wb - wa);
  /* i = אינדקס בכל העמודות, גם מחוץ לחלון; מה שבחוץ נחתך */
  const at = d => indexOf(all_, d), x = i => (i - wa + 0.5) * st, first = B[0].first, last = B[n - 1].date, inWin = q => q.date >= first && q.date <= last, acts = t.actions.filter(inWin);
  const top = b => (candle(b) ? b.h : b.px), low = b => (candle(b) ? b.l : b.px);
  /* מחיר רחוק מהטווח (סטופ ישן, רמה רחוקה, ממוצע) לא מועך את הגרף */
  const p0 = Math.min(...B.map(low), ...acts.map(a => a.price)), p1 = Math.max(...B.map(top), ...acts.map(a => a.price)), far = (p1 - p0) * 0.5 || p1 * 0.05, ok = p => p > p0 - far && p < p1 + far;
  const lines = [show.ma50 ? ['ma50', 'var(--ma-50)', 1.5, '50'] : null, show.ma150 && !lite ? ['ma150', 'var(--accent)', 2.2, '150'] : null].filter(Boolean);
  /* סטופ נכנס לציר אם תקופת התוקף שלו (עד הסטופ הבא או סוף הטרייד) נמצאת בחלון */
  const inForce = stops.filter((q, k) => q.date <= last && (stops[k + 1] ? stops[k + 1].date : t.open ? last : t.end) >= first);
  const all = [p0, p1, ...B.flatMap(b => lines.map(l => b[l[0]])).filter(p => p && ok(p)), ...inForce.map(q => q.price).filter(ok), ];
  /* קו משופע נמתח על ימי המסחר של כל ההיסטוריה; כאן רק החלק שבחלון. אזור = מלבן */
  const sloped = levels.filter(isLine).map(l => { const on = lineOver(l.line, S.days); return B.map(b => on(b.date)); }), flat = levels.filter(l => !isLine(l));
  all.push(...[...sloped.flat(), ...flat.flatMap(l => [l.price, l.to])].filter(p => p > 0 && ok(p)));
  const vol = show.vol && full, pad = Math.max(...all) - Math.min(...all) || p1 * 0.05, hi = Math.max(...all) + pad * 0.06, lo = Math.min(...all) - pad * (vol ? 0.2 : 0.08), y = p => ((hi - p) / (hi - lo)) * ph;
  const word = (X, Y, txt, a) => s('text', { x: X, y: Y, ...a }, txt), f = v => v.toFixed(1), tags = [], svg = s('svg', { width: W, height: H, role: 'img', 'aria-label': `המחיר של ${t.symbol} בטרייד, עם הקניות, המכירות והסטופים` });
  /* מה שחורג מהגרף נחתך בקצה */
  const frame = s('svg', { x: 0, y: 0, width: W - R, height: ph, overflow: 'hidden' });
  svg.append(frame);
  const a = at(t.start), z = t.open ? N - 1 : at(t.end);
  frame.append(s('rect', { x: f(x(a) - st / 2), y: 0, width: f(x(z) - x(a) + st), height: ph, fill: 'var(--accent)', opacity: 0.07 }));

  if (vol) { const mv = Math.max(...B.map(b => b.v || 0)) || 1; B.forEach((b, i) => { if (b.v) { const k = (b.v / mv) * ph * 0.15; frame.append(s('rect', { x: f(x(i0 + i) - st * 0.36), y: f(ph - k), width: f(st * 0.72), height: f(k), fill: b.px >= (b.o || b.px) ? 'var(--up)' : 'var(--down)', opacity: 0.28 })); } }); }
  /* ימים בלי נר (ישנים, או קו סגירות) = קו, שנמשך עד הנר הראשון */
  let line = '';
  B.forEach((b, i) => { if (!candle(b) || (i && !candle(B[i - 1]))) line += `${line && i && !candle(B[i - 1]) ? 'L' : 'M'}${f(x(i0 + i))} ${f(y(b.px))}`; });
  if (line) frame.append(s('path', { d: line, fill: 'none', stroke: 'var(--fg-2)', 'stroke-width': 1.7, 'stroke-linejoin': 'round' }));
  B.forEach((b, i) => {
    if (!candle(b)) return;
    const c = b.px >= b.o ? 'var(--up)' : 'var(--down)', y0 = y(Math.max(b.o, b.px)), y1 = y(Math.min(b.o, b.px)), X = x(i0 + i), w = Math.max(1, Math.min(st * 0.68, st - 1));
    frame.append(s('path', { d: `M${f(X)} ${f(y(b.h))}V${f(y(b.l))}`, stroke: c }), s('rect', { x: f(X - w / 2), y: f(y0), width: f(w), height: f(Math.max(1, y1 - y0)), fill: c }));
  });

  lines.forEach(([k, c, w, name]) => {
    let d = '';
    B.forEach((b, i) => { if (b[k] && y(b[k]) > -20 && y(b[k]) < ph) d += `${d ? 'L' : 'M'}${f(x(i0 + i))} ${f(y(b[k]))}`; });
    if (!d) return;
    frame.append(s('path', { d, fill: 'none', stroke: c, 'stroke-width': w, 'stroke-linejoin': 'round' }));
    const v = B[n - 1][k]; if (v > lo && v < hi) tags.push([y(v), name, c, false]);
  });
  /* קו שמתחיל בתאריך מסוים מצויר ממנו והלאה */
  const from = l => (l.from > first ? Math.max(0, x(at(l.from))) : 0);
  flat.filter(l => l.to > 0 && from(l) < W - R).forEach(l => {
    const y0 = y(Math.max(l.price, l.to)), y1 = y(Math.min(l.price, l.to));
    frame.append(s('rect', { x: f(from(l)), y: f(y0), width: f(W - R - from(l)), height: f(Math.max(1, y1 - y0)), fill: 'var(--cmp-3)', 'fill-opacity': 0.18, stroke: 'var(--cmp-3)', 'stroke-opacity': 0.5 }));
    [l.price, l.to].filter(p => p > lo && p < hi).forEach(p => tags.push([y(p), tag(p), 'var(--cmp-3)', true]));
  });
  sloped.forEach(P => {
    const d = P.map((p, i) => (p === null ? '' : `${i && P[i - 1] !== null ? 'L' : 'M'}${f(x(i0 + i))} ${f(y(p))}`)).join(''), end = P[n - 1];
    if (d) frame.append(s('path', { d, fill: 'none', stroke: 'var(--cmp-3)', 'stroke-width': 2, class: 'tc-line' }));
    if (end > lo && end < hi) tags.push([y(end), tag(end), 'var(--cmp-3)', true]);
  });
  flat.filter(l => !(l.to > 0) && l.price > lo && l.price < hi && from(l) < W - R).forEach(l => { frame.append(s('line', { x1: from(l), x2: W - R, y1: y(l.price), y2: y(l.price), stroke: 'var(--cmp-3)', 'stroke-width': 2 })); tags.push([y(l.price), tag(l.price), 'var(--cmp-3)', true]); });
  stops.forEach((q, k) => {
    const X = x(at(q.date)), next = stops[k + 1], Y = y(q.price), end = next ? x(at(next.date)) : Math.max(x(z), X);
    if (Y < 0 || Y > ph || X > W - R || end < 0) return;
    frame.append(s('path', { d: `M${f(X)} ${f(Y)}H${f(end)}${next && ok(next.price) ? `V${f(y(next.price))}` : ''}`, fill: 'none', stroke: 'var(--attn)', 'stroke-width': 1.5, 'stroke-dasharray': '4 3' }), s('path', { d: `M${f(X)} ${f(Y - 5.5)}l5.5 5.5-5.5 5.5-5.5-5.5Z`, fill: 'var(--attn)', stroke: 'var(--card)' }));
    if (!next) tags.push([Y, tag(q.price), 'var(--attn)', true]);
  });
  t.actions.forEach((q, k) => {
    if (!inWin(q)) return;
    const X = x(at(q.date)), Y = y(q.price), buy = q.side === 'buy';
    frame.append(tri(X, Y, 5.5, buy));
    if (!lite && t.actions.length > 1) frame.append(word(X, Y + (buy ? 22 : -14), String(k + 1), { 'text-anchor': 'middle', class: 'tc-n' }));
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
  const long = Date.parse(last) - Date.parse(first) > 320 * 86400000, when = long ? monthly : short;
  B.forEach((b, i) => { const X = x(i0 + i); if (X - lx > 58 && X > 16 && X < W - R - 14) { lx = X; svg.append(word(lx, H - 5, when(b.date), { 'text-anchor': 'middle' })); } });

  if (held && t.actions.length) {
    const y0 = ph + 18, hh = held - 22, most = Math.max(...t.actions.map(q => q.held), 0.0001), Q = v => y0 + hh - (v / most) * hh, end = x(z), pane = s('svg', { x: 0, y: ph, width: W - R, height: held, overflow: 'hidden' }), Qp = v => Q(v) - ph;
    let d = `M${f(x(at(t.actions[0].date)))} ${f(Qp(0))}`;
    t.actions.forEach(q => { d += `H${f(x(at(q.date)))}V${f(Qp(q.held))}`; });
    pane.append(s('path', { d: `${d}H${f(end)}V${f(Qp(0))}Z`, fill: 'var(--fg)', 'fill-opacity': 0.1, stroke: 'var(--fg)', 'stroke-width': 1.2 }));
    svg.append(s('line', { x1: 0, x2: W - R, y1: Q(0), y2: Q(0), class: 'grid' }), pane, word(2, y0 + 8, 'כמות מוחזקת', { class: 'tc-l' }), word(W - R + 7, Q(most) + 6, fq(most, 1)));
  }

  if (read) {
    const hair = s('line', { y1: 0, y2: ph, stroke: 'var(--muted)', 'stroke-dasharray': '3 3', visibility: 'hidden' });
    const say = b => { read.textContent = candle(b) ? `${day(b.date)}  פתיחה ${usd(b.o, { digits: 2 })}  גבוה ${usd(b.h, { digits: 2 })}  נמוך ${usd(b.l, { digits: 2 })}  סגירה ${usd(b.px, { digits: 2 })}` : `${day(b.date)}  סגירה ${usd(b.px, { digits: 2 })}`; };
    say(B[n - 1]); svg.append(hair);
    svg.addEventListener('pointermove', e => { const i = Math.max(i0, Math.min(i1 - 1, Math.round(wa + (e.clientX - svg.getBoundingClientRect().left) / st - 0.5))); ['x1', 'x2'].forEach(k => hair.setAttribute(k, x(i))); hair.setAttribute('visibility', 'visible'); say(all_[i]); });
    svg.addEventListener('pointerleave', () => { hair.setAttribute('visibility', 'hidden'); say(B[n - 1]); });
  }
  return svg;
}

/* גרירה = הזזה, גלגלת או צביטה = זום. המאזינים על הקופסה, כי ה-svg מוחלף בכל ציור.
   בטופס (lite) הגלגלת נשארת לגלילה, ורק צביטה מקרבת. */
function gestures(el, S, { lite, change }) {
  const pts = new Map(), width = () => Math.max(1, el.clientWidth - 52), frac = X => Math.max(0, Math.min(1, (X - el.getBoundingClientRect().left) / width()));
  const span = () => S.win[1] - S.win[0], gap = () => { const [p, q] = [...pts.values()]; return [Math.abs(p - q) || 1, (p + q) / 2]; };
  el.addEventListener('wheel', e => {
    const side = Math.abs(e.deltaX) > Math.abs(e.deltaY);
    if (lite && !side && !e.ctrlKey) return;
    e.preventDefault();
    const k = e.deltaMode === 1 ? 16 : 1;
    change(side ? panView(S.win, e.deltaX * k / width() * span(), S.all.length) : zoomView(S.win, Math.exp(Math.max(-60, Math.min(60, e.deltaY * k)) * (e.ctrlKey ? 0.012 : 0.0035)), frac(e.clientX), S.all.length));
  }, { passive: false });
  el.addEventListener('pointerdown', e => { if (e.button) return; pts.set(e.pointerId, e.clientX); el.setPointerCapture(e.pointerId); el.classList.add('grab'); });
  el.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId)) return;
    const was = pts.get(e.pointerId);
    if (pts.size === 1) { pts.set(e.pointerId, e.clientX); if (e.clientX !== was) change(panView(S.win, (was - e.clientX) / width() * span(), S.all.length)); return; }
    const [d0, c0] = gap(); pts.set(e.pointerId, e.clientX); const [d1, c1] = gap();
    change(panView(zoomView(S.win, d0 / d1, frac(c1), S.all.length), (c0 - c1) / width() * span(), S.all.length));
  });
  const up = e => { pts.delete(e.pointerId); if (!pts.size) el.classList.remove('grab'); };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  el.addEventListener('dblclick', () => change(openView(S.all, S.t, S.res), ''));
}

export function tradeChart(t, bars, { lite = false, stops = null, levels = null } = {}) {
  const data = { lite, stops: (stops || t.stops.map(e => ({ date: e.date, price: e.stop.price }))).filter(q => q.price > 0), levels: (levels || t.doc.levels).map(l => ({ ...l, to: Number(l.to) || 0 })).filter(l => l.price > 0) };
  const key = `${lite ? 'f' : 'p'}:${t.symbol}:${t.start}`, saved = views.get(key) || { res: 'd', range: '' };
  const S = { t, res: saved.res, range: saved.range, days: bars.map(b => b.date), all: resample(bars, saved.res), win: null };
  /* חלון שנגע בקצה הימני נשאר צמוד אליו גם כשנוספים ימים */
  S.win = saved.win ? panView(saved.win, saved.atEnd ? S.all.length : 0, S.all.length) : openView(S.all, t, S.res);
  const remember = () => views.set(key, { res: S.res, range: S.range, win: S.win, atEnd: S.win[1] >= S.all.length });
  const read = lite ? null : h('div', { class: 'tc-read', dir: 'rtl' }), view = plot((W, H) => draw(t, S, W, H, { ...data, read }), lite ? 'tc-box lite' : 'tc-box');
  let frame = 0;
  const repaint = () => { if (!frame) frame = requestAnimationFrame(() => { frame = 0; view.paint(); }); };
  const seg = (items, on, pick, label) => h('div', { class: 'seg', role: 'group', 'aria-label': label }, items.map(([k, l]) => h('button', { type: 'button', 'data-k': k, 'aria-pressed': String(on === k), onclick: () => pick(k) }, l)));
  const press = () => [[resSeg, S.res], [rangeSeg, S.range]].forEach(([el, on]) => el.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.k === on))));
  const change = (win, range = '') => { S.win = win; S.range = range; remember(); press(); repaint(); };
  const resSeg = seg(RES, S.res, k => { if (k === S.res) return; const next = resample(bars, k), win = remapView(S.all, S.win, next); S.res = k; S.all = next; change(win[1] - win[0] < 40 ? clampView([win[1] - 40, win[1]], next.length) : win, win[1] - win[0] < 40 ? '' : S.range); names(); }, 'רזולוציה');
  const rangeSeg = seg(RANGES, S.range, k => change(rangeView(S.all, t, k, S.res), k), 'תקופה');
  const zoom = (f, sign, label) => h('button', { type: 'button', class: 'tc-zoom', 'aria-label': label, title: label, onclick: () => change(zoomView(S.win, f, 1, S.all.length)) }, sign);
  const bar = h('div', { class: 'tc-bar' }, resSeg, rangeSeg, h('span', { class: 'tc-zooms' }, zoom(0.7, '+', 'להתקרב'), zoom(1.45, '−', 'להתרחק')));
  let names = () => {};
  view.el.title = lite ? 'גרירה מזיזה, צביטה מקרבת' : 'גרירה מזיזה, גלגלת או צביטה מקרבות, לחיצה כפולה חוזרת להתחלה';
  gestures(view.el, S, { lite, change });
  if (lite) return h('div', { class: 'tc' }, bar, view.el);
  const full = bars.some(candle);
  const toggle = (k, label, c) => h('button', { type: 'button', 'aria-pressed': String(show[k]), onclick: e => { show[k] = !show[k]; e.currentTarget.setAttribute('aria-pressed', String(show[k])); view.paint(); } }, h('i', { style: { background: c } }), h('span', null, label));
  const mark = (kid, label) => h('span', null, s('svg', { width: 13, height: 13, 'aria-hidden': 'true' }, kid), label);
  const m50 = toggle('ma50', 'ממוצע 50', 'var(--ma-50)'), m150 = toggle('ma150', 'ממוצע 150', 'var(--accent)');
  names = () => { const unit = S.res === 'd' ? '' : ` ${RES.find(r => r[0] === S.res)[3]}`; m50.lastChild.textContent = `ממוצע 50${unit}`; m150.lastChild.textContent = `ממוצע 150${unit}`; [[m50, 'ma50'], [m150, 'ma150']].forEach(([el, k]) => { el.style.display = S.all.some(b => b[k]) ? '' : 'none'; }); };
  names();
  return h('div', { class: 'tc' }, bar,
    h('div', { class: 'tc-key' }, m50, m150, full ? toggle('vol', 'מחזור', 'var(--line-strong)') : null,
      mark(tri(6.5, 1, 5, true), 'קנייה'), mark(tri(6.5, 12, 5, false), 'מכירה'), mark(s('path', { d: 'M6.5 1l5.5 5.5-5.5 5.5-5.5-5.5Z', fill: 'var(--attn)' }), 'סטופ'), full ? null : h('span', { class: 'muted' }, 'קו סגירות')),
    read, view.el);
}
