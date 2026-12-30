/* גרף הטרייד: רזולוציה וחלון (engines/chartView.js). מספרים מומצאים. */
import { section, ok } from './lib.mjs';
import { resample, indexOf, clampView, zoomView, panView, rangeView, openView, remapView } from '../js/engines/chartView.js';

const eq = (a, b, msg) => ok(JSON.stringify(a) === JSON.stringify(b), `${msg} — קיבלתי ${JSON.stringify(a)}, ציפיתי ${JSON.stringify(b)}`);
const iso = i => new Date(Date.UTC(2026, 0, 5) + i * 86400000).toISOString().slice(0, 10);          // 5.1.2026 = יום שני
const days = Array.from({ length: 700 }, (_, i) => i).filter(i => i % 7 < 5);                      // 500 ימי מסחר
const bars = days.map((d, k) => ({ date: iso(d), px: 100 + k, o: 99 + k, h: 102 + k, l: 98 + k, v: 10 }));

section('גרף — שבועי וחודשי');
const w = resample(bars, 'w');
eq(w.length, 100, 'חמישה ימי מסחר = שבוע');
eq([w[0].first, w[0].date], [iso(0), iso(4)], 'תאריכי השבוע');
eq([w[0].o, w[0].h, w[0].l, w[0].px, w[0].v], [99, 106, 98, 104, 50], 'פתיחה ראשונה, גבוה, נמוך, סגירה אחרונה, סכום מחזור');
eq(w[48].ma50, null, 'אין ממוצע 50 לפני 50 שבועות');
eq(w[49].ma50, w.slice(0, 50).reduce((s, b) => s + b.px, 0) / 50, 'ממוצע על סגירות שבועיות');
const part = resample([{ date: iso(0), px: 2, o: 2, h: 3, l: 1, v: 5 }, { date: iso(1), px: 4 }], 'w');
eq([part[0].o, part[0].h, part[0].l, part[0].px], [2, 4, 1, 4], 'היום בלי נר: נכנס לנר של השבוע עם הסגירה שלו');
const few = resample([{ date: iso(0), px: 1 }, { date: iso(1), px: 2 }, { date: iso(2), px: 3, o: 3, h: 3, l: 3 }], 'w');
eq([few[0].o, few[0].h, few[0].px], [null, null, 3], 'רוב הימים בלי נר = בלי נר');
eq(resample(bars, 'm')[0].date, '2026-01-30', 'חודש נסגר ביום המסחר האחרון שלו');
eq(resample(bars, 'd')[7].first, bars[7].date, 'יומי: first = date');
eq(indexOf(w, iso(8)), 1, 'תאריך באמצע שבוע שייך לשבוע שלו');

section('גרף — החלון');
eq(clampView([-50, 0], 500), [0, 50], 'לא עוברים את ההתחלה');
eq(clampView([480, 530], 500), [450.5, 500.5], 'ולא את הסוף');
eq(clampView([100, 101], 500), [100, 110], 'מינימום 10 עמודות');
eq(clampView([0, 2000], 500), [0, 500.5], 'מקסימום הכל');
eq(clampView([0, 3], 4), [0, 4.5], 'נייר עם מעט ימים');
eq(zoomView([100, 200], 2, 0.5, 500), [50, 250], 'התרחקות סביב האמצע');
eq(zoomView([100, 200], 0.5, 1, 500), [150, 200], 'התקרבות שנשארת צמודה לימין');
eq(panView([100, 200], -30, 500), [70, 170], 'הזזה');

const closed = { start: bars[200].date, end: bars[220].date, open: false }, open = { start: bars[480].date, open: true };
const has = ([a, b], i) => a <= i && b >= i + 1;
['trade', '3m', '6m', '1y', '2y', 'all'].forEach(k => {
  const v = rangeView(bars, closed, k, 'd');
  ok(has(v, 200) && has(v, 220), `טווח ${k}: הטרייד הסגור בתמונה — ${v}`);
});
eq(rangeView(bars, closed, 'all', 'd'), [0, 500.5], 'הכל');
eq(rangeView(bars, open, '1y', 'd'), [248.5, 500.5], 'טרייד פתוח: נגמר היום');
const v0 = openView(bars, closed);
ok(v0[1] - v0[0] >= 126 && has(v0, 137), `הפתיחה: חצי שנה לפחות ושלושה חודשים לפני הכניסה — ${v0}`);
ok(openView(bars, { start: bars[100].date, open: true }).join() === '37,500.5', 'טרייד ארוך: מתחיל לפניו ומגיע להיום');

const d = resample(bars, 'd'), wv = remapView(d, [0, 500.5], w);
eq(wv, [0, 100.5], 'מיומי לשבועי: אותם תאריכים');
eq(remapView(w, wv, d), [0, 500.5], 'ובחזרה');
eq(remapView(d, [200, 300], w), [40, 60], 'חלון באמצע');
