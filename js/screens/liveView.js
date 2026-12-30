/* ================================================================
   LIVE VIEW — מסך שמתעדכן לבד כשהמחיר זז, ו"נכון ל-" ליד המחיר.
   (יועד, 30.12.2026: מחירים חיים.)

   followPrices: מנוי ל-core/live.js. כשמחיר של נייר שמוצג משתנה, המסך
   מצויר מחדש, לכל היותר פעם ב-20 שניות. לא בזמן כתיבה, מגירה פתוחה,
   הסבר פתוח או עכבר על גרף: אז מחכים. הגלילה נשמרת.
   ================================================================ */
import { h } from '../ui/dom.js';
import * as live from '../core/live.js';
import { priceStamp, oldestStamp, stampText } from '../engines/quotes.js';

const MIN_GAP = 20000, RETRY = 3000, CHART_QUIET = 5000;
const CHART = 'svg, canvas, .chart, .tc, .st-plot';
const followed = new WeakMap();

/* המחירים של symbols כפי שהם עכשיו, לזיהוי שינוי */
const signature = (snap, symbols) => {
  const prices = (snap.data && snap.data.prices) || {}, sheetAt = snap.data && snap.data.tradeAt;
  return symbols.map(s => { const q = prices[s]; return q ? `${s}:${q.price}:${q.src === 'live' ? Math.floor(q.at / 60000) : sheetAt ? sheetAt.minutes : q.asOf}` : s; }).join('|');
};

function busy(el, touched) {
  const a = document.activeElement;
  return document.hidden || !!document.querySelector('.drawer') || !!document.querySelector(':popover-open')
    || (a && el.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))
    || [...el.querySelectorAll('textarea, input[type="text"], input[type="number"]')].some(x => x.value && x.value !== x.defaultValue)
    || Date.now() - touched < CHART_QUIET;
}

function keepScroll(el, draw) {
  const of = () => [...el.querySelectorAll('.panel-b, .table-wrap')];
  const was = of().map(x => [x.scrollTop, x.scrollLeft]), y = window.scrollY;
  draw();
  of().forEach((x, i) => { if (was[i]) { x.scrollTop = was[i][0]; x.scrollLeft = was[i][1]; } });
  window.scrollTo(window.scrollX, y);
}

export function stopFollow(el) {
  const f = followed.get(el);
  if (!f) return;
  clearTimeout(f.timer); f.off.abort(); followed.delete(el);
  if (f.unsub) f.unsub();
}

/* נקרא אחרי כל ציור. draw() מצייר את המסך מחדש מהמחירים של עכשיו. */
export function followPrices(el, symbols, draw) {
  let f = followed.get(el);
  const fresh = !f;
  if (fresh) {
    f = { timer: 0, last: 0, touched: 0, off: new AbortController(), unsub: null };
    const touch = e => { if (e.target.closest && e.target.closest(CHART)) f.touched = Date.now(); };
    ['pointermove', 'pointerdown', 'wheel'].forEach(k => el.addEventListener(k, touch, { signal: f.off.signal, passive: true }));
    followed.set(el, f);
  }
  f.symbols = [...new Set(symbols)]; f.draw = draw; f.drawn = signature(live.snapshot(), f.symbols); f.last = Date.now();
  live.prioritize(f.symbols);
  if (!fresh) return;
  const run = () => {
    f.timer = 0;
    if (!el.isConnected) { stopFollow(el); return; }
    if (busy(el, f.touched)) { f.timer = setTimeout(run, RETRY); return; }
    if (signature(live.snapshot(), f.symbols) !== f.drawn) keepScroll(el, f.draw);
  };
  f.unsub = live.subscribe(snap => {
    if (followed.get(el) !== f) return;
    if (!el.isConnected) { stopFollow(el); return; }
    if (!f.timer && signature(snap, f.symbols) !== f.drawn) f.timer = setTimeout(run, Math.max(0, f.last + MIN_GAP - Date.now()));
  });
}

/* ── "נכון ל-" ── symbols = הניירות שהמספר מורכב מהם; history = market.history */
export function asOfText(symbols, history) {
  const data = live.snapshot().data, prices = (data && data.prices) || {};
  const stamp = oldestStamp(symbols.map(s => priceStamp(prices[s], history && history[s], data && data.tradeAt)));
  return stamp ? `נכון ל-${stampText(stamp)}` : '';
}

export function asOfNote(symbols, history) {
  const text = asOfText(symbols, history);
  if (!text) return null;
  const snap = live.snapshot(), prices = (snap.data && snap.data.prices) || {};
  const delayed = snap.session === 'open' && symbols.some(s => !prices[s] || prices[s].src !== 'live');
  return h('small', { class: 'asof-note', title: delayed ? 'מהגיליון: גוגל מעכבת עד 20 דקות' : 'זמן העסקה של המחיר המוצג, לפי שעון ישראל' }, delayed ? `${text}, בעיכוב` : text);
}
