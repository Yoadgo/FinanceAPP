/* ================================================================
   JOURNAL SUGGEST — הצעה אחת מצילום, בצבע מיוחד: מחיר, מתי נראה, מאיפה,
   ושני כפתורים. אותה שורה בטופס (שם אפשר לתקן לפני האישור) ובטרייד.
   שום הצעה לא נשמרת ביומן בלי לחיצה.
   ================================================================ */
import { h, num } from '../../ui/dom.js';
import { toast } from '../../ui/toast.js';
import { usd, day } from '../../core/format.js';
import { SOURCES, LEVEL_TYPES, LEVEL_ROLES, BY_PLAN } from '../../engines/journalTrades.js';
import { acceptEvents, proposalId } from '../../engines/journalView.js';
import { levelText as shapeText } from './journalParts.js';
import { saveEvents, dropProposals, picture } from './journalData.js';

const px = v => usd(v, { digits: 2 }), UNREAD = { symbol: 'נייר', accounts: 'תיק', account: 'תיק', date: 'תאריך', qty: 'כמות', price: 'מחיר', stop: 'סטופ', side: 'קנייה או מכירה' };
export const HOW = ['בזמן הפריצה', 'בבדיקה חוזרת', 'אחרי שהמחיר ברח', 'פקודה שחיכתה'];
export const SIGNALS = ['פריצה', 'תמיכה', 'ממוצע 150', 'אחר', 'בלי סימן ברור'], EXITS = ['הסטופ נתפס', 'מימוש רווח', 'הסיבה לכניסה כבר לא נכונה', 'החלטה ברגע'];
/* שם, ומה אפשר לבחור (בלי = טקסט חופשי) */
const FIELD = { entryPrice: ['מחיר כניסה'], entryQty: ['כמות'], entryHow: ['פעולת הכניסה', HOW], entryNote: ['איך נכנסתי'], signal: ['סימן', SIGNALS], why: ['למה'], planProfit: ['כשארוויח'], exitReason: ['למה יצאתי', EXITS], byPlan: ['לפי התוכנית', Object.entries(BY_PLAN)], lesson: ['מה למדתי'] };
const levelText = l => `${LEVEL_TYPES[l.type] || 'רמה'} ${shapeText(l)}${l.role ? `, ל${LEVEL_ROLES[l.role]}` : ''}${l.note ? ` (${l.note})` : ''}`;
const what = e => [e.claim ? `${e.claim.side === 'buy' ? 'קנייה' : 'מכירה'} של ${e.claim.qty}${e.claim.price ? ` ב-${px(e.claim.price)}` : ''}` : '', e.entryPrice ? `מחיר כניסה ${px(e.entryPrice)}` : '', e.entryQty ? `כמות ${e.entryQty}` : '', e.stop ? (e.stop.state === 'none' ? 'בלי סטופ' : `סטופ ${px(e.stop.price)}`) : '', ...e.levels.map(levelText), e.entryHow, e.entryNote, e.signal, e.why, e.planProfit, e.exitReason, e.byPlan ? `לפי התוכנית: ${BY_PLAN[e.byPlan]}` : '', e.lesson, e.images.length ? 'תמונה' : ''].filter(Boolean).join('. ');
export const say = e => `${e.symbol}: ${what(e)}`;
export const about = (p, first) => [first, SOURCES[p.event.source], p.question, p.unread.length ? `לא נקרא: ${p.unread.map(k => UNREAD[k] || k).join(', ')}` : '', p.problems && p.problems.length ? `אי אפשר לאשר: ${p.problems.join(', ')}` : ''].filter(Boolean).map(x => (/[.?!]$/.test(x) ? x : `${x}.`)).join(' ');

/* שומר הצעות של טרייד אחד. מחזיר true כשנשמר */
export async function approve(list, t, D) {
  const R = acceptEvents(list, t, D.entries);
  if (R.problems.length) { toast(R.problems.join('. ')); return false; }
  try { await saveEvents(R.events, R.ids); } catch (e) { toast(`לא נשמר: ${e.message || e}`, { ms: 12000 }); return false; }
  await dropProposals(R.folded).catch(() => {});                        // לא ירד מהרשימה: מה שכבר ביומן לא מוצע שוב
  toast(list.length === 1 ? 'אושר ונשמר ביומן' : `${list.length} הצעות אושרו ונשמרו ביומן`);
  return true;
}
export async function reject(p, done) {
  try { await dropProposals([p.id]); } catch (e) { toast(`לא נשמר: ${e.message || e}`); return; }
  toast('ההצעה ירדה', { onUndo: async () => { await dropProposals([p.id], false); await done(); } });
  await done();
}

/* הערה על רמה או קו: "שיאים יורדים" */
export const levelNote = (l, onInput) => { const el = h('input', { type: 'text', class: 'jr-ln', maxlength: '400', placeholder: 'הערה, למשל: שיאים יורדים', 'aria-label': 'הערה על הרמה' }); el.value = l.note || ''; el.addEventListener('input', () => { l.note = el.value; if (onInput) onInput(); }); return el; };

/* שדה אחד בהצעה: טקסט, מספר או בחירה. התיקון נשמר בטיוטה עד הלחיצה */
function draftInput(d, k, kind) {
  const [name, options] = FIELD[k], label = k === 'why' && kind === 'stop' ? 'למה הסטופ הזה' : name, money = k === 'entryPrice' || k === 'entryQty';
  if (options) {
    const list = options.map(o => (Array.isArray(o) ? o : [o, o]));
    if (d[k] && !list.some(([v]) => v === d[k])) list.push([d[k], d[k]]);
    const el = h('select', { 'aria-label': label }, h('option', { value: '' }, 'לא נבחר'), list.map(([v, n]) => h('option', { value: v }, n)));
    el.value = d[k] || ''; el.addEventListener('change', () => { d[k] = el.value; });
    return h('label', { class: 'jr-sug-f' }, label, el);
  }
  const el = h('input', { type: 'text', class: money ? 'p' : 'jr-ln', inputmode: money ? 'decimal' : null, maxlength: '4000', placeholder: 'לא חובה', 'aria-label': label });
  el.value = d[k]; el.addEventListener('input', () => { if (money) el.value = el.value.replace(/[^\d.]/g, ''); d[k] = el.value; });
  return h('label', { class: 'jr-sug-f' }, label, el);
}
/* עד שהמסך מצויר מחדש כל הכפתורים של ההצעות נעולים: אישור שני על נתונים ישנים היה מוחק את הראשון */
const press = fn => async e => { const all = [...e.currentTarget.closest('.jr-sug').querySelectorAll('button')]; all.forEach(b => { b.disabled = true; }); try { await fn(); } finally { all.forEach(b => { b.disabled = false; }); } };

/* s — הצעה (journalView.attachProposals). edit — בטופס: השדות פתוחים לתיקון, והתיקון
   נשמר ב-s.draft עד הלחיצה. act(list) מאשר, no(s) דוחה. */
export function suggestRow(s, { edit = false, act, no }) {
  const d = s.draft, set = (o, k) => { const el = h('input', { type: 'text', class: 'p', inputmode: 'decimal', 'aria-label': 'המחיר שבהצעה' }); el.value = o[k]; el.addEventListener('input', () => { el.value = el.value.replace(/[^\d.]/g, ''); o[k] = el.value; }); return el; };
  const pickOf = (o, k, names, blank) => { const el = h('select', { 'aria-label': k === 'type' ? 'סוג הרמה' : 'למה היא משמשת' }, blank ? h('option', { value: '' }, 'בלי תפקיד') : null, Object.entries(names).map(([v, n]) => h('option', { value: v }, blank ? `ל${n}` : n))); el.value = o[k] || ''; el.addEventListener('change', () => { o[k] = el.value; }); return el; };
  const inputs = Object.keys(FIELD).filter(k => d[k] !== undefined).map(k => draftInput(d, k, s.shown.kind));
  const rest = what({ ...s.shown, stop: null, levels: [], images: [], ...Object.fromEntries(Object.keys(FIELD).map(k => [k, ''])) });
  const main = edit ? [d.stop !== null ? h('span', { class: 'jr-sug-f' }, 'סטופ', set(d, 'stop')) : s.shown.stop ? 'בלי סטופ' : null, d.levels.filter(l => l.price).map(l => h('span', { class: 'jr-sug-f' }, pickOf(l, 'type', LEVEL_TYPES), l.line || l.to ? h('b', { class: 'jr-lt' }, shapeText({ ...l, price: Number(l.price) })) : set(l, 'price'), pickOf(l, 'role', LEVEL_ROLES, true),
    d.levels.length > 1 ? h('button', { type: 'button', class: 'btn sm ghost', 'aria-label': 'להוריד רק את הרמה הזו', title: 'להוריד רק את הרמה הזו', onclick: e => { l.price = ''; e.currentTarget.parentNode.remove(); } }, '×') : null, levelNote(l))), rest ? h('span', null, rest) : null, inputs] : h('b', null, what({ ...s.shown, images: [] }) || 'צילום');
  const pics = d.images.length ? h('div', { class: 'jr-pics' }, d.images.map(id => h('span', null, picture(id, 'הצילום שבהצעה'),
    edit && s.event.images.length + s.event.levels.length > 1 ? h('button', { type: 'button', class: 'btn sm ghost', onclick: e => { d.images = d.images.filter(x => x !== id); e.currentTarget.parentNode.remove(); } }, 'בלי הצילום') : null))) : null;
  return h('div', { class: 'jr-sug-row' }, h('div', { class: 'jr-sug-t' }, main, pics, h('small', null, about(s, `${s.event.kind === 'buy' ? 'לכניסה מ-' : s.event.dateKind === 'seen' ? 'נראה ב-' : ''}${day(s.event.date)}`))),
    h('span', { class: 'jr-in-b' }, h('button', { type: 'button', class: 'btn sm jr-ok', onclick: press(() => act([s])) }, '✓ לאשר'), h('button', { type: 'button', class: 'btn sm ghost', 'aria-label': 'לא נכון, להוריד את ההצעה', onclick: press(() => no(s)) }, 'לא נכון')));
}
export const suggestBox = (rows, all) => h('div', { class: 'jr-sug' }, all ? h('div', { class: 'jr-sug-h' }, h('b', null, all.title), all.button) : null, rows);
export const allButton = (list, act) => (list.length > 1 ? h('button', { type: 'button', class: 'btn sm jr-ok', onclick: press(() => act(list)) }, `✓ לאשר את כל ה-${list.length}`) : null);

/* כל ההצעות של טרייד, במסך היומן ובכרטיס הנייר */
export function suggestPanel(t, D, onChange) {
  if (!t.suggest.length) return null;
  const act = async list => { if (await approve(list, t, D)) await onChange(); }, no = s => reject(s, onChange);
  return suggestBox(t.suggest.map(s => suggestRow(s, { act, no })), { title: 'הצעות מהצילומים, מחכות לאישור', button: allButton(t.suggest, act) });
}
