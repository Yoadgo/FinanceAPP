/* ================================================================
   JOURNAL VIEW — מה שמסך יומן המסחר מציג, ומה שהטופס שומר. טהור.
   מעל journalTrades.js; שום מספר לא מחושב כאן מחדש.

   journalView — שורה לכל טרייד, ולכל תכנון שמחכה לקנייה (pending), עם
     התיעוד מאוחד: doc = { entry, why, signal, plan, levels, notes, images, exit }
   formEvents  — מה שמולא בטופס → האירועים לשמירה. הטופס עובד במחירים של
     היום, והאירוע נשמר במחיר של היום שלו (פיצולים, מלכודת 34).
   אירוע שנשמר לא נערך: שינוי הוא אירוע fix עם הנוסח המלא, כולל links ו-claim.
   ================================================================ */
import { currentEvents, normalizeEvent, missingFields, addDays, factor, accountGroup, skipOf, journalSettings } from './journalTrades.js';
import { groupOf, GROUPS } from './strategy.js';
import { addLevel, covers, scaleLevel, sameLine } from './levels.js';

export const MISSING = { why: 'סיבה', level: 'רמה', stop: 'סטופ', image: 'תמונה' };
const day = v => String(v || '').slice(0, 10), portOf = r => String(r.Portfolio || '').trim(), symOf = r => String(r.Symbol || '').trim().toUpperCase();
const labelOf = id => GROUPS.find(g => g.id === id).label;

const near = (a, b) => Math.abs(a - b) < 0.005, str = v => String(Number(Number(v).toFixed(4)));
const levelKey = l => `${l.type}|${l.role || ''}|${l.price}|${l.to || ''}|${l.line ? JSON.stringify(l.line) : ''}`, shaped = l => !!l.line || l.to !== undefined;
/* הקווים אחרי כל העדכונים, לפי הסדר: עדכון יכול להוריד קו (removed) ולהוסיף
   אחר. קו שהורד נשאר באירוע שבו נרשם, ולכן בתיעוד. */
function linesOf(events) {
  let list = [];
  events.forEach(e => {
    (e.removed || []).forEach(r => { list = list.filter(l => !(sameLine(l, r) || (!shaped(l) && shaped(r) && l.type === r.type && (l.role || '') === (r.role || '') && near(l.price, r.price)))); });
    list.push(...(e.levels || []));
  });
  return list;
}
/* התיעוד מאוחד מכל האירועים. entry — אירוע הכניסה, שאותו הטופס משלים. adds — ימי
   הגדלה: מה שנכתב עליהם אינו הכניסה. */
export function docOf(events, adds = []) {
  const entry = events.find(e => e.kind === 'buy' && !adds.includes(e.date)) || null, sells = events.filter(e => e.kind === 'sell'), seen = new Set(), pics = e => (e.images || []).length > 0;
  const exit = sells.filter(e => e.exitReason || e.byPlan || e.lesson).pop() || sells.filter(pics).pop() || null;
  const levels = linesOf(events).filter((l, i, all) => { const k = levelKey(l); return !seen.has(k) && seen.add(k) && (shaped(l) || !all.some(x => shaped(x) && x.type === l.type && (x.role || '') === (l.role || '') && near(x.price, l.price))); });
  const recorded = k => { const e = events.filter(x => x.kind === 'buy' && x[k] && !adds.includes(x.date)).pop(); return e ? e[k] : null; };
  return {
    entry, exit, levels, entryPrice: recorded('entryPrice'), entryQty: recorded('entryQty'), why: entry ? entry.why || '' : '', signal: (entry && entry.signal) || '', how: (entry && entry.entryHow) || '', howNote: (entry && entry.entryNote) || '', plan: (entry && entry.planProfit) || '',
    notes: events.filter(e => (e.why || e.signal || e.planProfit || e.entryHow || e.entryNote || (e.kind === 'note' && pics(e))) && e !== entry && e !== exit && !(e.kind === 'stop' && e.stop)), images: [...new Set(events.flatMap(e => e.images || []))],
  };
}

/* J — הפלט של journalTrades · rows — שורות המנוע · prices — { SYM: { price, asOf } }
   from — מאיזה יום תיעוד חסר נספר · map — שיוך לאסטרטגיה */
export function journalView(J, { rows, prices = {}, from, map = null }) {
  /* תיקון ופיצול מחזירים עותק של האירוע, ולכן ההשוואה לפי מזהה */
  const bySym = {}, claimsOf = (events, open) => J.claims.filter(c => events.some(e => e.id === c.event.id) && (!open || c.status !== 'matched'));
  rows.forEach(r => { if (r.subCategory === 'BUY_STOCK' || r.subCategory === 'TRANSFER_IN') (bySym[symOf(r)] = bySym[symOf(r)] || []).push(r); });
  const list = J.trades.map(x => {
    const t = x.trade, last = t.actions[t.actions.length - 1], q = prices[x.symbol] || null;
    const ports = [...new Set((bySym[x.symbol] || []).filter(r => x.accounts.includes(portOf(r)) && day(r.Date) >= t.start && day(r.Date) <= t.end).map(portOf))];
    return {
      key: `${x.symbol}|${x.accounts[0]}|${t.start}`, pending: false, symbol: x.symbol, active: x.active, group: x.active ? '' : labelOf(groupOf(x.symbol, map)),
      accounts: x.accounts, portfolios: ports.length ? ports : [x.accounts[0]], start: t.start, end: t.end, open: t.open, sameDay: t.start === t.end && !t.open,
      legacy: x.active && t.start < from, qty: t.open ? (last ? last.held : 0) : Math.max(0, ...t.actions.map(a => a.held)), avgBuy: t.avgBuy, avgSell: t.avgSell,
      price: t.open ? q && q.price : t.avgSell, asOf: t.open ? q && q.asOf : t.end, size: x.size, ret: x.ret, pnl: t.pnl, bench: t.bench, peak: t.peak, actions: t.actions,
      events: x.events, stops: x.stops, stop: x.stops[x.stops.length - 1] || null, risk: x.risk, r: x.r, splits: x.splits, doc: docOf(x.events, addDays(t)),
      skip: x.skip || null, missing: [...new Set(x.missing.map(m => m.field))], days: x.missing.map(m => m.date),
      claims: claimsOf(x.events, true),
    };
  });

  /* תכנון או קנייה שנרשמה ביד, לפי נייר וקבוצת תיקים: אירוע של שני תיקים של
     אותו בעלים הוא שורה אחת. offer = נפתח טרייד: מציעים לחבר */
  const plans = {}, offers = {}, orphans = [], notes = [];
  const push = (o, k, l) => { const ls = o[k] = o[k] || []; if (!ls.some(x => x.event.id === l.event.id)) ls.push(l); };
  J.loose.forEach(l => {
    const group = l.account ? accountGroup(l.account, J.accounts) : [], k = `${l.event.symbol}|${group[0] || ''}`;
    if (l.reason === 'waiting') push(plans, k, l);
    else if (l.reason === 'offer') push(offers, `${k}|${l.entry}`, l);
    else if (l.event.kind === 'note' && l.account) notes.push([k, l]);
    else orphan(l, group);
  });
  function orphan(l, group) {
    const claim = J.claims.find(c => c.event.id === l.event.id);
    if (l.reason === 'noAccount' && claim && claim.status === 'matched') return;
    const before = list.filter(t => t.symbol === l.event.symbol && t.accounts.includes(l.account) && !t.open && t.end < l.event.date).sort((a, b) => b.end.localeCompare(a.end))[0];
    if (!orphans.some(o => o.event.id === l.event.id && o.accounts[0] === group[0])) orphans.push({ ...l, accounts: group, claim: claim || null, near: before && !(l.event.links || []).length ? before : null });
  }
  /* הערה על טרייד שעוד לא הגיע בקובץ נשארת איתו */
  notes.forEach(([k, l]) => { if (plans[k] && plans[k].some(p => p.event.date <= l.event.date)) push(plans, k, l); else orphan(l, accountGroup(l.account, J.accounts)); });
  Object.entries(plans).forEach(([k, ls]) => {
    const group = accountGroup(ls[0].account, J.accounts), events = ls.map(l => l.event).sort((a, b) => a.date.localeCompare(b.date)), { symbol } = events[0], active = groupOf(symbol, map) === 'active';
    const buys = events.filter(e => e.claim), qty = buys.reduce((s, e) => s + e.claim.qty, 0) || null, priced = buys.length && buys.every(e => e.claim.price), stops = events.filter(e => e.stop), fields = missingFields(events);
    const skipped = skipOf(symbol, { start: events[0].date, open: true, accounts: group }, J.skip || journalSettings(null).skip, map);
    list.push({
      skip: skipped, key: `p|${k}`, pending: true, symbol, active, group: active ? '' : labelOf(groupOf(symbol, map)), accounts: group, portfolios: group.filter(a => events.some(e => e.accounts.includes(a))), start: events[0].date, end: '', open: true, sameDay: false, legacy: false,
      qty, avgBuy: priced ? buys.reduce((s, e) => s + e.claim.qty * e.claim.price, 0) / qty : null, avgSell: null, price: null, asOf: null, size: null, ret: null, pnl: null, peak: null, actions: [],
      events, stops, stop: stops[stops.length - 1] || null, risk: null, r: null, splits: J.splitsFor(symbol), doc: docOf(events), missing: skipped ? [] : active ? fields : fields.filter(f => f === 'why'), days: [], claims: claimsOf(events),
    });
  });
  list.sort((a, b) => b.pending - a.pending || b.start.localeCompare(a.start) || a.symbol.localeCompare(b.symbol));
  return { list, orphans, accounts: J.accounts, offers: Object.values(offers).map(ls => ({ symbol: ls[0].event.symbol, account: ls[0].account, accounts: accountGroup(ls[0].account, J.accounts), entry: ls[0].entry, events: ls.map(l => l.event) })) };
}

/* open — כל מה שמוחזק במסחר, ומה שמחכה · closed — מהאחרון · missing — מה להשלים */
export function pick(list, filter) {
  if (filter === 'open') return list.filter(t => t.open && (t.active || t.pending));
  if (filter === 'closed') return list.filter(t => !t.open).sort((a, b) => b.end.localeCompare(a.end) || b.start.localeCompare(a.start));
  /* הצעה שמחכה חייבת להיות נגישה, גם בטרייד שלא חסר לו כלום */
  return list.filter(t => t.missing.length || (t.suggest || []).length);
}
export function journalTotals(list) {
  const open = list.filter(t => t.open && t.active && !t.pending), dates = open.map(t => t.asOf).filter(Boolean).sort();
  return { open: open.length, pnl: open.reduce((s, t) => s + t.pnl, 0), noStop: open.filter(t => !t.stops.length).map(t => t.symbol), missing: list.filter(t => t.missing.length).length, asOf: dates[0] || null, unpriced: open.filter(t => !t.price).map(t => t.symbol) };
}

/* ── כל הפעולות של טרייד, לפי סדר ──
   עסקאות מהקובץ, ומהיומן: כל שינוי סטופ, הערות, ומה שנכתב על קנייה ומכירה.
   שורה = { date, kind, type, qty, price, held, stop, was, seen, claimed, event, why, more,
     doc: האירועים שמהם הרמות, סיבת היציאה והתמונות }
   type — buy · add · part · sell · set · up · down · off · none · keep · note · in · out
   event — האירוע ש"למה" נכתב בו; null = עוד אין, וייווצר. editable false = הסטופ נרשם
     בתוך פרטי הכניסה, ו"למה" שם הוא סיבת הכניסה.
   סטופ שנראה שוב באותו מחיר ובלי הסבר אינו שורה: התאריך נכנס ל-seen של הקודם. */
export function actionRows(t) {
  const rows = [], used = new Set(), adds = addDays(t), loose = new Set(t.claims.map(c => c.event.id));     // עסקה שנרשמה ביד ואינה בקובץ: שורה משלה
  const words = (list, main) => ({ event: main || null, why: main ? main.why || '' : '', more: list.filter(e => e !== main && e.why).map(e => e.why), doc: list, editable: true });
  t.actions.forEach((a, k) => {
    const kind = a.side === 'buy' ? 'buy' : 'sell', before = a.side === 'buy' ? a.held - a.qty : a.held + a.qty;
    const list = t.events.filter(e => e.kind === kind && !used.has(e.id) && !loose.has(e.id) && (e.date === a.date || (kind === 'buy' && !k && t.active && !adds.includes(e.date) && !e.claim)));
    list.forEach(e => used.add(e.id));
    rows.push({ date: a.date, kind, type: kind === 'buy' ? (before > 1e-6 ? 'add' : 'buy') : a.held ? 'part' : 'sell', qty: a.qty, price: a.price, held: a.held, ...words(list, list.find(e => e.why) || list[0]) });
  });
  let last = null;                                                        // שורת הסטופ האחרונה
  t.stops.forEach(e => {
    const { state, price = null } = e.stop, was = last && last.stop, own = e.kind === 'stop', told = own && (e.why || e.images.length || e.levels.length);
    const equal = !!last && (state === 'none' ? was === null : was !== null && near(was, price));
    if (equal && !told) { last.seen.push(e.date); if (own) used.add(e.id); return; }
    if (own) used.add(e.id);
    const type = equal ? 'keep' : state === 'none' ? (was ? 'off' : 'none') : !was ? 'set' : price > was ? 'up' : 'down';
    last = { date: e.date, kind: 'stop', type, stop: price, was, seen: [], ...words(own ? [e] : [], own ? e : null), editable: own, event: e };
    rows.push(last);
  });
  t.events.filter(e => !used.has(e.id) && e.kind !== 'stop').forEach(e => {
    const c = e.claim;
    rows.push({ date: e.date, kind: e.kind, type: e.kind === 'note' ? ((e.levels || []).length || (e.removed || []).length ? 'ta' : 'note') : c ? (c.side === 'buy' ? 'buy' : 'sell') : e.kind === 'buy' ? 'in' : 'out', qty: c ? c.qty : null, price: c ? c.price ?? null : null, claimed: !!c, ...words([e], e) });
  });
  const order = { buy: 0, stop: 1, note: 2, sell: 3 };
  return rows.sort((a, b) => a.date.localeCompare(b.date) || order[a.kind] - order[b.kind]);
}

/* ── הטופס → אירועים ──
   t — שורה מ-journalView, או null בטרייד חדש · mode — in · stop · out · note · why · row · level
   f — מה שמולא: { symbol, account, date, qty, px, signal, why, levels, stop, noStop, stopDate,
       stopWhy, next, plan, images, reason, byPlan, lesson, outDate, note, days: { יום: סיבה } }
   entries — אוסף journal, כדי שתיקון יתחיל מהנוסח שנשמר ולא מהמוצג.
   מחזיר { events, voids, problems }; אירוע שלא השתנה לא נשמר שוב. voids — אירועים
   שהטופס רוקן לגמרי, לביטול. */
/* פעולת הכניסה מול הרמה: המחיר ששולם ביום הכניסה (מהקובץ), והתמיכה או
   ההתנגדות הקרובה אליו, עד 10%. ממוצע אינו רמה שנכנסים עליה. gap = בכמה
   המחיר מעל הרמה (שלילי = מתחת); 0 בתוך אזור. */
export function entryFacts(t) {
  const buys = t.actions.filter(a => a.side === 'buy' && a.date === t.start && a.price > 0), qty = buys.reduce((s, a) => s + a.qty, 0);
  const price = qty ? buys.reduce((s, a) => s + a.qty * a.price, 0) / qty : t.avgBuy;
  if (!(price > 0)) return null;
  const gapTo = l => { const lo = Math.min(l.price, l.to ?? l.price), hi = Math.max(l.price, l.to ?? l.price); return price > hi ? price / hi - 1 : price < lo ? price / lo - 1 : 0; };
  const then = docOf(t.events.filter(e => e.date <= t.start)).levels;      // מה שהיה על הגרף בכניסה
  const level = (then.length ? then : t.doc.levels).filter(l => l.type !== 'average' && l.role !== 'target' && l.price > 0).map(l => ({ ...l, gap: gapTo(l) })).filter(l => Math.abs(l.gap) <= 0.1).sort((a, b) => Math.abs(a.gap) - Math.abs(b.gap))[0] || null;
  return { price, qty: qty || null, level };
}

const NOTHING = 'לא מולא דבר חדש';
const text = v => String(v ?? '').trim();
const FIELDS = ['symbol', 'accounts', 'date', 'dateKind', 'levels', 'stop', 'why', 'images', 'source', 'claim', 'links', 'forNext', 'signal', 'planProfit', 'exitReason', 'byPlan', 'lesson', 'entryHow', 'entryNote', 'entryPrice', 'entryQty', 'removed'];
const wording = e => Object.fromEntries(FIELDS.filter(k => e[k] !== undefined).map(k => [k, e[k]]));
export const rawOf = (entries, id) => currentEvents(entries).find(e => e.id === id) || null;
const same = (a, b) => JSON.stringify(normalizeEvent({ ...wording(a), kind: 'note' }).event) === JSON.stringify(normalizeEvent({ ...wording(b), kind: 'note' }).event);
export const fixOf = (raw, changes) => ({ ...wording(raw), ...changes, kind: 'fix', of: raw.id });

export function formEvents(t, mode, f, entries) {
  const events = [], voids = [], problems = [];
  const symbol = t ? t.symbol : text(f.symbol).toUpperCase(), account = t ? t.portfolios[0] : f.account, splits = t ? t.splits : [];
  const priced = (v, date) => (text(v) === '' ? '' : Number((Number(text(v).replace(/,/g, '')) * factor(splits, date)).toFixed(6)));
  const add = input => { const n = normalizeEvent(input); if (n.problems.length === 1 && n.problems[0] === 'האירוע ריק') { if (input.of) voids.push(rawOf(entries, input.of)); return; } n.problems.forEach(p => { if (!problems.includes(p)) problems.push(p); }); events.push(n.event); };
  /* אירוע קיים: תיקון. חדש: כפי שהוא */
  const put = (old, kind, date, fields) => {
    const raw = old && rawOf(entries, old.id);
    if (!raw) { add({ kind, symbol, accounts: [account], date, ...fields }); return; }
    if (!same(raw, { ...raw, ...fields })) add(fixOf(raw, fields));
  };
  const images = f.images || [];
  /* ניתוח טכני: מה שהשתנה מול הקווים הרשומים נשמר כעדכון מתוארך. קו שהורד או
     שהמחיר שלו שונה נשאר בתיעוד; שינוי תפקיד או הערה מתקן את הקו במקומו */
  function analysis() {
    const date = f.taDate, now = t ? t.doc.levels : [], rows = (f.levels || []).filter(l => text(l.price) || l.line);
    const num = l => ({ ...l, price: Number(l.price), ...(l.to === undefined ? {} : { to: Number(l.to) }), ...(l.line ? { line: l.line.map(p => ({ ...p, price: Number(p.price) })) } : {}) });
    const added = rows.filter(l => !now.some(x => sameLine(x, num(l)))), removed = now.filter(x => !rows.some(l => sameLine(x, num(l))));
    const edits = rows.map(l => [l, now.find(x => sameLine(x, num(l)))]).filter(([l, x]) => x && ((x.role || '') !== (l.role || '') || (x.note || '') !== text(l.note)));
    if (edits.length) t.events.forEach(e => {
      const raw = rawOf(entries, e.id);
      if (!raw) return;
      const levels = raw.levels.map((r, i) => { const hit = edits.find(([, x]) => sameLine(e.levels[i], x)); return hit ? { ...r, role: hit[0].role || '', note: text(hit[0].note) } : r; });
      if (levels.some((l, i) => l !== raw.levels[i])) put(e, e.kind, e.date, { levels });
    });
    if (!added.length && !removed.length && !text(f.taNote) && !images.length) return;
    if (t && !t.pending && date && (date < t.start || (!t.open && date > t.end))) problems.push('היום של העדכון צריך להיות בתוך הטרייד');
    if (removed.some(r => t.events.some(e => e.date > date && (e.levels || []).some(l => sameLine(l, r))))) problems.push('אי אפשר להוריד קו בתאריך שלפני היום שבו נרשם');
    const back = l => scaleLevel(l, v => priced(v, date));
    add({ kind: 'note', symbol, accounts: [account], date, why: f.taNote, images, levels: added.map(back), removed: removed.map(back) });
  }

  if (mode === 'row') put(f.row.event, f.row.kind, f.row.date, { why: text(f.why) });                       // הערה על פעולה אחת (actionRows)
  if (mode === 'level') t.events.forEach(e => {                                                            // אותה רמה יכולה להיות בכמה אירועים
    const at = (e.levels || []).map((l, i) => (levelKey(l) === levelKey(f.level) ? i : -1)).filter(i => i >= 0);
    if (at.length) put(e, e.kind, e.date, { levels: rawOf(entries, e.id).levels.map((l, i) => (at.includes(i) ? { ...l, note: text(f.note) } : l)) });
  });
  if (mode === 'why') { Object.entries(f.days || {}).forEach(([date, why]) => put(t.events.find(e => e.kind === 'buy' && e.date === date), 'buy', date, { why: text(why) })); }
  if (mode === 'unpic') put(f.event, f.event.kind, f.event.date, { images: (rawOf(entries, f.event.id).images || []).filter(i => i !== f.image) });
  if (mode === 'ta') analysis();
  /* המחיר והכמות כפי שנרשמו. ערך שלא השתנה נשאר כמו שנשמר, בלי עיגול חוזר */
  const record = (old, date) => {
    const out = {}, raw = old && rawOf(entries, old.id), shown = t && t.doc;
    [['entryPrice', v => priced(v, date)], ['entryQty', v => Number((Number(v) / factor(splits, date)).toFixed(6))]].forEach(([k, back]) => {
      if (f[k] === undefined) return;
      if (text(f[k]) === '') { if (raw && raw[k]) out[k] = ''; return; }       // שדה שרוקן: הרישום נמחק
      out[k] = raw && raw[k] && shown && text(f[k]) === str(shown[k]) ? raw[k] : back(f[k]);
    });
    return out;
  };
  if (mode === 'price') { const old = t.doc.entry, date = old ? old.date : t.start; put(old, 'buy', date, record(old, date)); }
  /* f.stopOf — אירוע הסטופ של הכניסה שמוצג בשדה (f.stopShown): שינוי מתקן אותו */
  const known = mode === 'in' && f.stopOf ? rawOf(entries, f.stopOf) : null, moved = !!known && text(f.stop) !== '' && (text(f.stop) !== f.stopShown || f.stopDate !== known.date);
  if (mode === 'in') {
    const old = t && t.doc.entry, date = old ? old.date : t ? t.start : f.date, claimed = (!t || t.pending) && text(f.qty), raw = old && rawOf(entries, old.id);
    const own = !!known && !!old && known.id === old.id;                     // הסטופ רשום בתוך פרטי הכניסה
    const stop = f.noStop ? (known && !own ? undefined : { state: 'none' })
      : own && moved ? { state: 'set', price: priced(f.stop, date) } : raw && raw.stop && raw.stop.state === 'set' ? raw.stop : undefined;
    put(old, 'buy', date, {
      why: text(f.why), signal: text(f.signal), planProfit: text(f.plan), entryHow: text(f.how), entryNote: text(f.howNote), stop,
      ...(f.levels === undefined ? {} : { levels: f.levels.filter(l => text(l.price) || l.line).map(l => scaleLevel(l, v => priced(v, date))) }),
      ...(f.images === undefined ? {} : { images }), ...record(old, date),
      ...(claimed ? { claim: { side: 'buy', qty: text(f.qty), ...(text(f.px) ? { price: text(f.px) } : {}) } } : {}),
    });
    if (known && !own) {
      if (f.noStop) { if (known.stop.state !== 'none') add(fixOf(known, { stop: { state: 'none' } })); }
      else if (moved) {
        const early = !t.pending && f.stopDate < t.start;
        add(fixOf(known, { date: f.stopDate, stop: { state: 'set', price: priced(f.stop, f.stopDate) }, ...(early && !(known.links || []).some(l => l.account === account) ? { links: [...(known.links || []), { account, entry: t.start }] } : {}) }));
      }
    }
  }
  if ((mode === 'in' && !f.noStop && !known) || mode === 'stop') {
    /* סטופ מלפני הקנייה, שנרשם מתוך הטרייד: המילוי כאן הוא החיבור */
    const extra = mode === 'stop', date = f.stopDate, next = extra && f.next, early = t && !t.pending && !next && date < t.start;
    const stop = text(f.stop) ? { state: 'set', price: priced(f.stop, date) } : undefined;
    if (stop || extra) add({ kind: stop ? 'stop' : 'note', symbol, accounts: [account], date, stop, why: extra ? f.stopWhy : '', images: extra ? images : [], ...(early ? { links: [{ account, entry: t.start }] } : {}), ...(next ? { forNext: true } : {}) });
    if (extra && !stop) problems.push('חסר מחיר הסטופ');
  }
  if (mode === 'out') put(t.doc.exit, 'sell', f.outDate, { date: f.outDate, exitReason: text(f.reason), byPlan: text(f.byPlan), lesson: text(f.lesson), images });
  if (mode === 'note' && f.noteDate && (f.noteDate < t.start || (!t.open && f.noteDate > t.end))) problems.push('היום של ההערה צריך להיות בתוך הטרייד');
  if (mode === 'note') add({ kind: 'note', symbol, accounts: [account], date: f.noteDate || (t.open ? f.date : t.end), why: f.note, images });
  if (!events.length && !voids.length && !problems.length) problems.push(mode === 'in' && !t ? 'חסר מה לשמור: כמות, סיבה, רמה או סטופ' : NOTHING);
  return { events, voids, problems };
}
/* הטופס: ta (ניתוח טכני) · in (כניסה) · mid (במהלך) · out (יציאה) · why. כל
   הלשוניות שמולאו נשמרות יחד. images(tab) — התמונות של הלשונית. בטרייד חדש
   הקווים, ההערה והצילום של הניתוח נכנסים לאירוע הקנייה. */
export function formTabs(t, tabs, f, entries, images) {
  const join = (...v) => v.map(text).filter(Boolean).join('\n'), one = (mode, more) => formEvents(t, mode, { ...f, ...more }, entries);
  const list = t ? tabs : ['in'];
  const parts = list.map(tab => {
    if (tab === 'ta') return one('ta', { images: images('ta') });
    if (tab === 'in') return one('in', t ? { levels: undefined, images: undefined } : { images: images('ta'), why: join(f.why, f.taNote) });
    if (tab === 'mid') {
      if (text(f.midStop) || f.next) return one('stop', { stop: f.midStop, stopDate: f.midDate, stopWhy: f.midNote, images: images('mid') });
      return text(f.midNote) || images('mid').length ? one('note', { note: f.midNote, noteDate: f.midDate, date: f.midDate, images: images('mid') }) : { events: [], voids: [], problems: [NOTHING] };
    }
    return one(tab, { images: images(tab) });
  });
  const events = parts.flatMap(p => p.events), voids = parts.flatMap(p => p.voids), all = [...new Set(parts.flatMap(p => p.problems))];
  /* שני תיקונים לאותו אירוע (כניסה וניתוח) נשמרים כאחד, אחרת האחרון היה מוחק את הראשון */
  const out = [];
  events.forEach(e => {
    const i = e.kind === 'fix' ? out.findIndex(x => x.kind === 'fix' && x.of === e.of) : -1;
    if (i < 0) { out.push(e); return; }
    /* משווים אחרי אותו ניקוי: המסד מחזיר את השדות של רמה וסטופ בסדר אחר */
    const was = normalizeEvent({ ...wording(rawOf(entries, e.of)), kind: 'note' }).event, mine = Object.fromEntries(FIELDS.filter(k => JSON.stringify(e[k]) !== JSON.stringify(was[k])).map(k => [k, e[k]]));
    out[i] = normalizeEvent({ ...out[i], ...mine }).event;
  });
  return { events: out, voids, problems: out.length || voids.length ? all.filter(p => p !== NOTHING) : all };
}

/* כל מה שתועד בניתוח הטכני, מהחדש לישן: קווים שנוספו והורדו, הערה וצילום */
export function analysisLog(t) {
  return t.events.filter(e => e.kind !== 'stop' && e.kind !== 'sell' && ((e.levels || []).length || (e.removed || []).length || (e.images || []).length || (e.kind === 'note' && e.why && !e.claim))).slice().reverse();
}

/* חיבור של תכנון לטרייד שנפתח: אירוע fix לכל אירוע, עם links */
export function linkEvents({ accounts, entry, events }, entries) {
  return events.map(e => { const raw = rawOf(entries, e.id); return normalizeEvent(fixOf(raw, { links: [...(raw.links || []).filter(l => !accounts.includes(l.account)), { account: raw.accounts.find(a => accounts.includes(a)), entry }] })).event; });
}
/* מחיקה מתוך טרייד של בעלים אחד: אירוע ששייך גם לבעלים אחר נשאר אצלו */
export function removal(events, accounts, entries) {
  const out = { events: [], voids: [] };
  events.forEach(e => {
    const raw = rawOf(entries, e.id) || e, left = raw.accounts.filter(a => !accounts.includes(a));
    if (left.length && left.length < raw.accounts.length) out.events.push(normalizeEvent(fixOf(raw, { accounts: left, links: (raw.links || []).filter(l => left.includes(l.account)) })).event);
    else out.voids.push(raw);
  });
  return out;
}
/* רישום שנכתב אחרי שהטרייד נסגר: עובר ליום הסגירה. הנוסח הראשון נשאר */
export const moveEvent = (event, date, entries) => normalizeEvent(fixOf(rawOf(entries, event.id), { date, forNext: undefined })).event;

/* ── ההצעות של הסוכן ──
   הקובץ: { v: 1, proposals: [{ id, from, createdAt, event, unread, question }] }.
   known — מזהי המסמכים שכבר ביומן, גם מבוטלים: הצעה שטופלה לא חוזרת. */
export const proposalId = p => `ja-${p.id}`;
export function readProposals(json, known = new Set()) {
  if (!json || json.v !== 1 || !Array.isArray(json.proposals)) throw new Error('זה לא קובץ הצעות של יומן המסחר');
  const seen = new Set();
  return json.proposals.filter(p => p && /^[\w.-]{1,120}$/.test(String(p.id || '')) && !known.has(proposalId(p)) && !seen.has(p.id) && seen.add(p.id)).map(p => {
    const { event, problems } = normalizeEvent(p.event || {});
    /* תיק חסר נבחר במסך, בלחיצה */
    return { id: String(p.id), event, problems: problems.filter(x => x !== 'חסר תיק'), unread: (p.unread || []).map(String), question: text(p.question) };
  });
}

/* ── ההצעות בתוך הטרייד ──
   trades — הפלט של journalTrades כשההצעות נכנסות אליו כאילו נרשמו (id = proposalId):
   אותו כלל שיוך, ואותם מחירים של היום. מוסיף לכל שורה suggest, ומחזיר את מה שאין
   לו טרייד. הצעה שכבר רשומה ביומן (אותו סטופ באותו יום, אותן רמות) לא מוצעת. */
/* השדות של הצעה שאפשר לתקן לפני האישור, מלבד סטופ, רמות ותמונות */
export const DRAFT_TEXT = ['entryHow', 'entryNote', 'signal', 'why', 'planProfit', 'exitReason', 'byPlan', 'lesson'];
const draftOf = e => ({
  stop: e.stop && e.stop.state === 'set' ? str(e.stop.price) : null, images: [...(e.images || [])],
  levels: e.levels.map(l => ({ type: l.type, role: l.role || '', price: str(l.price), note: l.note || '', ...(l.line ? { line: l.line }  : l.to === undefined ? {} : { to: l.to }), ...(l.from ? { from: l.from } : {}) })),
  ...Object.fromEntries(DRAFT_TEXT.filter(k => e[k] || (k === 'why' && e.kind === 'stop')).map(k => [k, e[k] || ''])),
  ...Object.fromEntries(['entryPrice', 'entryQty'].filter(k => e[k]).map(k => [k, str(e[k])])),
});
function recorded(e, t) {
  const stop = !e.stop || t.stops.some(s => s.date === e.date && s.stop.state === e.stop.state && (e.stop.state === 'none' || near(s.stop.price, e.stop.price)));
  const levels = e.levels.every(l => covers(t.doc.levels, l));
  return stop && levels && !['claim', 'why', 'signal', 'planProfit', 'exitReason', 'byPlan', 'lesson', 'entryHow', 'entryNote', 'entryPrice', 'entryQty'].some(k => e[k]) && e.images.every(i => t.doc.images.includes(i));
}
export function attachProposals(list, proposals, trades) {
  const byId = new Map(proposals.map(p => [proposalId(p), p])), found = new Set(), byKey = new Map(list.map(t => [t.key, t]));
  list.forEach(t => { t.suggest = []; });
  trades.forEach(x => {
    const t = byKey.get(`${x.symbol}|${x.accounts[0]}|${x.trade.start}`);
    x.events.filter(e => byId.has(e.id)).forEach(e => {
      const p = byId.get(e.id);
      if (!t || p.problems.length) return;
      found.add(p.id);
      if (!recorded(e, t)) t.suggest.push({ ...p, shown: e, draft: draftOf(e) });
    });
  });
  return proposals.filter(p => !found.has(p.id));
}

/* picture — הצילום שמצורף להצעה בקובץ, בתוך הטקסט (base64). נשמר כתמונה במסד, ובהצעה
   נשאר רק המזהה שלו, בין התמונות של האירוע: ארבעה צילומים היו ממלאים מסמך שלם. */
export const pictureKey = p => { const m = String(p.picture || '').match(/^data:image\/(?:jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/); return m ? `${m[1].length}-${m[1].slice(-32).replace(/[^\w]/g, '')}` : null; };
export function withPicture(p, id) {
  const { picture, ...rest } = p, event = p.event || {};
  return id ? { ...rest, pictureId: id, pictureKey: pictureKey(p), event: { ...event, images: [...(event.images || []), id] } } : rest;
}

/* הצעות שאושרו → אירועים לשמירה. סטופ הוא אירוע משלו. פרטי כניסה (רמה, סיבה)
   נכנסים לאירוע הכניסה שכבר קיים, אחרת הטופס היה רואה שתי כניסות. רמה שמחירה
   רוקן בטופס לא נשמרת. הסטופ של פרטי הכניסה נשאר אירוע משלו, ביום שלו, וכך
   גם עסקה אחרת שנראתה וגם תיק שהכניסה הקיימת לא שלו. folded — הצעות
   שנבלעו באירוע של הצעה אחרת, ואין להן מסמך משלהן. */
const merged = (a, b, splits) => {
  const k = factor(splits, a.date) / factor(splits, b.date), levels = b.levels.map(l => scaleLevel(l, p => Number((p * k).toFixed(6)))).reduce(addLevel, a.levels || []);
  const join = (...v) => [...new Set(v.filter(Boolean))].join('\n');
  const why = join(a.why, b.why, a.signal && b.signal !== a.signal ? b.signal : '');
  return { levels, why, images: [...new Set([...(a.images || []), ...b.images])], signal: a.signal || b.signal, entryHow: a.entryHow || b.entryHow, entryNote: join(a.entryNote, b.entryNote), planProfit: join(a.planProfit, b.planProfit), stop: a.stop, claim: a.claim, removed: a.removed, entryPrice: b.entryPrice ? Number((b.entryPrice * k).toFixed(6)) : a.entryPrice, entryQty: b.entryQty ? Number((b.entryQty / k).toFixed(6)) : a.entryQty };
};
export function acceptEvents(list, t, entries) {
  const out = new Map(), folded = [], problems = [];
  list.forEach(s => {
    const was = draftOf(s.shown), k = factor(t.splits, s.event.date), back = v => (text(v) ? Number((Number(v) * k).toFixed(6)) : '');
    const d = s.draft, words = Object.fromEntries(DRAFT_TEXT.filter(x => d[x] !== undefined).map(x => [x, d[x]]));
    const record = {};
    if (d.entryPrice !== undefined && d.entryPrice !== was.entryPrice) record.entryPrice = back(d.entryPrice);
    if (d.entryQty !== undefined && d.entryQty !== was.entryQty) record.entryQty = text(d.entryQty) ? Number((Number(d.entryQty) / k).toFixed(6)) : '';
    const { event: e, problems: bad } = normalizeEvent({ ...s.event, images: d.images || s.event.images, ...words, ...record,
      ...(s.draft.stop !== null && s.draft.stop !== was.stop ? { stop: { state: 'set', price: back(s.draft.stop) } } : {}),
      levels: s.event.levels.map((l, i) => { const d = s.draft.levels[i]; return { ...l, type: d.type, role: d.role, note: d.note ?? l.note, price: d.price === was.levels[i].price ? l.price : back(d.price) }; }).filter(l => l.price !== '') });
    bad.forEach(p => { if (!problems.includes(p)) problems.push(p); });
    const id = proposalId(s);
    if (e.kind === 'stop' && e.stop) {
      /* הסטופ הזה כבר רשום באותו יום: ההסבר והצילום נוספים אליו, ולא נרשם סטופ שני */
      const twin = t.stops.find(x => x.kind === 'stop' && x.date === e.date && x.stop.state === e.stop.state && (e.stop.state === 'none' || near(x.stop.price, e.stop.price / k))), raw = twin && rawOf(entries, twin.id);
      const mate = [...out.values()].find(x => x.event.stop && x.event.date === e.date && JSON.stringify(x.event.stop) === JSON.stringify(e.stop)), base = mate ? mate.event : raw;
      if (base) {
        const m = merged(base, e, t.splits), add = { why: m.why, images: m.images, levels: m.levels };
        if (mate) { mate.event = normalizeEvent({ ...mate.event, ...add }).event; folded.push(s.id); } else out.set(id, { id, event: normalizeEvent(fixOf(raw, add)).event });
        return;
      }
    }
    if (e.kind !== 'buy') { out.set(id, { id, event: e }); return; }
    const whole = t.active && !addDays(t).includes(e.date);                // יום הגדלה: אירוע משלו, לא סיבת הכניסה
    const old = whole ? t.doc.entry : t.events.find(x => x.kind === 'buy' && x.date === e.date), key = old ? old.id : whole ? 'buy' : `buy|${e.date}`, prev = out.get(key), raw = old && rawOf(entries, old.id), into = prev ? prev.event : raw;
    const same = (a, b) => !!a && a.side === b.side && near(a.qty, b.qty);
    if (into && e.claim && !(into.date === e.date && same(into.claim, e.claim))) { out.set(id, { id, event: e }); return; }
    if (into && e.stop) out.set(`${id}-stop`, { id: `${id}-stop`, event: normalizeEvent({ v: 2, kind: 'stop', symbol: e.symbol, accounts: e.accounts, date: e.date, dateKind: e.dateKind, source: e.source, links: e.links, stop: e.stop }).event });
    const others = into ? e.accounts.filter(a => !into.accounts.includes(a)) : [];
    if (others.length) out.set(`${id}-more`, { id: `${id}-more`, event: normalizeEvent({ ...e, stop: undefined, accounts: others }).event });
    if (prev) { prev.event = normalizeEvent({ ...prev.event, ...merged(prev.event, e, t.splits) }).event; folded.push(s.id); return; }
    out.set(key, { id, event: raw ? normalizeEvent(fixOf(raw, merged(raw, e, t.splits))).event : e });
  });
  return { events: [...out.values()].map(x => x.event), ids: [...out.values()].map(x => x.id), folded, problems };
}
