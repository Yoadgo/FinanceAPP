/* ניירות בלי מחיר, וקריאת הגיליון מעבר לעמודה BZ (23.12.2026). */
import { readFileSync } from 'node:fs';
import { section, ok, eq } from './lib.mjs';
import { withoutPrice } from '../js/engines/priceCoverage.js';
import { PRICES_RANGE } from '../js/config.js';

section('ניירות בלי מחיר');
{
  const T = (symbol, type = 'קניה חול מטח') => ({ symbol, type });
  const prices = { IVV: { price: 731.4 }, BAD: { price: 0 } };
  const r = withoutPrice([T('IVV'), T('NEWA'), T('NEWA'), T('NEWB'), T('NEWB', 'מכירה חול מטח'), T('BAD'), T('99028', 'קניה שח'), T('900', 'ריבית מזומן בשח'), T('QQQ', 'דיבידנד')], prices, ['IVV', 'NEWA']);
  eq(r.held.join(), 'NEWA', 'מוחזק ובלי מחיר');
  eq(r.sold.join(), 'BAD,NEWB', 'נמכר ובלי מחיר; מחיר 0 אינו מחיר; קודי מזומן ודיבידנד לא נספרים');
  eq(withoutPrice([T('A')], null).sold.join(), 'A', 'אין תמונת מחירים — לא קורס');
}

section('טווח הקריאה של גיליון המחירים');
{
  /* הבאג: הטווח A1:BZ3 נגמר ב-HPE, ונייר שנוסף אחריו לגיליון לא נקרא */
  const end = PRICES_RANGE.match(/^A1:([A-Z]+)3$/)[1];
  const col = [...end].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
  ok(col >= 700, `מקום ל-350 ניירות (${end})`);
  ['../js/core/market.js', '../tools/record-closes.mjs'].forEach(f => {
    const src = readFileSync(new URL(f, import.meta.url), 'utf8');
    ok(src.includes('range=${PRICES_RANGE}') && !/range=A1/.test(src), `${f} משתמש בטווח המשותף`);
  });
}
