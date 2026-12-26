/* מה עומד על הפרק. כל המספרים מומצאים (הריפו ציבורי) וחושבו ביד. */
import { section, ok, eq } from './lib.mjs';
import { tradeOutlook } from '../js/engines/tradeOutlook.js';

const near = (a, b, t) => ok(Math.abs(a - b) < 1e-6, `${t} (${a} מול ${b})`);
const stop = price => ({ stop: { state: 'set', price } });
const base = o => ({ symbol: 'ZS', accounts: ['א'], open: true, pending: false, active: true, start: '2026-12-14', end: '2026-12-24', qty: 10, price: 110, pnl: 90, stop: stop(104), doc: { levels: [] }, ...o });
const closed = (end, pnl, o) => base({ open: false, end, start: end, pnl, ...o });
const target = (price, o) => ({ price, type: 'resistance', role: 'target', ...o });

section('מה עומד על הפרק: הסטופ');
{
  const t = base(), s = tradeOutlook(t, [t]).stop;
  near(s.profit, 30, 'רווח בסטופ: 90 + 10 × (104 − 110)');
  near(s.giveBack, 60, 'מחזיר מהרווח');
  near(s.gap, 104 / 110 - 1, 'המרחק לסטופ');
  const under = base({ stop: stop(95) }), u = tradeOutlook(under, []).stop;
  near(u.profit, -60, 'סטופ בהפסד');
  near(u.giveBack, 90, 'מחזיר לכל היותר את הרווח הנוכחי');
  const gapped = tradeOutlook(base({ stop: stop(111) }), []).stop;
  eq(gapped.below, true, 'המחיר כבר מתחת לסטופ');
  near(gapped.profit, 90, 'ואז לפי המחיר עכשיו, לא לפי הסטופ');
  eq(tradeOutlook(base({ stop: null }), []).stop.state, 'missing', 'אין סטופ רשום');
  eq(tradeOutlook(base({ stop: { stop: { state: 'none' } } }), []).stop.state, 'none', 'בלי סטופ בכוונה');
}

section('מה עומד על הפרק: היעד');
{
  eq(tradeOutlook(base(), []).target, null, 'בלי קו יעד');
  const g = tradeOutlook(base({ doc: { levels: [target(130), target(122), target(105), { price: 112, type: 'resistance' }] } }), []).target;
  near(g.target, 122, 'היעד הקרוב שמעל המחיר, ורק קו שסומן יעד');
  near(g.amount, 120, '10 × (122 − 110)');
  near(g.ratio, 2, 'מול 6 שבסיכון');
  eq(tradeOutlook(base({ doc: { levels: [target(105)] } }), []).target.reached, true, 'המחיר כבר מעל היעד');
  near(tradeOutlook(base({ doc: { levels: [target(125, { to: 118 })] } }), []).target.target, 118, 'באזור: הקצה הקרוב');
  const line = target(100, { line: [{ date: '2026-12-21', price: 116 }, { date: '2026-12-22', price: 118 }] });
  near(tradeOutlook(base({ doc: { levels: [line] } }), [], ['2026-12-21', '2026-12-22', '2026-12-23']).target.target, 120, 'קו משופע: הערך ביום האחרון');
  eq(tradeOutlook(base({ stop: null, doc: { levels: [target(122)] } }), []).target.ratio, null, 'בלי סטופ אין יחס');
}

section('מה עומד על הפרק: טריידים קודמים, ומתי לא מוצג');
{
  const t = base(), list = [t, closed('2026-11-02', 50), closed('2026-12-01', -20), closed('2026-12-20', 999), closed('2026-10-01', 7, { symbol: 'AAA' }), closed('2026-09-01', 500, { accounts: ['ב'] })];
  const b = tradeOutlook(t, list).before;
  eq(`${b.n}|${b.wins}|${b.pnl}|${b.last.end}`, '2|1|30|2026-12-01', 'רק אותו נייר ואותם תיקים, סגורים, שנסגרו עד תחילת הטרייד');
  eq(tradeOutlook(t, [t]).before.n, 0, 'זה הראשון');
  eq(tradeOutlook(closed('2026-12-01', 5), []), null, 'טרייד סגור');
  eq(tradeOutlook(base({ price: null }), []), null, 'בלי מחיר');
  eq(tradeOutlook(base({ active: false }), []), null, 'לא מסחר אקטיבי');
}
