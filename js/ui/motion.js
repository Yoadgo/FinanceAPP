/* ================================================================
   MOTION — התנועה של האפליקציה, במקום אחד. (יועד, 26.12.2026: "קצב
   שיאפשר את החוויה של לראות אותם. לא איטי מדי אבל גם לא מהיר מדי".)

   · roll  — ספרה שהשתנתה מתגלגלת מהערך הישן לחדש; ספרה שלא השתנתה עומדת.
             רק כשמספר משתנה, לא בכניסה למסך, ואף פעם לא מוצג סכום
             שלא היה.
   · enter — החלקים של מסך עולים בקצרה, רק במעבר בין מסכים. בטעינה הראשונה
             אין שום תנועה: התוכן פשוט מופיע (יועד, 26.12: "מרגיש קצת איטי").
   · navigate — מעבר רציף (View Transitions). נייר שנלחץ עובר לכותרת הכרטיס.
   · רקע המתג מחליק, ואור עוקב אחרי העכבר בשולי הכרטיס.

   המסכים לא יודעים מכל זה: watch() משווה כל ציור מחדש לקודם. מי שביקש
   במכשיר "פחות תנועה" (still) מקבל את התוצאה בלי אנימציה.
   ================================================================ */
import { rollPlan } from '../engines/measure.js';

export const EASE = 'cubic-bezier(.2, .8, .2, 1)';
/* הקצב: כל ספרה 0.6 שנייה, וכל ספרה שמאלה ממנה מתחילה מעט אחריה */
export const ROLL = { ms: 600, stagger: 35, ease: 'cubic-bezier(.45, .05, .15, 1)' };
const ENTER = { ms: 240, stagger: 25, max: 4 };
const HOLD = 100;      // כמה זמן המעבר מחכה למסך החדש לפני שהוא מציג "טוען"

export const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/* האם הגרף שמצויר עכשיו הוא תוצאה של החלפת טווח או תקופה? רק אז הוא זז
   (יועד, 30.12.2026). כניסה למסך ולחיצה על עמודה לא מזיזות. */
let flipped = -Infinity, moved = -Infinity;
if (typeof document !== 'undefined') {
  const flip = e => { if (e.target.closest && e.target.closest('.seg button, .st-tabs button, select')) flipped = performance.now(); };
  document.addEventListener('click', flip, true); document.addEventListener('change', flip, true);
  addEventListener('hashchange', () => { moved = performance.now(); });
}
export const switched = () => !still() && flipped > moved && performance.now() - flipped < 1500;
export const phone = () => matchMedia('(max-width: 760px)').matches;

/* ── מספרים ── */
const node = (tag, cls, text) => { const el = document.createElement(tag); if (cls) el.className = cls; if (text !== undefined) el.textContent = text; return el; };
const rolling = new WeakMap();

/* before = הטקסט הקודם (null = כל הספרות חדשות) */
export function roll(el, before) {
  const text = el.textContent;
  if (still() || el.children.length || !/\d/.test(text) || before === text) return;
  const plan = rollPlan(before, text), run = {}, anims = [];
  rolling.set(el, run);
  el.setAttribute('role', 'img'); el.setAttribute('aria-label', text);
  el.replaceChildren(...plan.map(({ c, from }, i) => {
    if (from === undefined) return document.createTextNode(c);
    const box = node('span', 'rl'), col = node('span', 'rl-col');
    box.append(node('span', 'rl-size', c), col);
    const delay = Math.min(6, plan.length - 1 - i) * ROLL.stagger;
    if (from === null) col.append(node('span', '', c));
    else for (let k = 0; k < 10; k++) col.append(node('span', '', String(k)));
    const at = k => `translateY(${-k * 1.2}em)`;
    anims.push(col.animate(from === null ? [{ transform: 'translateY(1.25em)' }, { transform: 'none' }] : [{ transform: at(from) }, { transform: at(Number(c)) }],
      { duration: from === null ? ROLL.ms * 0.75 : ROLL.ms, delay, easing: ROLL.ease, fill: 'both' }));
    return box;
  }));
  /* בסוף חוזר לטקסט רגיל: אפשר לסמן ולהעתיק, וקורא מסך קורא כרגיל */
  Promise.all(anims.map(a => a.finished)).catch(() => {}).then(() => {
    if (rolling.get(el) !== run) return;
    rolling.delete(el);
    el.textContent = text; el.removeAttribute('role'); el.removeAttribute('aria-label');
  });
}

/* המספרים שמתגלגלים: מפתח קבוע לכל אחד, כדי להשוות ציור לציור הקודם */
const name = el => (el ? el.textContent.trim() : '');
function numbers(root) {
  const out = new Map(), put = (k, el) => { if (el && !el.children.length && !rolling.has(el) && !out.has(k)) out.set(k, el); };
  root.querySelectorAll('.strip > *').forEach((x, i) => put(`strip${i}`, x.querySelector('.value .num')));
  root.querySelectorAll('.st-cell').forEach((x, i) => put(`cell${i}`, x.querySelector('.num')));
  root.querySelectorAll('.fl-line').forEach(x => put(`flow|${name(x.firstElementChild)}`, x.querySelector(':scope > .num')));
  root.querySelectorAll('.sp-r:not(.top)').forEach(x => put(`cat|${name(x.firstElementChild)}`, x.querySelector(':scope > .sp-now')));
  root.querySelectorAll('.hm-v').forEach((x, i) => put(`hero${i}`, x.querySelector('.num')));
  root.querySelectorAll('.hm-big').forEach((x, i) => put(`big${i}`, x.querySelector('.num')));
  root.querySelectorAll('.hm-sum').forEach((x, i) => put(`sum${i}`, x.querySelector(':scope > .num')));
  return out;
}

let seen = new Map(), view = null;
export function watch(el) {
  view = el;
  new MutationObserver(list => {
    if (list.every(m => m.target.closest && m.target.closest('.num'))) return;      // הגלגול עצמו
    const next = numbers(view);
    next.forEach((x, k) => { const was = seen.get(k), text = x.textContent; seen.set(k, text); if (was !== undefined && was !== text) roll(x, was); });
  }).observe(el, { childList: true, subtree: true });
  watchSegments(); watchLight();
}

/* ── כניסה למסך ── */
export function enter(root) {
  if (still() || !root.isConnected) return;
  const all = [...root.querySelectorAll('.strip, .panel, .card')].filter(x => !x.parentElement.closest('.strip, .panel, .card'));
  all.forEach((x, i) => x.animate([{ opacity: 0.4, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }],
    { duration: ENTER.ms, delay: Math.min(i, ENTER.max) * ENTER.stagger, easing: EASE, fill: 'backwards' }));
}

/* ── מעבר בין מסכים ── */
const TITLE = '.world-head h1';
let source = null;                                    // { hash, el } — הקישור שנלחץ
document.addEventListener('click', e => {
  const a = e.target.closest && e.target.closest('a[href^="#/"]');
  if (!a) return;
  const hash = a.getAttribute('href'), detail = a.closest('tr.detail'), row = detail && detail.previousElementSibling;
  source = /^#\/(invest\/stock|spend\/loans|save\/funds)\/./.test(hash) ? { hash, el: (row && row.querySelector('.sym')) || a.querySelector('.sym') || a.querySelector('span') || a } : null;
}, true);
const stockOf = hash => { const m = String(hash).match(/^#\/invest\/stock\/([^/]+)/); return m ? decodeURIComponent(m[1]) : null; };
const title = () => view.querySelector(`${TITLE} .num`) || view.querySelector(TITLE);
const visible = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.bottom > 0 && r.top < innerHeight; };

/* work() מצייר את המסך החדש ומחזיר הבטחה. from = הכתובת שעוזבים, null = טעינה
   ראשונה; אותה כתובת = רענון של אותו מסך, בלי תנועה. */
export async function navigate(work, from) {
  const to = location.hash, src = source && source.hash === to && source.el.isConnected ? source.el : null, leaving = stockOf(from);
  source = null;
  if (from === to) { await work(); return; }
  const fresh = async () => { seen = new Map(); const el = await work(); if (el) { seen = new Map([...numbers(el)].map(([k, x]) => [k, x.textContent])); if (from !== null) enter(el); } };
  if (from === null || still() || document.hidden || !document.startViewTransition) { await fresh(); return; }
  let named = null;
  const mark = el => { if (named) named.style.viewTransitionName = ''; named = el; if (el) el.style.viewTransitionName = 'morph'; };
  if (src && visible(src)) mark(src);
  else if (leaving && /^#\/invest(\/holdings)?$/.test(to)) mark(title());
  const morph = !!named;
  let done;
  const vt = document.startViewTransition(async () => {
    mark(null);
    done = fresh();
    await Promise.race([done, new Promise(r => setTimeout(r, HOLD))]);
    if (!morph) return;
    const row = leaving && [...view.querySelectorAll('.holdings tr.clickable .sym')].find(x => x.textContent === leaving);
    const target = src ? title() : row;
    if (target && visible(target)) mark(target);
  });
  vt.ready.catch(() => {});                            // מעבר שנקטע במעבר הבא: המסך כבר הוחלף
  vt.finished.catch(() => {}).then(() => mark(null));
  await vt.updateCallbackDone;
  await done;
}

/* ── מתג: הרקע מחליק מהכפתור הישן לחדש, גם כשהמסך כולו מצויר מחדש ── */
function watchSegments() {
  document.addEventListener('click', e => {
    const btn = e.target.closest && e.target.closest('.seg button'), seg = btn && btn.closest('.seg'), was = seg && seg.querySelector('[aria-pressed="true"]');
    if (!was || was === btn || still()) return;
    const label = seg.getAttribute('aria-label'), i = [...document.querySelectorAll('.seg')].indexOf(seg), a = { x: was.offsetLeft, w: was.offsetWidth };
    requestAnimationFrame(() => {
      const all = [...document.querySelectorAll('.seg')], now = seg.isConnected ? seg : (label && all.find(x => x.getAttribute('aria-label') === label)) || all[i];
      const on = now && now.querySelector('[aria-pressed="true"]');
      if (!on || on.offsetLeft === a.x) return;
      const thumb = node('i', 'seg-thumb');
      thumb.style.width = `${on.offsetWidth}px`; thumb.style.left = `${on.offsetLeft}px`;
      now.prepend(thumb); now.classList.add('sliding');
      thumb.animate([{ transform: `translateX(${a.x - on.offsetLeft}px)`, width: `${a.w}px` }, { transform: 'none', width: `${on.offsetWidth}px` }], { duration: 260, easing: EASE })
        .finished.catch(() => {}).then(() => { thumb.remove(); if (!now.querySelector('.seg-thumb')) now.classList.remove('sliding'); });
    });
  }, true);
}

/* ── אור שעוקב אחרי העכבר, רק בכרטיס שמתחתיו ── */
function watchLight() {
  if (!matchMedia('(hover: hover)').matches) return;
  let last = null, busy = false;
  document.addEventListener('pointermove', e => {
    last = e;
    if (busy) return;
    busy = true;
    requestAnimationFrame(() => {
      busy = false;
      const x = last.target.closest && last.target.closest('.panel, .strip');
      if (!x) return;
      const r = x.getBoundingClientRect();
      x.style.setProperty('--mx', `${Math.round(last.clientX - r.left)}px`); x.style.setProperty('--my', `${Math.round(last.clientY - r.top)}px`);
    });
  }, { passive: true });
}
