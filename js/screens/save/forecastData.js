/* ================================================================
   FORECAST DATA — הטעינה והשמירה של מסך התחזית.

   התרחישים נשמרים ב-settings/forecast: items.<id> = תרחיש (ר'
   engines/forecastView.js), null = הוסר; target = היעד בשקלים.
   אותו דפוס כמו חד-פעמי וקיזוז: settings, כתיבה לפי נתיב שדה, בלי
   שינוי כללים. התרחישים משותפים ליועד ולדרי.

   "ידוע מראש" באותו מסמך: known.items.<id> = שינוי קבוע ({kind:'step', from,
   to, amount, label}) או תשלום ({kind:'pay', month, amount, label});
   known.off.<id> = פריט אוטומטי שכובה; known.cash = כסף שכבר בצד.

   תיק ההשקעות נטען רק כשמבקשים לצרף אותו (טעינה כבדה: תנועות והיסטוריה).
   ================================================================ */
import * as store from '../../core/store.js';
import * as live from '../../core/live.js';
import { investSeries } from '../../engines/series.js';
import { priceFrom, valuePositions, summarizeHoldings } from '../../engines/holdingsSummary.js';
import { assets } from '../../engines/homeView.js';
import { BENCHMARK } from '../../config.js';
import { loadInvest, loadMarket } from '../invest/data.js';

export async function loadForecast() {
  const [pots, doc] = await Promise.all([store.list('pots'), store.get('settings', 'forecast')]);
  return { pots, doc: doc || null };
}

async function ensure(data) {
  if (data.doc) return;
  data.doc = await store.get('settings', 'forecast');
  if (!data.doc) { await store.put('settings', 'forecast', { items: {} }); data.doc = { id: 'forecast', items: {} }; }
}

/* entry = תרחיש שלם, או null להסרה. מחזיר את הקודם, לביטול. */
export async function setScenario(data, id, entry) {
  await ensure(data);
  const cur = data.doc.items || (data.doc.items = {});
  const before = cur[id] || null;
  await store.patch('settings', 'forecast', { [`items.${id}`]: entry });
  cur[id] = entry;
  return before;
}

export async function setTarget(data, target) {
  await ensure(data);
  await store.patch('settings', 'forecast', { target });
  data.doc.target = target;
}

/* path = 'items.<id>' | 'off.<id>' | 'cash', תחת known. מחזיר את הקודם, לביטול. */
export async function setKnown(data, path, value) {
  await ensure(data);
  await store.patch('settings', 'forecast', { [`known.${path}`]: value });
  let o = data.doc.known || (data.doc.known = {});
  const keys = path.split('.'), last = keys.pop();
  keys.forEach(k => { o = o[k] || (o[k] = {}); });
  const before = o[last] ?? null;
  o[last] = value;
  return before;
}

/* שווי התיק בשקלים, אחרי החוב לברוקר: אותו חישוב כמו "כמה יש לנו" בבית. */
export async function loadPortfolio(pots, today) {
  const [inv, market] = await Promise.all([loadInvest(), loadMarket(), live.ready()]);
  if (!inv.docs.length) return null;
  const snap = live.snapshot(), quotes = (snap.data && snap.data.prices) || {};
  const held = summarizeHoldings(valuePositions(inv.positions, s => priceFrom(quotes[s], market.history[s]))).value;
  const T = investSeries(inv.rows, market.history, market.fx, BENCHMARK), n = T.days.length - 1;
  const netUsd = T.value[n].value + held - T.holdings[n].value;
  const fx = snap.data && snap.data.fx && snap.data.fx.USDILS, last = market.fx.last;
  const rate = fx && fx.rate > 0 ? fx.rate : last ? market.fx.rateOn(last) : null;
  return assets({ netUsd, rate, pots, today }).portfolio;
}
