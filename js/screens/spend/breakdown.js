/* ================================================================
   BREAKDOWN — "על מה הוצאנו". צריכה בלבד: העברות מקוזזות ומוצגות
   בנפרד, סילוק כרטיס לא נספר (הפירוט הוא ההוצאה), זוג מתקזז יוצא.

   ציר זמן: לפי חיוב (ברירת מחדל — מתלכד עם הבנק לאגורה) או לפי עסקה
   (מתי באמת קנית). לחיצה על קטגוריה פותחת בדיוק את השורות שמרכיבות
   אותה (rowsIn — אותו סינון כמו הסכום, נעול בבדיקה), ושם מתקנים.
   ================================================================ */
import { h, mount, num } from '../../ui/dom.js';
import { emptyState, errorState, loading, kpi, note, chip, table } from '../../ui/components.js';
import { toast } from '../../ui/toast.js';
import { ils, pct } from '../../core/format.js';
import { hrefOf } from '../../core/routes.js';
import * as store from '../../core/store.js';
import * as S from '../../engines/spend.js';
import { loadSpend, applyLocal, markOneOff, setOffset } from './data.js';
import { head, seg, catPicker, ensureCategory, catColor, monthName, monthShort, dm, bar } from './common.js';

const ui = { basis: 'billing', month: 'all', openCat: null, sub: false };

export async function render(el, ctx) {
  mount(el, head('על מה הוצאנו', ctx.world.question), loading('kpis'), h('div', { class: 'grid main-side' }, loading('card'), loading('card')));
  let data;
  try { data = await loadSpend(); } catch (e) { mount(el, head('על מה הוצאנו'), errorState({ error: e, onRetry: () => render(el, ctx) })); return; }
  if (!data.rows.length) {
    mount(el, head('על מה הוצאנו', ctx.world.question), emptyState({
      title: 'אין עדיין הוצאות במסד', text: 'אחרי העברה מהגיליון או קליטת פירוט אשראי — כאן יופיע לאן הלך הכסף, לפי קטגוריה וחודש.',
      actions: [h('a', { class: 'btn primary', href: hrefOf('ingest', 'migrate') }, 'להעברה מהגיליון')],
    }));
    return;
  }
  draw(el, ctx, data);
}

function draw(el, ctx, data) {
  const redraw = () => draw(el, ctx, data);
  const rows = data.rows;
  const wash = S.washPairs(rows);
  const months = S.months(rows, ui.basis);
  if (ui.month !== 'all' && !months.includes(ui.month)) ui.month = 'all';
  const opt = { basis: ui.basis, month: ui.month, washPairs: wash };
  const sm = S.summarize(rows, opt);
  const all = S.summarize(rows, { basis: ui.basis, washPairs: wash });
  const inst = S.openInstallments(rows);
  const owed = inst.reduce((a, x) => a + x.remaining, 0);
  const floating = S.unlinkedCredits(rows, wash);
  const floatSum = floating.reduce((a, r) => a + r.charge, 0);

  const tools = h('div', { class: 'sp-tools' },
    seg([['billing', 'לפי חיוב'], ['date', 'לפי עסקה']], ui.basis, v => { ui.basis = v; redraw(); }, 'ציר זמן'));
  const monthsBar = h('div', { class: 'sp-months', role: 'group', 'aria-label': 'חודש' },
    [['all', 'כל התקופה'], ...months.map(m => [m, monthName(m)])].map(([v, l]) =>
      h('button', { type: 'button', class: 'btn sm', 'aria-pressed': String(ui.month === v), onclick: () => { ui.month = v; ui.openCat = null; redraw(); } }, l)));

  const periodTxt = ui.month === 'all' ? `${months.length} חודשי ${ui.basis === 'billing' ? 'חיוב' : 'עסקה'}` : monthName(ui.month);
  const spendTrace = () => ({
    title: `צריכה · ${periodTxt}`, total: sm.spend, totalText: ils(sm.spend),
    formula: 'סכום שורות האשראי בדלי "צריכה" (כולל שורות שעוד בלי קטגוריה). לא כולל: העברות (PayBox/BIT), קטגוריית "הון", וזוגות עסקה+ביטול שמתקזזים.',
    parts: sm.byCat.map(c => ({ label: c.cat, valueText: ils(c.sum) })), partsSum: sm.spend,
  });
  const strip = h('div', { class: 'strip' },
    kpi({ label: ui.month === 'all' ? 'צריכה בתקופה' : 'צריכה בחודש', value: ils(sm.spend, { digits: 0 }), trace: spendTrace, ctx: periodTxt }),
    kpi({ label: 'מזה עוד בלי קטגוריה', value: ils(sm.pending, { digits: 0 }), size: 'sm', cls: sm.pending > 1 ? 'attn' : '', ctx: sm.spend ? `${pct((sm.pending / sm.spend) * 100, { sign: false, digits: 0 })} מהצריכה` : null }),
    sm.oneOff ? kpi({ label: 'מזה חד-פעמי', value: ils(sm.oneOff, { digits: 0 }), size: 'sm', ctx: `בלעדיהן: ${ils(sm.regular, { digits: 0 })}` }) : null,
    kpi({ label: 'העברות', value: ils(sm.transfer, { digits: 0 }), size: 'sm', ctx: 'כסף שזז, לא צריכה' }),
    kpi({ label: 'תשלומים פתוחים', value: ils(owed, { digits: 0 }), size: 'sm', ctx: `${inst.length} עסקאות שעוד משלמים` }),
    kpi({ label: 'זיכויים שלא שויכו', value: ils(-floatSum, { digits: 0 }), size: 'sm', cls: floating.length ? 'attn' : '', ctx: floating.length ? `${floating.length} שורות — למטה` : 'הכול משויך' }));

  mount(el,
    head('על מה הוצאנו', null, tools),
    monthsBar, strip,
    sm.pending > 1 ? note(`${ils(sm.pending, { digits: 0 })} עדיין בלי קטגוריה — זה הפס האפור. כל קבוצה שתאשר מעבירה סכום ממנו לקטגוריה אמיתית.`, { action: h('a', { class: 'btn sm', href: hrefOf('spend', 'pending') }, 'לסיווג') }) : null,
    h('div', { class: 'grid main-side' }, catPanel(sm, data, opt, redraw), h('div', { class: 'grid' }, monthPanel(all, ui.month, m => { ui.month = m; redraw(); }), tagPanel(sm))),
    h('div', { class: 'grid cols-2' }, installmentsPanel(inst), creditsPanel(floating, wash, data, redraw)));
}

/* ── לפי קטגוריה, עם פתיחה לשורות ── */
function catPanel(sm, data, opt, redraw) {
  const list = ui.sub ? sm.bySub.map(x => ({ cat: x.cat, label: x.sub ? `${x.cat} · ${x.sub}` : x.cat, sum: x.sum, sub: x.sub })) : sm.byCat.map(x => ({ ...x, label: x.cat }));
  const max = list.length ? Math.max(...list.map(x => Math.abs(x.sum))) : 1;
  const body = h('div', { class: 'sp-cats' });
  list.forEach(c => {
    const key = ui.sub ? `${c.cat}|${c.sub || ''}` : c.cat;
    const open = ui.openCat === key;
    const row = h('button', { type: 'button', class: `sp-cat${open ? ' open' : ''}`, 'aria-expanded': String(open) },
      h('span', { class: 'sp-cat-n' }, h('i', { style: { background: catColor(c.cat) } }), c.label),
      bar(c.sum, max, catColor(c.cat)),
      h('span', { class: 'sp-cat-p small muted' }, sm.spend ? pct((c.sum / sm.spend) * 100, { sign: false, digits: 0 }) : ''),
      num(ils(c.sum, { digits: 0 }), 'sp-cat-v'));
    row.addEventListener('click', () => { ui.openCat = open ? null : key; redraw(); });
    body.append(row);
    if (open) body.append(catRows(c, data, opt, redraw));
  });
  return h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h2', null, 'לפי קטגוריה'), h('div', { class: 'tools' },
      seg([[false, 'קטגוריה'], [true, 'תת-קטגוריה']], ui.sub, v => { ui.sub = v; ui.openCat = null; redraw(); }, 'רמה'))),
    h('div', { class: 'panel-b' }, list.length ? body : h('p', { class: 'muted small' }, 'אין צריכה בתקופה הזו.'),
      h('p', { class: 'small muted' }, 'לחיצה על קטגוריה פותחת את השורות שמרכיבות אותה — שם מתקנים טעות שכבר אושרה.')));
}

function catRows(c, data, opt, redraw) {
  const rows = S.rowsIn(data.rows, ui.sub ? { ...opt, cat: c.cat, sub: c.sub || '' } : { ...opt, cat: c.cat }).slice().sort((a, b) => b.charge - a.charge);
  const MAX = 60;
  return h('div', { class: 'sp-drill' },
    table({
      columns: [
        { key: 'date', label: 'תאריך', render: r => num(dm(r.date), 'muted') },
        { key: 'norm', label: 'סוחר', render: r => h('div', null, h('span', { class: 'sp-clip', title: r.merchant }, r.norm, r.tag ? chip(r.tag, 'accent') : null, r.oneOff ? chip(S.ONEOFF, 'attn') : null, r.back ? chip('קוזז', 'up') : null, r.status === 'auto' ? chip('אוטומטי', '') : null), r.memo ? h('div', { class: 'small muted sp-memo' }, r.memo) : null, r.backNote ? h('div', { class: 'small muted sp-memo' }, `החזר: ${r.backNote}`) : null,
          r.installments && r.installment ? h('div', { class: 'small muted sp-memo' }, `תשלום ${r.installment} מתוך ${r.installments} · חיוב ${monthName(r.billing)}`) : null) },
        { key: 'card', label: 'כרטיס', render: r => num(r.card, 'muted') },
        { key: 'charge', label: 'חיוב', num: true, render: r => (r.back
          ? h('div', null, num(ils(S.net(r))), h('div', { class: 'small muted' }, `${ils(r.charge)} פחות ${ils(r.back)}`))
          : num(ils(r.charge), r.charge < 0 ? 'up' : '')) },
        { key: 'fix', label: 'קטגוריה', render: r => fixCell(r, data, redraw) },
      ],
      rows: rows.slice(0, MAX),
    }),
    rows.length > MAX ? h('p', { class: 'small muted' }, `מוצגות ${MAX} הגדולות מתוך ${rows.length}.`) : null);
}

/* תיקון שורה בודדת: בורר + שמירה. שורה שקושרה (offsetOf) מסווגת דרך
   ההוצאה שאליה קושרה — לא כאן. */
function fixCell(r, data, redraw) {
  if (r.offsetOf && !r.cat) return h('span', { class: 'small muted' }, 'זיכוי מקושר');
  const picker = catPicker({ cats: data.cats, cat: r.cat, sub: r.sub, compact: true, placeholder: '— בחר —' });
  const save = h('button', { type: 'button', class: 'btn sm' }, 'שמור');
  save.addEventListener('click', async () => {
    const { cat, sub } = picker.value();
    if (!cat) return;
    save.disabled = true;
    const before = [{ id: r.id, fields: { category: r.cat, subcategory: r.sub, status: r.status } }];
    try {
      await ensureCategory(data, cat, sub);
      const items = [{ id: r.id, fields: { category: cat, subcategory: sub, status: 'ok' } }];
      await store.patchMany('expenses', items);
      applyLocal('expenses', items);
      toast(`${r.norm} → ${cat}${sub ? ' · ' + sub : ''}`, { onUndo: async () => { try { await store.patchMany('expenses', before); applyLocal('expenses', before); redraw(); } catch (e) { toast(`הביטול נכשל: ${e.message || e}`); } } });
      redraw();
    } catch (e) { save.disabled = false; toast(`השמירה נכשלה: ${e.message || e}`); }
  });
  return h('span', { class: 'sp-fix' }, picker.el, save, oneOffControl(r, data, redraw), r.charge > 0 ? offsetControl(r, data, redraw) : null);
}

/* "חד-פעמי": כפתור שנפתח להערה. שורה מסומנת — עריכת ההערה או הסרה. */
function oneOffControl(r, data, redraw) {
  const wrap = h('span', { class: 'sp-fix' });
  const write = async (note, msg) => {
    try {
      const before = await markOneOff(data, [{ id: r.id, note }]);
      toast(msg, { onUndo: async () => { try { await markOneOff(data, before); redraw(); } catch (e) { toast(`הביטול נכשל: ${e.message || e}`); } } });
      redraw();
    } catch (e) { toast(`השמירה נכשלה: ${e.message || e}`); closed(); }
  };
  const closed = () => wrap.replaceChildren(h('button', { type: 'button', class: 'btn sm ghost', onclick: opened }, r.oneOff ? 'ערוך הערה' : 'חד-פעמי…'));
  const opened = () => {
    const inp = h('input', { class: 'btn sm sp-new', placeholder: 'הערה — על מה זה היה', value: r.memo, 'aria-label': 'הערה להוצאה חד-פעמית' });
    const ok = h('button', { type: 'button', class: 'btn sm primary' }, r.oneOff ? 'שמור הערה' : 'סמן');
    const go = () => { ok.disabled = true; write(inp.value.trim(), `${r.norm} — חד-פעמי`); };
    ok.addEventListener('click', go);
    inp.addEventListener('keydown', e => { if (e.key === 'Enter' && !ok.disabled) go(); });
    wrap.replaceChildren(...[inp, ok, r.oneOff ? h('button', { type: 'button', class: 'btn sm', onclick: () => write(null, `${r.norm} — הסימון הוסר`) }, 'הסר סימון') : null,
      h('button', { type: 'button', class: 'btn sm ghost', title: 'ביטול', onclick: closed }, '✕')].filter(Boolean));
    inp.focus();
  };
  closed();
  return wrap;
}

/* "קזז": החזר שקיבלת על ההוצאה. מקור אפשרי — זיכוי בכרטיס (נשמר כקישור
   offsetOf, כל השורה), כסף שנכנס לעו"ש, או בלי שורה (ארנק פייבוקס, מזומן). */
function offsetControl(r, data, redraw) {
  const wrap = h('span', { class: 'sp-fix' });
  const fail = e => { toast(`השמירה נכשלה: ${e.message || e}`); closed(); };
  const undo = fn => ({ onUndo: async () => { try { await fn(); redraw(); } catch (e) { toast(`הביטול נכשל: ${e.message || e}`); } } });
  const linked = data.rows.filter(x => x.offsetOf === r.id);
  const setCredit = async (id, on) => {
    const items = [{ id, fields: on ? { offsetOf: r.id, status: 'ok' } : { offsetOf: '', status: 'pending' } }];
    await store.patchMany('expenses', items);
    applyLocal('expenses', items);
  };
  const closed = () => wrap.replaceChildren(h('button', { type: 'button', class: 'btn sm ghost', onclick: opened }, r.back || linked.length ? 'ערוך קיזוז' : 'קזז…'));
  const opened = () => {
    const wash = new Set(S.washPairs(data.rows).map(p => p.credit.id));
    const credits = data.rows.filter(x => x.charge < 0 && x.card === r.card && !x.offsetOf && !wash.has(x.id));
    const used = S.offsetUsed(data.expenses, data.offsets);
    if (r.backSrc) used[r.backSrc] -= r.back;          // בעריכה — מה שהשורה הזו תפסה פנוי שוב
    const incoming = S.refundCandidates(r, data.bank, used);
    const cur = r.backSrc && !incoming.some(b => b.id === r.backSrc) ? data.bank.find(b => b.id === r.backSrc) : null;
    if (cur) incoming.unshift({ ...cur, left: cur.amount });
    const src = h('select', { class: 'btn sm', 'aria-label': 'מאיפה הגיע ההחזר' },
      h('option', { value: '' }, 'בלי שורה (פייבוקס, מזומן)'),
      incoming.map(b => h('option', { value: `bank:${b.id}` }, `עו"ש ${dm(b.date)} · ${b.desc} · ${ils(b.left)}`)),
      credits.map(c => h('option', { value: `card:${c.id}` }, `זיכוי בכרטיס ${dm(c.date)} · ${c.norm} · ${ils(c.charge)}`)));
    if (r.backSrc) src.value = `bank:${r.backSrc}`;
    const amt = h('input', { type: 'number', class: 'btn sm sp-amt', min: '0', step: '0.01', max: String(r.charge), value: String(r.back || r.charge), 'aria-label': 'סכום ההחזר' });
    const memo = h('input', { class: 'btn sm sp-new', placeholder: 'הערה (לא חובה)', value: r.backNote, 'aria-label': 'הערה לקיזוז' });
    src.addEventListener('change', () => {
      const [kind, id] = src.value.split(':');
      amt.disabled = kind === 'card';                   // זיכוי בכרטיס מקוזז תמיד במלואו
      const b = kind === 'bank' && incoming.find(x => x.id === id);
      const c = kind === 'card' && credits.find(x => x.id === id);
      if (b) amt.value = String(Math.min(b.left, r.charge));
      else amt.value = String(c ? -c.charge : r.charge);
    });
    const ok = h('button', { type: 'button', class: 'btn sm primary' }, 'קזז');
    ok.addEventListener('click', async () => {
      const [kind, id] = src.value.split(':');
      const amount = Math.round(Number(amt.value) * 100) / 100;
      const room = kind === 'bank' ? Math.min(r.charge, incoming.find(x => x.id === id).left) : r.charge;
      if (kind !== 'card' && !(amount > 0 && amount <= room)) { toast(`הסכום צריך להיות בין 0 ל-${ils(room)}.`); return; }
      ok.disabled = true;
      try {
        if (kind === 'card') {
          await setCredit(id, true);
          toast(`${r.norm} — קוזז מול זיכוי בכרטיס`, undo(() => setCredit(id, false)));
        } else {
          const before = await setOffset(data, r.id, { amount, src: kind === 'bank' ? id : '', note: memo.value.trim() });
          toast(`${r.norm} — קוזזו ${ils(amount)}`, undo(() => setOffset(data, r.id, before)));
        }
        redraw();
      } catch (e) { fail(e); }
    });
    const remove = async () => {
      try { const before = await setOffset(data, r.id, null); toast('הקיזוז הוסר', undo(() => setOffset(data, r.id, before))); redraw(); } catch (e) { fail(e); }
    };
    wrap.replaceChildren(...[src, amt, memo, ok,
      r.back ? h('button', { type: 'button', class: 'btn sm', onclick: remove }, 'הסר קיזוז') : null,
      ...linked.map(c => h('button', { type: 'button', class: 'btn sm', onclick: async () => { try { await setCredit(c.id, false); redraw(); } catch (e) { fail(e); } } }, `נתק זיכוי ${ils(c.charge)}`)),
      h('button', { type: 'button', class: 'btn sm ghost', title: 'ביטול', onclick: closed }, '✕')].filter(Boolean));
    amt.focus();
  };
  closed();
  return wrap;
}

/* ── חודש אחרי חודש: עמודות SVG ── */
function monthPanel(all, active, onPick) {
  const data = all.byMonth;
  const max = Math.max(1, ...data.map(d => d.sum));
  const W = 320, H = 150, pad = 18, bw = Math.min(48, (W - pad * 2) / Math.max(1, data.length) - 10);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H + 30}`);
  svg.setAttribute('class', 'sp-bars');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', data.map(d => `${monthName(d.month)}: ${ils(d.sum, { digits: 0 })}`).join(', '));
  const step = (W - pad * 2) / Math.max(1, data.length);
  data.forEach((d, i) => {
    const x = W - pad - step * (i + 1) + (step - bw) / 2;          // RTL: החודש הראשון מימין
    const bh = Math.max(2, (d.sum / max) * (H - 24));
    const g = document.createElementNS(svg.namespaceURI, 'g');
    g.setAttribute('class', `bar${active === d.month ? ' on' : ''}${active !== 'all' && active !== d.month ? ' dim' : ''}`);
    g.style.cursor = 'pointer';
    g.addEventListener('click', () => onPick(active === d.month ? 'all' : d.month));
    const rect = document.createElementNS(svg.namespaceURI, 'rect');
    Object.entries({ x, y: H - bh, width: bw, height: bh, rx: 3 }).forEach(([k, v]) => rect.setAttribute(k, v));
    const t1 = document.createElementNS(svg.namespaceURI, 'text');
    Object.entries({ x: x + bw / 2, y: H - bh - 6, 'text-anchor': 'middle', class: 'v' }).forEach(([k, v]) => t1.setAttribute(k, v));
    t1.textContent = `${Math.round(d.sum / 100) / 10}K`;
    const t2 = document.createElementNS(svg.namespaceURI, 'text');
    Object.entries({ x: x + bw / 2, y: H + 18, 'text-anchor': 'middle', class: 'l' }).forEach(([k, v]) => t2.setAttribute(k, v));
    t2.textContent = monthShort(d.month);
    g.append(rect, t1, t2);
    svg.append(g);
  });
  return h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h2', null, 'צריכה לפי חודש'), h('span', { class: 'chart-note' }, 'לחיצה על עמודה = סינון')),
    h('div', { class: 'panel-b' }, data.length ? svg : h('p', { class: 'muted small' }, '—')));
}

function tagPanel(sm) {
  if (!sm.byTag.length) return null;
  const max = sm.byTag[0].sum;
  return h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h2', null, 'לפי תג')),
    h('div', { class: 'panel-b sp-cats' }, sm.byTag.map(t => h('div', { class: 'sp-cat static' },
      h('span', { class: 'sp-cat-n' }, t.tag), bar(t.sum, max, 'var(--accent)'), h('span'), num(ils(t.sum, { digits: 0 }), 'sp-cat-v'))),
    h('p', { class: 'small muted' }, 'תג חוצה קטגוריות — טיול אחד אוסף מסעדות, קניות ומלונות. לכן הסכומים כאן חופפים לקטגוריות ולא מתחברים אליהן.')));
}

function installmentsPanel(inst) {
  return h('section', { class: 'panel' },
    h('div', { class: 'panel-h' }, h('h2', null, 'תשלומים פתוחים'), h('span', { class: 'chart-note' }, 'נספר רק מה שחויב בפועל. זה מה שעוד לפניך.')),
    h('div', { class: 'panel-b flush' }, inst.length ? table({
      columns: [
        { key: 'merchant', label: 'עסקה', render: x => h('span', { class: 'sp-clip' }, x.merchant) },
        { key: 'at', label: 'תשלום', num: true, render: x => num(`${x.at}/${x.of}`, 'muted') },
        { key: 'per', label: 'לחודש', num: true, render: x => num(ils(x.per)) },
        { key: 'remaining', label: 'נשאר', num: true, render: x => num(ils(x.remaining, { digits: 0 })) },
      ], rows: inst,
    }) : h('p', { class: 'muted small', style: { padding: '12px 16px' } }, 'אין עסקאות בתשלומים שעוד נמשכות.')));
}

/* ── זיכויים: זוגות שהתקזזו לבד, וזיכויים שמחכים לקישור ── */
function creditsPanel(floating, wash, data, redraw) {
  const body = h('div', { class: 'panel-b' });
  if (wash.length) body.append(h('div', { class: 'small muted' }, `התקזזו לבד (עסקה + ביטול, אותו כרטיס, עד 3 ימים): `,
    wash.map(p => h('span', { class: 'sp-pair' }, `${dm(p.debit.date)} ${p.debit.norm} ±${ils(p.amount)}`))));
  if (!floating.length) body.append(h('p', { class: 'small' }, 'כל זיכוי משויך. כסף לא נעלם בשקט.'));
  floating.forEach(r => {
    const cands = S.offsetCandidates(r, data.rows);
    const sel = h('select', { class: 'btn sm', 'aria-label': 'קשר להוצאה' },
      h('option', { value: '' }, 'קשר להוצאה…'),
      cands.map(c => h('option', { value: c.id }, `${dm(c.date)} · ${c.norm} · ${ils(c.charge)}`)));
    const link = h('button', { type: 'button', class: 'btn sm' }, 'קשר');
    link.addEventListener('click', async () => {
      if (!sel.value) return;
      link.disabled = true;
      try {
        const items = [{ id: r.id, fields: { offsetOf: sel.value, status: 'ok' } }];
        await store.patchMany('expenses', items);
        applyLocal('expenses', items);
        const target = data.rows.find(x => x.id === sel.value);
        toast(`הזיכוי קושר ל-${target ? target.norm : 'הוצאה'} ומקטין את הקטגוריה שלה.`, { onUndo: async () => { try { const b = [{ id: r.id, fields: { offsetOf: '', status: 'pending' } }]; await store.patchMany('expenses', b); applyLocal('expenses', b); redraw(); } catch (e) { toast(`הביטול נכשל: ${e.message || e}`); } } });
        redraw();
      } catch (e) { link.disabled = false; toast(`הקישור נכשל: ${e.message || e}`); }
    });
    body.append(h('div', { class: 'sp-credit' },
      h('div', null, h('b', null, r.norm), h('div', { class: 'small muted' }, `${dm(r.date)} · כרטיס ${r.card}`)),
      num(ils(r.charge), 'up'), h('span', { class: 'sp-fix' }, sel, link)));
  });
  body.append(h('p', { class: 'small muted' }, 'זיכוי שאין לו הוצאה מקבילה (החזר מאדם, הטבה) — לסווג אותו במסך "לסיווג" כמו כל שורה.'));
  return h('section', { class: 'panel' }, h('div', { class: 'panel-h' }, h('h2', null, 'זיכויים'), floating.length ? chip(`${floating.length} לא שויכו`, 'attn') : chip('הכול משויך', 'up')), body);
}
