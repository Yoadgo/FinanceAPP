/* ================================================================
   PERIODS — "כמה הרווחתי" ביום, בשבוע ובחודש. טהור.
   (יועד, 1.10.2026: שינוי בשווי פחות הפקדות; דולר עם מתג לשקל.)

   השיטה — מבוססת אחזקות, לא יתרת מזומן:
     רווח ביום d = שווי האחזקות בסוף d − שווי האחזקות בסוף היום הקודם
                   + כל הכסף שנכנס לחשבון מהשקעה ב-d (מכירות, דיבידנדים)
                   − כל הכסף שיצא ממנה (קניות כולל עמלה, מס, ריבית, דמי טיפול)
   כך הפקדה או משיכה לא נספרות כרווח: הן לא נוגעות באחזקות. וקנייה לא
   "מורידה" את הרווח: השווי עולה בדיוק בסכום שיצא (פחות העמלה — שהיא
   באמת הפסד של אותו יום).
   רווח תקופה = סכום הימים שלה — לכן יום + יום = שבוע, ושבוע + שבוע = חודש.

   שקלים: כל סכום מומר בשער של היום שלו, ושווי האחזקות בשער של סוף
   היום. לכן ההפרש כולל את תנועת הדולר — מכוון (כך נמדד כסף בשקלים).
   מה לא נכלל: הפרשי שער על מזומן שיושב בחשבון (אין לנו יתרות מזומן
   לפי מטבע), והמרות מט"ח (הן החלפת כסף, לא רווח).

   פיצולים: ההיסטוריה של גוגל מותאמת לפיצולים לאחור (GOOGL ב-2022 מופיע
   כ-$112, לא $2,243), אבל הכמויות בתנועות לפני הפיצול הן הכמויות דאז.
   לכן כל כמות מוכפלת ביחס של הפיצולים שאחרי היום הנמדד — אחרת יום
   הפיצול נראה כמו רווח של פי 20. היחס נמדד בתיק אחד (splitEvents), לא
   על כל התיקים יחד: איחוד שנרשם רק באחד מהם היה נותן יחס שגוי. ואם
   בתיק אחר האיחוד לא נרשם, הכמות שלו "קופצת" ביום האירוע — זה חור
   ברישום ולא רווח, ולכן הקפיצה מנוטרלת מהרווח ומסומנת (splitGap).

   מחיר חסר: נייר בלי סגירה ביום מסוים מוערך לפי המחיר האחרון הידוע —
   הסגירה האחרונה או מחיר העסקה האחרונה, המאוחר מביניהם. אף פעם לא
   חוזרים ממחיר חדש למחיר ישן יותר: עד 22.12.2026 סגירה בת יותר מ-7
   ימים הוחלפה במחיר עסקה ישן, ונוצרו ימי הפסד שלא היו. נייר בלי סגירה
   מ-7 הימים האחרונים מסומן "חסר מחיר" (missingPx), וגם היום שבו הגיע
   המחיר החדש — כי הרווח שלו שייך לכל הימים החסרים.

   מס רווח הון: תשלום ("מס לשלם") הוא עלות ביום שלו, וזיכוי ("מגן מס")
   הוא החזר ביום שלו — לאורך תקופה הם מתקזזים לנטו (ר' engines/friction.js).
   ================================================================ */
import { splitEvents } from './splits.js';
import { movedQty } from './transfers.js';

const num = v => parseFloat(String(v ?? '').replace(/[^\d.-]/g, '')) || 0;
const DAY = 86400000;
const iso = t => new Date(t).toISOString().slice(0, 10);
const dnum = s => Math.floor(Date.parse(`${s}T00:00:00Z`) / DAY);
const symOf = r => String(r.Symbol || '').trim().toUpperCase();
const isTicker = s => /^[A-Z]{1,5}$/.test(s);

/* תזרים של שורה: { usd, ils } — חיובי = נכנס לחשבון מהשקעה. */
function flowOf(r) {
  const sub = r.subCategory, fx = num(r.TotalFX), ils = num(r.TotalILS), q = Math.abs(num(r.Qty));
  if (r.category === 'STOCKS') return fx ? { usd: fx, ils: 0 } : { usd: 0, ils };
  if (sub === 'CASH_DIVIDEND' || sub === 'DIVIDEND_TAX' || sub === 'CAPITAL_GAIN_TAX' || sub === 'BROKER_CREDIT'
    || sub === 'CREDIT_INTEREST' || sub === 'DEBIT_INTEREST' || sub === 'MGMT_FEE') {
    if (fx) return { usd: fx, ils: 0 };
    if (ils) return { usd: 0, ils };
    return { usd: 0, ils: sub === 'DEBIT_INTEREST' || sub === 'MGMT_FEE' ? -q : q };
  }
  if (sub === 'TAX_PAYMENT') return { usd: 0, ils: -q };
  if (sub === 'TAX_PROVISION') return { usd: 0, ils: q };               // זיכוי מגן מס
  return null;                                                            // הפקדות, המרות, מס עתידי, איפוס
}

/* rows — שורות מנוע מסווגות. history — { SYM: [{date, close}] } ממוין.
   fx — { rateOn(date) } (חובה לשקלים). to — יום אחרון (ברירת מחדל: הסגירה
   האחרונה הידועה). מחזיר ימי מסחר עם רווח, ושווי בסוף כל יום. */
export function dailyPnl(rows, history, { fx = null, to = null } = {}) {
  const events = rows.map(r => ({ r, date: String(r.Date).slice(0, 10) })).filter(e => /^\d{4}-\d{2}-\d{2}$/.test(e.date)).sort((a, b) => a.date.localeCompare(b.date));
  if (!events.length) return { days: [], fallbackDays: 0, missingFx: [] };
  const lastClose = Object.values(history || {}).reduce((m, a) => (a.length && a[a.length - 1].date > m ? a[a.length - 1].date : m), '');
  const end = to || lastClose || events[events.length - 1].date;
  const start = events[0].date;

  /* הסגירה האחרונה ביום או לפניו: { date, close } — מצביע עולה לכל נייר */
  const ptr = {};
  const closeOn = (sym, d) => {
    const a = history[sym]; if (!a || !a.length) return null;
    let i = ptr[sym] ?? -1;
    while (i + 1 < a.length && a[i + 1].date <= d) i++;
    ptr[sym] = i;
    return i < 0 ? null : a[i];
  };

  const splits = splitEvents(rows);                                    // { SYM: [{ date, ratio }] }, יחס לפי תיק
  /* כמה פיצולים עוד יקרו אחרי היום d — מכפיל לכמות (ומחלק למחיר עסקה) */
  const factor = (s, d) => (splits[s] || []).reduce((f, x) => (x.date > d ? f * x.ratio : f), 1);

  const qty = {}, lastTrade = {};                                     // lastTrade: { date, px } מותאם פיצול
  const missing = new Set();
  const openGap = {};                                                  // כמה מניות מותאמות עוד לא מוסברות ברישום
  const rate = d => { if (!fx) return null; try { return fx.rateOn(d); } catch (e) { missing.add(d); return null; } };
  const days = [];
  let ei = 0, prevMv = 0, prevMvIls = 0, prevByS = {}, prevPx = {}, prevRate = null, prevDate = null, prevStale = new Set(), fallbackDays = 0;
  for (let t = dnum(start); t <= dnum(end); t++) {
    const d = iso(t * DAY);
    const dow = new Date(t * DAY).getUTCDay();
    let flowUsd = 0, flowIls = 0;
    const bySymFlow = {}, other = { usd: 0, ils: 0 };
    const startQty = { ...qty }, splitDelta = {}, moved = {}, lastSeen = {};
    let had = false;
    while (ei < events.length && events[ei].date === d) {
      const { r } = events[ei++]; had = true;
      const s = symOf(r);
      if (r.subCategory === 'SPLIT') { if (isTicker(s)) { qty[s] = (qty[s] || 0) + num(r.Qty); splitDelta[s] = (splitDelta[s] || 0) + num(r.Qty); } continue; }   // חתום: איחוד מוריד
      if (r.category === 'STOCKS' && isTicker(s)) {
        const q = Math.abs(num(r.Qty));
        qty[s] = (qty[s] || 0) + (r.subCategory === 'BUY_STOCK' ? q : -q);
        if (num(r.ExecutionRate) > 0) lastTrade[s] = { date: d, px: num(r.ExecutionRate) / factor(s, d) };   // מותאם פיצול, כמו ההיסטוריה
      }
      if (movedQty(r) && isTicker(s)) { qty[s] = (qty[s] || 0) + movedQty(r); moved[s] = (moved[s] || 0) + movedQty(r); lastSeen[s] = r.LastTrade; continue; }
      const f = flowOf(r); if (!f) continue;
      flowUsd += f.usd; flowIls += f.ils;
      if (r.category === 'STOCKS' && isTicker(s)) { const x = (bySymFlow[s] = bySymFlow[s] || { usd: 0, ils: 0 }); x.usd += f.usd; x.ils += f.ils; }
      else { other.usd += f.usd; other.ils += f.ils; }
    }
    /* העסקה האחרונה בכל התיקים, ולא רק בתיק שמוצג: שני צדי ההעברה באותו מחיר */
    Object.entries(lastSeen).forEach(([s, t]) => { if (t && !(lastTrade[s] && lastTrade[s].date > t.date)) lastTrade[s] = { date: t.date, px: t.px / factor(s, t.date) }; });
    if ((dow === 0 || dow === 6) && !had) continue;                // סוף שבוע בלי תנועות

    let mv = 0;
    const byS = {}, pxS = {}, stale = new Set();
    Object.entries(qty).forEach(([s, q]) => {
      if (Math.abs(q) < 1e-9 && !moved[s]) return;
      const f = factor(s, d);
      const c = closeOn(s, d), tr = lastTrade[s];
      const px = c && (!tr || c.date >= tr.date) ? c.close : tr ? tr.px : 0;
      /* מניות שעברו לתיק או ממנו: לפי השווי של היום, כמו כסף שנכנס או יצא. בכל
         התיקים יחד moved = 0. */
      if (moved[s]) { const v = -moved[s] * f * px; flowUsd += v; const x = (bySymFlow[s] = bySymFlow[s] || { usd: 0, ils: 0 }); x.usd += v; }
      if (Math.abs(q) < 1e-9) return;
      if (!c || dnum(d) - dnum(c.date) > 7) stale.add(s);
      pxS[s] = px; byS[s] = q * f * px; mv += q * f * px;
    });
    const missingPx = [...new Set([...stale, ...[...prevStale].filter(s => Math.abs(startQty[s] || 0) > 1e-9)])].sort();
    if (missingPx.length) fallbackDays++;

    /* קפיצה בכמות סביב פיצול שלא נרשם בכל התיקים: הכמות המותאמת של אתמול,
       לפי הרישום של היום, פחות מה שהיא הייתה אתמול. רישום מלא → 0. */
    const gap = {}, splitGap = [];
    let gapUsd = 0;
    Object.keys(splits).forEach(s => {
      const q0 = startQty[s] || 0;
      if (Math.abs(q0) < 1e-9 || !(prevPx[s] > 0)) return;
      const was = q0 * factor(s, prevDate), now = (q0 + (splitDelta[s] || 0)) * factor(s, d);
      const g = (now - was) * prevPx[s];
      if (Math.abs(g) < 1e-9) return;
      gap[s] = g; gapUsd += g;
      if (Math.abs(now - was) > 0.005 * Math.abs(was)) { splitGap.push(s); openGap[s] = (openGap[s] || 0) + now - was; }
    });

    const rt = rate(d);
    const pnlUsd = mv - prevMv - gapUsd + flowUsd + (rt ? flowIls / rt : 0);
    const mvIls = rt ? mv * rt : null;
    const pnlIls = rt && prevMvIls !== null ? mvIls - prevMvIls - (gapUsd ? gapUsd * prevRate : 0) + flowUsd * rt + flowIls : null;
    /* תרומה לכל נייר: שינוי בשווי שלו + התזרים שלו */
    const contrib = {};
    new Set([...Object.keys(byS), ...Object.keys(prevByS), ...Object.keys(bySymFlow)]).forEach(s => {
      const c = (byS[s] || 0) - (prevByS[s] || 0) - (gap[s] || 0) + ((bySymFlow[s] && bySymFlow[s].usd) || 0) + (rt && bySymFlow[s] ? bySymFlow[s].ils / rt : 0);
      if (Math.abs(c) > 1e-9) contrib[s] = c;
    });
    const otherUsd = other.usd + (rt ? other.ils / rt : 0);
    days.push({ date: d, mv, mvIls, pnlUsd, pnlIls, prevMv, contrib, bySym: byS, otherUsd, fallback: missingPx.length > 0, missingPx, splitGap });
    prevMv = mv; prevMvIls = mvIls; prevByS = byS; prevPx = pxS; prevRate = rt; prevDate = d; prevStale = stale;
  }
  /* נרשם בסוף בכל התיקים, רק בימים שונים — הקפיצות התקזזו ואין מה לסמן */
  days.forEach(x => { x.splitGap = x.splitGap.filter(s => Math.abs(openGap[s]) > 0.01); });
  return { days, fallbackDays, missingFx: [...missing].sort() };
}

/* מפתח תקופה: יום · שבוע (מתחיל בשני) · חודש */
export function periodKey(date, res) {
  if (res === 'day') return date;
  if (res === 'month') return date.slice(0, 7);
  const t = dnum(date), dow = (new Date(t * DAY).getUTCDay() + 6) % 7;     // שני = 0
  return iso((t - dow) * DAY);
}

/* ימים → תקופות בטווח [from, to]. cur: 'usd' | 'ils'. */
export function aggregate(days, { res = 'day', from = '0000', to = '9999', cur = 'usd' } = {}) {
  const pick = d => (cur === 'ils' ? d.pnlIls : d.pnlUsd);
  const B = new Map();
  days.filter(d => d.date >= from && d.date <= to).forEach(d => {
    const k = periodKey(d.date, res);
    const b = B.get(k) || { key: k, from: d.date, to: d.date, pnl: 0, complete: true, days: 0, contrib: {}, otherUsd: 0, fallback: false, missingPx: [], splitGap: [] };
    const v = pick(d);
    if (v === null) b.complete = false; else b.pnl += v;
    b.to = d.date; b.days++;
    b.otherUsd += d.otherUsd; b.fallback = b.fallback || d.fallback;
    ['missingPx', 'splitGap'].forEach(k2 => (d[k2] || []).forEach(s => { if (!b[k2].includes(s)) b[k2].push(s); }));
    Object.entries(d.contrib).forEach(([s, c]) => { b.contrib[s] = (b.contrib[s] || 0) + c; });
    B.set(k, b);
  });
  /* התשואה באחוזים לא כאן: periodsView.js, מאותו מדד TWR כמו "ביצועים מול מדד".
     (עד 23.12.2026 היה כאן רווח ÷ (שווי + מחצית הקניות): מסחר רב הקטין את האחוז.) */
  const list = [...B.values()].map(b => ({ ...b, pnl: b.complete ? b.pnl : null }));
  const vals = list.filter(b => b.pnl !== null);
  const total = vals.length === list.length ? vals.reduce((s, b) => s + b.pnl, 0) : null;
  const best = vals.reduce((m, b) => (!m || b.pnl > m.pnl ? b : m), null);
  const worst = vals.reduce((m, b) => (!m || b.pnl < m.pnl ? b : m), null);
  return { periods: list, total, best, worst, positive: vals.filter(b => b.pnl > 0).length, count: list.length };
}
