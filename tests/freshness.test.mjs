/* עד מתי כל מקור מעודכן. כל הנתונים מומצאים. */
import { section, ok, eq } from './lib.mjs';
import { freshness, ageText } from '../js/engines/freshness.js';

const today = '2026-12-24';
const run = o => Object.fromEntries(freshness({ today, ...o }).map(r => [r.id, r]));

section('עדכניות המקורות');
{
  const a = run({ transactions: [{ portfolio: 'א', date: '2026-12-01' }], imports: [{ kind: 'ibi', status: 'ok', portfolio: 'א', range: { from: '2026-01-01', to: '2026-12-18' } }] })['pf-א'];
  eq(`${a.until}|${a.age}|${a.stale}`, '2026-12-18|6|false', 'סוף התקופה של הקובץ קובע גם בלי תנועות בסופה');
  const v = run({ transactions: [{ portfolio: 'א', date: '2026-09-30' }, { portfolio: 'א', date: '2026-12-20', voided: true }], imports: [{ kind: 'ibi', status: 'ok', voided: true, portfolio: 'א', range: { to: '2026-12-22' } }] })['pf-א'];
  eq(`${v.until}|${v.stale}`, '2026-09-30|true', 'קליטה שבוטלה ושורה שבוטלה לא נספרות');
  const expenses = [{ billingKey: '2026-12' }];
  eq(run({ expenses }).credit.stale, false, 'החיוב של החודש נקלט');
  eq(run({ expenses, today: '2027-01-03' }).credit.stale, false, 'החיוב הבא עוד לא זמין');
  eq(run({ expenses, today: '2027-01-04' }).credit.stale, true, 'החיוב הבא כבר זמין וחסר');
  const bank = [{ date: '2026-12-11' }];
  eq(run({ bank }).bank.stale, false, 'עו"ש בן 13 יום: המשיכה הבאה עוד לא איחרה');
  eq(run({ bank, today: '2026-12-26' }).bank.stale, true, 'עו"ש בן 15 יום מסומן');
  const p = run({ pots: [{ id: 'a', kind: 'study', name: 'ש', asOf: '2026-09-29' }, { id: 'b', kind: 'pension', name: 'פ' }, { id: 'c', kind: 'home', name: 'ד' }] });
  ok(p['pot-a'].stale && p['pot-b'].stale && p['pot-b'].until === null && !p['pot-c'], 'קופה ישנה מסומנת, וקופה בלי תאריך מסומנת ולא נעלמת');
  eq(freshness({ today }).length, 0, 'מה שלא קיים לא מופיע');
  eq([ageText(0), ageText(6), ageText(86), ageText(null)].join('|'), 'היום|לפני 6 ימים|לפני 12 שבועות|', 'הגיל במילים');
}

section('אשראי: כל כרטיס לבד');
{
  const two = [{ card: '1111', billingKey: '2026-12' }, { card: '2222', billingKey: '2026-12' }, { card: '1111', billingKey: '2027-01' }];
  const at = extra => freshness({ expenses: [...two, ...extra], today: '2027-01-05' }).find(r => r.id === 'credit');
  eq(`${at([]).stale}|${at([]).missing}`, 'true|2222', 'כרטיס אחד נקלט ואחר לא: כדאי לעדכן');
  eq(at([{ card: '2222', billingKey: '2027-01' }]).stale, false, 'כולם נקלטו');
}
