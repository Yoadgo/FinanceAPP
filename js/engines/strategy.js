/* ================================================================
   STRATEGY — "האם כל חלק באסטרטגיה עושה את העבודה שלו". טהור.

   (יועד, 2.10.2026: "יש לי את הליבה (IVV ו-QQQ), מניית טווח ארוך שהיא
   טסלה, קריפטו, וכל השאר זה מסחר אקטיבי. זו האסטרטגיה שלי שאני גם רוצה
   לבדוק." והשאלה שמאחוריה: "אני עובד קשה כדי שהמסחר האקטיבי ישפר את
   ההכנסות שלי" — האם הוא משפר.)

   ארבע קבוצות. כל נייר שייך לאחת. ברירת המחדל: מה שלא הוגדר — מסחר
   אקטיבי. מניה שקשורה לקריפטו אבל נסחרת (IREN, BMNR) היא מסחר, לא
   קריפטו: כך המספר של המסחר משקף את כל ההחלטות. שיוך אחר נשמר
   ב-settings/strategy ודורס את ברירת המחדל.

   המספר הראשי לכל קבוצה (נבחר 2.10): נטו מול המדד.
     רווח נטו   = Σ התרומה היומית של הניירות שלה (engines/periods.js:
                  שינוי בשווי + מכירות − קניות כולל עמלה).
     המדד היה   = "אילו הכסף היה נשאר במדד, בלי לגעת בו" (יועד, 26.12.2026):
                  כל קנייה קונה מדד באותו סכום וביום שלה, ומוכרת אותו ביום
                  שבו המניות האלה נמכרו (FIFO). בטווח נספר רק מה שהמדד עשה
                  בתוך הטווח.
     יתרון      = רווח נטו − המדד היה.

   זו אותה שיטה כמו engines/efficiency.js (כרטיס הנייר, ביצועים מול מדד):
   על כל ההיסטוריה שני המנועים נותנים אותו "המדד היה" (בדיקה). עד 26.12 נמדד
   כאן אחרת: שווי הנייר בתחילת כל יום × תשואת המדד באותו יום. שם הבסיס גדל
   עם המניה, כלומר "המדד" הרוויח יותר כשהמניה עלתה, וזו לא השאלה. באותו נייר
   שני המסכים הראו מספרים שונים, לפעמים בסימן הפוך.

   הנחות שנאמרות בקול:
   • קנייה ומכירה באותו יום: לכסף אין "לילה" במדד, ולכן המדד = 0 לעסקה.
   • המדד נקרא לפי סגירה: הסגירה האחרונה עד יום הקנייה, ועד יום המכירה.
   • קנייה מלפני תחילת ההיסטוריה של המדד לא נמדדת, ונספרת ב-benchMissing.
   • המדד לא משלם עמלות — ההשוואה נוטה מעט לטובת המדד בקבוצה שנסחרת הרבה,
     וזה בדיוק המחיר האמיתי של המסחר.
   • מס לא מיוחס לקבוצה (הוא נטו לכל תיק ושנה) — הוא ב"מס ועמלות".
   • דיבידנדים, ריבית ודמי טיפול לא מיוחסים לנייר — מוצגים בשורה נפרדת.
   ================================================================ */
import { PortfolioEngine } from './fifo.js';
import { measuredAtMove } from './transfers.js';

const num = v => parseFloat(String(v ?? '').replace(/[^\d.-]/g, '')) || 0;
const DAY = 86400000;
const dnum = s => Math.floor(Date.parse(`${s}T00:00:00Z`) / DAY);
const isTicker = s => /^[A-Z]{1,5}$/.test(s);

export const GROUPS = [
  { id: 'core', label: 'ליבה', hint: 'מדדים בהחזקה' },
  { id: 'long', label: 'טווח ארוך', hint: 'מניה בהחזקה לשנים' },
  { id: 'crypto', label: 'קריפטו', hint: 'קרנות קריפטו בהחזקה' },
  { id: 'active', label: 'מסחר אקטיבי', hint: 'כל השאר: כניסות ויציאות' },
];
const IDS = new Set(GROUPS.map(g => g.id));
export const DEFAULT_MAP = { IVV: 'core', QQQ: 'core', TSLA: 'long', IBIT: 'crypto', ETHA: 'crypto' };

/* הקבוצה של נייר. map — מה שנשמר ב-settings/strategy (דורס את ברירת המחדל). */
export function groupOf(sym, map) {
  const g = (map && map[sym]) || DEFAULT_MAP[sym];
  return IDS.has(g) ? g : 'active';
}

/* days    — הפלט של dailyPnl (כולל bySym: שווי כל נייר בסוף היום).
   history — { SYM: [{date, close}] } ממוין.
   rows    — שורות המנוע (לספירת עסקאות ועמלות).
   from/to — טווח, כולל. map — שיוך שנשמר. bench — המדד.            */
export function strategy(days, history, rows, { from = '0000', to = '9999', map = null, bench = 'IVV' } = {}) {
  const B = ((history && history[bench]) || []).filter(x => x.close > 0);
  const closeAt = d => {                                   // הסגירה האחרונה של המדד עד היום הזה
    let lo = 0, hi = B.length - 1, best = null;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (B[mid].date <= d) { best = B[mid].close; lo = mid + 1; } else hi = mid - 1; }
    return best;
  };

  const S = {};
  const get = s => (S[s] = S[s] || { symbol: s, group: groupOf(s, map), pnl: 0, bench: 0, capDays: 0, mvStart: 0, mvEnd: 0, buys: 0, sells: 0, fees: 0, months: {} });
  const month = (o, k) => (o.months[k] = o.months[k] || { key: k, pnl: 0, bench: 0 });

  let prevDay = null, n = 0, benchMissing = 0, fallbackDays = 0, other = 0, first = null, last = null;
  (days || []).forEach(d => {
    if (d.date >= from && d.date <= to) {
      const k = d.date.slice(0, 7), start = (prevDay && prevDay.bySym) || {};
      if (!first) { first = d.date; Object.entries(start).forEach(([s, v]) => { get(s).mvStart = v; }); }
      last = d; n++;
      if (d.fallback) fallbackDays++;
      Object.entries(start).forEach(([s, v]) => { if (Math.abs(v) >= 1e-9) get(s).capDays += v; });
      Object.entries(d.contrib || {}).forEach(([s, c]) => { const o = get(s); o.pnl += c; month(o, k).pnl += c; });
      other += d.otherUsd || 0;
    }
    prevDay = d;
  });
  if (last) Object.entries(last.bySym || {}).forEach(([s, v]) => { get(s).mvEnd = v; });

  /* המדד: כל פרוסת FIFO היא סכום שנכנס למדד ביום הקנייה ויצא ביום המכירה. ביום d
     היא מוסיפה את מה שהמדד עשה מהיום הקודם ברשימה (או מיום הקנייה) ועד d (או יום
     המכירה), כך שסכום הימים = מה שהמדד עשה בחלון של הפרוסה, חתוך לטווח. */
  const inRange = (days || []).map((d, i) => ({ date: d.date, prev: i ? days[i - 1].date : null })).filter(d => d.date >= from && d.date <= to);
  if (inRange.length) PortfolioEngine.computeLotSlices(measuredAtMove(rows || [], history || {})).forEach(sl => {
    const buy = String(sl.buyDate).slice(0, 10), sell = sl.open ? '9999-12-31' : String(sl.sellDate).slice(0, 10), cost = sl.qty * Number(sl.buyPrice);
    if (!(cost > 0) || sell <= buy || sell <= (inRange[0].prev || '0000') || buy >= inRange[inRange.length - 1].date) return;
    const c0 = closeAt(buy);
    if (c0 === null) { benchMissing++; return; }
    const o = get(sl.symbol), units = cost / c0;
    let lo = 0, hi = inRange.length;                        // היום הראשון בטווח שאחרי יום הקנייה
    while (lo < hi) { const mid = (lo + hi) >> 1; if (inRange[mid].date > buy) hi = mid; else lo = mid + 1; }
    for (let i = lo; i < inRange.length; i++) {
      const d = inRange[i], a = d.prev === null || d.prev < buy ? buy : d.prev;
      if (a >= sell) break;
      const g = units * (closeAt(d.date < sell ? d.date : sell) - closeAt(a));
      o.bench += g; month(o, d.date.slice(0, 7)).bench += g;
    }
  });

  (rows || []).forEach(r => {
    if (r.category !== 'STOCKS') return;
    const d = String(r.Date).slice(0, 10), s = String(r.Symbol || '').trim().toUpperCase();
    if (d < from || d > to || !isTicker(s) || (first && d < first) || (last && d > last.date)) return;
    const o = get(s);
    if (r.subCategory === 'BUY_STOCK') o.buys++; else if (r.subCategory === 'SELL_STOCK') o.sells++; else return;
    if (String(r.Currency || '').trim() === '$') o.fees += Math.abs(num(r.Commission)) + Math.abs(num(r.Fees));
  });

  const finish = o => {
    const avgCap = n ? o.capDays / n : 0;
    return { ...o, edge: o.pnl - o.bench, avgCap, ret: avgCap > 1 ? o.pnl / avgCap : null, trades: o.buys + o.sells };
  };
  const syms = Object.values(S).map(finish).filter(o => Math.abs(o.pnl) >= 0.005 || Math.abs(o.capDays) >= 0.005 || o.trades || Math.abs(o.mvEnd) >= 0.005);
  const mvTotal = syms.reduce((t, o) => t + o.mvEnd, 0);

  const sum = list => {
    const g = { pnl: 0, bench: 0, capDays: 0, mvStart: 0, mvEnd: 0, buys: 0, sells: 0, fees: 0, months: {} };
    list.forEach(o => {
      ['pnl', 'bench', 'capDays', 'mvStart', 'mvEnd', 'buys', 'sells', 'fees'].forEach(f => { g[f] += o[f]; });
      Object.values(o.months).forEach(m => { const x = month(g, m.key); x.pnl += m.pnl; x.bench += m.bench; });
    });
    const f = finish(g);
    f.months = Object.values(g.months).sort((a, b) => a.key.localeCompare(b.key)).map(m => ({ ...m, edge: m.pnl - m.bench }));
    f.weight = mvTotal > 1 ? g.mvEnd / mvTotal : null;
    return f;
  };
  const groups = GROUPS.map(G => {
    const list = syms.filter(o => o.group === G.id).sort((a, b) => b.edge - a.edge);
    return { ...G, ...sum(list), symbols: list };
  });
  const total = sum(syms);
  return { groups, total: { ...total, other, net: total.pnl + other }, days: n, from: first, to: last ? last.date : null, benchMissing, fallbackDays, bench };
}
