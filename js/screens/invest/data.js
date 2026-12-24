/* ================================================================
   INVEST DATA — טעינה משותפת לכל מסכי עולם ההשקעות (ולבית).
   מקום אחד שקורא תנועות, מסווג, מריץ את המנוע, וטוען מחירים ושערים —
   כדי שהאחזקות, הביצועים והבית לא יחשבו כל אחד בדרך משלו.
   ================================================================ */
import * as store from '../../core/store.js';
import { toEngineRow } from '../../engines/model.js';
import { Classifier } from '../../engines/classifier.js';
import { PortfolioEngine } from '../../engines/fifo.js';
import { historyFromDocs } from '../../engines/series.js';
import { adjustHistory, applyMarketSplits } from '../../engines/splits.js';
import { resolveTransfers } from '../../engines/transfers.js';
import { makeFxSeries, seriesFromYearDocs } from '../../engines/fx.js';
import { refreshHistory, fillFxGaps, fillPriceGaps, marketSplits } from '../../core/market.js';
import { BENCHMARK } from '../../config.js';

let cache = null, marketCache = null;

let pending = null;   // מסך שקורא loadInvest ו-loadMarket במקביל — קריאה אחת ל-Firestore
export function loadInvest({ force = false } = {}) {
  if (cache && !force) return Promise.resolve(cache);
  if (!pending || force) pending = readInvest().finally(() => { pending = null; });
  return pending;
}
async function readInvest() {
  const [docs, splits] = await Promise.all([store.list('transactions'), marketSplits()]);
  /* rawRows — כפי שהברוקר רשם, לתצוגת התנועות. rows — אחרי התאמה לפיצולים, לכל חישוב. */
  const rawRows = Classifier.enrichAll(docs.map(toEngineRow));
  const { rows: splitRows, fills: splitFills } = applyMarketSplits(rawRows, splits);
  const { rows, issues: transferIssues } = resolveTransfers(splitRows);
  const positions = PortfolioEngine.computePositions(rows);
  const portfolios = [...new Set(rows.map(r => r.Portfolio).filter(Boolean))].sort();
  const lastDate = rawRows.reduce((m, r) => (r.Date > m ? r.Date : m), '');
  cache = { docs, rows, rawRows, splits, splitFills, transferIssues, positions, portfolios, lastDate };
  return cache;
}

/* האם יש מספיק היסטוריה כדי למדוד מול המדד ולצייר גרפים. לא "יש מסמך":
   הסגירה היומית (engines/closes.js) יוצרת מסמך עם סגירה אחת, וזה לא
   היסטוריה. (באג 2.10.2026: פסק דין "לא שווה" על בסיס סגירה אחת.) */
export const MIN_HISTORY = 200;
export const hasHistory = (market, sym = BENCHMARK) => ((market && market.history[sym]) || []).length >= MIN_HISTORY;

/* משיכה אוטומטית — פעם אחת לכל טעינת אפליקציה, אם ההיסטוריה חסרה.
   (יועד, 2.10.2026: "אמור להיות מנגנון" — הוא צדק: לא סביר שגרף יחכה
   ללחיצה במסך מיגרציה.) מיזוג, לא דריסה — ר' market.refreshHistory. */
let autoTried = false, fxTried = false, pxTried = false;
export let autoHistoryError = null, autoFxError = null, autoPxError = null;

/* מחירים היסטוריים (market/px_SYM_YEAR) ושערים (market/fx_YEAR). */
export async function loadMarket({ force = false } = {}) {
  if (marketCache && !force) return marketCache;
  let docs = await store.list('market');
  const benchCloses = docs.filter(d => d.id.startsWith(`px_${BENCHMARK}_`)).reduce((n, d) => n + Object.keys(d.closes || {}).length, 0);
  if (benchCloses < MIN_HISTORY && !autoTried) {
    autoTried = true;
    try { await refreshHistory(); docs = await store.list('market'); autoHistoryError = null; }
    catch (e) { autoHistoryError = e.message || String(e); }
  }
  /* ימים שאף אחד לא פתח בהם את האפליקציה — מושלמים מקובץ הלילה, פעם אחת
     לכל טעינה. ר' market.fillPriceGaps. */
  if (!pxTried) {
    pxTried = true;
    try {
      const r = await fillPriceGaps(docs);
      if (r.written) docs = await store.list('market');
      autoPxError = null;
    } catch (e) { autoPxError = e.message || String(e); }
  }
  /* חור בשערים (19.12.2026: השערים נעצרו ב-29.9, והפקדה מ-14.12 עצרה את
     הגרף) — משלימים פעם אחת לכל טעינת אפליקציה. ר' market.fillFxGaps. */
  if (!fxTried) {
    fxTried = true;
    try {
      const r = await fillFxGaps(docs.filter(d => /^fx_\d{4}$/.test(d.id)));
      if (r.written) docs = await store.list('market');
      autoFxError = null;
    } catch (e) { autoFxError = e.message || String(e); }
  }
  /* פיצול/איחוד שקרה אחרי צילום ההיסטוריה — הסגירות שלפניו גולמיות. מתאימים
     כאן, במקום אחד, לכל המסכים (engines/splits.js, מלכודת 22). */
  const { rows, splits } = await loadInvest();
  const { history, applied: splitsApplied } = adjustHistory(historyFromDocs(docs.filter(d => /^px_/.test(d.id))), rows, splits);
  const fx = makeFxSeries(seriesFromYearDocs(docs.filter(d => /^fx_\d{4}$/.test(d.id))));
  const latest = docs.find(d => d.id === 'latest') || null;
  marketCache = { history, fx, latest, splitsApplied };
  return marketCache;
}

export function clearInvestCache() { cache = null; marketCache = null; }
