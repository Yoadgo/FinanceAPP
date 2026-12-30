/* המסחר שלי. כל המספרים מומצאים (הריפו ציבורי) וחושבו ביד. */
import { section, ok, eq } from './lib.mjs';
import { myTrading, rangeFrom, ownerOf } from '../js/engines/myTrading.js';

const t = (symbol, start, end, pnl, o) => ({ key: `${symbol}|${start}`, symbol, start, end, pnl, bench: 10, open: false, pending: false, active: true, accounts: ['איביאי-א'], size: { max: 8000 }, peak: 0, ...o });

section('המסחר שלי: טווח לפי יום הכניסה, וסיכום');
{
  eq(rangeFrom('year', '2026-12-24'), '2026-01-01', 'השנה');
  eq(rangeFrom('q', '2026-12-24'), '2026-09-24', '3 חודשים');
  eq(rangeFrom('all', '2026-12-24'), '', 'הכול');
  eq(ownerOf(['איביאי-יועד', 'IBKR-יועד']), 'יועד', 'בעל התיקים');
  const rows = [
    t('AA', '2025-06-02', '2026-02-02', 900),
    t('BB', '2026-03-02', '2026-03-02', -100),
    t('CC', '2026-03-09', '2026-03-12', 300),
    t('DD', '2026-04-01', '2026-04-01', 50, { open: true }),
    t('EE', '2026-04-01', '2026-04-02', -40, { active: false }),
    t('FF', '2026-04-01', '2026-04-02', -40, { pending: true }),
  ];
  const A = myTrading(rows, { from: '2026-01-01' });
  eq(A.total.n, 2, 'כניסה לפני הטווח לא נספרת, גם כשהיציאה בתוכו; פתוח, לא אקטיבי וממתין לא נספרים');
  eq(A.total.pnl, 200, 'רווח');
  eq(A.total.wins, 1, 'ברווח');
  eq(A.total.avgWin, 300, 'ממוצע מרוויח');
  eq(A.total.avgLoss, -100, 'ממוצע מפסיד');
  eq(A.total.bench, 20, 'המדד');
  eq(A.open, 1, 'פתוחים');
  eq(myTrading(rows).total.n, 3, 'בלי טווח');
  eq(myTrading([t('AA', '2026-03-02', '2026-03-03', 1, { bench: null })]).total.bench, null, 'מדד חסר לטרייד אחד = אין סכום מדד');
  eq(myTrading(rows, { owner: 'ב' }).total.n, 0, 'סינון לפי בעלים');
}

section('המסחר שלי: משך, גודל והרגלים');
{
  const rows = [
    t('AA', '2026-03-02', '2026-03-02', -100, { size: { max: 4000 } }),
    t('AA', '2026-03-04', '2026-03-09', -200, { peak: 1000 }),
    t('AA', '2026-03-23', '2026-04-24', 700, { peak: 900, size: { max: 25000 } }),
    t('BB', '2026-03-04', '2026-03-18', 60, { size: null }),
  ];
  const A = myTrading(rows);
  const n = list => list.map(r => r.n).join(',');
  eq(n(A.durations), '1,1,1,1', 'באותו יום, עד שבוע, עד חודש, יותר');
  eq(n(A.sizes), '1,1,0,1', 'גודל לפי הסכום הגבוה');
  eq(A.unsized, 1, 'בלי גודל ידוע');
  const [quick, gave] = A.habits;
  eq(quick.n, 1, 'חזרה תוך פחות מ-5 ימי מסחר (2 במרץ עד 4 במרץ)');
  eq(quick.of, 4, 'מתוך כל הטריידים');
  eq(gave.of, 1, 'הגיעו ל-10%: 1000 מתוך 8000');
  eq(gave.pnl, -200, 'ונסגרו בלי רווח');
  ok(A.months.map(m => m.id).join() === '2026-03', 'לפי חודש הכניסה');
}
