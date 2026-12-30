/* ================================================================
   CHART VIEW — מה רואים בגרף הטרייד: רזולוציה (יום / שבוע / חודש)
   וחלון [a, b) על העמודות. טהור. לתצוגה בלבד, לא מחשב כסף.
   ================================================================ */
export const RES = [['d', 'יומי', 1, 'ימים'], ['w', 'שבועי', 5, 'שבועות'], ['m', 'חודשי', 21, 'חודשים']];
export const RANGES = [['trade', 'הטרייד'], ['3m', '3 ח׳', 63], ['6m', '6 ח׳', 126], ['1y', 'שנה', 252], ['2y', 'שנתיים', 504], ['all', 'הכל']];
const MIN = 10, TAIL = 0.5;                                        // הכי קרוב: 10 עמודות. TAIL = אוויר מימין

const monday = d => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() - ((x.getUTCDay() + 6) % 7)); return x.toISOString().slice(0, 10); };

/* עמודות יומיות → שבועיות / חודשיות. date = יום המסחר האחרון בתקופה, first = הראשון.
   נר כשלחצי מהימים לפחות יש נר; יום בלי נר (לרוב היום) נכנס עם הסגירה שלו. הממוצעים נספרים על העמודות של הרזולוציה, כמו ב-TradingView. */
export function resample(bars, res) {
  if (res === 'd') return bars.map(b => ({ ...b, first: b.date }));
  const key = res === 'w' ? monday : d => d.slice(0, 7), out = [];
  let k = null, g = null;
  bars.forEach(b => {
    const has = b.o > 0 && b.h > 0 && b.l > 0;
    if (key(b.date) !== k) { k = key(b.date); g = { first: b.date, date: b.date, px: b.px, o: b.o > 0 ? b.o : b.px, h: b.px, l: b.px, v: 0, days: 0, with: 0 }; out.push(g); }
    g.date = b.date; g.px = b.px; g.v += b.v || 0; g.days++; g.with += has ? 1 : 0;
    g.h = Math.max(g.h, has ? b.h : b.px); g.l = Math.min(g.l, has ? b.l : b.px);
  });
  const ma = (i, n) => (i < n - 1 ? null : out.slice(i - n + 1, i + 1).reduce((s, x) => s + x.px, 0) / n);
  return out.map(({ days, with: n, ...x }, i) => ({ ...x, ...(n * 2 >= days ? {} : { o: null, h: null, l: null }), ma50: ma(i, 50), ma150: ma(i, 150) }));
}

/* האינדקס של העמודה שמכילה תאריך (אחרי הסוף = האחרונה) */
export function indexOf(B, date) {
  const i = B.findIndex(b => b.date >= date);
  return i < 0 ? B.length - 1 : i;
}

export function clampView([a, b], n) {
  const max = n + TAIL, w = Math.min(max, Math.max(Math.min(MIN, max), b - a));
  const x = Math.min(max - w, Math.max(0, a));
  return [x, x + w];
}

/* f > 1 מתרחקים. at = איפה נשארים במקום, 0 (שמאל) עד 1 (ימין) */
export function zoomView([a, b], f, at, n) {
  const max = n + TAIL, w = Math.min(max, Math.max(Math.min(MIN, max), (b - a) * f)), p = a + (b - a) * at;
  return clampView([p - w * at, p - w * at + w], n);
}

export const panView = ([a, b], d, n) => clampView([a + d, b + d], n);

/* טווח מוכן. t = { start, end, open }. הטרייד תמיד נשאר בתמונה. */
export function rangeView(B, t, key, res) {
  const n = B.length, per = RES.find(r => r[0] === res)[2], i0 = indexOf(B, t.start), i1 = t.open ? n - 1 : indexOf(B, t.end);
  if (key === 'all') return [0, n + TAIL];
  if (key === 'trade') return clampView([i0 - Math.max(3, Math.round(30 / per)), t.open ? n + TAIL : i1 + 1 + Math.max(2, Math.round(15 / per))], n);
  const w = RANGES.find(r => r[0] === key)[2] / per, end = t.open ? n + TAIL : Math.min(n + TAIL, i1 + 1 + Math.max(w * 0.2, Math.min(15 / per, w)));
  return clampView([end - w, end], n);
}

/* הפתיחה: זום אאוט, חצי שנה לפחות וגם שלושה חודשים לפני הכניסה */
export function openView(B, t, res = 'd') {
  const [a, b] = rangeView(B, t, '6m', res), per = RES.find(r => r[0] === res)[2];
  return clampView([Math.min(a, indexOf(B, t.start) - 63 / per), b], B.length);
}

/* החלפת רזולוציה: אותם תאריכים על המסך */
export function remapView(from, [a, b], to) {
  const at = i => from[Math.max(0, Math.min(from.length - 1, i))];
  const x = indexOf(to, at(Math.floor(a)).first), y = indexOf(to, at(Math.ceil(b) - 1).date) + 1 + (b > from.length ? TAIL : 0);
  return clampView([x, y], to.length);
}
