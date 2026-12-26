/* ================================================================
   MEASURE — השינוי בין שני ימים על גרף, ותוכנית הגלגול של מספר. טהור, נבדק ב-node.
     diff   — הפרש בין שני סכומים (שווי, רווח, מחיר).
     growth — תשואה בין שני ימים על קו שנמדד באחוזים מתחילת הטווח:
              מ-+10% ל-+21% זו תשואה של 10%, לא 11%.
   הסדר בין הימים לא משנה: תמיד מהמוקדם למאוחר.
   ================================================================ */
const pair = (data, i, j) => { const a = data[Math.min(i, j)], b = data[Math.max(i, j)]; return a && b ? [a.value, b.value] : null; };
export function diff(data, i, j) { const p = pair(data, i, j); return p ? p[1] - p[0] : null; }
export function growth(data, i, j) { const p = pair(data, i, j); return p && p[0] > -100 ? ((1 + p[1] / 100) / (1 + p[0] / 100) - 1) * 100 : null; }
/* המקום בסדרה של היום הזה, או של היום האחרון שלפניו. -1 = לפני תחילת הסדרה */
export function indexAt(data, time) { let lo = 0, hi = data.length; while (lo < hi) { const m = (lo + hi) >> 1; if (data[m].time <= time) lo = m + 1; else hi = m; } return lo - 1; }

/* מספר שהשתנה: תו לתו מימין { c, from }. from = הספרה הקודמת, null = ספרה
   שנוספה, בלי from = לא זז (ui/motion.js מגלגל לפי זה) */
const isDigit = c => c >= '0' && c <= '9';
/* תו לתו מימין: { c, from }. from = הספרה הקודמת, null = ספרה שנוספה, undefined = לא זז */
export function rollPlan(before, after) {
  return [...after].map((c, i) => {
    if (!isDigit(c)) return { c };
    if (before === null) return { c, from: null };
    const old = before[before.length - (after.length - i)];
    return old === c ? { c } : { c, from: old !== undefined && isDigit(old) ? Number(old) : null };
  });
}
