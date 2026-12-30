/* ================================================================
   JOURNAL TRADES — יומן המסחר: מה יועד כתב או צילם, מול הטריידים.
   טהור. (המבנה אושר על ידי יועד, 25.12.2026.)

   נשמר רק אירוע (אוסף journal, v: 2). הכול חוץ ממנו מחושב כאן בכל
   פתיחה מהעסקאות: הטרייד, הסיכון הראשון, מה חסר, ומה לא מתיישב.

   אירוע = {
     v: 2, kind: buy · sell · stop · note · fix,
     symbol, accounts: [תיק, …]      כמה תיקים = ניתוח אחד לכמה טריידים
     date, dateKind: exact · seen    seen = נראה בצילום באותו יום, לא יום השינוי
     levels: [{ price, type: support · resistance · average, role: entry · stop · target, note,
                line: [{ date, price } ×2] · to · from }]   קו משופע או אזור (levels.js)
     stop: { state: set · none, price }   none = בלי סטופ בכוונה. אין שדה = לא ידוע
     why, images: [מזהה תמונה או קישור], source: manual · photo · ibkr
     removed: [רמה]   קווים שהורדו מהניתוח ביום הזה. הם נשארים בתיעוד.
     entryPrice, entryQty — המחיר והכמות כפי שיועד (או הסוכן) רשם. רישום
               בלבד: שום חישוב לא משתמש בהם.
     of      — רק ב-fix: האירוע המקורי שמתוקן (לא תיקון קודם שלו: תיקון
               שבוטל לא נטען מהמסד, והשרשרת נקטעת). fix הוא נוסח מלא חדש ולא רק ההבדל;
               המקור לא משתנה ונשאר גלוי (original).
     claim   — { side, qty, price }: עסקה שיועד ראה ואינה בקובץ. לא נכנסת
               לשום חישוב.
     links: [{ account, entry }]     רק באירוע שנרשם לפני הקנייה (סטופ מהערב
               שלפני): יום הכניסה של הטרייד שיועד חיבר אליו, בלחיצה, לכל תיק
               לחוד. date נשאר היום שבו נכתב.
     forNext: true                   נכתב לקנייה הבאה, כשהטרייד הקודם עוד פתוח או
               נסגר באותו יום. לא נכנס לטרייד הזה, ומחכה לחיבור.
     entryHow (בחירה), entryNote (משפט) — פעולת הכניסה עצמה: איך נכנסתי בפועל,
               בנפרד מהרמות ומהסטופ (יועד, 30.12)
     ובחירה: signal, planProfit (משפט) · exitReason, byPlan (yes · partial · no), lesson.
   }

   אין מזהה טרייד. אירוע שייך לטרייד של הנייר שהתאריך נופל בתוכו, בקבוצת
   התיקים של החשבון. טריידים של אותה קבוצה לא חופפים (trades.js), ולכן
   השיוך חד-משמעי, וקובץ ברוקר שמגיע באיחור לא שובר אותו.

   קבוצה = תיקים שנחשבים יחד: העברה מאיביאי ל-IBKR אינה יציאה מהטרייד.
   ================================================================ */
import { PortfolioEngine } from './fifo.js';
import { splitEvents, withSplitEvents } from './splits.js';
import { stockTrades } from './trades.js';
import { groupOf } from './strategy.js';
import { scaleLevel } from './levels.js';
import { BENCHMARK } from '../config.js';

const num = v => parseFloat(String(v ?? '').replace(/[^\d.-]/g, '')) || 0;
const day = v => String(v || '').slice(0, 10);
const symOf = r => String(r.Symbol || '').trim().toUpperCase();
const portOf = r => String(r.Portfolio || '').trim();
const timeOf = r => String((r._src && r._src.time) || '');
const EPS = 1e-6, DAY = 86400000;

export const isEvent = e => !!e && e.v === 2;
export const EVENT_KINDS = { buy: 'קנייה', sell: 'מכירה', stop: 'סטופ', note: 'הערה', fix: 'תיקון' };
export const LEVEL_TYPES = { support: 'תמיכה', resistance: 'התנגדות', average: 'ממוצע' };
export const LEVEL_ROLES = { entry: 'כניסה', stop: 'סטופ', target: 'יעד' };
export const BY_PLAN = { yes: 'כן', partial: 'חלקית', no: 'לא' };
export const SOURCES = { manual: 'ידני', photo: 'מצילום', ibkr: 'מ-IBKR' };
export const MAX_WHY = 4000;

/* ── ההגדרות (settings/journal) ──
   accounts = [{ portfolios: [...] }] ולא מערך של מערכים: Firestore לא שומר
   מערך בתוך מערך. from = מאיזה יום "לא תועד" נחשב חסר. */
export const DEFAULTS = {
  accounts: [{ portfolios: ['איביאי-יועד', 'IBKR-יועד'] }, { portfolios: ['איביאי-דר'] }, { portfolios: ['אלטשולר'] }],
  from: '2026-12-11',
  tickers: { IBIT: true },                  // יועד, 30.12: לא רלוונטי ליומן. אפשר להחזיר באפליקציה
};
export function journalSettings(doc) {
  const accounts = doc && Array.isArray(doc.accounts) && doc.accounts.length ? doc.accounts : DEFAULTS.accounts;
  const skip = (doc && doc.skip) || {};
  return { accounts: accounts.map(a => a.portfolios || []), from: (doc && doc.from) || DEFAULTS.from,
    skip: { tickers: { ...DEFAULTS.tickers, ...skip.tickers }, trades: skip.trades || {} } };
}

/* ── ללא תיעוד ── (יועד, 30.12: "אופציה של לא לתחקר... שהיא לא באמת טרייד")
   skip.tickers: { SYM: true | false }, skip.trades: { id: { symbol, account, date } }.
   ליבה היא לא טרייד ולכן לא מתועדת, אלא אם הוחזרה לתיעוד (false).
   trade = { start, end, open, accounts }. מחזיר: trade · ticker · core · null */
export const skipKey = symbol => String(symbol).replace(/\./g, '_');
export function tickerSkip(symbol, skip, map) {
  const own = skip.tickers[skipKey(symbol)];
  return own === true ? 'ticker' : own !== false && groupOf(symbol, map) === 'core' ? 'core' : null;
}
export function skipOf(symbol, trade, skip, map) {
  const marked = Object.values(skip.trades).some(s => s && s.symbol === symbol && trade.accounts.includes(s.account) && s.date >= trade.start && (trade.open || s.date <= trade.end));
  return marked ? 'trade' : tickerSkip(symbol, skip, map);
}
/* הסימון החדש, על מה ששמור. what: trade · ticker · back (להחזיר לתיעוד) */
export function withSkip(saved, what, t) {
  const tickers = { ...((saved && saved.tickers) || {}) }, trades = { ...((saved && saved.trades) || {}) };
  const account = t.accounts[0];
  if (what === 'trade') trades[`${skipKey(t.symbol)}_${account}_${t.start}`] = { symbol: t.symbol, account, date: t.start };
  else if (what === 'ticker') tickers[skipKey(t.symbol)] = true;
  else {
    Object.entries(trades).forEach(([k, s]) => { if (s && s.symbol === t.symbol && t.accounts.includes(s.account) && s.date >= t.start && (t.open || s.date <= t.end)) delete trades[k]; });
    if (t.skip !== 'trade') tickers[skipKey(t.symbol)] = false;
  }
  return { tickers, trades };
}
/* הקבוצה של תיק. תיק שלא הוגדר הוא קבוצה בפני עצמו, ולא נעלם. */
export const accountGroup = (portfolio, accounts) => accounts.find(g => g.includes(portfolio)) || [portfolio];

/* ── קלט → אירוע נקי + רשימת בעיות (ריקה = אפשר לשמור) ──
   שדה שלא מולא לא נכתב כלל: "לא ידוע" הוא היעדר שדה, לא ערך ריק. */
const number = v => (v === '' || v === null || v === undefined ? null : typeof v === 'number' ? v : Number(String(v).replace(/,/g, '').trim()));
const positive = v => Number.isFinite(v) && v > 0;
const realDay = s => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
const cleanLevel = (text) => l => ({ price: number(l.price), type: text(l.type), ...(text(l.role) ? { role: text(l.role) } : {}), ...(text(l.note) ? { note: text(l.note) } : {}),
  ...(l.line ? { line: (Array.isArray(l.line) ? l.line : []).map(p => ({ date: text(p && p.date), price: number(p && p.price) })).sort((a, b) => a.date.localeCompare(b.date)) } : text(l.to) ? { to: number(l.to) } : {}),
  ...(l.from && !l.line ? { from: text(l.from) } : {}) });
const imageOk = s => /^img_[\w-]+$/.test(s) || /^https:\/\/\S+$/.test(s);

export function normalizeEvent(input) {
  const text = v => String(v ?? '').trim(), problems = [], bad = (cond, msg) => { if (cond) problems.push(msg); };
  const e = {
    v: 2, kind: text(input.kind), symbol: text(input.symbol).toUpperCase(),
    accounts: [...new Set((input.accounts || []).map(text).filter(Boolean))],
    date: text(input.date), dateKind: text(input.dateKind) || 'exact',
    levels: (input.levels || []).map(cleanLevel(text)),
    why: text(input.why), images: (input.images || []).map(text).filter(Boolean), source: text(input.source) || 'manual',
  };
  bad(!EVENT_KINDS[e.kind], 'סוג אירוע לא מוכר');
  bad(!/^[A-Z][A-Z0-9.]{0,9}$/.test(e.symbol), 'נייר לא תקין');
  bad(!realDay(e.date), 'תאריך לא תקין');
  bad(!['exact', 'seen'].includes(e.dateKind), 'סוג תאריך לא מוכר');
  bad(!SOURCES[e.source], 'מקור לא מוכר');
  bad(e.why.length > MAX_WHY, `הטקסט ארוך מ-${MAX_WHY} תווים`);
  bad(e.levels.some(l => !positive(l.price)), 'מחיר של רמה חייב להיות מספר חיובי');
  bad(e.levels.some(l => !LEVEL_TYPES[l.type]), 'סוג רמה לא מוכר');
  bad(e.levels.some(l => l.role && !LEVEL_ROLES[l.role]), 'תפקיד רמה לא מוכר');
  bad(e.levels.some(l => l.line && (l.line.length !== 2 || l.line.some(p => !realDay(p.date) || !positive(p.price)) || l.line[0].date === l.line[1].date)), 'לקו משופע צריך שתי נקודות, כל אחת עם תאריך ומחיר');
  bad(e.levels.some(l => l.from && !realDay(l.from)), 'תאריך התחלה של קו לא תקין');
  bad(e.levels.some(l => l.to !== undefined && !positive(l.to)), 'לאזור צריך שני מחירים');
  bad(e.images.some(s => !imageOk(s)), 'תמונה: מזהה או קישור https בלבד');

  if (input.stop) {
    const state = text(input.stop.state), price = number(input.stop.price);
    e.stop = state === 'set' ? { state, price } : { state };
    bad(!['set', 'none'].includes(state), 'מצב סטופ לא מוכר');
    bad(state === 'set' && !positive(price), 'מחיר הסטופ חייב להיות מספר חיובי');
    bad(state === 'none' && price !== null, '"אין סטופ" לא יכול לשאת מחיר');
  }
  if (input.claim) {
    const c = input.claim, price = number(c.price);
    e.claim = { side: text(c.side), qty: number(c.qty), ...(price === null ? {} : { price }) };
    bad(!['buy', 'sell'].includes(e.claim.side), 'עסקה שנראתה: קנייה או מכירה');
    bad(!positive(e.claim.qty), 'עסקה שנראתה: הכמות חייבת להיות מספר חיובי');
    bad(price !== null && !positive(price), 'עסקה שנראתה: המחיר חייב להיות מספר חיובי');
  }
  if ((input.links || []).length) {
    e.links = input.links.map(l => ({ account: text(l.account), entry: text(l.entry) }));
    bad(e.links.some(l => !e.accounts.includes(l.account)), 'חיבור לתיק שאינו של האירוע');
    bad(e.links.some(l => !realDay(l.entry) || l.entry < e.date), 'יום הכניסה לא יכול להיות לפני האירוע');
  }
  if (e.kind === 'fix') { e.of = text(input.of); bad(!e.of, 'תיקון בלי האירוע שמתוקן'); }
  bad(!e.accounts.length && !e.claim, 'חסר תיק');                        // רק עסקה שנראתה יכולה להיות בלי תיק

  if ((input.removed || []).length) {
    e.removed = input.removed.map(cleanLevel(text));
    bad(e.removed.some(l => !positive(l.price) || !LEVEL_TYPES[l.type]), 'קו שהורד לא תקין');
  }
  ['entryPrice', 'entryQty'].forEach(k => {
    const v = number(input[k]);
    if (v === null) return;
    e[k] = v; bad(!positive(v), k === 'entryPrice' ? 'מחיר הכניסה חייב להיות מספר חיובי' : 'כמות הכניסה חייבת להיות מספר חיובי');
  });
  if (input.forNext === true) e.forNext = true;
  ['signal', 'planProfit', 'exitReason', 'lesson', 'entryHow', 'entryNote'].forEach(k => { if (text(input[k])) e[k] = text(input[k]); });
  if (text(input.byPlan)) { e.byPlan = text(input.byPlan); bad(!BY_PLAN[e.byPlan], 'לפי התוכנית: כן, חלקית או לא'); }

  bad(!e.levels.length && !e.why && !e.images.length && !e.stop && !e.claim && !['removed', 'entryPrice', 'entryQty', 'signal', 'exitReason', 'lesson', 'planProfit', 'byPlan', 'entryHow', 'entryNote'].some(k => k in e), 'האירוע ריק');
  return { event: e, problems };
}

/* ── תיקונים ──
   לכל אירוע מקורי: הנוסח של התיקון האחרון, עם המזהה, הסוג וזמן הכתיבה של
   המקור. original = מה שנכתב בפעם הראשונה (null = לא תוקן). תיקון של תיקון
   הוא תיקון של אותו מקור. */
const createdMs = e => {
  const c = e.createdAt;
  return c && c.toMillis ? c.toMillis() : typeof c === 'number' ? c : c ? Date.parse(c) || null : null;
};
/* בלי זמן כתיבה = נשמר עכשיו ועוד לא חזר מהשרת, כלומר האחרון */
const LATEST = 9e15;
const byWritten = (a, b) => (createdMs(a) || LATEST) - (createdMs(b) || LATEST) || String(a.id).localeCompare(String(b.id));

export function currentEvents(entries) {
  const all = (entries || []).filter(isEvent), byId = new Map(all.map(e => [e.id, e])), fixes = new Map();
  const rootOf = e => { const seen = new Set(); while (e && e.kind === 'fix' && !seen.has(e.id)) { seen.add(e.id); e = byId.get(e.of); } return e && e.kind !== 'fix' ? e : null; };
  const live = all.filter(e => !e.voided);
  live.filter(e => e.kind === 'fix').forEach(f => { const r = rootOf(f); if (r) fixes.set(r.id, [...(fixes.get(r.id) || []), f]); });
  return live.filter(e => e.kind !== 'fix').map(root => {
    const last = (fixes.get(root.id) || []).sort(byWritten).pop();
    return last ? { ...last, id: root.id, kind: root.kind, createdAt: root.createdAt, createdBy: root.createdBy, original: root } : { ...root, original: null };
  }).sort((a, b) => a.date.localeCompare(b.date) || byWritten(a, b));
}

/* כמה ימים אחרי התאריך של האירוע הוא נכתב (לפי שעון המכשיר). null = לא ידוע. */
export function daysLate(e) {
  const ms = createdMs(e);
  if (!ms) return null;
  const d = new Date(ms), wrote = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  return Math.max(0, Math.round((wrote - Date.parse(`${e.date}T00:00:00Z`)) / DAY));
}

/* ── פיצולים ──
   אירוע נשמר במחיר של אותו יום, והטרייד מחושב במחירים של היום. בלי ההתאמה
   סטופ מלפני פיצול 8:1 נראה גבוה פי 8. market = data/splits.json, לפיצול
   שאף תיק לא רשם. אותו כיוון בהפרש של עד 14 יום = אותו פיצול, גם כשהיחס של
   הברוקר רחוק: 110 מניות באיחוד 1:20 הופכות אצלו ל-5 ולא ל-5.5. */
function splitsOf(symbol, rows, market) {
  const ev = [...(splitEvents(rows)[symbol] || [])];
  (market || []).filter(m => m.symbol === symbol && m.ratio > 0).forEach(m => {
    if (!ev.some(e => Math.abs(Date.parse(e.date) - Date.parse(m.date)) <= 14 * DAY && (e.ratio > 1) === (m.ratio > 1))) ev.push({ date: m.date, ratio: m.ratio });
  });
  return ev;
}
/* כמה מניות של היום הן מניה אחת של אותו יום. מחיר של אותו יום = מחיר היום × factor */
export const factor = (events, date) => events.reduce((k, e) => (e.date > date ? k * e.ratio : k), 1);
function inTodayPrices(event, splits) {
  const e = event.original ? { ...event, original: inTodayPrices(event.original, splits) } : event, k = factor(splits, e.date);
  if (k === 1) return e;
  const today = l => scaleLevel(l, p => p / k);
  return { ...e, levels: (e.levels || []).map(today), ...(e.removed ? { removed: e.removed.map(today) } : {}), ...(e.entryPrice ? { entryPrice: e.entryPrice / k } : {}), ...(e.entryQty ? { entryQty: e.entryQty * k } : {}), ...(e.stop && e.stop.price ? { stop: { ...e.stop, price: e.stop.price / k } } : {}) };
}

/* ── כשסדר הקניות באותו יום לא ידוע ──
   איביאי לא רושם שעה. FIFO מוכר את מה שנקנה קודם, ולכן אם מאותו יום נמכר רק
   חלק ממה שנקנה, לא ידוע איזה חלק: העלות של מה שנשאר, ולכן גם הגודל והאחוז,
   הם טווח. הרווח הכולל זהה בכל סדר.
   שני סדרי קצה מספיקים: היקרה נמכרת קודם = העלות הנמוכה ביותר האפשרית בכל
   יום, והזולה קודם = הגבוהה ביותר. שעה, כשיש (IBKR), גוברת. ההפרש קטן
   מ-0.1%: אין מה לסמן (sure). */
const byOrder = (a, b) => day(a.Date).localeCompare(day(b.Date)) || portOf(a).localeCompare(portOf(b)) || (a.subCategory !== 'SPLIT') - (b.subCategory !== 'SPLIT') || timeOf(a).localeCompare(timeOf(b));
const range = (x, y) => { const min = Math.min(x, y), max = Math.max(x, y); return { min, max, sure: max - min <= 0.001 * Math.max(Math.abs(min), Math.abs(max)) }; };
const isBuy = r => r.subCategory === 'BUY_STOCK' && !!num(r.Qty);
const priceOf = r => Math.abs(num(r.ExecutionRate)) || Math.abs(num(r.TotalFX) / num(r.Qty)) || 0;
function bothOrders(symbol, mine) {
  const key = r => `${day(r.Date)}|${portOf(r)}`;
  const price = r => (isBuy(r) ? priceOf(r) : 0);
  /* קנייה אחת בלי שעה, וכל הסדר של אותו יום לא ידוע */
  const loose = new Set(mine.filter(r => isBuy(r) && !timeOf(r)).map(key));
  const list = mine.map(r => (loose.has(key(r)) && timeOf(r) ? { ...r, _src: { ...r._src, time: '' } } : r));
  return [-1, 1].map(dir => stockTrades(symbol, [...list].sort((a, b) => byOrder(a, b) || dir * (price(a) - price(b))), []));
}
/* ימי קנייה שבספק בגלל העברה: resolveTransfers כבר קבע אילו מניות עברו, לפי
   סדר אחד, ושני סדרי הקצה לא חלים על זה. יום כזה = כמה קניות במחירים שונים,
   והעברה לקחה רק חלק מהן, או שאחרי שהגיעו בהעברה יצא רק חלק. קנייה אחת ביום,
   או יום שעבר שלם לתיק אחד, אינם ספק. גם יום ששום העברה לא נגעה בו: הוא
   מטופל ב-bothOrders. נבדקים גם התיקים שהמניות עברו דרכם בדרך לקבוצה. */
function doubtDays(all, group, splits) {
  const ports = new Set(group), outs = all.filter(r => r.subCategory === 'TRANSFER_OUT'), ins = new Map(all.filter(r => r.subCategory === 'TRANSFER_IN').map(r => [r.MoveId, portOf(r)]));
  for (let n = -1; n !== ports.size;) { n = ports.size; outs.forEach(r => { if (ports.has(ins.get(r.MoveId))) ports.add(portOf(r)); }); }
  const doubt = new Set(), into = r => isBuy(r) || r.subCategory === 'TRANSFER_IN';
  ports.forEach(p => {
    const lots = new Map(), byDay = {};
    all.filter(r => portOf(r) === p && (into(r) || ['SELL_STOCK', 'TRANSFER_OUT'].includes(r.subCategory))).forEach(r => { (byDay[day(r.Date)] = byDay[day(r.Date)] || []).push(r); });
    /* יציאה אחת: כל המכירות של היום, או העברה אחת. המניות הישנות יוצאות קודם */
    const exit = (qty, move) => [...lots.keys()].sort().forEach(from => {
      if (qty <= EPS) return;
      const l = lots.get(from), q = Math.min(l.qty, qty), whole = l.qty - q < 1e-4;
      if ((l.cut || !whole) && l.max - l.min > 0.001 * l.max && (move || l.moved)) doubt.add(from);
      qty -= q; l.qty -= q; l.cut = true;
      if (whole) lots.delete(from);
    });
    Object.keys(byDay).sort().forEach(d => {
      const k = factor(splits, d), sum = list => list.reduce((s, r) => s + Math.abs(num(r.Qty)) * k, 0), moves = {};
      byDay[d].filter(into).forEach(r => {
        const moved = r.subCategory === 'TRANSFER_IN', from = moved ? day(r.LotDate) : d, l = lots.get(from) || { qty: 0, min: Infinity, max: 0 }, px = priceOf(r) / k;
        lots.set(from, { ...l, qty: l.qty + sum([r]), min: Math.min(l.min, px), max: Math.max(l.max, px), moved: l.moved || moved });
      });
      exit(sum(byDay[d].filter(r => r.subCategory === 'SELL_STOCK')), false);
      byDay[d].filter(r => r.subCategory === 'TRANSFER_OUT').forEach(r => { const id = String(r.MoveId).split('|')[0]; (moves[id] = moves[id] || []).push(r); });
      Object.values(moves).forEach(list => exit(sum(list), true));
    });
  });
  return [...doubt];
}
/* size, ret — של הטרייד · remaining — העלות של מה שעוד מוחזק. null = היתה
   העברה, ויש בטרייד יום קנייה שבספק. */
function ranges(t, i, ends, doubt) {
  if (doubt.some(d => d >= t.start && (t.open || d <= t.end))) return { size: null, ret: null, remaining: null };
  const size = range(...ends.map(e => e.trades[i].size)), last = ends.map(e => e.days[e.days.length - 1]);
  return { size, ret: size.min > 0 ? range(t.pnl / size.min, t.pnl / size.max) : null, remaining: t.open ? { qty: last[0].qty, ...range(last[0].cost, last[1].cost) } : null };
}

/* ── עמלת קנייה שהמניות שלה עברו לקבוצה אחרת ──
   כשכל הקנייה עברה, לתיק הקודם אין טרייד באותו יום, והעמלה לא הייתה מופיעה
   באף מקום. היא עוברת עם המניות, כשורה בלי כמות, לטרייד שמחזיק אותן. כך סכום
   הטריידים = הרווח של כרטיס הנייר. */
const inTrade = (found, d) => found.some(t => d >= t.start && (t.open || d <= t.end));
function followFees(books) {
  books.forEach(giver => giver.mine.filter(r => r.category === 'STOCKS' && !inTrade(giver.found, day(r.Date))).forEach(r => {
    const d = day(r.Date), to = books.find(b => b !== giver && inTrade(b.found, d) && b.mine.some(x => x.subCategory === 'TRANSFER_IN' && x.OriginPortfolio === portOf(r) && day(x.LotDate) === d));
    if (to) to.fees.push({ ...r, Portfolio: to.group[0], Qty: 0 });
  }));
}

/* ── הסיכון הראשון ──
   הכמות בסוף יום הכניסה × (מחיר הקנייה הממוצע באותו יום − הסטופ הראשון).
   נכנס ויצא באותו יום: הכמות שנקנתה. מחושב ולא נשמר, ולא משוער:
   state: known · missing (אין סטופ ביומן) · late (הסטופ הראשון הידוע מאוחר
   מיום הכניסה) · none (בלי סטופ בכוונה) · above (הסטופ לא מתחת למחיר הקנייה). */
function firstRisk(t, stops) {
  /* כמה סטופים מלפני הקנייה: קובע האחרון שבהם, הוא זה שהיה בתוקף בכניסה */
  const first = stops.filter(e => e.date < t.start).pop() || stops[0];
  if (!first) return { state: 'missing', amount: null };
  if (first.date > t.start) return { state: 'late', amount: null };
  if (first.stop.state === 'none') return { state: 'none', amount: null };
  const entry = t.actions.filter(a => a.date === t.start), buy = entry.find(a => a.side === 'buy');
  if (!buy) return { state: 'missing', amount: null };
  const qty = entry[entry.length - 1].held || buy.qty, perShare = buy.price - first.stop.price;
  if (perShare <= 0) return { state: 'above', amount: null };
  return { state: 'known', amount: qty * perShare, qty, perShare, price: buy.price, stop: first.stop.price };
}

/* היום שלפיו אירוע משתייך לטרייד, בתיק הזה. '' = לקנייה הבאה, ועוד לא חובר */
const belongs = (e, account) => ((e.links || []).find(l => l.account === account) || { entry: e.forNext ? '' : e.date }).entry;

/* ── אירוע בלי טרייד ──
   noAccount — עסקה שנראתה, בלי תיק · waiting — תכנון (קנייה, סטופ או רמה), או
   קנייה שנרשמה ביד, שאין
   אחריו קנייה: מחכה לקנייה · offer — נפתח טרייד עד 14 יום אחריו: להציע לחבר,
   ו-entry הוא יום הכניסה שלו. מחברים רק בלחיצה, כאירוע fix עם links ·
   noTrade — כל השאר. */
const PLAN_DAYS = 14;
function whyLoose(e, account, trades) {
  const plan = e.kind !== 'sell' && (['buy', 'stop'].includes(e.kind) || e.stop || (e.levels || []).length), at = belongs(e, account) || e.date;
  if (!plan) return { reason: 'noTrade' };
  const next = trades.filter(t => t.symbol === e.symbol && t.accounts.includes(account) && t.trade.start > at).map(t => t.trade.start).sort()[0];
  if (!next) return { reason: 'waiting' };
  return Date.parse(next) - Date.parse(e.date) <= PLAN_DAYS * DAY ? { reason: 'offer', entry: next } : { reason: 'noTrade' };
}

/* ── מה חסר ──
   מסחר אקטיבי: לטרייד שנפתח מ-from, סיבה, רמה, סטופ ותמונה, פעם אחת לטרייד.
   ליבה, טווח ארוך וקריפטו: סיבה לכל יום קנייה מ-from (החזקה של שנים היא
   טרייד אחד). סיבה = טקסט או סימן כניסה באירוע קנייה; הערה, או סיבה למכירה
   ולסטופ, אינן סיבת כניסה. */
const givesWhy = e => e.kind === 'buy' && !!(e.why || e.signal);
/* adds — ימי הגדלה: "למה הגדלתי" אינו הסיבה לכניסה */
export function missingFields(events, adds = []) {
  const has = { why: events.some(e => givesWhy(e) && !adds.includes(e.date)), level: events.some(e => (e.levels || []).length), stop: events.some(e => e.stop), image: events.some(e => (e.images || []).length) };
  return Object.keys(has).filter(k => !has[k]);
}
/* ימי הקנייה שאחרי הכניסה */
export const addDays = t => t.actions.filter(a => a.side === 'buy' && a.date > t.start).map(a => a.date);
function missingOf(t, events, active, from, holds) {
  if (!active) return [...new Set(t.actions.filter(a => a.side === 'buy' && a.date >= from).map(a => a.date))]
    .filter(d => !events.some(e => e.accounts.some(a => holds(a, d) && belongs(e, a) === d) && givesWhy(e))).map(date => ({ field: 'why', date }));
  if (t.start < from) return [];
  return missingFields(events, addDays(t)).map(field => ({ field, date: t.start }));
}

/* ── עסקה שנראתה ואינה בקובץ ──
   matched — יש בקובץ עסקה תואמת באותו יום: אותה כמות (שורה אחת, או כמה
   שורות של אותה הוראה) ומחיר עד 1%. waiting — עוד לא נקלט קובץ שמכסה את
   היום, ו-waitingFor אומר של איזה תיק. unmatched — כל הקבצים כאן, ואין.
   קנייה בלי תיק מחכה לכל התיקים, גם לתיק שלא יגיע ממנו עוד קובץ: בלי
   הקובץ באמת לא ידוע, ורישום התיק פותר את זה.
   rawRows = כפי שהברוקר רשם, כי גם מה שיועד ראה הוא במחיר ובכמות של אותו יום.
   שורה בקובץ מאשרת עסקה אחת בלבד: שתי עסקאות זהות צריכות שתי שורות. */
const MAX_STATES = 20000;
function fillsOf(rows, claim) {                             // השורות שמרכיבות את העסקה, או null
  let states = new Map([['0|0', { q: 0, v: 0, used: [] }]]);
  const fits = s => Math.abs(s.q - claim.qty) < 1e-4 && (!claim.price || Math.abs(s.v / s.q / claim.price - 1) <= 0.01);
  const sum = list => list.reduce((s, r) => ({ q: s.q + Math.abs(num(r.Qty)), v: s.v + Math.abs(num(r.Qty) * num(r.ExecutionRate)), used: [...s.used, r] }), { q: 0, v: 0, used: [] });
  const orders = {};
  rows.forEach(r => { const id = r._src && r._src.orderId; if (id) (orders[id] = orders[id] || []).push(r); });
  const whole = [...rows.map(r => [r]), ...Object.values(orders), rows].map(sum).find(fits);
  if (whole) return whole.used;
  for (const r of rows) {
    const next = new Map(states);
    states.forEach(s => {
      const t = { q: s.q + Math.abs(num(r.Qty)), v: s.v + Math.abs(num(r.Qty) * num(r.ExecutionRate)), used: [...s.used, r] };
      if (t.q <= claim.qty + 1e-4) next.set(`${t.q.toFixed(4)}|${t.v.toFixed(2)}`, t);
    });
    states = next;
    const hit = [...states.values()].find(s => s.q > 0 && fits(s));
    if (hit) return hit.used;
    if (states.size > MAX_STATES) return null;
  }
  return null;
}
function claimStatuses(events, rows, rawRows, coveredTo) {
  let cover = coveredTo;
  if (!cover) { cover = {}; rawRows.forEach(r => { const p = portOf(r); if (p && day(r.Date) > (cover[p] || '')) cover[p] = day(r.Date); }); }
  /* התנועה האחרונה לא מוכיחה שהיום שלה נקלט עד סופו; סוף התקופה של קובץ כן */
  const covers = (p, date) => (coveredTo ? (cover[p] || '') >= date : (cover[p] || '') > date), used = new Set(), found = new Map();
  /* מי שיש לו תיק בודקים קודם, כדי שעסקה בלי תיק לא תתפוס את השורה שלו */
  const claims = events.filter(e => e.claim);
  [...claims].sort((a, b) => !a.accounts.length - !b.accounts.length).forEach(e => {
    const c = e.claim, onDay = rawRows.filter(r => symOf(r) === e.symbol && day(r.Date) === e.date);
    let where = e.accounts;
    /* בלי תיק: מכירה אפשרית רק ממי שהחזיק את הנייר, או קיבל אותו באותו יום */
    if (!where.length && c.side === 'sell') {
      const mine = rows.filter(r => symOf(r) === e.symbol);
      where = [...new Set([...PortfolioEngine.computePositions(mine.filter(r => day(r.Date) < e.date)).map(p => p.portfolio),
        ...mine.filter(r => ['BUY_STOCK', 'TRANSFER_IN'].includes(r.subCategory) && day(r.Date) === e.date).map(portOf)])];
    }
    if (!where.length) where = Object.keys(cover);
    let hit = null;
    for (const p of where) {
      const fills = fillsOf(onDay.filter(r => portOf(r) === p && r.subCategory === (c.side === 'buy' ? 'BUY_STOCK' : 'SELL_STOCK') && !used.has(r)), c);
      if (fills) { fills.forEach(r => used.add(r)); hit = p; break; }
    }
    const waitingFor = hit ? [] : where.filter(p => !covers(p, e.date));
    found.set(e, { event: e, status: hit ? 'matched' : waitingFor.length ? 'waiting' : 'unmatched', portfolio: hit, waitingFor });
  });
  return claims.map(e => found.get(e));
}

/* ── היומן כולו ──
   rows, rawRows, splits — מ-loadInvest · entries — אוסף journal · history — סגירות
   לכל נייר · prices — { SYM: { price, asOf } } · settings — settings/journal ·
   map — settings/strategy.map · coveredTo — { תיק: עד איזה יום הקבצים מכסים };
   בלעדיו, התנועה האחרונה של התיק. symbols — רק הניירות האלה.
   מחזיר:
     trades — [{ symbol, accounts, active, trade, events, stops, risk, r, size, ret, remaining, splits, missing }]
              trade = מ-trades.js כמו שהוא. risk, r = null במה שאינו אקטיבי.
              size, ret, remaining — { min, max, sure }: להציג אותם ולא את trade.size
              ו-trade.ret, שתלויים בסדר השורות. מחירים ברמות ובסטופים:
              במחירים של היום.
     loose  — אירועים שאין להם טרייד: [{ event, account, reason, entry }], ר' whyLoose
     claims — [{ event, status, portfolio, waitingFor }], במחיר ובכמות כפי שנרשמו
     accounts — קבוצות התיקים · splitsFor(symbol) — הפיצולים של נייר */
export function journalTrades({ rows, rawRows = rows, entries = [], history = {}, prices = {}, splits = [], settings = null, map = null, coveredTo = null, symbols = null }) {
  const { accounts, from, skip } = journalSettings(settings), events = currentEvents(entries).filter(e => !symbols || symbols.includes(e.symbol));
  /* שעה, כשיש (IBKR), קובעת את הסדר בתוך היום; המנוע לוקח את סדר השורות.
     פיצול נשאר ראשון ביום שלו, גם כשהברוקר רשם אותו בערב (applyMarketSplits).
     withSplitEvents לפני המיון: יחס הפיצול נקרא מהשורה הראשונה, ובסדר אחר הוא יוצא מתיק אחר, מעוגל אחרת. */
  const ordered = [...withSplitEvents(rows)].sort(byOrder);
  const bySym = {};
  ordered.forEach(r => { const s = symOf(r); if (/^[A-Z]{1,5}$/.test(s)) (bySym[s] = bySym[s] || []).push(r); });

  const trades = [], loose = [], marketSplits = s => splitsOf(s, bySym[s] || [], splits);
  const shown = events.map(e => inTodayPrices(e, marketSplits(e.symbol)));
  Object.keys(bySym).filter(s => !symbols || symbols.includes(s)).sort().forEach(symbol => {
    const all = bySym[symbol], active = groupOf(symbol, map) === 'active', live = prices[symbol] || {};
    const rowSplits = splitEvents(all)[symbol] || [], mineEv = shown.filter(e => e.symbol === symbol);
    const groups = [...new Map(all.filter(r => r.category === 'STOCKS' || /^TRANSFER/.test(r.subCategory)).map(portOf).map(p => accountGroup(p, accounts)).map(g => [g.join('|'), g])).values()];
    const tradesOf = b => stockTrades(symbol, [...b.mine, ...b.fees], history[symbol] || [], { price: live.price || null, asOf: live.asOf, bench: history[BENCHMARK] || [] }).trades;
    const books = groups.map(group => ({ group, mine: all.filter(r => group.includes(portOf(r))), fees: [] }));
    books.forEach(b => { b.found = tradesOf(b); });
    followFees(books);
    books.filter(b => b.fees.length).forEach(b => { b.found = tradesOf(b); });
    books.forEach(({ group, mine, found }) => {
      /* מניות שהגיעו מקבוצה אחרת: מה שנכתב עליהן בתיק הקודם, עד יום ההעברה, ממשיך איתן */
      const came = mine.filter(r => r.subCategory === 'TRANSFER_IN' && !group.includes(r.OriginPortfolio)).map(r => ({ from: r.OriginPortfolio, until: day(r.Date) }));
      const holds = (a, date) => group.includes(a) || came.some(c => c.from === a && date <= c.until);
      const ends = bothOrders(symbol, mine), moved = mine.some(r => /^TRANSFER/.test(r.subCategory));
      const doubt = moved ? doubtDays(all, group, rowSplits) : [];
      found.forEach((t, i) => {
        const ev = mineEv.filter(e => e.accounts.some(a => { const d = belongs(e, a); return d && holds(a, d) && d >= t.start && (t.open || d <= t.end); }));
        const stops = ev.filter(e => e.stop), risk = active ? firstRisk(t, stops) : null;
        const skipped = skipOf(symbol, { ...t, accounts: group }, skip, map);
        trades.push({
          symbol, accounts: group, active, holds, trade: t, events: ev, stops, risk, r: risk && risk.amount ? t.pnl / risk.amount : null,
          ...ranges(t, i, ends, doubt), splits: marketSplits(symbol),
          skip: skipped, missing: skipped ? [] : missingOf(t, ev, active, from, holds),
        });
      });
    });
  });

  shown.forEach(e => {
    if (!e.accounts.length) { loose.push({ event: e, account: null, reason: 'noAccount' }); return; }
    e.accounts.forEach(account => {
      /* חיבור לתיק אחד מכסה גם את התיק השני של אותה קבוצה: זה אותו טרייד */
      const on = belongs(e, account), linked = t => (e.links || []).some(l => t.accounts.includes(l.account)) && t.accounts.includes(account);
      if (!trades.some(t => t.events.includes(e) && (linked(t) || (on && t.holds(account, on) && inTrade([t.trade], on))))) loose.push({ event: e, account, ...whyLoose(e, account, trades) });
    });
  });

  trades.forEach(t => { delete t.holds; });
  return { trades, loose, claims: claimStatuses(events, rows, rawRows, coveredTo), accounts, skip, splitsFor: marketSplits };
}
