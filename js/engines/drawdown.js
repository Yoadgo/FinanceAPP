/* ================================================================
   DRAWDOWN — רווח נטו, השיא שלו, וכמה ירדנו מהשיא. טהור, נבדק ב-node.
   (יועד, 19.12.2026: בגרף "שווי מול הון שהושקע" משיכה של $35K ביוני
   הזיזה את שני הקווים יחד, והגרף נראה שטוח — לא רואים שהרווח נשחק
   מכ-$100K בשיא של מאי לכ-$37K.)

   שלושה מספרים לכל יום:
     · pnl   — רווח נטו בדולרים = שווי התיק − ההון שהושקע (נטו, אחרי משיכות).
               משיכה מורידה את שניהם באותו סכום, ולכן לא משנה את הרווח.
     · hwm   — השיא של הרווח הנטו עד אותו יום (קו מדרגות).
     · ddPct — הירידה מהשיא באחוזים, מתוך מדד תשואה "נקי מתזרים" (TWR):
               כל יום מקבל תשואה, והתשואות מוכפלות זו בזו. כסף שנכנס או
               יצא לא נחשב תשואה — לכן משיכה לא יוצרת "נפילה" מלאכותית.
               ירידה מהשיא בדולרים (pnl − hwm) הייתה מגיבה גם לגודל התיק.

   ההנחה על תזמון התזרים בתוך היום (יש רק שווי סוף יום):
     ההפקדה/המשיכה נחשבת כאילו קרתה בסוף היום, אחרי תנועת השוק.
       תשואת היום = (שווי היום − תזרים היום) / שווי אתמול − 1
     כסף שהופקד היום לא "הרוויח" את תנועת היום, וכסף שנמשך היום כן היה
     בשוק עד הסגירה. כשהשווי של אתמול קטן מ-$1 (יום ראשון, תיק ריק) —
     תשואת היום 0.
   ================================================================ */

const MIN_BASE = 1;                                  // דולר — מתחת לזה אין ממה לחשב תשואה

/* value, invested — [{ time, value }] מ-investSeries (אותם ימים).
   deposits — [{ date, usd }] מ-depositsUsd (משיכה = שלילי).
   מחזיר [{ time, value, invested, pnl, hwm, index, ddPct, flow }]. */
export function pnlDrawdown({ value, invested, deposits }) {
  const inv = new Map((invested || []).map(p => [p.time, p.value]));
  const flows = [...(deposits || [])].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const out = [];
  let fi = 0, prevV = null, index = 1, peakIdx = 1, hwm = -Infinity, lastInv = 0;
  (value || []).forEach(p => {
    /* תזרים שתאריכו עד היום הזה (כולל ימים בלי נקודה — סוף שבוע) נכנס ליום הזה */
    let flow = 0;
    while (fi < flows.length && flows[fi].date <= p.time) flow += flows[fi++].usd;
    if (prevV !== null && prevV >= MIN_BASE) index *= (p.value - flow) / prevV;
    prevV = p.value;
    if (index > peakIdx) peakIdx = index;
    if (inv.has(p.time)) lastInv = inv.get(p.time);
    const pnl = p.value - lastInv;
    if (pnl > hwm) hwm = pnl;
    out.push({ time: p.time, value: p.value, invested: lastInv, pnl, hwm, index, ddPct: (index / peakIdx - 1) * 100, flow });
  });
  return out;
}

/* סיכום לטווח [from, to] — לשורה שמעל הגרף. השיא והירידה נמדדים מכל
   ההיסטוריה (לא מתחילת הטווח): "כמה אני רחוק מהשיא" לא משתנה כשמקצרים את התצוגה. */
export function drawdownSummary(points, from = '0000', to = '9999') {
  const inR = (points || []).filter(p => p.time >= from && p.time <= to);
  if (!inR.length) return null;
  const last = inR[inR.length - 1];
  const worst = inR.reduce((w, p) => (p.ddPct < w.ddPct ? p : w), inR[0]);
  const peakDay = [...(points || [])].filter(p => p.time <= last.time).reverse().find(p => p.pnl === last.hwm);
  return { last, worst, peakDay: peakDay ? peakDay.time : null, offPeak: last.pnl - last.hwm };
}
