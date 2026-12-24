/* ================================================================
   DIVIDENDS — הדיבידנדים שהתקבלו. טהור. (יועד, 24.12.2026: "חסר לי
   בניירות התייחסות לדיבידנדים".)

   הברוקר רושם שתי שורות: "דיב/ IVV US" (לפני מס) ו"מסח/ IVV US" (המס
   שנוכה), בקוד מזומן ולא בסימול הנייר. הנייר נקרא מהשם. ב-IBKR הסימול
   כתוב בשורה עצמה.
   הסכומים מ-itemsOf של friction.js, ולכן הסך כאן = מסך "מס ועמלות".
   באלטשולר הסכום נרשם אחרי מס, בלי שורת מס: gross שם הוא כבר נטו.
   שורה ותיקון שלה באותו יום מתקזזים, ולא מוצגים.
   הסכומים בדולרים. דיבידנד בשקלים (לא נראה עד היום) נספר ב-skipped.
   ================================================================ */
import { itemsOf } from './friction.js';

const isTicker = s => /^[A-Z]{1,5}$/.test(s);
export const NO_SYMBOL = 'לא זוהה';

export function dividendSymbol(r) {
  const own = String(r.Symbol || '').trim().toUpperCase();
  if (isTicker(own)) return own;
  const m = String(r.Name || '').trim().match(/^(?:דיב|מסח)\/\s*([A-Z]{1,5})(?:\s|$)/);
  return m ? m[1] : NO_SYMBOL;
}

/* rows — שורות מנוע מסווגות. מחזיר תשלום לכל יום + תיק + נייר, מהחדש לישן. */
export function dividends(rows) {
  const by = {};
  let skipped = 0;
  rows.forEach(r => itemsOf(r).forEach(i => {
    if (i.bucket !== 'dividend' && i.bucket !== 'divTax') return;
    if (i.cur !== 'USD') { skipped++; return; }
    const symbol = dividendSymbol(r), k = `${i.date}|${i.portfolio}|${symbol}`;
    const g = (by[k] = by[k] || { id: k, date: i.date, portfolio: i.portfolio, symbol, gross: 0, tax: 0 });
    if (i.bucket === 'dividend') g.gross += i.amount; else g.tax += i.amount;
  }));
  const list = Object.values(by).map(g => ({ ...g, net: g.gross - g.tax })).filter(g => Math.abs(g.gross) >= 0.005 || Math.abs(g.tax) >= 0.005)
    .sort((a, b) => b.date.localeCompare(a.date) || b.net - a.net);
  return { list, skipped };
}

export const sumDividends = list => list.reduce((s, x) => ({ gross: s.gross + x.gross, tax: s.tax + x.tax, net: s.net + x.net, n: s.n + 1 }), { gross: 0, tax: 0, net: 0, n: 0 });

const groupBy = (list, key) => {
  const by = {};
  list.forEach(x => { const k = key(x); (by[k] = by[k] || []).push(x); });
  return Object.entries(by).map(([k, l]) => ({ key: k, ...sumDividends(l), last: l.reduce((d, x) => (x.date > d ? x.date : d), '') }));
};

/* לפי שנה, מהישנה לחדשה, כולל שנה בלי דיבידנד באמצע */
export function dividendYears(list) {
  const got = groupBy(list, x => x.date.slice(0, 4)), have = new Map(got.map(y => [y.key, y])), ys = [...have.keys()].map(Number), out = [];
  if (ys.length) for (let y = Math.min(...ys); y <= Math.max(...ys); y++) out.push(have.get(String(y)) || { key: String(y), gross: 0, tax: 0, net: 0, n: 0, last: '' });
  return out;
}

export const dividendSymbols = list => groupBy(list, x => x.symbol).sort((a, b) => b.net - a.net);

/* השנה עד היום, מול השנה שעברה עד אותו תאריך */
export function dividendYtd(list, today) {
  const y = today.slice(0, 4), prev = String(Number(y) - 1), to = prev + today.slice(4);
  return { year: y, now: sumDividends(list.filter(x => x.date.slice(0, 4) === y && x.date <= today)), prev: sumDividends(list.filter(x => x.date.slice(0, 4) === prev && x.date <= to)) };
}
