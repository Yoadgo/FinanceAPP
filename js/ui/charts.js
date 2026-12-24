/* ================================================================
   CHARTS — גרפים. שני כלים, לפי סוג הגרף:

   · סדרות זמן (שווי התיק, מול המדד, צבירה) — TradingView Lightweight
     Charts 5.2.1. אושרה ב-29.9.2026. נטענת מה-CDN רק כשמסך צריך גרף.
     קו חוצה עם העכבר, זום וגלילה — מה שנותן תחושה של Koyfin.
     הרישיון (Apache 2.0) מחייב ייחוס ל-TradingView; הלוגו הקטן בפינת
     הגרף הוא הייחוס, ולכן הוא נשאר.
   · גרפים קטנים וסטטיים (ספארקליין, פס חלוקה) — SVG/HTML שלנו, בלי
     ספרייה. אין סיבה לטעון 45KB בשביל קו של 88 פיקסלים.

   הצבעים נקראים מהטוקנים (css/tokens.css) ברגע הציור, כך שמצב כהה
   ומצב בהיר מקבלים את הצבעים הנכונים.
   ================================================================ */
import { h } from './dom.js';

const LWC_URL = 'https://cdn.jsdelivr.net/npm/lightweight-charts@5.2.1/dist/lightweight-charts.standalone.production.js';
let loading = null;

export function loadCharts() {
  if (globalThis.LightweightCharts) return Promise.resolve(globalThis.LightweightCharts);
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = LWC_URL;
      s.onload = () => resolve(globalThis.LightweightCharts);
      s.onerror = () => { loading = null; reject(new Error('ספריית הגרפים לא נטענה. בדוק חיבור ונסה שוב.')); };
      document.head.append(s);
    });
  }
  return loading;
}

export const token = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/* גרף סדרות זמן.
   series: [{ name, color: '--s-1', data: [{ time: 'YYYY-MM-DD', value }], kind: 'area'|'line', dashed,
              title (השם נכתב בקצה הקו, במקום מקרא),
              scale: 'left' (ציר שמאלי משלו — קו השוואה באחוזים), format (לסדרה הזו),
              markers: [{ time, position, color, shape, text }] (חצי הפקדה/משיכה) }]
   format: v => טקסט לציר ולתווית                                       */
/* zero: true — הציר מתחיל מ-0 (יתרת חוב: בלי זה ירידה קטנה נראית כמו סוף החוב).
   wheel: false — גלגלת העכבר גוללת את הדף ולא מגדילה את הגרף. */
/* סדרה עם soft: true = קו רקע: דק, חצי שקוף, בלי תווית בקצה. onHover(time | null) — לשורת ערכים. */
export async function timeChart(el, { series, format = v => v.toFixed(0), height, wheel = true, zero = false, onHover = null }) {
  const L = await loadCharts();
  if (height) el.style.height = `${height}px`;
  const grid = token('--grid'), muted = token('--muted'), fg = token('--fg-2');
  const chart = L.createChart(el, {
    autoSize: true,
    layout: { background: { type: 'solid', color: 'transparent' }, textColor: muted, fontFamily: token('--mono') || 'monospace', fontSize: 11 },
    grid: { vertLines: { color: grid }, horzLines: { color: grid } },
    rightPriceScale: { borderColor: grid, scaleMargins: { top: 0.08, bottom: 0.04 } },
    leftPriceScale: { visible: series.some(s => s.scale === 'left'), borderColor: grid, scaleMargins: { top: 0.08, bottom: 0.04 } },
    timeScale: { borderColor: grid, timeVisible: false, rightOffset: 2 },
    crosshair: { mode: 0, vertLine: { color: fg, width: 1, style: 3, labelBackgroundColor: token('--chrome') }, horzLine: { color: fg, width: 1, style: 3, labelBackgroundColor: token('--chrome') } },
    /* בלי priceFormatter גלובלי: הוא דורס את הפורמט של כל ציר, וקו השוואה באחוזים
       על הציר השמאלי היה מקבל "$-11". כל סדרה נושאת priceFormat משלה. */
    localization: { locale: 'he-IL' },
    handleScale: { axisPressedMouseMove: false, mouseWheel: wheel },
    handleScroll: { mouseWheel: wheel },
  });
  series.forEach(s => {
    const full = s.color.startsWith('--') ? token(s.color) : s.color, color = s.soft ? hexA(full, .85) : full;
    const opts = { color, lineColor: color, lineWidth: s.soft ? 1 : 2, priceLineVisible: false, lastValueVisible: !s.soft, crosshairMarkerVisible: !s.soft, title: s.title || '', lineStyle: s.dashed ? 2 : 0,
      priceFormat: { type: 'custom', formatter: s.format || format }, ...(s.scale === 'left' ? { priceScaleId: 'left' } : {}),
      ...(zero ? { autoscaleInfoProvider: original => { const r = original(); return r && r.priceRange ? { ...r, priceRange: { ...r.priceRange, minValue: Math.min(0, r.priceRange.minValue) } } : r; } } : {}) };
    const ser = s.kind === 'area'
      ? chart.addSeries(L.AreaSeries, { ...opts, topColor: hexA(color, .22), bottomColor: hexA(color, 0) })
      : chart.addSeries(L.LineSeries, opts);
    ser.setData(s.data);
    if (s.markers && s.markers.length && L.createSeriesMarkers) L.createSeriesMarkers(ser, snapMarkers(s.markers, s.data));
  });
  if (onHover) chart.subscribeCrosshairMove(p => onHover(p && p.time !== undefined ? isoTime(p.time) : null));
  chart.timeScale().fitContent();
  return chart;
}

/* הזמן חוזר כמחרוזת, כ-{ year, month, day } או כחותמת שניות — לפי הגרסה וסוג הקלט */
const isoTime = t => (typeof t === 'string' ? t : typeof t === 'number' ? new Date(t * 1000).toISOString().slice(0, 10)
  : t && t.year ? `${t.year}-${String(t.month).padStart(2, '0')}-${String(t.day).padStart(2, '0')}` : null);

/* גרף רווח נטו + ירידה מהשיא — שני חלונות (panes) באותו גרף, כך שציר הזמן,
   הקו החוצה, הזום והגלילה משותפים בלי סנכרון ידני (Lightweight Charts 5).
     למעלה (~70%): רווח נטו ($) + קו מדרגות מקווקו של השיא, ועליהם קווי השוואה
                   באחוזים מתחילת הטווח על הציר השמאלי (אם נבחרו).
     למטה  (~30%): ירידה מהשיא (%), הציר העליון נעול על 0%, מילוי אדום כלפי מטה.
   pnl, hwm, dd: [{ time, value }] · overlays: [{ color, data, format }]
   onHover(time | null) — לשורת הערכים מעל הגרף. */
export async function pnlChart(el, { pnl, hwm, dd, markers = [], overlays = [], format, onHover }) {
  const L = await loadCharts();
  const grid = token('--grid'), muted = token('--muted'), fg = token('--fg-2');
  const pctF = v => `${v.toFixed(Math.abs(v) < 10 ? 1 : 0)}%`;
  const chart = L.createChart(el, {
    autoSize: true,
    layout: { background: { type: 'solid', color: 'transparent' }, textColor: muted, fontFamily: token('--mono') || 'monospace', fontSize: 11,
      panes: { separatorColor: grid, separatorHoverColor: grid, enableResize: false } },
    grid: { vertLines: { color: grid }, horzLines: { color: grid } },
    rightPriceScale: { borderColor: grid, scaleMargins: { top: 0.08, bottom: 0.06 } },
    leftPriceScale: { visible: overlays.length > 0, borderColor: grid, scaleMargins: { top: 0.08, bottom: 0.06 } },
    timeScale: { borderColor: grid, timeVisible: false, rightOffset: 2 },
    crosshair: { mode: 0, vertLine: { color: fg, width: 1, style: 3, labelBackgroundColor: token('--chrome') }, horzLine: { color: fg, width: 1, style: 3, labelBackgroundColor: token('--chrome') } },
    localization: { locale: 'he-IL' },                // בלי priceFormatter גלובלי — ר' timeChart
    handleScale: { axisPressedMouseMove: false },
  });
  const blue = token('--s-1'), down = token('--down');
  const pnlSer = chart.addSeries(L.AreaSeries, { lineColor: blue, topColor: hexA(blue, 0.18), bottomColor: hexA(blue, 0), lineWidth: 2,
    priceLineVisible: false, lastValueVisible: true, priceFormat: { type: 'custom', formatter: format } }, 0);
  pnlSer.setData(pnl);
  /* קו אפס — רווח מתחת לו = הפסד על כל הכסף שהושקע */
  pnlSer.createPriceLine({ price: 0, color: muted, lineWidth: 1, lineStyle: 1, axisLabelVisible: false });
  if (markers.length && L.createSeriesMarkers) L.createSeriesMarkers(pnlSer, snapMarkers(markers, pnl));
  const hwmSer = chart.addSeries(L.LineSeries, { color: fg, lineWidth: 1, lineStyle: 2, lineType: 1, priceLineVisible: false, lastValueVisible: false,
    crosshairMarkerVisible: false, priceFormat: { type: 'custom', formatter: format } }, 0);
  hwmSer.setData(hwm);
  overlays.forEach(o => {
    const c = o.color.startsWith('--') ? token(o.color) : o.color;
    chart.addSeries(L.LineSeries, { color: c, lineWidth: 2, priceLineVisible: false, lastValueVisible: true, priceScaleId: 'left',
      priceFormat: { type: 'custom', formatter: o.format || pctF } }, 0).setData(o.data);
  });
  /* Baseline על 0: הכול מתחת לקו הבסיס — מילוי אדום מ-0 ועד הקו */
  const ddSer = chart.addSeries(L.BaselineSeries, {
    baseValue: { type: 'price', price: 0 },
    topLineColor: down, topFillColor1: hexA(down, 0), topFillColor2: hexA(down, 0),
    bottomLineColor: down, bottomFillColor1: hexA(down, 0.08), bottomFillColor2: hexA(down, 0.32),
    lineWidth: 1, priceLineVisible: false, lastValueVisible: true, priceFormat: { type: 'custom', formatter: pctF },
    /* הציר העליון נעול על 0% — ירידה מהשיא אף פעם לא חיובית, ו-0 הוא "בשיא" */
    autoscaleInfoProvider: original => { const r = original(); if (!r || !r.priceRange) return r; return { ...r, priceRange: { minValue: Math.min(r.priceRange.minValue, -1), maxValue: 0 } }; },
  }, 1);
  ddSer.setData(dd);
  chart.priceScale('right', 1).applyOptions({ scaleMargins: { top: 0.04, bottom: 0.04 }, borderColor: grid });
  const panes = chart.panes();
  if (panes[0] && panes[0].setStretchFactor) { panes[0].setStretchFactor(0.7); panes[1].setStretchFactor(0.3); }
  if (onHover) chart.subscribeCrosshairMove(p => onHover(p && p.time !== undefined ? isoTime(p.time) : null));
  chart.timeScale().fitContent();
  return chart;
}

/* גרף נייר: קו סגירות + נקודות קנייה (ירוק) ומכירה (אדום) + קו מקווקו של העלות הממוצעת של מה שעדיין מוחזק.
   closes: [{ date, close }] · markers: [{ date, side, qty, price, size }]
   נקודה בתאריך שאין לו סגירה (סוף שבוע, חור) נצמדת לסגירה הקודמת. */
/* overlays: [{ color, data: [{ time, value }] }] — קווי השוואה. כשיש כאלה
   המסך שולח את הכול באחוזים מתחילת הטווח (גם closes ו-avgCost) ו-format של אחוז. */
export async function tradeChart(el, { closes, markers = [], avgCost = null, height = 300, overlays = [], format = null, onHover = null }) {
  const L = await loadCharts();
  if (height) el.style.height = `${height}px`;
  const grid = token('--grid'), muted = token('--muted'), fg = token('--fg-2');
  const fmt = format || (v => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const chart = L.createChart(el, {
    autoSize: true,
    layout: { background: { type: 'solid', color: 'transparent' }, textColor: muted, fontFamily: token('--mono') || 'monospace', fontSize: 11 },
    grid: { vertLines: { color: grid }, horzLines: { color: grid } },
    rightPriceScale: { borderColor: grid, scaleMargins: { top: 0.1, bottom: 0.08 } },
    timeScale: { borderColor: grid, timeVisible: false, rightOffset: 4 },
    crosshair: { mode: 0, vertLine: { color: fg, width: 1, style: 3, labelBackgroundColor: token('--chrome') }, horzLine: { color: fg, width: 1, style: 3, labelBackgroundColor: token('--chrome') } },
    localization: { priceFormatter: fmt, locale: 'he-IL' },
    handleScale: { axisPressedMouseMove: false },
  });
  const line = token('--s-1') || '#2563eb';
  const ser = chart.addSeries(L.AreaSeries, { lineColor: line, topColor: hexA(line, 0.16), bottomColor: hexA(line, 0), lineWidth: 2, priceLineVisible: false, lastValueVisible: true, priceFormat: { type: 'custom', formatter: fmt } });
  const data = closes.map(c => ({ time: c.date, value: c.close }));
  ser.setData(data);
  const times = data.map(d => d.time);
  const snap = date => { let t = null; for (const x of times) { if (x <= date) t = x; else break; } return t || times[0]; };
  const up = token('--up'), down = token('--down');
  /* נקודות (monthDots): במחיר הביצוע, גודל לפי הכמות. באחוזים אין מחיר ביצוע על הציר, והנקודה יושבת על הקו. */
  if (markers.length && L.createSeriesMarkers) {
    L.createSeriesMarkers(ser, markers.map(m => ({
      time: snap(m.date), color: m.side === 'buy' ? up : down, shape: 'circle', size: 0.5 + 1.5 * (m.size ?? 0.3),
      ...(format ? { position: 'inBar' } : { position: 'atPriceMiddle', price: m.price }),
    })).sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0)));
  }
  if (onHover) chart.subscribeCrosshairMove(e => { const v = e.time && e.seriesData.get(ser); onHover(v ? { time: String(e.time), value: v.value } : null); });
  if (avgCost !== null && (format ? isFinite(avgCost) : avgCost > 0)) ser.createPriceLine({ price: avgCost, color: fg, lineWidth: 1, lineStyle: 2, axisLabelVisible: true, title: 'עלות' });
  overlays.forEach(o => {
    const c = o.color.startsWith('--') ? token(o.color) : o.color;
    chart.addSeries(L.LineSeries, { color: c, lineWidth: 2, priceLineVisible: false, lastValueVisible: true, priceFormat: { type: 'custom', formatter: fmt } }).setData(o.data);
  });
  chart.timeScale().fitContent();
  return chart;
}

/* גרף עמודות לרווח לפי תקופה: ירוק מעל 0, אדום מתחת.
   bars: [{ time: 'YYYY-MM-DD', value }] */
export async function barChart(el, { bars, format = v => v.toFixed(0), height = 260 }) {
  const L = await loadCharts();
  el.style.height = `${height}px`;
  const grid = token('--grid'), muted = token('--muted'), fg = token('--fg-2');
  const chart = L.createChart(el, {
    autoSize: true,
    layout: { background: { type: 'solid', color: 'transparent' }, textColor: muted, fontFamily: token('--mono') || 'monospace', fontSize: 11 },
    grid: { vertLines: { visible: false }, horzLines: { color: grid } },
    rightPriceScale: { borderColor: grid, scaleMargins: { top: 0.08, bottom: 0.08 } },
    timeScale: { borderColor: grid, timeVisible: false, rightOffset: 1 },
    crosshair: { mode: 0, vertLine: { color: fg, width: 1, style: 3, labelBackgroundColor: token('--chrome') }, horzLine: { color: fg, width: 1, style: 3, labelBackgroundColor: token('--chrome') } },
    localization: { priceFormatter: format, locale: 'he-IL' },
    handleScale: { axisPressedMouseMove: false },
  });
  const up = token('--up'), down = token('--down');
  const ser = chart.addSeries(L.HistogramSeries, { priceLineVisible: false, lastValueVisible: false, priceFormat: { type: 'custom', formatter: format }, base: 0 });
  ser.setData(bars.map(b => ({ time: b.time, value: b.value, color: b.value >= 0 ? up : down })));
  chart.timeScale().fitContent();
  return chart;
}

/* מקרא לגרף — HTML ולא בתוך הקנבס, כדי שיהיה בעברית ונגיש. */
export function legend(items) {
  return h('div', { class: 'legend' }, items.map(i =>
    h('span', null, h('i', { style: { background: i.color.startsWith('--') ? `var(${i.color})` : i.color, ...(i.dashed ? { backgroundImage: 'none', height: '0', borderTop: `2px dashed var(${i.color})` } : {}) } }), i.label)));
}

/* פלטת קטגוריות — לעוגת החלוקה. הצבע לפי המקום בדירוג. */
export const PALETTE = ['#2563eb', '#7c3aed', '#0891b2', '#f59e0b', '#db2777', '#16a34a', '#64748b', '#ea580c', '#0d9488', '#9333ea'];

/* עוגת חלוקה: עד max פרוסות גדולות + "אחרים". SVG, בלי ספרייה.
   parts = [{ label, value }] */
export function donut(parts, { max = 5, label = 'חלוקה' } = {}) {
  const sorted = parts.filter(p => p.value > 0).sort((a, b) => b.value - a.value);
  /* נייר בודד שנשאר מוצג בשמו, לא כ"אחרים (1)" */
  const n = sorted.length === max + 1 ? max + 1 : max;
  const top = sorted.slice(0, n);
  const rest = sorted.slice(n).reduce((s, p) => s + p.value, 0);
  if (rest > 0) top.push({ label: `אחרים (${sorted.length - n})`, value: rest, other: true });
  const total = top.reduce((s, p) => s + p.value, 0) || 1;
  const share = p => (p.value / total) * 100;
  const color = (p, i) => (p.other ? '#94a3b8' : PALETTE[i % PALETTE.length]);
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 42 42');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `${label}: ${top.map(p => `${p.label} ${share(p).toFixed(1)}%`).join(', ')}`);
  let at = 0;
  top.forEach((p, i) => {
    const c = document.createElementNS(NS, 'circle'), w = share(p), gap = top.length > 1 ? Math.min(0.6, w / 3) : 0;
    Object.entries({ cx: 21, cy: 21, r: 15.9155, fill: 'none', stroke: color(p, i), 'stroke-width': 7, pathLength: 100,
      'stroke-dasharray': `${w - gap} ${100 - w + gap}`, 'stroke-dashoffset': -at, transform: 'rotate(-90 21 21)' }).forEach(([k, v]) => c.setAttribute(k, v));
    svg.append(c);
    at += w;
  });
  return h('div', { class: 'donut' }, svg,
    h('ul', null, top.map((p, i) => h('li', null, h('i', { style: { background: color(p, i) } }), h('span', null, p.label),
      h('span', { class: 'num', dir: 'ltr' }, `${share(p).toFixed(1)}%`)))));
}

/* סמן חייב לשבת על זמן שקיים בסדרה — נצמד לנקודה האחרונה שלפניו (או הראשונה). */
function snapMarkers(markers, data) {
  const times = data.map(d => d.time);
  if (!times.length) return [];
  const snap = t => { let x = null; for (const y of times) { if (y <= t) x = y; else break; } return x || times[0]; };
  return markers.map(m => ({ ...m, time: snap(m.time), color: m.color && m.color.startsWith('--') ? token(m.color) : m.color }))
    .sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0));
}

function hexA(hex, a) {
  const m = String(hex).trim().match(/^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  if (!m) return hex;
  return `rgba(${parseInt(m[1], 16)}, ${parseInt(m[2], 16)}, ${parseInt(m[3], 16)}, ${a})`;
}
