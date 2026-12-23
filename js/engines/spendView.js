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

/* מה גדל ומה קטן, בממוצע לחודש. חודש נבחר → מול שאר החודשים.
   אחרת החודשים האחרונים (עד 3) מול אותו מספר חודשים שלפניהם.
   null = אין מספיק חודשים להשוואה הוגנת. */
export function growth(list, months, keyOf, month = null) {
  const n = Math.min(3, Math.floor(months.length / 2));
  const now = month ? [month] : months.slice(-n);
  const before = month ? months.filter(m => m !== month) : months.slice(-2 * n, -n);
  if (month ? before.length < 2 : n < 2) return null;
  const m = new Map();
  list.forEach(x => {
    const k = keyOf(x), a = now.includes(x.month), b = before.includes(x.month);
    if (k === null || (!a && !b)) return;
    const g = m.get(k) || { key: k, now: 0, before: 0 };
    if (a) g.now += x.v / now.length; else g.before += x.v / before.length;
    m.set(k, g);
  });
  const items = [...m.values()].map(g => ({ key: g.key, now: round2(g.now), before: round2(g.before), diff: round2(g.now - g.before) }))
    .sort((a, b) => b.diff - a.diff);
  return { now, before, items, diff: round2(items.reduce((a, g) => a + g.diff, 0)) };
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
