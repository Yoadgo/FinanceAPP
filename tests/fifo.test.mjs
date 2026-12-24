/* מנוע ה-FIFO: (א) זהה בית-לבית לגרסה שאומתה מול דוח הברוקר,
   (ב) מתנהג נכון בשלוש המלכודות המתועדות בו. */
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { section, ok, eq, info } from './lib.mjs';
import { PortfolioEngine as E } from '../js/engines/fifo.js';
import { Classifier as C } from '../js/engines/classifier.js';
import { friction } from '../js/engines/friction.js';

section('מנועים — זהות לגרסה המאומתת (v3, קומיט 1c764fd)');
/* טביעת SHA-256 של הקבצים המקוריים. כל קובץ מוסב, אחרי הסרת כותרת ההסבה
   ושורת ה-export, חייב לחזור בדיוק לקובץ המקורי. שינוי של תו אחד במנוע
   המאומת — והבדיקה נכשלת. */
const ORIGINAL = {
  'fifo.js':         ['934e169ee1b1785e6080cfcef85f5f7cf573ca46aa87a8ed889d477e91985ecc', s => s.replace(/^\/\*[\s\S]*?\*\/\n/, '').replace('export const PortfolioEngine = ', 'const PortfolioEngine = ')],
  'classifier.js':   ['bd9b0d90a6a8167cc673fada4d0f18db334a86982f81196cc579975de448f30e', s => s.replace(/^\/\*[^\n]*\*\/\n/, '').replace('export const Classifier = ', 'const Classifier = ')],
  'research.js':     ['e6c34472f5721257f681b384ada71c04bc17a791af3419185d491ab753ba780e', s => s.replace(/^\/\*[^\n]*\*\/\n/, '').replace('export const Research = ', 'const Research = ')],
  'creditParser.js': ['7a49a3b3a4f0941f42fec150f58b94f32b8c31cc1dc2e73c7cdfa63aea7542cb', s => s.replace(/^\/\*[\s\S]*?\*\/\n/, '').replace(/\nexport \{[\s\S]*$/, '') + "if (typeof module !== 'undefined') module.exports =\n  { parseCreditSheet_: parseCreditSheet_, parseNote_: parseNote_,\n    fingerprint_: fingerprint_, withOccurrence_: withOccurrence_,\n    diffAgainstExisting_: diffAgainstExisting_ };\n"],
  'bankParser.js':   ['2bfbc70675ca5fe7b7028bc8d9df08d910f1ac3a56d48960f8aa19227b75607a', s => s.replace(/^\/\*[\s\S]*?\*\/\n/, '').replace(/\nexport \{[\s\S]*$/, '') + "if (typeof module !== 'undefined') module.exports = {\n  parseBankSheet_: parseBankSheet_, isBankSheet_: isBankSheet_,\n  bankFingerprint_: bankFingerprint_, withBankOccurrence_: withBankOccurrence_,\n  bankDate_: bankDate_, bankNum_: bankNum_, bankIsoDay_: bankIsoDay_\n};\n"],
};
for (const [file, [want, undo]] of Object.entries(ORIGINAL)) {
  const src = readFileSync(new URL(`../js/engines/${file}`, import.meta.url), 'utf8');
  eq(createHash('sha256').update(undo(src)).digest('hex'), want, `${file} — הלוגיקה זהה בית-לבית למקור`);
}

const row = (Date, Type, Symbol, Qty, ExecutionRate, Portfolio = 'איביאי-יועד', extra = {}) =>
  ({ Date, Type, Name: Symbol, Symbol, Qty, ExecutionRate, TotalFX: Qty * ExecutionRate, TotalILS: 0, Portfolio, ...extra });

section('FIFO — התנהגות');
{
  const t = C.enrichAll([
    row('2024-01-01', 'קניה חול מטח', 'AAA', 10, 100),
    row('2024-02-01', 'קניה חול מטח', 'AAA', 10, 200),
    row('2024-03-01', 'מכירה חול מטח', 'AAA', -15, 300),
  ]);
  const [p] = E.computePositions(t);
  eq(p.qty, 5, 'נשארו 5 יחידות');
  eq(p.totalCost, 1000, 'הנותרות הן מהקנייה השנייה (FIFO): 5 × 200');
  eq(p.realizedPnl, 15 * 300 - (10 * 100 + 5 * 200), 'רווח ממומש לפי הפרוסות הוותיקות');
  const closed = E.computeClosedTrades(t);
  eq(closed.length, 1, 'עסקה סגורה אחת');
  eq(closed[0].cost, 2000, 'עלות הנמכר');
}
{
  // מלכודת 1: אותו נייר בשני תיקים — שתי פוזיציות נפרדות
  const t = C.enrichAll([
    row('2024-01-01', 'קניה חול מטח', 'QQQ', 3, 400, 'איביאי-יועד'),
    row('2024-01-02', 'קניה חול מטח', 'QQQ', 2, 410, 'איביאי-דר'),
  ]);
  const ps = E.computePositions(t);
  eq(ps.length, 2, 'QQQ בשני תיקים = שתי פוזיציות');
  ok(ps.some(p => p.portfolio === 'איביאי-דר' && p.qty === 2), 'התיק של דר שומר על 2 יחידות');
}
{
  // מלכודת 2: פיצול מדוח הברוקר (הטבה עם כמות ומחיר 0) — פעם אחת בלבד
  const t = C.enrichAll([
    row('2022-01-01', 'קניה חול מטח', 'TSLA', 10, 900),
    { Date: '2022-08-25', Type: 'הטבה', Name: 'TSLA', Symbol: 'TSLA', Qty: 20, ExecutionRate: 0, TotalFX: 0, TotalILS: 0, Portfolio: 'איביאי-יועד' },
  ]);
  eq(t[1].subCategory, 'SPLIT', 'הטבה עם סימול, כמות חיובית ומחיר 0 = פיצול');
  const [p] = E.computePositions(t);
  eq(p.qty, 30, 'פיצול 1:3 → 30 יחידות');
  eq(Math.round(p.totalCost), 9000, 'עלות כוללת נשמרת');
  eq(Math.round(p.avgCost * 100) / 100, 300, 'עלות ליחידה יורדת פי 3');
}
{
  // איחוד מניות (הפחתת הון, data 14, 19.12.2026): ETHA 1,250 → 416.67, ואז מכירת השבר
  const t = C.enrichAll([
    row('2026-03-01', 'קניה חול מטח', 'ETHA', 1250, 20),
    { Date: '2026-10-06', Type: 'הפחתת הון', Name: 'ETHA US', Symbol: 'ETHA', Qty: -833.33, ExecutionRate: 0, TotalFX: 0, TotalILS: 0, Portfolio: 'איביאי-יועד' },
    row('2026-10-14', 'מכירה חול מטח', 'ETHA', -0.67, 56),
  ]);
  eq(t[1].subCategory, 'SPLIT', 'הפחתת הון עם סימול, כמות שלילית, בלי מחיר ובלי כסף = איחוד');
  const [p] = E.computePositions(t);
  eq(Math.round(p.qty * 100) / 100, 416, 'אחרי איחוד 1:3 ומכירת 0.67 → 416 יחידות');
  eq(Math.round(p.totalCost), Math.round(25000 * 416 / 416.67), 'עלות כוללת נשמרת באיחוד (פחות החלק שנמכר)');
  eq(Math.round(p.avgCost * 100) / 100, Math.round(25000 / 416.67 * 100) / 100, 'עלות ליחידה עולה פי 3 (~$60)');
  const [c] = E.computeClosedTrades(t);
  ok(c && c.pnl < 0, 'מכירת השבר ב-$56 מול עלות ~$60 = הפסד קטן, לא רווח מדומה');
  const cash = C.enrichAll([{ Date: '2026-10-06', Type: 'הפחתת הון', Name: 'X', Symbol: 'ETHA', Qty: -10, ExecutionRate: 0, TotalFX: 50, TotalILS: 0, Portfolio: 'איביאי-יועד' }]);
  eq(cash[0].subCategory, 'UNKNOWN', 'הפחתת הון עם כסף — לא איחוד, לא מנחשים');
}
{
  // מלכודת 3: מכירה בלי קנייה לא יוצרת פוזיציית רפאים
  const t = C.enrichAll([row('2024-01-01', 'מכירה חול מטח', 'ZZZ', -5, 10)]);
  const orig = console.warn; console.warn = () => {};
  eq(E.computePositions(t).length, 0, 'אין פוזיציה שלילית');
  console.warn = orig;
}
{
  // קנייה ומכירה באותו יום: הקנייה קודם, גם אם המכירה מופיעה ראשונה בגיליון
  const t = C.enrichAll([
    row('2024-05-05', 'מכירה חול מטח', 'BBB', -4, 50),
    row('2024-05-05', 'קניה חול מטח', 'BBB', 10, 40),
  ]);
  const [p] = E.computePositions(t);
  eq(p.qty, 6, 'סדר תוך-יומי: קנייה לפני מכירה');
}

section('עקומת ההון — מס רווח הון נטו, לא ברוטו (מלכודת 13)');
{
  /* שער 4 עד סוף יוני 2026, 2 מאז — כדי לבדוק גם שכל תנועה בשער של היום שלה. */
  const day = iso => Math.floor(Date.parse(iso) / 86400000);
  const fxS = { d: [day('2025-01-01'), day('2026-07-01')], r: [4, 2] };
  const tax = (Date, Type, Name, Qty, Portfolio = 'איביאי-יועד') =>
    ({ Date, Type, Name, Symbol: Name === 'מס עתידי' ? '9992985' : '9993983', Qty, ExecutionRate: 100, Currency: '₪', TotalFX: 0, TotalILS: 0, Portfolio });
  const buy = row('2025-01-02', 'קניה חול מטח', 'AAA', 1, 100);   // בלי נייר אין עקומה
  const adj = (txs, at) => {
    const pts = E.computeEquityCurve(C.enrichAll([buy, ...txs]), {}, 4, 'day', fxS);
    return pts.filter(p => p.t <= Date.parse(`${at}T12:00:00Z`)).pop().cashAdj;
  };
  const pay = (d, q, p) => tax(d, 'משיכה', 'מס לשלם', q, p), credit = (d, q, p) => tax(d, 'הפקדה', 'מגן מס', q, p);

  const base = [pay('2026-02-02', 400), credit('2026-03-02', 100)];
  eq(adj(base, '2026-02-10'), -100, 'מס לשלם ₪400 בשער 4 = −$100 (הסכום ב-Qty; קודם נספר 0)');
  eq(adj(base, '2026-04-01'), -75, 'אחרי זיכוי ₪100: נטו ₪300 = −$75, לא ברוטו −$100');
  eq(adj([...base].reverse(), '2026-04-01'), -75, 'סדר השורות לא משנה');
  eq(adj([...base, credit('2026-07-10', 100)], '2026-08-01'), -25, 'זיכוי בשער 2 מוחזר בשער של היום שלו: −75 + 50');

  eq(adj([...base, credit('2026-05-04', 900)], '2026-06-01'), 0, 'זיכוי גדול מהמס → 0, לא רווח');
  eq(adj([...base, credit('2026-05-04', 900), pay('2026-06-01', 700)], '2026-06-10'), -25, 'והעודף מקזז תשלום מאוחר באותה שנה: 1,100 − 1,000 = ₪100');
  eq(adj([credit('2026-02-02', 100), pay('2026-03-02', 400)], '2026-04-01'), -75, 'זיכוי לפני התשלום — אותה תוצאה');

  eq(adj([...base, credit('2026-05-04', 900, 'איביאי-דר')], '2026-06-01'), -75, 'זיכוי בתיק אחד לא מקזז מס בתיק אחר');
  eq(adj([credit('2025-11-03', 900), pay('2026-02-02', 400)], '2026-03-01'), -100, 'זיכוי של שנה קודמת לא עובר לשנה הבאה');
  eq(adj([...base, tax('2026-04-01', 'הפקדה', 'מס עתידי', 80), tax('2026-04-02', 'משיכה', 'מס עתידי', 80), tax('2026-04-03', 'משיכה', 'איפוס מגן מס', 60)], '2026-05-01'), -75,
    '"מס עתידי" ו"איפוס מגן מס" לא נספרים');

  /* אותו מס בדיוק כמו במסך "מס ועמלות" — שני מנועים, מספר אחד */
  const all = C.enrichAll([buy, ...base, credit('2026-05-04', 900, 'איביאי-דר'), pay('2026-05-05', 60, 'איביאי-דר')]);
  const F = friction(all, { fx: { rateOn: () => 4 } }).years.find(y => y.year === '2026');
  const last = E.computeEquityCurve(all, {}, 4, 'day').pop();
  eq(-last.cashAdj * 4, F.costs.cgTax.total, 'זהה למס הנטו של engines/friction.js');
}
