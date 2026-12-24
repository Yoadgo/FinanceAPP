/* ================================================================
   LOG — יומן הקליטות. המקום היחיד שמספר מה נכנס למערכת, מתי, ממה
   ומי. ביטול קליטה לא מוחק: השורות מסומנות voided ונעלמות מהתצוגה,
   ורשומת הקליטה מסומנת "בוטלה" — ההיסטוריה נשארת.
   ================================================================ */
import { h, mount, num } from '../../ui/dom.js';
import { emptyState, errorState, loading, table, chip } from '../../ui/components.js';
import { toast } from '../../ui/toast.js';
import { day } from '../../core/format.js';
import { hrefOf } from '../../core/routes.js';
import { session } from '../../core/auth.js';
import * as store from '../../core/store.js';
import { clearSpendCache } from '../spend/data.js';
import { clearInvestCache } from '../invest/data.js';

const ts = r => (r.createdAt && r.createdAt.toMillis ? r.createdAt.toMillis() : 0);
/* כל הקליטות, החדשה ראשונה. גם הרשימה הקצרה במסך הקליטה נבנית מכאן. */
export const loadImports = async () => (await store.list('imports', { includeVoided: true })).sort((a, b) => ts(b) - ts(a));
export const importDay = r => (r.createdAt && r.createdAt.toDate ? day(r.createdAt.toDate().toISOString()) : '—');
/* שם התיק כולל לפעמים את שם הברוקר — לא כותבים אותו פעמיים. */
export const ibiLabel = pf => (!pf ? 'איביאי' : /איביאי|אלטשולר|IBKR/.test(pf) ? pf : `איביאי, ${pf}`);
export const ibkrLabel = pf => (!pf ? 'IBKR' : /IBKR/i.test(pf) ? pf : `IBKR, ${pf}`);
export const importKind = r => (r.kind === 'ibi' ? ibiLabel(r.portfolio) : r.kind === 'ibkr' ? ibkrLabel(r.portfolio) : { credit: 'אשראי', bank: 'עו"ש' }[r.kind] || r.kind);
export const importPeriod = r => r.billingMonth || (r.range ? `${day(r.range.from)}–${day(r.range.to)}` : '');
export const canUndo = r => !r.voided && r.status === 'ok';

export async function render(el, ctx) {
  mount(el, head(), loading('table'));
  let rows;
  try { rows = await loadImports(); }
  catch (e) { mount(el, head(), errorState({ error: e, onRetry: () => render(el, ctx) })); return; }
  if (!rows.length) {
    mount(el, head(), emptyState({ title: 'עוד לא נקלט אף קובץ', text: 'כל קובץ שייקלט יופיע כאן: שם, סוג, כמה שורות נוספו וכמה דולגו, מי קלט ומתי.', actions: [h('a', { class: 'btn primary', href: hrefOf('ingest', 'upload') }, 'לקליטת קובץ')] }));
    return;
  }
  mount(el, head(), h('div', { class: 'one' }, h('section', { class: 'panel' }, h('div', { class: 'panel-b flush' }, table({
    columns: [
      { key: 'when', label: 'מתי', render: r => num(importDay(r)) },
      { key: 'who', label: 'מי', render: r => session.nameOf(r.createdBy) },
      { key: 'fileName', label: 'קובץ' },
      { key: 'kind', label: 'סוג', render: importKind },
      { key: 'period', label: 'תקופה', render: importPeriod },
      { key: 'added', label: 'נוספו', num: true, render: r => num(String(r.added ?? 0)) },
      { key: 'skipped', label: 'דולגו', num: true, render: r => num(String(r.skipped ?? 0)) },
      { key: 'status', label: 'מצב', render: r => r.voided ? chip('בוטלה', 'down') : r.status === 'ok' ? chip('נקלט', 'up') : chip(r.status, 'attn') },
      { key: 'act', label: '', render: r => canUndo(r) ? undoButton(r, () => render(el, ctx)) : '' },
    ],
    rows,
  })))));
}

function head() { return h('div', { class: 'world-head' }, h('h1', null, 'יומן קליטות'), h('a', { class: 'btn sm', href: hrefOf('ingest', 'upload') }, 'חזרה לקליטה')); }

/* ביטול בשני שלבים בתוך הדף — בלי חלון אישור של הדפדפן. */
export function undoButton(r, onDone) {
  const b = h('button', { class: 'btn sm ghost' }, 'ביטול קליטה');
  let armed = false;
  b.addEventListener('click', async e => {
    e.stopPropagation();
    if (!armed) { armed = true; b.textContent = `לסמן ${r.added} שורות כמבוטלות?`; setTimeout(() => { armed = false; b.textContent = 'ביטול קליטה'; }, 5000); return; }
    b.disabled = true; b.textContent = 'מבטל…';
    try { const n = await voidImport(r.id); toast(`בוטלה: ${n} שורות סומנו כמבוטלות.`); onDone(); }
    catch (err) { b.disabled = false; toast(`הביטול נכשל: ${err.message || err}`); }
  });
  return b;
}

export async function voidImport(importId) {
  const rec = await store.get('imports', importId);
  /* איביאי: הביטול מסמן רק את השורות החדשות. עדכוני אומדן מס בשורות
     קיימות נשארים — הם הערך הנכון מהברוקר, לא משהו שהקליטה המציאה. */
  const coll = !rec ? 'expenses' : rec.kind === 'bank' ? 'bank' : rec.kind === 'ibi' || rec.kind === 'ibkr' ? 'transactions' : 'expenses';
  const rows = await store.listWhere(coll, 'source.importId', '==', importId);
  const uid = session.user ? session.user.uid : null;
  const at = new Date().toISOString();
  await store.patchMany(coll, rows.filter(r => !r.voided).map(r => ({ id: r.id, fields: { voided: true, voidedBy: uid, voidedAt: at } })));
  clearSpendCache();
  clearInvestCache();
  await store.patch('imports', importId, { voided: true, voidedBy: uid, voidedAt: at });
  return rows.length;
}
