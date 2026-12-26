/* אקסל מאתר חברת האשראי, לבד ומול קובץ הבנק של אותו חיוב. כל הנתונים מומצאים. */
import { section, ok, eq } from './lib.mjs';
import { planImport, importRecord, detectKind } from '../js/engines/ingestPlan.js';
import { parseCardSite, parseCal, nameKey } from '../js/engines/cardSite.js';
import { bankEffective } from '../js/engines/spend.js';

const pad = r => [...r, '', '', '', '', '', '', '', ''].slice(0, 9);
const site = (rows, { total, waiting = [] } = {}) => [
  ['פירוט עסקאות', '', 'ינואר 2027'], ['\u202bאמריקן אקספרס\u202c - 1111'], ['', '', '', '', '', '', '', 'לחיוב ב-02.01'],
  ...(waiting.length ? [['עסקאות שטרם נקלטו'], ['תאריך רכישה', 'שם בית עסק', 'סכום עסקה', 'מטבע עסקה'], ...waiting, ['', 'סה"כ עסקאות שטרם נקלטו', 9, '₪']] : []),
  ['עסקאות למועד חיוב'], ['תאריך רכישה', 'שם בית עסק', 'סכום עסקה', 'מטבע עסקה', 'סכום חיוב', 'מטבע חיוב', "מס' שובר", 'פירוט נוסף'],
  ...rows, ['', 'סה"כ לחיוב החודש בכרטיס בש"ח', '', '', total ?? Math.round(rows.reduce((s, r) => s + r[4], 0) * 100) / 100, '₪'],
].map(pad);
const S = [
  ['22.12.26', 'ABROAD   ', 100, '$', 333.94, '₪', '1', 'אתר חו"ל\nהוראת קבע'],
  ['20.12.26', 'דלק כפר 6', 50, '₪', 50, '₪', '2', ''],
  ['19.12.26', 'PAYBOX', 63, '₪', 63, '₪', '3', ''], ['19.12.26', 'PAYBOX', 63, '₪', 63, '₪', '4', ''],
  ['10.12.26', 'חנות', -20, '₪', -20, '₪', '5', ''],
  ['06.01.26', 'מים בע"מ', 5152, '₪', 101.65, '₪', '6', 'תשלום 12 מתוך 48\nהנחה ₪5.35 '],
];
const D = (d, m = 12) => new Date(2026, m - 1, d);
const bankRows = [
  [D(22), 'ABROAD', 100, 333.94, ''], [D(20), '6 דלק כפר', 50, 50, ''], [D(19), 'PAYBOX', 63, 63, 'ספר 1'], [D(19), 'PAYBOX', 63, 63, 'ספר 2'],
  [D(10), 'חנות', 20, -20, 'זיכוי'], [D(6, 1), 'מים בעמ', 4894.4, 101.65, '12 מ - 48'],
];
const bank = rows => [
  ['', 'כרטיס:1111 - אמקס חודש החיוב: 03/01/2027'], ['', 'תאריך עסקה', 'שם  העסק', 'סכום עסקה', 'סכום חיוב', 'פירוט'],
  ...rows.map(r => ['', ...r]), ['', 'סה"כ', '', '', Math.round(rows.reduce((s, r) => s + r[3], 0) * 100) / 100],
];

let db;
const reset = () => { db = { expenses: [], imports: [] }; };
const run = async (values, hash, fileAt) => {
  const live = db.expenses.filter(e => !e.voided);
  const p = await planImport(values, { fileName: hash, hash: hash.padEnd(20, '-'), fileAt, rules: [], importedHashes: new Set(),
    creditCounts: live.reduce((m, e) => ({ ...m, [e.key]: (m[e.key] || 0) + 1 }), {}), imports: db.imports, expenses: live });
  p.add.forEach(x => db.expenses.push({ id: x.id, ...x.data }));
  p.update.forEach(u => Object.assign(db.expenses.find(e => e.id === u.id), u.fields));
  p.gone.forEach(g => { db.expenses.find(e => e.id === g.id).voided = true; });
  db.imports.push({ id: p.importId, ...importRecord(p) });
  return p;
};
const said = p => `${p.status}|${p.add.length}|${p.update.length}|${p.gone.length}|${p.skipped}`;

section('קובץ מאתר חברת האשראי');
{
  eq(detectKind(site(S)), 'credit', 'מזוהה כאשראי');
  const p = parseCardSite(site(S, { waiting: [['25.12.26', 'קפה', 9, '₪']] }));
  eq(`${p.billingMonth}|${p.rows.length}|${p.waiting.n}|${p.waiting.total}`, '02/01/2027|6|1|9', 'חודש, שורות, ומה שעוד לא נכנס לחיוב לא נקלט');
  eq(p.rows.map(r => r.note).join(','), ',,,,זיכוי,תשלום 12 מתוך 48', 'הפירוט בנוסח של הבנק; הוראת קבע ואתר חו"ל אינם מקבל של העברה');
  eq(`${p.rows[0].kind}|${p.rows[0].origCurrency}|${p.rows[4].amount}`, 'fx|דולר ארה"ב|20', 'מט"ח וזיכוי כמו בבנק');
  eq((await planImport(site(S, { total: 1 }), { fileName: 'x', hash: 'x'.repeat(20) })).status, 'rejected', 'סכום שלא מתאים לשורות עוצר את הקובץ');
  ok(nameKey('דלק כפר 6') === nameKey('6 דלק כפר') && nameKey('מים בע"מ') === nameKey('מים בעמ'), 'אותו שם בשני הניסוחים');
}

section('אותו חיוב משני מקורות: בלי כפילויות, בכל סדר');
{
  reset();
  eq(said(await run(bank(bankRows), 'b1', '2026-12-26T08:00:00.000Z')), 'ok|6|0|0|0', 'בנק ראשון');
  eq(said(await run(site(S), 's1', '2026-12-26T09:00:00.000Z')), 'ok|0|0|0|6', 'ואז חברת האשראי: הכול קיים');

  reset();
  eq(said(await run(site(S), 's2', '2026-12-26T08:00:00.000Z')), 'ok|6|0|0|0', 'חברת האשראי ראשונה');
  const p = await run(bank(bankRows), 'b2', '2026-12-26T09:00:00.000Z');
  eq(said(p), 'ok|0|2|0|6', 'ואז הבנק: רק הפירוט החסר מתווסף');
  eq(db.expenses.filter(e => e.merchant === 'PAYBOX').map(e => e.note).sort().join(','), 'ספר 1,ספר 2', 'למי עברו ההעברות');
  eq(said(await run(site(S), 's3', '2026-12-27T08:00:00.000Z')), 'ok|0|0|0|6', 'ושוב חברת האשראי: אין שינוי');

  const late = await run(bank(bankRows.slice(1)), 'b3', '2026-12-28T08:00:00.000Z');
  eq(`${late.gone.length}|${late.warnings.length}`, '0|1', 'הבנק מאחר: שורה שחסרה בו נשארת, עם הערה');
}

section('סכום שהשתנה עד הסגירה, משובר זהה');
{
  reset();
  await run(site(S), 's4', '2026-12-26T08:00:00.000Z');
  const fixed = S.map(r => (r[6] === '1' ? [r[0], 'ABROAD INC', 100, '$', 335, '₪', '1', ''] : r)).filter(r => r[6] !== '2');
  const p = await run(site(fixed), 's5', '2027-01-03T08:00:00.000Z');
  eq(said(p), 'ok|0|1|1|4', 'שורה אחת התעדכנה לפי השובר, ואחת ירדה');
  eq(db.expenses.filter(e => !e.voided).length, 5, 'בלי כפילויות');
}

section('קובץ בנק ישן אחרי קובץ חדש של חברת האשראי');
{
  reset();
  await run(site(S), 's6', '2026-12-26T09:00:00.000Z');
  const both = [...bank([[D(20), '6 דלק כפר', 51, 51, '']]), ...bank([[D(20), 'גן', 7, 7, '']]).map(r => r.map(c => (typeof c === 'string' ? c.replace('1111', '2222') : c)))];
  const p = await run(both, 'b4', '2026-12-26T08:00:00.000Z');
  eq(`${said(p)}|${p.add[0] && p.add[0].data.card}`, 'ok|1|0|0|0|2222', 'רק הכרטיס שלא היה בקובץ החדש נקלט ממנו');
}

section('חשד לכפילות: שם וסכום שונים באותו יום');
{
  reset();
  await run(bank(bankRows), 'b5', '2026-12-26T08:00:00.000Z');
  const p = await run(site(S.map(r => (r[6] === '1' ? [r[0], 'OTHER NAME', 100, '$', 340, '₪', '1', ''] : r))), 's7', '2026-12-26T09:00:00.000Z');
  eq(`${p.add.length}|${p.suspect.length}`, '1|1', 'מסומן לבדיקה, לא נקלט בשקט');
}

section('כאל: פירוט, והחיוב בעו"ש לא נספר פעמיים');
{
  const cal = [['פירוט עסקאות לחשבון לכרטיס מאסטרקארד המסתיים ב-3333'], [], ['עסקאות לחיוב ב-02/12/2026: 123.00 ₪'],
    ['תאריך\r\nעסקה', 'שם בית עסק', 'סכום\r\nעסקה', 'סכום\r\nחיוב', 'סוג\r\nעסקה', 'ענף', 'הערות'],
    [D(30, 11), 'מכונה', 10, 10, 'רגילה', 'מזון', ''], [D(13, 11), 'SUB', 35, 113, 'רגילה', 'פנאי', '']];
  eq(detectKind(cal), 'credit', 'מזוהה כאשראי');
  eq(parseCal(cal).rows.map(r => `${r.card}|${r.issuer}|${r.charge}|${r.kind}`).join(','), '3333|כאל|10|ils,3333|כאל|113|fx', 'שורות');
  reset();
  const p = await run(cal, 'c1', '2026-12-26T08:00:00.000Z');
  const debit = [{ id: 'x', date: '2026-12-02', desc: 'עפ"י הרשאה כאל', amount: -123, bucket: 'צריכה', category: 'כללי' }];
  eq(p.add.length, 2, 'שתי עסקאות');
  /* Firestore דוחה כל שדה שערכו undefined, והכתיבה כולה נעצרת. */
  const holes = o => Object.values(o).some(v => v === undefined || (v && v.constructor === Object && holes(v)));
  ok(!p.add.some(x => holes(x.data)) && !holes(importRecord(p)), 'אין שדות undefined');
  eq(bankEffective(debit, [])[0].effBucket, 'צריכה', 'בלי פירוט: הוצאה מרוכזת');
  ok(bankEffective(debit, db.expenses)[0].effBucket !== 'צריכה', 'עם פירוט: סילוק, לא נספר שוב');
}
