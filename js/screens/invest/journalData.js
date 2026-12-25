/* ================================================================
   JOURNAL DATA — טעינה, שמירה ותמונות של יומן המסחר. משותף למסך היומן,
   לכרטיס הנייר, לבית ולקליטה, כדי שכולם יציגו אותם טריידים.
   ================================================================ */
import { h } from '../../ui/dom.js';
import * as store from '../../core/store.js';
import * as live from '../../core/live.js';
import { loadInvest, loadMarket } from './data.js';
import { priceFrom } from '../../engines/holdingsSummary.js';
import { stockBars } from '../../engines/trades.js';
import { journalTrades, journalSettings } from '../../engines/journalTrades.js';
import { journalView, removal } from '../../engines/journalView.js';

export async function loadJournal() {
  const [inv, market, docs, settings, plan] = await Promise.all([
    loadInvest(), loadMarket(), store.list('journal', { includeVoided: true }), store.get('settings', 'journal'), store.get('settings', 'strategy').catch(() => null), live.ready().catch(() => null)]);
  const latest = live.snapshot().data, map = plan ? plan.map : null, prices = {};
  Object.keys({ ...market.history, ...((latest && latest.prices) || {}) }).forEach(s => { const q = priceFrom(latest && latest.prices ? latest.prices[s] : null, market.history[s]); if (q) prices[s] = q; });
  const entries = docs.filter(e => !e.voided), J = journalTrades({ rows: inv.rows, rawRows: inv.rawRows, entries, history: market.history, prices, splits: inv.splits, settings, map });
  return { inv, market, prices, entries, ids: new Set(docs.map(e => e.id)), ...journalView(J, { rows: inv.rows, prices, from: journalSettings(settings).from, map }) };
}

/* שורה לכל יום מסחר, עם המחיר החי ביום האחרון. לא נוגע בכמויות. */
export function barsOf(D, symbol) {
  const closes = D.market.history[symbol] || [], q = D.prices[symbol], last = closes.length ? closes[closes.length - 1].date : '';
  const all = q && q.asOf && q.asOf >= last ? [...closes.filter(c => c.date < q.asOf), { date: q.asOf, close: q.price }] : closes;
  return all.length > 5 ? stockBars(all, []) : [];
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
