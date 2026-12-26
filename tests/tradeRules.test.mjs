/* הכללים מול טרייד מהיומן. כל המספרים מומצאים (הריפו ציבורי). */
import { section, ok, eq } from './lib.mjs';
import { tradeRules, weekdaysBetween, RULES } from '../js/engines/tradeRules.js';

const stop = (date, price) => ({ date, stop: { state: 'set', price } });
const T = o => ({ symbol: 'ZS', accounts: ['א'], active: true, pending: false, legacy: false, open: true, sameDay: false, start: '2026-12-14', end: '2026-12-18', avgBuy: 100, peak: 300, size: { min: 6000, max: 6000, sure: true },
  stops: [stop('2026-12-14', 97)], risk: { state: 'known', perShare: 3, price: 100, stop: 97, amount: 180 }, ...o });
const S = (t, list) => Object.fromEntries(tradeRules(t, list).map(r => [r.id, r.state]));

section('כללים לטרייד: מה ידוע, מה לא, ומה לא מנחשים');
{
  eq(weekdaysBetween('2026-12-11', '2026-12-14'), 1, 'משישי לשני: יום חול אחד');
  eq(weekdaysBetween('2026-12-14', '2026-12-21'), 5, 'שבוע: חמישה ימי חול');
  eq(tradeRules(T({ active: false })).length, 0, 'נייר שאינו מסחר אקטיבי: בלי כללים');
  eq(tradeRules(T({ pending: true })).length, 0, 'טרייד שמחכה לקנייה: בלי כללים');

  const all = S(T());
  eq(JSON.stringify(all), JSON.stringify({ stopDay: 'ok', stopNear: 'ok', stopUp: 'ok', sameDay: 'ok', cooldown: 'ok', minSize: 'ok', protect: 'na' }), 'טרייד תקין: הכול עומד, והגנת הרווח עוד לא רלוונטית');

  eq(S(T({ risk: { state: 'known', perShare: 6, price: 100, stop: 94 } })).stopNear, 'no', 'סטופ ראשון רחוק מהסף');
  eq(S(T({ risk: { state: 'late' } })).stopDay, 'no', 'סטופ שנרשם אחרי הכניסה');
  eq(S(T({ risk: { state: 'late' } })).stopNear, 'unknown', 'בלי סטופ מיום הכניסה המרחק לא ידוע, לא "לא עמד"');
  eq(S(T({ risk: { state: 'missing' }, stops: [], legacy: true })).stopDay, 'unknown', 'טרייד מלפני היומן: לא ידוע');
  eq(S(T({ risk: { state: 'missing' }, stops: [] })).stopDay, 'no', 'טרייד חדש בלי סטופ: לא עמד');
  eq(S(T({ stops: [] })).stopUp, 'unknown', 'בלי סטופים אין מה לבדוק');

  const down = tradeRules(T({ stops: [stop('2026-12-14', 97), stop('2026-12-15', 101), stop('2026-12-16', 98)] })).find(r => r.id === 'stopUp');
  eq(down.state, 'no', 'סטופ שירד');
  ok(down.text.includes('16.12') && !down.text.includes('15.12'), 'הטקסט מציין רק את יום הירידה');
  eq(S(T({ stops: [stop('2026-12-14', 97), stop('2026-12-15', 97), stop('2026-12-16', 99)] })).stopUp, 'ok', 'אותו מחיר פעמיים אינו ירידה');

  eq(S(T({ sameDay: true, open: false })).sameDay, 'no', 'נפתח ונסגר באותו יום');
  eq(S(T({ size: { min: 1000, max: RULES.minSize - 1, sure: true } })).minSize, 'no', 'מתחת לרצפת הגודל');
  eq(S(T({ size: null })).minSize, 'unknown', 'גודל לא ידוע');

  const prev = T({ open: false, start: '2026-12-08', end: '2026-12-10' }), other = T({ open: false, start: '2026-12-08', end: '2026-12-11', accounts: ['ב'] });
  eq(S(T(), [prev]).cooldown, 'no', 'חזרה אחרי שני ימי חול');
  eq(S(T(), [other]).cooldown, 'ok', 'טרייד של בעלים אחר לא נספר');
  eq(S(T({ start: '2026-12-17' }), [prev]).cooldown, 'ok', 'חזרה אחרי חמישה ימי חול');

  eq(S(T({ peak: 900 })).protect, 'no', 'רווח בשיא מעל הסף והסטופ מתחת לקנייה');
  eq(S(T({ peak: 900, stops: [stop('2026-12-14', 97), stop('2026-12-16', 100)] })).protect, 'ok', 'הסטופ עלה למחיר הקנייה');
  eq(S(T({ peak: 900, open: false })).protect, 'unknown', 'בטרייד סגור לא מנחשים');
}
