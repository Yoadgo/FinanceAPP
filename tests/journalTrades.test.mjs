/* יומן המסחר — מנוע. כל המספרים מומצאים (הריפו ציבורי) וחושבו ביד. */
import { section, ok, eq } from './lib.mjs';
import { journalTrades, normalizeEvent, currentEvents, daysLate, journalSettings, accountGroup, withSkip } from '../js/engines/journalTrades.js';
import { entriesFor, symbolsIndex, currentThesis } from '../js/engines/journal.js';
import { shrinkWith, fitSize, MAX_IMAGE_BYTES } from '../js/ui/imageShrink.js';
import { Classifier } from '../js/engines/classifier.js';
import { resolveTransfers } from '../js/engines/transfers.js';
import { stockSummary } from '../js/engines/stock.js';
import { applyMarketSplits } from '../js/engines/splits.js';

const near = (a, b, t) => ok(Math.abs(a - b) < 1e-6, `${t} (${a} מול ${b})`);
const Y = 'איביאי-יועד', K = 'IBKR-יועד', D = 'איביאי-דר';
const T = o => ({ Portfolio: Y, Currency: '$', Fees: 0, TotalILS: 0, TotalFX: 0, EstimatedTax: 0, Commission: 5, Name: 'ZS US', Symbol: 'ZS', ...o });
const buy = (Date, Qty, ExecutionRate, o) => T({ Date, Type: 'קניה חול מטח', Qty, ExecutionRate, TotalFX: -Qty * ExecutionRate - 5, ...o });
const sell = (Date, Qty, ExecutionRate, o) => T({ Date, Type: 'מכירה חול מטח', Qty, ExecutionRate, TotalFX: Qty * ExecutionRate - 5, ...o });
const R = list => Classifier.enrichAll(list);
let n = 0;
const ev = (date, o) => ({ id: `e${++n}`, v: 2, kind: 'stop', symbol: 'ZS', accounts: [Y], date, dateKind: 'exact', levels: [], why: '', images: [], source: 'manual', createdAt: n, ...o });
const stop = (date, price, o) => ev(date, { stop: { state: 'set', price }, ...o });
const run = (list, entries = [], o = {}) => journalTrades({ rows: R(list), entries, ...o });
const px = price => ({ prices: { ZS: { price, asOf: '2026-12-24' } } });
const fields = t => t.missing.map(m => m.field).join();

section('יומן: שיוך אירוע לטרייד לפי נייר, קבוצת תיקים ותאריך');
{
  const list = [buy('2026-12-14', 10, 100), sell('2026-12-16', 10, 110), buy('2026-12-18', 10, 105), buy('2026-12-15', 4, 101, { Portfolio: D })];
  const A = run(list, [stop('2026-12-14', 95), stop('2026-12-16', 98), stop('2026-12-17', 99), stop('2026-12-30', 100), stop('2026-12-15', 90, { accounts: [Y, D] }), stop('2026-12-15', 91, { symbol: 'NOPE' })], px(120));
  const [d1] = A.trades.filter(t => t.accounts[0] === D), y = A.trades.filter(t => t.accounts[0] === Y);
  eq(y.map(t => t.events.length).join(), '3,1', 'יום הכניסה, אמצע ויום היציאה שייכים לראשון; אחרי הכניסה השנייה לפתוח');
  eq(d1.events.length, 1, 'ניתוח אחד לשני תיקים מופיע בשניהם');
  eq(A.loose.map(x => `${x.event.symbol}|${x.event.date}|${x.reason}`).join(), 'NOPE|2026-12-15|waiting,ZS|2026-12-17|offer', 'בין שני טריידים, או נייר שלא נסחר: לא נעלם אלא מסומן');
  eq(accountGroup('תיק חדש', journalSettings(null).accounts).join(), 'תיק חדש', 'תיק שלא הוגדר הוא קבוצה בפני עצמו');
  eq(run([buy('2026-12-14', 1, 9, { Portfolio: 'תיק חדש' })], [], px(9)).trades.length, 1, 'והטריידים שלו מופיעים');
  const custom = journalSettings({ accounts: [{ portfolios: [Y, D] }], from: '2026-01-01' });
  eq(`${custom.accounts[0].join()}|${custom.from}`, `${Y},${D}|2026-01-01`, 'הגדרה שנשמרה קודמת לברירת המחדל');
}

section('יומן: העברה בין תיקים של אותה קבוצה אינה יציאה');
{
  const base = [buy('2026-12-14', 10, 100)];
  const moved = { ...T({ Date: '2026-12-16', Type: 'העברת ניירות', Qty: 10, ExecutionRate: 108, Portfolio: K, Commission: 0, _id: 'm1' }), _src: { from: Y } };
  const rows = resolveTransfers(R([...base, moved])).rows, J = journalTrades({ rows, entries: [stop('2026-12-14', 95), stop('2026-12-18', 99, { accounts: [K] })], ...px(110) });
  eq(`${J.trades.length}|${J.trades[0].trade.open}|${J.trades[0].events.length}`, '1|true|2', 'טרייד אחד פתוח, עם אירועים משני התיקים');
  near(J.trades[0].trade.pnl, 95, 'הרווח מהקנייה המקורית');
  const over = { ...moved, _src: { from: D } }, G = journalTrades({ rows: resolveTransfers(R([buy('2026-12-14', 10, 100, { Portfolio: D }), over])).rows, entries: [stop('2026-12-14', 95, { accounts: [D] }), stop('2026-12-20', 99, { accounts: [D] })], ...px(110) });
  eq(`${G.trades.length}|${G.trades[0].events.length}|${G.trades[0].risk.state}|${G.loose.map(x => x.event.date).join()}`, '1|1|known|2026-12-20', 'עברו לקבוצה אחרת: מה שנכתב עד ההעברה ממשיך עם המניות');
  eq(`${J.trades[0].remaining.min}|${J.trades[0].size.min}|${J.trades[0].size.sure}`, '1000|1000|true', 'קנייה אחת ביום: העלות והגודל ודאיים גם אחרי העברה');
  const two = [buy('2026-12-14', 5, 100), buy('2026-12-14', 5, 110)], after = (extra, qty) => journalTrades({ rows: resolveTransfers(R([...two, { ...moved, Qty: qty }, ...extra])).rows, ...px(110) }).trades[0];
  eq(`${after([], 10).size.max}|${after([], 10).size.sure}`, '1050|true', 'שתי קניות ביום שעברו כולן: אין ספק');
  const old = journalTrades({ rows: resolveTransfers(R([buy('2026-12-10', 5, 90), buy('2026-12-10', 5, 120), sell('2026-12-11', 5, 100), ...base, sell('2026-12-15', 5, 100), moved])).rows, ...px(110) }).trades[0];
  eq(`${old.remaining.min}|${old.size.min}|${old.size.max}`, '1000|1450|1600', 'הספק נסגר לפני ההעברה: העלות ודאית, והגודל טווח');
  eq(`${after([], 5).size}|${after([], 5).remaining}`, 'null|null', 'עבר רק חלק מהן: לא ידוע');
  eq(after([sell('2026-12-18', 5, 120, { Portfolio: K })], 10).remaining, null, 'עברו כולן, ונמכר חלק בתיק החדש: לא ידוע');
  eq(after([sell('2026-12-18', 10, 120, { Portfolio: K })], 10).size.sure, true, 'ונמכרו כולן: אין ספק');
  /* ממצאי סקירת הקוד: יום שהתרוקן בכמה דרכים, תיק באמצע, ושעות אחרי העברה חלקית */
  eq(after([sell('2026-12-16', 5, 100)], 5).remaining, null, 'חלק נמכר וחלק עבר באותו יום');
  const mvTo = (Date, Qty, from, to, id) => ({ ...T({ Date, Type: 'העברת ניירות', Qty, ExecutionRate: 108, Portfolio: to, Commission: 0, _id: id }), _src: { from } });
  const atD = two.map(x => ({ ...x, Portfolio: D })), chain = journalTrades({ rows: resolveTransfers(R([...atD, mvTo('2026-12-16', 10, D, 'אלטשולר', 'a'), mvTo('2026-12-17', 5, 'אלטשולר', K, 'b')])).rows, ...px(110) }).trades.find(t => t.accounts.includes(K));
  eq(chain.remaining, null, 'עברו דרך תיק אמצעי, ומשם רק חלק');
  const timed = two.map((x, i) => ({ ...x, Portfolio: K, _src: { time: i ? '10:00:00' : '15:00:00' } }));
  eq(journalTrades({ rows: resolveTransfers(R([...timed, mvTo('2026-12-16', 5, K, D, 'c')])).rows, ...px(110) }).trades.map(t => t.remaining).join(), ',', 'העברה חלקית מיום עם שעות: שני הצדדים לא ידועים');
  const later = journalTrades({ rows: resolveTransfers(R([...base, moved, sell('2026-12-17', 10, 100, { Portfolio: K }), ...two.map(x => ({ ...x, Date: '2026-12-21', Portfolio: K })), sell('2026-12-22', 5, 100, { Portfolio: K })])).rows, ...px(110) }).trades[1];
  eq(`${later.remaining.min}|${later.remaining.max}`, '500|550', 'טרייד מאוחר שההעברה לא נגעה בו: טווח רגיל');
  /* עמלת הקנייה (5) הולכת עם המניות, והסכום = הכרטיס */
  const sum = rows => { const t = journalTrades({ rows, ...px(110) }).trades; near(t.reduce((x, y) => x + y.trade.pnl, 0), stockSummary('ZS', rows, { price: 110 }).net, 'סכום הטריידים = הכרטיס, גם אחרי העברה לקבוצה אחרת'); return t; };
  near(sum(resolveTransfers(R([buy('2026-12-14', 10, 100, { Portfolio: D }), over])).rows)[0].trade.fees, 5, 'העמלה של דר עברה עם המניות');
  sum(resolveTransfers(R([buy('2026-12-14', 10, 100, { Portfolio: D }), buy('2026-12-15', 10, 104, { Portfolio: D }), over])).rows);
  sum(resolveTransfers(R([buy('2026-12-14', 16, 100, { Portfolio: D }), over])).rows);
  const part = sum(resolveTransfers(R([buy('2026-12-14', 10, 100, { Portfolio: D }), buy('2026-12-14', 10, 110, { Portfolio: D }), sell('2026-12-16', 10, 110, { Portfolio: D }), { ...over, Date: '2026-12-17' }])).rows);
  eq(part.find(t => t.accounts[0] === D).size, null, 'חלק מהקנייה עבר אחרי שהטרייד נסגר: גם אז הטווח לא ידוע');
  const past = journalTrades({ rows: resolveTransfers(R([buy('2026-12-01', 5, 90), sell('2026-12-02', 5, 91), ...base, moved])).rows, ...px(110) }).trades;
  eq(`${past[0].size.min}|${past[1].size.min}`, '450|1000', 'גם טרייד שנסגר לפני ההעברה');
}

section('יומן: סיכון ראשון');
{
  const one = [buy('2026-12-14', 10, 100), buy('2026-12-16', 10, 120)], risk = (list, e, o) => run(list, e, { ...px(130), ...o }).trades[0];
  const a = risk(one, [stop('2026-12-14', 95), stop('2026-12-16', 110)]);
  near(a.risk.amount, 50, 'הכמות והמחיר של יום הכניסה: הגדלה מאוחרת לא משנה את הסיכון הראשון');
  near(a.r, (300 + 100 - 10) / 50, 'התוצאה ביחס לסיכון');
  eq(risk(one, []).risk.state, 'missing', 'אין סטופ ביומן');
  eq(`${risk(one, [stop('2026-12-15', 95, { dateKind: 'seen' })]).risk.state}|${risk(one, [stop('2026-12-15', 95)]).r}`, 'late|null', 'סטופ מאוחר מיום הכניסה: לא ידוע, ולא משוער');
  eq(risk(one, [ev('2026-12-14', { stop: { state: 'none' } })]).risk.state, 'none', 'בלי סטופ בכוונה');
  eq(risk(one, [stop('2026-12-14', 100)]).risk.state, 'above', 'סטופ שאינו מתחת למחיר הקנייה');
  near(risk([buy('2026-12-14', 10, 100), sell('2026-12-14', 4, 101)], [stop('2026-12-14', 95)]).risk.amount, 30, 'רק מה שהוחזק בסוף יום הכניסה');
  near(risk([buy('2026-12-14', 10, 100), sell('2026-12-14', 10, 94)], [stop('2026-12-14', 95)]).risk.amount, 50, 'נכנס ויצא באותו יום: הכמות שנקנתה');
  near(risk(one, [stop('2026-12-14', 97, { createdAt: 9e12 }), stop('2026-12-14', 95, { createdAt: 5 })]).risk.amount, 50, 'שני סטופים באותו יום: זה שנכתב קודם');
  eq(risk(one, [stop('2026-12-14', 95)], { map: { ZS: 'long' } }).risk, null, 'לא מוצג בהחזקה ארוכה');
}

section('יומן: סטופ שנרשם לפני הקנייה');
{
  const plan = stop('2026-12-13', 95), list = [buy('2026-12-14', 10, 100)], why = (l, e) => run(l, [e], px(110)).loose.map(x => `${x.reason}|${x.entry || ''}`).join();
  eq(why([buy('2026-12-01', 1, 90), sell('2026-12-02', 1, 91)], plan), 'waiting|', 'אין עדיין קנייה: מחכה');
  eq(why(list, plan), 'offer|2026-12-14', 'הקנייה נקלטה: מציעים לחבר'); eq(run(list, [plan], px(110)).trades[0].risk.state, 'missing', 'ולא מחברים לבד');
  const linked = run(list, [plan, { ...plan, id: 'fx', kind: 'fix', of: plan.id, links: [{ account: Y, entry: '2026-12-14' }] }], px(110)), t = linked.trades[0];
  eq(`${linked.loose.length}|${t.events[0].date}|${t.risk.amount}`, '0|2026-12-13|50', 'אחרי הלחיצה: הסיכון ידוע, והתאריך המקורי נשמר');
  eq(why([buy('2026-12-28', 10, 100)], plan), 'noTrade|', 'קנייה אחרי יותר מ-14 יום אינה אותו תכנון');
  eq(why(list, stop('2026-12-13', 95, { accounts: [D] })), 'waiting|', 'קנייה בתיק אחר אינה הקנייה הזו');
  eq(why(list, ev('2026-12-13', { kind: 'note', why: 'x' })), 'noTrade|', 'הערה בלי רמה או סטופ אינה תכנון');
  const core = run(list, [ev('2026-12-13', { kind: 'buy', why: 'x', links: [{ account: Y, entry: '2026-12-14' }] })], { ...px(110), map: { ZS: 'long' } }).trades[0];
  eq(core.missing.length, 0, 'וגם הסיבה בהחזקה ארוכה');
  const v = o => normalizeEvent({ kind: 'stop', symbol: 'ZS', accounts: [Y], date: '2026-12-13', stop: { state: 'set', price: 95 }, ...o });
const L = entry => ({ links: [{ account: Y, entry }] });
  eq(`${v(L('2026-12-14')).event.links[0].entry}|${v(L('2026-12-12')).problems.length}|${v({ links: [{ account: D, entry: '2026-12-14' }] }).problems.length}|${'links' in v({}).event}`, '2026-12-14|1|1|false', 'בדיקת קלט');
  /* ניתוח אחד לשני תיקים שנכנסו בימים שונים: חיבור של אחד לא מנתק את השני */
  const both = run([...list, buy('2026-12-13', 10, 100, { Portfolio: D }), sell('2026-12-13', 5, 100, { Portfolio: D }), sell('2026-12-15', 5, 100, { Portfolio: D })], [stop('2026-12-13', 95, { accounts: [Y, D], links: [{ account: Y, entry: '2026-12-14' }] })], px(110));
  eq(`${both.trades.map(x => x.risk.amount).sort().join()}|${both.loose.length}`, '25,50|0', 'שני התיקים מחוברים, כל אחד ליום שלו');
  const link = { links: [{ account: Y, entry: '2026-12-14' }] };
  eq(run(list, [stop('2026-12-10', 90, link), stop('2026-12-13', 95, link), stop('2026-12-14', 97)], px(110)).trades[0].risk.amount, 50, 'כמה סטופים מראש: קובע האחרון לפני הקנייה');
}

section('יומן: פיצול אחרי הסטופ');
{
  const raw = R([buy('2026-12-14', 10, 800)]), market = [{ symbol: 'ZS', date: '2026-12-17', ratio: 8 }], rows = applyMarketSplits(raw, market).rows;
  const e = [stop('2026-12-14', 760, { levels: [{ price: 720, type: 'support' }] }), stop('2026-12-17', 99)];
  const t = journalTrades({ rows, rawRows: raw, splits: market, entries: e, ...px(110) }).trades[0];
  eq(`${t.stops.map(x => x.stop.price).join()}|${t.events[0].levels[0].price}`, '95,99|90', 'סטופ ורמה מלפני הפיצול מותאמים; מיום הפיצול לא');
  near(t.risk.amount, 400, 'הסיכון בדולרים לא השתנה');
  near(t.trade.pnl, 80 * 10 - 5, 'והרווח');
  /* נמכר לפני הפיצול, ואף תיק לא רשם אותו */
  const old = R([buy('2026-12-14', 10, 800), sell('2026-12-15', 10, 840)]), o = journalTrades({ rows: applyMarketSplits(old, market).rows, rawRows: old, splits: market, entries: e }).trades[0];
  near(o.risk.amount, 400, 'גם כשהפיצול ידוע רק מהשוק'); near(o.r, 390 / 400, 'והיחס');
  /* IBKR רושם פיצול עם שעת ערב, ובאותו יום גם נקנה */
  const at = (x, time) => ({ ...x, Portfolio: K, _src: { time } }), late = R([at(buy('2026-12-14', 10, 800), '10:00:00'), at(T({ Date: '2026-12-17', Type: 'פיצול', Qty: 70, ExecutionRate: 0, Commission: 0 }), '20:25:00'), at(buy('2026-12-17', 8, 100), '10:00:00')])
    .map(x => (x.Qty === 70 ? { ...x, category: 'CASH', subCategory: 'SPLIT' } : x));
  const L = journalTrades({ rows: late, entries: [stop('2026-12-14', 760, { accounts: [K] })], ...px(110) }).trades[0];
  eq(`${L.trade.actions[0].qty}|${L.trade.actions[0].price}|${L.risk.amount}`, '80|100|400', 'הפיצול קודם לקניות של אותו יום');
  const small = R([buy('2026-12-14', 110, 1)]), rs = { ...small[0], Date: '2026-12-17', Qty: -105, ExecutionRate: 0, TotalFX: 0, Commission: 0, category: 'CASH', subCategory: 'SPLIT' }, m20 = [{ symbol: 'ZS', date: '2026-12-17', ratio: 1 / 20 }];
  near(journalTrades({ rows: applyMarketSplits([...small, rs], m20).rows, splits: m20, entries: [stop('2026-12-14', 0.97)], ...px(22) }).trades[0].risk.amount, 3.3, 'איחוד שהברוקר עיגל (110 ל-5): נספר פעם אחת');
  const was = stop('2026-12-14', 760), fixed = journalTrades({ rows, splits: market, entries: [was, stop('2026-12-14', 752, { kind: 'fix', of: was.id })] }).trades[0].stops[0];
  eq(`${fixed.stop.price}|${fixed.original.stop.price}`, '94|95', 'גם המקור של תיקון מותאם');
}

section('יומן: סדר לא ידוע באותו יום');
{
  const day = [buy('2026-12-14', 10, 100), buy('2026-12-14', 10, 110), sell('2026-12-14', 12, 105)], rem = (list, o) => run(list, [], { ...px(120), ...o }).trades[0];
  const a = rem(day), b = rem([day[1], day[0], day[2]]);
  eq(`${a.remaining.qty}|${a.remaining.min}|${a.remaining.max}|${a.remaining.sure}`, '8|800|880|false', 'נשארו 8: מהזולה או מהיקרה');
  near(a.trade.pnl, b.trade.pnl, 'הרווח הכולל זהה בכל סדר');
  eq(`${a.size.min}|${a.size.max}|${a.size.sure}|${b.size.min}|${b.size.max}`, '800|880|false|800|880', 'גם הגודל הוא טווח, ולא תלוי בסדר השורות');
  near(a.ret.min, a.trade.pnl / 880, 'והאחוז'); near(a.ret.max, a.trade.pnl / 800, 'משני הצדדים');
  const lose = rem(day, px(50)); ok(lose.ret.min < lose.ret.max && lose.ret.max < 0, 'גם בהפסד');
  eq(rem([buy('2026-12-14', 100, 100), buy('2026-12-14', 100, 100.05), sell('2026-12-14', 100, 105)]).remaining.sure, true, 'הפרש מתחת ל-0.1%: אין מה לסמן');
  eq(JSON.stringify(a.remaining), JSON.stringify(b.remaining), 'והטווח לא תלוי בסדר השורות');
  const mixed = rem([buy('2026-12-14', 10, 100), buy('2026-12-14', 10, 110), sell('2026-12-14', 5, 105)]).remaining;
  eq(`${mixed.min}|${mixed.max}`, '1550|1600', 'נשאר יותר מקנייה אחת: 10 בטוחות מכל צד ו-5 מהשנייה');
  eq(rem([buy('2026-12-14', 10, 100), buy('2026-12-15', 10, 110), sell('2026-12-15', 12, 105)]).remaining.sure, true, 'קנייה אחת ביום: אין ספק');
  eq(rem([...day, buy('2026-12-15', 3, 120)]).remaining.max, 880 + 360, 'קניות מאוחרות נשארות במלואן');
  const at = (r, time) => ({ ...r, Portfolio: K, _src: { time } }), timed = rem([at(day[1], '15:40:00'), at(day[2], '16:00:00'), at(day[0], '15:31:00')]);
  eq(`${timed.remaining.min}|${timed.remaining.max}|${timed.remaining.sure}`, '880|880|true', 'יש שעה (IBKR): נשארה הקנייה המאוחרת, גם כשהשורות מעורבבות');
  near(timed.trade.pnl, a.trade.pnl, 'ואותו רווח');
  const half = rem([at(buy('2026-12-14', 10, 110), '10:00:00'), at(buy('2026-12-14', 10, 100), ''), at(sell('2026-12-14', 10, 105), '16:00:00')]).remaining;
  eq(`${half.min}|${half.max}`, '1000|1100', 'קנייה אחת בלי שעה: הסדר לא ידוע');
  eq(rem([buy('2026-12-14', 10, 90), buy('2026-12-14', 10, 100), { ...buy('2026-12-14', 10, 110), ExecutionRate: 0, TotalFX: -1100 }, sell('2026-12-14', 10, 105)]).remaining.max, 2100, 'קנייה בלי מחיר ביצוע: לפי הסכום ששולם');
}

section('יומן: מה חסר');
{
  const full = ev('2026-12-14', { kind: 'buy', why: 'סיבה', stop: { state: 'none' }, levels: [{ price: 90, type: 'support' }], images: ['img_a'] }), list = [buy('2026-12-14', 10, 100)];
  const m = (l, e, o) => run(l, e, { ...px(120), ...o }).trades[0];
  eq(fields(m(list, [])), 'why,level,stop,image', 'מסחר אקטיבי: ארבעת השדות');
  eq(fields(m(list, [full])), '', 'תועד במלואו. "בלי סטופ" בכוונה נחשב רישום');
  eq(fields(m(list, [stop('2026-12-15', 95, { why: 'העליתי' })])), 'why,level,image', 'סיבה להזזת סטופ אינה סיבת כניסה');
  eq(fields(m([buy('2026-12-10', 10, 100)], [])), '', 'טרייד שנפתח לפני 11.12 לא מסומן');
  eq(fields(m([buy('2026-12-11', 10, 100)], [])), 'why,level,stop,image', 'ומ-11.12 כן');
  const long = m([buy('2026-01-05', 10, 100), buy('2026-12-14', 1, 100), buy('2026-12-16', 1, 100)], [ev('2026-12-14', { kind: 'buy', why: 'קנייה חודשית' })], { map: { ZS: 'long' } });
  eq(JSON.stringify(long.missing), '[{"field":"why","date":"2026-12-16"}]', 'החזקה ארוכה: רק סיבה, לכל יום קנייה');
}

section('יומן: עסקה שנראתה ואינה בקובץ');
{
  const c = (date, claim, o) => ev(date, { kind: 'sell', accounts: [], claim: { side: 'sell', ...claim }, ...o }), list = [buy('2026-12-14', 20, 100), buy('2026-12-14', 5, 100, { Portfolio: D })];
  const go = (extra, e) => run([...list, ...extra], [e], px(100)), st = J => `${J.claims[0].status}|${J.claims[0].waitingFor.join()}`;
  const e = c('2026-12-16', { qty: 12, price: 110 }), J = go([], e), clean = go([], ev('2026-12-16', { why: 'x' }));
  eq(st(J), `waiting|${Y},${D}`, 'מחכה לקובץ, ואומר של מי');
  near(J.trades[0].trade.pnl, clean.trades[0].trade.pnl, 'לא נכנסת לרווח'); eq(J.trades.map(t => t.trade.actions.length).join(), '1,1', 'ולא לפעולות');
  eq(J.loose[0].reason, 'noAccount', 'בלי תיק: לא משויכת');
  eq(st(go([sell('2026-12-16', 12, 110.4)], e)), 'matched|', 'נמצאה בקובץ');
  eq(st(go([sell('2026-12-16', 7, 110), sell('2026-12-16', 5, 110.2), sell('2026-12-16', 3, 110)], e)), 'matched|', 'גם כשההוראה התפצלה לכמה שורות');
  const other = [buy('2026-12-21', 1, 100, { Symbol: 'QQQQ' }), buy('2026-12-21', 1, 100, { Symbol: 'QQQQ', Portfolio: D })];
  eq(st(go(other, e)), 'unmatched|', 'שני הקבצים מכסים את היום ואין עסקה: לא מתיישב');
  eq(st(go([other[0]], e)), `waiting|${D}`, 'רק אחד הגיע');
  eq(st(go([...other, sell('2026-12-16', 12, 130)], e)), 'unmatched|', 'אותה כמות במחיר רחוק אינה אותה עסקה');
  eq(st(go(Array.from({ length: 16 }, () => sell('2026-12-16', 1, 110)), c('2026-12-16', { qty: 15, price: 110 }))), 'matched|', 'גם כשהברוקר פיצל להרבה שורות');
  const two = run([...list, ...other, sell('2026-12-16', 5, 110)], [c('2026-12-16', { qty: 5 }), c('2026-12-16', { qty: 5 })], px(100));
  eq(two.claims.map(x => x.status).join(), 'matched,unmatched', 'שורה אחת מאשרת עסקה אחת, לא שתיים');
  eq(run(list, [e], { ...px(100), coveredTo: { [Y]: '2026-12-16', [D]: '2026-12-16' } }).claims[0].status, 'unmatched', 'סוף התקופה של הקובץ כלול');
  const moved = R([...list, { ...T({ Date: '2026-12-16', Type: 'העברת ניירות', Qty: 12, ExecutionRate: 108, Portfolio: K, Commission: 0, _id: 'm' }), _src: { from: Y } }, sell('2026-12-16', 12, 110, { Portfolio: K })]);
  eq(journalTrades({ rows: resolveTransfers(moved).rows, rawRows: moved, entries: [e] }).claims[0].portfolio, K, 'הועברו ונמכרו באותו יום');
  eq(st(go([other[0]], c('2026-12-16', { qty: 12 }, { accounts: [Y] }))), 'unmatched|', 'עם תיק: רק התיק שלו קובע');
}

section('יומן: תיקון נשאר לצד המקור');
{
  const a = stop('2026-12-14', 95), f1 = stop('2026-12-14', 94, { kind: 'fix', of: a.id }), f2 = stop('2026-12-14', 93, { kind: 'fix', of: f1.id }), list = [buy('2026-12-14', 10, 100)];
  const [e, ...rest] = currentEvents([f2, a, f1]);
  eq(`${rest.length}|${e.id}|${e.kind}|${e.stop.price}|${e.original.stop.price}`, `0|${a.id}|stop|93|95`, 'הנוסח האחרון, גם כתיקון של תיקון, והמקור גלוי');
  near(run(list, [a, f1, f2], px(100)).trades[0].risk.amount, 70, 'הסיכון לפי התיקון');
  eq(currentEvents([a, { ...f1, voided: true }])[0].stop.price, 95, 'תיקון שבוטל לא חל');
  eq(currentEvents([a, { ...f1, voided: true }, f2])[0].stop.price, 93, 'אבל תיקון שבא אחריו כן');
  eq(currentEvents([{ ...a, voided: true }, f1]).length, 0, 'המקור בוטל: גם התיקון');
  eq(currentEvents([a, f1, { ...f2, createdAt: null }])[0].stop.price, 93, 'תיקון שעוד לא חזר מהשרת הוא האחרון');
  eq(currentEvents([{ symbol: 'ZS', date: '2026-12-14', kind: 'thesis', text: 'x' }]).length, 0, 'תזה ישנה אינה אירוע');
  eq(daysLate({ date: '2026-12-14', createdAt: new Date(2026, 11, 17, 1).getTime() }), 3, 'נכתב באיחור של שלושה ימים');
  eq(daysLate({ date: '2026-12-14' }), null, 'אין זמן כתיבה: לא ידוע');
}

section('יומן: בדיקת קלט');
{
  const base = { kind: 'buy', symbol: 'zs', accounts: [Y], date: '2026-12-14', why: 'סיבה' }, p = o => normalizeEvent({ ...base, ...o }).problems.length;
  const { event, problems } = normalizeEvent({ ...base, stop: { state: 'set', price: '1,095.5' }, levels: [{ price: '90', type: 'support', role: 'entry' }] });
  eq(`${problems.length}|${event.symbol}|${event.stop.price}|${event.levels[0].price}|${event.v}`, '0|ZS|1095.5|90|2', 'קלט מהטופס');
  ok(!('stop' in normalizeEvent(base).event) && !JSON.stringify(event).includes('null') && Object.values(event).every(v => v !== undefined), 'שדה שלא מולא לא נכתב');
  [[{ kind: 'x' }, 'סוג'], [{ date: '2026-02-30' }, 'תאריך שלא קיים'], [{ date: '2026-13-01' }, 'חודש שלא קיים'], [{ accounts: [] }, 'בלי תיק'], [{ stop: { state: 'set' } }, 'סטופ בלי מחיר'], [{ stop: { state: 'none', price: 5 } }, 'בלי סטופ עם מחיר'],
    [{ stop: { state: 'set', price: '12x' } }, 'מחיר משובש'], [{ levels: [{ price: 5, type: 'x' }] }, 'סוג רמה'], [{ kind: 'fix' }, 'תיקון בלי מקור'], [{ images: ['javascript:x'] }, 'קישור לא תקין'], [{ why: '' }, 'אירוע ריק'], [{ claim: { side: 'sell', qty: 0 } }, 'כמות 0']]
    .forEach(([o, t]) => eq(p(o), 1, `נדחה: ${t}`));
  eq(p({ accounts: [], claim: { side: 'sell', qty: 3 } }), 0, 'עסקה שנראתה מותרת בלי תיק');
}

section('יומן: אירועי מסחר לא נכנסים לתזה וללקחים');
{
  const mix = [{ id: 't', symbol: 'ZS', date: '2026-12-01', kind: 'thesis', text: 'תזה' }, ev('2026-12-14', { kind: 'note', why: 'x' }), ev('2026-12-14', { symbol: 'ONLY', why: 'x' })];
  eq(entriesFor('ZS', mix).map(e => e.id).join(), 't', 'רק הרשומה הישנה');
  eq(currentThesis('ZS', mix).id, 't', 'והתזה הנוכחית');
  eq(symbolsIndex(mix, [], []).map(s => `${s.symbol}:${s.notes}`).join(), 'ZS:1', 'ולא נספרים ברשימת הניירות');
}

section('יומן: הקטנת תמונה');
{
  eq(JSON.stringify([fitSize(4000, 1000, 2000), fitSize(800, 600, 2000)]), '[{"w":2000,"h":500},{"w":800,"h":600}]', 'מקטינים ביחס המקורי, ולא מגדילים');
  const enc = perPx => async (w, h, q) => ({ type: 'image/jpeg', size: Math.round(w * h * q * perPx) }), small = await shrinkWith(4000, 3000, enc(0.1)), big = await shrinkWith(4000, 3000, enc(0.9));
  eq(`${small.w}|${big.w}`, '2000|1200', 'יורדים שלב רק כשצריך'); ok(big.blob.size <= MAX_IMAGE_BYTES, 'ומתחת למגבלה');
  const fails = f => f.then(() => false, () => true);
  ok(await fails(shrinkWith(4000, 3000, enc(9))), 'גדולה מדי גם בסוף: נדחית'); ok(await fails(shrinkWith(10, 10, async () => ({ type: 'image/png', size: 5 }))), 'דפדפן שהחזיר סוג אחר: נדחית');
}

section('יומן: ללא תיעוד — ליבה, נייר שסומן, טרייד שסומן');
{
  const sym = (s, o) => ({ Symbol: s, Name: `${s} US`, ...o });
  const rows = [buy('2026-12-14', 2, 100, sym('QQQ')), buy('2026-12-14', 2, 50, sym('IBIT')), buy('2026-12-14', 10, 100), sell('2026-12-16', 10, 110), buy('2026-12-18', 10, 105)];
  const of = (o = {}) => run(rows, [], { ...px(110), ...o }).trades;
  const line = list => list.map(t => `${t.symbol}:${t.skip || '-'}:${t.missing.length ? 'חסר' : 'מלא'}`).join();
  eq(line(of()), 'IBIT:ticker:מלא,QQQ:core:מלא,ZS:-:חסר,ZS:-:חסר', 'ליבה ומה שסומן מראש לא מבקשים תיעוד');
  const skipDoc = (what, t, saved) => ({ settings: { skip: withSkip(saved, what, t) } });
  const zs = { symbol: 'ZS', accounts: [Y, K], start: '2026-12-14', end: '2026-12-16', open: false };
  eq(line(of(skipDoc('trade', zs))).split(',').slice(2).join(), 'ZS:trade:מלא,ZS:-:חסר', 'סימון טרייד נוגע רק בו');
  eq(line(of(skipDoc('ticker', zs))).split(',').slice(2).join(), 'ZS:ticker:מלא,ZS:ticker:מלא', 'סימון נייר נוגע בכל הטריידים');
  const back = skipDoc('back', { ...zs, symbol: 'IBIT', skip: 'ticker' });
  eq(line(of(back)).split(',')[0], 'IBIT:-:חסר', 'אפשר להחזיר לתיעוד גם ברירת מחדל');
  const one = withSkip(null, 'trade', zs);
  eq(line(of({ settings: { skip: withSkip(one, 'back', { ...zs, skip: 'trade' }) } })).split(',').slice(2).join(), 'ZS:-:חסר,ZS:-:חסר', 'והחזרה של טרייד אחד');
  eq(line(of({ map: { ZS: 'core' } })).split(',').slice(2).join(), 'ZS:core:מלא,ZS:core:מלא', 'נייר שהועבר לליבה');
  eq(of({ map: { ZS: 'core' } })[2].active, false, 'ויוצא מהמסחר האקטיבי');
}
