/* שער דולר–שקל — השלמת חורים ושער יומי (באג 19.12.2026: השערים נעצרו
   בצילום של 29.9, והפקדה מ-14.12 עצרה את גרף "שווי התיק מול המדד"). */
import { section, ok, eq } from './lib.mjs';
import { makeFxSeries, FxMissing, fxHoleStart, parseFrankfurter, fxFromLatest, mergeFxDocs, seriesFromYearDocs, HOLE_DAYS } from '../js/engines/fx.js';
import { depositsUsd } from '../js/engines/series.js';

section('שער דולר–שקל — חורים');
{
  /* המצב במסד ב-19.12: שערים עד 29.9 (שני), ואז כלום */
  const snap = [['2026-09-24', 3.04655], ['2026-09-25', 3.0472], ['2026-09-28', 3.0796], ['2026-09-29', 3.06706]];
  const docs = [{ id: 'fx_2026', year: 2026, rates: Object.fromEntries(snap.map(([d, r]) => [d.slice(5), r])) }];
  const deposit = [{ subCategory: 'DEPOSIT', TotalILS: '10000', Date: '2026-12-14' }];

  /* הבאג, כמו שיועד ראה אותו */
  let err = null;
  try { depositsUsd(deposit, makeFxSeries(seriesFromYearDocs(docs))); } catch (e) { err = e; }
  ok(err instanceof FxMissing && err.date === '2026-12-14', 'לפני התיקון: הפקדה מ-14.12 → FxMissing (השגיאה בצילום המסך)');

  eq(fxHoleStart(snap.map(x => x[0]), '2026-12-19'), '2026-09-30', 'זנב חסר → משלימים מהיום שאחרי השער האחרון');
  eq(fxHoleStart(snap.map(x => x[0]), '2026-10-02'), null, 'שלושה ימים בלי שער — לא חור');
  eq(fxHoleStart(['2026-04-02', '2026-04-07'], '2026-04-08'), null, `פסחא (חמישי→שלישי, ${HOLE_DAYS} ימים) — לא חור`);
  eq(fxHoleStart(['2026-01-01', '2026-03-01', '2026-12-18'], '2026-12-19'), '2026-01-02', 'חור באמצע → מתחילים ממנו');
  eq(fxHoleStart([], '2026-12-19'), null, 'אין שערים בכלל → לא משלימים (זה עניין למיגרציה)');

  /* התשובה של frankfurter.dev, בצורה שבה חזרה מהאתר ב-19.12 */
  const api = { amount: 1, base: 'USD', rates: { '2026-09-29': { ILS: 3.0561 }, '2026-09-30': { ILS: 3.0736 }, '2026-12-11': { ILS: 3.3212 }, '2026-12-14': { ILS: 3.3221 }, 'bad': { ILS: 1 }, '2026-12-15': { ILS: 0 } } };
  const rows = parseFrankfurter(api);
  eq(rows.length, 4, 'תאריך משובש ושער 0 לא נכנסים');

  const existing = { fx_2026: docs[0] };
  const changed = mergeFxDocs(existing, rows, 'existing');
  eq(changed.length, 1, 'מסמך שנה אחד השתנה');
  const r = changed[0].data.rates;
  eq(r['09-29'], 3.06706, 'שער קיים (מהגיליון) לא נדרס בהשלמה');
  eq(r['12-14'], 3.3221, 'היום החסר הושלם');
  eq(Object.keys(existing.fx_2026.rates).length, 4, 'הקלט לא שונה');
  eq(mergeFxDocs({ fx_2026: { year: 2026, rates: r } }, rows, 'existing').length, 0, 'השלמה חוזרת — אין מה לכתוב');

  /* אחרי התיקון — הגרף מקבל שער */
  const fixed = makeFxSeries(seriesFromYearDocs([{ id: 'fx_2026', ...changed[0].data }]));
  eq(depositsUsd(deposit, fixed)[0].usd, 10000 / 3.3221, 'אחרי ההשלמה: ההפקדה מ-14.12 מומרת בשער של 14.12');

  /* משיכת היסטוריה מהגיליון: הגיליון מנצח בימים שלו, והשערים שנרשמו אחריו נשמרים */
  const sheet = [{ date: '2026-09-29', rate: 3.07 }];
  const m = mergeFxDocs({ fx_2026: { year: 2026, rates: r } }, sheet, 'fresh')[0].data.rates;
  eq(m['09-29'], 3.07, 'גיליון → מנצח בתאריך שלו');
  eq(m['12-14'], 3.3221, 'גיליון → לא מוחק שער שהושלם אחריו (קודם המסמך נדרס כולו)');

  /* שער יומי מ-market/latest */
  eq(JSON.stringify(fxFromLatest({ fx: { USDILS: { rate: 3.3173, asOf: '2026-12-19' } } }, '2026-12-19')), JSON.stringify([{ date: '2026-12-19', rate: 3.3173 }]), 'שער יומי נלקח מ-latest עם התאריך שלו');
  eq(fxFromLatest({ fx: {} }, '2026-12-19').length, 0, 'אין שער ב-latest → לא נרשם כלום');
  eq(mergeFxDocs({}, [{ date: '2027-01-03', rate: 3.3 }], 'existing')[0].id, 'fx_2027', 'שנה חדשה → מסמך חדש');
}
