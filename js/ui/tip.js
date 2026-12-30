/* ================================================================
   TIP — כרטיס ריחוף ליד העכבר, אחד לכל הגרפים (יועד, 30.12.2026).
   לעכבר בלבד: באצבע שורת הקריאה שמעל הגרף עושה את העבודה.
   rows = [{ color, label, text }] · טקסט נכנס כ-textContent בלבד.
   ================================================================ */
import { h } from './dom.js';

let el = null;
export function hideTip() { if (el) el.classList.remove('on'); }

export function showTip(x, y, title, rows) {
  if (!el || !el.isConnected) { el = h('div', { class: 'ftip', dir: 'rtl', 'aria-hidden': 'true' }); document.body.append(el); }
  el.replaceChildren(h('b', null, title), ...rows.map(r => h('span', null,
    h('i', { style: { background: r.color ? (r.color.startsWith('--') ? `var(${r.color})` : r.color) : 'transparent' } }), r.label, h('em', { dir: 'ltr' }, r.text))));
  el.classList.add('on');
  const w = el.offsetWidth, hh = el.offsetHeight;
  el.style.left = `${Math.max(8, x + 16 + w > innerWidth - 8 ? x - w - 16 : x + 16)}px`;
  el.style.top = `${Math.max(8, y - hh - 12)}px`;
}

/* גרף שהוחלף מתחת לעכבר לא מקבל pointerleave */
['hashchange', 'scroll', 'pointerdown', 'keydown'].forEach(k => globalThis.addEventListener?.(k, hideTip, true));
