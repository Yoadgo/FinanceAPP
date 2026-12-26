/* ================================================================
   SAVING — "חיסכון": כמה חסכנו והחודש הקרוב, בתצוגה המלאה.
   (יועד, 26.12.2026: "התצוגות המלאות של חסכון צריכות לעבור לחסכונות
   וקופות".) החלקים עצמם: ../homeSaving.js. המספרים: engines/savingsPicture.js.
   ================================================================ */
import { h, mount } from '../../ui/dom.js';
import { emptyState, errorState, loading } from '../../ui/components.js';
import * as store from '../../core/store.js';
import { todayIso } from '../../core/format.js';
import { hrefOf } from '../../core/routes.js';
import * as F from '../../engines/flowView.js';
import { loansView } from '../../engines/loans.js';
import { houseView } from '../../engines/house.js';
import { currentMonth } from '../../engines/savingsPicture.js';
import { loadSpend } from '../spend/data.js';
import { monthRule } from '../spend/common.js';
import { pastPanel, nextPanel } from '../homeSaving.js';

const head = rule => h('div', { class: 'world-head' }, h('div', { class: 'sp-titles' }, h('h1', { class: 'dup' }, 'חיסכון'), rule || null));

export async function render(el) {
  mount(el, head(), loading('kpis'), loading('card'));
  let spend, pots;
  try { [spend, pots] = await Promise.all([loadSpend(), store.list('pots')]); }
  catch (e) { mount(el, head(), errorState({ error: e, onRetry: () => render(el) })); return; }
  draw(el, { spend, pots, today: todayIso() });
}

function draw(el, D) {
  const { spend, today } = D;
  if (!(spend.bank.length || spend.expenses.length)) {
    mount(el, head(), emptyState({ title: 'החיסכון יופיע אחרי קליטת העו"ש והאשראי', text: 'כמה עבר לחיסכון בכל חודש, וכמה צפוי לעבור בחודש הקרוב.', actions: [h('a', { class: 'btn sm', href: hrefOf('ingest', 'upload') }, 'לקליטת קובץ')] }));
    return;
  }
  const { eff, flows } = F.flowsOf(spend);
  if (!flows.length) flows.push(F.monthFlow({ month: today.slice(0, 7), bank: eff, rows: spend.rows, oneOff: spend.oneOff }));
  const V = loansView(spend.bank, spend.loans, today), house = houseView({ doc: spend.house, bank: spend.bank, loans: V, today });
  const S = { D, eff, flows, loans: V.loans, stations: house ? house.stations : [], redraw: () => draw(el, D) };
  mount(el, head(monthRule(currentMonth(today), false)), h('div', { class: 'one one-saving' }, pastPanel(S), nextPanel(S)));
}
