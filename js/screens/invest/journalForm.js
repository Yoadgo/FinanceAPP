/* ================================================================
   JOURNAL FORM — הטופס היחיד של יומן המסחר, אותו טופס מכל מקום. ארבע
   לשוניות (יועד, 30.12): ניתוח טכני (הקווים, עדכונים לפי תאריך) · כניסה ·
   במהלך · יציאה (רק אחרי מכירה). ליבה, טווח ארוך וקריפטו: רק סיבה לכל קנייה.
   כל שדה יכול להגיע כהצעה בסגול, ואפשר לערוך לפני האישור ואחריו.
   שמירה חלקית מותרת. מה נשמר ואיך: engines/journalView.js, formTabs.
   ================================================================ */
import { h, mount, num } from '../../ui/dom.js';
import { showSheet } from '../../ui/gestures.js';
import { toast } from '../../ui/toast.js';
import { usd, pct, qty as fq, day, todayIso } from '../../core/format.js';
import { shrinkImage } from '../../ui/imageShrink.js';
import { putImage } from '../../core/store.js';
import { tradeChart } from '../../ui/tradeChart.js';
import { LEVEL_TYPES, LEVEL_ROLES, BY_PLAN, accountGroup } from '../../engines/journalTrades.js';
import { isLine, linePrice, reconcile } from '../../engines/levels.js';
import { formTabs, formEvents, analysisLog, entryFacts } from '../../engines/journalView.js';
import { barsOf, saveEvents, voidEvents, tvLink, picture, loadJournal } from './journalData.js';
import { symLogo, inlineNote, removeBtn, levelText, shortDay } from './journalParts.js';
import { suggestRow, levelNote, suggestBox, allButton, approve, reject, HOW, SIGNALS, EXITS } from './journalSuggest.js';

const PLANS = ['להעלות סטופ אחרי 10%', 'לממש חלק ב-10%', 'להחזיק עד הסטופ'];
const TABS = [['ta', 'ניתוח טכני'], ['in', 'כניסה'], ['mid', 'במהלך'], ['out', 'יציאה']];
const SLOT_TAB = { price: 'in', how: 'in', why: 'in', stop: 'in', plan: 'in', ta: 'ta', mid: 'mid', out: 'out' };
export const ACCOUNTS = ['איביאי-יועד', 'איביאי-דר', 'IBKR-יועד'], px = v => num(usd(v, { digits: 2 })), str = v => (v === null || v === undefined ? '' : String(Number(Number(v).toFixed(4))));

const copyLevel = l => ({ ...l, price: l.price ? str(l.price) : '', ...(l.line ? { line: l.line.map(p => ({ ...p })) } : {}) });
/* t — שורה מ-journalView, או null לטרייד חדש · D — מ-loadJournal · onSaved(key) */
export function openForm(t, D, onSaved, startMode = null) {
  const today = todayIso(), simple = !!t && !t.active, bars = t && !t.pending ? barsOf(D, t.symbol) : [], root = document.getElementById('drawer-root'), from = document.activeElement;
  const sold = !!t && !t.pending && (t.actions.some(a => a.side === 'sell') || !!t.doc.exit);
  /* הסטופ שהיה בתוקף בכניסה; בתכנון, האחרון שנרשם */
  const entryStop = t => (!t ? null : (t.pending ? t.stops : t.stops.filter(e => e.date <= t.start)).slice(-1)[0] || null);
  /* נפתח על מה שחסר */
  const opening = () => {
    if (startMode === 'note') return 'mid';
    if (simple) return 'why';
    if (!t || t.pending) return 'in';
    const miss = k => t.missing.includes(k);
    return miss('why') ? 'in' : miss('level') ? 'ta' : miss('stop') ? 'in' : miss('image') ? 'ta' : !t.doc.entry ? 'in' : t.open ? 'mid' : sold ? 'out' : 'in';
  };
  let mode = opening();
  const last = t ? (t.open ? today : t.end) : today, claim = (t && t.pending && t.doc.entry && t.doc.entry.claim) || {};
  const lineRows = t => (t && t.doc.levels.length ? t.doc.levels.map(copyLevel) : t && t.suggest.some(s => s.shown.levels.length) ? [] : [{ type: 'support', price: '', role: '' }]);
  /* מה שהיומן יודע על הטרייד. ריענון אחרי אישור הצעה מעדכן רק שדה שלא נגעו בו */
  const known = t => {
    const doc = t && t.doc, old = doc && doc.exit, es = entryStop(t), F = t && !t.pending && t.active ? entryFacts(t) : null;
    const rec = (k, file) => (doc && doc[k] ? str(doc[k]) : str(file));
    return {
      signal: doc ? doc.signal : '', how: doc ? doc.how : '', howNote: doc ? doc.howNote : '', why: doc ? doc.why : '', plan: doc ? doc.plan : '',
      noStop: !!(es ? es.stop.state === 'none' : doc && doc.entry && doc.entry.stop && doc.entry.stop.state === 'none'),
      stop: es && es.stop.price ? str(es.stop.price) : '', stopDate: es ? es.date : t && (!t.pending || t.qty) ? t.start : last,
      entryPrice: rec('entryPrice', F && F.price), entryQty: rec('entryQty', F && F.qty),
      reason: old ? old.exitReason || '' : '', byPlan: old ? old.byPlan || '' : '', lesson: old ? old.lesson || '' : '', outDate: old ? old.date : last,
      pics: { out: [...((old && old.images) || [])] },
      days: Object.fromEntries((simple && t.actions.length ? [...new Set([...t.days, ...t.events.filter(e => e.kind === 'buy').map(e => e.date)])].sort() : simple ? [t.start] : []).map(d => [d, (t.events.find(e => e.kind === 'buy' && e.date === d) || {}).why || ''])),
    };
  };
  const K = known(t), f = {
    symbol: '', account: ACCOUNTS[0], date: today, qty: str(claim.qty), px: str(claim.price), ...K, priceSet: new Set(),
    levels: lineRows(t),
    /* ניתוח ראשון שנכתב בדיעבד הוא של יום הכניסה */
    taNote: '', taDate: t && !t.pending && !t.doc.levels.length ? t.start : last,
    midStop: '', midDate: last, midNote: '', next: false,
    pics: { ta: [], mid: [], out: K.pics.out },
  };
  if (simple && !Object.keys(f.days).length) { const d = t.actions.filter(a => a.side === 'buy').map(a => a.date).pop() || t.start; f.days[d] = ''; }

  let dirty = false, busy = false, stopDated = false, changed = false, logOpen = false;      // changed — הצעה אושרה או נדחתה, והמסך שמתחת צריך להתרענן
  const filled = new Set(), images = new Set();                         // הלשוניות שמולאו · תמונות שעוד מוקטנות
  const gone = () => close(false);
  const close = (tell = true) => { hide(); document.removeEventListener('paste', onPaste); document.removeEventListener('keydown', onKey); window.removeEventListener('hashchange', gone); if (from && from.isConnected) from.focus({ preventScroll: true }); if (tell && changed) onSaved(t.key); };
  const leave = () => { if (busy) return; if (!dirty) { close(); return; } mount(foot, h('b', null, 'לא נשמר. לסגור בכל זאת?'), h('button', { type: 'button', class: 'btn', onclick: () => close() }, 'לסגור בלי לשמור'), h('button', { type: 'button', class: 'btn primary', onclick: buttons }, 'להמשיך למלא')); };
  const onKey = e => { if (e.key === 'Escape' && !document.querySelector('.ex-box:popover-open')) leave(); };
  const touched = () => { dirty = true; const fresh = !filled.has(mode); filled.add(mode); if (fresh) { const b = body.querySelector('.jr-modes [aria-pressed="true"]'); if (b && !b.className) b.className = 'full'; } };

  /* ── תמונה: הדבקה, גרירה, קובץ או קישור ── */
  const addFile = file => {
    if (!file || !file.type.startsWith('image/') || !f.pics[mode]) return;
    const list = f.pics[mode];
    touched();
    const work = shrinkImage(file).then(p => { list.push({ ...p, url: URL.createObjectURL(p.blob) }); if (!busy) paint(); }).catch(e => toast(e.message || String(e))).finally(() => images.delete(work));
    images.add(work);
  };
  const addLink = l => { const list = f.pics[mode]; if (list && !list.includes(l)) { list.push(l); touched(); paint(); } };
  const onPaste = e => {
    /* קישור בתוך משפט שמודבק לשדה טקסט נשאר חלק מהטקסט */
    const pasted = ((e.clipboardData && e.clipboardData.getData('text')) || '').trim(), typing = e.target && e.target.closest && e.target.closest('textarea, input');
    const link = typing && /\s/.test(pasted) ? null : tvLink(pasted), item = [...((e.clipboardData && e.clipboardData.items) || [])].find(x => x.type.startsWith('image/'));
    if (!f.pics[mode] || (!link && (!item || (typing && pasted)))) return;
    e.preventDefault();
    if (link) addLink(link); else addFile(item.getAsFile());
  };

  /* ── שדות ── */
  const body = h('div', { class: 'body' }), foot = h('footer'), chart = h('div'), risk = h('div', { class: 'jr-risk' });
  const field = (label, hint, ...kids) => h('div', { class: 'jr-f' }, h('span', { class: 'l' }, label, hint ? h('small', null, hint) : null), kids);
  const input = (k, label, o = {}) => { const el = h('input', { type: 'text', 'aria-label': label, placeholder: o.ph, class: o.money ? 'p' : null, inputmode: o.money ? 'decimal' : null, maxlength: '4000' }); el.value = f[k]; el.addEventListener('input', () => { if (o.money) el.value = el.value.replace(/[^\d.]/g, ''); if (o.upper) el.value = el.value.toUpperCase(); f[k] = el.value; touched(); follow(); }); return el; };
  const area = (obj, k, label, ph) => { const el = h('textarea', { rows: '2', maxlength: '4000', 'aria-label': label, placeholder: ph }); el.value = obj[k]; el.addEventListener('input', () => { obj[k] = el.value; touched(); }); return el; };
  const date = (k, label, min, max) => { const el = h('input', { type: 'date', 'aria-label': label, min, max }); el.value = f[k]; el.addEventListener('change', () => { f[k] = el.value; if (k === 'stopDate') stopDated = true; touched(); if (k === 'date' && !t) { if (!stopDated) f.stopDate = f.date; f.taDate = f.midDate = f.date; f.levels.filter(l => l.line).forEach(reprice); paint(); } else follow(); }); return el; };
  const chips = (k, options) => h('div', { class: 'jr-chips' }, options.map(o => { const [v, l] = Array.isArray(o) ? o : [o, o]; return h('button', { type: 'button', 'aria-pressed': String(f[k] === v), onclick: () => { f[k] = f[k] === v ? '' : v; touched(); paint(); } }, l); }));
  const check = (k, label) => { const el = h('input', { type: 'checkbox' }); el.checked = f[k]; el.addEventListener('change', () => { f[k] = el.checked; if (k === 'noStop' && f.noStop) f.stop = ''; touched(); paint(); }); return h('label', null, el, label); };
  const select = (l, k, names, label) => { const el = h('select', { 'aria-label': label }, k === 'role' ? h('option', { value: '' }, 'בלי תפקיד') : null, Object.entries(names).map(([v, n]) => h('option', { value: v }, k === 'role' ? `ל${n}` : n))); el.value = l[k] || ''; el.addEventListener('change', () => { l[k] = el.value; touched(); follow(); }); return el; };

  /* ── ההצעות, כל אחת בלשונית ובמקום של מה שהיא ממלאה ── אחרי אישור הטרייד
     נטען מחדש, ומה שהוקלד ועוד לא נשמר נשאר. */
  const slotOf = s => {
    const e = s.shown;
    if (e.kind === 'sell') return 'out';
    if (e.entryPrice || e.entryQty) return 'price';
    if (e.entryHow || e.entryNote) return 'how';
    if (e.kind === 'buy' && (e.why || e.signal)) return 'why';
    if (e.stop && !e.levels.length) return e.kind === 'buy' || e.date <= t.start ? 'stop' : 'mid';
    if (e.planProfit) return 'plan';
    if (e.levels.length || e.images.length) return 'ta';
    return e.claim ? 'price' : 'mid';
  };
  const waiting = tab => (t && !simple ? t.suggest.filter(s => SLOT_TAB[slotOf(s)] === tab) : []);
  const refresh = async () => {
    changed = true;
    const old = t.doc, was = known(t), N = await loadJournal(), next = N.list.find(x => x.key === t.key);
    if (!next) return;
    /* תיקון של מחיר בהצעה שעוד לא אושרה נשאר */
    next.suggest.forEach(s => { const p = t.suggest.find(x => x.id === s.id); if (p) s.draft = p.draft; });
    D = N; t = next;
    const now = known(t);
    ['why', 'signal', 'how', 'howNote', 'plan', 'noStop', 'stop', 'stopDate', 'entryPrice', 'entryQty', 'reason', 'byPlan', 'lesson', 'outDate'].forEach(k => { if (f[k] === was[k]) f[k] = now[k]; });
    Object.keys(now.days).forEach(d => { if ((f.days[d] || '') === (was.days[d] || '')) f.days[d] = now.days[d]; });
    f.pics.out.push(...now.pics.out.filter(i => !was.pics.out.includes(i)));
    f.levels = reconcile(f.levels, old.levels, t.doc.levels).map(copyLevel);
    if (!f.levels.length && !t.suggest.some(x => x.shown.levels.length)) f.levels = lineRows(t);
    paint();
  };
  const again = () => refresh().catch(e => toast(`הרענון נכשל: ${e.message || e}`));
  const act = async list => { if (busy) return; busy = true; try { if (await approve(list, t, D)) await again(); } finally { busy = false; buttons(); } };
  const no = s => reject(s, () => (body.isConnected ? again() : onSaved(t.key)));
  const rows = list => list.map(s => suggestRow(s, { edit: true, act, no }));
  const here = slot => { const list = t && !simple ? t.suggest.filter(s => slotOf(s) === slot) : []; return list.length ? suggestBox(rows(list)) : null; };
  /* למעלה: כמה מחכות, ואישור של כולן. ליבה וטווח ארוך: ההצעות עצמן */
  const strip = () => {
    if (!t || !t.suggest.length) return null;
    const n = t.suggest.length, title = n === 1 ? 'הצעה אחת מחכה, מסומנת בסגול' : `${n} הצעות מחכות, מסומנות בסגול`;
    if (simple) return suggestBox(rows(t.suggest), { title, button: allButton(t.suggest, act) });
    return n > 1 || !waiting(mode).length ? suggestBox([], { title, button: allButton(t.suggest, act) }) : null;
  };

  /* המחיר והכמות בכניסה: הצעה מהקובץ עד שמאשרים או משנים. רישום בלבד */
  const priceBox = () => {
    const F = t && !t.pending && t.active ? entryFacts(t) : null;
    if (!F) return null;
    const money = (k, label) => { const el = h('input', { type: 'text', class: 'p', inputmode: 'decimal', 'aria-label': label }); el.value = f[k]; el.addEventListener('input', () => { el.value = el.value.replace(/[^\d.]/g, ''); f[k] = el.value; f.priceSet.add(k); touched(); }); return h('label', { class: 'jr-sug-f' }, label, el); };
    const fields = [money('entryPrice', 'מחיר כניסה'), money('entryQty', 'כמות')], file = ['לפי הקובץ של הברוקר, ', num(shortDay(t.start)), ': ', px(F.price), F.qty ? `, ${fq(F.qty)} מניות` : ''];
    if (t.doc.entryPrice || t.doc.entryQty) return h('div', { class: 'jr-rec' }, h('div', null, fields), h('small', null, file, '. מה שרשום כאן הוא תיעוד שלך; הרווח מחושב לפי הקובץ.'));
    const ok = h('button', { type: 'button', class: 'btn sm jr-ok', onclick: async () => {
      if (busy) return;
      const R = formEvents(t, 'price', f, D.entries);
      if (R.problems.length) { toast(R.problems.join('. ')); return; }
      busy = true; ok.disabled = true;
      try { await saveEvents(R.events); f.priceSet.clear(); toast('אושר ונשמר ביומן'); await again(); } catch (e) { ok.disabled = false; toast(`לא נשמר: ${e.message || e}`, { ms: 12000 }); }
      busy = false; buttons();
    } }, '✓ לאשר');
    return h('div', { class: 'jr-sug' }, h('div', { class: 'jr-sug-row' }, h('div', { class: 'jr-sug-t' }, fields, h('small', null, file, '. אפשר לכתוב מחיר אחר. הרווח מחושב לפי הקובץ.')), h('span', { class: 'jr-in-b' }, ok)));
  };

  const stopField = () => {
    const es = entryStop(t), inside = !!es && es.kind === 'buy';          // רשום בתוך פרטי הכניסה: התאריך הוא של הכניסה
    const when = date('stopDate', 'מתי נקבע הסטופ', null, last); when.disabled = inside;
    return field('סטופ בכניסה', es ? 'הרשום ביומן. שינוי כאן מתקן אותו' : 'המחיר שבו אני יוצא', here('stop'), h('div', { class: 'jr-stop' },
      f.noStop ? null : [input('stop', 'מחיר הסטופ', { money: true, ph: 'מחיר' }), h('label', null, 'מתי נקבע', when)], check('noStop', 'בלי סטופ')), risk);
  };
  const midStop = () => field('סטופ חדש', 'רק אם שינית אותו', here('mid'), h('div', { class: 'jr-stop' },
    input('midStop', 'מחיר הסטופ החדש', { money: true, ph: 'מחיר' }), h('label', null, 'מתי', date('midDate', 'מתי', null, f.next ? today : last)),
    t && !t.pending ? check('next', 'לקנייה הבאה, לא לטרייד הזה') : null), risk);
  const picField = (label = 'הצילום שלך מ-TradingView') => {
    const list = f.pics[mode], file = h('input', { type: 'file', accept: 'image/*', multiple: true });
    file.addEventListener('change', () => { [...file.files].forEach(addFile); });
    const drop = h('label', { class: 'jr-drop' }, 'להדביק כאן תמונה או קישור, לגרור, או ללחוץ ולבחור', file);
    drop.addEventListener('dragover', e => e.preventDefault()); drop.addEventListener('drop', e => { e.preventDefault(); [...e.dataTransfer.files].forEach(addFile); });
    return field(label, 'תמונה או קישור', drop, list.length ? h('div', { class: 'jr-pics' }, list.map((p, i) => h('span', null, p.blob ? h('img', { src: p.url, alt: 'התמונה שצורפה' }) : picture(typeof p === 'string' ? p : p.id), h('button', { type: 'button', class: 'btn sm ghost', onclick: () => { list.splice(i, 1); touched(); paint(); } }, 'הסרה')))) : null);
  };
  /* מה שתועד בניתוח, לפי תאריך, מהחדש לישן */
  const LOG = 6, logField = () => {
    const all = t ? analysisLog(t) : [];
    if (!all.length) return null;
    const list = logOpen ? all : all.slice(0, LOG);
    return field('התיעוד לפי תאריך', 'מהחדש לישן', h('ul', { class: 'jr-log' }, list.map(e => logRow(e))),
      all.length > LOG ? h('button', { type: 'button', class: 'btn sm ghost jr-more', onclick: () => { logOpen = !logOpen; paint(); } }, logOpen ? 'רק האחרונים' : `כל התיעוד · ${all.length}`) : null);
  };
  const logRow = e => {
    const added = e.levels || [], gone = e.removed || [], names = list => list.map(l => `${LEVEL_TYPES[l.type]} ${levelText(l)}`).join(', ');
    const title = e.kind === 'buy' ? (added.length ? `ניתוח הכניסה: ${added.length === 1 ? 'קו אחד' : `${added.length} קווים`}` : 'ניתוח הכניסה')
      : added.length && gone.length ? `שיניתי קווים: ${names(added)} במקום ${names(gone)}` : added.length ? `הוספתי: ${names(added)}` : gone.length ? `הורדתי: ${names(gone)}` : 'עדכון ניתוח';
    const unpic = async id => { const R = formEvents(t, 'unpic', { event: e, image: id }, D.entries); try { if (R.events.length) await saveEvents(R.events); await voidEvents(R.voids); await again(); } catch (err) { toast(`לא נשמר: ${err.message || err}`, { ms: 12000 }); } };
    return h('li', null, num(shortDay(e.date)), h('div', null, h('b', null, title),
      inlineNote({ t, mode: 'row', value: e.why || '', fields: why => ({ row: { event: e, kind: e.kind, date: e.date }, why }), entries: D.entries, onChange: again, add: '✎', label: `הערה על העדכון מ-${day(e.date)}` }),
      (e.images || []).length ? h('div', { class: 'jr-pics' }, e.images.map(id => h('span', null, picture(id), h('button', { type: 'button', class: 'btn sm ghost', onclick: () => unpic(id) }, 'הסרה')))) : null),
      e.kind === 'note' ? removeBtn([e], t.accounts, again, '✕', `מחיקת העדכון מ-${day(e.date)}`) : h('span'));
  };
  /* הצורה של הרמה, כמו ב-TradingView: מחיר, אזור או קו משופע */
  const startDay = () => (t && t.doc.entry ? t.doc.entry.date : t ? t.start : f.date);
  const reprice = l => { const v = isLine(l) ? linePrice(l.line, bars.map(b => b.date), startDay()) : null; l.price = v > 0 ? str(v) : ''; };
  const shapeRow = (l, onEntry) => {
    /* לקו אין מחיר להקליד: רק ערכו, מחושב */
    const tell = () => { if (onEntry) onEntry.textContent = l.price ? `${usd(Number(l.price), { digits: 2 })} ${startDay() < l.line.map(o => o.date).sort()[0] ? 'בתחילת הקו' : 'בכניסה'}` : 'שתי נקודות'; };
    tell();
    const kind = l.line ? 'line' : l.to !== undefined ? 'zone' : '', el = h('select', { 'aria-label': 'צורה' }, [['', 'קו אופקי'], ['zone', 'אזור'], ['line', 'קו משופע']].map(([v, n]) => h('option', { value: v }, n)));
    el.value = kind;
    el.addEventListener('change', () => { delete l.line; delete l.to; delete l.from; if (el.value === 'zone') l.to = ''; if (el.value === 'line') l.line = [{ date: '', price: '' }, { date: '', price: '' }]; touched(); paint(); });
    const money = (o, k, label) => { const i = h('input', { type: 'text', class: 'p', inputmode: 'decimal', placeholder: 'מחיר', 'aria-label': label }); i.value = o[k] ? str(o[k]) : ''; i.addEventListener('input', () => { i.value = i.value.replace(/[^\d.]/g, ''); o[k] = i.value; done(); }); return i; };
    const when = (o, label) => { const i = h('input', { type: 'date', max: today, 'aria-label': label }); i.value = o.date; i.addEventListener('change', () => { o.date = i.value; done(); }); return i; };
    const done = () => { if (l.line) { reprice(l); tell(); } touched(); follow(); };
    return h('div', { class: 'jr-shape' }, el, kind === 'zone' ? ['עד', money(l, 'to', 'הקצה השני של האזור')] : kind === 'line' ? l.line.map((o, i) => h('span', null, i ? 'דרך' : 'מ-', when(o, `נקודה ${i + 1}, תאריך`), money(o, 'price', `נקודה ${i + 1}, מחיר`))) : null);
  };
  /* שורה לכל קו. "עוד": צורה (אזור, קו משופע) והערה */
  const linesField = () => field('הקווים עכשיו', 'שורה לכל קו. "עוד": אזור, קו משופע, הערה', here('ta'), f.levels.map((l, i) => {
    const p = h('input', { type: 'text', class: 'p', inputmode: 'decimal', placeholder: 'מחיר', 'aria-label': 'מחיר הקו' }); p.value = l.price; const onEntry = l.line ? h('span', { class: 'jr-on' }) : null;
    p.addEventListener('input', () => { p.value = p.value.replace(/[^\d.]/g, ''); l.price = p.value; touched(); follow(); });
    const shape = shapeRow(l, onEntry), note = levelNote(l, touched);
    return h('div', { class: 'jr-lv' }, select(l, 'type', LEVEL_TYPES, 'סוג הקו'), onEntry || p, select(l, 'role', LEVEL_ROLES, 'למה הוא משמש'),
      h('button', { type: 'button', class: 'btn sm ghost', 'aria-expanded': String(!!l.open), onclick: () => { l.open = !l.open; paint(); } }, l.open ? 'פחות ▴' : 'עוד ▾'),
      h('button', { type: 'button', class: 'btn sm ghost', 'aria-label': 'להוריד את הקו', onclick: () => { f.levels.splice(i, 1); touched(); paint(); } }, '×'),
      l.open ? [shape, note] : l.note || l.to !== undefined ? h('small', { class: 'jr-nt' }, [l.to ? `אזור עד ${l.to}` : '', l.note].filter(Boolean).join('. ')) : null);
  }), h('button', { type: 'button', class: 'btn sm ghost jr-more', onclick: () => { f.levels.push({ type: 'resistance', price: '', role: '' }); paint(); } }, '+ עוד קו'));
  /* כפתור מוסיף לטקסט, ולא מחליף אותו */
  const planField = () => field('מה אעשה כשארוויח', 'כפתור מוסיף לטקסט', here('plan'), h('div', { class: 'jr-chips' }, PLANS.map(p => h('button', { type: 'button', onclick: () => { if (!f.plan.includes(p)) { f.plan = [f.plan.trim(), p].filter(Boolean).join('. '); touched(); paint(); } } }, `+ ${p}`))), area(f, 'plan', 'מה אעשה כשארוויח', 'או במילים שלך'));

  /* מה הסטופ אומר בכסף, והגרף, תוך כדי הקלדה */
  function follow() {
    const mid = mode === 'mid', p = Number(mid ? f.midStop : f.stop), q = t && !t.pending ? t.qty : Number(f.qty), c = t && !t.pending ? t.avgBuy : Number(f.px), prev = t && t.stop && t.stop.stop.price;
    mount(risk, mode === 'in' && f.noStop ? 'נרשם שנכנסת בלי סטופ.' : mid && f.next ? 'הסטופ יחכה לקנייה הבאה, ואז תוכל לחבר אותו בלחיצה.'
      : p > 0 && q > 0 && c > 0 ? (p < c ? ['אם הסטופ ייתפס: הפסד של ', num(usd((c - p) * q, { digits: 0 }), 'down'), ' מול מחיר הקנייה, שהם ', num(pct((1 - p / c) * 100, { sign: false })), '.'] : ['הסטופ מעל מחיר הקנייה. אם ייתפס, יישאר רווח של ', num(usd((p - c) * q, { digits: 0 }), 'up'), '.'])
        : prev ? ['הסטופ האחרון שרשום: ', px(prev), ' מ-', day(t.stop.date), '.'] : '');
    if (!bars.length || !t.actions.length) return;
    const stops = t.stops.filter(e => e.stop.price).map(e => ({ date: e.date, price: e.stop.price }));
    const at = mid ? f.midDate : f.stopDate;
    if (p > 0 && mid && !f.next && at) stops.push({ date: at, price: p });
    mount(chart, tradeChart(t, bars, { lite: true, stops: stops.sort((a, b) => a.date.localeCompare(b.date)), levels: [...f.levels, ...t.suggest.flatMap(s => s.shown.levels)].map(l => ({ ...l, price: Number(l.price) })) }));
  }

  function paint() {
    const y = body.scrollTop;
    const enabled = k => (k === 'in' ? true : k === 'ta' ? true : k === 'mid' ? !!t : sold || waiting('out').length > 0);
    const claimFields = () => h('div', { class: 'jr-two' }, field('כמות', null, input('qty', 'כמות', { money: true })), field('מחיר קנייה', null, input('px', 'מחיר קנייה', { money: true })));
    mount(body,
      !t ? [h('div', { class: 'jr-three' }, field('נייר', null, input('symbol', 'סימול', { upper: true, ph: 'NVDA' })), field('כמות', null, input('qty', 'כמות', { money: true })), field('מחיר קנייה', null, input('px', 'מחיר קנייה', { money: true }))),
        h('div', { class: 'jr-two' }, field('תיק', null, chips('account', ACCOUNTS)), field('מתי', null, date('date', 'תאריך הקנייה', null, today))),
        h('p', { class: 'small muted' }, 'לטרייד שעוד לא הגיע בקובץ מהברוקר. הכמות והמחיר כאן הם רישום שלך בלבד, והרווח יחושב מהקובץ.')]
        : h('div', { class: 'jr-facts' }, symLogo(t.symbol), h('span', null, h('b', null, t.symbol), h('small', null, `${t.portfolios.join(', ')}, ${t.open ? 'פתוח מ-' : ''}${day(t.start)}${t.open ? '' : ` עד ${day(t.end)}`}${t.pending ? ', נרשם ביד' : ''}`))),
      simple ? null : h('div', { class: 'seg jr-modes' }, TABS.map(([k, l]) => h('button', { type: 'button', 'aria-pressed': String(mode === k), disabled: enabled(k) ? null : true, class: waiting(k).length ? 'sug' : filled.has(k) ? 'full' : null, title: waiting(k).length ? 'יש כאן הצעה' : filled.has(k) ? 'מולא כאן, עוד לא נשמר' : null, onclick: () => { mode = k; paint(); } }, l))),
      strip(),
      mode === 'why' ? Object.keys(f.days).map(d => field(`למה קניתי ב-${day(d)}`, null, area(f.days, d, `למה קניתי ב-${day(d)}`, 'במשפט אחד'))) : null,
      mode === 'ta' ? [bars.length && t.actions.length ? chart : null, linesField(),
        field('עדכון', 'מה ראית. נרשם עם תאריך', area(f, 'taNote', 'עדכון ניתוח', 'למשל: הקו שנפרץ הפך לתמיכה'), h('div', { class: 'jr-stop' }, h('label', null, 'תאריך', date('taDate', 'תאריך העדכון', t && !t.pending ? t.start : null, last)))),
        picField('צילום לעדכון'), logField()] : null,
      mode === 'in' ? [here('price'), t && !t.pending && waiting('in').some(x => slotOf(x) === 'price') && !t.doc.entryPrice ? null : priceBox(), t && t.pending && t.doc.entry ? claimFields() : null,
        field('פעולת הכניסה', 'איך נכנסתי בפועל', here('how'), chips('how', HOW), area(f, 'howNote', 'איך נכנסתי בפועל', 'למשל: קניתי מעל הקו, אחרי שהנר נסגר')),
        field('למה נכנסתי', 'סימן ומשפט', here('why'), chips('signal', SIGNALS), area(f, 'why', 'למה נכנסתי', 'מה ראית בגרף? משפט אחד מספיק')), stopField(), planField()] : null,
      mode === 'mid' ? [bars.length && t.actions.length ? chart : null, simple ? null : midStop(), field('מה קרה', 'למה שינית, או מה חשוב לזכור', area(f, 'midNote', 'מה קרה', 'למשל: תמיכה חדשה')), picField()] : null,
      mode === 'out' ? [here('out'), field('למה יצאתי', null, chips('reason', EXITS)), field('לפי התוכנית?', null, chips('byPlan', Object.entries(BY_PLAN))), field('מה למדתי', null, area(f, 'lesson', 'מה למדתי', 'משפט אחד')), field('מתי יצאתי', null, h('div', null, date('outDate', 'מתי יצאתי', t.start, last))), picField()] : null);
    follow(); body.scrollTop = y;
  }

  async function save() {
    if (busy) return;
    /* בדיקה לפני שמעלים תמונה. תמונה שעוד לא הועלתה מיוצגת בקישור זמני */
    busy = true; buttons();
    await Promise.all(images);
    const modes = filled.size ? [...filled] : [mode], list = (t ? modes : ['ta']).flatMap(m => f.pics[m] || []), idOf = p => (typeof p === 'string' ? p : p.id || 'img_new');
    const build = () => formTabs(t, modes, { ...f, entryPrice: f.priceSet.has('entryPrice') ? f.entryPrice : undefined, entryQty: f.priceSet.has('entryQty') ? f.entryQty : undefined, stopShown: known(t).stop, stopOf: entryStop(t) && entryStop(t).id }, D.entries, m => (f.pics[m] || []).map(idOf)), draft = build();
    if (draft.problems.length) { busy = false; buttons(); paint(); toast(draft.problems.join('. ')); return; }
    try {
      for (const p of list) if (typeof p !== 'string' && !p.id) p.id = await putImage(p.blob, p);     // נשמר גם אם הכתיבה תיכשל, ולא יועלה שוב
      const R = build();
      if (R.events.length) await saveEvents(R.events);
      await voidEvents(R.voids);
    } catch (e) { busy = false; buttons(); toast(`לא נשמר: ${e.message || e}`, { ms: 12000 }); return; }
    list.forEach(p => { if (p.url) URL.revokeObjectURL(p.url); });
    close(false); toast('נשמר ביומן');
    onSaved(t ? t.key : `p|${f.symbol.trim().toUpperCase()}|${accountGroup(f.account, D.accounts)[0]}`);
  }
  function buttons() { mount(foot, h('button', { type: 'button', class: 'btn primary', disabled: busy ? true : null, onclick: save }, busy ? 'שומר…' : 'שמירה'), h('small', null, t && t.suggest.length ? 'הצעה בסגול נשמרת רק כשמאשרים אותה' : 'כל הלשוניות נשמרות יחד, ואפשר להשלים אחר כך')); }

  const shut = h('button', { type: 'button', class: 'btn sm', onclick: leave }, 'סגירה'), title = t ? `תיעוד: ${t.symbol}` : 'טרייד חדש';
  const hide = showSheet(root, h('div', { class: 'drawer-backdrop', onclick: leave }), h('aside', { class: 'drawer jr-form', role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, h('header', null, h('h2', null, title), shut), body, foot), leave);
  document.addEventListener('paste', onPaste); document.addEventListener('keydown', onKey); window.addEventListener('hashchange', gone);
  buttons(); paint(); shut.focus({ preventScroll: true });
}
