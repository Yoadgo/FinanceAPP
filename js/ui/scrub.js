/* ================================================================
   SCRUB — הגרף עוקב אחרי האצבע. onMove({ time, from } | null): היום
   שמתחת לאצבע או לעכבר; from = היום שממנו התחילה גרירה בעכבר, ואז
   מודדים בין שני ימים. שורת הקריאה (readout) מציגה את הערכים.
   ================================================================ */
import { h, mount, num } from './dom.js';
import { day } from '../core/format.js';

const live = new WeakMap();
export function stopScrub(box) {
  const off = live.get(box);
  if (!off) return;
  off.abort(); live.delete(box);
  box.querySelectorAll(':scope > .scrub-band').forEach(x => x.remove());
  box.classList.remove('scrub');
}

/* chart, main — מ-Lightweight Charts · data — הסדרה הראשית */
export function scrub(chart, box, main, data, onMove) {
  /* אותה קופסה מקבלת גרף חדש בכל החלפת תצוגה: המאזינים של הקודם יורדים */
  stopScrub(box);
  const off = new AbortController(), on = (k, f) => box.addEventListener(k, f, { signal: off.signal });
  live.set(box, off);
  const band = h('div', { class: 'scrub-band', hidden: true });
  box.append(band); box.classList.add('scrub');
  let from = null, last = null;
  const at = e => {
    const x = e.clientX - box.getBoundingClientRect().left - (chart.priceScale('left').width() || 0), i = chart.timeScale().coordinateToLogical(x);
    return i === null ? null : data[Math.max(0, Math.min(data.length - 1, Math.round(i)))];
  };
  const paint = (p, touch) => {
    last = p;
    if (touch) { if (p) chart.setCrosshairPosition(p.value, p.time, main); else chart.clearCrosshairPosition(); }
    const a = from && p && from.time !== p.time ? chart.timeScale().timeToCoordinate(from.time) : null, b = a === null ? null : chart.timeScale().timeToCoordinate(p.time);
    band.hidden = a === null || b === null;
    if (!band.hidden) { const L = chart.priceScale('left').width() || 0; band.style.left = `${L + Math.min(a, b)}px`; band.style.width = `${Math.abs(b - a)}px`; band.style.bottom = `${chart.timeScale().height()}px`; }
    onMove(p ? { time: p.time, from: band.hidden ? null : from.time } : null);
  };
  const touch = e => e.pointerType !== 'mouse';
  on('pointerdown', e => {
    if (e.button) return;
    const p = at(e);
    if (!p) return;
    if (!touch(e)) { from = p; window.addEventListener('pointerup', () => { from = null; if (box.isConnected) paint(last, false); }, { once: true, signal: off.signal }); }
    paint(p, touch(e));
  });
  on('pointermove', e => { const p = at(e); if (p && (p !== last || from)) paint(p, touch(e)); });
  ['pointerup', 'pointercancel'].forEach(k => on(k, e => { if (touch(e)) paint(null, true); }));
  on('pointerleave', e => { if (!touch(e)) { from = null; paint(null, false); } });
}

/* שורת הקריאה: הערך הראשון גדול. items = [{ label, color, dashed, text, cls }] · when = { time, from } | null */
export function readout(el, items, when = null, rest = '') {
  el.classList.add('scrub-read');
  mount(el, items.map((x, i) => h('span', { class: i ? '' : 'main' }, h('i', { class: x.dashed ? 'dash' : '', style: { borderColor: `var(${x.color})` } }), x.label, ' ', num(x.text, x.cls || ''))),
    h('span', { class: 'when' }, when ? (when.from ? [num(day(when.from < when.time ? when.from : when.time)), ' עד ', num(day(when.from < when.time ? when.time : when.from))] : num(day(when.time))) : rest));
}
