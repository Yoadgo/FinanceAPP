/* רווח לפי תקופה. */
import { readFileSync, existsSync } from 'node:fs';
import { section, ok, eq, info } from './lib.mjs';
import { dailyPnl, aggregate, periodKey } from '../js/engines/periods.js';
import { Classifier } from '../js/engines/classifier.js';
import { makeFxSeries } from '../js/engines/fx.js';
import { analyzeTransactions } from '../js/engines/migration.js';
import { toEngineRow } from '../js/engines/model.js';
import { privateJson } from './private.mjs';

const R = o => ({ Portfolio: 'Y', Currency: '$', Commission: 0, Fees: 0, TotalFX: 0, TotalILS: 0, EstimatedTax: 0, ExecutionRate: 0, Qty: 0, Name: '', Symbol: '', ...o });
const fx = makeFxSeries(Array.from({ length: 60 }, (_, i) => ({ date: new Date(Date.UTC(2026, 8, 1 + i)).toISOString().slice(0, 10), rate: 3 + (i >= 10 ? 0.5 : 0) })));
/* ספטמבר 2026: 1.9 = שלישי */
const rows = Classifier.enrichAll([
  R({ Date: '2026-09-01', Type: 'העברה מזומן בשח', Name: 'הפקדה', Symbol: '900', TotalILS: 50000, Currency: '₪' }),
  R({ Date: '2026-09-01', Type: 'קניה חול מטח', Symbol: 'ZS', Name: 'ZS US', Qty: 10, ExecutionRate: 100, TotalFX: -1006, Commission: 6 }),
  R({ Date: '2026-09-03', Type: 'הפקדה דיבידנד מטח', Symbol: '99028', Name: 'דיב/ ZS US', TotalFX: 20 }),
  R({ Date: '2026-09-08', Type: 'מכירה חול מטח', Symbol: 'ZS', Name: 'ZS US', Qty: 10, ExecutionRate: 130, TotalFX: 1294, Commission: 6 }),
  R({ Date: '2026-09-09', Type: 'משיכה', Name: 'מס לשלם', Symbol: '9993983', Qty: 300, Currency: '₪' }),
]);
const hist = { ZS: [{ date: '2026-09-01', close: 101 }, { date: '2026-09-02', close: 110 }, { date: '2026-09-03', close: 105 }, { date: '2026-09-04', close: 120 }, { date: '2026-09-07', close: 125 }, { date: '2026-09-08', close: 131 }, { date: '2026-09-09', close: 131 }] };

section('רווח לפי תקופה (סינתטי)');
{
  const D = dailyPnl(rows, hist, { fx, to: '2026-09-09' });
  const by = Object.fromEntries(D.days.map(d => [d.date, d]));
  eq(by['2026-09-01'].pnlUsd, 1010 - 1006, 'יום הקנייה: שווי 10×101 פחות 1,006 ששולמו = +4 (העמלה כבר בפנים)');
  eq(by['2026-09-02'].pnlUsd, 90, 'יום 2: עלייה 101 → 110');
  eq(by['2026-09-03'].pnlUsd, -50 + 20, 'יום 3: ירידה + דיבידנד');
  ok(!by['2026-09-05'] && !by['2026-09-06'], 'סוף שבוע בלי תנועות — לא יום');
  eq(by['2026-09-08'].pnlUsd, -1250 + 1294, 'יום המכירה: השווי יורד ל-0, התמורה נכנסת');
  eq(by['2026-09-09'].pnlUsd, -300 / 3, 'מס ששולם — הפסד באותו יום (בשער היום)');
  const total = D.days.reduce((s, d) => s + d.pnlUsd, 0);
  eq(Math.round(total * 100) / 100, Math.round((1294 - 1006 + 20 - 300 / 3) * 100) / 100, 'סך הכול = תמורה − עלות + דיבידנד − מס; ההפקדה לא רווח');
  const w = aggregate(D.days, { res: 'week' }), m = aggregate(D.days, { res: 'month' }), d = aggregate(D.days, { res: 'day' });
  ok(Math.abs(w.total - d.total) < 1e-9 && Math.abs(m.total - d.total) < 1e-9, 'יום, שבוע וחודש מסתכמים לאותו דבר');
  eq(w.count, 2, 'שני שבועות');
  eq(periodKey('2026-09-06', 'week'), '2026-08-31', 'שבוע מתחיל בשני');
  eq(d.best.key, '2026-09-04', 'היום הטוב ביותר (+150)');
  eq(d.periods.find(p => p.key === '2026-09-02').pct, 90 / 1010, 'אחוז יומי: רווח חלקי השווי בתחילת היום');
  const di = aggregate(D.days, { res: 'day', cur: 'ils' });
  eq(Math.round(di.periods.find(p => p.key === '2026-09-02').pct * 1e6), Math.round((90 / 1010) * 1e6), 'אחוז בשקלים, שער קבוע = אותו אחוז');
  ok(di.periods.every(p => p.pnl === null || p.pct === null || isFinite(p.pct)), 'אחוז בשקלים — מספר או חסר');
  ok(d.periods.find(p => p.key === '2026-09-02').contrib.ZS === 90, 'תרומה לפי נייר');
  eq(d.periods.find(p => p.key === '2026-09-03').otherUsd, 20, 'דיבידנד בשורת "הכנסות והוצאות"');
  const ils = aggregate(D.days, { res: 'day', cur: 'ils' });
  eq(Math.round(ils.periods.find(p => p.key === '2026-09-02').pnl * 100) / 100, 270, 'בשקלים: 90$ × 3');
  const noFx = aggregate(dailyPnl(rows, hist, { fx: null, to: '2026-09-09' }).days, { res: 'day', cur: 'ils' });
  eq(noFx.total, null, 'בלי שער — אין סך בשקלים, לא ניחוש');
  const range = aggregate(D.days, { res: 'day', from: '2026-09-02', to: '2026-09-03' });
  eq(range.total, 90 - 30, 'טווח תאריכים');

  /* פיצול: ההיסטוריה מותאמת לאחור, הכמות לפני הפיצול לא */
  const sp = Classifier.enrichAll([
    R({ Date: '2026-09-01', Type: 'קניה חול מטח', Symbol: 'XX', Name: 'XX US', Qty: 1, ExecutionRate: 2000, TotalFX: -2000 }),
    R({ Date: '2026-09-03', Type: 'הטבה', Symbol: 'XX', Name: 'XX US', Qty: 19 }),
  ]);
  const SD = dailyPnl(sp, { XX: [{ date: '2026-09-01', close: 100 }, { date: '2026-09-02', close: 100 }, { date: '2026-09-03', close: 100 }] }, { fx, to: '2026-09-03' });
  ok(SD.days.every(x => Math.abs(x.pnlUsd) < 1e-9), 'פיצול 1:20 — אפס רווח בכל יום, לא קפיצה של פי 20');
}

section('רווח לפי תקופה — סגירות חסרות ואיחוד חלקי (22.12.2026)');
{
  const run = (list, history, o) => {
    const D = dailyPnl(Classifier.enrichAll(list), history, o);
    return { D, by: Object.fromEntries(D.days.map(d => [d.date, d])) };
  };
  const buy = o => R({ Type: 'קניה חול מטח', ...o, Name: `${o.Symbol} US` });
  const near = (a, b, m) => ok(Math.abs(a - b) < 1e-6, `${m} (${a})`);

  /* קנייה ישנה ב-$50, סגירה אחרונה 5.10 ב-$100, הבאה 12.11 ב-$110. ביד: 10×(110−100) = +100, הכול ב-12.11 */
  const h1 = { QQ: [{ date: '2026-09-30', close: 98 }, { date: '2026-10-05', close: 100 }, { date: '2026-11-12', close: 110 }] };
  const a = run([buy({ Date: '2026-06-01', Symbol: 'QQ', Qty: 10, ExecutionRate: 50, TotalFX: -500 })], h1);
  near(a.by['2026-10-13'].pnlUsd, 0, '13.10, 8 ימים אחרי הסגירה האחרונה — אין הפסד מדומה (היה −500)');
  near(a.by['2026-10-13'].mv, 1000, 'השווי נשאר לפי הסגירה האחרונה');
  near(a.by['2026-11-12'].pnlUsd, 100, 'השינוי האמיתי נרשם כשמגיעה סגירה');
  eq(a.by['2026-10-12'].missingPx.length, 0, '7 ימים — עוד לא "חסר מחיר"');
  eq(a.by['2026-10-13'].missingPx.join(), 'QQ', '8 ימים — מסומן');
  eq(a.by['2026-11-12'].missingPx.join(), 'QQ', 'גם יום ההשלמה מסומן: הרווח שלו שייך לכל הימים החסרים');
  eq(aggregate(a.D.days, { res: 'month', from: '2026-10-01', to: '2026-10-31' }).periods[0].missingPx.join(), 'QQ', 'הסימון עובר לתקופה');

  /* עסקה חדשה מהסגירה: היא המחיר האחרון הידוע. קנייה 9.10 ב-$104: 10×(104−100) = +40, ולא חוזרים ל-100 */
  const b = run([buy({ Date: '2026-06-01', Symbol: 'QQ', Qty: 10, ExecutionRate: 50, TotalFX: -500 }), buy({ Date: '2026-10-09', Symbol: 'QQ', Qty: 5, ExecutionRate: 104, TotalFX: -520 })], h1);
  near(b.by['2026-10-09'].pnlUsd, 40, 'עסקה מאוחרת מהסגירה קובעת את המחיר');
  near(b.by['2026-10-13'].pnlUsd, 0, 'ואין קפיצה כשהסגירה עוברת 7 ימים');
  near(b.by['2026-11-12'].pnlUsd, 90, '15×(110−104)');

  /* נייר בלי שום סגירה (INTC, SNDK): מחיר העסקה, מסומן */
  const c = run([buy({ Date: '2026-10-01', Symbol: 'NN', Qty: 1, ExecutionRate: 40, TotalFX: -40 })], {}, { to: '2026-10-20' });
  near(c.by['2026-10-20'].mv, 40, 'בלי סגירות — מחיר העסקה');
  eq(c.by['2026-10-20'].missingPx.join(), 'NN', 'ומסומן "חסר מחיר"');

  /* איחוד 1:3 ב-6.10: Y 1,200 → 400, D 600. מחיר מותאם $60 → $61. לפני: (1200+600)/3 × 60 = 36,000 */
  const hE = { EE: [{ date: '2026-10-05', close: 60 }, { date: '2026-10-06', close: 61 }, { date: '2026-10-07', close: 61 }] };
  const base = [buy({ Date: '2026-10-05', Symbol: 'EE', Qty: 1200, ExecutionRate: 20, TotalFX: -24000 }), buy({ Date: '2026-10-05', Symbol: 'EE', Qty: 600, ExecutionRate: 20, TotalFX: -12000, Portfolio: 'D' })];
  const cut = (q, p) => R({ Date: '2026-10-06', Type: 'הפחתת הון', Symbol: 'EE', Name: 'EE US', Qty: q, Portfolio: p });
  const full = run([...base, cut(-800, 'Y'), cut(-400, 'D')], hE);
  near(full.by['2026-10-05'].mv, 36000, 'איחוד בשני התיקים: שווי לפני');
  near(full.by['2026-10-06'].pnlUsd, 600, 'רווח ביום האיחוד = 600 מניות × $1');
  eq(full.by['2026-10-06'].splitGap.length, 0, 'רישום מלא — בלי סימון');
  const part = run([...base, cut(-800, 'Y')], hE, { fx });
  near(part.by['2026-10-05'].mv, 36000, 'איחוד רק בתיק אחד: היחס 1/3 ולא יחס מעורבב');
  near(part.by['2026-10-06'].pnlUsd, 1000, 'הקפיצה של התיק החסר (400×$60) לא רווח; נשאר 1,000 מניות × $1');
  near(part.by['2026-10-06'].contrib.EE, 1000, 'וגם לא בתרומה של הנייר');
  near(part.by['2026-10-06'].pnlIls, 3500, 'וגם לא בשקלים (שער 3.5)');
  eq(part.by['2026-10-06'].splitGap.join(), 'EE', 'מסומן שהאיחוד חסר בתיק');
  /* אותו איחוד, D רשם אותו יום אחרי Y: אירוע אחד, לא 1/9 */
  const late = run([...base, cut(-800, 'Y'), R({ Date: '2026-10-07', Type: 'הפחתת הון', Symbol: 'EE', Name: 'EE US', Qty: -400, Portfolio: 'D' })], hE);
  near(late.by['2026-10-05'].mv, 36000, 'רישום בימים שונים: היחס לא נספר פעמיים');
  near(late.by['2026-10-07'].pnlUsd, 0, 'ואין הפסד מדומה ביום הרישום המאוחר');
  near(late.by['2026-10-07'].mv, 36600, 'השווי מתיישר: 600 × $61');
  eq(late.D.days.flatMap(x => x.splitGap).length, 0, 'הכול נרשם בסוף — בלי אזהרה');
}

const csv = new URL('./private/stocksdata/Transactions.csv', import.meta.url);
const h = privateJson('googl-ivv-history.json');
if (!existsSync(csv) || !h) info('נתוני הגיליון חסרים — מדלג');
else {
  section('רווח לפי תקופה — נייר אמיתי (כולל פיצול 2022)');
  const real = Classifier.enrichAll(analyzeTransactions(readFileSync(csv, 'utf8')).ok.map(p => toEngineRow(p.doc)));
  const X = privateJson('expected-stock.json');
  const g = real.filter(r => String(r.Symbol).toUpperCase() === X.symbol && (r.category === 'STOCKS' || r.subCategory === 'SPLIT'));
  const a = aggregate(dailyPnl(g, { [X.symbol]: h[X.symbol] }, { to: '2026-09-29' }).days, { res: 'month' });
  ok(Math.abs(a.total - X.expect.net) < 0.5, 'סך כל החודשים = הנטו של כרטיס הנייר (הפרש אגורות: עיגול בתמורה של הברוקר)');
  ok(a.periods.every(p => Math.abs(p.pnl) < 3000), 'אין חודש עם קפיצה מלאכותית סביב הפיצול');
}
