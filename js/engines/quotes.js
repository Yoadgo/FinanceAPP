/* ================================================================
   QUOTES — מחירים בזמן אמת מ-Finnhub, ומיזוג עם תמונת הגיליון. טהור.

   Finnhub /quote מחזיר: c (מחיר אחרון) · d (שינוי) · dp (שינוי %) ·
   pc (סגירה קודמת) · t (זמן העסקה, שניות מאז 1970).
   נייר שאינו מוכר מחזיר c=0 — זה "אין מחיר", לא מחיר אפס.
   ================================================================ */
import { nyParts } from './marketHours.js';

export function parseFinnhubQuote(j) {
  if (!j || typeof j !== 'object') return null;
  const c = Number(j.c);
  if (!(c > 0)) return null;
  const pc = Number(j.pc);
  const dp = isFinite(Number(j.dp)) && j.dp !== null ? Number(j.dp) : (pc > 0 ? (c / pc - 1) * 100 : null);
  return { price: c, changePct: dp, prevClose: pc > 0 ? pc : null, at: Number(j.t) > 0 ? Number(j.t) * 1000 : null };
}

/* יום לוח בישראל של רגע נתון — ה-asOf של מחיר */
export function ilDay(ms) {
  const p = {};
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date(ms)).forEach(x => { p[x.type] = x.value; });
  return `${p.year}-${p.month}-${p.day}`;
}

/* ── "נכון ל-" ── מתי המחיר שעל המסך היה המחיר בבורסה.
   מחיר חי: זמן העסקה מ-Finnhub. גיליון: זמן העסקה שבגיליון (שעון ניו
   יורק), לא זמן המשיכה, כי גוגל מעכבת. בלי זמן עסקה: רק יום. */
export function nyMs(date, minutes) {
  const [y, m, d] = date.split('-').map(Number), guess = Date.UTC(y, m - 1, d, 0, minutes);
  const diff = ((nyParts(new Date(guess)).minutes - (((minutes % 1440) + 1440) % 1440) + 2160) % 1440) - 720;
  return guess - diff * 60000;
}

/* quote = מחיר מ-mergeQuotes, או null (אז הסגירה האחרונה בהיסטוריה) */
export function priceStamp(quote, history, tradeAt) {
  if (quote && quote.price > 0) {
    if (quote.src === 'live' && quote.at) return { at: quote.at, date: ilDay(quote.at), live: true };
    if (tradeAt && tradeAt.date === quote.asOf) { const at = nyMs(tradeAt.date, tradeAt.minutes); return { at, date: ilDay(at), live: false }; }
    return quote.asOf ? { at: null, date: quote.asOf, live: false } : null;
  }
  const last = history && history[history.length - 1];
  return last ? { at: null, date: last.date, live: false } : null;
}

/* למספר שמורכב מכמה ניירות: הזמן הישן ביותר, כדי לא להבטיח יותר ממה שיש */
export function oldestStamp(stamps) {
  const key = s => (s.at ? s.at : Date.parse(`${s.date}T23:59:59Z`));
  return stamps.filter(Boolean).reduce((a, s) => (!a || key(s) < key(a) ? s : a), null);
}

/* "16:42" היום, "29.12, 23:00" ביום אחר, "29.12" כשאין שעה */
export function stampText(stamp, now = Date.now()) {
  if (!stamp) return '';
  const short = `${Number(stamp.date.slice(8, 10))}.${Number(stamp.date.slice(5, 7))}`;
  if (!stamp.at) return short;
  const time = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(stamp.at));
  return stamp.date === ilDay(now) ? time : `${short}, ${time}`;
}

/* sheet = market/latest ({ prices:{SYM:{price,changePct,asOf}}, fx, asOf })
   live  = { SYM: { price, changePct, at } }
   → אותו מבנה כמו market/latest, כשמחיר חי גובר על הגיליון אם הוא
   חדש יותר. כל מחיר מסומן במקור שלו (src) ובזמן (at). */
export function mergeQuotes(sheet, live, now = Date.now()) {
  const prices = {};
  const sp = (sheet && sheet.prices) || {};
  const sheetAt = sheet && sheet.fetchedAt ? Date.parse(sheet.fetchedAt) : null;
  Object.entries(sp).forEach(([s, v]) => { prices[s] = { ...v, src: 'sheet', at: sheetAt }; });
  Object.entries(live || {}).forEach(([s, q]) => {
    if (!q || !(q.price > 0)) return;
    const cur = prices[s];
    /* הגיליון מעוכב (~20 דק' מגוגל), ולכן זמן המשיכה שלו אינו זמן המחיר.
       מחיר חי נדחה רק אם הוא ישן בחצי שעה ויותר מהמשיכה — כלומר באמת
       מיום/סשן קודם. */
    if (cur && cur.at && q.at && q.at < cur.at - 30 * 60000) return;
    prices[s] = { price: q.price, changePct: q.changePct, asOf: ilDay(q.at || now), at: q.at || now, src: 'live' };
  });
  const liveCount = Object.values(prices).filter(p => p.src === 'live').length;
  return { ...(sheet || {}), prices, liveCount };
}
