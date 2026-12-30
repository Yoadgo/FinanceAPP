/* ================================================================
   SAVINGS PICTURE — כמה חסכנו, וכמה צפוי בחודש שרץ. טהור, נבדק ב-node.
   (יועד, 26.12.2026: אישר לפי דוגמה חיה.)

   חיסכון:
     cash      — מזומן שעבר לחיסכון או לתיק (קטגוריות חיסכון / השקעות).
                 משיכה משם מקטינה אותו. זה המספר הראשי.
     study     — הפקדות לקרן ההשתלמות, עובד ומעסיק, לפי חודש משכורת.
     principal — קרן ההלוואות בלבד. הריבית היא עלות.
   תשלום ישיר לבית (מזומן או העברה) אינו חיסכון.

   החודש: engines/month.js. אותם חודשים ואותם סכומי הכנסה והוצאה כמו
   ב-flowView, ולכן זהים לעו"ש.

   הצפי לחודש שרץ, בשלוש שכבות, וכל שקל באחת בלבד:
     done  — מה שכבר נקלט בחודש הזה.
     known — חוזר ועוד לא הופיע (משכורות, מתנה שמגיעה כל חודש, תשלומים, מנויים, הוראות קבע,
             העברה קבועה לחיסכון), הוצאות מתוכננות, תחנות הדירה.
     est   — ההוצאות המשתנות: מה שהוצא בחודשים המלאים האחרונים אחרי
             אותה נקודה בחודש. הממוצע הוא הצפי, והחודש הזול והיקר הם הטווח.

   מה שהתממש יורד מהצפי (יועד, 30.12.2026): הנקודה בחודש היא לכל כרטיס לבד
   (creditSeen), תשלום מהחשבון שהקדים את מועדו יורד מהאומדן, והוצאה מתוכננת
   שכבר ירדה (אותו סכום) מוצגת ב-0.
   ================================================================ */
import { coverage, isFull, isSaving, monthOfBank, monthOfBill, monthOfDay, nextMonth } from './month.js';
import { catOf, compact, flowMonths, monthFlow, ONCE_IN } from './flowView.js';
import { monthlyGifts } from './savings.js';
import { creditBucket } from './ingestPlan.js';
import { net, BUCKET } from './spend.js';
import { bySalaryMonth, effectiveMonthly } from './harel.js';
import { HOUSE_CAT } from './house.js';

const r2 = v => Math.round(v * 100) / 100;
const sum = (list, f) => r2(list.reduce((a, x) => a + f(x), 0));
const SAVE_CATS = ['חיסכון', 'השקעות'];
const LOAN_CATS = ['החזר הלוואה', 'הלוואה בניכוי שכר'];
const CAL = /הרשאה כאל/;
export const HISTORY = 6;          /* כמה חודשים מלאים מודדים */
export const UPDATE_DAYS = [4, 16, 27];
const sig = d => String(d || '').replace(/\d+/g, '#').replace(/\s+/g, ' ').trim();
const clean = d => String(d || '').replace(/\s*\d{3,}\s*$/, '').trim();
const median = list => { const s = [...list].sort((a, b) => a - b), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : 0; };
const days = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 86400000);
const monthsApart = (a, b) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7));

export const currentMonth = today => monthOfDay(today);

/* קרן וריבית לפי חודש של כסף. לוח הסילוקין בלי השורות העתידיות. */
function loanMonths(loans, future = false) {
  const out = new Map();
  loans.forEach(l => (l.rows || []).filter(r => (r.src === 'plan') === future || future === null).forEach(r => {
    const m = monthOfDay(r.date), x = out.get(m) || { principal: 0, interest: 0 };
    x.principal = r2(x.principal + r.principal); x.interest = r2(x.interest + r.interest); out.set(m, x);
  }));
  return out;
}
const studyMonths = pots => new Map(bySalaryMonth(pots.filter(p => p.kind === 'study' && !p.voided).flatMap(p => p.deposits || [])).map(x => [x.month, x.tot]));

/* כסף שזז בחשבון ולא נספר כהכנסה או כהוצאה (הלוואה שהתקבלה, החזר שעוד לא
   קוזז, העברות). בלעדיו "מה שנשאר" נראה כאילו הוא מה שקרה ליתרה בבנק.
   סילוק כרטיס (גם כאל, וגם זיכוי שכבר בפירוט) לא כאן: הקניות כבר בהוצאות. */
const SETTLES = /^(סילוק|זיכוי שכבר נספר)/;
function uncounted(moved) {
  const by = new Map();
  moved.filter(r => !r.rec && !r.cheque && !SETTLES.test(r.effWhy || '') && ![...SAVE_CATS, ...LOAN_CATS, HOUSE_CAT, 'סילוק אשראי'].includes(r.category))
    .forEach(r => { const k = r.category || 'אחר'; by.set(k, r2((by.get(k) || 0) + r.amount - (r.offsetUsed || 0))); });
  return [...by].filter(([, v]) => Math.abs(v) >= 1).map(([label, v]) => ({ label, v })).sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
}

/* שורות בכרטיס שאינן הוצאה (העברות, הון): לא בהוצאות, אבל יורדות מהחשבון
   בחיוב. בלעדיהן "נשאר בחשבון" גבוה ממה שקרה (ממצא המבקר, 26.12.2026). */
const CARD_MOVE = 'העברות מהכרטיס';
const isCardMove = r => creditBucket(r.cat) !== BUCKET.consume;

/* ── אחורה ── flows = flowView.flowsOf, eff = bankEffective, loans = loansView.loans.
   כל חודש שיש בו תנועות בחשבון, עד החודש שלפני החודש שרץ. */
export function pastView({ flows, eff, pots = [], loans = [], bankTo = '', rows = [], today }) {
  const cur = currentMonth(today), cover = coverage(eff, bankTo);
  const paid = loanMonths(loans), study = studyMonths(pots);
  const months = flows.filter(f => f.month < cur).map(f => {
    const cash = sum(eff.filter(r => SAVE_CATS.includes(r.category) && monthOfBank(r) === f.month), r => -r.amount);
    const loan = paid.get(f.month) || { principal: 0, interest: 0 };
    const house = sum(f.movedRows.filter(r => r.category === HOUSE_CAT), r => -r.amount);
    /* הלוואה שלא כוסתה מהשכר ירדה מהחשבון. מה שנוכה מהשכר מתקזז לאפס */
    const loanCash = sum(f.movedRows.filter(r => LOAN_CATS.includes(r.category)), r => -r.amount);
    const spend = r2(f.running + f.special);
    const card = r2(-sum(rows.filter(r => isCardMove(r) && monthOfBill(r.billing) === f.month), net));
    const other = [...uncounted(f.movedRows), ...(Math.abs(card) >= 1 ? [{ label: CARD_MOVE, v: card }] : [])], left = r2(f.income - spend - house - loanCash - cash);
    /* הסגירה של החודש, כל שקל פעם אחת: שלילי = כסף שהיה לפני החודש (או מינוס).
       fromBefore: האם כל ההעברה לחיסכון באה משם, או רק חלק ממנה */
    const close = sum([{ v: left }, ...other], x => x.v);
    const fromBefore = cash > 0 && close < 0 ? (cash + close <= 0 ? 'all' : 'part') : '';
    return {
      month: f.month, partial: !isFull(f.month, cover),
      cash, study: study.get(f.month) || 0, principal: loan.principal, interest: loan.interest,
      total: r2(cash + (study.get(f.month) || 0) + loan.principal),
      income: f.income, once: f.specialIn, spend,
      odd: compact(f.specialRows).map(x => ({ label: x.kind === 'credit' ? x.label : clean(x.row.desc), v: x.v })),
      house, loanCash, card, other, left, net: close, fromBefore,
    };
  });
  /* המצטבר רק מחודשים מלאים (יועד, 26.12.2026). חלקי מוצג בנפרד */
  const full = months.filter(m => !m.partial);
  return {
    months, from: full.length ? full[0].month : '',
    skipped: months.filter(m => m.partial && (m.cash || m.total)),
    cash: sum(full, m => m.cash), study: sum(full, m => m.study), principal: sum(full, m => m.principal), total: sum(full, m => m.total),
    noTerms: loans.filter(l => l.status === 'needs').length,
  };
}

/* ── מה חוזר ── מופיע בחודש המלא האחרון ובשניים מתוך שלושת האחרונים */
function recurring(history, pick, keyOf) {
  const by = new Map();
  history.forEach((f, i) => pick(f).forEach(({ row, v }) => {
    const key = keyOf(row);
    if (!key) return;
    const g = by.get(key) || by.set(key, { key, row, per: new Map(), dayOf: [] }).get(key);
    if (!g.per.has(i)) g.dayOf.push(days(row.date, `${f.month}-01`));
    g.per.set(i, r2((g.per.get(i) || 0) + v));
    g.row = row;
  }));
  const n = history.length, last3 = [n - 1, n - 2, n - 3].filter(i => i >= 0);
  return [...by.values()].filter(g => g.per.has(n - 1) && last3.filter(i => g.per.has(i)).length >= 2)
    .map(g => { const v = [...g.per.values()]; return { key: g.key, row: g.row, amount: r2(median(v)), spread: Math.max(...v) - Math.min(...v), n: v.length, offset: Math.round(median(g.dayOf)) }; });
}
const stable = (g, share) => g.spread <= Math.abs(g.amount) * share;
const usualDay = (month, offset) => new Date(Date.parse(`${month}-01`) + offset * 86400000).getUTCDate();

/* מנויים באשראי: בכל אחד משלושת החודשים, שורה אחת, סכום כמעט קבוע */
function subscriptions(rows, months) {
  if (months.length < 3) return new Map();
  const by = new Map();
  rows.forEach(r => {
    const i = months.indexOf(monthOfBill(r.billing));
    if (i < 0 || r.noteKind === 'installment' || r.oneOff || r.tag || creditBucket(r.cat) !== BUCKET.consume || !(net(r) > 0)) return;
    const k = `${r.card}|${r.norm}`, g = by.get(k) || by.set(k, { per: months.map(() => []), name: r.norm }).get(k);
    g.per[i].push(net(r));
  });
  return new Map([...by].filter(([, g]) => g.per.every(p => p.length === 1)).map(([k, g]) => {
    const v = g.per.map(p => p[0]);
    return Math.max(...v) - Math.min(...v) <= median(v) * 0.1 ? [k, { name: g.name, amount: r2(v[v.length - 1]) }] : null;
  }).filter(Boolean));
}

/* תשלומים שעוד לא הגיעו בחיוב של החודש: לפי החיוב האחרון של כל רכישה */
function installmentsDue(rows, month) {
  const billing = nextMonth(month), latest = new Map();
  rows.forEach(r => {
    if (r.noteKind !== 'installment' || !r.installments || !r.installment || !r.billing || r.billing > billing || creditBucket(r.cat) !== BUCKET.consume) return;
    /* תאריך הקנייה במפתח: ביטוח שנתי שחוזר הוא שתי רכישות, לא אחת */
    const k = `${r.card}|${r.norm}|${r.amount}|${r.installments}|${r.date}`, was = latest.get(k);
    if (!was || r.installment > was.installment) latest.set(k, r);
  });
  return [...latest.values()].filter(r => r.billing < billing && monthsApart(r.billing, billing) <= r.installments - r.installment);
}

const listOf = (names, max = 3) => names.slice(0, max).join(', ') + (names.length > max ? ` ועוד ${names.length - max}` : '');
const dm = iso => `${Number(iso.slice(8, 10))}.${Number(iso.slice(5, 7))}`;

/* עד מתי ראינו כל כרטיס בחיוב של החודש: כרטיס → יום. קובץ שירד אחרי יום
   החיוב (או קליטה בלי fileAt) = הפירוט סגור, אין יותר מה לאמוד. קובץ שירד
   לפני כן מכסה עד שלושה ימים לפניו: קנייה מגיעה לפירוט באיחור של 2–3 ימים (נמדד על שני קבצים). */
const POST_DAYS = 3, CLOSED = '9999-12-31';
export function creditSeen(imports, month) {
  const out = {}, key = nextMonth(month);
  (imports || []).filter(i => i.kind === 'credit' && i.status === 'ok' && !i.voided).forEach(i => {
    const bill = String(i.billingMonth || '').split('/').reverse().join('-');
    if (bill.slice(0, 7) !== key) return;
    const at = i.fileAt ? i.fileAt.slice(0, 10) : '';
    const to = !at || at >= bill ? CLOSED : new Date(Date.parse(at) - POST_DAYS * 86400000).toISOString().slice(0, 10);
    (i.cards || []).forEach(c => { if (to > (out[c] || '')) out[c] = to; });
  });
  return out;
}

/* ── החודש שרץ ──
   seen = creditSeen ·
   planned = settings/planned · extra = settings/monthPlan (הכנסה / חיסכון
   שהוסיפו) · stations = houseView.stations · loans = loansView.loans.
   מחזיר פריטים; הסכומים מסוכמים ב-totals, כדי שאפשר להחריג פריט. */
export function forecastMonth({ flows, eff, rows, pots = [], loans = [], stations = [], planned = null, extra = null, bankTo = '', cal = new Set(), seen = {}, today }) {
  const month = currentMonth(today), cover = coverage(eff, bankTo);
  const full = flows.filter(f => f.month < month && isFull(f.month, cover) && f.creditKnown !== false);
  const history = full.slice(-HISTORY), last3 = history.slice(-3).map(f => f.month);
  const now = flows.find(f => f.month === month) || { month, incomeRows: [], runningRows: [], specialRows: [], movedRows: [], income: 0 };
  const items = [], add = x => { if (Math.abs(x.v) >= 0.5 || x.group === 'est' || x.met) items.push(x); };

  const credit = rows.filter(r => monthOfBill(r.billing) === month && creditBucket(r.cat) === BUCKET.consume);
  const bankSpend = [...now.runningRows, ...now.specialRows].filter(x => !x.credit);
  const monthRows = eff.filter(r => monthOfBank(r) === month);
  const creditTo = credit.reduce((d, r) => (r.date > d && r.date <= today ? r.date : d), '');
  const bankUntil = cover ? (cover.until <= today ? cover.until : today) : '';
  const asOf = [creditTo, bankUntil].filter(Boolean).sort().pop() || '';
  /* כשפירוט כאל של החודש כבר נקלט, חיובי "הרשאה כאל" מחודשים בלי פירוט
     אינם חלק מהצפי: אותן קניות כבר בפירוט. */
  const calCovered = credit.some(r => cal.has(r.card)), lump = desc => calCovered && CAL.test(String(desc || ''));

  /* ── בפועל ── */
  now.incomeRows.forEach(({ row, v }) => add({ id: `done-in-${row.id}`, group: 'done', dir: 'in', label: clean(row.desc) || row.category, sub: `נכנסה ב-${dm(row.date)}`, v }));
  if (credit.length) add({ id: 'done-credit', group: 'done', dir: 'out', label: `אשראי${creditTo ? ` עד ${dm(creditTo)}` : ''}`, sub: `${credit.length} עסקאות, ${new Set(credit.map(r => r.card)).size} כרטיסים`, v: sum(credit, net) });
  if (bankSpend.length) add({ id: 'done-bank', group: 'done', dir: 'out', label: 'הוצאות מהחשבון', sub: `${bankSpend.length} תנועות`, v: sum(bankSpend, x => x.v) });
  const cardMoved = sum(rows.filter(r => isCardMove(r) && monthOfBill(r.billing) === month), net);
  if (Math.abs(cardMoved) >= 0.5) add({ id: 'done-card-move', group: 'done', dir: 'out', label: CARD_MOVE, sub: 'לא הוצאה, אבל יורדות בחיוב', v: cardMoved });
  const houseDone = monthRows.filter(r => r.effBucket === BUCKET.capital && r.category === HOUSE_CAT);
  if (houseDone.length) add({ id: 'done-house', group: 'done', dir: 'out', label: 'תשלום לבית', sub: 'אינו חיסכון', v: sum(houseDone, r => -r.amount) });
  const loanDone = sum(monthRows.filter(r => LOAN_CATS.includes(r.category)), r => -r.amount);
  if (loanDone >= 0.5) add({ id: 'done-loan', group: 'done', dir: 'out', label: 'החזרי הלוואה מהחשבון', sub: 'מה שלא נוכה מהשכר', v: loanDone });
  const savedRows = eff.filter(r => SAVE_CATS.includes(r.category) && monthOfBank(r) === month);
  savedRows.forEach(r => add({ id: `done-save-${r.id}`, group: 'done', dir: 'save', label: r.amount < 0 ? (r.category === 'השקעות' ? 'העברה לתיק' : 'העברה לחיסכון') : 'משיכה מהחיסכון או מהתיק', sub: `${clean(r.desc)} · ${dm(r.date)}`, v: r2(-r.amount) }));

  /* ── ידוע מראש ── */
  const seenSig = new Set(monthRows.map(r => sig(r.desc)));
  const gifts = monthlyGifts(eff, last3);
  const incomeFixed = recurring(history, f => f.incomeRows.filter(x => !ONCE_IN.includes(x.row.category) || gifts.has(sig(x.row.desc))), row => sig(row.desc));
  /* משכורת או מתנה: העברה קטנה מאותו שולח (הפרש, תוספת) אינה הסכום הקבוע */
  const got = key => sum(now.incomeRows.filter(x => sig(x.row.desc) === key), x => x.v);
  const arrived = g => (['משכורת', 'מתנות'].includes(g.row.category) ? got(g.key) >= g.amount / 2 : seenSig.has(g.key));
  incomeFixed.filter(g => !arrived(g)).forEach(g => add({ id: `in-${g.key}`, group: 'known', dir: 'in',
    label: g.row.category === 'משכורת' ? `משכורת, ${clean(g.row.desc)}` : g.row.category === 'מתנות' ? `מתנה חודשית, ${clean(g.row.desc)}` : clean(g.row.desc) || g.row.category,
    sub: `${g.n > 1 ? `לפי ${g.n} החודשים האחרונים` : 'כמו בחודש הקודם'}, בדרך כלל ב-${usualDay(month, g.offset)} לחודש`, v: g.amount, salary: g.row.category === 'משכורת' }));

  const bankFixed = recurring(history, f => f.runningRows.filter(x => !x.credit && !lump(x.row.desc)), row => sig(row.desc)).filter(g => g.amount > 0 && stable(g, 0.35));
  const bankKeys = new Set(bankFixed.map(g => g.key));
  const standing = bankFixed.filter(g => !seenSig.has(g.key));
  if (standing.length) add({ id: 'standing', group: 'known', dir: 'out', label: 'הוראות קבע וחיובים קבועים', sub: listOf(standing.map(g => clean(g.row.desc))), v: sum(standing, g => g.amount) });

  const saveFixed = recurring(history, f => f.movedRows.filter(isSaving).map(row => ({ row, v: -row.amount })), row => sig(row.desc)).filter(g => stable(g, 0.1) && !seenSig.has(g.key));
  saveFixed.forEach(g => add({ id: `save-${g.key}`, group: 'known', dir: 'save', label: g.row.category === 'השקעות' ? 'העברה לתיק' : 'העברה לחיסכון', sub: `${clean(g.row.desc)}, חוזרת כל חודש`, v: g.amount }));

  const due = installmentsDue(rows, month);
  if (due.length) add({ id: 'installments', group: 'known', dir: 'out', label: 'תשלומים פתוחים', sub: `${due.length === 1 ? 'רכישה אחת' : `${due.length} רכישות`}, לפי פירוט האשראי`, v: sum(due, r => r.charge) });

  const subsAll = subscriptions(rows, last3), hereNow = new Set(rows.filter(r => monthOfBill(r.billing) === month).map(r => `${r.card}|${r.norm}`));
  const subs = [...subsAll].filter(([k]) => !hereNow.has(k)).map(([, v]) => v);
  if (subs.length) add({ id: 'subs', group: 'known', dir: 'out', label: 'מנויים שעוד לא חויבו', sub: listOf(subs.map(s => s.name)), v: sum(subs, s => s.amount) });

  /* הוצאה מתוכננת שכבר ירדה: אותו סכום, עד 1%, בקנייה או בתנועה של החודש. כל שורה מתאימה להוצאה אחת */
  const paidRows = [
    ...credit.filter(r => !(r.noteKind === 'installment' && r.installment > 1) && !subsAll.has(`${r.card}|${r.norm}`)).map(r => ({ date: r.date, name: r.norm, of: [net(r), Number(r.amount) || 0] })),
    ...bankSpend.filter(x => !bankKeys.has(sig(x.row.desc))).map(x => ({ date: x.row.date, name: clean(x.row.desc), of: [x.v] })),
  ];
  Object.entries((planned && planned.items) || {}).filter(([, v]) => v && v.month === month).forEach(([id, v]) => {
    const amount = Number(v.amount) || 0, i = paidRows.findIndex(p => p.of.some(a => Math.abs(a - amount) <= amount * 0.01));
    const paid = amount > 0 && i >= 0 ? paidRows.splice(i, 1)[0] : null;
    add({ id, group: 'known', dir: 'out', label: v.label || 'הוצאה מתוכננת', planned: true, met: !!paid, v: paid ? 0 : amount,
      sub: paid ? `כבר ירדה ב-${dm(paid.date)} (${paid.name}), ולכן לא נספרת שוב` : 'הוצאה מתוכננת' });
  });
  Object.entries((extra && extra.items) || {}).filter(([, v]) => v && v.month === month).forEach(([id, v]) => add({ id, group: 'known', dir: v.kind === 'save' ? 'save' : 'in', label: v.label || (v.kind === 'save' ? 'העברה לחיסכון' : 'הכנסה'), sub: 'אילוץ שהוספתם', v: Number(v.amount) || 0, extra: true }));
  stations.filter(s => s.month === month && s.left >= 1).forEach(s => add({ id: `house-${s.id}`, group: 'known', dir: 'out', label: `תשלום לבית: ${s.label}`, sub: 'לפי תחנות הדירה', v: s.left }));
  const planLoan = loans.filter(l => !l.viaSalary).flatMap(l => (l.rows || []).filter(r => r.src === 'plan' && monthOfDay(r.date) === month));
  if (planLoan.length) add({ id: 'loan-plan', group: 'known', dir: 'out', label: 'החזרי הלוואה מהחשבון', sub: 'לפי לוח הסילוקין', v: sum(planLoan, r => r.pay) });

  /* המשכורת הידועה היא לפי העבר, והיא כבר אחרי ניכוי ההלוואות של אז. כשהלוח
     משתנה (הלוואה חדשה או שהסתיימה), ההפרש נכנס לצפי. */
  if (items.some(x => x.group === 'known' && x.dir === 'in' && x.salary)) {
    const deducted = m => sum(loans.filter(l => l.viaSalary).flatMap(l => (l.rows || []).filter(r => monthOfDay(r.date) === m)), r => r.pay);
    const change = r2(deducted(month) - median(history.map(f => deducted(f.month))));
    if (Math.abs(change) >= 50) add({ id: 'salary-loans', group: 'known', dir: 'out', label: change > 0 ? 'ניכוי הלוואות גדול יותר מהמשכורת' : 'ניכוי הלוואות קטן יותר מהמשכורת', sub: 'לפי לוח הסילוקין, מול החודשים האחרונים', v: change });
  }

  /* ── אומדן ── */
  const newCredit = r => !(r.noteKind === 'installment' && r.installment > 1) && !r.oneOff && !r.tag && !subsAll.has(`${r.card}|${r.norm}`) && creditBucket(r.cat) === BUCKET.consume;
  const lastOf = {};
  rows.forEach(r => { if (monthOfBill(r.billing) === month && r.date <= today && r.date > (lastOf[r.card] || '')) lastOf[r.card] = r.date; });
  const cutOf = card => { const to = [lastOf[card] || '', seen[card] || ''].sort().pop(); return to ? days(to, `${month}-01`) : -1; };
  const cutB = bankUntil ? days(bankUntil, `${month}-01`) : -1;
  /* תשלומים מהחשבון הם מעטים וגדולים, והיום שלהם זז. מה שכבר ירד החודש
     באותה קטגוריה מכסה את מה שהיה בחודש קודם, גם אם אז הוא ירד מאוחר יותר. */
  const variable = x => !x.credit && !lump(x.row.desc) && !bankKeys.has(sig(x.row.desc));
  const paidCat = new Map();
  now.runningRows.filter(variable).forEach(x => paidCat.set(catOf(x), (paidCat.get(catOf(x)) || 0) + x.v));
  const per = history.map(f => {
    const m = new Map(), put = (cat, v) => m.set(cat, (m.get(cat) || 0) + v), late = r => days(r.date, `${f.month}-01`) > cutOf(r.card);
    rows.forEach(r => { if (monthOfBill(r.billing) === f.month && newCredit(r) && late(r)) put(catOf({ credit: true, row: r }), net(r)); });
    rows.forEach(r => { if (monthOfBill(r.billing) === f.month && isCardMove(r) && late(r)) put(CARD_MOVE, net(r)); });
    const whole = new Map(), after = new Map(), up = (to, k, v) => to.set(k, (to.get(k) || 0) + v);
    f.runningRows.filter(variable).forEach(x => { up(whole, catOf(x), x.v); if (days(x.row.date, `${f.month}-01`) > cutB) up(after, catOf(x), x.v); });
    after.forEach((v, cat) => put(cat, Math.max(0, Math.min(v, whole.get(cat) - (paidCat.get(cat) || 0)))));
    return m;
  });
  if (per.length) {
    const cats = [...new Set(per.flatMap(m => [...m.keys()]))].map(cat => ({ cat, hist: per.map(m => r2(m.get(cat) || 0)) }))
      .map(c => ({ ...c, mean: r2(c.hist.reduce((a, v) => a + v, 0) / per.length) })).sort((a, b) => b.mean - a.mean);
    const top = cats.length > 5 ? cats.slice(0, 4) : cats, rest = cats.slice(top.length);
    if (rest.length) top.push({ cat: 'כל השאר', hist: per.map((_, i) => r2(rest.reduce((a, c) => a + c.hist[i], 0))), mean: r2(rest.reduce((a, c) => a + c.mean, 0)) });
    top.forEach(c => add({ id: `est-${c.cat}`, group: 'est', dir: 'out', label: c.cat, sub: `בין החודש הנמוך לגבוה: ₪${Math.round(Math.max(0, Math.min(...c.hist))).toLocaleString('en-US')} עד ₪${Math.round(Math.max(...c.hist)).toLocaleString('en-US')}`, v: c.mean, hist: c.hist }));
  }

  /* השתלמות וקרן: לצד החיסכון, לא חלק מהיתרה בחשבון */
  const study = sum(pots.filter(p => p.kind === 'study' && !p.voided), p => effectiveMonthly(p).value);
  const principal = (loanMonths(loans, null).get(month) || { principal: 0 }).principal;

  return { month, asOf, creditTo, items, study, principal, months: history.length };
}

/* off = Set של מזהי פריטים שהוחרגו. הטווח = האומדן בחודש היקר והזול
   מבין אלה שנמדדו, על כל הסעיפים שנשארו יחד. */
export function totals(items, off = new Set()) {
  const on = items.filter(x => !off.has(x.id));
  const of = f => sum(on.filter(f), x => x.v);
  const income = of(x => x.dir === 'in'), saved = of(x => x.dir === 'save');
  const done = of(x => x.dir === 'out' && x.group === 'done'), known = of(x => x.dir === 'out' && x.group === 'known');
  const estItems = on.filter(x => x.group === 'est'), est = sum(estItems, x => x.v);
  const hist = estItems.length ? estItems[0].hist.map((_, i) => r2(estItems.reduce((a, x) => a + x.hist[i], 0))) : [est];
  const left = r2(income - done - known - est - saved);
  return {
    income, saved, savedDone: of(x => x.dir === 'save' && x.group === 'done'), done, known, est, left,
    lo: r2(left - Math.max(0, Math.max(...hist) - est)), hi: r2(left + Math.max(0, est - Math.min(...hist))),
  };
}

export function nextUpdate(today) {
  const d = Number(today.slice(8, 10)), next = UPDATE_DAYS.find(x => x > d);
  const month = next ? today.slice(0, 7) : nextMonth(today.slice(0, 7));
  return `${month}-${String(next || UPDATE_DAYS[0]).padStart(2, '0')}`;
}

/* ── בדיקה לאחור ── הצפי כפי שהיה יוצא ב-23 של כל חודש סגור, מאותו
   מנוע ורק מהשורות שתאריכן עד אז, מול מה שקרה, בלי תשלומים לבית. לא צפי שנשמר בזמן אמת. */
export function backtest({ eff, rows, past, oneOff = null, loans = [], cal = new Set(), day = 23, max = HISTORY }) {
  const out = [];
  past.months.filter(m => !m.partial).slice(-max).forEach(m => {
    const today = `${m.month}-${day}`, e = eff.filter(r => r.date <= today), rs = rows.filter(r => r.date <= today && r.billing <= nextMonth(m.month));
    const flows = flowMonths(e).map(month => monthFlow({ month, bank: e, rows: rs, oneOff }));
    /* אז ראינו כל כרטיס עד היום הזה */
    const seen = Object.fromEntries([...new Set(rs.map(r => r.card))].map(c => [c, today]));
    const F = forecastMonth({ flows, eff: e, rows: rs, loans, cal, seen, today });
    if (F.months < 3) return;
    /* תשלומים לבית לא בשני הצדדים: תחנות הדירה של אז לא ידועות כאן */
    out.push({ month: m.month, forecast: totals(F.items, new Set(['done-house'])).left, actual: r2(m.left + m.house + m.card) });
  });
  return { list: out, error: out.length ? r2(out.reduce((a, x) => a + Math.abs(x.forecast - x.actual), 0) / out.length) : null };
}
