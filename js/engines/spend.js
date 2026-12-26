/* ================================================================
   SPEND — "על מה הוצאנו כסף". קיבוץ, הצעות, קיזוזים וסיכומים. טהור.

   הוסב מ-FinanceAPP v3 (js/modules/expenses.js, 41 בדיקות, אומת
   ב-Playwright מול 574 שורות אמת ב-5.9.2026) והותאם למסמכי v4:
   תאריך הוא מחרוזת יום, חודש חיוב הוא 'YYYY-MM' (billingKey), ושמות
   הדליים הם של v4 (הכנסה · צריכה · העברה · הון).

   ההכרעות מהאפיון (5.9.2026) שהקוד הזה מממש:
   · ארבעה דליים. רק "צריכה" עונה על "על מה הוצאנו". העברות מקוזזות
     ומוצגות בנפרד. הדלי נגזר מהקטגוריה (creditBucket) — לא נשמר.
   · כלל לא מוחל אחורה. הוא הופך הצעה, ויועד מאשר בקבוצות.
   · שלושה מצבים לשורה: pending · auto (נספר, מסומן לסקירה) · ok.
   · זוג מתקזז (אותו כרטיס, סכום הפוך בדיוק, ±3 ימים) ננעל לבד.
     כל זיכוי אחר — קישור ידני (offsetOf), ופאנל "נכנסו ולא שויכו".
   · תשלומים: נספר מה שחויב בפועל; מה שנשאר — פאנל נפרד.
   · בסיס זמן: חיוב (מתלכד עם הבנק) או קנייה (ברירת המחדל במסך, 24.12).

   ⚠️ המנוע לא מנרמל שמות סוחרים. הנירמול קורה בקליטה (merchants.js)
   ונשמר ב-merchantNorm. עותק שני של הנירמול היה נפרד בשקט.
   ================================================================ */
import { monthOfBank, monthOfBill } from './month.js';
import { chequeStates, isBounced, CHEQUE } from './cheques.js';
import { creditBucket } from './ingestPlan.js';
import { reconcile } from './bankRules.js';

export const BUCKET = { income: 'הכנסה', consume: 'צריכה', transfer: 'העברה', capital: 'הון' };
export const PENDING = 'עוד לא סווג';

/* הוצאה חד-פעמית (יועד, 23.12.2026): סימון עם הערה, לא קטגוריה. היא
   נספרת בצריכה כרגיל. יש לה קטגוריה — נשארת בה; אין לה — מוצגת תחת
   "חד-פעמי" ולא "עוד לא סווג", כי ההחלטה כבר התקבלה.
   marks = settings/oneOff ‏{ items: { [מזהה הוצאה]: { note } } }. */
export const ONEOFF = 'חד-פעמי';
/* "לא זוכר": השורה נסגרת ונספרת בצריכה, ולא משמשת הצעה לשורות אחרות */
export const UNKNOWN = 'לא ידוע';
export const undecided = r => !r.cat && !r.offsetOf && !r.oneOff && !(r.back && net(r) === 0);

/* מילות עצירה. ערים וסיומות מסלקה הן ידע של יועד — `יבנה` לבדה
   קישרה 13 סוחרים שאין ביניהם דבר (נמדד 5.9.2026). */
export const STOP = ['בעמ', 'בע', 'מ', 'ה', 'בית', 'של', 'רשת', 'ישראל', 'אתר', 'סנטר', 'טאון', 'מרכז', 'חנות',
  'יבנה', 'ציונה', 'גבעתיים', 'מידטאון', 'איכילוב', 'רמבם', 'גמא', 'יציל', 'ראשלצ', 'רחובות',
  'אשדוד', 'חיפה', 'ירושלים', 'בעיר', 'העמק', 'השרון', 'דיזנגוף', 'הקישון', 'נתבג', 'אילון',
  'LTD', 'THE', 'AND', 'INC', 'CO'];

/* הצעה לפי מילה בשם. לא נכתבת לשום מקום — רק ממלאת מראש את הבורר.
   השמות חייבים להתאים ל-CATS_FALLBACK: הצעה עם שם ישן הייתה מחזירה
   קטגוריה כפולה באישור הראשון. בדיקה נועלת את זה. */
export const KEYWORDS = [
  ['בייקרי|רולדין|מאפ|לחם|קייזר|קונדיטור|לוליטה|בייקר|כהנים|בבקה', 'מסעדות ובתי קפה', 'בית קפה ומאפייה'],
  ['קפה|ארומה|אספרסו|CAFE|COFFEE', 'מסעדות ובתי קפה', 'בית קפה ומאפייה'],
  ['WOLT', 'מסעדות ובתי קפה', 'משלוחים'],
  ['בורגר|פיצה|חומוס|מסעדת|סושי|גריל|שווארמה|פלאפל', 'מסעדות ובתי קפה', 'מסעדה'],
  ['גלידה|גלידת|ממתקים|סוויט', 'מסעדות ובתי קפה', 'גלידות ומתוקים'],
  ['פירות|ירקות', 'מזון', 'ירקות ופירות'],
  ['מרקט|צרכני|מכולת|סופרמרקט|שופרסל|רמי לוי', 'מזון', 'סופרמרקט'],
  ['מוביט|רכבת|תחבורה', 'תחבורה ורכב', 'תחבורה ציבורית'],
  ['חניון|חניה|פנגו', 'תחבורה ורכב', 'חניה'],
  ['דלק|סונול|YELLOW|מנטה|פז ', 'תחבורה ורכב', 'דלק'],
  ['פספורטכארד', 'חופשות', 'ביטוח נסיעות'],
  ['ביטוח', 'ביטוח', ''],
  ['כושר|פילאטיס|GYM', 'בריאות וטיפוח', 'כושר'],
  ['אוניברסיט|מכללה', 'לימודים', ''],
  ['רפואי|מכבי|כללית|שיבא|קופת', 'בריאות וטיפוח', 'רפואה'],
  ['פארם', 'בריאות וטיפוח', 'פארם'],
  ['שיער|קוסמט', 'בריאות וטיפוח', 'טיפוח'],
  ['DUTY FREE|דיוטי|טרמינל', 'חופשות', 'קניות בחו״ל'],
  ['מלון|HOTEL|נופש', 'חופשות', 'מלונות'],
  ['משתלה|משתלת|משתלות|גינון', 'בית', 'גינון'],
  ['טרלידור|אינסטלט|חשמלאי', 'בית', 'תחזוקה ותיקונים'],
  ['ניקיון|נקיון', 'בית', 'ניקיון'],
  ['איקאה|רהיט|פוקס הום|פנדה הום|הום סנטרס', 'צרכנות', 'לבית'],
  ['זארה|אינטימה|גוטקס|VICTORIA|ביגוד', 'צרכנות', 'ביגוד'],
  ['KSP|K S P|מחשב|אלקטרו', 'צרכנות', 'אלקטרוניקה'],
  ['ALIEXPRESS', 'צרכנות', 'כללי'],
  ['PAYBOX|BIT |ביט |העברה', 'העברות', 'העברה אישית'],
  ['SPOTIFY|PRIME|APPLECOM|ANTHROPIC|TRADINGVIEW|RISEUP|YES', 'מנויים', 'תוכנה'],
];

/* קטגוריות ברירת מחדל — רק כשאין אוסף categories במסד. החלוקה של יועד
   (26.12.2026): מזון = מה שמביאים הביתה, מסעדות = מה שאוכלים בחוץ; בית =
   שירותים ותחזוקה, ומוצרים לבית הם צרכנות; חניה בארץ תמיד בתחבורה. */
export const CATS_FALLBACK = {
  'מזון': ['סופרמרקט', 'ירקות ופירות', 'מזון בריאות'],
  'מסעדות ובתי קפה': ['מסעדה', 'בית קפה ומאפייה', 'משלוחים', 'גלידות ומתוקים', 'מכונות אוטומטיות'],
  'צרכנות': ['ביגוד', 'אלקטרוניקה', 'לבית', 'כללי'],
  'בית': ['שירותים לבית', 'תחזוקה ותיקונים', 'גינון', 'ניקיון', 'ועד ושירותים'],
  'בריאות וטיפוח': ['פארם', 'רפואה', 'טיפוח', 'כושר'],
  'תחבורה ורכב': ['חניה', 'דלק', 'רכב', 'תחבורה ציבורית', 'כבישי אגרה', 'מוניות'],
  'חופשות': ['טיסות', 'מלונות', 'אטרקציות', 'אוכל בחו״ל', 'קניות בחו״ל', 'תחבורה בחו״ל', 'ביטוח נסיעות'],
  'מנויים': ['מדיה', 'תוכנה', 'תקשורת'],
  'ביטוח': ['ביטוח חיים', 'ביטוח רכב'],
  'לימודים': [], 'מתנות': [], 'העברות': ['העברה אישית', 'הוחזר'],
};

const round2 = v => Math.round(v * 100) / 100;
const s = v => (v == null ? '' : String(v).trim());
const n = v => { const x = Number(v); return isFinite(x) ? x : 0; };

/* מסמך expenses → שורה פנימית. שמות קצרים כמו ב-v3, כדי שהלוגיקה
   המוסבת תישאר קריאה מול המקור. */
export function rowOf(d, marks, offsets) {
  const mark = marks && marks.items && marks.items[d.id];
  const off = offsetFor(d, offsets);
  return {
    back: off ? off.amount : 0, backNote: off ? s(off.note) : '', backSrc: off ? s(off.src) : '',
    id: d.id, date: s(d.date), card: s(d.card), billing: s(d.billingKey),
    merchant: s(d.merchant), norm: s(d.merchantNorm) || s(d.merchant),
    amount: n(d.amount), charge: n(d.charge),
    note: s(d.note), noteKind: s(d.noteKind),
    installment: n(d.installment), installments: n(d.installments),
    cat: s(d.category), sub: s(d.subcategory), tag: s(d.tag),
    status: s(d.status) || 'pending', ruleId: s(d.ruleId), offsetOf: s(d.offsetOf),
    oneOff: !!mark, memo: mark ? s(mark.note) : '',
  };
}

/* ── קיזוז החזר מחוץ לכרטיס (פייבוקס, ביט, מזומן) ── settings/offsets:
   items.<מזהה הוצאה> = { amount, src: מזהה שורת עו"ש או '', note }.
   החיוב עצמו לא משתנה (הוא מה שירד בכרטיס); מה שנספר כהוצאה הוא net. */
function offsetFor(d, offsets) {
  const o = offsets && offsets.items && offsets.items[d.id];
  const amount = o ? round2(Math.min(n(o.amount), n(d.charge))) : 0;
  return amount > 0 ? { ...o, amount } : null;
}
export const net = r => round2(r.charge - (r.back || 0));

/* מסמכי הוצאות כשהחיוב כבר אחרי קיזוז — לחיסכון החודשי. לא לסילוק
   מול הבנק: שם משווים את מה שחויב באמת. */
export function applyOffsets(expenses, offsets) {
  return expenses.map(d => { const o = offsetFor(d, offsets); return o ? { ...d, charge: round2(n(d.charge) - o.amount) } : d; });
}

/* כמה מכל שורת עו"ש כבר שימש לקיזוז. */
export function offsetUsed(expenses, offsets) {
  const m = {};
  expenses.forEach(d => { const o = offsetFor(d, offsets); if (o && o.src) m[o.src] = round2((m[o.src] || 0) + o.amount); });
  return m;
}

/* מועמדים בעו"ש להחזר על הוצאה: כסף שנכנס (לא משכורת), מ-3 ימים לפניה
   עד 120 אחריה, שעוד נשאר ממנו משהו. הקרובים בסכום קודם. הצעה בלבד. */
export function refundCandidates(expense, bank, used = {}, { limit = 12 } = {}) {
  const t = Date.parse(expense.date) || 0;
  const cheques = chequeStates(bank);
  return bank.filter(b => b.amount > 0 && b.category !== 'משכורת' && !isBounced(cheques, b.id))
    .map(b => ({ b, left: round2(b.amount - (used[b.id] || 0)), dt: ((Date.parse(b.date) || 0) - t) / 86400000 }))
    .filter(x => x.left > 0 && x.dt >= -3 && x.dt <= 120)
    .sort((a, b) => Math.abs(a.left - expense.charge) - Math.abs(b.left - expense.charge) || a.dt - b.dt)
    .slice(0, limit).map(x => ({ ...x.b, left: x.left }));
}

/* ── קטגוריות: מסמכי categories → { קטגוריה: [תתי קטגוריה] } ── */
export function catMap(catDocs, rows = []) {
  const m = {};
  (catDocs || []).filter(c => c.active !== false && s(c.category))
    .sort((a, b) => (n(a.order) - n(b.order)) || s(a.category).localeCompare(s(b.category)))
    .forEach(c => { (m[c.category] = m[c.category] || []); if (s(c.subcategory) && !m[c.category].includes(c.subcategory)) m[c.category].push(c.subcategory); });
  const base = Object.keys(m).length ? m : JSON.parse(JSON.stringify(CATS_FALLBACK));
  /* קטגוריה שבשימוש בשורה אבל חסרה ברשימה — מוצגת, לא נעלמת */
  rows.forEach(r => { if (r.cat && !base[r.cat]) base[r.cat] = []; if (r.cat && r.sub && !base[r.cat].includes(r.sub)) base[r.cat].push(r.sub); });
  return base;
}

/* ── אסימונים ── ≥3 תווים, לא מילת עצירה. */
export function tokens(str, stop = STOP) {
  const block = new Set(stop.map(t => String(t).toUpperCase()));
  return String(str || '').toUpperCase().split(/[\s\-–—/.,()]+/).filter(t => t.length >= 3 && !block.has(t));
}

/* ── צבירת שורות לסוחרים ── */
export function byMerchant(rows) {
  const m = {};
  rows.forEach(r => {
    const o = m[r.norm] = m[r.norm] || { norm: r.norm, sample: r.merchant, rows: 0, total: 0, mo: {}, cards: {}, ids: [] };
    o.rows++; o.total += r.charge; o.ids.push(r.id);
    o.mo[r.billing] = round2((o.mo[r.billing] || 0) + r.charge);
    o.cards[r.card] = 1;
  });
  return Object.values(m).map(o => ({ ...o, total: round2(o.total), cards: Object.keys(o.cards) }));
}

/* ── קיבוץ סוחרים ── חמדני: בכל סבב האסימון עם הציון הגבוה. ציון =
   גודל × (0.4 + שיעור הפתיחה). שם עסק פותח את השם ("סופר פארם"), שם
   עיר יושב בסוף ("רמי לוי - יבנה"). שיעור הפתיחה קובע רק מה מסומן
   מראש — לעולם לא מה נכתב. */
export function group(merchants, { stopwords, minLead = 0.5 } = {}) {
  const stop = stopwords && stopwords.length ? stopwords : STOP;
  const stat = {};
  merchants.forEach(o => {
    const seen = new Set();
    tokens(o.norm, stop).forEach((x, i) => {
      if (seen.has(x)) return; seen.add(x);
      const st = stat[x] = stat[x] || { token: x, ms: [], first: 0 };
      st.ms.push(o);
      if (i === 0) st.first++;
    });
  });
  const taken = new Set(), groups = [];
  for (;;) {
    let best = null;
    for (const k of Object.keys(stat)) {
      const free = stat[k].ms.filter(o => !taken.has(o.norm));
      if (free.length < 2) continue;
      const lead = stat[k].first / stat[k].ms.length;
      const score = free.length * (0.4 + lead);
      if (!best || score > best.score) best = { token: k, free, lead, score };
    }
    if (!best) break;
    best.free.forEach(o => taken.add(o.norm));
    groups.push({
      token: best.token, lead: Math.round(best.lead * 100), confident: best.lead >= minLead,
      members: best.free.slice().sort((a, b) => b.total - a.total),
      rows: best.free.reduce((a, o) => a + o.rows, 0),
      total: round2(best.free.reduce((a, o) => a + o.total, 0)),
    });
  }
  groups.sort((a, b) => b.total - a.total);
  const singles = merchants.filter(o => !taken.has(o.norm)).sort((a, b) => b.total - a.total);
  return { groups, singles };
}

/* ── עוגנים להצעה משכן ── אסימון בשתי קטגוריות שונות נפסל (אחרת
   `סופר` היה מקשר סופר-פארם לסופרמרקט). */
export function buildAnchors(rows, stop = STOP) {
  const m = {};
  rows.forEach(r => {
    if (!r.cat) return;
    tokens(r.norm, stop).forEach(t => {
      const a = m[t] = m[t] || { token: t, cat: r.cat, sub: r.sub, n: 0, conflict: false };
      if (a.cat !== r.cat) a.conflict = true;
      a.n++;
    });
  });
  return Object.fromEntries(Object.entries(m).filter(([, a]) => !a.conflict));
}

export function suggest(name, { keywords = KEYWORDS, anchors = {}, stopwords } = {}) {
  for (const [re, cat, sub] of keywords) {
    try { if (new RegExp(re, 'i').test(name)) return { cat, sub, via: 'keyword' }; } catch (e) { /* ביטוי שבור — מדלגים */ }
  }
  let best = null;
  tokens(name, stopwords).forEach(t => { const a = anchors[t]; if (a && (!best || a.n > best.n)) best = a; });
  return best ? { cat: best.cat, sub: best.sub, via: `neighbor:${best.token}` } : { cat: '', sub: '', via: '' };
}

/* מה מחכה להחלטה: קבוצות וסוחרים בודדים מהשורות בלי קטגוריה, עם הצעה. */
export function decisions(rows, { stopwords = STOP } = {}) {
  const anchors = buildAnchors(rows.filter(r => r.cat && r.cat !== UNKNOWN), stopwords);
  const pend = byMerchant(rows.filter(undecided));   // זיכוי מקושר או חד-פעמי כבר הוכרעו
  const g = group(pend, { stopwords });
  const ctx = { anchors, stopwords };
  g.groups.forEach(x => { const a = suggest(x.members[0].norm, ctx); x.sug = a.cat ? a : suggest(x.token, ctx); });
  g.singles.forEach(x => { x.sug = suggest(x.norm, ctx); });
  return g;
}

/* שורות שסווגו אוטומטית (כלל) ומחכות לעין אנושית — מקובצות לפי
   קטגוריה, כדי לאשר קבוצה בלחיצה. */
export function autoReview(rows) {
  const m = {};
  rows.filter(r => r.status === 'auto' && r.cat).forEach(r => {
    const k = `${r.cat}|${r.sub}`;
    const o = m[k] = m[k] || { key: k, cat: r.cat, sub: r.sub, rows: [], total: 0, merchants: new Set() };
    o.rows.push(r); o.total = round2(o.total + r.charge); o.merchants.add(r.norm);
  });
  return Object.values(m).map(o => ({ ...o, merchants: [...o.merchants] })).sort((a, b) => b.total - a.total);
}

export function progress(rows) {
  /* זיכוי שקושר להוצאה (offsetOf) נחשב מוכרע — הוא נספר בקטגוריה שלה */
  const done = r => r.cat || r.offsetOf || (r.back && net(r) === 0);
  const ok = rows.filter(r => (r.status === 'ok' && done(r)) || (r.oneOff && !done(r))).length;
  const auto = rows.filter(r => r.status === 'auto' && done(r)).length;
  return { ok, auto, pending: rows.length - ok - auto, total: rows.length };
}

/* ── זוגות מתקזזים ── עסקה והיפוכה: אותו כרטיס, סכום הפוך בדיוק,
   עד 3 ימים. רק ההתאמה המדויקת ננעלת (נמדד: 2 זוגות מתוך 574). */
export function washPairs(rows, days = 3) {
  const win = days * 86400000;
  const ms = d => Date.parse(d) || 0;          // 'YYYY-MM-DD' → חצות UTC; ההפרש לא תלוי אזור
  const neg = rows.filter(r => r.charge < 0 && !r.offsetOf), pos = rows.filter(r => r.charge > 0);
  const used = new Set(), pairs = [];
  neg.forEach(a => {
    const b = pos.find(p => !used.has(p.id) && p.card === a.card && Math.abs(p.charge + a.charge) <= 0.01 && Math.abs(ms(p.date) - ms(a.date)) <= win);
    if (b) { used.add(b.id); pairs.push({ credit: a, debit: b, amount: Math.abs(a.charge) }); }
  });
  return pairs;
}

/* החודש שבו השורה נספרת. billing = חודש החיוב. month = החודש שלפניו, שבו
   קנינו (engines/month.js), וכך גם תשלום מתוך כמה: כל חיוב הוא חודש אחד. */
const monthOf = (r, basis) => (basis !== 'month' ? r.billing : monthOfBill(r.billing) || r.date.slice(0, 7));

/* הקטגוריה שבה השורה נספרת. זיכוי שקושר ידנית להוצאה (offsetOf) יורש
   את הקטגוריה שלה — כך החזר על מעיל מקטין את "ביגוד" ולא נשאר צף. */
function effCat(r, byId) {
  if (r.cat) return { cat: r.cat, sub: r.sub };
  const target = r.offsetOf && byId[r.offsetOf];
  if (target && target.cat) return { cat: target.cat, sub: target.sub };
  if (r.oneOff || (target && target.oneOff)) return { cat: ONEOFF, sub: '' };
  return { cat: '', sub: '' };
}

/* סינון אחד לסיכום ולרשימת השורות — כדי ש"₪1,200 מזון" ייפתח בדיוק
   לשורות שמסתכמות ב-₪1,200. בדיקה נועלת את השוויון. */
function filterFn(opts, byId) {
  const basis = opts.basis === 'month' ? 'month' : 'billing';
  const wash = new Set();
  /* לפי חיוב, זוג שירד בחודש אחד וחזר בחודש אחר לא מתקזז: כך באמת זז הכסף
     בחשבון, וכך הוא נספר ב"עו"ש ותזרים" ובבית. */
  (opts.washPairs || []).forEach(p => { if (p.credit.billing === p.debit.billing) { wash.add(p.credit.id); wash.add(p.debit.id); } });
  return {
    basis, wash,
    keep: r => {
      if (wash.has(r.id)) return false;
      if (opts.month && opts.month !== 'all' && monthOf(r, basis) !== opts.month) return false;
      if (opts.tag && opts.tag !== 'all' && r.tag !== opts.tag) return false;
      return true;
    },
    cat: r => effCat(r, byId),
  };
}

const indexById = rows => Object.fromEntries(rows.map(r => [r.id, r]));

export function summarize(rows, opts = {}) {
  const byId = indexById(rows);
  const f = filterFn(opts, byId);
  const byCat = {}, bySub = {}, byMonth = {}, byTag = {}, buckets = {};
  let consume = 0, transfer = 0, capital = 0, pending = 0, washed = 0, used = 0, oneOff = 0, returned = 0;
  rows.forEach(r => {
    if (f.wash.has(r.id)) { washed += Math.abs(r.charge); return; }
    if (!f.keep(r)) return;
    used++;
    const { cat, sub } = f.cat(r);
    const v = net(r);
    returned += r.back || 0;
    const b = creditBucket(cat);
    buckets[b] = round2((buckets[b] || 0) + v);
    /* התג נספר לפני הדליים: טיול אוסף גם קניות וגם מסעדות */
    if (r.tag) byTag[r.tag] = round2((byTag[r.tag] || 0) + v);
    if (b === BUCKET.transfer) { transfer += v; return; }
    if (b === BUCKET.capital) { capital += v; return; }
    /* זיכוי שקושר להוצאה חד-פעמית מקטין גם את הסכום החד-פעמי */
    if (r.oneOff || (r.offsetOf && byId[r.offsetOf] && byId[r.offsetOf].oneOff)) oneOff += v;
    const m = monthOf(r, f.basis);
    byMonth[m] = round2((byMonth[m] || 0) + v);
    const k = cat || PENDING;
    if (!cat) pending += v; else consume += v;
    byCat[k] = round2((byCat[k] || 0) + v);
    const sk = `${k}|${sub || ''}`;
    bySub[sk] = round2((bySub[sk] || 0) + v);
  });
  const list = o => Object.entries(o).map(([k, v]) => ({ k, sum: v }));
  return {
    rows: used, consume: round2(consume), pending: round2(pending), spend: round2(consume + pending),
    oneOff: round2(oneOff), regular: round2(consume + pending - oneOff), returned: round2(returned),
    transfer: round2(transfer), capital: round2(capital), washed: round2(washed), buckets,
    byCat: list(byCat).map(x => ({ cat: x.k, sum: x.sum })).sort((a, b) => b.sum - a.sum),
    bySub: list(bySub).map(x => { const [cat, sub] = x.k.split('|'); return { cat, sub, sum: x.sum }; }).sort((a, b) => b.sum - a.sum),
    byMonth: list(byMonth).map(x => ({ month: x.k, sum: x.sum })).sort((a, b) => a.month.localeCompare(b.month)),
    byTag: list(byTag).map(x => ({ tag: x.k, sum: x.sum })).sort((a, b) => b.sum - a.sum),
  };
}

/* כל שורה שנספרת כצריכה, עם מה שהניתוח צריך: חודש, סכום אחרי קיזוז,
   קטגוריה אפקטיבית, תג וסוג. אותו סינון כמו summarize — הסכום זהה
   (נעול בבדיקה). זיכוי מקושר יורש תג וחד-פעמי מההוצאה שלו. */
export function consumeRows(rows, opts = {}) {
  const byId = indexById(rows);
  const f = filterFn(opts, byId);
  const out = [];
  rows.forEach(r => {
    if (!f.keep(r)) return;
    const { cat, sub } = f.cat(r);
    if (creditBucket(cat) !== BUCKET.consume) return;
    const target = (r.offsetOf && byId[r.offsetOf]) || {};
    const tag = r.tag || target.tag || '';
    out.push({ r, month: monthOf(r, f.basis), v: net(r), cat: cat || PENDING, sub: sub || '', tag,
      kind: r.oneOff || target.oneOff ? 'oneoff' : tag ? 'trip' : 'regular' });
  });
  return out;
}

/* אותו סינון, שורות במקום סכום. cat = שם קטגוריה או PENDING. */
export function rowsIn(rows, opts = {}) {
  const byId = indexById(rows);
  const f = filterFn(opts, byId);
  return rows.filter(r => {
    if (!f.keep(r)) return false;
    if (!opts.cat) return true;
    const { cat, sub } = f.cat(r);
    /* תת-קטגוריה — לפי הקטגוריה האפקטיבית, בדיוק כמו bySub */
    if (opts.sub !== undefined && (sub || '') !== (opts.sub || '')) return false;
    const b = creditBucket(cat);
    if (b !== BUCKET.consume) return opts.cat === cat;       // העברות/הון — רק כשמבקשים אותן בשמן
    return (cat || PENDING) === opts.cat;
  });
}

export function months(rows, basis = 'billing') {
  return [...new Set(rows.map(r => monthOf(r, basis)).filter(Boolean))].sort();
}

/* ── תשלומים פתוחים ── "כמה עוד נשאר לשלם" ≠ "כמה הוצאתי". מכל עסקה
   לוקחים רק את החיוב האחרון שנקלט, אחרת עסקה של 48 תשלומים שנקלטה
   בשלושה חודשים הייתה נספרת שלוש פעמים. */
export function openInstallments(rows) {
  const latest = {};
  rows.forEach(r => {
    if (r.noteKind !== 'installment' || !r.installments || !r.installment) return;
    const k = `${r.card}|${r.norm}|${r.amount}|${r.installments}`;
    if (!latest[k] || r.installment > latest[k].installment) latest[k] = r;
  });
  return Object.values(latest).map(r => {
    const left = r.installments - r.installment;
    return left > 0 ? { id: r.id, merchant: r.norm, per: r.charge, left, remaining: round2(r.charge * left), of: r.installments, at: r.installment, full: r.amount, date: r.date, cat: r.cat } : null;
  }).filter(Boolean).sort((a, b) => b.remaining - a.remaining);
}

/* ── זיכויים שלא שויכו ── כסף שנכנס לכרטיס ולא ברור על מה. לא נעלם
   בשקט: פאנל קבוע עד שיקושר או יסווג. */
export function unlinkedCredits(rows, pairs = []) {
  const wash = new Set(pairs.flatMap(p => [p.credit.id, p.debit.id]));
  return rows.filter(r => r.charge < 0 && !wash.has(r.id) && undecided(r)).sort((a, b) => a.charge - b.charge);
}

/* מועמדים לקישור זיכוי: אותו כרטיס, הוצאה (חיובית), עד 120 יום לפניו,
   הקרובים בסכום קודם. הצעה בלבד — יועד בוחר. */
export function offsetCandidates(credit, rows, { limit = 8 } = {}) {
  const t = Date.parse(credit.date) || 0;
  return rows.filter(r => r.charge > 0 && r.card === credit.card && r.id !== credit.id)
    .map(r => ({ r, dt: (t - (Date.parse(r.date) || 0)) / 86400000, gap: Math.abs(r.charge + credit.charge) }))
    .filter(x => x.dt >= -3 && x.dt <= 120)
    .sort((a, b) => a.gap - b.gap || a.dt - b.dt)
    .slice(0, limit).map(x => x.r);
}

/* ================================================================
   עו"ש
   ================================================================ */

export const isInterest = r => r.category === 'החזר הלוואה' && r.subcategory === 'ריבית';

/* הדלי שבו שורת עו"ש נספרת בפועל, והסיבה:
   · ריבית הלוואה — חלק מההחזר, כמו הקרן, ולא הוצאה (יועד, 24.12.2026: "התשלום
     מחובר, קרן וריבית"). ההחזר כבר ירד מהשכר. העלות שלה מוצגת במסך ההלוואות.
   · סילוק כרטיס שיש לו פירוט → העברה (הפירוט הוא ההוצאה).
   · סילוק כרטיס בלי פירוט → "הוצאה מרוכזת", נספרת במלואה. בלי זה
     חיוב של ₪16,938 (6/2026) היה נעלם, וכך גם כאל שאין לו דוח. */
/* "תיקונים ישראכרט - 5701": זיכוי שחברת האשראי שלחה ישר לחשבון. כשאותו
   זיכוי מופיע גם בפירוט (אותו כרטיס, אותו סכום, עד 60 יום לפניו), זה אותו
   כסף: השורה בפירוט היא ההחזר, והתנועה בחשבון היא הסילוק שלה. בלי זוג
   התנועה נשארת זיכוי שמקטין הוצאה. מחזיר Map: תנועה → שורת הפירוט. */
const CORRECTION = /^תיקונים\s+\S+\s*-\s*(\d{4})/;
export function correctionPairs(bank, expenses) {
  const pairs = new Map(), used = new Set(), at = d => Date.parse(d) || 0;
  bank.filter(r => r.amount > 0 && r.category === 'זיכוי אשראי' && CORRECTION.test(r.desc || '')).sort((a, b) => String(a.date).localeCompare(String(b.date))).forEach(r => {
    const card = r.desc.match(CORRECTION)[1], days = e => (at(r.date) - at(e.date)) / 86400000;
    const hit = expenses.filter(e => !e.voided && !used.has(e.id) && String(e.card).slice(-4) === card && Math.abs(Number(e.charge) + r.amount) < 0.005 && days(e) >= -3 && days(e) <= 60)
      .sort((a, b) => days(a) - days(b))[0];
    if (hit) { used.add(hit.id); pairs.set(r.id, hit.id); }
  });
  return pairs;
}

/* missing = כמה מהחיוב שירד בבנק עוד אין בפירוט, ו-missingBill = חודש החיוב.
   הסכום הזה לא נספר בשום מקום, ולכן החודש לא נחשב מלא (month.js, coverage). */
export function bankEffective(bank, expenses, offsets) {
  const used = offsetUsed(expenses, offsets);
  const fixes = correctionPairs(bank, expenses), paid = new Set(fixes.values());
  const rec = reconcile(bank, expenses.filter(e => !paid.has(e.id)).map(e => ({ card: e.card, billing: e.billing, charge: e.charge })));
  const recById = Object.fromEntries(rec.map(x => [x.id, x])), cheques = chequeStates(bank);
  /* כאל יורד בעו"ש בלי מספר כרטיס. כשנקלט פירוט של אותו חודש, הוא הסילוק
     שלו, אחרת אותן קניות היו נספרות פעמיים. */
  const cal = {};
  expenses.filter(e => e.issuer === 'כאל' && !e.voided).forEach(e => { const m = String(e.billing || '').split('/').reverse().slice(0, 2).join('-'); cal[m] = round2((cal[m] || 0) + Number(e.charge || 0)); });
  return bank.map(r => {
    let effBucket = r.bucket, why = '', missing = 0, missingBill = '';
    const cheque = cheques.get(r.id) || null;
    if (cheque && cheque.state === 'bounced') {
      effBucket = BUCKET.transfer;
      why = 'שיק שחזר: לא נספר';
    } else if (cheque) {
      effBucket = '';
      why = 'שיק שלא חזר: צריך לומר על מה הוא היה';
    } else if (fixes.has(r.id)) {
      effBucket = BUCKET.transfer;
      why = 'זיכוי שכבר נספר בפירוט הכרטיס';
    } else if (isInterest(r)) {
      effBucket = BUCKET.capital;
      why = 'ריבית: חלק מהחזר ההלוואה';
    } else if (/הרשאה כאל/.test(r.desc || '') && r.amount < 0 && cal[String(r.date).slice(0, 7)] !== undefined) {
      const gap = round2(Math.abs(r.amount) - cal[String(r.date).slice(0, 7)]);
      effBucket = BUCKET.transfer;
      missing = Math.max(0, gap); missingBill = String(r.date).slice(0, 7);
      why = Math.abs(gap) < 0.02 ? 'סילוק — תואם לפירוט כאל' : `סילוק כאל — פער ${gap}`;
    } else if (recById[r.id]) {
      const x = recById[r.id];
      if (x.status === 'no-detail') { effBucket = BUCKET.consume; why = 'חיוב כרטיס בלי פירוט — הוצאה מרוכזת'; }
      else { why = x.status === 'match' ? 'סילוק — תואם לפירוט' : `סילוק — פער ${x.gap}`; missing = Math.max(0, x.gap); missingBill = x.month; }
    }
    return { ...r, effBucket, effWhy: why, rec: recById[r.id] || null, cheque, missing, missingBill, offsetUsed: used[r.id] || 0 };
  });
}

/* תזרים חודשי לפי דלי אפקטיבי. amount חיובי = נכנס. */
export function cashflow(effRows) {
  const m = {};
  effRows.forEach(r => {
    const k = monthOfBank(r);
    const o = m[k] = m[k] || { month: k, in: 0, out: 0, income: 0, consume: 0, transfer: 0, capital: 0, pending: 0 };
    if (r.amount > 0) o.in += r.amount; else o.out -= r.amount;
    const b = r.effBucket;
    const v = r.amount;
    if (!b) o.pending += v;
    /* החלק שקוזז מול הוצאה הוא החזר, לא הכנסה */
    else if (b === BUCKET.income) { const back = r.offsetUsed || 0; o.income += v - back; o.transfer += back; }
    else if (b === BUCKET.consume) o.consume -= v;
    else if (b === BUCKET.transfer) o.transfer += v;
    else if (b === BUCKET.capital) o.capital += v;
  });
  return Object.values(m).map(o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'number' ? round2(v) : v])))
    .sort((a, b) => a.month.localeCompare(b.month));
}

/* שורות עו"ש שעוד לא החליטו עליהן — מקובצות לפי "חתימת" תיאור. */
export const bankSig = d => String(d || '').replace(/\d+/g, '#').replace(/\s+/g, ' ').trim();
export function bankPending(bank) {
  const m = {}, cheques = chequeStates(bank);
  bank.filter(r => { const c = cheques.get(r.id); return c ? c.state === 'open' : r.status === 'pending' || !r.bucket; }).forEach(r => {
    /* כל שיק הוא דבר אחר: פריט לכל אחד, ולא לפי תיאור */
    const k = r.category === CHEQUE ? `${bankSig(r.desc)}|${r.id}` : bankSig(r.desc);
    const o = m[k] = m[k] || { sig: k, sample: r.desc, rows: [], total: 0 };
    o.rows.push(r); o.total = round2(o.total + r.amount);
  });
  return Object.values(m).sort((a, b) => Math.abs(b.total) - Math.abs(a.total));
}
