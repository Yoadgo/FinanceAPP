/* נרות: פענוח הגיליון וצירוף לגרף. מחירים מומצאים. */
import { section, eq } from './lib.mjs';
import { parseCandles, withCandles } from '../js/engines/candles.js';

section('נרות');
{
  const T = ['Date', 'Open', 'High', 'Low', 'Close', 'Volume'], L = ['Loading...', '', '', '', '', ''];
  const rows = [['', '', 'ZS', '', '', '', '', '', 'AMD', '', '', '', '', '', 'USDILS', '', '', '', '', ''], ['', '', ...T, ...L], ['', 'QQQ', '46379.66667', '10', '12', '9', '11', '1,000', '', '', '', '', '', ''], ['', '', '46380.54514', '11', '13', '#N/A', '12', '5']];
  const C = parseCandles(rows), d = C.ZS.get('2026-12-23');
  eq(`${Object.keys(C)}|${C.ZS.size}|${d.o}|${d.h}|${d.l}|${d.v}`, 'ZS|1|10|12|9|1000', 'נייר שעוד בטעינה ויום בלי נמוך לא נכנסים; התאריך ממספר סידורי');
  const [a, b, c] = withCandles([{ date: '2026-12-23', px: 11.1 }, { date: '2026-12-22', px: 5 }, { date: '2026-12-23', px: 5.5 }], C.ZS);
  eq(`${a.px}|${a.o}|${a.h}`, '11.1|10|12', 'הסגירה נשארת שלנו');
  eq('o' in b, false, 'יום בלי נר נשאר סגירה');
  eq(`${c.o}|${c.h}|${c.l}|${c.v}`, '5|6|4.5|2000', 'בסיס פיצול אחר: הנר מותאם לסגירה');
  eq(withCandles([{ px: 1 }], undefined).length, 1, 'אין נרות לנייר');
}
