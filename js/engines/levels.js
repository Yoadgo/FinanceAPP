/* ================================================================
   LEVELS — הצורה של קו ניתוח טכני, כמו ב-TradingView. טהור.

   רמה = { price, type, role, note } ואחת משלוש צורות:
     מחיר  — קו אופקי. אין שדה נוסף.
     אזור  — to: הקצה השני של המלבן. price = הקצה שממנו מודדים.
     קו    — line: [{ date, price }, { date, price }], שתי הנקודות שדרכן הוא
             עובר. נמשך ימינה בלי סוף. price = ערך הקו ביום הכניסה, לרשימה.

   from — היום שממנו הקו האופקי או האזור מצוירים. חסר = לכל הרוחב.

   הקו ישר לפי ימי מסחר ולא לפי ימי לוח, ובסולם מחיר רגיל, כמו בגרף של
   TradingView: סוף שבוע לא מזיז אותו.
   ================================================================ */
const DAY = 86400000;
const weekdays = (a, b) => { let n = 0; for (let t = Date.parse(a); t < Date.parse(b); t += DAY) { const w = new Date(t).getUTCDay(); if (w > 0 && w < 6) n++; } return n; };
/* המקום של יום בציר ימי המסחר. מחוץ למחירים שיש לנו: לפי ימי חול */
function place(dates, d) {
  const n = dates.length;
  if (!n) return weekdays('2000-01-03', d);
  if (d < dates[0]) return -weekdays(d, dates[0]);
  if (d > dates[n - 1]) return n - 1 + weekdays(dates[n - 1], d);
  return dates.findIndex(x => x >= d);
}
export const isLine = l => Array.isArray(l.line) && l.line.length === 2 && l.line.every(p => p.date && Number(p.price) > 0) && l.line[0].date !== l.line[1].date;
/* line — שתי נקודות · dates — ימי המסחר, ממוינים. מחזיר פונקציה: יום → מחיר, או null */
export function lineOver(line, dates) {
  const [a, b] = [...line].sort((p, q) => p.date.localeCompare(q.date)), i = place(dates, a.date), j = place(dates, b.date);
  if (i === j) return () => null;
  const step = (Number(b.price) - Number(a.price)) / (j - i);
  return d => (d < a.date ? null : Number(a.price) + step * (place(dates, d) - i));
}
export const lineAt = (line, dates, d) => lineOver(line, dates)(d);
/* מחירי הרמה, כולל הצורה, מוכפלים (פיצול) */
export const scaleLevel = (l, f) => ({ ...l, price: f(l.price), ...(l.to === undefined ? {} : { to: f(l.to) }), ...(l.line ? { line: l.line.map(p => ({ ...p, price: f(p.price) })) } : {}) });
/* 'קו יורד' · 'קו עולה' · 'אזור' · '' */
export const shapeName = l => { if (l.to > 0) return 'אזור'; if (!isLine(l)) return ''; const [a, b] = [...l.line].sort((p, q) => p.date.localeCompare(q.date)); return Number(b.price) < Number(a.price) ? 'קו יורד' : Number(b.price) > Number(a.price) ? 'קו עולה' : 'קו'; };
/* הערך שנשמר ב-price: ביום הכניסה, ובקו שמתחיל אחריה — בנקודה הראשונה שלו */
export const linePrice = (line, dates, entry) => { const start = line.reduce((m, p) => (p.date < m ? p.date : m), line[0].date); return lineAt(line, dates, entry > start ? entry : start); };

/* לקו משופע אין מחיר אחד: ערכו ביום הכניסה, וערכו עכשיו (או ביום היציאה).
   null = הקו עוד לא התחיל, או שכבר ירד מתחת ל-0 */
export function lineValues(line, dates, entry, end) {
  const on = lineOver(line, dates), v = d => { const p = on(d); return p > 0 ? p : null; };
  return { entry: v(entry), last: v(end || dates[dates.length - 1] || entry) };
}

const near = (a, b) => Math.abs(a - b) < 0.005, plain = l => !l.line && l.to === undefined;
const edges = l => [l.price, l.to].sort((a, b) => a - b), points = l => [...l.line].sort((a, b) => a.date.localeCompare(b.date));
/* אותו סוג ואותה צורה בדיוק */
export const sameLine = (a, b) => a.type === b.type && (plain(a) ? plain(b) && near(a.price, b.price)
  : a.line ? !!b.line && points(a).every((p, i) => p.date === points(b)[i].date && near(p.price, points(b)[i].price))
    : b.to !== undefined && !b.line && edges(a).every((p, i) => near(p, edges(b)[i])));
const oneRole = (a, b) => !a.role || !b.role || a.role === b.role;
/* הרמה הרשומה ש-l מדבר עליה, או -1: אותה צורה; צורה שבאה במקום מחיר בודד
   (בקו עד 1.5%, הקרוב ביותר, כי המחיר נקרא בעין); או מחיר בודד שהצורה כבר החליפה */
export function matchLevel(list, l) {
  const exact = list.findIndex(x => sameLine(x, l));
  if (exact >= 0) return exact;
  const fits = (x, tol) => x.type === l.type && oneRole(x, l) && Math.abs(x.price - l.price) < tol;
  if (plain(l)) return list.findIndex(x => !plain(x) && fits(x, 0.005));
  let best = -1;
  list.forEach((x, i) => { if (plain(x) && fits(x, l.line ? l.price * 0.015 : 0.005) && (best < 0 || Math.abs(x.price - l.price) < Math.abs(list[best].price - l.price))) best = i; });
  return best;
}
/* הוספת רמה לרשימה: רמה שכבר רשומה מקבלת את מה שחסר לה. אזור בולע מחיר בודד
   שנרשם על הקצה השני שלו, רק אם אין בו תפקיד או הערה משלו. */
export function addLevel(list, l) {
  const i = matchLevel(list, l), out = [...list];
  if (i < 0) out.push(l);
  else {
    const x = out[i], shape = plain(x) && !plain(l) ? (l.line ? { line: l.line, price: l.price } : { to: l.to }) : null;
    out[i] = { ...x, ...(shape || {}), ...(l.from && !x.from && !x.line ? { from: l.from } : {}), ...(l.role && !x.role ? { role: l.role } : {}), ...(l.note && !x.note ? { note: l.note } : {}) };
  }
  return l.to === undefined ? out : out.filter(x => !(plain(x) && near(x.price, l.to) && x.type !== 'average' && !x.role && (!x.note || x.note === l.note || x.note === (list[i] || {}).note)));
}
/* אין ב-l שום דבר חדש על מה שרשום */
export function covers(list, l) {
  const x = list[matchLevel(list, l)];
  return !!x && (!l.note || !!x.note) && (plain(l) || !plain(x)) && (!l.from || !!x.from || !!x.line);
}
/* אישור הצעה בזמן שהטופס פתוח. rows — מה שבטופס, had — מה שהיה שמור, now — מה
   ששמור עכשיו. מה שהוקלד או הוסר בטופס נשאר כך, וכל השאר לפי מה ששמור עכשיו. */
export function reconcile(rows, had, now) {
  const row = g => rows.find(r => r.type === g.type && near(Number(r.price), g.price)), used = new Set(), out = [];
  const shape = l => JSON.stringify([Number(l.to) || 0, (l.line || []).map(p => [p.date, Number(p.price)])]), val = (l, k) => l[k] || '';
  now.forEach(l => {
    const g = had[matchLevel(had, l)], r = g && row(g);
    if (!g) { out.push(l); return; }
    if (!r) return;
    used.add(r);
    const mine = shape(r) !== shape(g);
    const { line, to, from, ...base } = l, kept = mine ? r : l;
    out.push({ ...base, price: kept.price, ...(kept.line ? { line: kept.line } : kept.to !== undefined ? { to: kept.to } : {}), ...(kept.from ? { from: kept.from } : {}), note: val(r, 'note') !== val(g, 'note') ? r.note : val(l, 'note'), role: val(r, 'role') !== val(g, 'role') ? r.role : val(l, 'role') });
  });
  had.forEach(g => { const r = row(g); if (r && !used.has(r) && shape(r) === shape(g) && val(r, 'note') === val(g, 'note') && val(r, 'role') === val(g, 'role')) used.add(r); });
  return [...out, ...rows.filter(r => !used.has(r) && (r.price || r.line || r.to || r.note))];
}
