/* ================================================================
   IBKR IMPORT — קליטת דוח Activity Flex של Interactive Brokers (XML).
   פונקציות טהורות: שום דבר לא נכתב כאן. המסך (screens/ingest/ibkr.js)
   מציג את התוכנית, ורק אחרי אישור היא נכתבת.

   ⚠️ נבנה לפי התיעוד של IBKR ולפי דוחות לדוגמה, לפני שהיה דוח אמיתי
   (24.12.2026). לכן הכלל כאן: מה שלא מוכר עוצר את הקובץ, ולא מדולג.

   ── במה זה שונה מאיביאי ────────────────────────────────────────
   1. לכל שורה יש מזהה של הברוקר (transactionID). הוא המפתח, ולכן קליטה
      חוזרת או דוחות חופפים כותבים על אותו מסמך. אין צורך במפתח תוכן.
   2. הדוח עצמו אומר כמה מניות וכמה מזומן יש בסופו. לכן יש **שער**: כל
      השורות של התיק (מה שבמסד + מה שבקובץ) עוברות באותם מנועים שהמסכים
      משתמשים בהם, והתוצאה חייבת להיות שווה לדוח: כמות לכל נייר, מזומן
      בכל מטבע, ושווי. הפרש = לא נכתב כלום.
   3. המספר של החשבון לא נשמר, רק 4 הספרות האחרונות.

   ── איך שורה הופכת לתנועה ──────────────────────────────────────
   הסוגים הם אלה של איביאי, כדי שהמסווג והמנועים לא ישתנו:
     קנייה / מכירה      totalFx = netCash (אחרי עמלה ומס), כמו באיביאי
     המרה USD.ILS       "קניה שח" / "מכירה שח" עם קוד 99028. העמלה בשורה
                        נפרדת, כי היא נגבית במטבע הבסיס ולא בתוך ההמרה.
     הפקדה בדולרים      שתי שורות: הפקדה בשקלים בשער של אותו יום, והמרה
                        שלה לדולרים. המנועים סופרים הון רק משורת הפקדה
                        שקלית, ובלי זה הפקדה בדולרים הייתה נראית כמו רווח.
     העברת ניירות       שורה אחת, "העברת ניירות", עם התיק שממנו הגיעו המניות.
                        לא קנייה: העלות והתאריך המקוריים נלקחים משם
                        (engines/transfers.js), והדוח של IBKR לא יודע אותם.
     פיצול / איחוד      כמות חתומה, כמו "הטבה" / "הפחתת הון".
   היתרה השקלית לא מופיעה בכל שורה של IBKR, ולכן היא מחושבת כאן (יתרה
   רצה על כל התיק) ונבדקת מול הדוח.
   ================================================================ */
import { toEngineRow } from './model.js';
import { Classifier } from './classifier.js';
import { PortfolioEngine } from './fifo.js';
import { usdCashDeltas } from './series.js';
import { applyMarketSplits } from './splits.js';
import { resolveTransfers, TRANSFER_TYPE } from './transfers.js';
import { docId } from './hash.js';

const dmy = iso => iso.split('-').reverse().join('.');

export const isIbkrText = t => /<FlexQueryResponse[\s>]/.test(String(t || '').slice(0, 5000));
export const DEFAULT_PORTFOLIO = 'IBKR-יועד';

/* ── XML → אלמנטים. בדוח Flex כל הנתונים הם מאפיינים (attributes), בלי
   טקסט, ולכן מספיק סורק קטן. אותו קוד רץ בדפדפן ובבדיקות. ── */
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = s => s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e) => (e[0] === '#'
  ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENT[e] ?? m));
export function scanXml(text) {
  const src = String(text).replace(/<!--[\s\S]*?-->/g, '');
  const re = /<(\/?)([A-Za-z_][\w.-]*)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;
  const root = { tag: '', a: {}, kids: [] }, stack = [root];
  let m;
  while ((m = re.exec(src))) {
    const [, close, tag, attrs, self] = m;
    if (close) {
      if (stack.length < 2 || stack[stack.length - 1].tag !== tag) throw new Error(`מבנה ה-XML שבור ליד ${tag}`);
      stack.pop(); continue;
    }
    const a = {};
    for (const x of attrs.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) a[x[1]] = decode(x[2] ?? x[3]).trim();
    const node = { tag, a, kids: [] };
    stack[stack.length - 1].kids.push(node);
    if (!self) stack.push(node);
  }
  if (stack.length !== 1) throw new Error('הקובץ נחתך באמצע');
  /* אלמנט שהסורק לא הצליח לקרוא היה נעלם בשקט. אחרי הסרת מה שנקרא לא נשאר "<" */
  if (/<(?![?!])/.test(src.replace(re, ''))) throw new Error('יש בקובץ שורה שלא נקראה');
  return root;
}

const clean = s => String(s ?? '').replace(/\s+/g, ' ').trim();
/* yyyy-MM-dd או yyyyMMdd. פורמט אחר (MM/dd) דו-משמעי, ולכן לא מנחשים. */
export function flexDay(v) {
  const m = String(v || '').match(/^(\d{4})-?(\d{2})-?(\d{2})(?=$|[;, T])/);
  return m && +m[2] >= 1 && +m[2] <= 12 && +m[3] >= 1 && +m[3] <= 31 ? `${m[1]}-${m[2]}-${m[3]}` : '';
}
const flexTime = v => { const m = String(v || '').match(/[;, T]+(\d{2}):?(\d{2}):?(\d{2})/); return m ? `${m[1]}:${m[2]}:${m[3]}` : ''; };
const numOk = v => /^-?(\d+\.?\d*|\.\d+)(E[+-]?\d+)?$/i.test(String(v ?? '').replace(/,/g, ''));
const n = v => (numOk(v) ? Number(String(v).replace(/,/g, '')) : 0);
const isTicker = s => /^[A-Z]{1,5}$/.test(s);                   // אותו כלל כמו במנוע ה-FIFO
const SPLITS = ['FS', 'RS', 'FI', 'SD'];                        // פיצול, איחוד, הנפקת פיצול, דיבידנד במניות

/* סוג תנועת מזומן → סוג תנועה שלנו, לפי מטבע. */
const CASH_KIND = {
  'Deposits & Withdrawals': 'deposit', 'Deposits/Withdrawals': 'deposit',
  Dividends: 'dividend', 'Payment In Lieu Of Dividends': 'dividend', 'Withholding Tax': 'tax',
  'Broker Interest Paid': 'debit', 'Broker Interest Received': 'credit',
  'Other Fees': 'fee', 'Commission Adjustments': 'fee', 'Advisor Fees': 'fee',
};
const doc = o => ({ date: '', type: '', name: '', symbol: '', portfolio: '', qty: 0, amountIls: null, price: 0, currency: '$', commission: 0, fees: 0,
  totalFx: 0, totalIls: 0, cashBalanceIls: 0, estimatedTax: 0, ...o });

/* הדוח → שורות ("בלי תיק") + מה שהדוח אומר שיש בסופו.
   fx = { rateOn(date) } — נדרש רק להפקדה או משיכה בדולרים. */
export function parseIbkr(text, { fx = null } = {}) {
  const out = { header: false, account: '', range: null, rows: [], problems: [], warnings: [], report: null };
  let root;
  try { root = scanXml(text); } catch (e) { return { ...out, header: true, problems: [{ row: '', text: e.message }] }; }
  const resp = root.kids.find(k => k.tag === 'FlexQueryResponse');
  if (!resp) return out;
  out.header = true;
  const bad = (where, msg) => out.problems.push({ row: where, text: msg });
  if (resp.a.type && resp.a.type !== 'AF') { bad('', 'זה לא דוח Activity Flex. צריך דוח מסוג Activity, לא Trade Confirmation.'); return out; }
  const stmts = resp.kids.filter(k => k.tag === 'FlexStatements').flatMap(k => k.kids).filter(k => k.tag === 'FlexStatement');
  if (!stmts.length) { bad('', 'אין דוח בתוך הקובץ.'); return out; }
  const accounts = [...new Set(stmts.map(s => s.a.accountId || ''))];
  if (accounts.length > 1 || !accounts[0]) { bad('', accounts.length > 1 ? 'בקובץ יש יותר מחשבון אחד. להפיק דוח לכל חשבון בנפרד.' : 'בדוח אין מספר חשבון.'); return out; }
  out.account = accounts[0].slice(-4);
  const days = stmts.map(s => ({ from: flexDay(s.a.fromDate), to: flexDay(s.a.toDate) }));
  if (days.some(d => !d.from || !d.to)) { bad('', 'תאריכי הדוח לא מזוהים. פורמט התאריך בהגדרות הדוח צריך להיות yyyy-MM-dd.'); return out; }
  out.range = { from: days.map(d => d.from).sort()[0], to: days.map(d => d.to).sort().pop() };

  const section = (s, name) => s.kids.filter(k => k.tag === name).flatMap(k => k.kids);
  const has = name => stmts.some(s => s.kids.some(k => k.tag === name));
  const all = name => stmts.flatMap(s => section(s, name));
  const level = k => String(k.a.levelOfDetail || '').toUpperCase();
  const detail = name => all(name).filter(k => level(k) !== 'SUMMARY');

  const seen = new Map();
  /* key = סוג השורה + מזהה הברוקר. part = כששורה אחת בדוח היא כמה תנועות. */
  const push = (k, kind, d, { part = '', source = {} } = {}) => {
    const key = `${kind}|${k.a.transactionID}${part ? `|${part}` : ''}`;
    const reportDate = flexDay(k.a.reportDate) || d.date;
    const row = { key, doc: doc({ ...d, name: clean(d.name), source: { kind: 'ibkr', key, txId: k.a.transactionID, reportDate, time: flexTime(k.a.dateTime), ...source } }) };
    const before = seen.get(key);
    if (before) {                                                // אותה שורה בשני דוחות יומיים בתוך הקובץ
      if (JSON.stringify(before.doc) !== JSON.stringify(row.doc)) bad(k.a.transactionID, 'אותו מזהה מופיע פעמיים עם תוכן שונה');
      return;
    }
    seen.set(key, row); out.rows.push(row);
  };
  const ready = (k, where, nums) => {
    if (!k.a.transactionID) { bad(where, 'חסר Transaction ID. לסמן אותו בהגדרות הדוח, בכל החלקים.'); return false; }
    const miss = nums.filter(f => !numOk(k.a[f]));
    if (miss.length) { bad(where, `ערך חסר או לא מספרי: ${miss.join(', ')}`); return false; }
    return true;
  };
  const curOk = (c, where) => { if (c === 'USD' || c === 'ILS') return true; bad(where, `מטבע שעוד לא נתמך: ${c || '(ריק)'}`); return false; };
  const money = (cur, v) => (cur === 'USD' ? { currency: '$', totalFx: v } : { currency: '₪', totalIls: v });

  /* ── מזומן שנכנס או יצא ── */
  const deposit = (k, date, cur, v, name) => {
    const type = 'העברה מזומן בשח';
    if (cur === 'ILS') { push(k, 'cash', { date, type, name, symbol: '', ...money('ILS', v) }); return; }
    let rate = null;
    try { rate = fx ? fx.rateOn(date) : null; } catch (e) { rate = null; }
    if (!(rate > 0)) { bad(`${date} ${name}`, 'אין שער דולר ליום ההפקדה. להשלים שערים ואז לקלוט.'); return; }
    const source = { usd: v, rate }, ilsV = v * rate;
    push(k, 'cash', { date, type, name: `${v > 0 ? 'הפקדה' : 'משיכה'} בדולרים: ${name}`, symbol: '', ...money('ILS', ilsV) }, { part: 'ils', source });
    push(k, 'cash', { date, type: v > 0 ? 'קניה שח' : 'מכירה שח', name: 'רישום ההפקדה כדולרים (USD/ILS)', symbol: '99028', qty: v, price: rate, ...money('ILS', -ilsV) }, { part: 'usd', source });
  };

  /* ── עסקאות ── */
  const trades = all('Trades').filter(k => k.tag === 'Trade');
  const execs = trades.filter(k => level(k) === 'EXECUTION' || !level(k));
  if (trades.length && !execs.length) bad('Trades', 'בדוח אין ביצועים בודדים. בחלק Trades לסמן Executions.');
  const cancels = execs.filter(k => /Cancel$/.test(k.a.transactionType || '') || /Ca\./.test(k.a.buySell || ''));
  const dropped = new Set(cancels);
  cancels.forEach(c => {
    const orig = execs.find(k => !dropped.has(k) && ((c.a.origTransactionID && k.a.transactionID === c.a.origTransactionID)
      || (n(c.a.origTradeID) && k.a.tradeID === c.a.origTradeID)));
    if (orig) dropped.add(orig);
    else bad(`${c.a.tradeDate || ''} ${c.a.symbol || ''}`, 'ביטול עסקה שהעסקה המקורית שלו לא בקובץ. להפיק דוח שמתחיל לפניה.');
  });
  execs.filter(k => !dropped.has(k)).forEach(k => {
    const a = k.a, sym = clean(a.symbol).toUpperCase(), date = flexDay(a.tradeDate) || flexDay(a.dateTime), where = `${date} ${sym}`;
    if (!ready(k, where, ['quantity', 'tradePrice', 'proceeds'])) return;
    if (!date) { bad(where, 'תאריך העסקה לא מזוהה'); return; }
    const side = /^(EXCHANGE )?BUY/.test(a.buySell || '') ? 1 : /^(EXCHANGE )?SELL/.test(a.buySell || '') ? -1 : 0;
    const qty = Math.abs(n(a.quantity)) * side, comm = n(a.ibCommission), tax = n(a.taxes), commCur = a.ibCommissionCurrency || a.currency;
    if (!side || !qty) { bad(where, 'לא ברור אם זו קנייה או מכירה'); return; }
    const source = { execId: a.ibExecID || '', orderId: a.ibOrderID || '', orderType: a.orderType || '', orderTime: `${flexDay(a.orderTime)} ${flexTime(a.orderTime)}`.trim() };
    if (a.assetCategory === 'CASH') {
      const [base, quote] = sym.split('.');
      if (!((base === 'USD' && quote === 'ILS') || (base === 'ILS' && quote === 'USD'))) { bad(where, `המרה שעוד לא נתמכת: ${sym}`); return; }
      const usd = base === 'USD' ? qty : n(a.proceeds), ilsV = base === 'USD' ? n(a.proceeds) : qty;
      if (!(usd * ilsV < 0)) { bad(where, 'בהמרה צד אחד צריך להיכנס והשני לצאת'); return; }
      push(k, 'trade', { date, type: usd > 0 ? 'קניה שח' : 'מכירה שח', name: 'המרת מט"ח USD/ILS', symbol: '99028', qty: usd, price: Math.abs(ilsV / usd), ...money('ILS', ilsV) }, { source });
      if (comm + tax && curOk(commCur, where)) push(k, 'trade', { date, type: 'דמי טפול מזומן בשח', name: 'עמלת המרת מט"ח', symbol: '', ...money(commCur, comm + tax) }, { part: 'fee', source });
      return;
    }
    if (a.assetCategory !== 'STK') { bad(where, `סוג נכס שעוד לא נתמך: ${a.assetCategory || '(ריק)'}`); return; }
    if (a.currency !== 'USD') { bad(where, `מניה שלא נסחרת בדולרים (${a.currency}) עוד לא נתמכת`); return; }
    if (!isTicker(sym)) { bad(where, `המנוע לא מכיר סימול כזה: "${sym}"`); return; }
    if (comm && commCur !== 'USD') { bad(where, `עמלה במטבע אחר מהעסקה: ${commCur}`); return; }
    const calc = n(a.proceeds) + comm + tax, net = numOk(a.netCash) ? n(a.netCash) : calc;
    if (Math.abs(net - calc) > 0.01 || net * side > 0) { bad(where, `הסכום לא מתיישב: תמורה ${a.proceeds}, עמלה ${a.ibCommission}, מס ${a.taxes || 0}, נטו ${a.netCash}`); return; }
    push(k, 'trade', { date, type: side > 0 ? 'קניה חול מטח' : 'מכירה חול מטח', name: a.description || sym, symbol: sym, qty, price: n(a.tradePrice),
      commission: comm ? -comm : 0, fees: tax ? -tax : 0, ...money('USD', net) }, { source });
  });

  /* ── תנועות מזומן ── */
  detail('CashTransactions').forEach(k => {
    const a = k.a, date = flexDay(a.dateTime) || flexDay(a.reportDate), kind = CASH_KIND[a.type], where = `${date} ${clean(a.description)}`;
    if (!ready(k, where, ['amount']) || !curOk(a.currency, where)) return;
    if (!kind) { bad(where, `סוג תנועה לא מוכר: ${a.type}`); return; }
    if (!date) { bad(where, 'תאריך התנועה לא מזוהה'); return; }
    const v = n(a.amount), sym = isTicker(clean(a.symbol).toUpperCase()) ? clean(a.symbol).toUpperCase() : '', name = clean(a.description);
    if (!v) return;
    if (kind === 'deposit') { deposit(k, date, a.currency, v, name); return; }
    const [type, label] = {
      dividend: ['הפקדה דיבידנד מטח', name], tax: ['משיכת מס חול מטח', name], fee: ['דמי טפול מזומן בשח', name],
      debit: ['ריבית מזומן בשח', `ריבית חובה: ${name}`], credit: ['ריבית מזומן בשח', `ריבית זכות: ${name}`],
    }[kind];
    push(k, 'cash', { date, type, name: label, symbol: sym, ...money(a.currency, v) });
  });

  /* ── העברות. מזומן = הפקדה. ניירות = שורת העברה, במחיר השוק של אותו יום ── */
  detail('Transfers').filter(k => k.tag === 'Transfer' && level(k) !== 'TRANSFER_LOT').forEach(k => {
    const a = k.a, date = flexDay(a.date) || flexDay(a.dateTime) || flexDay(a.reportDate), where = `${date} ${a.symbol || ''}`;
    if (n(a.quantity) && a.assetCategory !== 'CASH') {
      const sym = clean(a.symbol).toUpperCase(), q = n(a.quantity);
      if (!ready(k, where, ['positionAmount'])) return;
      if (a.assetCategory !== 'STK' || a.currency !== 'USD' || !isTicker(sym)) { bad(where, `העברה של נכס שעוד לא נתמך: ${a.assetCategory} ${sym} ${a.currency}`); return; }
      if (a.direction !== 'IN' || q < 0) { bad(where, 'העברת ניירות מ-IBKR החוצה עוד לא נתמכת'); return; }
      if (n(a.cashTransfer)) { bad(where, 'העברה אחת של ניירות ומזומן יחד עוד לא נתמכת'); return; }
      if (!date || !n(a.positionAmount)) { bad(where, 'להעברה חסר תאריך או שווי'); return; }
      push(k, 'transfer', { date, type: TRANSFER_TYPE, name: a.description || sym, symbol: sym, qty: q, price: Math.abs(n(a.positionAmount) / q) });
      return;
    }
    if (!ready(k, where, ['cashTransfer']) || !n(a.cashTransfer) || !curOk(a.currency, where)) return;
    if (!date) { bad(where, 'תאריך ההעברה לא מזוהה'); return; }
    deposit(k, date, a.currency, n(a.cashTransfer), clean(a.description) || 'העברה');
  });

  /* ── פיצולים ואיחודים. איחוד מגיע כשתי שורות (הישן יוצא, החדש נכנס), ולכן
     מסכמים לפי מזהה האירוע. כל אירוע אחר עוצר. ── */
  const ca = {};
  const caSeen = new Set();
  detail('CorporateActions').forEach(k => {
    const a = k.a, date = flexDay(a.dateTime) || flexDay(a.reportDate), where = `${date} ${a.symbol || ''}`;
    if (!ready(k, where, ['quantity'])) return;
    if (caSeen.has(a.transactionID)) return; caSeen.add(a.transactionID);
    if (!SPLITS.includes(a.type) || a.assetCategory !== 'STK' || n(a.proceeds) || n(a.amount)) { bad(where, `אירוע בנייר שעוד לא נתמך: ${clean(a.description) || a.type}`); return; }
    if (!date) { bad(where, 'תאריך האירוע לא מזוהה'); return; }
    const id = a.actionID || a.transactionID;
    (ca[id] = ca[id] || []).push({ k, date, where });
  });
  Object.values(ca).forEach(list => {
    const syms = [...new Set(list.map(x => clean(x.k.a.symbol).toUpperCase().replace(/\.OLD$/, '')))], delta = list.reduce((s, x) => s + n(x.k.a.quantity), 0);
    if (syms.length !== 1 || !isTicker(syms[0])) { bad(list[0].where, `פיצול עם סימול שלא מזוהה: ${syms.join(', ')}`); return; }
    if (!delta) return;
    const first = [...list].sort((x, y) => (x.k.a.transactionID < y.k.a.transactionID ? -1 : 1))[0];
    push(first.k, 'action', { date: first.date, type: delta > 0 ? 'הטבה' : 'הפחתת הון', name: first.k.a.description, symbol: syms[0], qty: delta });
  });

  /* ── מה הדוח אומר שיש בסופו ── */
  const last = stmts.filter((s, i) => days[i].to === out.range.to);
  const cash = {};
  if (!has('CashReport')) bad('', 'חסר בדוח החלק Cash Report. בלעדיו אי אפשר לבדוק שהמזומן נכון.');
  last.flatMap(s => section(s, 'CashReport')).filter(k => /^[A-Z]{3}$/.test(k.a.currency || '')).forEach(k => {
    if (!numOk(k.a.endingCash)) bad('Cash Report', 'חסר Ending Cash');
    cash[k.a.currency] = n(k.a.endingCash);
    if (k.a.currency !== 'USD' && k.a.currency !== 'ILS' && Math.abs(cash[k.a.currency]) > 0.005) bad('Cash Report', `יש מזומן במטבע שעוד לא נתמך: ${k.a.currency}`);
  });
  if (has('CashReport') && !Object.keys(cash).length) bad('Cash Report', 'אין פירוט לפי מטבע. בחלק Cash Report לסמן Currency Breakout.');
  const pos = last.flatMap(s => section(s, 'OpenPositions')).filter(k => k.tag === 'OpenPosition');
  const summary = pos.filter(k => level(k) !== 'LOT'), positions = {};
  (summary.length ? summary : pos).forEach(k => {
    const a = k.a, sym = clean(a.symbol).toUpperCase();
    if (!numOk(a.position) || !numOk(a.markPrice) || !numOk(a.positionValue)) { bad(`Open Positions ${sym}`, 'חסרים כמות, מחיר או שווי'); return; }
    if (a.assetCategory !== 'STK' || a.currency !== 'USD') { bad(`Open Positions ${sym}`, `סוג נכס או מטבע שעוד לא נתמך: ${a.assetCategory} ${a.currency}`); return; }
    const p = (positions[sym] = positions[sym] || { qty: 0, value: 0, price: n(a.markPrice) });
    p.qty += n(a.position); p.value += n(a.positionValue);
  });
  ['Trades', 'CashTransactions', 'OpenPositions', 'Transfers', 'CorporateActions'].filter(x => !has(x)).forEach(x => out.warnings.push(`החלק ${x} לא מופיע בדוח. אם לא היו בו נתונים זה תקין, ואם הוא לא סומן בהגדרות כדאי להוסיף.`));
  out.report = { cash, positions, noPositions: !has('OpenPositions') };
  return out;
}

/* כל שורות התיק → כמה מניות וכמה מזומן, דרך אותם מנועים כמו במסכים.
   others = תנועות התיקים האחרים (מהם מגיעות העלויות של מניות שעברו) · splits = פיצולים בשוק. */
const engineRows = (docs, splits) => resolveTransfers(applyMarketSplits(Classifier.enrichAll(docs.map(toEngineRow)), splits).rows);
export function bookOf(docs, { others = [], splits = [] } = {}) {
  const portfolio = docs.length ? docs[0].portfolio : '';
  const rows = engineRows([...others, ...docs], splits).rows.filter(r => r.Portfolio === portfolio);
  const qty = {};
  PortfolioEngine.computePositions(rows).forEach(p => { qty[p.symbol] = p.qty; });
  return { qty, usd: usdCashDeltas(rows).reduce((s, d) => s + d.usd, 0), ils: docs.reduce((s, d) => s + (d.totalIls || 0), 0) };
}

/* השער: מה שיהיה אצלנו מול מה שהדוח אומר. מחזיר שורה לכל בדיקה. */
export function reconcile(docs, report, ctx) {
  const b = bookOf(docs, ctx), out = [];
  const add = (kind, label, theirs, ours, tol) => out.push({ kind, label, report: theirs, ours, diff: ours - theirs, ok: Math.abs(ours - theirs) <= tol });
  [...new Set([...Object.keys(report.positions), ...Object.keys(b.qty)])].sort().forEach(s => {
    /* מנוע ה-FIFO לא מציג החזקה של עד 0.01 מניה */
    add('qty', s, (report.positions[s] || { qty: 0 }).qty, b.qty[s] || 0, b.qty[s] ? 1e-4 : 0.01);
  });
  add('usd', 'מזומן בדולרים', report.cash.USD || 0, b.usd, 0.01);
  add('ils', 'מזומן בשקלים', report.cash.ILS || 0, b.ils, 0.01);
  const theirs = Object.values(report.positions).reduce((s, p) => s + p.value, 0);
  const ours = Object.entries(report.positions).reduce((s, [sym, p]) => s + (b.qty[sym] || 0) * p.price, 0);
  add('value', 'שווי הניירות', theirs, ours, Math.max(0.05, Object.keys(report.positions).length * 0.02));
  return out;
}

/* שדות שמתעדכנים בשורה קיימת אם הברוקר תיקן אותם (המזהה אותו מזהה). */
export const COMPARE = ['date', 'type', 'symbol', 'qty', 'price', 'currency', 'commission', 'fees', 'totalFx', 'totalIls', 'cashBalanceIls'];
const same = (a, b) => (typeof a === 'number' || typeof b === 'number' ? Math.abs((Number(a) || 0) - (Number(b) || 0)) <= 1e-6 : (a || '') === (b || ''));
const order = (a, b) => a.date.localeCompare(b.date) || String(a.source.time || '').localeCompare(String(b.source.time || '')) || String(a.source.key).localeCompare(String(b.source.key));

/* מאילו תיקים יכלו להגיע המניות שעברו: בכל אחד מהם יש מספיק מכל נייר ביום ההעברה. */
function transferSources(moves, others, splits) {
  return [...new Set(others.map(d => d.portfolio))].filter(Boolean).sort().filter(from => {
    const docs = moves.map(m => ({ ...m, source: { ...m.source, from } }));
    return !engineRows([...others, ...docs], splits).issues.length;
  });
}

/* ctx: { fileName, hash, portfolio, from, existing, imports, fx, splits, now }
   from = התיק שממנו עברו ניירות (נדרש רק כשיש העברה ויותר מתיק אפשרי אחד).
   existing = כל התנועות כולל מבוטלות · imports = כל יומן הקליטות.
   שני סוגי "מבוטל", כמו באיביאי: שורה שיועד ביטל נשארת מבוטלת, ושורה
   שכל הקליטה שלה בוטלה חוזרת אם היא בקובץ. */
export async function planIbkr(text, ctx) {
  const imports = ctx.imports || [];
  const base = { kind: 'ibkr', importId: `i-${ctx.hash.slice(0, 16)}-${(ctx.now || Date.now()).toString(36)}`, fileName: ctx.fileName, hash: ctx.hash,
    portfolio: '', account: '', status: '', warnings: [], problems: [], add: [], updates: [], gaps: [], checks: [], matched: 0, transfers: [], sources: [], from: '', matchedVoided: 0, revived: 0, parsed: 0, range: null, suggested: '' };
  if (!isIbkrText(text)) return { ...base, status: 'unsupported', warnings: ['זה לא דוח Flex של IBKR.'] };
  const p = parseIbkr(text, { fx: ctx.fx });
  Object.assign(base, { parsed: p.rows.length, range: p.range, account: p.account, problems: p.problems });
  const reject = (status, ...w) => ({ ...base, status, warnings: [...w, ...base.warnings] });
  if (p.problems.length) return reject('rejected', 'יש בדוח דברים שהקליטה לא מכירה, ולכן לא נכתב כלום. קליטה חלקית גרועה מאי-קליטה.');
  base.warnings.push(...p.warnings);

  /* ── לאיזה תיק. החשבון כבר נקלט פעם → אותו תיק. ── */
  const mineImports = imports.filter(i => i.kind === 'ibkr' && i.status === 'ok' && !i.voided);
  const known = mineImports.find(i => i.account === p.account);
  base.suggested = known ? known.portfolio : DEFAULT_PORTFOLIO;
  const portfolio = String(ctx.portfolio || base.suggested).trim();
  base.portfolio = portfolio;
  const undone = new Set(imports.filter(i => i.voided).map(i => i.id));
  const isUndone = d => d.voided && d.source && undone.has(d.source.importId);
  const mine = (ctx.existing || []).filter(d => d.portfolio === portfolio);
  if (known && known.portfolio !== portfolio) return reject('wrong-portfolio', `החשבון הזה כבר נקלט לתיק "${known.portfolio}".`);
  if (mineImports.some(i => i.portfolio === portfolio && i.account !== p.account)) return reject('wrong-portfolio', `לתיק "${portfolio}" כבר נקלט חשבון IBKR אחר.`);
  if (mine.some(d => !d.voided && !(d.source && d.source.kind === 'ibkr'))) return reject('wrong-portfolio', `בתיק "${portfolio}" יש תנועות מברוקר אחר. לבחור שם של תיק נפרד ל-IBKR.`);

  const byId = new Map(mine.map(d => [d.id, d])), inFile = new Set(), merged = [];
  for (const { key, doc: d } of p.rows) {
    const id = await docId('t', `ibkr|${p.account}|${key}`, 1), old = byId.get(id);
    inFile.add(id);
    const data = { ...d, portfolio, source: { ...d.source, importId: base.importId, fileName: ctx.fileName } };
    if (old && old.voided && !isUndone(old)) { base.matchedVoided++; continue; }
    if (!old || old.voided) { if (old) base.revived++; merged.push({ id, isNew: true, data }); continue; }
    base.matched++;
    if (old.source.from) data.source.from = old.source.from;
    /* הפקדה בדולרים נרשמה בשער של אז. תיקון מאוחר של השער לא משנה אותה. */
    if (d.source.usd !== undefined && old.source.usd === d.source.usd) { data.totalIls = old.totalIls; data.price = old.price; }
    merged.push({ id, old, data });
  }
  mine.filter(d => !d.voided && !inFile.has(d.id)).forEach(d => {
    const day = d.source.reportDate || d.date;
    if (day >= p.range.from && day <= p.range.to) base.gaps.push(d);
    const { id, ...data } = d;
    merged.push({ id, old: d, data });
  });
  /* יתרה שקלית רצה — רק על שורה שהזיזה שקלים (0 בשאר = "לא דווחה", ר' series.ilsCashByDay) */
  let bal = 0;
  merged.sort((a, b) => order(a.data, b.data)).forEach(m => {
    bal += m.data.totalIls || 0;
    m.data = { ...m.data, cashBalanceIls: m.data.totalIls ? Math.round(bal * 100) / 100 || 0 : 0 };
  });
  merged.forEach(m => {
    if (m.isNew) { base.add.push({ id: m.id, data: m.data }); return; }
    const fields = {}, before = {};
    COMPARE.forEach(f => { if (!same(m.data[f], m.old[f])) { fields[f] = m.data[f]; before[f] = m.old[f] ?? null; } });
    if (Object.keys(fields).length) base.updates.push({ id: m.id, fields, before, doc: m.old });
  });

  /* ── מאיפה הגיעו הניירות שעברו ── */
  const others = (ctx.existing || []).filter(d => !d.voided && d.portfolio !== portfolio), splits = ctx.splits || [];
  const moves = merged.filter(m => m.isNew && m.data.type === TRANSFER_TYPE);
  if (moves.length) {
    base.transfers = moves.map(m => m.data);
    const settled = merged.map(m => m.data).filter(d => d.type === TRANSFER_TYPE && d.source.from);
    base.sources = transferSources(base.transfers, [...others, ...settled], splits).filter(x => x !== portfolio);
    if (!base.sources.length) return reject('no-source', 'הועברו לכאן ניירות, ואין באפליקציה תיק שהיו בו מספיק מהם ביום ההעברה. לקלוט קודם את קובץ איביאי עד יום ההעברה, ואז לגרור שוב את הדוח.');
    base.from = base.sources.includes(ctx.from) ? ctx.from : base.sources.length === 1 ? base.sources[0] : '';
    if (!base.from) return reject('needs-source', 'הועברו לכאן ניירות. לבחור מאיזה תיק הם הגיעו.');
    moves.forEach(m => { m.data.source.from = base.from; });
    const lastDay = base.transfers.reduce((x, d) => (d.date > x ? d.date : x), ''), upToDay = others.filter(d => d.portfolio === base.from).reduce((x, d) => (d.date > x ? d.date : x), '');
    if (upToDay < lastDay) base.warnings.push(`בתיק "${base.from}" נקלטו תנועות רק עד ${dmy(upToDay)}, וההעברה הייתה ב-${dmy(lastDay)}. אם היו בו קניות או מכירות ביניהם, העלות של מה שעבר תתעדכן לבד כשהן ייקלטו.`);
  }

  /* ── השער ── */
  const upTo = merged.map(m => m.data).filter(d => (d.source.reportDate || d.date) <= p.range.to);
  base.checks = reconcile(upTo, p.report, { others, splits });
  if (base.checks.some(c => !c.ok)) {
    const why = [];
    if (base.gaps.length) why.push('יש תנועות במסד שאינן בדוח (למטה).');
    if (base.matchedVoided) why.push('חלק מהשורות בקובץ בוטלו על ידך בעבר.');
    if (p.report.noPositions) why.push('החלק Open Positions לא מופיע בדוח.');
    if (!why.length) why.push('הסיבה הסבירה: הדוח לא מתחיל מפתיחת החשבון, או שיש חור בין הדוח הקודם לזה. להפיק דוח עם טווח רחב יותר.');
    return reject('mismatch', `המספרים אצלנו לא יהיו שווים לדוח של IBKR, ולכן לא נכתב כלום. ${why.join(' ')}`);
  }
  base.status = 'ok';
  return base;
}

export function ibkrImportRecord(plan) {
  return { fileName: plan.fileName, hash: plan.hash, kind: 'ibkr', status: plan.status, portfolio: plan.portfolio, account: plan.account, range: plan.range,
    parsed: plan.parsed, added: plan.add.length, skipped: plan.matched + plan.matchedVoided, updated: plan.updates.length, gaps: plan.gaps.length, revived: plan.revived, warnings: plan.warnings };
}
