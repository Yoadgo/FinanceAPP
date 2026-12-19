/* התאמת היסטוריית מחירים לפיצול/איחוד שקרה אחרי צילום ההיסטוריה (19.12.2026, ETHA). */
import { section, ok, eq } from './lib.mjs';
import { splitEvents, adjustHistory } from '../js/engines/splits.js';
import { Classifier } from '../js/engines/classifier.js';

const T = o => ({ Portfolio: 'Y', Currency: '$', Commission: 0, Fees: 0, TotalFX: 0, TotalILS: 0, CashBalanceILS: 0, EstimatedTax: 0, ExecutionRate: 0, Qty: 0, Name: '', ...o });
const rows = Classifier.enrichAll([
  T({ Date: '2026-06-10', Type: 'קניה חול מטח', Symbol: 'ETHA', Qty: 1250, ExecutionRate: 20, TotalFX: -25000 }),
  T({ Date: '2026-06-10', Type: 'קניה חול מטח', Symbol: 'ETHA', Qty: 100, ExecutionRate: 20, TotalFX: -2000, Portfolio: 'D' }),
  T({ Date: '2026-10-06', Type: 'הפחתת הון', Symbol: 'ETHA', Qty: -833.33 }),
  T({ Date: '2026-10-06', Type: 'הפחתת הון', Symbol: 'ETHA', Qty: -66.67, Portfolio: 'D' }),
  T({ Date: '2026-10-14', Type: 'מכירה חול מטח', Symbol: 'ETHA', Qty: -0.67, ExecutionRate: 56, TotalFX: 37.52 }),
  // פיצול ישן שההיסטוריה כבר מותאמת אליו
  T({ Date: '2022-01-01', Type: 'קניה חול מטח', Symbol: 'TSLA', Qty: 10, ExecutionRate: 900, TotalFX: -9000 }),
  T({ Date: '2022-08-25', Type: 'הטבה', Symbol: 'TSLA', Qty: 20 }),
]);

section('פיצולים: אירועים מהתנועות');
{
  const ev = splitEvents(rows);
  eq(ev.ETHA.length, 1, 'איחוד באותו יום בשני תיקים = אירוע אחד');
  eq(Math.round(ev.ETHA[0].ratio * 1000) / 1000, 0.333, 'ETHA: יחס 1/3');
  eq(ev.TSLA[0].ratio, 3, 'TSLA: פיצול 1:3 → יחס 3');
}

section('פיצולים: התאמת היסטוריה');
{
  const history = {
    ETHA: [{ date: '2026-10-02', close: 20.1 }, { date: '2026-10-05', close: 20.4 }, { date: '2026-11-16', close: 45 }, { date: '2026-12-18', close: 33.84 }],
    TSLA: [{ date: '2022-08-24', close: 297 }, { date: '2022-08-25', close: 296 }, { date: '2022-08-26', close: 288 }],   // כבר מותאם
  };
  const { history: h, applied } = adjustHistory(history, rows);
  eq(applied.length, 1, 'רק ETHA הותאם');
  eq(Math.round(h.ETHA[1].close * 100) / 100, 61.2, 'ETHA לפני 6.10: $20.40 × 3 = $61.20');
  eq(h.ETHA[2].close, 45, 'אחרי האיחוד — בלי שינוי');
  eq(h.TSLA[0].close, 297, 'TSLA לא מותאם פעמיים');
  eq(history.ETHA[1].close, 20.4, 'המקור לא השתנה');
  // בלי סגירה אחרי האיחוד — מחיר העסקה הראשונה אחריו מכריע
  const r2 = adjustHistory({ ETHA: history.ETHA.slice(0, 2) }, rows);
  eq(r2.applied.length, 1, 'בלי סגירה אחרי — מחיר המכירה ($56) מכריע שזה גולמי');
  // היסטוריה שכבר מותאמת לאיחוד — לא נוגעים
  const r3 = adjustHistory({ ETHA: [{ date: '2026-10-05', close: 61 }, { date: '2026-10-06', close: 59 }] }, rows);
  eq(r3.applied.length, 0, 'היסטוריה שכבר מותאמת לאיחוד — לא נוגעים');
}
