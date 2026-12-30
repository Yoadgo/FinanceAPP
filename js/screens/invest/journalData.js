/* ================================================================
   JOURNAL DATA — טעינה, שמירה ותמונות של יומן המסחר. משותף למסך היומן,
   לכרטיס הנייר, לבית ולקליטה, כדי שכולם יציגו אותם טריידים.
   ================================================================ */
import { isLine, lineValues } from '../../engines/levels.js';
import { h } from '../../ui/dom.js';
import { shrinkImage } from '../../ui/imageShrink.js';
import * as store from '../../core/store.js';
import * as live from '../../core/live.js';
import { loadInvest, loadMarket } from './data.js';
import { candles } from '../../core/market.js';
import { withCandles } from '../../engines/candles.js';
import { agentFile, goneKeys } from '../../engines/inbox.js';
import { priceFrom } from '../../engines/holdingsSummary.js';
import { stockBars } from '../../engines/trades.js';
import { journalTrades, journalSettings, tickerSkip, withSkip, skipKey } from '../../engines/journalTrades.js';
import { journalView, removal, readProposals, proposalId, attachProposals, pictureKey, withPicture } from '../../engines/journalView.js';

/* ── ההצעות מהצילומים ── settings/journalProposals: items.<מזהה> = { ...ההצעה } או
   { ...ההצעה, no: true } (נדחתה). משותף לכל המכשירים. הצעה שאושרה היא מסמך ביומן. */
const BOX = 'journalProposals', keyOf = id => String(id).replace(/\./g, '_');
const boxFile = (box, no) => ({ v: 1, proposals: Object.values((box && box.items) || {}).filter(p => p && !p.gone && !!p.no === no) });
async function patchBox(fields) {
  if (!(await store.get('settings', BOX))) await store.put('settings', BOX, { items: {} });
  await store.patch('settings', BOX, fields);
}
async function savePicture(data) {
  const [head, body] = data.split(','), bytes = Uint8Array.from(atob(body), c => c.charCodeAt(0));
  const small = await shrinkImage(new Blob([bytes], { type: head.slice(5, head.indexOf(';')) }));
  return store.putImage(small.blob, small);
}
/* קובץ → המסד. הצעה שנדחתה או אושרה לא חוזרת; הצעה שתוקנה מחליפה את הקודמת. מחזיר כמה מחכות מהקובץ */
export async function storeProposals(json, { auto = false } = {}) {
  const [box, docs] = await Promise.all([store.get('settings', BOX), store.list('journal', { includeVoided: true })]);
  const known = new Set([...docs.map(e => e.id), ...boxFile(box, true).proposals.map(proposalId)]);
  const fresh = readProposals(json, known).map(p => ({ ...json.proposals.find(x => x && String(x.id) === p.id), id: p.id }));
  const items = {};
  for (const p of fresh) {
    const key = pictureKey(p), had = box && box.items && box.items[keyOf(p.id)];
    const id = !key ? null : had && had.pictureKey === key ? had.pictureId : await savePicture(p.picture);      // אותו קובץ שוב: לא מעלים שוב
    items[`items.${keyOf(p.id)}`] = JSON.parse(JSON.stringify({ ...withPicture(p, id), ...(auto ? { auto } : {}) }));
  }
  if (fresh.length) await patchBox(items);
  return fresh.length;
}
/* כמה הצעות מחכות, בלי לטעון את כל היומן ובלי לכתוב כלום */
export async function countProposals() {
  const [box, docs, settings, plan] = await Promise.all([store.get('settings', BOX), store.list('journal', { includeVoided: true }), store.get('settings', 'journal'), store.get('settings', 'strategy').catch(() => null)]);
  return relevant(readProposals(boxFile(box, false), new Set(docs.map(e => e.id))), settings, plan && plan.map).length;
}
/* הצעה לנייר שסומן ללא תיעוד לא מחכה לאישור */
const relevant = (list, settings, map) => { const { skip } = journalSettings(settings); return list.filter(p => !p.event.symbol || !tickerSkip(p.event.symbol, skip, map)); };

/* ── ללא תיעוד ── what: trade · ticker · back · core. "ליבה" הוא אותו שיוך של מסך האסטרטגיה */
export async function setSkip(t, what) {
  const doc = await store.get('settings', 'journal');
  if (what === 'core') {
    const plan = await store.get('settings', 'strategy');
    await store.put('settings', 'strategy', { map: { ...((plan && plan.map) || {}), [t.symbol]: 'core' } }, { isNew: !plan });
    const tickers = { ...(doc && doc.skip && doc.skip.tickers) };
    if (tickers[skipKey(t.symbol)] !== false) return;
    delete tickers[skipKey(t.symbol)];
    return store.patch('settings', 'journal', { skip: { ...doc.skip, tickers } });
  }
  const skip = withSkip(doc && doc.skip, what, t);
  return doc ? store.patch('settings', 'journal', { skip }) : store.put('settings', 'journal', { skip });
}
export const dropProposals = (ids, no = true) => (ids.length ? patchBox(Object.fromEntries(ids.map(id => [`items.${keyOf(id)}.no`, no]))) : Promise.resolve());

/* ההצעות שסוכן היומן שלח לבד (דרך הרובוט לתיבה) → אותה תיבת הצעות כמו מקובץ.
   שום דבר לא נכנס ליומן בלי אישור. כישלון לא עוצר את היומן. */
let pulling = null;
const pullAgent = () => pulling || (pulling = readAgent().catch(e => console.warn('הצעות הסוכן לא נטענו', e)).finally(() => { pulling = null; }));
async function readAgent() {
  const [index, box] = await Promise.all([store.get('inbox', 'journal'), store.get('settings', BOX)]);
  if (!index || (box && box.agentHash === index.hash)) return;
  const docs = await Promise.all(index.ids.map(id => store.get('inbox', `journal-${id}`))), file = agentFile(docs);
  if (!file) return;
  await storeProposals(file, { auto: true });
  const now = await store.get('settings', BOX);
  await patchBox({ agentHash: index.hash, ...Object.fromEntries(goneKeys(now && now.items, index.ids).map(k => [`items.${k}.gone`, true])) });
}

export async function loadJournal() {
  const [inv, market, docs, settings, plan, box] = await Promise.all([
    loadInvest(), loadMarket(), store.list('journal', { includeVoided: true }), store.get('settings', 'journal'), store.get('settings', 'strategy').catch(() => null), pullAgent().then(() => store.get('settings', BOX)).catch(() => null), live.ready().catch(() => null)]);
  return build({ inv, market, docs, settings, plan, box });
}

/* החישוב לבדו, בלי טעינה: D.reprice() אותם נתונים במחירים של עכשיו */
function build(input0) {
  const { inv, market, docs, settings, plan, box } = input0;
  const latest = live.snapshot().data, map = plan ? plan.map : null, prices = {};
  Object.keys({ ...market.history, ...((latest && latest.prices) || {}) }).forEach(s => { const q = priceFrom(latest && latest.prices ? latest.prices[s] : null, market.history[s]); if (q) prices[s] = q; });
  const entries = docs.filter(e => !e.voided), input = { rows: inv.rows, rawRows: inv.rawRows, entries, history: market.history, prices, splits: inv.splits, settings, map };
  const V = journalView(journalTrades(input), { rows: inv.rows, prices, from: journalSettings(settings).from, map });
  const waiting = relevant(readProposals(boxFile(box, false), new Set(docs.map(e => e.id))), settings, map), good = waiting.filter(p => !p.problems.length && p.event.accounts.length);
  const tried = good.length ? journalTrades({ ...input, entries: [...entries, ...good.map(p => ({ ...p.event, id: proposalId(p), createdAt: Date.now() }))], symbols: [...new Set(good.map(p => p.event.symbol))] }).trades : [];
  const D = { inv, market, prices, entries, reprice: () => build(input0), ...V, waiting: attachProposals(V.list, waiting, tried) };
  V.list.forEach(t => {
    const lines = [...t.events, ...t.suggest.map(s => s.shown)].flatMap(e => e.levels || []).filter(isLine);
    if (lines.length) { const dates = barsOf(D, t.symbol).map(b => b.date); lines.forEach(l => LINES.set(l.line, { ...lineValues(l.line, dates, t.start, t.open ? '' : t.end), open: t.open })); }
  });
  return D;
}
/* הערכים של קו משופע, לתצוגה בלבד: לא נשמרים ביומן */
const LINES = new WeakMap();
export const valuesOf = l => LINES.get(l.line) || null;

/* שורה לכל יום מסחר, עם המחיר החי ביום האחרון. לא נוגע בכמויות. */
export function barsOf(D, symbol) {
  const closes = D.market.history[symbol] || [], q = D.prices[symbol], last = closes.length ? closes[closes.length - 1].date : '';
  const all = q && q.asOf && q.asOf >= last ? [...closes.filter(c => c.date < q.asOf), { date: q.asOf, close: q.price }] : closes;
  return all.length > 5 ? withCandles(stockBars(all, []), CANDLES[symbol]) : [];
}
/* הנרות מגיעים אחרי המסך: onReady נקרא פעם אחת, רק כשהגיע משהו */
let CANDLES = {};
export function whenCandles(onReady) {
  if (Object.keys(CANDLES).length) return;
  candles().then(c => { if (Object.keys(c).length) { CANDLES = c; onReady(); } });
}

/* כל האירועים של שמירה אחת נכתבים יחד, או שאף אחד. ids — מזהה קבוע (הצעת סוכן) */
const newId = () => `jt-${Date.now().toString(36)}-${crypto.randomUUID().slice(0, 8)}`;
export const saveEvents = (events, ids = []) => store.putMany('journal', events.map((data, i) => ({ id: ids[i] || newId(), data })));
export const voidEvents = events => Promise.all(events.map(e => store.voidDoc('journal', e.id)));
/* מחיקה מהתיקים accounts בלבד. הנוסח נקרא מהמסד, כי מה שמוצג מותאם לפיצולים */
export async function removeEvents(events, accounts) {
  const R = removal(events, accounts, (await store.list('journal', { includeVoided: true })).filter(e => !e.voided));
  if (R.events.length) await saveEvents(R.events);
  await voidEvents(R.voids);
}

/* ── תמונות ── מזהה = במסד, נטענת פעם אחת. קישור TradingView = התמונה של הצילום
   ששיתפת; אם היא לא נטענת נשאר הקישור. */
const TV = /^https:\/\/(?:www\.)?tradingview\.com\/x\/(\w+)\/?$/;
export const tvLink = text => { const m = String(text || '').match(/https?:\/\/(?:www\.)?tradingview\.com\/x\/(\w+)/); return m ? `https://www.tradingview.com/x/${m[1]}/` : null; };
const blobs = new Map();
export function picture(id, alt = 'הצילום שלך') {
  const box = h('span', { class: 'jr-pic' }), img = h('img', { alt, loading: 'lazy' });
  if (/^https:/.test(id)) {
    const m = id.match(TV), link = h('a', { href: id, target: '_blank', rel: 'noopener noreferrer' }, m ? img : 'הקישור לתמונה');
    if (m) { img.addEventListener('error', () => { link.replaceChildren('הצילום ב-TradingView'); }); img.src = `https://s3.tradingview.com/snapshots/${m[1][0].toLowerCase()}/${m[1]}.png`; }
    box.append(link);
    return box;
  }
  box.textContent = 'טוען תמונה…';
  if (!blobs.has(id)) blobs.set(id, store.getImage(id).then(b => (b ? URL.createObjectURL(b) : null)));
  blobs.get(id).then(url => {
    if (!url) { box.textContent = 'התמונה לא נמצאה'; return; }
    img.src = url; box.replaceChildren(h('a', { href: url, target: '_blank', rel: 'noopener' }, img));
  }, () => { blobs.delete(id); box.textContent = 'התמונה לא נטענה'; });
  return box;
}
