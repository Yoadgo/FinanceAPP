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
import * as F from '../../engines/flowView.js';
import { capacity } from '../../engines/forecastView.js';
import { knownOf, loansKnown } from '../../engines/forecastKnown.js';
import { bigAverage } from '../../engines/savingsPicture.js';
import { loansView } from '../../engines/loans.js';
import { houseView, mortgagePlan, houseKnown } from '../../engines/house.js';
import { fundGroups } from '../../engines/fundsView.js';
import { effectiveMonthly } from '../../engines/harel.js';
import { BENCHMARK } from '../../config.js';
import { loadInvest, loadMarket } from '../invest/data.js';

export async function loadForecast() {
  const [pots, doc] = await Promise.all([store.list('pots'), store.get('settings', 'forecast')]);
  return { pots, doc: doc || null };
}

/* ── מה שכל חישוב קדימה צריך ── משותף לתחזית, לדירה, לקופות ולבית, כדי
   שאותו מספר ייצא זהה בכולם. יכולת החיסכון: חודשים מלאים בלבד. */
export function outlookOf({ spend, pots, doc, today, portfolio = null }) {
  const start = today.slice(0, 7), { eff, flows } = F.flowsOf(spend), full = F.fullMonths(flows, eff, spend.bankTo), cap = capacity(full);
  const G = fundGroups(pots.filter(p => !p.voided), today), funds = [...G.liquid, ...G.later].map(p => ({ ...p, monthly: effectiveMonthly(p).value }));
  const loans = loansView(spend.bank, spend.loans, today), LK = loansKnown(loans, cap.months.map(m => m.month), start);
  const house = houseView({ doc: spend.house, bank: spend.bank, loans, today }), plan = house ? mortgagePlan(house, spend.house) : null;
  const known = knownOf({ doc, planned: spend.planned, loans: LK, start, house: houseKnown(house, plan, start), inAverage: bigAverage(full) });
  /* ההכנסה לפני ההחזרים שמנוכים מהשכר */
  const inAvg = LK.items.reduce((a, l) => a + l.inAvg, 0);
  return { start, eff, flows, cap, funds, loans, house, plan, inAvg, income: cap.income === null ? null : cap.income + inAvg, salary: cap.salary === null ? null : cap.salary + inAvg, ctx: { cap, funds, portfolio, start, known } };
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
