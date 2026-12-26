/* ================================================================
   JOURNAL INBOX — מעל הטבלה: כמה הצעות מהצילומים מחכות ובאילו טריידים,
   וההצעות שאין להן טרייד או תיק. ההצעה עצמה מוצגת בתוך הטופס ובטרייד
   (journalSuggest.js).
   קובץ הצעות נטען פעם אחת, ונשמר ב-settings/journalProposals לכל המכשירים.
   ================================================================ */
import { h } from '../../ui/dom.js';
import { toast } from '../../ui/toast.js';
import { day } from '../../core/format.js';
import { proposalId } from '../../engines/journalView.js';
import { ACCOUNTS } from './journalForm.js';
import { saveEvents, storeProposals } from './journalData.js';
import { reject, say, about } from './journalSuggest.js';

export const countText = n => (n === 1 ? 'הצעה אחת' : `${n} הצעות`);

export function inboxTools({ reload }) {
  const input = h('input', { type: 'file', accept: '.json,application/json' });
  input.addEventListener('change', async () => {
    const file = input.files[0]; input.value = '';
    if (!file) return;
    try { const n = await storeProposals(JSON.parse(await file.text())); toast(n ? `נטענו ${countText(n)}. הן מסומנות בסגול בטריידים` : 'אין בקובץ הצעות חדשות'); reload(); }
    catch (e) { toast(e instanceof SyntaxError ? 'הקובץ לא נקרא' : e.message || String(e)); }
  });
  return h('label', { class: 'btn jr-file' }, 'טעינת קובץ הצעות', input);
}

export function inboxRows({ D, reload, show }, row, act) {
  const on = D.list.filter(t => t.suggest.length), n = on.reduce((s, t) => s + t.suggest.length, 0);
  /* תיק לא ידוע: הכפתור הוא התיק, כדי שהרישום לא ייכנס לתיק שהמנוע ניחש */
  const approve = (p, accounts, label) => h('button', { type: 'button', class: 'btn sm primary', onclick: act(() => saveEvents([{ ...p.event, accounts }], [proposalId(p)])) }, label);
  return [
    n ? h('div', { class: 'jr-in jr-sug-in' }, h('span', null, `${countText(n)} מהצילומים ${n === 1 ? 'מחכה' : 'מחכות'} לאישור שלך`, h('small', null, 'לוחצים על נייר, ובטרייד מאשרים או דוחים כל הצעה.')),
      h('span', { class: 'jr-in-b' }, on.map(t => h('button', { type: 'button', class: 'btn sm', onclick: () => show(t) }, `${t.symbol} ${t.suggest.length}`)))) : null,
    ...D.waiting.map(p => row(say(p.event), about(p, `${p.event.accounts.join(', ') || 'תיק לא ידוע'}, ${day(p.event.date)}`),
      p.problems.length ? null : p.event.accounts.length ? approve(p, p.event.accounts, 'לאשר') : ACCOUNTS.map(a => approve(p, [a], a)),
      h('button', { type: 'button', class: 'btn sm ghost', onclick: () => reject(p, reload) }, 'לא נכון')))].filter(Boolean);
}
