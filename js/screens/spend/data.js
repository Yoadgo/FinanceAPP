/* ================================================================
   SPEND DATA — טעינה אחת לכל ארבעת מסכי ההוצאות, עם מטמון.
   אחרי כל כתיבה (אישור קבוצה, תיקון שורה) המסך קורא ל-clearSpendCache
   ומצייר מחדש — כך אף מספר לא נשאר ישן אחרי שינוי.

   עלות: ~574 שורות אשראי + ~77 עו"ש + כמה עשרות כללים וקטגוריות =
   כ-700 קריאות לטעינה מלאה. המכסה היומית: 50,000. ה-SDK שומר מטמון
   מקומי (persistentLocalCache), כך שמעבר בין המסכים לא קורא שוב.
   ================================================================ */
import * as store from '../../core/store.js';
import { rowOf, catMap } from '../../engines/spend.js';
import { withMonths } from '../../engines/month.js';

let cache = null;

export async function loadSpend({ force = false } = {}) {
  if (cache && !force) return cache;
  const [expenses, bankDocs, categories, rules, loans, oneOff, offsets, planned, bankNotes, house, imports, monthPlan, savingsLog, bankMonth] = await Promise.all([
    store.list('expenses'), store.list('bank'), store.list('categories'), store.list('rules'), store.get('settings', 'loans'), store.get('settings', 'oneOff'), store.get('settings', 'offsets'), store.get('settings', 'planned'), store.get('settings', 'bankNotes'), store.get('settings', 'house'), store.list('imports'), store.get('settings', 'monthPlan'), store.get('settings', 'savingsLog'), store.get('settings', 'bankMonth'),
  ]);
  const bank = withMonths(bankDocs, bankMonth);
  const rows = expenses.map(d => rowOf(d, oneOff, offsets));
  /* עד מתי נקלט העו"ש: סוף התקופה של הקובץ, גם אם לא הייתה תנועה ביום הזה */
  const bankTo = imports.filter(i => !i.voided && i.status === 'ok' && i.kind === 'bank' && i.range).reduce((d, i) => ((i.range.to || '') > d ? i.range.to : d), '');
  cache = { bankTo, imports, expenses, rows, bank, categories, rules, loans, oneOff, offsets, planned, bankNotes, house, monthPlan, savingsLog, bankMonth, cats: catMap(categories, rows) };
  return cache;
}

export function clearSpendCache() { cache = null; }

/* עדכון מקומי אחרי כתיבה מוצלחת — בלי לחכות לקריאה מחדש. השורות
   שהשתנו מקבלות את השדות החדשים, והמפות נבנות מחדש. */
export function applyLocal(coll, updates) {
  if (!cache) return;
  const list = cache[coll === 'expenses' ? 'expenses' : 'bank'];
  const byId = new Map(list.map(d => [d.id, d]));
  updates.forEach(u => { const d = byId.get(u.id); if (d) Object.assign(d, u.fields); });
  if (coll === 'expenses') { cache.rows = cache.expenses.map(d => rowOf(d, cache.oneOff, cache.offsets)); cache.cats = catMap(cache.categories, cache.rows); }
}

/* ── סימון חד-פעמי ── items = [{ id, note }] · note === null מסיר.
   נשמר ב-settings/oneOff ולא בשורה עצמה: רשימת השדות של expenses סגורה
   בכללי Firestore, וכך גם קליטה חוזרת לא יכולה לדרוס את ההערה. כתיבה לפי
   נתיב שדה — סימון של דרי לא מוחק סימון של יועד. מחזיר את המצב הקודם. */
export async function markOneOff(data, items) {
  if (!data.oneOff) {
    data.oneOff = await store.get('settings', 'oneOff');
    if (!data.oneOff) { await store.put('settings', 'oneOff', { items: {} }); data.oneOff = { id: 'oneOff', items: {} }; }
  }
  const cur = data.oneOff.items || (data.oneOff.items = {});
  const before = items.map(({ id }) => ({ id, note: cur[id] ? cur[id].note || '' : null }));
  await store.patch('settings', 'oneOff', Object.fromEntries(items.map(({ id, note }) => [`items.${id}`, note === null ? null : { note }])));
  items.forEach(({ id, note }) => { cur[id] = note === null ? null : { note }; });
  applyLocal('expenses', []);
  return before;
}

/* ── הערה לתנועת עו"ש ── items = [{ id, note }] · note ריק מסיר. אותו דפוס:
   settings/bankNotes, כי גם רשימת השדות של bank סגורה בכללים. מחזיר את הקודם. */
export const bankNote = (data, id) => { const x = data.bankNotes && data.bankNotes.items && data.bankNotes.items[id]; return x ? x.note || '' : ''; };
export async function setBankNotes(data, items) {
  if (!data.bankNotes) {
    data.bankNotes = await store.get('settings', 'bankNotes');
    if (!data.bankNotes) { await store.put('settings', 'bankNotes', { items: {} }); data.bankNotes = { id: 'bankNotes', items: {} }; }
  }
  const cur = data.bankNotes.items || (data.bankNotes.items = {});
  const before = items.map(({ id }) => ({ id, note: bankNote(data, id) }));
  await store.patch('settings', 'bankNotes', Object.fromEntries(items.map(({ id, note }) => [`items.${id}`, note ? { note } : null])));
  items.forEach(({ id, note }) => { cur[id] = note ? { note } : null; });
  return before;
}

/* ── לאיזה חודש שייכת תנועה ── month = 'YYYY-MM' · null = לפי התאריך.
   settings/bankMonth, אותו דפוס. מחזיר את הקודם, לביטול. */
export async function setBankMonth(data, id, month) {
  const before = await setItem(data, 'bankMonth', 'bankMonth', id, month);
  const r = data.bank.find(x => x.id === id);
  if (r) { if (month) r.forMonth = month; else delete r.forMonth; }
  return before;
}

/* ── קיזוז החזר ── entry = { amount, src, note } · null מסיר. אותו דפוס
   כמו חד-פעמי (settings, בלי שינוי כללים). מחזיר את הקודם, לביטול. */
export async function setOffset(data, id, entry) {
  if (!data.offsets) {
    data.offsets = await store.get('settings', 'offsets');
    if (!data.offsets) { await store.put('settings', 'offsets', { items: {} }); data.offsets = { id: 'offsets', items: {} }; }
  }
  const cur = data.offsets.items || (data.offsets.items = {});
  const before = cur[id] || null;
  await store.patch('settings', 'offsets', { [`items.${id}`]: entry });
  cur[id] = entry;
  applyLocal('expenses', []);
  return before;
}

/* ── הוצאה מתוכננת (הבית) ── entry = { month, label, amount } · null מסיר.
   תשלום נדיר שאושר: גם rare = הקטגוריה, asked = החודש שבו נשאל.
   אותו דפוס: settings, כתיבה לפי נתיב שדה. מחזיר את הקודם, לביטול. */
export async function setPlanned(data, id, entry) {
  if (!data.planned) {
    data.planned = await store.get('settings', 'planned');
    if (!data.planned) { await store.put('settings', 'planned', { items: {} }); data.planned = { id: 'planned', items: {} }; }
  }
  const cur = data.planned.items || (data.planned.items = {});
  const before = cur[id] || null;
  await store.patch('settings', 'planned', { [`items.${id}`]: entry });
  cur[id] = entry;
  return before;
}

/* ── הבית, "הוסף אילוץ" של הכנסה או העברה לחיסכון ── entry = { month, kind:
   'in' | 'save', label, amount } · null מסיר. הוצאה נשמרת ב-planned.
   kind: 'no' = תשלום נדיר (rare) שלא צפוי, מהחודש הזה ועד תשלום חדש; לא נספר. */
export async function setMonthPlan(data, id, entry) { return setItem(data, 'monthPlan', 'monthPlan', id, entry); }

/* ── הצפי שניתן ── רשומה לכל תאריך נתונים, כדי להשוות לתוצאה. קובץ נוסף
   עם אותו תאריך מעדכן אותה. */
export async function logForecast(data, id, entry) {
  const was = data.savingsLog && data.savingsLog.items && data.savingsLog.items[id];
  if (was && ['before', 'left', 'lo', 'hi', 'saved'].every(k => was[k] === entry[k])) return null;
  return setItem(data, 'savingsLog', 'savingsLog', id, entry);
}

async function setItem(data, key, doc, id, entry) {
  if (!data[key]) {
    data[key] = await store.get('settings', doc);
    if (!data[key]) { await store.put('settings', doc, { items: {} }); data[key] = { id: doc, items: {} }; }
  }
  const cur = data[key].items || (data[key].items = {});
  const before = cur[id] || null;
  await store.patch('settings', doc, { [`items.${id}`]: entry });
  cur[id] = entry;
  return before;
}

/* ── תנאי הלוואה ── entry = תנאים, שם, anchor (ר' engines/loans.js). אותו
   דפוס: settings, כתיבה לפי נתיב שדה. מחזיר את הקודם, לביטול. */
export async function setLoan(data, id, entry) {
  if (!data.loans) {
    data.loans = await store.get('settings', 'loans');
    if (!data.loans) { await store.put('settings', 'loans', { items: {} }); data.loans = { id: 'loans', items: {} }; }
  }
  const cur = data.loans.items || (data.loans.items = {});
  const before = cur[id] || null;
  await store.patch('settings', 'loans', { [`items.${id}`]: entry });
  cur[id] = entry;
  return before;
}

/* ── רכישת הדירה ── fields = { 'deal.permit': …, 'links.<bankId>': … }, לפי
   המבנה שב-engines/house.js. null = הוסר. מחזיר את הקודם, לביטול. */
export async function setHouse(data, fields) {
  if (!data.house) {
    data.house = await store.get('settings', 'house');
    if (!data.house) { await store.put('settings', 'house', { deal: {} }); data.house = { id: 'house', deal: {} }; }
  }
  const at = path => path.split('.').reduce((o, k) => (o ? o[k] : undefined), data.house);
  const before = Object.fromEntries(Object.keys(fields).map(p => [p, at(p) ?? null]));
  await store.patch('settings', 'house', fields);
  Object.entries(fields).forEach(([path, v]) => {
    const keys = path.split('.'), last = keys.pop();
    keys.reduce((o, k) => o[k] || (o[k] = {}), data.house)[last] = v;
  });
  return before;
}
