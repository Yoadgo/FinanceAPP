/* ================================================================
   GESTURES — מחוות: מגירה שנגררת, החלקה על שורה, החלקה בין חודשים.
   כל מחווה היא קיצור דרך: לאישור, לחודש ולסגירה יש גם כפתור גלוי. גרירה אופקית לא
   חוסמת גלילה (touch-action: pan-y ב-CSS), ועובדת גם בעכבר.
   ================================================================ */
import { h } from './dom.js';
import { EASE, still, phone } from './motion.js';

/* גרירה אופקית. move(dx) · end(dx, מהירות בפיקסלים לאלפית שנייה) */
function dragX(el, { move, end, skip = '' }) {
  let id = null, x0, y0, live = false, px, pt, v;
  const stop = () => { id = null; window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp); window.removeEventListener('pointercancel', onUp); };
  const onMove = e => {
    if (e.pointerId !== id) return;
    const dx = e.clientX - x0;
    if (!live) {
      if (Math.abs(dx) < 8 && Math.abs(e.clientY - y0) < 8) return;
      if (Math.abs(dx) < Math.abs(e.clientY - y0)) { stop(); return; }
      live = true; getSelection().removeAllRanges(); el.classList.add('dragging');
    }
    const dt = e.timeStamp - pt;
    if (dt > 0) { v = (e.clientX - px) / dt; px = e.clientX; pt = e.timeStamp; }
    move(dx);
  };
  const onUp = e => {
    if (e.pointerId !== id) return;
    const dx = e.clientX - x0, was = live;
    stop();
    if (!was) return;
    live = false; el.classList.remove('dragging');
    /* הלחיצה שאחרי גרירה אינה לחיצה */
    const eat = c => { c.stopPropagation(); c.preventDefault(); };
    window.addEventListener('click', eat, { capture: true, once: true });
    setTimeout(() => window.removeEventListener('click', eat, true), 50);
    if (e.type === 'pointercancel') end(0, 0); else end(dx, e.timeStamp - pt > 80 ? 0 : v);
  };
  el.addEventListener('pointerdown', e => {
    if (id !== null || e.button || (skip && e.target.closest(skip))) return;
    id = e.pointerId; x0 = px = e.clientX; y0 = e.clientY; pt = e.timeStamp; v = 0; live = false;
    window.addEventListener('pointermove', onMove); window.addEventListener('pointerup', onUp); window.addEventListener('pointercancel', onUp);
  });
  el.addEventListener('dragstart', e => e.preventDefault());
}

/* ── שורה: ימינה = right.run, שמאלה = left.run. right / left = { text, run } או null ── */
const HINT = 'swipe-hint';
export function swipeRow(row, { right = null, left = null }) {
  if (!right && !left) return row;
  row.classList.add('sw');
  const say = { r: h('span', null, right && right.text), l: h('span', null, left && left.text) }, under = h('div', { class: 'sw-under', 'aria-hidden': 'true', dir: 'ltr' }, say.r, say.l);
  const kids = [...row.children];
  row.prepend(under);
  const at = x => kids.forEach(k => { k.style.transform = x ? `translateX(${x}px)` : ''; });
  const side = dx => { under.classList.toggle('ok', dx > 0); say.r.hidden = !(dx > 0); say.l.hidden = !(dx < 0); };
  const back = dx => { at(0); row.classList.remove('moving'); if (!still()) kids.forEach(k => k.animate([{ transform: `translateX(${dx}px)` }, { transform: 'none' }], { duration: 320, easing: EASE })); };
  let busy = false;
  const go = async (act, dx) => {
    if (busy) return;
    busy = true;
    if (!still()) {
      const s = Math.sign(dx), W = row.clientWidth;
      await Promise.all(kids.map(k => k.animate([{ transform: `translateX(${dx}px)` }, { transform: `translateX(${s * W * 1.05}px)` }], { duration: 260, easing: 'ease-in', fill: 'forwards' }).finished)).catch(() => {});
      row.style.overflow = 'hidden';
      await row.animate([{ height: `${row.offsetHeight}px`, opacity: 1 }, { height: '0px', opacity: 0 }], { duration: 260, easing: EASE, fill: 'forwards' }).finished.catch(() => {});
    }
    act.run();
  };
  dragX(row, {
    move: dx => { if (busy) return; row.classList.add('moving'); side(dx); at((dx > 0 ? right : left) ? dx : dx * 0.15); },
    end: (dx, v) => { const act = dx > 0 ? right : left; if (act && (Math.abs(dx) > row.clientWidth * 0.32 || (Math.abs(v) > 0.6 && Math.abs(dx) > 40 && v * dx > 0))) go(act, dx); else back(act ? dx : dx * 0.15); },
  });
  /* פעם אחת לכל מכשיר מגע: השורה זזה מעט ומראה מה מסתתר */
  if (right && matchMedia('(pointer: coarse)').matches && !still()) requestAnimationFrame(() => {
    try { if (localStorage.getItem(HINT) || !row.isConnected) return; localStorage.setItem(HINT, '1'); } catch { return; }
    row.classList.add('moving'); side(1);
    Promise.all(kids.map(k => k.animate([{ transform: 'none' }, { transform: 'translateX(120px)', offset: 0.35 }, { transform: 'translateX(120px)', offset: 0.65 }, { transform: 'none' }], { duration: 1700, delay: 700, easing: 'ease-in-out' }).finished)).catch(() => {}).then(() => row.classList.remove('moving'));
  });
  return row;
}

/* ── חודש: גרירה ימינה = החודש הקודם, כמו הזזה של הגרף. older / newer = פעולה או null ──
   הפעולה מציירת את המסך מחדש; root = הקונטיינר שבו נמצא החלק החדש. */
export function swipeMonth(panel, { older, newer, root }) {
  const body = panel.querySelector('.panel-b');
  panel.classList.add('mon');
  const go = (act, s, dx = 0) => {
    act();
    const next = root.querySelector('.mon .panel-b');
    if (next && !still()) next.animate([{ transform: `translateX(${-s * (dx ? 60 : 36)}px)`, opacity: 0.2 }, { transform: 'none', opacity: 1 }], { duration: 420, easing: EASE });
  };
  dragX(body, {
    skip: '.seg, input, select',
    move: dx => { const act = dx > 0 ? older : newer; body.style.transform = `translateX(${act ? dx * 0.6 : dx * 0.15}px)`; body.style.opacity = act ? String(1 - Math.min(0.6, Math.abs(dx) / 400)) : ''; },
    end: (dx, v) => {
      const act = dx > 0 ? older : newer;
      body.style.transform = ''; body.style.opacity = '';
      if (act && (Math.abs(dx) > 80 || (Math.abs(v) > 0.6 && v * dx > 0))) go(act, Math.sign(dx), dx);
      else if (!still()) body.animate([{ transform: `translateX(${act ? dx * 0.6 : dx * 0.15}px)` }, { transform: 'none' }], { duration: 320, easing: EASE });
    },
  });
  const btn = (text, label, act, s) => h('button', { type: 'button', 'aria-label': label, disabled: act ? null : true, onclick: () => go(act, s) }, text);
  return h('span', { class: 'mon-nav', dir: 'ltr' }, btn('‹', 'החודש הקודם', older, 1), btn('›', 'החודש הבא', newer, -1));
}

/* ── מגירה ── במחשב נכנסת מהצד; בנייד עולה מלמטה ונסגרת בגרירה למטה.
   leave = מה שקורה בבקשה לסגור (יכול לסרב, למשל כשיש טקסט שלא נשמר).
   מחזיר hide(): מוציא את המגירה ומנקה. */
export function showSheet(root, backdrop, drawer, leave) {
  const head = drawer.querySelector('header'), off = () => (phone() ? 'translateY(100%)' : drawer.classList.contains('from-end') ? 'translateX(calc(-100% - 24px))' : 'translateX(calc(100% + 24px))');   // from-end = נפתח מהצד השני (שמאל, בעברית)
  drawer.prepend(h('div', { class: 'sheet-grab', 'aria-hidden': 'true' }));
  root.replaceChildren(backdrop, drawer);
  let y = 0, closing = false;
  if (!still()) {
    backdrop.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300 });
    drawer.animate([{ transform: off() }, { transform: 'none' }], { duration: 460, easing: 'cubic-bezier(.2, .9, .25, 1)' });
  }
  let y0 = null, py, pt, v;
  const settle = () => { drawer.style.transform = ''; backdrop.style.opacity = ''; if (!still()) drawer.animate([{ transform: `translateY(${y}px)` }, { transform: 'none' }], { duration: 320, easing: EASE }); y = 0; };
  const down = e => { if (closing || !phone() || e.button || e.target.closest('button')) return; y0 = py = e.clientY; pt = e.timeStamp; v = 0; e.currentTarget.setPointerCapture(e.pointerId); };
  const move = e => {
    if (y0 === null) return;
    const d = e.clientY - y0, dt = e.timeStamp - pt;
    if (dt > 0) { v = (e.clientY - py) / dt; py = e.clientY; pt = e.timeStamp; }
    y = d < 0 ? d * 0.12 : d;
    drawer.style.transform = `translateY(${y}px)`; backdrop.style.opacity = String(1 - Math.max(0, y) / drawer.offsetHeight);
  };
  const up = e => {
    if (y0 === null) return;
    y0 = null;
    if (e.type === 'pointerup' && (y > drawer.offsetHeight * 0.3 || (v > 0.6 && y > 30))) leave();
    if (!closing) settle();
  };
  [drawer.firstElementChild, head].forEach(x => { x.addEventListener('pointerdown', down); x.addEventListener('pointermove', move); x.addEventListener('pointerup', up); x.addEventListener('pointercancel', up); });
  return () => {
    if (closing) return;
    closing = true;
    const gone = () => { backdrop.remove(); drawer.remove(); };
    if (still()) { gone(); return; }
    drawer.inert = true; backdrop.style.pointerEvents = 'none';
    backdrop.animate([{ opacity: backdrop.style.opacity || 1 }, { opacity: 0 }], { duration: 260, fill: 'forwards' });
    drawer.animate([{ transform: y > 0 ? `translateY(${y}px)` : 'none' }, { transform: off() }], { duration: 300, easing: 'cubic-bezier(.4, 0, .9, .6)', fill: 'forwards' }).finished.catch(() => {}).then(gone);
  };
}
