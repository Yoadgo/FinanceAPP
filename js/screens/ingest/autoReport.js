/* ================================================================
   הדוח האוטומטי של IBKR: קריאה מהתיבה, בדיקה מול המסד, ומה להציג.
   הבדיקה היא planIbkr, כמו בקובץ שנגרר ביד. כאן לא כותבים כלום:
   אישור נעשה רק במסך הקליטה.
   ================================================================ */
import * as store from '../../core/store.js';
import { marketSplits } from '../../core/market.js';
import { unzip, inboxState } from '../../engines/inbox.js';
import { planIbkr } from '../../engines/ibkrImport.js';
import { makeFxSeries, seriesFromYearDocs } from '../../engines/fx.js';
import { day, todayIso } from '../../core/format.js';

export async function ibkrContext() {
  const [existing, imports, market, splits] = await Promise.all([
    store.list('transactions', { includeVoided: true }), store.list('imports', { includeVoided: true }), store.list('market'), marketSplits(),
  ]);
  return { existing, imports, splits, fx: makeFxSeries(seriesFromYearDocs(market.filter(d => /^fx_\d{4}$/.test(d.id)))) };
}

/* null = הרובוט עוד לא שם כלום */
export async function loadAutoReport() {
  const doc = await store.get('inbox', 'ibkr');
  return doc && !doc.voided && doc.gz ? { doc, state: inboxState(doc, todayIso()) } : null;
}

export async function reportWorkbook({ doc }) {
  return { name: `IBKR-${doc.to}.xml`, hash: doc.hash, sheets: [], text: await unzip(doc.gz.toUint8Array()) };
}

/* פסק הדין על הדוח. נשמר בזיכרון הלשונית, כדי שהבית לא יקרא את כל
   התנועות בכל כניסה. דוח חדש או קליטה חדשה = בדיקה מחדש. */
export async function verdictOf(report) {
  const imports = await store.list('imports', { includeVoided: true });
  const key = `ibkr-auto:${report.doc.hash}:${imports.length}:${imports.filter(i => i.voided).length}`;
  try { const hit = sessionStorage.getItem(key); if (hit) return JSON.parse(hit); } catch (e) { /* בלי זיכרון: בודקים */ }
  const wb = await reportWorkbook(report);
  const plan = await planIbkr(wb.text, { fileName: wb.name, hash: wb.hash, ...await ibkrContext() });
  const v = { status: plan.status, add: plan.add.length, updates: plan.updates.length, portfolio: plan.portfolio, to: plan.range && plan.range.to, why: plan.warnings[0] || '' };
  try { sessionStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* לא קריטי */ }
  return v;
}

/* שורות "מחכה לך". verdict חסר = במסך הקליטה, שם הדוח עצמו כבר ברשימה. */
export function autoItems(report, verdict = null) {
  if (!report) return [];
  const { state } = report, items = [], n = verdict ? verdict.add + verdict.updates : 0;
  if (verdict && verdict.status === 'ok' && n) items.push({ main: 'דוח IBKR מחכה לאישור', sub: n === 1 ? 'שורה אחת' : `${n} שורות`, action: 'לאישור' });
  if (verdict && verdict.status !== 'ok') items.push({ main: 'דוח IBKR נעצר', sub: verdict.why || 'לפתוח ולבדוק', action: 'לבדיקה' });
  if (state.quiet) items.push({ main: 'הדוח מ-IBKR לא מגיע', sub: state.fetched ? `האחרון ב-${day(state.fetched)}. לבדוק את ההרצה ב-GitHub` : 'לבדוק את ההרצה ב-GitHub', action: 'לקליטה' });
  if (state.keyWarn) items.push({ main: state.keyDays < 0 ? 'המפתח של IBKR פג' : `המפתח של IBKR פג בעוד ${state.keyDays} ימים`, sub: 'ליצור חדש ב-IBKR ולהחליף ב-GitHub', action: 'לקליטה' });
  return items;
}
