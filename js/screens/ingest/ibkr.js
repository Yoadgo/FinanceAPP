/* ================================================================
   IBKR — קליטת דוח Flex, בתוך מסך "גרירה ואישור".
   (המנוע: engines/ibkrImport.js. כאן רק תצוגה וכתיבה.)

   לפני הכתיבה המסך מראה טבלת בדיקה: מה הדוח של IBKR אומר שיש בסופו
   (כמות לכל נייר, מזומן בכל מטבע, שווי) מול מה שיהיה אצלנו אחרי הקליטה.
   הפרש אחד = אין כפתור אישור.
   ================================================================ */
import { h, mount, num } from '../../ui/dom.js';
import { table, chip, note, loading, errorState } from '../../ui/components.js';
import { toast } from '../../ui/toast.js';
import { ils, usd, qty as fq, day } from '../../core/format.js';
import { planIbkr, ibkrImportRecord } from '../../engines/ibkrImport.js';
import { TRANSFER_TYPE } from '../../engines/transfers.js';
import { makeFxSeries, seriesFromYearDocs } from '../../engines/fx.js';
import { withoutPrice } from '../../engines/priceCoverage.js';
import * as store from '../../core/store.js';
import { marketSplits } from '../../core/market.js';
import { ibkrLabel } from './log.js';
import { rowCols, gapsBlock } from './ibi.js';
import { clearInvestCache } from '../invest/data.js';
import { hrefOf } from '../../core/routes.js';

async function loadContext() {
  const [existing, imports, market, splits] = await Promise.all([
    store.list('transactions', { includeVoided: true }), store.list('imports', { includeVoided: true }), store.list('market'), marketSplits(),
  ]);
  return { existing, imports, splits, fx: makeFxSeries(seriesFromYearDocs(market.filter(d => /^fx_\d{4}$/.test(d.id)))) };
}

export async function showIbkr(status, wb, report = () => {}, keep = {}) {
  mount(status, loading('card'));
  let data;
  try { data = await loadContext(); }
  catch (e) { mount(status, errorState({ title: 'לא ניתן לקרוא את התנועות הקיימות', error: e })); report({ state: 'bad', type: 'IBKR', text: 'הנתונים הקיימים לא נקראו' }); return; }
  const ctx = { fileName: wb.name, hash: wb.hash, ...data };
  const show = async () => {
    const plan = await planIbkr(wb.text, { ...ctx, portfolio: keep.portfolio, from: keep.from });
    mount(status, card(plan, wb, ctx, report, patch => { Object.assign(keep, patch); return show(); }));
  };
  await show();
}

const FIELD = { date: 'תאריך', type: 'סוג', symbol: 'נייר', qty: 'כמות', price: 'שער', currency: 'מטבע', commission: 'עמלה', fees: 'מסים בעסקה', totalFx: 'סכום $', totalIls: 'סכום ₪', cashBalanceIls: 'יתרה שקלית' };
const moneyOf = kind => v => (kind === 'qty' ? fq(v, 4) : kind === 'ils' ? ils(v, { digits: 2 }) : usd(v, { digits: 2 }));

function card(plan, wb, ctx, report, choose) {
  const parts = [h('div', { class: 'card-title' }, plan.fileName, chip('דוח IBKR', 'accent'), plan.portfolio ? chip(plan.portfolio) : null)];
  if (plan.range) parts.push(h('div', null, `${day(plan.range.from)} → ${day(plan.range.to)} · חשבון שמסתיים ב-`, num(plan.account)));
  plan.warnings.forEach((w, i) => parts.push(note(w, { kind: plan.status !== 'ok' && i === 0 ? 'bad' : '' })));
  if (plan.problems.length) parts.push(table({ columns: [{ key: 'row', label: 'איפה' }, { key: 'text', label: 'מה לא מוכר' }], rows: plan.problems.map((p, i) => ({ ...p, id: i })) }));

  /* שם התיק נבחר רק בקליטה הראשונה של החשבון; אחר כך הוא קבוע. */
  const known = ctx.imports.some(i => i.kind === 'ibkr' && i.status === 'ok' && !i.voided && i.account === plan.account);
  if (plan.range && !known && !plan.problems.length) {
    const name = h('input', { type: 'text', value: plan.portfolio || plan.suggested, 'aria-label': 'שם התיק', style: { width: '180px' } });
    parts.push(h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' } }, 'זו הקליטה הראשונה של החשבון. שם התיק באפליקציה:', name,
      h('button', { class: 'btn sm', type: 'button', onclick: () => { const v = name.value.trim(); if (v) choose({ portfolio: v }); } }, 'לשנות')));
  }

  if (plan.transfers.length && plan.sources.length) {
    parts.push(h('h3', null, `ניירות שעברו לכאן מתיק אחר (${plan.transfers.length})`));
    parts.push(note('העברה אינה קנייה ואינה מכירה: לא נרשם רווח, והמניות שומרות על תאריך הקנייה והמחיר המקוריים. ההנחה היא שהקניות הישנות עברו קודם.', { kind: 'info' }));
    parts.push(h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' } }, 'מאיזה תיק:',
      plan.sources.map(s => h('button', { class: s === plan.from ? 'btn sm primary' : 'btn sm', type: 'button', 'aria-pressed': String(s === plan.from), onclick: () => choose({ from: s }) }, s))));
    parts.push(table({ columns: rowCols.filter(c => ['date', 'name', 'qty'].includes(c.key)), rows: plan.transfers.map((d, i) => ({ ...d, id: i })) }));
  }
  if (plan.checks.length) {
    parts.push(h('h3', null, 'האם יהיה שווה לדוח של IBKR'));
    parts.push(table({ columns: [
      { key: 'label', label: 'מה נבדק', render: c => (c.kind === 'qty' ? `מניות ${c.label}` : c.label) },
      { key: 'report', label: 'בדוח', num: true, render: c => num(moneyOf(c.kind)(c.report)) },
      { key: 'ours', label: 'אצלנו', num: true, render: c => num(moneyOf(c.kind)(c.ours)) },
      { key: 'diff', label: 'הפרש', num: true, render: c => (c.ok ? chip('שווה', 'up') : num(moneyOf(c.kind)(c.diff))) },
    ], rows: plan.checks.map((c, i) => ({ ...c, id: i })) }));
  }
  if (plan.gaps.length) parts.push(gapsBlock(plan, 'שורות שנקלטו בעבר מ-IBKR, והדוח הזה מכסה את התאריך שלהן אבל לא מכיל אותן. ייתכן שהברוקר ביטל אותן. אחרי ביטול לגרור את הקובץ שוב.'));

  const type = ibkrLabel(plan.portfolio), group = `ibkr-${plan.account}`;
  if (plan.status !== 'ok') {
    report({ state: plan.status === 'needs-source' ? 'check' : 'bad', type, text: plan.warnings[0] || 'הקובץ נעצר', group });
    return h('div', { class: 'card', style: { display: 'grid', gap: '12px' } }, parts);
  }

  parts.push(h('div', { class: 'small', style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } },
    chip(`${plan.add.length} חדשות`, plan.add.length ? 'accent' : ''), chip(`${plan.matched} כבר קיימות — ידולגו`), chip(`${plan.updates.length} יתעדכנו`),
    plan.matchedVoided ? chip(`${plan.matchedVoided} בוטלו על ידך בעבר — לא יוחזרו`, 'attn') : null,
    plan.revived ? chip(`${plan.revived} חוזרות אחרי ביטול קליטה קודמת`, 'attn') : null));
  if (plan.add.length) {
    parts.push(h('h3', null, `שורות חדשות (${plan.add.length})`));
    parts.push(table({ columns: rowCols.map(c => (c.key === 'total' ? { ...c, render: d => (d.type === TRANSFER_TYPE ? '' : c.render(d)) } : c)), rows: plan.add.map(a => ({ ...a.data, id: a.id })) }));
  }
  if (plan.updates.length) {
    const vals = (u, o) => Object.keys(u.fields).map(k => (typeof o[k] === 'number' ? fq(o[k], 4) : o[k] || '—')).join(' · ');
    parts.push(h('h3', null, `שורות קיימות שיתעדכנו (${plan.updates.length})`));
    parts.push(table({ columns: [
      { key: 'date', label: 'תאריך', render: u => num(day(u.doc.date)) }, { key: 'name', label: 'תנועה', render: u => u.doc.name },
      { key: 'f', label: 'שדה', render: u => Object.keys(u.fields).map(k => FIELD[k]).join(' · ') },
      { key: 'b', label: 'היה', render: u => num(vals(u, u.before)) }, { key: 'a', label: 'יהיה', render: u => num(vals(u, u.fields)) },
    ], rows: plan.updates }));
  }

  const work = plan.add.length + plan.updates.length, text = `חדשות: ${plan.add.length} · קיימות: ${plan.matched}${plan.updates.length ? ` · יתעדכנו: ${plan.updates.length}` : ''} · שווה לדוח`;
  const btn = h('button', { class: 'btn primary', disabled: work ? null : true }, work ? `אישור — ${plan.add.length} חדשות${plan.updates.length ? ` · ${plan.updates.length} עדכונים` : ''}` : 'אין מה לכתוב — המסד כבר תואם לדוח');
  const progress = h('span', { class: 'small muted' }), result = h('div');
  const run = () => commit(plan, wb, btn, progress, result, report);
  btn.addEventListener('click', run);
  parts.push(h('div', { style: { display: 'flex', gap: '12px', alignItems: 'center' } }, btn, progress), result);
  report(work ? { state: 'ready', type, text, run, group } : { state: 'none', type, text, group });
  return h('div', { class: 'card', style: { display: 'grid', gap: '12px' } }, parts);
}

async function commit(plan, wb, btn, progress, result, report) {
  btn.disabled = true;
  report({ state: 'busy' });
  try {
    if (plan.add.length) await store.putMany('transactions', plan.add, { onProgress: (d, t) => { progress.textContent = `חדשות ${d} / ${t}`; } });
    if (plan.updates.length) await store.patchMany('transactions', plan.updates.map(u => ({ id: u.id, fields: u.fields })), { onProgress: (d, t) => { progress.textContent = `עדכונים ${d} / ${t}`; } });
    await store.put('imports', plan.importId, ibkrImportRecord(plan));
    clearInvestCache();
    progress.textContent = 'מאמת…';
  } catch (e) {
    btn.disabled = false; progress.textContent = '';
    toast(`הכתיבה נעצרה: ${e.message || e}. קליטה חוזרת של אותו קובץ תשלים בלי כפילויות.`, { ms: 15000 });
    report({ state: 'bad', text: 'הכתיבה נעצרה. אפשר לאשר שוב מהפירוט.' });
    return;
  }
  /* אימות אחרי כתיבה: אותו קובץ מול המסד המעודכן — 0 שורות, ועדיין שווה לדוח. */
  let good = false, verdict;
  try {
    const re = await planIbkr(wb.text, { fileName: wb.name, hash: wb.hash, ...await loadContext(), portfolio: plan.portfolio });
    good = re.status === 'ok' && !re.add.length && !re.updates.length;
    verdict = good
      ? note(`נקלטו ${plan.add.length} שורות. אימות: כמויות, מזומן ושווי שווים לדוח של IBKR, וקליטה חוזרת מוסיפה 0 ✓`, { kind: 'good', action: h('a', { class: 'btn sm', href: hrefOf('invest', 'holdings') }, 'לאחזקות') })
      : note(`נכתב, אבל האימות לא נקי (${re.warnings[0] || `קליטה חוזרת הייתה מוסיפה ${re.add.length} ומעדכנת ${re.updates.length}`}). לא לקלוט שוב, לבדוק.`, { kind: 'bad' });
  } catch (e) { verdict = note(`נכתב, אבל האימות נכשל בקריאה: ${e.message || e}`, { kind: 'bad' }); }
  let noPx = null;
  try {
    const latest = await store.get('market', 'latest'), r = withoutPrice(plan.add.map(a => a.data), latest && latest.prices), all = [...r.held, ...r.sold];
    if (all.length) noPx = note(`אין מחיר ל-${all.join(', ')}: עוד לא בגיליון המחירים. עד שיתווספו, הם מוצגים לפי מחיר הקנייה.`, { kind: 'bad', action: h('a', { class: 'btn sm', href: hrefOf('ingest', 'prices') }, 'למקורות המחיר') });
  } catch (e) { /* לא קריטי: אותה אזהרה מופיעה גם במסך "מקורות מחיר" */ }
  progress.textContent = '';
  mount(result, verdict, noPx);
  toast(`נקלטו ${plan.add.length} שורות`);
  report({ state: 'done', text: `שורות חדשות: ${plan.add.length}${good ? '' : '. האימות לא נקי, לפתוח פירוט'}`, warn: !good || !!noPx });
}
