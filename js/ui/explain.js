/* ================================================================
   EXPLAIN — "?" ליד כותרת: משפט פשוט שאומר מה המספר ואיך הוא חושב.
   (יועד, 24.12.2026: "לא הבנתי משמעויות של נתונים בכל מיני קוביות".)
   נפתח בלחיצה, נסגר בלחיצה בחוץ או ב-Esc (popover של הדפדפן).
   ================================================================ */
import { h } from './dom.js';

let n = 0;
export function explain(title, ...body) {
  const id = `ex-${++n}`;
  const btn = h('button', { type: 'button', class: 'ex', 'aria-label': `מה זה: ${title}`, popovertarget: id }, '?');
  const box = h('div', { id, class: 'ex-box', popover: 'auto', dir: 'rtl' }, h('b', null, title), body.map(b => (b instanceof Node ? b : h('p', null, b))));
  box.addEventListener('toggle', e => {
    if (e.newState !== 'open') return;
    const r = btn.getBoundingClientRect(), W = box.offsetWidth, H = box.offsetHeight;
    box.style.left = `${Math.max(8, Math.min(innerWidth - W - 8, r.right - W + 12))}px`;
    box.style.top = `${r.bottom + 8 + H > innerHeight ? Math.max(8, r.top - H - 8) : r.bottom + 8}px`;
  });
  return h('span', { class: 'ex-w' }, btn, box);
}
