/* יומן המסחר — מה שהמסך מציג ומה שהטופס שומר. כל המספרים מומצאים (הריפו ציבורי). */
import { section, ok, eq } from './lib.mjs';
import { journalTrades } from '../js/engines/journalTrades.js';
import { journalView, pick, journalTotals, formEvents, formTabs, analysisLog, removal, linkEvents, moveEvent, readProposals, proposalId, attachProposals, acceptEvents, pictureKey, withPicture, actionRows, entryFacts } from '../js/engines/journalView.js';
import { Classifier } from '../js/engines/classifier.js';
import { readdirSync } from 'node:fs';

const Y = 'איביאי-יועד', K = 'IBKR-יועד', D = 'איביאי-דר', FROM = '2026-12-11';
const T = o => ({ Portfolio: Y, Currency: '$', Fees: 0, TotalILS: 0, TotalFX: 0, EstimatedTax: 0, Commission: 5, Name: 'ZS US', Symbol: 'ZS', ...o });
const buy = (Date, Qty, ExecutionRate, o) => T({ Date, Type: 'קניה חול מטח', Qty, ExecutionRate, TotalFX: -Qty * ExecutionRate - 5, ...o });
const sell = (Date, Qty, ExecutionRate, o) => T({ Date, Type: 'מכירה חול מטח', Qty, ExecutionRate, TotalFX: Qty * ExecutionRate - 5, ...o });
import { lineAt, linePrice, lineValues, addLevel, covers, reconcile } from '../js/engines/levels.js';
const px = { ZS: { price: 110, asOf: '2026-12-24' } };
/* מסד קטן: save כותב, view קורא מחדש — כמו במסך */
function book(list, o = {}) {
  let n = 0;
  const entries = [], rows = Classifier.enrichAll(list);
  const view = (r = rows) => journalView(journalTrades({ rows: r, entries, prices: px, ...o }), { rows: r, prices: px, from: FROM, ...o });
  const put = events => events.forEach(e => entries.push({ ...e, id: `x${++n}`, createdAt: n }));
  return { entries, view, put, save: (t, mode, f) => { const r = formEvents(t, mode, f, entries); if (!r.problems.length) put(r.events); return r; } };
}
const F = o => ({ levels: [], images: [], ...o });

const offer = (B, rows, proposals, o = {}) => {
  const P = readProposals({ v: 1, proposals }, new Set(B.entries.map(e => e.id))), V = B.view(rows), good = P.filter(p => !p.problems.length && p.event.accounts.length);
  const tried = journalTrades({ rows, prices: px, ...o, entries: [...B.entries, ...good.map(p => ({ ...p.event, id: proposalId(p), createdAt: 1 }))] }).trades;
  return { rest: attachProposals(V.list, P, tried), t: V.list.find(x => !x.pending) };
};

section('מסך היומן: כניסה, השלמה ותיקון');
{
  const B = book([buy('2026-12-14', 10, 100)]);
  let t = B.view().list[0];
  eq(`${t.qty}|${t.avgBuy}|${t.pnl}|${t.missing.length}`, '10|100|95|4', 'השורה: כמות, מחיר, רווח אחרי עמלה, וארבעה חסרים');
  eq(B.save(t, 'in', F()).problems.length, 1, 'טופס ריק לא נשמר');
  B.save(t, 'in', F({ why: 'תיבה', stop: '95', stopDate: '2026-12-14' }));
  t = B.view().list[0];
  eq(`${B.entries.length}|${t.missing.join()}|${t.risk.amount}`, '2|level,image|50', 'שמירה חלקית: סיבה וסטופ, והסיכון 10 × 5');
  B.save(t, 'in', F({ why: 'תיבה', signal: 'פריצה', plan: 'להחזיק', levels: [{ type: 'support', role: 'stop', price: '96' }, { type: 'support', price: '' }], images: ['img_1'] }));
  t = B.view().list[0];
  eq(`${B.entries.length}|${B.entries[2].kind}|${t.missing.length}|${t.doc.signal}|${t.doc.plan}|${t.doc.levels.length}|${t.stops.length}`, '3|fix|0|פריצה|להחזיק|1|1', 'השלמה היא תיקון של אותה כניסה; שורת רמה ריקה לא נשמרת');
  eq(B.save(t, 'in', F({ why: 'תיבה', signal: 'פריצה', plan: 'להחזיק', levels: t.doc.entry.levels, images: ['img_1'] })).problems.length, 1, 'שמירה בלי שינוי לא כותבת');
  B.save(t, 'stop', F({ stop: '104', stopDate: '2026-12-20', stopWhy: 'תמיכה' })); B.save(t, 'note', F({ note: 'לבדוק', date: '2026-12-21' }));
  t = B.view().list[0];
  eq(`${t.stop.stop.price}|${t.risk.amount}|${t.doc.notes.length}|${t.doc.why}`, '104|50|1|תיבה', 'סטופ חדש לא משנה את הסיכון בכניסה, והערה לא דורסת סיבה');
  eq(B.save(t, 'stop', F({ stopDate: '2026-12-20', stopWhy: 'x' })).problems.join(), 'חסר מחיר הסטופ', 'שינוי סטופ בלי מחיר');
  const N = book([buy('2026-12-14', 10, 100)]); N.save(N.view().list[0], 'note', F({ note: 'הערה', date: '2026-12-15' }));
  eq(N.view().list[0].missing.includes('why'), true, 'הערה אינה סיבת כניסה');
}

section('מסך היומן: בלי סטופ, יציאה, וליבה');
{
  const B = book([buy('2026-12-14', 10, 100), sell('2026-12-16', 10, 90)]);
  let t = B.view().list[0];
  B.save(t, 'in', F({ noStop: true })); t = B.view().list[0];
  eq(`${t.risk.state}|${t.missing.includes('stop')}|${t.stop.stop.state}`, 'none|false|none', 'בלי סטופ בכוונה אינו חסר');
  B.save(t, 'out', F({ reason: 'הסטופ נתפס', byPlan: 'partial', outDate: t.end })); B.save(B.view().list[0], 'out', F({ reason: 'הסטופ נתפס', byPlan: 'no', lesson: 'מהר מדי', outDate: t.end }));
  t = B.view().list[0];
  eq(`${t.doc.exit.byPlan}|${t.doc.exit.lesson}|${t.events.length}`, 'no|מהר מדי|2', 'יציאה אחת, מתוקנת');
  const C = book([buy('2026-12-01', 1, 100), buy('2026-12-14', 1, 100), buy('2026-12-15', 1, 100)], { map: { ZS: 'long' } });
  t = C.view().list[0];
  eq(`${t.group}|${t.days.join()}|${pick(C.view().list, 'open').length}`, 'טווח ארוך|2026-12-14,2026-12-15|0', 'טווח ארוך: סיבה לכל קנייה מאז 11.12, ולא ברשימת הפתוחים');
  C.save(t, 'why', { days: { '2026-12-14': 'ירידה', '2026-12-15': '' } });
  eq(C.view().list[0].days.join(), '2026-12-15', 'נשמר רק מה שמולא');
}

section('מסך היומן: טרייד שנרשם לפני הקובץ, וחיבור');
{
  const old = [buy('2026-12-01', 1, 90), sell('2026-12-02', 1, 91)], B = book(old);
  const f = F({ symbol: 'zs', account: Y, date: '2026-12-14', qty: '10', px: '100', stop: '95', stopDate: '2026-12-14' });
  eq(formEvents(null, 'in', F({ symbol: 'ZS', account: Y, date: '2026-12-14' }), []).problems.length, 1, 'טרייד חדש בלי כלום');
  B.save(null, 'in', f);
  let t = B.view().list[0];
  eq(`${t.pending}|${t.qty}|${t.avgBuy}|${t.stop.stop.price}|${t.pnl}|${pick(B.view().list, 'open').length}|${journalTotals(B.view().list).open}`, 'true|10|100|95||1|0'.replace('||', '|null|'), 'מחכה לקובץ: מוצג, ולא נספר ברווח');
  B.save(t, 'in', F({ qty: '10', px: '100', why: 'פריצה' })); t = B.view().list[0];
  eq(`${t.doc.why}|${t.qty}|${t.events.length}`, 'פריצה|10|2', 'השלמה שומרת את הכמות והמחיר שנרשמו');
  const same = B.view(Classifier.enrichAll([...old, buy('2026-12-14', 10, 100)])).list.find(x => x.start === '2026-12-14');
  eq(`${same.doc.why}|${same.risk.amount}|${same.claims.length}`, 'פריצה|50|0', 'הקובץ הגיע, אותו יום: התיעוד כבר שם');
  const rows = Classifier.enrichAll([...old, buy('2026-12-15', 10, 100)]), V = B.view(rows);
  eq(`${V.offers.length}|${V.offers[0].entry}|${V.offers[0].events.length}|${V.list.find(x => x.start === '2026-12-15').risk.state}`, '1|2026-12-15|2|missing', 'הקנייה ביום אחר: הצעה אחת לכל הרישומים, ובלי חיבור לבד');
  B.put(linkEvents(V.offers[0], B.entries));
  t = B.view(rows).list.find(x => x.start === '2026-12-15');
  eq(`${t.risk.amount}|${t.doc.why}|${t.events[0].date}|${B.view(rows).offers.length}`, '50|פריצה|2026-12-14|0', 'אחרי הלחיצה: הסיכון והסיבה בטרייד, והתאריך המקורי נשאר');
  B.save(t, 'in', F({ why: 'פריצה של תיבה' }));
  t = B.view(rows).list.find(x => x.start === '2026-12-15');
  eq(`${t.doc.why}|${t.risk.state}|${t.doc.entry.links.length}`, 'פריצה של תיבה|known|1', 'תיקון אחרי חיבור לא מנתק');
}

section('מסך היומן: סטופ מוקדם, וסטופ לקנייה הבאה');
{
  const list = [buy('2026-12-14', 10, 100), sell('2026-12-16', 10, 110)], B = book(list), t = B.view().list[0];
  B.save(t, 'in', F({ stop: '95', stopDate: '2026-12-13' }));
  eq(B.view().list[0].risk.amount, 50, 'סטופ מהערב שלפני, שמולא מתוך הטרייד, מחובר אליו');
  B.save(t, 'stop', F({ stop: '104', stopDate: '2026-12-16', next: true }));
  let V = B.view();
  eq(`${V.list.find(x => !x.pending).stops.length}|${V.list.find(x => x.pending).stop.stop.price}`, '1|104', 'סטופ לקנייה הבאה לא נכנס לטרייד שנסגר באותו יום');
  const rows = Classifier.enrichAll([...list, buy('2026-12-18', 10, 108)]);
  V = B.view(rows); eq(`${V.offers.length}|${V.offers[0].entry}`, '1|2026-12-18', 'הקנייה הבאה הגיעה: מציעים');
  B.put(linkEvents(V.offers[0], B.entries)); eq(B.view(rows).list.find(x => x.start === '2026-12-18').risk.amount, 40, 'חובר: 10 × (108 − 104)');
  const G = book([buy('2026-12-14', 10, 100)]);
  G.put([{ v: 2, kind: 'stop', symbol: 'ZS', accounts: [Y, K], date: '2026-12-13', dateKind: 'exact', levels: [], why: '', images: [], source: 'manual', stop: { state: 'set', price: 95 }, links: [{ account: Y, entry: '2026-12-14' }] }]);
  eq(G.view().offers.length, 0, 'חיבור לאיביאי מכסה את IBKR של אותו בעלים');
}

section('מסך היומן: רישום שלא התחבר, פיצול, והצעות הסוכן');
{
  const B = book([buy('2026-12-14', 10, 100), sell('2026-12-16', 10, 110)]);
  B.put([{ v: 2, kind: 'sell', symbol: 'ZS', accounts: [Y], date: '2026-12-17', dateKind: 'exact', levels: [], why: '', images: [], source: 'manual', lesson: 'x' }]);
  const o = B.view().orphans[0];
  eq(`${B.view().orphans.length}|${o.near.end}`, '1|2026-12-16', 'יציאה שנרשמה יום מאוחר לא נעלמת');
  B.put([moveEvent(o.event, o.near.end, B.entries)]);
  eq(`${B.view().orphans.length}|${B.view().list[0].doc.exit.lesson}`, '0|x', 'ועוברת לטרייד בלחיצה');

  /* פיצול 2:1 אחרי הקנייה: 10 ב-100 הן 20 ב-50. ממלאים במחיר של היום, 45, ונשמר 90 */
  const S = book([buy('2026-12-14', 10, 100), T({ Date: '2026-12-18', Type: 'הטבה', Qty: 10, ExecutionRate: 0, Commission: 0, subCategory: 'SPLIT' })]);
  const rows = Classifier.enrichAll([buy('2026-12-14', 10, 100)]), sp = { splits: [{ symbol: 'ZS', date: '2026-12-18', ratio: 2 }] };
  const P = book([buy('2026-12-14', 10, 100)], sp); P.save(P.view().list[0], 'in', F({ stop: '45', stopDate: '2026-12-14', levels: [{ type: 'support', price: '46' }] }));
  eq(`${P.entries.find(e => e.stop).stop.price}|${P.entries.find(e => e.levels.length).levels[0].price}|${P.view().list[0].stop.stop.price}`, '90|92|45', 'נשמר במחיר של אותו יום, מוצג במחיר של היום');
  P.save(P.view().list[0], 'in', F({ why: 'x', levels: P.view().list[0].doc.entry.levels })); eq(P.view().list[0].doc.levels[0].price, 46, 'תיקון לא מתאים את הרמה פעמיים');
  ok(S && rows, '');

  const E = { v: 2, kind: 'stop', symbol: 'ZS', accounts: [Y], date: '2026-12-14', dateKind: 'seen', source: 'ibkr', stop: { state: 'set', price: 95 } }, json = { v: 1, proposals: [{ id: 'a', event: E, question: 'נתפס?' }, { id: 'a', event: E }, { id: 'b', event: { ...E, stop: { state: 'set', price: '' } }, unread: ['price'] }, { id: 'c', event: E }] };
  const R = readProposals(json, new Set([proposalId({ id: 'c' })]));
  eq(`${R.map(p => p.id).join()}|${R[0].problems.length}|${R[1].problems.length}|${R[0].question}`, 'a,b|0|1|נתפס?', 'כפולה ומה שכבר ביומן לא חוזרים; בלי מחיר אי אפשר לאשר');
  let bad = ''; try { readProposals({ foo: 1 }); } catch (e) { bad = e.message; } ok(bad, 'קובץ אחר נדחה');
}

section('מסך היומן: ממצאי הסקירה (25.12)');
{
  const old = [buy('2026-12-01', 1, 90), sell('2026-12-02', 1, 91)], mk = o => ({ v: 2, symbol: 'ZS', accounts: [Y], dateKind: 'exact', levels: [], why: '', images: [], source: 'manual', ...o });
  /* שתי קניות ביד: השלמה לא מנפחת את הכמות, והרישום ממשיך לחכות לקובץ */
  const A = book(old); A.put([mk({ kind: 'buy', date: '2026-12-14', claim: { side: 'buy', qty: 10, price: 100 } }), mk({ kind: 'buy', date: '2026-12-15', claim: { side: 'buy', qty: 5, price: 110 } })]);
  let t = A.view().list[0]; const c = t.doc.entry.claim;
  A.save(t, 'in', F({ qty: String(c.qty), px: String(c.price), why: 'x' })); A.save(A.view().list[0], 'note', F({ note: 'לבדוק', date: '2026-12-16' }));
  const V = A.view(); t = V.list[0];
  eq(`${t.qty}|${t.claims.length}|${t.doc.notes.length}|${V.orphans.length}`, '15|2|1|0', 'כמות 15, שתי עסקאות מחכות, וההערה נשארת עם הרישום');

  /* תכנון מלפני פיצול: השלמה לא מתאימה את הרמה פעמיים */
  const sp = { splits: [{ symbol: 'ZS', date: '2026-12-18', ratio: 2 }] }, S = book(old, sp);
  S.put([mk({ kind: 'buy', date: '2026-12-14', claim: { side: 'buy', qty: 1 }, levels: [{ type: 'support', price: 90 }] })]);
  t = S.view().list[0]; S.save(t, 'in', F({ why: 'x', levels: t.doc.entry.levels })); eq(`${t.doc.levels[0].price}|${S.view().list[0].doc.levels[0].price}`, '45|45', 'תכנון מלפני פיצול');

  /* ריקון של כניסה מבטל אותה; כמה לשוניות נשמרות יחד, והסטופ פעם אחת */
  const B = book([buy('2026-12-14', 10, 100)]); B.save(B.view().list[0], 'in', F({ why: 'טעות' }));
  let r = formEvents(B.view().list[0], 'in', F({ stop: '95', stopDate: '2026-12-14' }), B.entries);
  eq(`${r.voids.length}|${r.events.length}|${r.problems.length}`, '1|1|0', 'סיבה שנמחקה מתבטלת, והסטופ נשמר');
  const all = f => formTabs(B.view().list[0], ['in', 'mid'], F({ why: 'פריצה', midStop: '95', midDate: '2026-12-14', ...f }), B.entries, () => []);
  eq(all({}).events.map(e => e.kind).join(), 'fix,stop', 'כניסה ושינוי סטופ יחד');
  eq(formEvents(B.view().list[0], 'in', F({ why: 'y', stop: '95', stopDate: '2026-12-14', next: true }), B.entries).events.some(e => e.forNext), false, '"לקנייה הבאה" שייך רק לשינוי סטופ');

  /* אירוע של שני תיקים */
  const G = book(old); G.put([mk({ kind: 'stop', date: '2026-12-13', accounts: [Y, K], stop: { state: 'set', price: 95 } })]);
  const later = G.view(Classifier.enrichAll([...old, buy('2026-12-14', 10, 100)]));
  eq(`${G.view().list.filter(x => x.pending).length}|${later.offers.length}`, '1|1', 'שני תיקים של אותו בעלים: שורה אחת והצעה אחת');
  const H = book([buy('2026-12-14', 10, 100)]); H.put([mk({ kind: 'stop', date: '2026-12-14', accounts: [Y, D], stop: { state: 'set', price: 95 } })]);
  t = H.view().list.find(x => x.pending); r = removal(t.events, t.accounts, H.entries); H.put(r.events);
  eq(`${r.voids.length}|${H.view().list.length}|${H.view().list[0].risk.amount}`, '0|1|50', 'מחיקה אצל בעלים אחד לא מוחקת אצל השני');

  /* תמונה לבד ביציאה ובהערה: נמצאת, ואפשר להוריד אותה */
  const P = book([buy('2026-12-14', 10, 100), sell('2026-12-16', 10, 110)]);
  P.save(P.view().list[0], 'out', F({ outDate: '2026-12-16', images: ['img_a'] })); P.save(P.view().list[0], 'note', F({ images: ['img_b'] }));
  t = P.view().list[0]; eq(`${t.doc.exit.images}|${t.doc.notes.length}`, 'img_a|1', 'תמונה בלי טקסט');
  const Q = readProposals({ v: 1, proposals: [{ id: 'n', event: { v: 2, kind: 'stop', symbol: 'ZS', date: '2026-12-14', source: 'photo', stop: { state: 'set', price: 95 } } }] })[0];
  eq(`${Q.problems.length}|${Q.event.accounts.length}`, '0|0', 'סטופ בלי תיק: התיק נבחר בלחיצה');
}

section('מסך היומן: הצעות מהצילומים בתוך הטרייד');
{
  const E = o => ({ v: 2, symbol: 'ZS', accounts: [Y], dateKind: 'seen', source: 'photo', levels: [], ...o }), stop = (id, date, price) => ({ id, event: E({ kind: 'stop', date, stop: { state: 'set', price } }) });
  const lv = (price, type = 'resistance', role = 'entry') => ({ price, type, role });
  /* כמו loadJournal: ההצעות נכנסות למנוע כאילו נרשמו */
  const put = (B, R) => R.events.forEach((e, i) => B.entries.push({ ...e, id: R.ids[i], createdAt: 1000 + B.entries.length }));
  const rows = Classifier.enrichAll([buy('2026-12-14', 10, 100)]), B = book([buy('2026-12-14', 10, 100)]);
  const list = [stop('s1', '2026-12-14', 95), stop('s2', '2026-12-16', 98), { id: 'l1', event: E({ kind: 'buy', date: '2026-12-14', levels: [lv(99), lv(120, 'resistance', 'target')] }) }, { id: 'l2', event: E({ kind: 'buy', date: '2026-12-14', levels: [lv(94, 'support', 'stop')] }) },
    stop('early', '2026-11-01', 80), { id: 'who', event: { ...E({ kind: 'stop', date: '2026-12-14', stop: { state: 'set', price: 95 } }), accounts: [] } }];
  let { t, rest } = offer(B, rows, list);
  eq(`${t.suggest.map(s => s.id)}|${rest.map(p => p.id)}|${t.stops.length}`, 'l1,l2,s1,s2|early,who|0', 'כל הצעה בטרייד שלה; בלי טרייד או תיק נשארת למעלה; שום דבר לא נספר לפני אישור');
  t.suggest.find(s => s.id === 's2').draft.stop = '99'; t.suggest.find(s => s.id === 'l1').draft.levels[1].price = '';
  const R = acceptEvents(t.suggest, t, B.entries); put(B, R);
  ({ t } = offer(B, rows, list));
  eq(`${R.ids.length}|${R.folded}|${t.stops.map(e => e.stop.price)}|${t.doc.levels.map(l => l.price)}|${t.events.filter(e => e.kind === 'buy').length}|${t.risk.amount}`, '3|l2|95,99|99,94|1|50', 'אישור של כולם: שני סטופים (אחד תוקן), כניסה אחת עם שתי הרמות, ורמה שהורדה לא נשמרה');
  eq(t.suggest.length, 0, 'מה שאושר לא מוצע שוב, גם הצעה שנבלעה באחרת');

  /* יש כבר כניסה עם סיבה: הרמה נוספת אליה, בתיקון */
  const C = book([buy('2026-12-14', 10, 100)]); C.save(C.view().list[0], 'in', F({ why: 'פריצה', stop: '95', stopDate: '2026-12-14' }));
  ({ t } = offer(C, rows, list)); eq(t.suggest.map(s => s.id).join(), 'l1,l2,s2', 'סטופ שכבר נרשם ביד לא מוצע');
  put(C, acceptEvents([t.suggest[0]], t, C.entries)); t = C.view().list[0];
  eq(`${t.doc.why}|${t.doc.levels.length}|${C.entries.at(-1).kind}`, 'פריצה|2|fix', 'הסיבה שנכתבה נשארת');
  t.suggest = []; eq(acceptEvents([{ ...stop('x', '2026-12-14', 95), event: readProposals({ v: 1, proposals: [stop('x', '2026-12-14', 95)] })[0].event, shown: { stop: { state: 'set', price: 95 }, levels: [] }, draft: { stop: '', levels: [] } }], t, C.entries).problems.length, 1, 'מחיר שרוקן לא מאושר');

  /* פיצול 2:1 אחרי הקנייה: מוצג 47.5, ותיקון ל-48 נשמר כ-96 */
  const sp = { splits: [{ symbol: 'ZS', date: '2026-12-18', ratio: 2 }] }, S = book([buy('2026-12-14', 10, 100)], sp);
  ({ t } = offer(S, rows, [stop('s1', '2026-12-14', 95)], sp)); const s = t.suggest[0], shown = s.draft.stop; s.draft.stop = '48';
  eq(`${shown}|${acceptEvents([s], t, S.entries).events[0].stop.price}`, '47.5|96', 'הצעה מלפני פיצול');

  /* פרטי כניסה עם סטופ, מיום מאוחר יותר: הסטופ נשאר ביום שלו והסיכון הראשון לא מומצא */
  const G = book([buy('2026-12-14', 10, 100)]); G.save(G.view().list[0], 'in', F({ why: 'פריצה' }));
  ({ t } = offer(G, rows, [{ id: 'mix', event: E({ kind: 'buy', date: '2026-12-20', levels: [lv(99)], stop: { state: 'set', price: 98 }, planProfit: 'לממש' }) }]));
  put(G, acceptEvents(t.suggest, t, G.entries)); t = G.view().list[0];
  eq(`${t.stops.map(e => e.date + '=' + e.stop.price)}|${t.doc.entry.date}|${t.doc.entry.stop || ''}|${t.doc.plan}|${t.doc.levels.length}`, '2026-12-20=98|2026-12-14||לממש|1', 'סטופ של פרטי כניסה הוא אירוע משלו');

  /* הצעה לשני בעלים: מופיעה בשני הטריידים, והתיק שהכניסה לא שלו מקבל אירוע משלו */
  const D2 = 'איביאי-דר', raw2 = [buy('2026-12-14', 10, 100), { ...buy('2026-12-14', 5, 100), Portfolio: D2 }], H = book(raw2);
  H.save(H.view().list.find(x => x.accounts.includes(Y)), 'in', F({ why: 'שלי' }));
  const P2 = readProposals({ v: 1, proposals: [{ id: 'two', event: { ...E({ kind: 'buy', date: '2026-12-14', levels: [lv(99)] }), accounts: [Y, D2] } }] }), L2 = H.view().list;
  attachProposals(L2, P2, journalTrades({ rows: Classifier.enrichAll(raw2), prices: px, entries: [...H.entries, { ...P2[0].event, id: 'ja-two', createdAt: 1 }] }).trades);
  const mine = L2.find(x => x.accounts.includes(Y)); eq(L2.map(x => x.suggest.length).join(), '1,1', 'הצעה לשני בעלים מופיעה בשני הטריידים');
  put(H, acceptEvents(mine.suggest, mine, H.entries));
  eq(H.view().list.map(x => x.doc.levels.length).join(), '1,1', 'ואחרי אישור הרמה רשומה בשניהם');
  eq(pick([{ missing: [], suggest: [{}] }], 'missing').length, 1, 'טרייד שלא חסר לו כלום ויש לו הצעה נשאר נגיש');

  /* צילום שמצורף להצעה: נשמר בנפרד, וההצעה מחזיקה רק מזהה. באישור הוא נכנס לכניסה */
  const shot = { id: 'pic', picture: 'data:image/jpeg;base64,QUJDRA==', event: E({ kind: 'buy', date: '2026-12-14', levels: [lv(99)] }) }, kept = withPicture(shot, 'img_abc123');
  eq(`${'picture' in kept}|${kept.event.images}|${!!kept.pictureKey}|${pictureKey({ picture: 'data:text/html;base64,QUJD' })}`, 'false|img_abc123|true|null', 'במסד נשמר מזהה, ורק תמונה מתקבלת');
  const Q = book([buy('2026-12-14', 10, 100)]); Q.save(Q.view().list[0], 'in', F({ why: 'פריצה' }));
  ({ t } = offer(Q, rows, [kept])); const without = JSON.parse(JSON.stringify(t.suggest)); without[0].draft.images = [];
  eq(acceptEvents(without, t, Q.entries).events[0].images.length, 0, 'אפשר לאשר את הרמה בלי הצילום');
  put(Q, acceptEvents(t.suggest, t, Q.entries));
  eq(`${Q.view().list[0].doc.images}|${Q.view().list[0].missing}`, 'img_abc123|stop', 'הצילום בטרייד, והטרייד כבר לא חסר תמונה');
}

section('מסך היומן: כל הפעולות, והערה על כל פעולה ועל כל רמה');
{
  const B = book([buy('2026-12-14', 10, 100), buy('2026-12-16', 5, 104), sell('2026-12-22', 4, 110)]), T = () => B.view().list[0], of = type => actionRows(T()).find(r => r.type === type);
  const stop = (date, price, o = {}) => B.save(T(), 'stop', F({ stop: String(price), stopDate: date, ...o }));
  stop('2026-12-14', 95); stop('2026-12-15', 95); stop('2026-12-17', 99); stop('2026-12-18', 97, { stopWhy: 'רווח לנשימה' }); B.save(T(), 'note', F({ note: 'לבדוק', date: '2026-12-21' }));
  eq(actionRows(T()).map(r => `${r.date.slice(8)}${r.type}`).join(' '), '14buy 14set 16add 17up 18down 21note 22part', 'הכול לפי סדר, וסטופ שנראה שוב באותו מחיר אינו עדכון');
  eq(`${of('set').seen}|${of('up').was}|${of('up').stop}|${of('part').held}`, '2026-12-15|95|99|11', 'מאיזה סטופ לאיזה, מתי נראה שוב, וכמה נשאר');

  B.save(T(), 'row', { row: of('up'), why: 'תמיכה חדשה' }); B.save(T(), 'row', { row: of('add'), why: 'התחזקות' }); B.save(T(), 'row', { row: of('part'), why: 'מימוש' });
  eq(`${of('up').why}|${of('up').stop}|${of('up').event.original.why}|${of('add').why}|${of('part').why}`, 'תמיכה חדשה|99||התחזקות|מימוש', 'הסבר על סטופ שמור, על הגדלה ועל מכירה; המקור נשאר');
  eq(`${T().doc.why}|${T().missing.includes('why')}`, '|true', 'למה הגדלתי אינו הסיבה לכניסה');
  B.save(T(), 'row', { row: of('buy'), why: 'פריצה' }); eq(`${T().doc.why}|${T().missing.includes('why')}|${of('buy').why}`, 'פריצה|false|פריצה', 'למה קניתי = סיבת הכניסה');
  eq(B.save(T(), 'row', { row: of('up'), why: 'תמיכה חדשה' }).problems.length, 1, 'בלי שינוי לא נכתב כלום');
  eq(formEvents(T(), 'row', { row: of('add'), why: '' }, B.entries).voids.length, 1, 'הערה שנמחקה כולה מבטלת את הרישום');

  B.save(T(), 'in', F({ why: 'פריצה', levels: [{ type: 'resistance', role: 'entry', price: '101', note: 'קו' }, { type: 'support', role: '', price: '94' }] }));
  B.save(T(), 'level', { level: T().doc.levels[0], note: 'שיאים יורדים' });
  eq(T().doc.levels.map(l => `${l.price}${l.note || ''}`).join(), '101שיאים יורדים,94', 'הערה על רמה שמורה, והרמה השנייה לא נגעה');

  /* פיצול 2:1 אחרי: ההערה לא משנה את המחיר שנשמר */
  const sp = { splits: [{ symbol: 'ZS', date: '2026-12-18', ratio: 2 }] }, S = book([buy('2026-12-14', 10, 100)], sp);
  S.save(S.view().list[0], 'in', F({ why: 'א', levels: [{ type: 'support', price: '45' }], stop: '44', stopDate: '2026-12-14' }));
  S.save(S.view().list[0], 'level', { level: S.view().list[0].doc.levels[0], note: 'ב' }); S.save(S.view().list[0], 'row', { row: actionRows(S.view().list[0]).find(r => r.type === 'set'), why: 'ג' });
  eq(`${S.entries.at(-2).levels[0].price}|${S.entries.at(-1).stop.price}|${S.view().list[0].stop.stop.price}`, '90|88|44', 'הערה אחרי פיצול שומרת את המחיר המקורי');
  eq(actionRows({ ...S.view().list[0], actions: [], pending: true }).length > 0, true, 'גם תכנון בלי עסקאות מוצג');

  /* ממצאי הסקירה: מה שנכתב על יום הגדלה, עסקה ביד באותו יום, ורמה על סטופ חוזר */
  const rows3 = [buy('2026-12-14', 10, 100), buy('2026-12-16', 5, 104)], G = book(rows3), g = () => G.view().list[0];
  G.save(g(), 'in', F({ why: 'פריצה' }));
  const p = readProposals({ v: 1, proposals: [{ id: 'add', event: { v: 2, kind: 'buy', symbol: 'ZS', accounts: [Y], date: '2026-12-16', source: 'photo', why: 'הגדלתי', signal: 'אחר' } }] })[0];
  const R = acceptEvents([{ ...p, shown: p.event, draft: { stop: null, levels: [] } }], g(), G.entries); R.events.forEach((e, i) => G.entries.push({ ...e, id: R.ids[i], createdAt: 50 }));
  eq(`${g().doc.why}|${actionRows(g()).find(r => r.type === 'add').why}|${g().doc.notes.length}`, 'פריצה|הגדלתי|1', 'הצעה על יום הגדלה לא נכנסת לסיבת הכניסה');
  G.entries.push({ v: 2, kind: 'buy', symbol: 'ZS', accounts: ['IBKR-יועד'], date: '2026-12-14', dateKind: 'exact', levels: [], images: [], why: '', source: 'manual', claim: { side: 'buy', qty: 7, price: 101 }, id: 'c1', createdAt: 60 });
  eq(actionRows(g()).filter(r => r.type === 'buy').map(r => `${r.qty}${r.claimed ? 'ביד' : ''}`).sort().join(), '10,7ביד', 'עסקה שנרשמה ביד ואינה בקובץ היא שורה משלה');
  [['2026-12-17', []], ['2026-12-18', [{ price: 90, type: 'support', note: 'תחתית' }]]].forEach(([date, levels], i) => G.entries.push({ v: 2, kind: 'stop', symbol: 'ZS', accounts: [Y], date, dateKind: 'seen', levels, images: [], why: '', source: 'photo', stop: { state: 'set', price: 95 }, id: `s${i}`, createdAt: 70 + i }));
  eq(actionRows(g()).filter(r => r.kind === 'stop').map(r => r.type).join(), 'set,keep', 'סטופ חוזר שנרשמה איתו רמה נשאר שורה');

  /* הסבר שמגיע אחרי שהסטופ כבר אושר: נוסף לאותו סטופ */
  const W = book([buy('2026-12-14', 10, 100)]); W.save(W.view().list[0], 'stop', F({ stop: '95', stopDate: '2026-12-15' }));
  const more = readProposals({ v: 1, proposals: [{ id: 'told', event: { v: 2, kind: 'stop', symbol: 'ZS', accounts: [Y], date: '2026-12-15', source: 'photo', stop: { state: 'set', price: 95 }, why: 'פספסתי בטרום מסחר' } }] }), WL = W.view().list;
  attachProposals(WL, more, journalTrades({ rows: Classifier.enrichAll([buy('2026-12-14', 10, 100)]), prices: px, entries: [...W.entries, { ...more[0].event, id: 'ja-told', createdAt: 90 }] }).trades);
  eq(`${WL[0].suggest.length}|${WL[0].suggest[0].draft.why}`, '1|פספסתי בטרום מסחר', 'ההסבר מוצע, ואפשר לערוך אותו');
  const WR = acceptEvents(WL[0].suggest, WL[0], W.entries); WR.events.forEach((e, i) => W.entries.push({ ...e, id: WR.ids[i], createdAt: 99 }));
  eq(`${W.view().list[0].stops.length}|${W.view().list[0].stops[0].why}`, '1|פספסתי בטרום מסחר', 'ואחרי אישור יש סטופ אחד, עם ההסבר');
}

section('קווים כמו ב-TradingView: קו משופע ואזור');
{
  const days = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-14', '2026-12-15'], line = [{ date: '2026-12-07', price: 120 }, { date: '2026-12-09', price: 116 }];
  eq([lineAt(line, days, '2026-12-11'), lineAt(line, days, '2026-12-14'), lineAt(line, days, '2026-12-04')].join(), '112,110,', 'הקו ישר לפי ימי מסחר: סוף שבוע הוא צעד אחד, ולפני הנקודה הראשונה אין קו');
  eq(lineAt(line, days.slice(2), '2026-12-14'), 110, 'נקודה מלפני המחירים שיש לנו: לפי ימי חול');
  const B = book([buy('2026-12-14', 10, 112)]), t = () => B.view().list[0], L = o => ({ type: 'resistance', role: 'entry', ...o });
  B.save(t(), 'in', F({ why: 'פריצה', levels: [L({ price: '111' }), L({ price: '105', role: '', note: 'שלי' }), { type: 'support', price: '101' }] }));
  const P = readProposals({ v: 1, proposals: [{ id: 'shape', event: { v: 2, kind: 'buy', symbol: 'ZS', accounts: [Y], date: '2026-12-14', source: 'photo', levels: [L({ price: 110, line, note: 'קו' }), { price: 105, to: 101, type: 'resistance', from: '2026-12-08' }] } }] }), list = B.view().list;
  attachProposals(list, P, journalTrades({ rows: Classifier.enrichAll([buy('2026-12-14', 10, 112)]), prices: px, entries: [...B.entries, { ...P[0].event, id: 'ja-shape', createdAt: 90 }] }).trades);
  eq(list[0].suggest.length, 1, 'קו שנרשם כמחיר בודד: הצורה מוצעת');
  const R = acceptEvents(list[0].suggest, list[0], B.entries); R.events.forEach((e, i) => B.entries.push({ ...e, id: R.ids[i], createdAt: 99 }));
  eq(t().doc.levels.map(l => [l.price, l.to || '', l.line ? 'קו' : '', l.note || ''].join('|')).join(' · '), '110||קו|קו · 105|101||שלי', 'המחיר הבודד הפך לקו, האזור החליף את שני הקצוות, וההערה שלי נשארה');
  eq(t().doc.levels[1].from, '2026-12-08', 'גם היום שממנו האזור מצויר');
  eq(B.save(t(), 'in', F({ why: 'פריצה', levels: t().doc.entry.levels.map(l => ({ ...l, price: String(l.price) })) })).problems.length, 1, 'שמירת הטופס בלי שינוי לא מאבדת את הקו');
  eq(B.save(t(), 'in', F({ why: 'פריצה', levels: [L({ price: '', line: [{ date: '', price: '' }, { date: '', price: '' }] })] })).problems.length > 0, true, 'קו בלי שתי נקודות לא נשמר');
  /* פיצול 2:1: גם הנקודות של הקו והקצה של האזור מותאמים, ונשמרים במחיר המקורי */
  const S = book([buy('2026-12-14', 10, 112)], { splits: [{ symbol: 'ZS', date: '2026-12-18', ratio: 2 }] }), st = () => S.view().list[0];
  S.save(st(), 'in', F({ why: 'א', levels: [L({ price: '55', line: line.map(p => ({ ...p, price: p.price / 2 })) }), { type: 'support', price: '50', to: '48' }] }));
  eq(`${S.entries.at(-1).levels[0].line[0].price}|${S.entries.at(-1).levels[1].to}|${st().doc.levels[0].line[1].price}|${st().doc.levels[1].to}`, '120|96|58|48', 'פיצול');
  B.save(t(), 'note', F({ note: 'מאוחרת', noteDate: '2026-12-15' }));
  eq(B.entries.at(-1).date, '2026-12-15', 'הערה נרשמת על היום שבחרתי');
  eq(B.save(t(), 'note', F({ note: 'א', noteDate: '2026-12-01' })).problems.join(), 'היום של ההערה צריך להיות בתוך הטרייד', 'הערה לפני הטרייד לא נעלמת בשקט');

  /* ממצאי הסקירה (26.12) */
  eq(lineAt(line, [], '2026-12-14'), 110, 'טרייד חדש בלי מחירים: לפי ימי חול');
  eq(linePrice(line, days, '2026-12-01'), 120, 'קו שמתחיל אחרי הכניסה: ערכו בנקודה הראשונה');
  eq(JSON.stringify([lineValues(line, days, '2026-12-11', ''), lineValues(line, days, '2026-12-01', '2026-12-14')]), '[{"entry":112,"last":108},{"entry":null,"last":110}]', 'לקו יש ערך לכל יום: בכניסה, ועכשיו או ביציאה');
  const S1 = { type: 'support', price: 101, role: 'stop', note: 'שלי' }, Z = L({ price: 105, to: 101 }), show = l => l.map(x => `${x.price}${x.to ? `-${x.to}` : ''}${x.line ? 'קו' : ''}${x.role ? `/${x.role}` : ''}${x.note ? `/${x.note}` : ''}`).join(' ');
  eq(show(addLevel([S1], Z)), '101/stop/שלי 105-101/entry', 'אזור לא מוחק רמה עם תפקיד או הערה');
  eq(show(addLevel([L({ price: 111, role: 'target' }), L({ price: 110 })], L({ price: 110, line }))), '111/target 110קו/entry', 'קו מחליף את המחיר שלו ולא רמה קרובה');
  eq([covers([Z], L({ price: 105, to: 95 })), covers([Z], L({ price: 105 })), addLevel([Z], L({ price: 105, to: 95 })).length].join(), 'false,true,2', 'אזור אחר הוא רמה אחרת');
  const typed = { type: 'support', price: '', line: [{ date: '2026-12-07', price: '9' }, { date: '', price: '' }] };
  eq(show(reconcile([{ ...L({ price: '105' }), note: 'חדש' }, { type: 'resistance', price: '111', role: 'entry' }, typed], [L({ price: 105 }), L({ price: 111 })], [Z, L({ price: 110, line })])), '105-101/entry/חדש 110קו/entry קו', 'אישור בתוך הטופס: הצורה נכנסת, וההערה והקו שבהקלדה נשארים');
  eq(show(reconcile([], [L({ price: 105 })], [Z])), '', 'רמה שהוסרה בטופס לא חוזרת');
  const bad = readProposals({ v: 1, proposals: [[null, null], { a: 1 }].map((x, i) => ({ id: `bad${i}`, event: { v: 2, kind: 'buy', symbol: 'ZS', accounts: [Y], date: '2026-12-14', source: 'photo', levels: [L({ price: 1, line: x })] } })) });
  eq(bad.map(x => x.problems.length).join(), '1,1', 'קו משובש פוסל רק את ההצעה שלו');
}

section('מסך היומן: פעולת הכניסה, בנפרד מהרמות ומהסטופ');
{
  const B = book([buy('2026-12-14', 10, 101), buy('2026-12-14', 10, 103)]), t = () => B.view().list[0];
  eq(entryFacts(t()).level, null, 'בלי רמות אין מול מה להשוות');
  B.save(t(), 'in', F({ how: 'בבדיקה חוזרת', howNote: 'אחרי שהנר נסגר', stop: '95', stopDate: '2026-12-14', levels: [{ type: 'resistance', price: '100' }, { type: 'average', price: '102' }, { type: 'resistance', role: 'target', price: '103' }] }));
  eq(`${t().doc.how}|${t().doc.howNote}|${t().doc.why}|${t().stop.stop.price}`, 'בבדיקה חוזרת|אחרי שהנר נסגר||95', 'נשמר בשדות משלו, לא בתוך "למה" ולא כרמה');
  const E = entryFacts(t());
  eq(`${E.price}|${E.qty}|${E.level.price}|${E.level.gap.toFixed(3)}`, '102|20|100|0.020', 'מחיר ממוצע של יום הכניסה, מול הרמה הקרובה; ממוצע נע ויעד לא נחשבים');
  B.save(t(), 'in', F({ why: 'פריצה', how: t().doc.how, howNote: t().doc.howNote, levels: t().doc.levels.map(l => ({ ...l, price: String(l.price) })) }));
  eq(`${t().doc.how}|${t().doc.howNote}|${t().doc.why}`, 'בבדיקה חוזרת|אחרי שהנר נסגר|פריצה', 'תיקון לא מוחק את פעולת הכניסה');
  eq(entryFacts({ ...t(), events: [], doc: { levels: [{ type: 'support', price: 101, to: 104 }] } }).level.gap, 0, 'בתוך אזור');
}

section('טופס 30.12: ניתוח טכני לפי תאריך, קו שהורד נשאר בתיעוד');
{
  const B = book([buy('2026-12-14', 10, 100)]), t = () => B.view().list[0];
  const rows = () => t().doc.levels.map(l => ({ ...l, price: String(l.price) })), save = (tab, f) => { const r = formTabs(t(), [tab], F(f), B.entries, () => []); if (!r.problems.length) B.put(r.events); return r; };
  save('ta', { levels: [{ type: 'resistance', price: '98', role: 'entry' }, { type: 'support', price: '90', role: 'stop' }, { type: 'support', price: '' }], taDate: '2026-12-14', taNote: 'פריצה' });
  eq(`${B.entries.length}|${B.entries[0].kind}|${t().doc.levels.map(l => l.price)}`, '1|note|98,90', 'הניתוח הראשון: עדכון אחד עם תאריך, שורה ריקה לא נשמרת');
  eq(save('ta', { levels: rows(), taDate: '2026-12-20' }).problems.length, 1, 'בלי שינוי לא נכתב כלום');
  save('ta', { levels: [rows()[0], { type: 'support', price: '93', role: 'stop' }], taDate: '2026-12-20' });
  eq(`${t().doc.levels.map(l => l.price)}|${B.entries[1].removed.map(l => l.price)}|${B.entries[0].levels.length}`, '98,93|90|2', 'מחיר שהשתנה: הקו הישן הורד ביום העדכון, ונשאר בעדכון המקורי');
  eq(analysisLog(t()).map(e => e.date).join(), '2026-12-20,2026-12-14', 'התיעוד מהחדש לישן');
  eq(save('ta', { levels: [rows()[0]], taDate: '2026-12-14' }).problems.length, 1, 'לא מורידים קו לפני שנרשם');
  const n = B.entries.length; save('ta', { levels: rows().map((l, i) => (i ? l : { ...l, note: 'שיאים יורדים' })), taDate: '2026-12-20' });
  eq(`${B.entries.length - n}|${B.entries.at(-1).kind}|${t().doc.levels[0].note}|${t().doc.levels.length}`, '1|fix|שיאים יורדים|2', 'הערה על קו מתקנת אותו במקומו, בלי עדכון חדש');
  eq(entryFacts(t()).level.price, 98, 'מול מה נכנסתי: הקווים של יום הכניסה (100 מול 98), לא מה שנוסף אחר כך');
}

section('טופס 30.12: סטופ בכניסה, ומחיר שנרשם ביד');
{
  const B = book([buy('2026-12-14', 10, 100)]), t = () => B.view().list[0];
  const save = f => { const s = t().stops.filter(e => e.date <= t().start).at(-1); const r = formTabs(t(), ['in'], F({ stopShown: s && s.stop.price ? String(s.stop.price) : '', stopOf: s && s.id, ...f }), B.entries, () => []); if (!r.problems.length) B.put(r.events); return r; };
  save({ why: 'x', stop: '95', stopDate: '2026-12-14' });
  eq(save({ why: 'x', stop: '95', stopDate: '2026-12-14' }).problems.length, 1, 'הסטופ שמוצג בשדה לא נרשם שוב');
  save({ why: 'x', stop: '96', stopDate: '2026-12-14' });
  eq(`${t().stops.map(e => e.stop.price)}|${t().risk.amount}`, '96|40', 'שינוי בשדה מתקן את אותו סטופ: 10 × 4');
  save({ why: 'x', noStop: true });
  eq(t().stops.map(e => e.stop.state).join(), 'none', '"בלי סטופ" מחליף את הסטופ הרשום, ולא נשארים שניים');
  const before = `${t().pnl}|${t().avgBuy}|${t().size.max}`;
  save({ why: 'x', noStop: true, entryPrice: '99.5', entryQty: '10' });
  eq(`${t().doc.entryPrice}|${t().doc.entryQty}|${t().pnl}|${t().avgBuy}|${t().size.max}`, `99.5|10|${before}`, 'מחיר שנרשם ביד הוא תיעוד בלבד');
  const r = formTabs(t(), ['in', 'ta'], F({ why: 'y', noStop: true, levels: [{ type: 'support', price: '90' }], taDate: '2026-12-14' }), B.entries, () => []); B.put(r.events);
  eq(`${t().doc.why}|${t().doc.entryPrice}|${t().doc.levels.length}`, 'y|99.5|1', 'כניסה וניתוח נשמרים יחד, ומה שלא בלשונית נשאר');
  eq(formEvents(t(), 'price', F({ entryPrice: '0' }), B.entries).problems.length, 1, 'מחיר 0 לא נשמר');
  const sp = { splits: [{ symbol: 'ZS', date: '2026-12-18', ratio: 2 }] }, S = book([buy('2026-12-14', 10, 100), sell('2026-12-22', 1, 60)], sp), s = () => S.view().list[0];
  S.save(s(), 'price', F({ entryPrice: '50', entryQty: '20' }));
  eq(`${S.entries[0].entryPrice}|${S.entries[0].entryQty}|${s().doc.entryPrice}|${s().doc.entryQty}`, '100|10|50|20', 'פיצול: נשמר במחיר ובכמות של אותו יום, מוצג של היום');
}

section('טופס 30.12: הצעה עם כל השדות, ניתנת לתיקון לפני האישור');
{
  const list = [buy('2026-12-14', 10, 100)], B = book(list), rows = Classifier.enrichAll(list);
  const event = { v: 2, kind: 'buy', symbol: 'ZS', accounts: [Y], date: '2026-12-14', source: 'photo', entryPrice: 101, entryQty: 10, entryHow: 'בזמן הפריצה', entryNote: 'מעל הקו', signal: 'פריצה', planProfit: 'להחזיק' };
  const { t } = offer(B, rows, [{ id: 'e1', from: 'photo', event }]), s = t.suggest[0];
  eq(`${s.draft.entryPrice}|${s.draft.entryHow}|${s.draft.signal}`, '101|בזמן הפריצה|פריצה', 'כל שדה מוצע לתיקון');
  Object.assign(s.draft, { entryPrice: '100.2', entryHow: 'בבדיקה חוזרת', planProfit: '' });
  const R = acceptEvents([s], t, B.entries), e = R.events[0];
  eq(`${R.problems.length}|${e.entryPrice}|${e.entryHow}|${e.signal}|${e.planProfit || ''}|${e.entryNote}`, '0|100.2|בבדיקה חוזרת|פריצה||מעל הקו', 'מאושר מה שתוקן, ומה שרוקן לא נשמר');
}

section('טופס 30.12: שתי לשוניות על אותו אירוע, כשהמסד מחזיר שדות בסדר אחר');
{
  const B = book([buy('2026-12-14', 10, 100)]), t = () => B.view().list[0];
  B.put([{ v: 2, kind: 'buy', symbol: 'ZS', accounts: [Y], date: '2026-12-14', dateKind: 'exact', source: 'manual', images: [], why: 'x', stop: { state: 'set', price: 95 }, levels: [{ price: 90, type: 'support' }] }]);
  const sorted = v => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sorted(v[k])])) : v);
  B.entries.splice(0, 1, sorted(B.entries[0]));
  const go = tabs => { const r = formTabs(t(), tabs, F({ why: 'x', stopOf: B.entries[0].id, stopShown: '95', stop: '96', stopDate: '2026-12-14', levels: [{ type: 'support', price: '90', note: 'הערה' }], taDate: '2026-12-14' }), B.entries, () => []); return r.events.map(e => `${e.stop && e.stop.price}|${e.levels[0].note || ''}`).join(); };
  eq(`${go(['in', 'ta'])} ${go(['ta', 'in'])}`, '96|הערה 96|הערה', 'שום לשונית לא מוחקת את השנייה');
  B.save(t(), 'price', F({ entryPrice: '99', entryQty: '10' })); B.save(t(), 'price', F({ entryPrice: '' }));
  eq(`${t().doc.entryPrice}|${t().doc.entryQty}`, 'null|10', 'מחיר שרוקן נמחק מהרישום, והכמות נשארת');
}
