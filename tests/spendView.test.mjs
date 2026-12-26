/* בדיקות הניתוח של "על מה הוצאנו" (spendView.js). הכלל המרכזי: כל חיתוך
   מתחבר לאותו סכום כמו summarize. */
import { section, ok, eq } from './lib.mjs';
import * as S from '../js/engines/spend.js';
import * as V from '../js/engines/spendView.js';

section('על מה הוצאנו — ניתוח');
{
  const offsets = { items: { b: { amount: 100, src: '', note: '' } } }, marks = { items: { big: { note: 'דלת' } } };
  const R = (id, m, charge, o = {}) => S.rowOf({ id, date: `${m}-05`, billingKey: m, card: '1111', merchant: id, merchantNorm: id, amount: charge, charge, status: 'ok', ...o }, marks, offsets);
  const rows = [
    R('a', '2026-01', 200, { category: 'מזון', subcategory: 'סופר', merchantNorm: 'רמי לוי' }),
    R('a2', '2026-01', 100, { category: 'מזון', merchantNorm: 'רמי לוי' }),
    R('b', '2026-02', 500, { category: 'קניות' }),                                  // קוזזו 100 → 400
    R('c', '2026-02', 900, { category: 'נסיעות', tag: 'טיול' }),
    R('cr', '2026-03', -300, { offsetOf: 'c' }),                                    // זיכוי על הטיול
    R('big', '2026-03', 3000),                                                      // חד-פעמי בלי קטגוריה
    R('p', '2026-03', 50),                                                          // בהמתנה
    R('t', '2026-03', 777, { category: 'העברות' }),                                 // לא נספר
    R('d', '2026-04', 600, { category: 'מזון', merchantNorm: 'רמי לוי' }),
    R('i1', '2026-03', 40, { category: 'קניות', merchantNorm: 'KSP', date: '2026-02-20', amount: 80, noteKind: 'installment', installment: 1, installments: 2 }),
    R('i2', '2026-04', 40, { category: 'קניות', merchantNorm: 'KSP', date: '2026-02-20', amount: 80, noteKind: 'installment', installment: 2, installments: 2 }),
    R('w', '2026-04', 135, { merchantNorm: 'תקון' }), R('w2', '2026-04', -135, { merchantNorm: 'תקון' }),   // זוג מתקזז
  ];
  const washPairs = S.washPairs(rows), opt = { washPairs }, months = S.months(rows);
  const list = S.consumeRows(rows, opt), sm = S.summarize(rows, opt);
  const add = a => Math.round(a.reduce((x, y) => x + y, 0) * 100) / 100;

  eq(add(list.map(x => x.v)), sm.spend, 'סך השורות = summarize.spend (אחרי קיזוז, בלי העברות וזוגות)');
  eq(sm.spend, 200 + 100 + 400 + 900 - 300 + 3000 + 50 + 600 + 80, 'הסכום בחישוב ידני');
  const cats = V.groups(list, months, V.SLICES.cat);
  ok(sm.byCat.every(c => cats.find(g => g.key === c.cat).sum === c.sum) && cats.length === sm.byCat.length, 'כל קטגוריה = summarize.byCat');
  ok(cats.every(g => add(g.per) === g.sum), 'החודשים של כל קטגוריה מתחברים לסכום שלה');
  eq(add(V.groups(list, months, V.SLICES.merchant).map(g => g.sum)), sm.spend, 'לפי בית עסק — אותו סכום');
  eq(add(V.groups(list, months, V.SLICES.card).map(g => g.sum)), sm.spend, 'לפי כרטיס — אותו סכום');
  const trip = V.groups(list, months, V.SLICES.trip);
  ok(trip.length === 1 && trip[0].sum === 600, 'טיול: הזיכוי המקושר מקטין אותו, ומי שאין לו תג לא מופיע');

  const hl = V.headline(list, months, '2026-03');
  eq(hl.total, sm.spend, 'סך הכול');
  eq(hl.special, 600 + 3000, 'טיולים וחד-פעמי');
  eq(add([hl.regular, hl.special]), hl.total, 'רגיל + טיולים וחד-פעמי = הכול');
  eq(hl.regularAvg, add([hl.regular / 4]), 'חודש רגיל = חלוקה ב-4 חודשים');
  eq(hl.month.total, -300 + 3000 + 50 + 40, 'חודש נבחר');

  const mon = V.monthly(list, ['2025-12', ...months], V.SLICES.cat);
  ok(mon[0].total === 0 && mon.length === 5, 'חודש בלי הוצאות מקבל עמודה ריקה');
  ok(mon.every(m => add(Object.values(m.parts)) === m.total), 'חלקי העמודה מתחברים לגובה שלה');

  const picked = V.groups(list, months, V.SLICES.cat, '2026-04').find(g => g.key === 'מזון');
  ok(picked.sum === 600 && picked.avg === 225 && picked.rows.length === 1, 'חודש נבחר: סכום החודש, ממוצע של כל התקופה');

  /* חודש הקנייה: i1/i2 נקנו ב-20.2 וחויבו במרץ ובאפריל → פברואר ומרץ, לא שניהם בפברואר */
  const buy = S.consumeRows(rows, { ...opt, basis: 'month' }), at = id => buy.find(x => x.r.id === id).month;
  eq(`${at('i1')}|${at('i2')}|${at('a')}`, '2026-02|2026-03|2025-12', 'כל שורה, גם תשלום, בחודש שלפני החיוב שלה');
  eq(add(buy.map(x => x.v)), sm.spend, 'לפי קנייה — אותו סכום כולל');
  const jan = S.rowOf({ id: 'j', date: '2025-11-02', billingKey: '2026-01', charge: 5, amount: 10, installment: 2, installments: 2 });
  eq(S.months([jan], 'month').join(), '2025-12', 'חיוב בינואר → תשלום של דצמבר בשנה הקודמת');

  const cmp = (view, m) => V.compare(list, months, V.SLICES.cat, V.span(months, view, m));
  const sp = V.span(months, 'recent');
  eq(sp.now.join() + '|' + sp.before.join(), '2026-03,2026-04|2026-01,2026-02', 'שני החודשים האחרונים מול השניים שלפניהם');
  eq(cmp('recent').find(g => g.key === 'מזון').diff, 150, 'מזון: 300 לחודש מול 150');
  const one = cmp('month', '2026-04').find(g => g.key === 'מזון');
  ok(one.now === 600 && one.before === 100 && one.diff === 500, 'חודש אחד מול ממוצע שאר החודשים: 600 מול 100');
  eq(cmp('month', '2026-04').find(g => g.key === 'נסיעות').now, 0, 'קטגוריה שלא הייתה החודש נשארת, כדי שהירידה תיראה');
  eq(add(cmp('month', '2026-03').map(g => g.now)), hl.month.total, 'סכום הטבלה = סך החודש');
  ok(cmp('total').every(g => g.diff === null) && add(cmp('total').map(g => g.sum)) === sm.spend, 'כל התקופה: בלי השוואה, אותו סכום');

  const mer = V.merchants(list);
  const ksp = mer.find(m => m.name === 'KSP'), rl = mer.find(m => m.name === 'רמי לוי');
  ok(ksp.count === 1 && ksp.sum === 80, 'שני תשלומים של אותה עסקה = קנייה אחת');
  ok(rl.count === 3 && rl.each === 300, 'כמה קניות וכמה בקנייה');
  ok(mer.find(m => m.name === 'cr').each === null, 'זיכוי לא נספר כקנייה');
  eq(V.lastMonths(months, 2).join(), '2026-03,2026-04', 'טווח: החודשים האחרונים');
}
