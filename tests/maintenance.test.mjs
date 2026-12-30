/* תחזוקה: נורות, בדיקת תוצאה ותקלות. כל הנתונים מומצאים. */
import { section, ok, eq } from './lib.mjs';
import { freshness } from '../js/engines/freshness.js';
import { maintenance, nextDocRun, lastClose } from '../js/engines/maintenance.js';

const today = '2026-12-30';
const rows = (bankDate, extra = {}) => freshness({ today, bank: [{ date: bankDate }], ...extra });
const run = o => maintenance({ today, rows: rows('2026-12-28'), closes: '2026-12-29', files: 0, proposals: 0, ...o });
const A = (m, id) => m.agents.find(a => a.id === id);

section('תחזוקה: נורות');
{
  eq(`${nextDocRun(today)}|${nextDocRun('2026-12-16')}|${nextDocRun('2026-12-05')}`, '2027-01-04|2026-12-16|2026-12-16', 'הריצה הבאה: 4, 16, 27');
  eq(lastClose({ year: 2026, closes: { A: { '12-28': 1 }, B: { '12-29': 2, '01-05': 3 } } }), '2026-12-29', 'היום האחרון שיש לו סגירה');
  const good = run({});
  eq(`${A(good, 'docs').light}|${good.faults}|${good.waiting}|${good.issues.length}`, 'green|0|0|0', 'הכול הגיע: ירוק ובלי תקלות');
  eq(`${A(good, 'ibkr').light}|${A(good, 'upload').light}|${A(good, 'journal').light}`, 'gray|gray|gray', 'לא הוגדר, או אין ראיה: אפור ולא ירוק');
  const late = run({ rows: rows('2026-12-10') });
  eq(`${A(late, 'docs').light}|${late.waiting}|${late.issues[0].who}`, 'yellow|1|סוכן המסמכים', 'להזיז תאריך נתונים: הנורה משתנה ויש מה לעשות');
  eq(A(run({ rows: rows('2026-11-20') }), 'docs').light, 'red', 'איחור כפול: אדום');
  eq(`${A(run({ closes: '2026-12-22' }), 'prices').light}|${A(run({ closes: '2026-12-01' }), 'prices').light}`, 'yellow|red', 'סגירות ישנות');
  const w = run({ files: 2, proposals: 3 });
  eq(`${A(w, 'files').light}|${A(w, 'proposals').light}|${w.waiting}|${w.faults}`, 'yellow|yellow|2|0', 'מחכה לך הוא צהוב, לא תקלה');
  eq(A(run({ files: null }), 'files').light, 'gray', 'תיקייה לא מחוברת: לא ידוע');
}

section('תחזוקה: הרובוט ותקלות טעינה');
{
  const doc = { fetchedAt: '2026-12-29T06:00:00Z', keyExpires: '2027-06-01' };
  eq(A(run({ ibkr: doc }), 'ibkr').light, 'green', 'דוח טרי');
  eq(A(run({ ibkr: { ...doc, fetchedAt: '2026-12-24' } }), 'ibkr').light, 'yellow', 'דוח בן 6 ימים');
  eq(A(run({ ibkr: { ...doc, fetchedAt: '2026-12-01' } }), 'ibkr').light, 'red', 'דוח לא מגיע');
  eq(A(run({ ibkr: doc, verdict: { status: 'mismatch', add: 0, updates: 0, why: 'x' } }), 'ibkr').light, 'red', 'דוח שלא תואם');
  const f = run({ failed: { 'עו"ש': 'אין חיבור' } });
  eq(`${f.faults}|${A(f, 'outcome').light}|${f.issues[0].why}`, '1|red|אין חיבור', 'טעינה שנכשלה נראית, עם הסיבה');
  ok(f.sources.length > 0, 'כשל אחד לא מפיל את השאר');
}
