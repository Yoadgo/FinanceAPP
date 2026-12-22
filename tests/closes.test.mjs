/* סגירה יומית — מתי ואיזו. */
import { section, ok, eq } from './lib.mjs';
import { parsePricesSheet } from '../js/engines/pricesSheet.js';
import { parseCsv } from '../js/ingest/csv.js';
import { closeTarget, expectedTradeDate, isHalfDay, closesFrom, mergeCloses, mergeHistoryDocs, prevWeekday, addToFile, planFill } from '../js/engines/closes.js';

section('סגירה יומית');
{
  const at = s => new Date(s);               // UTC
  const T = (date, hhmm) => ({ date, minutes: Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3)) });
  const J = x => JSON.stringify(x);
  /* 30.9.2026 היה יום רביעי. ניו יורק = UTC−4 בקיץ. */
  eq(J(closeTarget(T('2026-09-30', '16:10'), at('2026-09-30T21:00:00Z'))), J({ date: '2026-09-30', mode: 'price' }), 'אחרי הסגירה → היום, לפי המחיר');
  eq(J(closeTarget(T('2026-09-30', '10:40'), at('2026-09-30T15:00:00Z'))), J({ date: '2026-09-29', mode: 'derive' }), 'באמצע המסחר → אתמול, מחושב מהשינוי');
  eq(J(closeTarget(T('2026-09-29', '16:00'), at('2026-09-30T11:00:00Z'))), J({ date: '2026-09-29', mode: 'price' }), 'לפני הפתיחה → אתמול, לפי המחיר');
  eq(closeTarget(T('2026-10-02', '16:00'), at('2026-10-03T15:00:00Z')).date, '2026-10-02', 'שבת → שישי');
  eq(closeTarget(T('2026-09-30', '15:50'), at('2026-09-30T20:05:00Z')), null, 'עיכוב של גוגל: 16:05 והמחיר מ-15:50 → עוד לא סגירה');

  /* הבאג של 22.12.2026: עותק ישן של הגיליון, מחירי 10.12, נרשם כסגירה של 22.12 */
  const bug = at('2026-12-22T21:35:52Z');
  eq(closeTarget(T('2026-12-10', '16:00'), bug).date, '2026-12-10', 'עותק ישן → משויך ליום האמיתי שלו, לא ל-22.12');
  eq(closeTarget(T('2026-12-10', '14:20'), bug), null, 'עותק ישן מאמצע יום → לא נרשם');
  eq(closeTarget(null, bug), null, 'אין זמן עסקה → לא נרשם');
  eq(expectedTradeDate(bug), '2026-12-22', 'ב-22.12 אחרי הסגירה מצפים למחיר מ-22.12');
  eq(expectedTradeDate(at('2026-12-22T14:40:00Z')), '2026-12-21', '9:40 בניו יורק — מחיר של אתמול עוד תקין');
  eq(expectedTradeDate(at('2026-12-20T15:00:00Z')), '2026-12-18', 'יום ראשון → שישי');
  eq(closeTarget(T('2026-11-25', '16:00'), at('2026-11-26T22:00:00Z')).date, '2026-11-25', 'חג ההודיה → הסגירה של אתמול, בלי סגירה מדומה לחג');
  ok(isHalfDay('2026-11-27') && isHalfDay('2026-12-24') && !isHalfDay('2026-12-23') && !isHalfDay('2026-11-20'), 'ימי מסחר מקוצרים');
  eq(closeTarget(T('2026-12-24', '13:05'), at('2026-12-24T21:30:00Z')).date, '2026-12-24', '24.12: סגירה ב-13:00 נספרת');
  eq(prevWeekday('2026-10-05'), '2026-10-02', 'יום עסקים קודם לשני = שישי');

  const prices = { IVV: { price: 770, changePct: 1 }, BAD: { price: 0, changePct: 0 }, X: { price: 10, changePct: null } };
  const d = closesFrom(prices, { date: '2026-09-29', mode: 'derive' });
  eq(d.length, 1, 'מחיר חסר / שינוי חסר → לא נרשם');
  eq(d[0].close, 762.3762, 'סגירה קודמת = מחיר ÷ (1 + שינוי%)');
  eq(closesFrom(prices, { date: '2026-09-30', mode: 'price' }).length, 2, 'אחרי סגירה — כל מי שיש לו מחיר');

  const existing = { px_IVV_2026: { symbol: 'IVV', year: 2026, closes: { '09-29': 767.52 } } };
  const m = mergeCloses(existing, [{ sym: 'IVV', date: '2026-09-29', close: 1 }, { sym: 'IVV', date: '2026-09-30', close: 771 }, { sym: 'NEW', date: '2026-09-30', close: 5 }]);
  eq(m.length, 2, 'שני מסמכים השתנו');
  const ivv = m.find(x => x.id === 'px_IVV_2026').data;
  eq(ivv.closes['09-29'], 767.52, 'סגירה קיימת לא נדרסת');
  eq(ivv.closes['09-30'], 771, 'סגירה חדשה נוספה');
  ok(m.find(x => x.id === 'px_NEW_2026').data.symbol === 'NEW', 'נייר חדש → מסמך חדש');
  eq(Object.keys(existing.px_IVV_2026.closes).length, 1, 'הקלט לא שונה');
  eq(mergeCloses(existing, [{ sym: 'IVV', date: '2026-09-29', close: 1 }]).length, 0, 'אין חדש → אין כתיבה');

  const h = mergeHistoryDocs({ px_IVV_2026: { closes: { '09-30': 771, '09-29': 1 } } }, [{ id: 'px_IVV_2026', data: { symbol: 'IVV', year: 2026, closes: { '09-29': 767.52 } } }]);
  ok(h[0].data.closes['09-30'] === 771 && h[0].data.closes['09-29'] === 767.52, 'משיכת היסטוריה: הגיליון מנצח בתאריכים שלו, סגירות מאוחרות נשמרות');
}

section('גיליון המחירים: זמן העסקה האחרונה');
{
  const sheet = t => parsePricesSheet(parseCsv(`IVV,IVV,USDILS,USDILS\nprice,731.4,price,3.33798\nchangepct,-0.39,tradetime,${t}\n`));
  eq(JSON.stringify(sheet('22/12/2026 16:10:00').tradeAt), JSON.stringify({ date: '2026-12-22', minutes: 970 }), 'נקרא מהעמודה של USDILS');
  eq(sheet('12/22/2026 16:10:00').tradeAt, null, 'סדר חודש/יום → נדחה, לא מנחשים');
  eq(sheet('מתבצעת טעינה...').tradeAt, null, '"טוען" → אין זמן');
  eq(sheet('22/12/2026 16:10:00').fx.USDILS.rate, 3.33798, 'השער עצמו לא נפגע');
  eq(parsePricesSheet(parseCsv('IVV,IVV\nprice,731.4\nchangepct,1\n')).tradeAt, null, 'גיליון בלי השורה → null');
}

section('קובץ הסגירות הלילי');
{
  const file = { year: 2026, closes: { IVV: { '12-21': 734.26 } }, fx: {} };
  eq(addToFile(file, [{ sym: 'IVV', date: '2026-12-21', close: 1 }, { sym: 'IVV', date: '2026-12-22', close: 731.4 }, { sym: 'INTC', date: '2026-12-22', close: 56.87 }, { sym: 'IVV', date: '2027-01-04', close: 9 }], [{ date: '2026-12-22', rate: 3.338 }]), 3, 'נוספו 3; יום קיים לא נדרס, שנה אחרת לא נכנסת');
  eq(file.closes.IVV['12-21'], 734.26, 'סגירה קיימת נשארה');

  const db = {
    px_IVV_2026: { id: 'px_IVV_2026', closes: { '12-21': 734.12, '12-22': 706.65, '12-15': 5 } },
    fx_2026: { id: 'fx_2026', rates: { '12-22': 3.309075 } },
  };
  const p = planFill(db, file);
  eq(JSON.stringify(p.update.find(u => u.id === 'px_IVV_2026').fields), JSON.stringify({ 'closes.12-22': 731.4 }), 'הסגירה השגויה של 22.12 מתוקנת; הפרש של סנטים (734.12) נשאר; יום שאינו בקובץ לא נגוע');
  eq(p.update.find(u => u.id === 'fx_2026').fields['rates.12-22'], 3.338, 'גם שער הדולר הישן מתוקן');
  eq(p.create.length, 1, 'נייר חדש → מסמך חדש');
  eq(p.create[0].id, 'px_INTC_2026', 'INTC');
  eq(p.fixed.length, 2, 'שני תיקונים מדווחים');
  const after = planFill({ px_IVV_2026: { closes: { '12-21': 734.12, '12-22': 731.4 } }, px_INTC_2026: { closes: { '12-22': 56.87 } }, fx_2026: { rates: { '12-22': 3.338 } } }, file);
  eq(after.update.length + after.create.length, 0, 'הרצה שנייה → אין מה לכתוב');
}
