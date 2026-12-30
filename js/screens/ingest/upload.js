/* ================================================================
   קליטה — מסך אחד: גרירה ← לאישור ← כתיבה, ולידם עד מתי כל מקור
   מעודכן, מה דורש בדיקה, והקליטות האחרונות.

   אפשר לגרור כמה קבצים יחד. כל קובץ נקרא בדפדפן, מזוהה ומקבל שורה
   משלו; "פירוט" פותח בדיוק מה ייכתב: כרטיסים, מקטעים ואם הם מאוזנים,
   כפולות שידולגו, וכמה יסווגו לבד. דבר לא נכתב בלי אישור, וקובץ
   שלא מתאזן נעצר לבד בלי לעצור את האחרים.

   הקבצים נכתבים זה אחרי זה. אחרי כל כתיבה, קובץ אחר מאותו מקור נבדק
   מחדש מול המסד: שני קבצים שחופפים בתאריכים לא ישכפלו שורות.
   ================================================================ */
import { h, mount, num } from '../../ui/dom.js';
import { errorState, table, chip, note, loading } from '../../ui/components.js';
import { toast } from '../../ui/toast.js';
import { ils, day, todayIso } from '../../core/format.js';
import { readWorkbookFile } from '../../ingest/readFile.js';
import * as folder from '../../ingest/folder.js';
import { planImport, importRecord } from '../../engines/ingestPlan.js';
import { fileTime } from '../../engines/creditOpen.js';
import { freshness, ageText } from '../../engines/freshness.js';
import { withoutPrice } from '../../engines/priceCoverage.js';
import * as store from '../../core/store.js';
import * as live from '../../core/live.js';
import { session } from '../../core/auth.js';
import { loadSpend, clearSpendCache } from '../spend/data.js';
import { loadInvest } from '../invest/data.js';
import { loadImports, importDay, importKind, importPeriod, canUndo, undoButton, voidImport } from './log.js';
import { hrefOf } from '../../core/routes.js';
import { isIbiSheet } from '../../engines/ibiImport.js';
import { isIbkrText } from '../../engines/ibkrImport.js';
import { loadAutoReport, reportWorkbook, verdictOf, autoItems } from './autoReport.js';
import { isHarelSheet } from '../../engines/harel.js';
import { pick } from '../../engines/journalView.js';
import { loadJournal } from '../invest/journalData.js';
import { openForm } from '../invest/journalForm.js';
import { symLogo, missingText } from '../invest/journalParts.js';

const RECENT = 5;
const STATE = { load: ['קורא…', ''], ready: ['מוכן', 'accent'], check: ['לבדוק', 'attn'], none: ['אין מה להוסיף', ''], bad: ['נעצר', 'down'], busy: ['כותב…', ''], done: ['נקלט', 'up'] };

export async function render(el) {
  /* entry = { name, hash, wb, state, type, text, run, group, open, keep, slot } */
  const entries = [];
  let work = Promise.resolve(), approving = false, traded = false;      // traded — נקלט כאן קובץ של ברוקר

  const input = h('input', { id: 'up-file', type: 'file', accept: '.xls,.xlsx,.xml', multiple: true });
  const zone = h('label', { class: 'dropzone', for: 'up-file' },
    h('b', null, 'לגרור לכאן קבצים, גם כמה יחד, או ללחוץ לבחירה'),
    h('span', { class: 'small muted' }, 'פירוט אשראי מהבנק או מאתר חברת האשראי, עו"ש, תנועות מאיביאי, דוח Flex מ-IBKR, הפקדות מהראל. המערכת מזהה לבד. הקובץ נקרא בדפדפן בלבד.'),
    input);
  /* איפוס הבחירה: אותו קובץ פעמיים ברצף (קליטה חוזרת לבדיקה) עדיין מפעיל change. */
  const take = list => { const files = [...list]; input.value = ''; files.forEach(f => { work = work.then(() => addFile(f, files.length === 1)); }); };
  input.addEventListener('change', () => take(input.files));
  zone.addEventListener('dragover', e => { e.preventDefault(); zone.classList.add('over'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('over'));
  zone.addEventListener('drop', e => { e.preventDefault(); zone.classList.remove('over'); take(e.dataTransfer.files); });

  const files = h('section', { class: 'panel ig-files', hidden: true }), side = h('div', { class: 'ig-side' }, loading('card'));
  const source = h('div', { class: 'ig-folder', hidden: true });
  const board = h('div', { class: 'one one-ingest' }, h('div', { class: 'ig-drop' }, zone, source), files, side);
  mount(el, h('div', { class: 'world-head' }, h('h1', null, 'קליטה')), board, h('div', { class: 'ig-more small' },
    h('a', { href: hrefOf('ingest', 'log') }, 'כל הקליטות'),
    h('a', { href: hrefOf('ingest', 'prices') }, 'מקורות מחיר'),
    h('a', { href: hrefOf('ingest', 'migrate') }, 'העברה מהגיליון ומשיכת היסטוריה')));

  /* ── קבצים ── */
  /* ── תיקיית הקליטה: מה שמחכה בה נכנס לרשימה כמו קובץ שנגרר ── */
  let linked = null, checking = false;
  async function addFolder() {
    if (!folder.available() || checking || !el.isConnected) return;
    checking = true;
    try {
      linked = await folder.current();
      let found = [];
      if (linked && linked.state === 'granted') {
        const imports = await store.list('imports', { includeVoided: true });
        const imported = new Set(imports.filter(i => i.status === 'ok' && !i.voided).map(i => i.hash));
        found = await folder.pending(linked.handle, imported);
        for (const f of found) if (!entries.some(x => x.name === f.name && x.from === f.lastModified)) await addFile(f, false, f.lastModified);
      }
      drawFolder(found.length);
    } catch (e) { drawFolder(0, e.message || String(e)); }
    checking = false;
  }
  const act = (text, run, cls = 'btn sm') => h('button', { class: cls, type: 'button', onclick: async () => {
    try { await run(); } catch (e) { if (e.name !== 'AbortError') toast(`התיקייה לא נפתחה: ${e.message || e}`); return; }
    await queue(addFolder);
  } }, text);
  function drawFolder(count, problem) {
    source.hidden = false;
    const again = act('להציג שוב את כל הקבצים', () => folder.forgetSettled(), 'btn sm ghost');
    mount(source, !linked
      ? [h('span', { class: 'small muted' }, 'בוחרים פעם אחת את "הורדות/FinanceAPP", והקבצים שבה מופיעים כאן לבד.'), act('חיבור תיקייה', () => folder.choose())]
      : linked.state !== 'granted'
        ? [h('span', { class: 'small' }, `התיקייה "${linked.handle.name}" מחכה לאישור גישה.`), act('לאשר גישה', () => folder.allow(linked.handle), 'btn primary sm')]
        : [h('span', { class: 'small muted' }, problem ? `התיקייה לא נקראה: ${problem}` : `תיקייה: ${linked.handle.name}. ${count ? (count === 1 ? 'קובץ אחד מחכה' : `${count} קבצים מחכים`) : 'אין קבצים חדשים'}.`), h('span', { class: 'ig-acts' }, again, act('החלפה', () => folder.choose(), 'btn sm ghost'), act('בדיקה', () => {}))]);
  }
  const queue = job => (work = work.then(job));

  /* הדוח שהרובוט הניח בתיבה נכנס לרשימה כמו קובץ שנגרר. */
  let auto = null;
  async function addAuto() {
    auto = await loadAutoReport().catch(() => null);
    if (!auto) return;
    const e = { name: 'הדוח האוטומטי', state: 'load', type: 'IBKR', text: '', open: false, keep: {}, slot: h('div', { class: 'ig-detail' }) };
    entries.push(e); draw();
    try { e.wb = await reportWorkbook(auto); }
    catch (err) { mount(e.slot, errorState({ title: 'הדוח מהתיבה לא נפתח', error: err })); set(e, { state: 'bad', text: 'הדוח מהתיבה לא נפתח' }); return; }
    await analyze(e);
  }

  async function addFile(file, open, from) {
    const e = { from, name: file.name, state: 'load', type: '', text: '', open, keep: {}, slot: h('div', { class: 'ig-detail' }) };
    entries.push(e); draw();
    try { e.wb = await readWorkbookFile(file); }
    catch (err) { mount(e.slot, errorState({ title: 'הקובץ לא נקרא', error: err })); set(e, { state: 'bad', text: 'הקובץ לא נקרא' }); return; }
    if (entries.some(x => x !== e && x.wb && x.wb.hash === e.wb.hash && x.state !== 'done')) {
      entries.splice(entries.indexOf(e), 1); draw();
      toast(`${file.name}: אותו קובץ כבר ברשימה`);
      return;
    }
    await analyze(e);
  }

  /* שינוי מצב מהזרימה של הקובץ. אחרי כתיבה: בדיקה מחדש של קבצים מאותו מקור. */
  function set(e, patch) {
    Object.assign(e, { run: null, warn: false }, patch);
    draw();
    /* מה שנגמר (נקלט, או שאין בו מה להוסיף) לא חוזר מהתיקייה; ביטול מחזיר אותו */
    if (e.wb && (patch.state === 'done' || patch.state === 'none')) folder.settle(e.wb.hash);
    if (e.wb && patch.undone) folder.settle(e.wb.hash, false);
    if (patch.state === 'done' && /^(איביאי|IBKR)/.test(e.type)) traded = true;
    if (patch.state === 'done' || patch.undone) changed(e);
  }
  function changed(e) {
    if (e.group) {
      work = work.then(async () => {
        for (const x of entries) if (x !== e && x.group && x.group === e.group && ['ready', 'check', 'none'].includes(x.state)) await analyze(x);
      });
    }
    refresh();
  }

  async function analyze(e) {
    const report = patch => set(e, patch);
    mount(e.slot, loading('card'));
    try {
      /* דוח Flex של IBKR (XML) — זרימה נפרדת: נבדק מול היתרות שבדוח עצמו. */
      if (e.wb.text !== undefined) {
        if (!isIbkrText(e.wb.text)) throw new Error('קובץ XML שאינו דוח Flex של IBKR');
        const { showIbkr } = await import('./ibkr.js'); await showIbkr(e.slot, e.wb, report, e.keep); return;
      }
      /* ייצוא איביאי — זרימה נפרדת (בחירת תיק, השוואה לתנועות הקיימות). */
      const ibi = e.wb.sheets.find(sh => isIbiSheet(sh.values));
      if (ibi) { const { showIbi } = await import('./ibi.js'); await showIbi(e.slot, e.wb, ibi.values, report, e.keep); return; }
      /* אקסל הפקדות מהראל (השתלמות או פנסיה) — זרימה נפרדת: בחירת קופה. */
      const harel = e.wb.sheets.find(sh => isHarelSheet(sh.values));
      if (harel) { const { showHarel } = await import('./harel.js'); await showHarel(e.slot, e.wb, harel.values, report, e.keep); return; }

      const data = await loadContext();
      /* הגיליון הראשון שמזוהה. בקבצי הבינלאומי יש גיליון אחד. */
      let plan = null;
      for (const sh of e.wb.sheets) {
        const p = await planImport(sh.values, { fileName: e.wb.name, hash: e.wb.hash, fileAt: fileTime(e.wb.name, e.wb.lastModified), ...data });
        if (p.kind !== 'unknown' || !plan) plan = p;
        if (p.kind !== 'unknown') break;
      }
      if (!plan) throw new Error('אין גיליון בקובץ');
      mount(e.slot, preview(plan, e.slot, report));
    } catch (err) {
      mount(e.slot, errorState({ title: 'הקובץ לא נבדק', error: err, onRetry: () => analyze(e) }));
      set(e, { state: 'bad', text: 'הקובץ לא נבדק' });
    }
  }

  /* הראל אחרון: הביטול שלו קיים רק בהודעה שאחרי השמירה, ולכן שלא תוחלף. */
  const nextReady = () => entries.filter(e => e.state === 'ready').sort((a, b) => /^pot-/.test(a.group) - /^pot-/.test(b.group))[0];
  async function approveAll() {
    approving = true; draw();
    for (let e = nextReady(); e; e = nextReady()) {
      await e.run();
      await work;
      if (e.state === 'ready' || e.state === 'busy') break;      // לא התקדם: לא להיכנס ללולאה
    }
    approving = false; draw();
  }

  function draw() {
    files.hidden = !entries.length;
    board.classList.toggle('has-files', !!entries.length);
    const ready = entries.filter(e => e.state === 'ready').length;
    mount(files,
      h('div', { class: 'panel-h' }, h('h2', null, 'לאישור'), h('div', { class: 'tools' },
        ready ? h('button', { class: 'btn primary sm', type: 'button', disabled: approving ? true : null, onclick: approveAll }, approving ? 'כותב…' : ready === 1 ? 'לאשר את הקובץ' : `לאשר ${ready} קבצים`) : null)),
      h('div', { class: 'panel-b flush' }, entries.map(fileRow)));
  }
  function fileRow(e) {
    const [label, kind] = STATE[e.state];
    return h('div', { class: 'ig-file' },
      h('div', { class: 'ig-row' },
        h('b', { class: 'ig-name', dir: 'auto', title: e.name }, e.name),
        h('span', null, e.type),
        h('span', { class: 'ig-text', title: e.text }, e.text),
        chip(e.warn ? 'לפתוח פירוט' : label, e.warn ? 'attn' : kind),
        h('span', { class: 'ig-acts' },
          h('button', { class: 'btn sm', type: 'button', 'aria-expanded': String(!!e.open), onclick: () => { e.open = !e.open; draw(); } }, e.open ? 'סגירה' : 'פירוט'),
          e.state === 'busy' || e.state === 'load' || approving ? null : h('button', { class: 'btn sm ghost', type: 'button', 'aria-label': `הסרת ${e.name} מהרשימה`, onclick: () => { if (e.wb) folder.settle(e.wb.hash); entries.splice(entries.indexOf(e), 1); draw(); } }, 'הסרה'))),
      e.open ? e.slot : null);
  }

  /* ── הצד: עדכניות, מה דורש בדיקה, אחרונות ── */
  let seq = 0;
  async function refresh() {
    const my = ++seq;
    try {
      const [spend, inv, pots, imports] = await Promise.all([loadSpend(), loadInvest(), store.list('pots'), loadImports(), live.ready()]);
      if (my !== seq || !el.isConnected) return;
      const snap = live.snapshot(), latest = snap.data;
      const verdict = auto ? await verdictOf(auto).catch(() => null) : null;
      const src = freshness({ transactions: inv.docs, imports, expenses: spend.expenses, bank: spend.bank, pots, latest, auto: verdict, today: todayIso() });
      const journal = traded ? await loadJournal().catch(() => null) : null;
      if (my !== seq || !el.isConnected) return;
      mount(side, journalPanel(journal, refresh), sourcesPanel(src, auto), issuesPanel(inv, snap, auto), recentPanel(imports, () => { entries.filter(x => x.state === 'done').forEach(x => entries.splice(entries.indexOf(x), 1)); draw(); entries.forEach(x => { if (['ready', 'check', 'none'].includes(x.state)) work = work.then(() => analyze(x)); }); refresh(); }));
    } catch (e) { if (my === seq) mount(side, errorState({ title: 'מצב הנתונים לא נקרא', error: e, onRetry: refresh })); }
  }
  work = work.then(addAuto).then(addFolder).then(refresh);
  /* חוזרים לחלון אחרי שקובץ ירד: בודקים שוב */
  const onFocus = () => (el.isConnected && board.isConnected ? queue(addFolder) : window.removeEventListener('focus', onFocus));
  window.addEventListener('focus', onFocus);
  await refresh();
}

/* אחרי קובץ של ברוקר: הטריידים שעוד לא תועדו, עם אותו טופס של היומן */
function journalPanel(D, onSaved) {
  const list = D ? pick(D.list, 'missing') : [];
  return list.length ? h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h2', null, 'טריידים שמחכים לתיעוד'), h('a', { class: 'small', href: hrefOf('invest', 'journal/missing') }, 'ליומן המסחר')),
    h('div', { class: 'panel-b flush auto ig-trades' }, list.map(t => h('div', { class: 'hm-wait' }, h('span', { class: 'jr-sym' }, symLogo(t.symbol), h('span', null, h('b', { class: 'num' }, t.symbol), h('small', null, `${t.portfolios.join(', ')}, ${day(t.start)}. חסר: ${missingText(t)}`))),
      h('button', { class: 'btn sm', type: 'button', onclick: () => openForm(t, D, onSaved) }, 'להשלים'))))) : null;
}

function sourcesPanel(src, auto) {
  return h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h2', null, 'עד מתי הנתונים מעודכנים'), h('span', { class: 'chart-note' }, 'לפי מה שנקלט')),
    h('div', { class: 'panel-b flush auto' }, auto ? h('div', { class: 'ig-src' },
      h('b', null, 'משיכה אוטומטית מ-IBKR'), auto.state.fetched ? num(day(auto.state.fetched)) : h('span', null, ''),
      h('span', { class: 'muted small' }, ageText(auto.state.age)), chip(auto.state.quiet ? 'לא מגיע' : 'פעילה', auto.state.quiet ? 'attn' : '')) : null,
    src.length ? src.map(r => h('div', { class: 'ig-src' },
      h('b', null, r.label),
      r.month ? h('span', null, r.open ? 'חיוב פתוח ' : 'חיוב ', num(`${r.month.slice(5)}/${r.month.slice(2, 4)}`), r.open ? [', עד ', num(day(r.until))] : null, r.missing && r.missing.length && r.stale ? [', חסר: ', num(r.missing.join(', '))] : null) : num(day(r.until)),
      h('span', { class: 'muted small' }, r.kind === 'prices' ? 'אוטומטי' : ageText(r.age)),
      chip(r.stale ? 'כדאי לעדכן' : 'מעודכן', r.stale ? 'attn' : '')))
      : h('p', { class: 'small muted', style: { padding: '12px 16px' } }, 'עוד אין נתונים. גוררים קובץ, והמקור שלו יופיע כאן.')));
}

/* מופיע רק כשיש מה לבדוק. */
function issuesPanel(inv, snap, auto) {
  const gap = withoutPrice(inv.docs, snap.data && snap.data.prices, inv.positions.map(p => p.symbol));
  const items = [];
  const add = (main, sub, btn) => items.push(h('div', null, h('span', null, main, h('span', { class: 'small muted', style: { display: 'block' } }, sub)), h('a', { class: 'btn sm', href: hrefOf('ingest', 'prices') }, btn)));
  autoItems(auto).forEach(a => items.push(h('div', null, h('span', null, h('b', null, a.main), h('span', { class: 'small muted', style: { display: 'block' } }, a.sub)))));
  if (gap.held.length) add(h('b', null, gap.held.join(', ')), 'מוחזק בלי מחיר, ונספר לפי העלות. צריך להתווסף לגיליון המחירים, וההיסטוריה שלו תושלם לבד.', 'למחירים');
  if (gap.sold.length) add(h('b', null, gap.sold.join(', ')), 'נמכר, ואין לו מחיר. חסר רק בגרפים של העבר.', 'למחירים');
  if (snap.refreshError) add(h('b', null, 'המחירים לא התעדכנו'), snap.refreshError, 'לפרטים');
  if (snap.status === 'bad-key') add(h('b', null, 'מפתח המחירים בזמן אמת נדחה'), 'המחירים מגיעים בינתיים מהגיליון.', 'לתיקון');
  return items.length ? h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h2', null, 'מה דורש בדיקה')), h('div', { class: 'actionlist' }, items)) : null;
}

function recentPanel(rows, onDone) {
  return h('section', { class: 'panel ig-recent' },
    h('div', { class: 'panel-h' }, h('h2', null, 'קליטות אחרונות'), rows.length > RECENT ? h('a', { class: 'small', href: hrefOf('ingest', 'log') }, `כל ${rows.length} הקליטות`) : null),
    h('div', { class: 'panel-b flush' }, rows.length ? rows.slice(0, RECENT).map(r => h('div', { class: 'ig-src' },
      num(importDay(r)), h('span', { title: r.fileName }, h('b', null, importKind(r)), h('span', { class: 'small muted' }, ` ${importPeriod(r)}`)),
      h('span', { class: 'muted small' }, `${r.added ?? 0} שורות`),
      r.voided ? chip('בוטלה', 'down') : canUndo(r) ? undoButton(r, onDone) : chip('לא נקלט', 'attn')))
      : h('p', { class: 'small muted', style: { padding: '12px 16px' } }, 'עוד לא נקלט אף קובץ.')));
}

/* ── אשראי ועו"ש ── */
async function loadContext() {
  const [imports, expenses, bank, rules] = await Promise.all([
    store.list('imports', { includeVoided: true }), store.list('expenses'), store.list('bank'), store.list('rules'),
  ]);
  const countKeys = rows => rows.reduce((m, r) => { if (r.key) m[r.key] = (m[r.key] || 0) + 1; return m; }, {});
  return {
    importedHashes: new Set(imports.filter(i => i.status === 'ok' && !i.voided).map(i => i.hash)),
    creditCounts: countKeys(expenses), bankCounts: countKeys(bank), rules, imports, expenses,
  };
}

function preview(plan, slot, report) {
  const kindLabel = { credit: 'פירוט אשראי', bank: 'דוח עו"ש', unknown: 'לא מזוהה' }[plan.kind];
  const writes = plan.add.length + plan.update.length + plan.gone.length;
  const good = plan.status === 'ok' && writes > 0;
  const parts = [
    h('div', { class: 'card-title' }, plan.fileName, chip(kindLabel, plan.kind === 'unknown' ? 'down' : 'accent')),
  ];
  if (plan.kind === 'credit' && plan.billingMonth) parts.push(h('div', null, `חודש חיוב ${plan.billingMonth} · כרטיסים ${(plan.cards || []).join(', ')}`));
  if (plan.kind === 'bank' && plan.range) parts.push(h('div', null, `טווח ${day(plan.range.from)} → ${day(plan.range.to)}`));

  if (plan.sections && plan.sections.length) parts.push(table({
    columns: [
      { key: 'card', label: 'כרטיס' }, { key: 'kind', label: 'מקטע', render: s => s.kind === 'fx' ? 'מט"ח' : 'שקלים' },
      { key: 'n', label: 'שורות', num: true, render: s => num(String(s.n)) },
      { key: 'computed', label: 'סכום השורות', num: true, render: s => num(ils(s.computed, { digits: 2 })) },
      { key: 'stated', label: 'מוצהר בקובץ', num: true, render: s => num(ils(s.stated, { digits: 2 })) },
      { key: 'balanced', label: 'מאוזן', render: s => chip(s.balanced === false ? 'לא' : 'כן', s.balanced === false ? 'down' : 'up') },
    ],
    rows: plan.sections.map((s, i) => ({ ...s, id: i })),
  }));

  const facts = [`${plan.parsed} שורות בקובץ`, `${plan.add.length} חדשות`, `${plan.skipped} כבר קיימות וידולגו`];
  if (plan.update.length) facts.push(`${plan.update.length} יתעדכנו`);
  if (plan.gone.length) facts.push(`${plan.gone.length} כבר לא בקובץ`);
  if (plan.totals) {
    facts.push(`${plan.totals.auto} יסווגו לפי כלל`, `${plan.totals.pending} ימתינו להחלטה`);
    if (plan.totals.charge !== undefined) facts.push(`סך חיוב ${ils(plan.totals.charge, { digits: 2 })}`);
    if (plan.totals.in !== undefined) facts.push(`נכנס ${ils(plan.totals.in)} · יצא ${ils(plan.totals.out)}`);
  }
  parts.push(h('div', { class: 'small', style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } }, facts.map(f => chip(f))));
  plan.warnings.forEach(w => parts.push(note(w, { kind: plan.status === 'ok' ? '' : 'bad' })));

  if (plan.update.length) parts.push(note('שורות שכבר נקלטו והשתנו מאז, או שהקובץ הזה יודע עליהן יותר. הן יתעדכנו, והסיווג שאישרת נשמר.'), table({
    columns: [
      { key: 'date', label: 'תאריך', render: u => num(day(u.old.date)) }, { key: 'm', label: 'בית עסק', render: u => u.fields.merchant || u.old.merchant },
      { key: 'was', label: 'היה', num: true, render: u => num(ils(u.old.charge, { digits: 2 })) },
      { key: 'now', label: 'עכשיו', num: true, render: u => num(ils(u.fields.charge ?? u.old.charge, { digits: 2 })) },
      { key: 'note', label: 'פירוט', render: u => u.fields.note },
    ], rows: plan.update,
  }));
  if (plan.gone.length) parts.push(note('השורות האלה נקלטו מקובץ קודם של אותו חיוב, ואינן בקובץ החדש. באישור הן יסומנו כמבוטלות ולא ייספרו.'), table({
    columns: [
      { key: 'date', label: 'תאריך', render: e => num(day(e.date)) }, { key: 'card', label: 'כרטיס' }, { key: 'merchant', label: 'בית עסק' },
      { key: 'charge', label: 'סכום', num: true, render: e => num(ils(e.charge, { digits: 2 })) },
    ], rows: plan.gone,
  }));

  const suspect = plan.suspect || [];
  if (suspect.length) parts.push(note('ייתכן שאלה עסקאות שכבר קיימות, בניסוח או בסכום אחר. כדאי לבדוק לפני אישור.', { kind: 'bad' }), table({
    columns: [
      { key: 'date', label: 'תאריך', render: s => num(day(s.date)) },
      { key: 'old', label: 'כבר במסד', render: s => [s.old.merchant, ' ', num(ils(s.old.charge, { digits: 2 }))] },
      { key: 'new', label: 'בקובץ', render: s => [s.merchant, ' ', num(ils(s.charge, { digits: 2 }))] },
    ], rows: suspect.map((s, i) => ({ ...s, id: i })),
  }));

  const btn = h('button', { class: 'btn primary', disabled: good ? null : true }, good ? (writes === plan.add.length ? `אישור — לכתוב ${plan.add.length} שורות` : `אישור — ${writes} שינויים`) : 'אין מה לכתוב');
  const progress = h('span', { class: 'small muted' });
  const run = () => commit(plan, btn, progress, slot, report);
  btn.addEventListener('click', run);
  parts.push(h('div', { style: { display: 'flex', gap: '12px', alignItems: 'center' } }, btn, progress));

  const type = plan.kind === 'credit' ? `אשראי${plan.billingMonth ? `, חיוב ${plan.billingMonth}` : ''}` : plan.kind === 'bank' ? `עו"ש${plan.range ? `, עד ${day(plan.range.to)}` : ''}` : 'לא מזוהה';
  const text = [`חדשות: ${plan.add.length}`, plan.update.length ? `יתעדכנו: ${plan.update.length}` : '', plan.gone.length ? `ירדו: ${plan.gone.length}` : '', `קיימות: ${plan.skipped}`].filter(Boolean).join(' · ');
  report(plan.status === 'duplicate-file' ? { state: 'none', type, text: 'הקובץ הזה כבר נקלט' }
    : plan.status !== 'ok' ? { state: 'bad', type, text: plan.warnings[plan.warnings.length - 1] || 'הקובץ נעצר' }
      : good && (plan.gone.length || suspect.length) ? { state: 'check', type, text, group: plan.kind }   // ביטול או חשד לכפילות: רק אחרי שפותחים ורואים
        : good ? { state: 'ready', type, text, run, group: plan.kind } : { state: 'none', type, text, group: plan.kind });
  return h('div', { class: 'card', style: { display: 'grid', gap: '12px' } }, parts);
}

async function commit(plan, btn, progress, slot, report) {
  btn.disabled = true;
  report({ state: 'busy' });
  const coll = plan.kind === 'credit' ? 'expenses' : 'bank';
  try {
    await store.putMany(coll, plan.add, { onProgress: (d, t) => { progress.textContent = `${d} / ${t}`; } });
    await store.patchMany(coll, plan.update.map(u => ({ id: u.id, fields: u.fields })));
    const by = session.user ? session.user.uid : null;
    await store.patchMany(coll, plan.gone.map(e => ({ id: e.id, fields: { voided: true, voidedBy: by, voidedAt: new Date().toISOString() } })));
    clearSpendCache();
    await store.put('imports', plan.importId, importRecord(plan));
    progress.textContent = '';
    const n = plan.add.length;
    const said = [n === 1 ? 'נקלטה שורה אחת' : `נקלטו ${n} שורות`, plan.update.length ? `${plan.update.length} עודכנו` : '', plan.gone.length ? `${plan.gone.length} בוטלו` : ''].filter(Boolean).join(', ');
    mount(slot, note(`${said} מ-${plan.fileName}.`, { kind: 'good', action: plan.totals && plan.totals.pending ? h('a', { class: 'btn sm', href: hrefOf('spend', 'pending') }, `לסיווג (${plan.totals.pending})`) : null }));
    report({ state: 'done', text: said });
    toast(said, { onUndo: async () => {
      await voidImport(plan.importId);
      /* ביטול מיד אחרי הקליטה מחזיר גם מה שהתעדכן ומה שבוטל. */
      await store.patchMany(coll, plan.update.map(u => ({ id: u.id, fields: Object.fromEntries(Object.keys(u.fields).map(k => [k, u.old[k] === undefined ? '' : u.old[k]])) })));
      await store.patchMany(coll, plan.gone.map(e => ({ id: e.id, fields: { voided: false } })));
      clearSpendCache();
      report({ state: 'bad', text: 'הקליטה בוטלה', undone: true });
      toast('הקליטה בוטלה — השורות סומנו כמבוטלות.');
    } });
  } catch (e) {
    btn.disabled = false; progress.textContent = '';
    report({ state: 'bad', text: 'הכתיבה נעצרה. אפשר לאשר שוב מהפירוט.' });
    toast(`הכתיבה נעצרה: ${e.message || e}. קליטה חוזרת של אותו קובץ תשלים בלי כפילויות.`, { ms: 15000 });
  }
}
