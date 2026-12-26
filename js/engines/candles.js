/* ================================================================
   CANDLES — פתיחה, גבוה, נמוך ומחזור לכל יום, מהגיליון "FinanceAPP — נרות".
   טהור.

   הגיליון: שורה 1 = הנייר, בראש כל בלוק של 6 עמודות (מהעמודה השלישית);
   שורה 2 = הכותרת של GOOGLEFINANCE "all" (Date, Open, High, Low, Close,
   Volume); מתחתיה 420 הימים האחרונים. התאריך הוא מספר סידורי של Sheets,
   כך שהוא לא תלוי בהגדרות האזור. בלוק שעוד "בטעינה" פשוט לא נכנס.
   הנרות לתצוגה בלבד: שום חישוב של כסף לא קורא אותם.
   ================================================================ */
const num = v => { const x = parseFloat(String(v ?? '').replace(/,/g, '')); return Number.isFinite(x) ? x : null; };
const isoOf = v => { const n = num(v); return n > 40000 && n < 80000 ? new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 86400000).toISOString().slice(0, 10) : ''; };

/* rows = parseCsv(text) → { SYM: Map(date → { o, h, l, c, v }) } */
export function parseCandles(rows) {
  const out = {}, head = rows[0] || [];
  for (let k = 2; k < head.length; k += 6) {
    const sym = String(head[k] || '').trim().toUpperCase(), titles = (rows[1] || []).slice(k, k + 6).map(x => String(x).trim()).join();
    if (!/^[A-Z]{1,5}$/.test(sym) || titles !== 'Date,Open,High,Low,Close,Volume') continue;
    const days = new Map();
    rows.slice(2).forEach(r => {
      const date = isoOf(r[k]), [o, h, l, c, v] = [1, 2, 3, 4, 5].map(i => num(r[k + i]));
      if (date && o > 0 && h > 0 && l > 0 && c > 0) days.set(date, { o, h, l, c, v: v || 0 });
    });
    if (days.size) out[sym] = days;
  }
  return out;
}

/* מצרף נר לכל יום בגרף. הסגירה נשארת שלנו (bars.px), כדי שהגרף והרווח ידברו על
   אותו מחיר. הפרש של יותר מ-3% ביניהן = בסיס פיצול אחר, והנר מותאם לסגירה. */
export function withCandles(bars, days) {
  if (!days) return bars;
  return bars.map(b => {
    const d = days.get(b.date);
    if (!d) return b;
    const r = b.px / d.c, k = Math.abs(r - 1) > 0.03 ? r : 1, o = d.o * k;
    return { ...b, o, h: Math.max(d.h * k, o, b.px), l: Math.min(d.l * k, o, b.px), v: d.v / k };
  });
}
