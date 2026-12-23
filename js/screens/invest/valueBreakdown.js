/* ================================================================
   VALUE BREAKDOWN — "ממה השווי מורכב": כמה הפקדתי, כמה השוק הוסיף, וכמה
   לא מוסבר. משפט אחד, והפירוט המלא בלחיצה. מההתחלה ועד היום.
   (היה "ממה מורכב השינוי" בתוך chartPanel.js; קוצר 23.12.2026.)
   ================================================================ */
import { h, mount, num } from '../../ui/dom.js';
import { errorState, note } from '../../ui/components.js';
import { usd, day, dirClass } from '../../core/format.js';
import { stockHref } from '../../core/routes.js';
import { dailyPnl } from '../../engines/periods.js';
import { decompose } from '../../engines/compare.js';

const kUsd = v => { const a = Math.abs(v); return a >= 1000 ? `$${(a / 1000).toFixed(0)}K` : `$${Math.round(a)}`; };

export function valueBreakdown({ rows, market, S, deposits }) {
  const body = h('div', { class: 'panel-b' });
  const panel = h('section', { class: 'panel' }, h('div', { class: 'panel-h' }, h('h2', null, 'ממה השווי מורכב')), body);
  let X;
  try { X = decompose({ value: S.value, deposits, days: dailyPnl(rows, market.history, { fx: market.fx }).days }); }
  catch (e) { mount(body, errorState({ title: 'הפירוק לא חושב', error: e })); return panel; }
  if (!X) { mount(body, h('p', { class: 'small muted' }, 'אין נתונים.')); return panel; }

  const say = h('p', { class: 'decomp-say' },
    X.flows >= 0 ? 'הפקדת ' : 'משכת ', num(kUsd(X.flows)), ' נטו, ',
    X.gain >= 0 ? 'השוק הוסיף ' : 'השוק הוריד ', num(kUsd(X.gain)),
    Math.abs(X.residual) >= 500 ? [X.reconciled ? ', הפרשי שער ' : ', הפרש שעוד לא הוסבר ', num(`${X.residual < 0 ? '−' : '+'}${kUsd(X.residual)}`, X.reconciled ? '' : 'attn')] : null,
    '. ביחד ', num(kUsd(X.endValue)), ', אחרי החוב לברוקר.');

  const kv = (label, value, cls = '', extra = '') => h('div', { class: `kv ${extra}`.trim() }, h('span', { class: extra === 'total' ? '' : 'muted' }, label), num(value, cls));
  const top = X.bySym.filter(s => Math.abs(s.usd) >= 0.5).slice(0, 6), others = X.bySym.filter(s => !top.includes(s));
  const rest = others.reduce((a, s) => a + s.usd, 0);
  mount(body, say, h('details', { class: 'fold' }, h('summary', null, 'פירוט'),
    h('div', { class: 'decomp' },
      X.flowsIn ? kv('הפקדות', usd(X.flowsIn, { sign: true })) : null,
      X.flowsOut ? kv('משיכות', usd(X.flowsOut, { sign: true })) : null,
      kv('רווח / הפסד מהשוק', usd(X.gain, { sign: true }), dirClass(X.gain)),
      top.map(s => h('div', { class: 'kv sub' }, h('a', { href: stockHref(s.symbol), class: 'sym' }, s.symbol), num(usd(s.usd, { sign: true }), dirClass(s.usd)))),
      others.length ? kv(others.length === 1 ? 'עוד נייר אחד' : `עוד ${others.length} ניירות`, usd(rest, { sign: true }), dirClass(rest), 'sub') : null,
      Math.abs(X.other) >= 0.5 ? kv('דיבידנד, מס, ריבית, דמי טיפול', usd(X.other, { sign: true }), dirClass(X.other), 'sub') : null,
      kv('הפרשי שער על מזומן ושונות', usd(X.residual, { sign: true }), X.reconciled ? 'muted' : 'attn'),
      kv(`שווי ב-${day(X.to)}, אחרי החוב לברוקר`, usd(X.endValue), '', 'total')),
    X.reconciled ? null : note(`נשאר הפרש של ${usd(X.residual)} שלא מוסבר בהפקדות, במשיכות או ברווח. כנראה חסרות תנועות או מחירים.`, { kind: 'attn' })));
  return panel;
}
