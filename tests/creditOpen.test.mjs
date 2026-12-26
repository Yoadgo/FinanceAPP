/* חיוב אשראי שנקלט לפני שנסגר, ואז שוב אחרי. כל הנתונים מומצאים. */
import { section, ok, eq } from './lib.mjs';
import { planImport, importRecord } from '../js/engines/ingestPlan.js';
import { plainNote, fileTime } from '../js/engines/creditOpen.js';
import { freshness } from '../js/engines/freshness.js';

const D = (d, m = 12, y = 2026) => new Date(y, m - 1, d);
/* rows: [תאריך, עסק, סכום עסקה, סכום חיוב, פירוט] */
const sheet = (rows, { card = '1111', billing = '03/01/2027' } = {}) => [
  ['', `כרטיס:${card} - אמקס חודש החיוב: ${billing}`],
  ['', 'תאריך עסקה', 'שם  העסק', 'סכום עסקה', 'סכום חיוב', 'פירוט'],
  ...rows.map(r => ['', ...r]),
  ['', 'סה"כ', '', '', Math.round(rows.reduce((s, r) => s + r[3], 0) * 100) / 100],
];
const open = [
  [D(6, 1), 'מים', 4894.4, 101.65, '12 מ - 48'],
  [D(20), 'חו"ל', 10, 36.57, ''],
  [D(21), 'קפה', 15, 15, ''], [D(21), 'קפה', 15, 15, ''],
  [D(22), 'חנות', 80, 80, ''],
  [D(22), 'שם זמני', 44, 44, ''],
];
const closed = [
  [D(6, 1), 'מים', 5152, 101.65, 'תשלום 12 מתוך 48'],
  [D(20), 'חו"ל', 10, 36.9, ''],
  [D(21), 'קפה', 15, 15, ''], [D(21), 'קפה', 15, 15, ''],
  [D(22), 'שם סופי', 44, 44, ''],
  [D(30), 'חדש', 7, 7, ''],
];

/* מסד בזיכרון: מה שהמסך עושה אחרי אישור */
const db = { expenses: [], imports: [] };
const plan = (values, hash, fileAt) => {
  const live = db.expenses.filter(e => !e.voided);
  return planImport(values, { fileName: `${hash}.xls`, hash: hash.padEnd(20, '-'), fileAt, rules: [],
    importedHashes: new Set(db.imports.filter(i => i.status === 'ok').map(i => i.hash)),
    creditCounts: live.reduce((m, e) => ({ ...m, [e.key]: (m[e.key] || 0) + 1 }), {}), imports: db.imports, expenses: live });
};
const approve = p => {
  p.add.forEach(x => { db.expenses = db.expenses.filter(e => e.id !== x.id).concat({ id: x.id, ...x.data }); });
  p.update.forEach(u => Object.assign(db.expenses.find(e => e.id === u.id), u.fields));
  p.gone.forEach(g => { db.expenses.find(e => e.id === g.id).voided = true; });
  db.imports.push({ id: p.importId, ...importRecord(p) });
};
const total = () => Math.round(db.expenses.filter(e => !e.voided).reduce((s, e) => s + e.charge, 0) * 100) / 100;
const sum = rows => Math.round(rows.reduce((s, r) => s + r[3], 0) * 100) / 100;

section('חיוב פתוח: נקלט לפני שנסגר, ואז שוב');
{
  const first = await plan(sheet(open), 'open', '2026-12-26T08:00:00.000Z');
  eq(`${first.add.length}|${first.update.length}|${first.gone.length}`, '6|0|0', 'קליטה ראשונה: הכול חדש');
  approve(first);
  const water = db.expenses.find(e => e.merchant === 'מים');
  eq(`${water.noteKind}|${water.installment}|${water.installments}`, 'installment|12|48', '"12 מ - 48" מזוהה כתשלום');
  const abroad = db.expenses.find(e => e.merchant === 'חו"ל');
  Object.assign(abroad, { status: 'ok', category: 'נסיעות' });

  const again = await plan(sheet(open), 'open-b', '2026-12-27T08:00:00.000Z');
  eq(`${again.add.length}|${again.update.length}|${again.gone.length}|${again.skipped}`, '0|0|0|6', 'אותו מצב בקובץ חדש: אין שינוי');

  const last = await plan(sheet(closed), 'closed', '2027-01-03T18:00:00.000Z');
  eq(`${last.add.length}|${last.update.length}|${last.gone.length}`, '1|3|1', 'אחת חדשה, שלוש השתנו, אחת ירדה');
  eq(last.gone[0].merchant, 'חנות', 'העסקה שבוטלה היא זו שירדה');
  approve(last);
  eq(total(), sum(closed), 'הסכום במסד = הסכום בקובץ הסגור, בלי כפילויות');
  const kept = db.expenses.find(e => e.id === abroad.id);
  eq(`${kept.charge}|${kept.category}|${kept.status}`, '36.9|נסיעות|ok', 'הסכום התעדכן, המזהה והסיווג נשארו');

  const old = await plan(sheet(open), 'open-c', '2026-12-28T08:00:00.000Z');
  eq(`${old.status}|${old.add.length}`, 'older-file|0', 'קובץ ישן אחרי החדש לא מחזיר שורות');
  const redo = await plan(sheet(closed), 'closed-b', '2027-01-04T08:00:00.000Z');
  eq(`${redo.add.length}|${redo.update.length}|${redo.gone.length}`, '0|0|0', 'הקובץ הסגור שוב: אין שינוי');
  const other = await plan(sheet([[D(22), 'אחר', 9, 9, '']], { card: '2222' }), 'other', '2027-01-05T08:00:00.000Z');
  eq(`${other.add.length}|${other.gone.length}`, '1|0', 'קובץ של כרטיס אחר לא נוגע בכרטיס הזה');
}
{
  db.expenses = []; db.imports = [];
  approve(await plan(sheet(open), 'legacy', null));
  const p = await plan(sheet(closed), 'closed', '2027-01-03T18:00:00.000Z');
  eq(`${p.update.length}|${p.gone.length}`, '0|0', 'קליטה שלא ידוע מתי ירדה: לא נוגעים בשורות שלה');
}
{
  /* שורה שעודכנה מחזיקה מזהה שנבנה מהצורה הישנה: שורה חדשה באותה צורה לא דורסת אותה */
  db.expenses = []; db.imports = [];
  approve(await plan(sheet([[D(20), 'א', 5, 5, '']]), 'a', '2026-12-21T08:00:00.000Z'));
  approve(await plan(sheet([[D(20), 'א', 6, 6, '']]), 'b', '2026-12-22T08:00:00.000Z'));
  approve(await plan(sheet([[D(20), 'א', 6, 6, ''], [D(20), 'א', 5, 5, '']]), 'c', '2026-12-23T08:00:00.000Z'));
  eq(`${db.expenses.length}|${total()}`, '2|11', 'מזהה תפוס לא נדרס');
}
eq(plainNote('קופת איילים 2.26, ספר 1'), 'קופת איילים 2.26, ספר 1', 'פירוט רגיל לא משתנה');
eq(fileTime('FibiSave1798272134003.xls', 1), new Date(1798272134003).toISOString(), 'השעה נלקחת משם הקובץ של הבנק');
eq(fileTime('x.xls', undefined), null, 'בלי תאריך: לא ידוע');

section('עדכניות: חיוב פתוח');
{
  const imp = (billingMonth, fileAt) => ({ kind: 'credit', status: 'ok', billingMonth, fileAt });
  const run = (today, imports) => freshness({ today, imports, expenses: [{ billingKey: '2027-01' }] }).find(r => r.id === 'credit');
  const early = [imp('03/01/2027', '2026-12-26T08:00:00.000Z')];
  const a = run('2026-12-28', early);
  eq(`${a.month}|${a.open}|${a.until}|${a.stale}`, '2027-01|true|2026-12-26|false', 'חיוב פתוח מסומן ככזה');
  ok(run('2027-01-04', early).stale, 'החיוב נסגר ולא נמשך שוב: כדאי לעדכן');
  eq(run('2027-01-04', [...early, imp('03/01/2027', '2027-01-03T18:00:00.000Z')]).stale, false, 'נמשך שוב אחרי הסגירה: מעודכן');
}
