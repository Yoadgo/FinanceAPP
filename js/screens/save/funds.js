/* ================================================================
   FUNDS — הקופות, כל אחת לבד (יועד, 24.12.2026): קרן השתלמות היא כסף
   נזיל, כמו ההון; פנסיה היא חיסכון עד הפרישה. אין סכום של שתיהן.
   הקבוצות זו לצד זו, כדי שהכול ייכנס בעמוד אחד בלי גלילה.
   לכל קופה: שלושה מספרים, ממה צמחה השנה, וההפקדות לפי חודש משכורת.
   המספרים: engines/fundsView.js. השאר (דמי ניהול, התאמה, עדכון מהדוח)
   בכרטיס הקופה (fund.js).

   הנתונים מוזנים ידנית מהדוח; ההפקדות מאקסל של הראל.
   שמירה: pots/{id}. מחיקה = voided (כמו בכל האפליקציה).
   ================================================================ */
import { h, mount, num } from '../../ui/dom.js';
import { emptyState, errorState, loading, chip, kpi } from '../../ui/components.js';
import { stackBars } from '../../ui/stackBars.js';
import { toast } from '../../ui/toast.js';
import { ils, pct, day, todayIso } from '../../core/format.js';
import { DEFAULT_RETURNS, KIND_LABEL } from '../../engines/forecast.js';
import { fundGroups, fundView } from '../../engines/fundsView.js';
import * as store from '../../core/store.js';
import { savingSplit } from '../../engines/house.js';
import { explain } from '../../ui/explain.js';
import { loadSpend } from '../spend/data.js';
import { loadForecast, outlookOf } from './forecastData.js';
import { hrefOf } from '../../core/routes.js';

const MONTHS = ['ינו׳', 'פבר׳', 'מרץ', 'אפר׳', 'מאי', 'יוני', 'יולי', 'אוג׳', 'ספט׳', 'אוק׳', 'נוב׳', 'דצמ׳'];
const PART = { employer: ['המעסיק', 'var(--accent)'], me: ['אני', '#8fb2f7'] };
const ils0 = n => ils(n, { digits: 0 });
const ym = m => (m ? `${m.slice(5, 7)}/${m.slice(0, 4)}` : '—');
const dot = c => h('i', { style: { background: c } });

export async function render(el, ctx) {
  /* כרטיס קופה: #/save/funds/<id> */
  const id = decodeURIComponent(String(location.hash).split('/')[3] || '');
  if (id) { const { render: card } = await import('./fund.js'); return card(el, ctx, id); }
  mount(el, head(), loading('kpis'), loading('card'));
  let pots;
  try { pots = await store.list('pots'); } catch (e) { mount(el, head(), errorState({ error: e, onRetry: () => render(el, ctx) })); return; }
  draw(el, ctx, pots);
}

function head(tools) {
  return h('div', { class: 'world-head' }, h('h1', { class: 'dup' }, 'קופות'), tools || null);
}

function draw(el, ctx, pots) {
  const formBox = h('div');
  const openForm = () => mount(formBox, form(null, () => render(el, ctx)));
  const addBtn = cls => h('button', { class: `btn ${cls}`, type: 'button', onclick: openForm }, '+ קופה');
  if (!pots.length) {
    mount(el, head(), formBox, emptyState({
      title: 'עוד אין קופות',
      text: 'להוסיף כל קופה עם היתרה האחרונה והתאריך שלה, וההפקדה החודשית. פנסיה וקרן השתלמות — מהדוח או מאתר הראל.',
      actions: [addBtn('primary')],
    }));
    return;
  }
  const today = todayIso(), G = fundGroups(pots, today);
  const group = (title, note, list) => (list.length ? h('section', { class: 'fn-group' },
    h('div', { class: 'fn-title' }, h('h2', null, title), h('span', null, note)),
    list.map(p => fund(p, fundView(p, today)))) : null);
  const saving = h('div');
  savingPanel(pots, today).then(p => p && saving.replaceWith(p)).catch(() => { /* בלי עו"ש אין מה להציג, והקופות עומדות לבד */ });
  mount(el, head(addBtn('sm')), formBox, saving, h('div', { class: 'fn-groups' },
    group('כסף נזיל', 'חלק מההון, כמו תיק ההשקעות', G.liquid),
    group('עוד לא נזיל', 'ייכנס להון במועד הנזילות', G.later),
    group('חיסכון לפנסיה', 'נעול עד הפרישה, לא חלק מההון', G.pension)));
}

/* ── לאן הולך מה שנחסך ── רק כשיש עסקת דירה: שם קרן ההלוואות היא חיסכון
   (יועד, 24.12.2026). בלי הפנסיה: אין סכום שלה עם הנזיל. */
async function savingPanel(pots, today) {
  const [spend, fc] = await Promise.all([loadSpend(), loadForecast()]);
  const O = outlookOf({ spend, pots, doc: fc.doc, today }), S = O.house && savingSplit({ left: O.cap.actual, inAvg: O.inAvg, loans: O.loans, funds: O.funds });
  if (!S) return null;
  const list = [['נשאר בעו"ש', S.cash, '#8fb2f7'], ['קרן השתלמות, כולל המעסיק', S.funds, '#5f93f5'], ['קרן ההלוואות, לדירה', S.house, 'var(--accent)']];
  return h('section', { class: 'panel fn-save' },
    h('div', { class: 'fn-save-h' }, h('h2', null, 'לאן הולך מה שנחסך בחודש ממוצע ', explain('לאן הולך החיסכון', `ממוצע ${O.cap.n} חודשים מלאים, כשכל ההלוואות בהחזר מלא, אחרי הוצאות חד-פעמיות ובלי מתנות והחזרי ביטוח.`, 'קרן ההלוואות היא חיסכון: בכל חודש יותר מהדירה שלכם ופחות של הבנק. הריבית היא מחיר הדירה, ולכן היא לא כאן. היא גם לא בהוצאות החודש, כי היא יורדת מהמשכורת לפני שהיא מגיעה לעו"ש.')),
      h('span', { class: 'small muted' }, 'סך הכול ', num(ils0(S.total)), ', בלי הפנסיה')),
    h('div', { class: 'hs-save' },
      h('div', { class: 'hs-bar', 'aria-hidden': 'true' }, list.filter(x => x[1] > 0).map(([, v, c]) => h('i', { style: { flexGrow: String(v), background: c } }))),
      h('div', { class: 'sb-read' }, list.map(([n, v, c]) => h('span', null, dot(c), n, ' ', num(ils0(v), v < 0 ? 'down' : ''))),
        h('span', { class: 'muted' }, 'ריבית, עלות הדירה: ', num(ils0(S.interest))),
        h('a', { href: hrefOf('save', 'house') }, 'הכסף שלנו בדירה עד היום: ', num(ils0(O.house.paid.own))))));
}

/* ── קופה אחת ── */
function fund(pot, V) {
  const pension = pot.kind === 'pension';
  const through = V.through ? ` עד סוף ${ym(V.through)}` : '';
  const balance = kpi({ label: 'יתרה', value: ils0(V.balance), ctx: V.asOf ? [`נכון ל-${day(V.asOf)} `, V.stale ? chip('כדאי לעדכן', 'attn') : null] : 'בלי תאריך' });
  const gains = kpi({ label: 'הרווח מתחילת השנה', value: V.gains === null ? '—' : ils(V.gains, { digits: 0, sign: true }), size: 'sm', cls: V.gains > 0 ? 'up' : V.gains < 0 ? 'down' : '',
    ctx: V.ytdPct === null ? 'עוד לא הוזן דוח' : [num(pct(V.ytdPct, { digits: 2 })), through] });
  const monthly = kpi({ label: 'נכנס כל חודש', value: ils0(V.monthly.value), size: 'sm', ctx: V.monthly.source === 'deposits' ? 'ממוצע 12 חודשים, כולל המעסיק' : 'הוזן ידנית' });
  const later = !pension && pot.liquidFrom ? (pot.liquidFrom <= todayIso() ? `נזילה מ-${day(pot.liquidFrom)}` : `תהיה נזילה ב-${day(pot.liquidFrom)}`) : KIND_LABEL[pot.kind] || null;
  return h('div', { class: 'fn-fund' },
    h('div', { class: 'fn-head' }, h('h3', null, pot.name), later && !pot.name.includes(later) ? h('span', { class: 'small muted' }, later) : null,
      h('a', { class: 'btn sm', href: `${hrefOf('save', 'funds')}/${encodeURIComponent(pot.id)}` }, 'לכרטיס הקופה ←')),
    h('div', { class: 'strip lead' }, balance, gains, monthly),
    growthPanel(V.growth, V.balance), depositsPanel(V.months, pot.name),
    pension && V.pension ? h('p', { class: 'fn-line' }, 'קצבה חודשית צפויה, לפי הראל: ', num(ils0(V.pension)), V.pensionNow ? [' · בלי הפקדות נוספות: ', num(ils0(V.pensionNow))] : null) : null);
}

/* ── ממה צמחה השנה: פס אופקי אחד (יועד, 24.12.2026) ── */
function growthPanel(g, balance) {
  if (!g) return null;
  const list = [['היה בתחילת השנה', g.start, 'var(--line-strong)', 'start'], ['הפקדות', g.deposits, 'var(--accent)', ''], ['רווחים', g.gains, 'var(--up)', '']].filter(x => x[1] > 0);
  const sum = list.reduce((a, x) => a + x[1], 0);
  const minus = [];
  if (g.gains < 0) minus.push(['הפסדים', -g.gains]);
  if (Math.abs(g.down) >= 1) minus.push([g.down > 0 ? 'דמי ניהול, ביטוח והפרשי עיגול' : 'הפרשי עיגול', g.down]);
  return h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h2', null, 'ממה צמחה השנה'), g.end !== balance ? h('span', { class: 'small muted' }, 'היתרה בדוח ', num(ils0(g.end))) : null),
    h('div', { class: 'panel-b fn-grow' },
      h('div', { class: 'fr-bar fn-bar', 'aria-hidden': 'true' }, list.map(([, v, c, cls]) => h('i', { class: cls, style: { flexGrow: String(v), background: c } }, v / sum > 0.15 ? num(ils0(v)) : null))),
      h('div', { class: 'sb-read' },
        list.map(([n, v, c]) => h('span', null, dot(c), n, ' ', num(ils0(v)))),
        minus.map(([n, v]) => h('span', { class: 'muted' }, n, ' ', num(ils(-v, { digits: 0 })))))));
}

/* ── ההפקדות ── */
function depositsPanel(months, name) {
  if (!months.length) return null;
  const order = ['employer', 'me'];
  const items = months.map(m => {
    const [y, mm] = m.month.split('-'), short = MONTHS[Number(mm) - 1];
    return { ...m, key: m.month, label: mm === '01' ? `${short} ${y.slice(2)}` : short, name: `${short} ${y}` };
  });
  const read = h('div', { class: 'sb-read' });
  const show = key => {
    const it = items.find(x => x.key === key);
    read.replaceChildren(...(it ? [h('b', null, it.name)] : []), ...order.map(k => h('span', null, dot(PART[k][1]), PART[k][0], it ? [' ', num(ils0(it.parts[k]))] : null)));
  };
  show(null);
  return h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h2', null, 'הפקדות לפי חודש משכורת'), read),
    h('div', { class: 'panel-b fr-months fn-dep' }, stackBars({ items, order, color: k => PART[k][1], format: v => Math.round(v).toLocaleString('en-US'), onPick: show, onHover: show, label: `הפקדות לפי חודש משכורת, ${name}`, tip: { name: k => PART[k][0], format: ils0, total: 'ביחד' } })));
}

export function form(pot, onSaved) {
  const p = pot || { kind: 'study', asOf: todayIso(), returns: DEFAULT_RETURNS.study };
  const f = (id, label, input) => h('label', { style: { display: 'grid', gap: '3px', fontSize: '12px', color: 'var(--muted)' } }, label, input);
  const inp = (id, value, attrs = {}) => h('input', { id, class: 'btn sm', value: value ?? '', style: { textAlign: 'start', width: '100%' }, ...attrs });
  const kind = h('select', { id: 'pot-kind', class: 'btn sm' }, Object.entries(KIND_LABEL).map(([k, l]) => h('option', { value: k, selected: k === p.kind ? true : null }, l)));
  const I = {
    name: inp('pot-name', p.name, { placeholder: 'למשל: קרן השתלמות — הראל' }),
    owner: inp('pot-owner', p.owner, { placeholder: 'יועד / דרי / משותף' }),
    balance: inp('pot-balance', p.balance, { type: 'number', step: '100' }),
    asOf: inp('pot-asof', p.asOf, { type: 'date' }),
    monthly: inp('pot-monthly', p.monthly, { type: 'number', step: '50' }),
    feeB: inp('pot-feeb', p.feeBalancePct, { type: 'number', step: '0.01', placeholder: '0.22' }),
    feeD: inp('pot-feed', p.feeDepositPct, { type: 'number', step: '0.1', placeholder: '1.5' }),
    r0: inp('pot-r0', (p.returns || [])[0], { type: 'number', step: '0.5' }),
    r1: inp('pot-r1', (p.returns || [])[1], { type: 'number', step: '0.5' }),
    r2: inp('pot-r2', (p.returns || [])[2], { type: 'number', step: '0.5' }),
    target: inp('pot-target', p.target, { type: 'number', step: '1000', placeholder: 'רשות' }),
    end: inp('pot-end', p.endDate, { type: 'month', placeholder: 'רשות — למשל גיל פרישה' }),
    liq: inp('pot-liq', p.liquidFrom, { type: 'date' }),
  };
  kind.addEventListener('change', () => { const d = DEFAULT_RETURNS[kind.value] || DEFAULT_RETURNS.other; [I.r0, I.r1, I.r2].forEach((x, i) => { if (!pot) x.value = d[i]; }); });

  const save = h('button', { class: 'btn primary sm', type: 'button' }, pot ? 'שמירה' : 'הוספה');
  const del = pot ? h('button', { class: 'btn sm ghost', type: 'button' }, 'הסרת הקופה') : null;
  save.addEventListener('click', async () => {
    const n = v => (v === '' || v === null ? null : Number(v));
    const data = {
      name: I.name.value.trim(), kind: kind.value, owner: I.owner.value.trim(),
      balance: n(I.balance.value) || 0, asOf: I.asOf.value || todayIso(), monthly: n(I.monthly.value) || 0,
      feeBalancePct: n(I.feeB.value) || 0, feeDepositPct: n(I.feeD.value) || 0,
      returns: [n(I.r0.value), n(I.r1.value), n(I.r2.value)].map((x, i) => (x === null ? (DEFAULT_RETURNS[kind.value] || DEFAULT_RETURNS.other)[i] : x)),
      target: n(I.target.value), endDate: I.end.value || null,
      liquidFrom: I.liq.value || null,
    };
    if (!data.name) { toast('חסר שם לקופה'); return; }
    save.disabled = true;
    const id = pot ? pot.id : `pot-${Date.now().toString(36)}`;
    /* קופה קיימת: patch ולא put — put מחליף את כל המסמך ומוחק את ההפקדות
       והדוחות שנשמרו בו (deposits, reports). */
    try { if (pot) await store.patch('pots', id, data); else await store.put('pots', id, data, { isNew: true }); toast(pot ? 'הקופה עודכנה' : 'הקופה נוספה'); onSaved(); }
    catch (e) { save.disabled = false; toast(`השמירה נכשלה: ${e.message || e}`); }
  });
  if (del) {
    let armed = false;
    del.addEventListener('click', async () => {
      if (!armed) { armed = true; del.textContent = 'בטוח? לחיצה נוספת מסירה'; setTimeout(() => { armed = false; del.textContent = 'הסרת הקופה'; }, 4000); return; }
      try { await store.voidDoc('pots', pot.id); toast('הקופה הוסרה'); onSaved(); } catch (e) { toast(`ההסרה נכשלה: ${e.message || e}`); }
    });
  }

  return h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h2', null, pot ? `עריכה · ${pot.name}` : 'קופה חדשה'), h('div', { class: 'tools' }, del, save)),
    h('div', { class: 'panel-b' },
      h('div', { class: 'grid cols-4' },
        f('pot-name', 'שם', I.name), f('pot-kind', 'סוג', kind), f('pot-owner', 'בעלים', I.owner), f('pot-target', 'יעד (₪)', I.target),
        f('pot-balance', 'יתרה (₪)', I.balance), f('pot-asof', 'נכון לתאריך', I.asOf), f('pot-monthly', 'הפקדה חודשית (₪)', I.monthly), f('pot-end', 'עד חודש', I.end),
        f('pot-feeb', 'דמי ניהול מצבירה (%)', I.feeB), f('pot-feed', 'דמי ניהול מהפקדה (%)', I.feeD),
        f('pot-liq', 'נזילה מתאריך (השתלמות)', I.liq),
        f('pot-r', 'תשואה ריאלית שנתית: זהיר / בסיס / אופטימי (%)', h('div', { style: { display: 'flex', gap: '6px' } }, I.r0, I.r1, I.r2))),
      h('p', { class: 'small muted' }, 'תשואה ריאלית = אחרי אינפלציה. כך כל התחזית בשקלים של היום. כשנקלטו הפקדות מהראל, התחזית משתמשת בהן במקום ב"הפקדה חודשית" שכאן.')));
}
