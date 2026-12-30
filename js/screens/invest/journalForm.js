/* ================================================================
   JOURNAL FORM — הטופס היחיד של יומן המסחר, אותו טופס מכל מקום: כניסה,
   שינוי סטופ, יציאה והערה. ליבה, טווח ארוך וקריפטו: רק סיבה לכל קנייה.
   שמירה חלקית מותרת. מה נשמר ואיך: engines/journalView.js, formEvents.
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
import { formAll } from '../../engines/journalView.js';
import { barsOf, saveEvents, voidEvents, tvLink, picture, loadJournal } from './journalData.js';
import { symLogo } from './journalParts.js';
import { suggestRow, levelNote, suggestBox, allButton, approve, reject } from './journalSuggest.js';

const HOW = ['בזמן הפריצה', 'בבדיקה חוזרת', 'על התמיכה', 'אחרי שהמחיר ברח', 'פקודה שחיכתה'];
const SIGNALS = ['פריצה', 'ממוצע 150', 'אחר', 'בלי סימן ברור'], PLANS = ['להעלות סטופ אחרי 10%', 'לממש חלק ב-10%', 'להחזיק עד הסטופ'], EXITS = ['הסטופ נתפס', 'מימוש רווח', 'הסיבה לכניסה כבר לא נכונה', 'החלטה ברגע'];
export const ACCOUNTS = ['איביאי-יועד', 'איביאי-דר', 'IBKR-יועד'], px = v => num(usd(v, { digits: 2 })), str = v => (v === null || v === undefined ? '' : String(Number(Number(v).toFixed(4))));

const copyLevel = l => ({ ...l, price: l.price ? str(l.price) : '', ...(l.line ? { line: l.line.map(p => ({ ...p })) } : {}) });
/* t — שורה מ-journalView, או null לטרייד חדש · D — מ-loadJournal · onSaved(key) */
export function openForm(t, D, onSaved, startMode = null) {
  const today = todayIso(), doc = t && t.doc, simple = !!t && !t.active, bars = t && !t.pending ? barsOf(D, t.symbol) : [], root = document.getElementById('drawer-root'), from = document.activeElement;
  let mode = startMode || (simple ? 'why' : !t || t.pending || !doc.entry || t.missing.some(k => k !== 'stop') ? 'in' : t.open ? 'stop' : 'out');
  const last = t ? (t.open ? today : t.end) : today, claim = (t && t.pending && doc.entry && doc.entry.claim) || {};
  /* מה שהיומן יודע על הטרייד. ריענון אחרי אישור הצעה מעדכן רק שדה שלא נגעו בו */
  const known = t => {
    const doc = t && t.doc, old = doc && doc.exit;
    return {
      signal: doc ? doc.signal : '', how: doc ? doc.how : '', howNote: doc ? doc.howNote : '', why: doc ? doc.why : '', plan: doc ? doc.plan : '', noStop: !!(doc && doc.entry && doc.entry.stop && doc.entry.stop.state === 'none'),
      reason: old ? old.exitReason || '' : '', byPlan: old ? old.byPlan || '' : '', lesson: old ? old.lesson || '' : '', outDate: old ? old.date : last,
      pics: { in: [...((doc && doc.entry && doc.entry.images) || [])], out: [...((old && old.images) || [])] },
      days: Object.fromEntries((simple && t.actions.length ? [...new Set([...t.days, ...t.events.filter(e => e.kind === 'buy').map(e => e.date)])].sort() : simple ? [t.start] : []).map(d => [d, (t.events.find(e => e.kind === 'buy' && e.date === d) || {}).why || ''])),
    };
  };
  const K = known(t), f = {
    symbol: '', account: ACCOUNTS[0], date: today, noteDate: last, qty: str(claim.qty), px: str(claim.price), ...K,
    levels: doc && doc.entry && (doc.entry.levels || []).length ? doc.entry.levels.map(copyLevel) : t && t.suggest.some(s => s.shown.levels.length) ? [] : [{ type: 'support', price: '', role: '' }],
    stop: '', stopDate: t && !t.stops.length && (!t.pending || t.qty) ? t.start : last, stopWhy: '', next: false, note: '',
    /* לכל לשונית התמונות שלה: של הכניסה ושל היציאה נשמרות באירוע שלהן */
    pics: { ...K.pics, stop: [], note: [] },
  };
  if (simple && !Object.keys(f.days).length) { const d = t.actions.filter(a => a.side === 'buy').map(a => a.date).pop() || t.start; f.days[d] = ''; }

  let dirty = false, busy = false, stopDated = false, changed = false;      // changed — הצעה אושרה או נדחתה, והמסך שמתחת צריך להתרענן
  const filled = new Set(), images = new Set();                         // הלשוניות שמולאו · תמונות שעוד מוקטנות
  const gone = () => close(false);
  const close = (tell = true) => { hide(); document.removeEventListener('paste', onPaste); document.removeEventListener('keydown', onKey); window.removeEventListener('hashchange', gone); if (from && from.isConnected) from.focus({ preventScroll: true }); if (tell && changed) onSaved(t.key); };
  const leave = () => { if (busy) return; if (!dirty) { close(); return; } mount(foot, h('b', null, 'לא נשמר. לסגור בכל זאת?'), h('button', { type: 'button', class: 'btn', onclick: () => close() }, 'לסגור בלי לשמור'), h('button', { type: 'button', class: 'btn primary', onclick: buttons }, 'להמשיך למלא')); };
  const onKey = e => { if (e.key === 'Escape' && !document.querySelector('.ex-box:popover-open')) leave(); };
  const touched = () => { dirty = true; filled.add(mode); };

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
  const date = (k, label, min, max) => { const el = h('input', { type: 'date', 'aria-label': label, min, max }); el.value = f[k]; el.addEventListener('change', () => { f[k] = el.value; if (k === 'stopDate') stopDated = true; touched(); if (k === 'date' && !t) { if (!stopDated) f.stopDate = f.date; f.levels.filter(l => l.line).forEach(reprice); paint(); } else follow(); }); return el; };
  const chips = (k, options) => h('div', { class: 'jr-chips' }, options.map(o => { const [v, l] = Array.isArray(o) ? o : [o, o]; return h('button', { type: 'button', 'aria-pressed': String(f[k] === v), onclick: () => { f[k] = f[k] === v ? '' : v; touched(); paint(); } }, l); }));
  const check = (k, label) => { const el = h('input', { type: 'checkbox' }); el.checked = f[k]; el.addEventListener('change', () => { f[k] = el.checked; if (k === 'noStop' && f.noStop) f.stop = ''; touched(); paint(); }); return h('label', null, el, label); };
  const select = (l, k, names, label) => { const el = h('select', { 'aria-label': label }, k === 'role' ? h('option', { value: '' }, 'בלי תפקיד') : null, Object.entries(names).map(([v, n]) => h('option', { value: v }, k === 'role' ? `ל${n}` : n))); el.value = l[k] || ''; el.addEventListener('change', () => { l[k] = el.value; touched(); follow(); }); return el; };

  /* ── ההצעות מהצילומים, כל אחת במקום שלה בטופס ── אחרי אישור הטרייד נטען מחדש,
     ומה שהוקלד ועוד לא נשמר נשאר. */
  const isStop = s => !!s.shown.stop && !s.shown.levels.length, isLevel = s => s.shown.levels.length > 0;
  const inPlace = s => (mode === 'in' && (isStop(s) || isLevel(s))) || (mode === 'stop' && isStop(s));
  const refresh = async () => {
    changed = true;
    const old = t.doc, was = known(t), N = await loadJournal(), next = N.list.find(x => x.key === t.key);
    if (!next) return;
    /* תיקון של מחיר בהצעה שעוד לא אושרה נשאר */
    next.suggest.forEach(s => { const p = t.suggest.find(x => x.id === s.id); if (p) s.draft = p.draft; });
    D = N; t = next;
    const now = known(t), had = (old.entry && old.entry.levels) || [];
    ['why', 'signal', 'how', 'howNote', 'plan', 'noStop', 'reason', 'byPlan', 'lesson', 'outDate'].forEach(k => { if (f[k] === was[k]) f[k] = now[k]; });
    Object.keys(now.days).forEach(d => { if ((f.days[d] || '') === (was.days[d] || '')) f.days[d] = now.days[d]; });
    ['in', 'out'].forEach(k => f.pics[k].push(...now.pics[k].filter(i => !was.pics[k].includes(i))));
    f.levels = reconcile(f.levels, had, (t.doc.entry && t.doc.entry.levels) || []).map(copyLevel);
    paint();
  };
  const again = () => refresh().catch(e => toast(`הרענון נכשל: ${e.message || e}`));
  const act = async list => { if (busy) return; busy = true; try { if (await approve(list, t, D)) await again(); } finally { busy = false; buttons(); } };
  const no = s => reject(s, () => (body.isConnected ? again() : onSaved(t.key)));
  const rows = list => list.map(s => suggestRow(s, { edit: true, act, no }));
  const here = test => { const list = t ? t.suggest.filter(s => inPlace(s) && test(s)) : []; return list.length ? suggestBox(rows(list)) : null; };
  const strip = () => { if (!t || !t.suggest.length) return null; const n = t.suggest.length; return suggestBox(rows(t.suggest.filter(s => !inPlace(s))), { title: n === 1 ? 'הצעה אחת מהצילומים, מסומנת בסגול' : `${n} הצעות מהצילומים, מסומנות בסגול`, button: allButton(t.suggest, act) }); };

  const stopField = () => field('סטופ', 'המחיר שבו אני יוצא', here(isStop), h('div', { class: 'jr-stop' },
    mode === 'in' && f.noStop ? null : [input('stop', 'מחיר הסטופ', { money: true, ph: 'מחיר' }), h('label', null, 'מתי נקבע', date('stopDate', 'מתי נקבע הסטופ', null, mode === 'stop' && f.next ? today : last))],
    mode === 'in' ? check('noStop', 'בלי סטופ') : t && !t.pending ? check('next', 'לקנייה הבאה, לא לטרייד הזה') : null), risk);
  const picField = () => {
    const list = f.pics[mode], file = h('input', { type: 'file', accept: 'image/*', multiple: true });
    file.addEventListener('change', () => { [...file.files].forEach(addFile); });
    const drop = h('label', { class: 'jr-drop' }, 'להדביק כאן תמונה או קישור, לגרור, או ללחוץ ולבחור', file);
    drop.addEventListener('dragover', e => e.preventDefault()); drop.addEventListener('drop', e => { e.preventDefault(); [...e.dataTransfer.files].forEach(addFile); });
    return field('הצילום שלך מ-TradingView', 'תמונה או קישור', drop, list.length ? h('div', { class: 'jr-pics' }, list.map((p, i) => h('span', null, p.blob ? h('img', { src: p.url, alt: 'התמונה שצורפה' }) : picture(typeof p === 'string' ? p : p.id), h('button', { type: 'button', class: 'btn sm ghost', onclick: () => { list.splice(i, 1); touched(); paint(); } }, 'הסרה')))) : null);
  };
  /* הצורה של הרמה, כמו ב-TradingView: מחיר, אזור או קו משופע */
  const startDay = () => (doc && doc.entry ? doc.entry.date : t ? t.start : f.date);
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
  const levelsField = () => field('תמיכות והתנגדויות', 'שעליהן בנית', here(isLevel), f.levels.map((l, i) => {
    const p = h('input', { type: 'text', class: 'p', inputmode: 'decimal', placeholder: 'מחיר', 'aria-label': 'מחיר הרמה' }); p.value = l.price; const onEntry = l.line ? h('span', { class: 'jr-on' }) : null;
    p.addEventListener('input', () => { p.value = p.value.replace(/[^\d.]/g, ''); l.price = p.value; touched(); follow(); });
    return h('div', { class: 'jr-lv' }, select(l, 'type', LEVEL_TYPES, 'סוג הרמה'), onEntry || p, select(l, 'role', LEVEL_ROLES, 'למה היא משמשת'), h('button', { type: 'button', class: 'btn sm ghost', 'aria-label': 'להוריד את הרמה', onclick: () => { f.levels.splice(i, 1); touched(); paint(); } }, '×'), shapeRow(l, onEntry), levelNote(l, touched));
  }), h('button', { type: 'button', class: 'btn sm ghost jr-more', onclick: () => { f.levels.push({ type: 'resistance', price: '', role: 'target' }); paint(); } }, '+ עוד רמה'));

  /* מה הסטופ אומר בכסף, והגרף, תוך כדי הקלדה */
  function follow() {
    const p = Number(f.stop), q = t && !t.pending ? t.qty : Number(f.qty), c = t && !t.pending ? t.avgBuy : Number(f.px), prev = t && t.stop && t.stop.stop.price;
    mount(risk, mode === 'in' && f.noStop ? 'נרשם שנכנסת בלי סטופ.' : mode === 'stop' && f.next ? 'הסטופ יחכה לקנייה הבאה, ואז תוכל לחבר אותו בלחיצה.'
      : p > 0 && q > 0 && c > 0 ? (p < c ? ['אם הסטופ ייתפס: הפסד של ', num(usd((c - p) * q, { digits: 0 }), 'down'), ' מול מחיר הקנייה, שהם ', num(pct((1 - p / c) * 100, { sign: false })), '.'] : ['הסטופ מעל מחיר הקנייה. אם ייתפס, יישאר רווח של ', num(usd((p - c) * q, { digits: 0 }), 'up'), '.'])
        : prev ? ['הסטופ האחרון שרשום: ', px(prev), ' מ-', day(t.stop.date), '.'] : '');
    if (!bars.length || !t.actions.length) return;
    const stops = t.stops.filter(e => e.stop.price).map(e => ({ date: e.date, price: e.stop.price }));
    if (p > 0 && ['in', 'stop'].includes(mode) && !(mode === 'in' && f.noStop) && !(mode === 'stop' && f.next) && f.stopDate) stops.push({ date: f.stopDate, price: p });
    mount(chart, tradeChart(t, bars, { lite: true, stops: stops.sort((a, b) => a.date.localeCompare(b.date)), levels: [...f.levels, ...t.suggest.flatMap(s => s.shown.levels)].map(l => ({ ...l, price: Number(l.price) })) }));
  }

  function paint() {
    const y = body.scrollTop;
    mount(body,
      !t ? [h('div', { class: 'jr-three' }, field('נייר', null, input('symbol', 'סימול', { upper: true, ph: 'NVDA' })), field('כמות', null, input('qty', 'כמות', { money: true })), field('מחיר קנייה', null, input('px', 'מחיר קנייה', { money: true }))),
        h('div', { class: 'jr-two' }, field('תיק', null, chips('account', ACCOUNTS)), field('מתי', null, date('date', 'תאריך הקנייה', null, today))),
        h('p', { class: 'small muted' }, 'לטרייד שעוד לא הגיע בקובץ מהברוקר. הכמות והמחיר כאן הם רישום שלך בלבד, והרווח יחושב מהקובץ.')]
        : h('div', { class: 'jr-facts' }, symLogo(t.symbol), h('span', null, h('b', null, t.qty ? [num(fq(t.qty)), ' מניות'] : t.symbol, t.avgBuy ? [' ב-', px(t.avgBuy)] : null), h('small', null, `${t.portfolios.join(', ')}, ${day(t.start)}, ${t.pending ? 'נרשם ביד' : 'מהקובץ של הברוקר'}`))),
      t && t.pending && mode === 'in' && t.doc.entry ? h('div', { class: 'jr-two' }, field('כמות', null, input('qty', 'כמות', { money: true })), field('מחיר קנייה', null, input('px', 'מחיר קנייה', { money: true }))) : null,
      strip(),
      t && !simple ? h('div', { class: 'seg jr-modes' }, [['in', 'כניסה'], ['stop', 'שינוי סטופ'], t.pending ? null : ['out', 'יציאה'], ['note', 'הערה']].filter(Boolean).map(([k, l]) => h('button', { type: 'button', 'aria-pressed': String(mode === k), onclick: () => { mode = k; paint(); } }, l))) : null,
      !t || t.pending || simple || !bars.length ? null : chart,
      mode === 'why' ? Object.keys(f.days).map(d => field(`למה קניתי ב-${day(d)}`, null, area(f.days, d, `למה קניתי ב-${day(d)}`, 'במשפט אחד'))) : null,
      mode === 'in' ? [field('למה נכנסתי', null, chips('signal', SIGNALS), area(f, 'why', 'למה נכנסתי', 'מה ראית בגרף? משפט אחד מספיק')), levelsField(),
        field('פעולת הכניסה', 'איך נכנסתי בפועל', chips('how', HOW), area(f, 'howNote', 'איך נכנסתי בפועל', 'למשל: קניתי מעל הקו, אחרי שהנר נסגר')), stopField(),
        field('מה אעשה כשארוויח', null, chips('plan', PLANS), area(f, 'plan', 'מה אעשה כשארוויח', 'או במילים שלך')), picField()] : null,
      mode === 'stop' ? [stopField(), field('למה', null, area(f, 'stopWhy', 'למה שינית את הסטופ', 'למשל: תמיכה חדשה')), picField()] : null,
      mode === 'out' ? [field('למה יצאתי', null, chips('reason', EXITS)), field('לפי התוכנית?', null, chips('byPlan', Object.entries(BY_PLAN))), field('מה למדתי', null, area(f, 'lesson', 'מה למדתי', 'משפט אחד')), field('מתי יצאתי', null, h('div', null, date('outDate', 'מתי יצאתי', t.start, last))), picField()] : null,
      mode === 'note' ? [field('הערה', null, area(f, 'note', 'הערה', 'מה חשוב לזכור?')), field('על איזה יום', null, h('div', null, date('noteDate', 'היום של ההערה', t.start, last))), picField()] : null);
    follow(); body.scrollTop = y;
  }

  async function save() {
    if (busy) return;
    /* בדיקה לפני שמעלים תמונה. תמונה שעוד לא הועלתה מיוצגת בקישור זמני */
    busy = true; buttons();
    await Promise.all(images);
    const modes = filled.size ? [...filled] : [mode], list = modes.flatMap(m => f.pics[m] || []), idOf = p => (typeof p === 'string' ? p : p.id || 'img_new');
    const build = () => formAll(t, modes, f, D.entries, m => (f.pics[m] || []).map(idOf)), draft = build();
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
  function buttons() { mount(foot, h('button', { type: 'button', class: 'btn primary', disabled: busy ? true : null, onclick: save }, busy ? 'שומר…' : 'שמירה'), h('small', null, t && t.suggest.length ? 'הצעה בסגול נשמרת רק כשמאשרים אותה' : 'אפשר לשמור גם חלק ולהשלים אחר כך')); }

  const shut = h('button', { type: 'button', class: 'btn sm', onclick: leave }, 'סגירה'), title = t ? `תיעוד: ${t.symbol}` : 'טרייד חדש';
  const hide = showSheet(root, h('div', { class: 'drawer-backdrop', onclick: leave }), h('aside', { class: 'drawer jr-form', role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, h('header', null, h('h2', null, title), shut), body, foot), leave);
  document.addEventListener('paste', onPaste); document.addEventListener('keydown', onKey); window.addEventListener('hashchange', gone);
  buttons(); paint(); shut.focus({ preventScroll: true });
}
