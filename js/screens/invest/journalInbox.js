/* ================================================================
   JOURNAL INBOX — ההצעות של הסוכן, מחכות לאישור מעל הטבלה. כל הצעה
   נכנסת ליומן רק בלחיצה.
   המקור כרגע: הקובץ proposals.json, שגוררים או בוחרים במסך. הקורא מקבל
   הצעות מכל מקור (setProposals), כדי שתיבה במסד תתחבר בלי לשנות את המסך.
   מה שעוד לא טופל נשמר במכשיר הזה בלבד. המבנה: readProposals ב-journalView.
   ================================================================ */
import { h } from '../../ui/dom.js';
import { toast } from '../../ui/toast.js';
import { usd, day } from '../../core/format.js';
import { readProposals, proposalId } from '../../engines/journalView.js';
import { SOURCES } from '../../engines/journalTrades.js';
import { saveEvents } from './journalData.js';
import { ACCOUNTS } from './journalForm.js';

const KEY = 'journal:proposals', NO = 'journal:proposals:no';
const read = (k, none) => { try { return JSON.parse(localStorage.getItem(k)) || none; } catch (e) { return none; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* בלי זיכרון במכשיר: ההצעות נשארות עד רענון */ } };
let source = null;
const current = () => source || (source = read(KEY, { v: 1, proposals: [] }));

/* כל מה שעוד לא אושר ולא נדחה */
const waiting = D => { try { return readProposals(current(), new Set([...D.ids, ...read(NO, []).map(id => proposalId({ id }))])); } catch (e) { return []; } };
export function setProposals(json, D) {
  readProposals(json);                                                 // קובץ לא מוכר נעצר כאן
  const ids = new Set(json.proposals.map(p => p.id));
  source = { v: 1, proposals: [...current().proposals.filter(p => !ids.has(p.id)), ...json.proposals] };
  write(KEY, source);
  return waiting(D).length;
}

export function inboxTools({ D, redraw }) {
  const input = h('input', { type: 'file', accept: '.json,application/json' });
  input.addEventListener('change', async () => {
    const file = input.files[0]; input.value = '';
    if (!file) return;
    try { const n = setProposals(JSON.parse(await file.text()), D); toast(n ? `${n === 1 ? 'הצעה אחת מחכה' : `${n} הצעות מחכות`} לאישור` : 'אין בקובץ הצעות חדשות'); redraw(); }
    catch (e) { toast(e instanceof SyntaxError ? 'הקובץ לא נקרא' : e.message || String(e)); }
  });
  return h('label', { class: 'btn jr-file' }, 'הצעות מהסוכן', input);
}

const UNREAD = { symbol: 'נייר', accounts: 'תיק', account: 'תיק', date: 'תאריך', qty: 'כמות', price: 'מחיר', stop: 'סטופ', side: 'קנייה או מכירה' };
function say(e) {
  if (e.claim) return `${e.claim.side === 'buy' ? 'קנייה' : 'מכירה'} של ${e.claim.qty} ${e.symbol}${e.claim.price ? ` ב-${usd(e.claim.price, { digits: 2 })}` : ''}`;
  if (e.stop) return e.stop.state === 'none' ? `אין סטופ ב-${e.symbol}` : `סטופ ב-${e.symbol}: ${usd(e.stop.price, { digits: 2 })}`;
  return `${e.symbol}: ${e.exitReason || e.why || 'רישום'}`;
}
export function inboxRows({ D, redraw }, row, act) {
  /* תיק לא ידוע: הכפתור הוא התיק, כדי שהרישום לא ייכנס לתיק שהמנוע ניחש */
  const approve = (p, accounts, label) => h('button', { type: 'button', class: 'btn sm primary', onclick: act(() => saveEvents([{ ...p.event, accounts }], [proposalId(p)])) }, label);
  return waiting(D).map(p => row(say(p.event), [p.question, `${SOURCES[p.event.source] || ''}, ${p.event.accounts.join(', ') || 'תיק לא ידוע'}, ${day(p.event.date)}`, p.unread.length ? `לא נקרא: ${p.unread.map(k => UNREAD[k] || k).join(', ')}` : '', p.problems.length ? `אי אפשר לאשר: ${p.problems.join(', ')}` : ''].filter(Boolean).map(x => (/[.?!]$/.test(x) ? x : `${x}.`)).join(' '),
    p.problems.length ? null : p.event.accounts.length ? approve(p, p.event.accounts, 'לאשר') : ACCOUNTS.map(a => approve(p, [a], a)),
    h('button', { type: 'button', class: 'btn sm ghost', onclick: () => { write(NO, [...read(NO, []), p.id]); redraw(); } }, 'לא נכון')));
}
