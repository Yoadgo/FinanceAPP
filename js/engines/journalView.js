/* ================================================================
   JOURNAL VIEW — מה שמסך יומן המסחר מציג, ומה שהטופס שומר. טהור.
   מעל journalTrades.js; שום מספר לא מחושב כאן מחדש.

   journalView — שורה לכל טרייד, ולכל תכנון שמחכה לקנייה (pending), עם
     התיעוד מאוחד: doc = { entry, why, signal, plan, levels, notes, images, exit }
   formEvents  — מה שמולא בטופס → האירועים לשמירה. הטופס עובד במחירים של
     היום, והאירוע נשמר במחיר של היום שלו (פיצולים, מלכודת 34).
   אירוע שנשמר לא נערך: שינוי הוא אירוע fix עם הנוסח המלא, כולל links ו-claim.
   ================================================================ */
import { currentEvents, normalizeEvent, missingFields, factor, accountGroup } from './journalTrades.js';
import { groupOf, GROUPS } from './strategy.js';

export const MISSING = { why: 'סיבה', level: 'רמה', stop: 'סטופ', image: 'תמונה' };
const day = v => String(v || '').slice(0, 10), portOf = r => String(r.Portfolio || '').trim(), symOf = r => String(r.Symbol || '').trim().toUpperCase();
const labelOf = id => GROUPS.find(g => g.id === id).label;

/* התיעוד מאוחד מכל האירועים. entry — אירוע הכניסה, שאותו הטופס משלים. */
export function docOf(events) {
  const entry = events.find(e => e.kind === 'buy') || null, sells = events.filter(e => e.kind === 'sell'), seen = new Set(), pics = e => (e.images || []).length > 0;
  const exit = sells.filter(e => e.exitReason || e.byPlan || e.lesson).pop() || sells.filter(pics).pop() || null;
  const levels = events.flatMap(e => e.levels || []).filter(l => { const k = `${l.type}|${l.role || ''}|${l.price}`; return !seen.has(k) && seen.add(k); });
  return {
    entry, exit, levels, why: entry ? entry.why || '' : '', signal: (entry && entry.signal) || '', plan: (entry && entry.planProfit) || '',
    notes: events.filter(e => (e.why || (e.kind === 'note' && pics(e))) && e !== entry && !(e.kind === 'stop' && e.stop)), images: [...new Set(events.flatMap(e => e.images || []))],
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
      price: t.open ? q && q.price : t.avgSell, asOf: t.open ? q && q.asOf : t.end, size: x.size, ret: x.ret, pnl: t.pnl, peak: t.peak, actions: t.actions,
      events: x.events, stops: x.stops, stop: x.stops[x.stops.length - 1] || null, risk: x.risk, r: x.r, splits: x.splits, doc: docOf(x.events),
      missing: [...new Set(x.missing.map(m => m.field))], days: x.missing.map(m => m.date),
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
    list.push({
      key: `p|${k}`, pending: true, symbol, active, group: active ? '' : labelOf(groupOf(symbol, map)), accounts: group, portfolios: group.filter(a => events.some(e => e.accounts.includes(a))), start: events[0].date, end: '', open: true, sameDay: false, legacy: false,
      qty, avgBuy: priced ? buys.reduce((s, e) => s + e.claim.qty * e.claim.price, 0) / qty : null, avgSell: null, price: null, asOf: null, size: null, ret: null, pnl: null, peak: null, actions: [],
      events, stops, stop: stops[stops.length - 1] || null, risk: null, r: null, splits: J.splitsFor(symbol), doc: docOf(events), missing: active ? fields : fields.filter(f => f === 'why'), days: [], claims: claimsOf(events),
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

/* ── הטופס → אירועים ──
   t — שורה מ-journalView, או null בטרייד חדש · mode — in · stop · out · note · why
   f — מה שמולא: { symbol, account, date, qty, px, signal, why, levels, stop, noStop, stopDate,
       stopWhy, next, plan, images, reason, byPlan, lesson, outDate, note, days: { יום: סיבה } }
   entries — אוסף journal, כדי שתיקון יתחיל מהנוסח שנשמר ולא מהמוצג.
   מחזיר { events, voids, problems }; אירוע שלא השתנה לא נשמר שוב. voids — אירועים
   שהטופס רוקן לגמרי, לביטול. */
const NOTHING = 'לא מולא דבר חדש';
const text = v => String(v ?? '').trim();
const FIELDS = ['symbol', 'accounts', 'date', 'dateKind', 'levels', 'stop', 'why', 'images', 'source', 'claim', 'links', 'forNext', 'signal', 'planProfit', 'exitReason', 'byPlan', 'lesson'];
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

  if (mode === 'why') { Object.entries(f.days || {}).forEach(([date, why]) => put(t.events.find(e => e.kind === 'buy' && e.date === date), 'buy', date, { why: text(why) })); }
  if (mode === 'in') {
    const old = t && t.doc.entry, date = old ? old.date : t ? t.start : f.date, claimed = (!t || t.pending) && text(f.qty);
    const levels = (f.levels || []).filter(l => text(l.price)).map(l => ({ ...l, price: priced(l.price, date) }));
    put(old, 'buy', date, {
      why: text(f.why), signal: text(f.signal), planProfit: text(f.plan), levels, images,
      stop: f.noStop ? { state: 'none' } : old && old.stop && old.stop.state === 'set' ? rawOf(entries, old.id).stop : undefined,
      ...(claimed ? { claim: { side: 'buy', qty: text(f.qty), ...(text(f.px) ? { price: text(f.px) } : {}) } } : {}),
    });
  }
  if ((mode === 'in' && !f.noStop) || mode === 'stop') {
    /* סטופ מלפני הקנייה, שנרשם מתוך הטרייד: המילוי כאן הוא החיבור */
    const extra = mode === 'stop', date = f.stopDate, next = extra && f.next, early = t && !t.pending && !next && date < t.start;
    const stop = text(f.stop) ? { state: 'set', price: priced(f.stop, date) } : undefined;
    if (stop || extra) add({ kind: stop ? 'stop' : 'note', symbol, accounts: [account], date, stop, why: extra ? f.stopWhy : '', images: extra ? images : [], ...(early ? { links: [{ account, entry: t.start }] } : {}), ...(next ? { forNext: true } : {}) });
    if (extra && !stop) problems.push('חסר מחיר הסטופ');
  }
  if (mode === 'out') put(t.doc.exit, 'sell', f.outDate, { date: f.outDate, exitReason: text(f.reason), byPlan: text(f.byPlan), lesson: text(f.lesson), images });
  if (mode === 'note') add({ kind: 'note', symbol, accounts: [account], date: t.open ? f.date : t.end, why: f.note, images });
  if (!events.length && !voids.length && !problems.length) problems.push(mode === 'in' && !t ? 'חסר מה לשמור: כמות, סיבה, רמה או סטופ' : NOTHING);
  return { events, voids, problems };
}
/* כל הלשוניות שמולאו נשמרות יחד. הסטופ משותף לכניסה ולשינוי סטופ, ונשמר פעם
   אחת. images(mode) — התמונות של הלשונית. */
export function formAll(t, modes, f, entries, images) {
  const stop = modes.includes('stop') && (modes.length === 1 || text(f.stop) || text(f.stopWhy) || images('stop').length);
  const parts = modes.filter(m => m !== 'stop' || stop).map(m => formEvents(t, m, { ...f, images: images(m), ...(m === 'in' && stop ? { stop: '' } : {}) }, entries));
  const events = parts.flatMap(p => p.events), voids = parts.flatMap(p => p.voids), all = [...new Set(parts.flatMap(p => p.problems))];
  return { events, voids, problems: events.length || voids.length ? all.filter(p => p !== NOTHING) : all };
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
const str = v => String(Number(Number(v).toFixed(4)));
const draftOf = e => ({ stop: e.stop && e.stop.state === 'set' ? str(e.stop.price) : null, levels: e.levels.map(l => ({ type: l.type, role: l.role || '', price: str(l.price) })), images: [...(e.images || [])] });
const near = (a, b) => Math.abs(a - b) < 0.005;
function recorded(e, t) {
  const stop = !e.stop || t.stops.some(s => s.date === e.date && s.stop.state === e.stop.state && (e.stop.state === 'none' || near(s.stop.price, e.stop.price)));
  const levels = e.levels.every(l => t.doc.levels.some(x => x.type === l.type && near(x.price, l.price)));
  return stop && levels && !['claim', 'why', 'signal', 'planProfit', 'exitReason', 'byPlan', 'lesson'].some(k => e[k]) && e.images.every(i => t.doc.images.includes(i));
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
  const k = factor(splits, a.date) / factor(splits, b.date), levels = [...(a.levels || [])];
  b.levels.forEach(l => { const price = Number((l.price * k).toFixed(6)); if (!levels.some(x => x.type === l.type && near(x.price, price))) levels.push({ ...l, price }); });
  const join = (...v) => [...new Set(v.filter(Boolean))].join('\n');
  const why = join(a.why, b.why, a.signal && b.signal !== a.signal ? b.signal : '');
  return { levels, why, images: [...new Set([...(a.images || []), ...b.images])], signal: a.signal || b.signal, planProfit: join(a.planProfit, b.planProfit), stop: a.stop, claim: a.claim };
};
export function acceptEvents(list, t, entries) {
  const out = new Map(), folded = [], problems = [];
  list.forEach(s => {
    const was = draftOf(s.shown), k = factor(t.splits, s.event.date), back = v => (text(v) ? Number((Number(v) * k).toFixed(6)) : '');
    const { event: e, problems: bad } = normalizeEvent({ ...s.event, images: s.draft.images || s.event.images,
      ...(s.draft.stop !== null && s.draft.stop !== was.stop ? { stop: { state: 'set', price: back(s.draft.stop) } } : {}),
      levels: s.event.levels.map((l, i) => { const d = s.draft.levels[i]; return { ...l, type: d.type, role: d.role, price: d.price === was.levels[i].price ? l.price : back(d.price) }; }).filter(l => l.price !== '') });
    bad.forEach(p => { if (!problems.includes(p)) problems.push(p); });
    const id = proposalId(s);
    if (e.kind !== 'buy') { out.set(id, { id, event: e }); return; }
    const old = t.active ? t.doc.entry : t.events.find(x => x.kind === 'buy' && x.date === e.date), key = old ? old.id : t.active ? 'buy' : `buy|${e.date}`, prev = out.get(key), raw = old && rawOf(entries, old.id), into = prev ? prev.event : raw;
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
