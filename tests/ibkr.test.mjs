/* קליטת דוח Flex של IBKR. הדוחות כאן מומצאים, במבנה של תיעוד IBKR ושל דוחות
   לדוגמה פומביים. עוד לא נבדק על דוח אמיתי מהחשבון. */
import { section, ok, eq } from './lib.mjs';
import { scanXml, flexDay, parseIbkr, planIbkr, reconcile, isIbkrText, ibkrImportRecord } from '../js/engines/ibkrImport.js';
import { toEngineRow } from '../js/engines/model.js';
import { Classifier } from '../js/engines/classifier.js';
import { makeFxSeries } from '../js/engines/fx.js';
import { investSeries, ilsCashByDay } from '../js/engines/series.js';
import { friction } from '../js/engines/friction.js';
import { dailyPnl } from '../js/engines/periods.js';
import { otherEntries } from '../js/engines/ledger.js';
import { freshness } from '../js/engines/freshness.js';

const el = (tag, a) => `<${tag} ${Object.entries({ accountId: 'U7654321', ...a }).map(([k, v]) => `${k}="${v}"`).join(' ')} />`;
const trade = (id, d, side, sym, q, px, comm = -1, x = {}) => el('Trade', { currency: 'USD', assetCategory: 'STK', symbol: sym, description: `${sym} INC`, transactionID: id, tradeID: `9${id}`,
  tradeDate: d, reportDate: d, dateTime: `${d};103000`, buySell: side, quantity: side === 'BUY' ? q : -q, tradePrice: px, proceeds: side === 'BUY' ? -q * px : q * px, taxes: 0,
  ibCommission: comm, ibCommissionCurrency: 'USD', netCash: (side === 'BUY' ? -q * px : q * px) + comm, transactionType: 'ExchTrade', levelOfDetail: 'EXECUTION', ...x });
const conv = (id, d, usd, rate, comm = -2) => el('Trade', { currency: 'ILS', assetCategory: 'CASH', symbol: 'USD.ILS', description: 'USD.ILS', transactionID: id, tradeDate: d, reportDate: d, dateTime: `${d};090000`,
  buySell: usd > 0 ? 'BUY' : 'SELL', quantity: usd, tradePrice: rate, proceeds: -usd * rate, taxes: 0, ibCommission: comm, ibCommissionCurrency: 'USD', netCash: 0, transactionType: 'ExchTrade', levelOfDetail: 'EXECUTION' });
const cash = (id, d, type, cur, amount, x = {}) => el('CashTransaction', { currency: cur, type, amount, transactionID: id, dateTime: `${d};202000`, reportDate: d, description: `${type} & more`, symbol: '', levelOfDetail: 'DETAIL', ...x });
const pos = (sym, q, px, x = {}) => el('OpenPosition', { currency: 'USD', assetCategory: 'STK', symbol: sym, position: q, markPrice: px, positionValue: q * px, levelOfDetail: 'SUMMARY', ...x });
const bal = (cur, v) => el('CashReportCurrency', { currency: cur, endingCash: v, levelOfDetail: cur === 'BASE_SUMMARY' ? 'BaseCurrency' : 'Currency' });
const stmt = (from, to, s) => `<FlexStatement accountId="${s.account || 'U7654321'}" fromDate="${from}" toDate="${to}" period="" whenGenerated="${to};235900">
  <Trades>${(s.trades || []).join('\n')}</Trades><CashTransactions>${(s.cash || []).join('\n')}</CashTransactions>
  <OpenPositions>${(s.positions || []).join('')}</OpenPositions><CashReport>${(s.report || []).join('')}</CashReport>
  <Transfers>${(s.transfers || []).join('')}</Transfers><CorporateActions>${(s.actions || []).join('')}</CorporateActions></FlexStatement>`;
const wrap = (...st) => `<?xml version="1.0"?>\n<FlexQueryResponse queryName="app" type="AF">\n<FlexStatements count="${st.length}">\n${st.join('\n')}\n</FlexStatements>\n</FlexQueryResponse>\n`;
const flex = (from, to, s) => wrap(stmt(from, to, s));
const fx = makeFxSeries(Array.from({ length: 800 }, (_, i) => ({ date: new Date(Date.UTC(2025, 11, 28 + i)).toISOString().slice(0, 10), rate: 3.5 })));
const H = c => String(c).repeat(64).slice(0, 64);
let clock = 1e12;
const plan = (text, existing = [], imports = [], x = {}) => planIbkr(text, { fileName: 'f.xml', hash: H(imports.length + 1), existing, imports, fx, now: clock++, ...x });
const write = (existing, imports, p) => {
  const m = new Map(existing.map(d => [d.id, d]));
  p.add.forEach(a => m.set(a.id, { ...a.data, id: a.id }));
  p.updates.forEach(u => m.set(u.id, { ...m.get(u.id), ...u.fields }));
  return [[...m.values()], [...imports, { ...ibkrImportRecord(p), id: p.importId }]];
};
const why = p => JSON.stringify([p.warnings, p.problems, p.checks && p.checks.filter(c => !c.ok)]);

/* חשבון ביד: הפקדה ₪7,350 → המרת $2,000 ב-3.6 = ₪7,200, נשאר ₪150.
   $: 2,000 − 2 (עמלת המרה) = 1,998. קנייה 10×100+1 = 1,001 → 997. מכירה 4×110−1 = 439 → 1,436.
   דיבידנד 5, מס −1.25 → 1,439.75. ריבית ₪: −0.40 → 149.60. */
const JAN = {
  trades: [conv('11', '2027-01-05', 2000, 3.6), trade('12', '2027-01-05', 'BUY', 'AMD', 10, 100), trade('13', '2027-01-12', 'SELL', 'AMD', 4, 110)],
  cash: [cash('10', '2027-01-04', 'Deposits & Withdrawals', 'ILS', 7350), cash('14', '2027-01-14', 'Dividends', 'USD', 5, { symbol: 'AMD' }), cash('15', '2027-01-14', 'Withholding Tax', 'USD', -1.25, { symbol: 'AMD' }),
    cash('16', '2027-01-15', 'Broker Interest Paid', 'ILS', -0.4)],
  positions: [pos('AMD', 6, 112), pos('AMD', 6, 112, { levelOfDetail: 'LOT' })],
  report: [bal('BASE_SUMMARY', 1482.49), bal('USD', 1439.75), bal('ILS', 149.6)],
};
const janFile = flex('2027-01-01', '2027-01-15', JAN);

section('IBKR — קריאת ה-XML');
{
  const r = scanXml('<!-- <a b="1"/> --><x q="S&amp;P &#39;500&#39; > 3"><y/></x>');
  eq(r.kids.length, 1, 'הערה לא נקראת'); eq(r.kids[0].a.q, "S&P '500' > 3", 'תווים מיוחדים');
  eq(scanXml('<x type="Deposits & Withdrawals"/>').kids[0].a.type, 'Deposits & Withdrawals', '& לא מקודד');
  eq(flexDay('20270115;093000'), '2027-01-15', 'yyyyMMdd'); eq(flexDay('2027-01-15'), '2027-01-15', 'yyyy-MM-dd'); eq(flexDay('01/02/2027'), '', 'פורמט דו-משמעי לא מנוחש');
  ok(isIbkrText(janFile) && !isIbkrText('<html/>'), 'זיהוי הדוח');
  ok(parseIbkr(janFile.slice(0, -40)).problems.length > 0, 'קובץ שנחתך נעצר');
  ok(parseIbkr(janFile.replace('<Trade accountId', '<Trade accountId=oops x')).problems.length > 0, 'שורה שלא נקראת עוצרת, ולא נעלמת');
}

section('IBKR — דוח שלם, מחושב ביד');
let db, log;
{
  const p = await plan(janFile);
  eq(p.status, 'ok', why(p)); eq(p.add.length, 8, '7 שורות בדוח + עמלת ההמרה בשורה משלה'); eq(p.portfolio, 'IBKR-יועד', 'תיק ברירת מחדל');
  const c = Object.fromEntries(p.checks.map(x => [x.label, x.ours]));
  eq(c.AMD, 6, 'כמות'); eq(c['מזומן בדולרים'], 1439.75, 'מזומן $'); ok(Math.abs(c['מזומן בשקלים'] - 149.6) < 1e-9, 'מזומן ₪'); eq(c['שווי הניירות'], 672, 'שווי');
  eq(JSON.stringify([p, ibkrImportRecord(p)]).includes('U7654321'), false, 'מספר החשבון המלא לא נשמר'); eq(p.account, '4321', '4 ספרות');
  const ALLOWED = ['date', 'type', 'name', 'symbol', 'portfolio', 'qty', 'amountIls', 'price', 'currency', 'commission', 'fees', 'totalFx', 'totalIls', 'cashBalanceIls', 'estimatedTax', 'source', 'note'];
  ok(p.add.every(a => Object.keys(a.data).every(k => ALLOWED.includes(k))), 'רק שדות שכללי Firestore מתירים');
  [db, log] = write([], [], p);
  const rows = Classifier.enrichAll(db.map(toEngineRow));
  eq(rows.filter(r => r.category === 'UNCLASSIFIED').length, 0, 'כל סוג מוכר למסווג');
  eq(rows.map(r => r.subCategory).sort().join(), 'BUY_STOCK,CASH_DIVIDEND,DEBIT_INTEREST,DEPOSIT,DIVIDEND_TAX,FX_CONVERSION,MGMT_FEE,SELL_STOCK', 'והסוגים נכונים');
  ok(Math.abs(ilsCashByDay(rows).pop().ils - 149.6) < 0.005, 'היתרה השקלית במסכים = הדוח');
  const f = friction(rows, { fx }).years[0];
  eq(f.costs.commission.usd, 2, 'עמלות מסחר'); eq(f.costs.mgmtFee.usd, 2, 'עמלת המרה'); eq(f.costs.divTax.usd, 1.25, 'מס דיבידנד'); eq(f.costs.debitInterest.ils, 0.4, 'ריבית');
  eq(otherEntries(rows).find(e => e.kind === 'המרת מט"ח').conv.rate, 3.6, 'שער ההמרה במסך התנועות');
  /* רווח: מכירה 40, נייר 6×12=72, עמלות −4, דיבידנד נטו 3.75, ריבית −0.4/3.5 */
  const hist = { AMD: [{ date: '2027-01-05', close: 100 }, { date: '2027-01-12', close: 110 }, { date: '2027-01-15', close: 112 }] };
  const sum = dailyPnl(rows, hist, { fx }).days.reduce((s, d) => s + d.pnlUsd, 0);
  ok(Math.abs(sum - (40 + 72 - 4 + 3.75 - 0.4 / 3.5)) < 1e-9, `רווח לתקופה ${sum}`);
}

section('IBKR — קליטה חוזרת, חופפת ומשלימה');
{
  const again = await plan(janFile, db, log);
  eq(again.status, 'ok', why(again)); eq(again.add.length + again.updates.length, 0, 'אותו קובץ מוסיף 0');
  const shuffled = await plan(janFile, [...db].reverse(), log);
  eq(shuffled.add.length + shuffled.updates.length, 0, 'סדר השורות במסד לא משנה');
  /* דוח המשך שחופף בחלקו: מ-12.1 */
  const next = { trades: [JAN.trades[2], trade('21', '2027-01-20', 'BUY', 'IVV', 2, 600)], cash: [...JAN.cash.slice(1), cash('22', '2027-01-21', 'Deposits & Withdrawals', 'ILS', 100)],
    positions: [pos('AMD', 6, 115), pos('IVV', 2, 610)], report: [bal('USD', 1439.75 - 1201), bal('ILS', 249.6)] };
  const p2 = await plan(flex('2027-01-12', '2027-01-31', next), db, log);
  eq(p2.status, 'ok', why(p2)); eq(p2.add.length, 2, 'רק החדשות'); eq(p2.matched, 4, 'החופפות דולגו');
  const [db2, log2] = write(db, log, p2);
  const old = await plan(janFile, db2, log2);
  eq(old.status, 'ok', 'קובץ ישן אחרי חדש: נבדק רק עד התאריך שלו. ' + why(old)); eq(old.add.length + old.updates.length, 0, 'ולא משנה כלום');
  const skip = await plan(flex('2027-01-20', '2027-01-31', { ...next, trades: [next.trades[1]], cash: [next.cash[3]], positions: [pos('AMD', 7, 115), pos('IVV', 2, 610)] }), db, log);
  eq(skip.status, 'mismatch', 'חור בין הדוחות → נעצר'); eq(skip.checks.find(c => c.label === 'AMD').diff, -1, 'ומראה איפה ההפרש');
  /* אותו דוח, מפוצל לימים */
  const parts = wrap(stmt('2027-01-01', '2027-01-12', { ...JAN, cash: [JAN.cash[0]], report: [bal('USD', 1), bal('ILS', 1)], positions: [pos('AMD', 99, 1)] }), stmt('2027-01-13', '2027-01-15', { ...JAN, trades: [JAN.trades[2]], cash: JAN.cash.slice(1) }));
  const byDay = await plan(parts);
  eq(byDay.status, 'ok', 'דוח מפוצל: הסוף נלקח מהיום האחרון. ' + why(byDay)); eq(byDay.add.length, 8, 'ושורה שחוזרת בו נספרת פעם אחת');
}

section('IBKR — ביטולים');
{
  const id = db.find(d => d.symbol === 'AMD' && d.qty < 0).id;
  const voided = db.map(d => (d.id === id ? { ...d, voided: true } : d));
  const p = await plan(janFile, voided, log);
  eq(p.status, 'mismatch', 'שורה שבוטלה ידנית לא חוזרת, וההפרש עוצר'); eq(p.matchedVoided, 1, 'ונספרת');
  const undone = await plan(janFile, db.map(d => ({ ...d, voided: true })), log.map(i => ({ ...i, voided: true })));
  eq(undone.status, 'ok', why(undone)); eq(undone.revived, 8, 'ביטול קליטה שלמה: השורות חוזרות'); ok(undone.add.every(a => db.some(d => d.id === a.id)), 'באותם מזהים');
  const fixed = await plan(janFile.replace(/(transactionID="15"[^>]*)/, '$1').replace('amount="-1.25"', 'amount="-1"').replace('endingCash="1439.75"', 'endingCash="1440"'), db, log);
  eq(fixed.status, 'ok', why(fixed)); eq(fixed.updates.length, 1, 'תיקון של הברוקר לשורה קיימת = עדכון'); eq(fixed.updates[0].fields.totalFx, -1, 'של הסכום');
  /* עסקה שבוטלה אצל הברוקר */
  const bad = trade('30', '2027-01-13', 'BUY', 'AMD', 3, 111), cancel = trade('31', '2027-01-13', 'BUY', 'AMD', -3, 111, 1, { buySell: 'BUY (Ca.)', transactionType: 'TradeCancel', origTradeID: '930' });
  const c = await plan(flex('2027-01-01', '2027-01-15', { ...JAN, trades: [...JAN.trades, bad, cancel] }));
  eq(c.status, 'ok', 'עסקה וביטול שלה: אף אחת לא נכנסת. ' + why(c)); eq(c.add.length, 8, 'ולא נוצרת מכירה');
  const orphan = await plan(flex('2027-01-01', '2027-01-15', { ...JAN, trades: [...JAN.trades, cancel] }));
  eq(orphan.status, 'rejected', 'ביטול בלי המקור נעצר');
}

section('IBKR — הפקדה בדולרים נספרת כהון ולא כרווח');
{
  const f = flex('2026-01-01', '2026-01-08', { cash: [cash('40', '2026-01-04', 'Deposits & Withdrawals', 'USD', 1000), cash('41', '2026-01-07', 'Deposits/Withdrawals', 'USD', -200)],
    trades: [trade('42', '2026-01-05', 'BUY', 'IVV', 1, 600, 0)], positions: [pos('IVV', 1, 600)], report: [bal('USD', 200), bal('ILS', 0)] });
  const p = await plan(f);
  eq(p.status, 'ok', why(p));
  const rows = Classifier.enrichAll(p.add.map(a => toEngineRow({ ...a.data, id: a.id })));
  const s = investSeries(rows, { IVV: [{ date: '2026-01-04', close: 600 }, { date: '2026-02-08', close: 600 }] }, fx);
  const at = (a, d) => a.find(x => x.time === d);
  ok(Math.abs(at(s.invested, '2026-01-08').value - 800) < 1e-9, 'הון = 1,000 − 200')
  ok(Math.abs(at(s.value, '2026-01-08').value - 800) < 1e-9, 'שווי = הון, בלי רווח מדומה');
  eq(rows.filter(r => r.subCategory === 'DEPOSIT').reduce((x, r) => x + r.TotalILS, 0), 2800, 'ההון בשער של היום');
  const [d1, l1] = write([], [], p);
  const other = makeFxSeries([{ date: '2026-01-03', rate: 3.9 }, { date: '2026-01-07', rate: 3.9 }]);
  const re = await plan(f, d1, l1, { fx: other });
  eq(re.updates.length, 0, 'שער שתוקן אחר כך לא משנה הפקדה שכבר נרשמה');
  eq((await plan(f, [], [], { fx: null })).status, 'rejected', 'אין שער ליום ההפקדה → נעצר, לא מנוחש');
}

section('IBKR — פיצול ואיחוד');
{
  const act = (id, sym, q, type, x = {}) => el('CorporateAction', { currency: 'USD', assetCategory: 'STK', symbol: sym, description: `${sym} SPLIT`, quantity: q, type, amount: 0, proceeds: 0, actionID: '77', transactionID: id, reportDate: '2027-01-13', dateTime: '2027-01-12;202500', ...x });
  const fwd = await plan(flex('2027-01-01', '2027-01-15', { ...JAN, actions: [act('50', 'AMD', 6, 'FS')], positions: [pos('AMD', 12, 56)] }));
  eq(fwd.status, 'ok', 'פיצול 2:1, רישום אחד. ' + why(fwd)); eq(fwd.add.find(a => a.data.type === 'הטבה').data.qty, 6, 'תוספת המניות');
  const rev = await plan(flex('2027-01-01', '2027-01-15', { ...JAN, actions: [act('51', 'AMD.OLD', -6, 'RS'), act('52', 'AMD', 2, 'RS')], positions: [pos('AMD', 2, 336)] }));
  eq(rev.status, 'ok', 'איחוד 1:3, שתי שורות = אירוע אחד. ' + why(rev)); eq(rev.add.find(a => a.data.type === 'הפחתת הון').data.qty, -4, 'כמות חתומה');
  eq((await plan(flex('2027-01-01', '2027-01-15', { ...JAN, actions: [act('53', 'AMD', 6, 'SO')] }))).status, 'rejected', 'אירוע אחר (הנפרדות) נעצר');
}

section('IBKR — מה שלא מוכר עוצר');
{
  const st = async (o, x) => (await plan(flex('2027-01-01', '2027-01-15', { ...JAN, ...o }), [], [], x)).status;
  const T = JAN.trades;
  eq(await st({ report: [bal('USD', 1440), bal('ILS', 149.6)] }), 'mismatch', 'הפרש של 25 סנט במזומן');
  eq(await st({ positions: [pos('AMD', 6, 112), pos('IVV', 1, 600)] }), 'mismatch', 'נייר שאין לו עסקה');
  eq(await st({ trades: [...T, trade('60', '2027-01-13', 'BUY', 'AMD', 1, 5, 0, { assetCategory: 'OPT' })] }), 'rejected', 'אופציה');
  eq(await st({ trades: [...T, trade('60', '2027-01-13', 'BUY', 'BRK B', 1, 5, 0)] }), 'rejected', 'סימול שהמנוע היה מדלג עליו בשקט');
  eq(await st({ trades: [...T, trade('60', '2027-01-13', 'BUY', 'SAP', 1, 5, 0, { currency: 'EUR' })] }), 'rejected', 'מניה באירו');
  eq(await st({ trades: [...T, trade('60', '2027-01-13', 'BUY', 'AMD', 1, 5, 0, { netCash: 50 })] }), 'rejected', 'סכום שלא מתיישב בתוך השורה');
  eq(await st({ trades: [...T, trade('', '2027-01-13', 'BUY', 'AMD', 1, 5, 0)] }), 'rejected', 'בלי Transaction ID');
  eq(await st({ trades: T.map(t => t.replace('EXECUTION', 'ORDER')) }), 'rejected', 'בלי ביצועים בודדים');
  eq(await st({ trades: [...T, trade('12', '2027-01-05', 'BUY', 'AMD', 9, 100)] }), 'rejected', 'אותו מזהה עם תוכן אחר');
  eq(await st({ trades: [...T, trade('88', '2027-01-05', 'BUY', 'AMD', 14, 100, -2, { levelOfDetail: 'SYMBOL_SUMMARY' })] }), 'ok', 'שורת סיכום לא נספרת כעסקה');
  eq(await st({ cash: [...JAN.cash, cash('61', '2027-01-14', 'Mystery', 'USD', 1)] }), 'rejected', 'סוג תנועה חדש');
  eq(await st({ cash: [...JAN.cash, cash('62', '2027-01-14', 'Dividends', 'USD', 5, { levelOfDetail: 'SUMMARY' })] }), 'ok', 'סיכום מזומן לא נספר פעמיים');
  eq((await plan(janFile.replace('type="AF"', 'type="TCF"'))).status, 'rejected', 'דוח אישורי עסקאות');
  eq((await plan(wrap(stmt('2027-01-01', '2027-01-15', JAN), stmt('2027-01-01', '2027-01-15', { ...JAN, account: 'U1111111' })))).status, 'rejected', 'שני חשבונות בקובץ');
}

section('IBKR — העברת ניירות מתיק אחר');
{
  const tr = (id, sym, q, value, x = {}) => el('Transfer', { currency: 'USD', assetCategory: 'STK', symbol: sym, description: `${sym} INC`, quantity: q, direction: 'IN', type: 'FOP', date: '2027-01-10', dateTime: '2027-01-10', reportDate: '2027-01-10', positionAmount: value, cashTransfer: 0, transactionID: id, levelOfDetail: 'TRANSFER', ...x });
  const old = (id, portfolio, qty, price, date = '2026-05-01') => ({ id, date, type: 'קניה חול מטח', name: 'GOOGL US', symbol: 'GOOGL', portfolio, qty, amountIls: null, price, currency: '$', commission: 5, fees: 0, totalFx: -qty * price - 5, totalIls: 0, cashBalanceIls: 0, estimatedTax: 0, source: { kind: 'ibi' } });
  const file = (q, x) => flex('2027-01-01', '2027-01-15', { ...JAN, transfers: [tr('70', 'GOOGL', q, q * 200, x)], positions: [...JAN.positions, pos('GOOGL', q, 210)] });
  const ibi = [old('a', 'איביאי-יועד', 10, 100), old('b', 'איביאי-יועד', 10, 150, '2026-06-01'), old('c', 'איביאי-דר', 6, 90)];
  const p = await plan(file(12), ibi);
  eq(p.status, 'ok', 'רק בתיק אחד היו 12 מניות, והוא נבחר לבד. ' + why(p)); eq(p.from, 'איביאי-יועד', 'התיק המוסר');
  ok(p.warnings.some(w => w.includes('01.06.2026')), 'אזהרה: איביאי נקלט רק עד לפני ההעברה');
  const row = p.add.find(a => a.data.type === 'העברת ניירות').data;
  eq(row.price, 200, 'מחיר השוק ביום ההעברה'); eq(row.totalFx, 0, 'בלי כסף');
  const [d2, l2] = write(ibi, [], p);
  const again = await plan(file(12), d2, l2);
  eq(again.status, 'ok', why(again)); eq(again.add.length + again.updates.length, 0, 'קליטה חוזרת: 0');
  const two = await plan(file(4), ibi);
  eq(two.status, 'needs-source', 'שני תיקים אפשריים → שואלים, לא מנחשים'); eq(two.sources.join(), 'איביאי-דר,איביאי-יועד', 'ומציגים את שניהם');
  eq((await plan(file(4), ibi, [], { from: 'איביאי-יועד' })).status, 'ok', 'אחרי בחירה');
  eq((await plan(file(30), ibi)).status, 'no-source', 'אין תיק עם מספיק מניות → נעצר');
  eq((await plan(file(12, { direction: 'OUT' }), ibi)).status, 'rejected', 'העברה החוצה');
  /* העברה שנייה בדוח הבא: מה שכבר עבר לא זמין שוב */
  const next = q => flex('2027-01-16', '2027-01-31', { transfers: [tr('71', 'GOOGL', q, q * 205, { date: '2027-01-20', dateTime: '2027-01-20', reportDate: '2027-01-20' })], positions: [pos('AMD', 6, 112), pos('GOOGL', 12 + q, 210)], report: JAN.report });
  const p3 = await plan(next(8), d2, l2);
  eq(p3.status, 'ok', 'העברה שנייה, של כל השאר. ' + why(p3)); eq(p3.from, 'איביאי-יועד', 'מאותו תיק');
  eq((await plan(next(9), d2, l2)).status, 'no-source', 'יותר ממה שנשאר → נעצר');
}

section('IBKR — התיק הנכון');
{
  eq((await plan(janFile, db, log, { portfolio: 'אחר' })).status, 'wrong-portfolio', 'חשבון שכבר שויך לא נקלט לתיק אחר');
  eq((await plan(janFile, [{ id: 'x', portfolio: 'איביאי-יועד', date: '2026-01-01', source: { kind: 'ibi' } }], [], { portfolio: 'איביאי-יועד' })).status, 'wrong-portfolio', 'לא מתערבב עם איביאי');
  eq((await plan(janFile.replaceAll('U7654321', 'U1112222'), db, log)).status, 'wrong-portfolio', 'חשבון שני לא נכנס לאותו תיק');
  eq((await plan(janFile, [], [], { portfolio: 'IBKR-חדש' })).portfolio, 'IBKR-חדש', 'שם לבחירה');
  const empty = await plan(flex('2027-01-01', '2027-01-15', { cash: [cash('1', '2027-01-04', 'Deposits & Withdrawals', 'ILS', 500)], report: [bal('ILS', 500)] }));
  eq(empty.status, 'ok', 'חשבון עם מזומן בלבד. ' + why(empty));
  eq(freshness({ transactions: [], imports: [{ kind: 'ibkr', status: 'ok', portfolio: 'IBKR-יועד', range: { from: '2027-01-01', to: '2027-01-15' } }], today: '2027-01-16' })[0].until, '2027-01-15', 'עדכניות לפי סוף הדוח');
  eq(reconcile([], { cash: {}, positions: {} }).every(c => c.ok), true, 'חשבון ריק מתיישב');
  const src = x => parseIbkr(flex('2027-01-01', '2027-01-15', { trades: [trade('7', '2027-01-05', 'BUY', 'NVDA', 1, 100, -1, x)], report: [bal('USD', 0)] })).rows.find(r => r.doc.symbol === 'NVDA').doc.source;
  const o = src({ orderType: 'STP', orderTime: '20270104;101500' });
  eq([o.orderType, o.orderTime].join('|'), 'STP|2027-01-04 10:15:00', 'סוג ההוראה ומתי ניתנה נשמרים, ליומן המסחר');
  eq([src({}).orderType, src({}).orderTime].join('|'), '|', 'דוח בלי השדות: ריק, לא שגיאה');
}
