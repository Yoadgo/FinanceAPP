/* ================================================================
   SPEND VIEW — הניתוח של "על מה הוצאנו", מעל consumeRows.
   כל פונקציה מקבלת אותה רשימת שורות ואותם חודשים, כך שכל המספרים
   במסך מתחברים לאותו סכום.

   סוג של שורה: רגיל · טיול (יש תג) · חד-פעמי (סומן). חד-פעמי קודם
   לטיול, כדי ששום שורה לא תיספר פעמיים.
   ================================================================ */
const round2 = n => Math.round(n * 100) / 100;
const total = list => round2(list.reduce((a, x) => a + x.v, 0));

export const KINDS = { all: () => true, regular: x => x.kind === 'regular', special: x => x.kind !== 'regular' };

/* חיתוכים: לפי מה מקבצים. null = השורה לא שייכת לחיתוך (הוצאה בלי טיול). */
export const SLICES = {
  cat: x => x.cat,
  merchant: x => x.r.norm,
  trip: x => x.tag || null,
  card: x => x.r.card || null,
};

/* n החודשים האחרונים שיש בהם נתונים; 0 = הכול. */
export const lastMonths = (months, n) => (n ? months.slice(-n) : months.slice());

export function headline(list, months, month = null) {
  const of = (kind, m) => total(list.filter(x => (m ? x.month === m : true) && KINDS[kind](x)));
  const n = months.length || 1;
  const all = of('all'), regular = of('regular');
  return {
    total: all, avg: round2(all / n), regular, regularAvg: round2(regular / n), special: of('special'),
    month: month ? { total: of('all', month), regular: of('regular', month), special: of('special', month) } : null,
  };
}

/* עמודה לכל חודש, מחולקת לפי המפתח. גם חודש ריק מקבל עמודה. */
export function monthly(list, months, keyOf) {
  return months.map(m => {
    const mine = list.filter(x => x.month === m), parts = {};
    mine.forEach(x => { const k = keyOf(x); parts[k] = round2((parts[k] || 0) + x.v); });
    return { month: m, total: total(mine), parts };
  });
}

/* קבוצות עם הסכום לכל חודש, מהגדולה לקטנה. month = הסכום של חודש אחד,
   והממוצע נשאר של כל התקופה — זה מה שמשווים אליו. */
export function groups(list, months, keyOf, month = null) {
  const m = new Map();
  list.forEach(x => {
    const k = keyOf(x);
    if (k === null) return;
    if (!m.has(k)) m.set(k, { key: k, per: months.map(() => 0), rows: [] });
    const g = m.get(k), i = months.indexOf(x.month);
    g.per[i] = round2(g.per[i] + x.v);
    if (!month || x.month === month) g.rows.push(x);
  });
  return [...m.values()].map(g => ({ ...g, sum: total(g.rows), avg: round2(g.per.reduce((a, v) => a + v, 0) / (months.length || 1)) }))
    .filter(g => g.rows.length).sort((a, b) => b.sum - a.sum);
}

/* מול מה משווים. month: החודש שנבחר מול הממוצע של שאר החודשים. recent:
   החודשים האחרונים (עד 3) מול אותו מספר חודשים שלפניהם. total: כל
   התקופה, בלי השוואה. before ריק = אין למה להשוות. */
export function span(months, view, month) {
  if (view === 'month') return { now: [month], before: months.filter(m => m !== month) };
  if (view === 'total') return { now: months.slice(), before: [] };
  const n = Math.min(3, Math.floor(months.length / 2));
  return { now: months.slice(-n), before: months.slice(-2 * n, -n) };
}

/* כל קבוצה: now ו-before כממוצע לחודש, ההפרש, והסכום בכל חודש. גם מי
   שנעלם החודש נמצא ברשימה: ירידה ל-0 היא שינוי. מהגדול לקטן לפי now. */
export function compare(list, months, keyOf, { now, before }) {
  const avg = (g, ms) => (ms.length ? round2(ms.reduce((a, m) => a + g.per[months.indexOf(m)], 0) / ms.length) : null);
  return groups(list, months, keyOf).map(g => {
    const a = avg(g, now), b = avg(g, before);
    return { ...g, now: a, before: b, diff: b === null ? null : round2(a - b) };
  }).filter(g => g.now || g.before).sort((a, b) => b.now - a.now || b.before - a.before);
}

/* בתי עסק: סכום, כמה קניות וכמה בקנייה. תשלומים של אותה עסקה הם קנייה
   אחת, וזיכוי מקטין את הסכום בלי להיספר כקנייה. */
export function merchants(list) {
  const m = new Map();
  list.forEach(({ r, v }) => {
    const g = m.get(r.norm) || { name: r.norm, sum: 0, buys: new Set() };
    g.sum += v;
    if (r.charge > 0) g.buys.add(r.installments > 1 ? `${r.date}|${r.amount}|${r.installments}` : r.id);
    m.set(r.norm, g);
  });
  return [...m.values()].map(g => ({ name: g.name, sum: round2(g.sum), count: g.buys.size, each: g.buys.size ? round2(g.sum / g.buys.size) : null }))
    .sort((a, b) => b.sum - a.sum);
}
