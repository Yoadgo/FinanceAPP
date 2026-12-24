/* הלוואות: זיהוי מהעו"ש, הצעת תנאים, ולוח סילוקין מול הבנק. כל הסכומים
   כאן מומצאים. התשלומים נבנים בלולאה נפרדת, לא מהפונקציות של המנוע. */
import { section, ok, eq } from './lib.mjs';
import * as L from '../js/engines/loans.js';

const r2 = n => Math.round(n * 100) / 100;
/* נוסחת שפיצר שנכתבה כאן מחדש: מחפשים בחצייה את התשלום שמאפס את החוב */
function payFor(P, rate, n) {
  let lo = 0, hi = P * 2;
  for (let i = 0; i < 100; i++) { const x = (lo + hi) / 2; let b = P; for (let k = 0; k < n; k++) b = b * (1 + rate / 1200) - x; if (b > 0) lo = x; else hi = x; }
  return (lo + hi) / 2;
}
let seq = 0;
const row = (date, opCode, ref, amount, desc = '') => ({ id: `r${++seq}`, date, opCode, ref, amount, desc });
const near = (a, b, tol, msg) => ok(Math.abs(a - b) <= tol, `${msg} — קיבלתי ${a}, ציפיתי ${b}`);

section('הלוואות — ריבית קבועה');
const fixPay = r2(payFor(60000, 4.8, 60));
{
  const bank = [row('2026-01-05', '240', '31', 60000)];
  ['2026-02-05', '2026-03-05', '2026-04-05'].forEach(d => bank.push(row(d, '293', '31', -fixPay), row(d, '212', '9', fixPay)));
  const V = L.loansView(bank, null), l = V.loans[0];
  eq(V.loans.length, 1, 'הלוואה אחת');
  eq(`${l.status}|${l.terms.principal}|${l.terms.rate}|${l.terms.months}|${l.terms.rateType}`, 'proposed|60000|4.8|60|fixed', 'תנאים מתוך הסכום שהתקבל והתשלום');
  eq(l.viaSalary, true, 'זיכוי באותו סכום באותו חודש = מנוכה מהשכר');
  near(V.interestNow, l.balance * 0.004, 1e-9, 'הריבית בתוך התשלום הבא');
  const fresh = b => L.loansView(b.concat(row('2026-04-06', '240', '77', 9000)), null).loans.find(x => x.ref === '77').viaSalary;
  eq(`${fresh(bank)}|${fresh(bank.filter(r => r.opCode !== '212'))}`, 'true|false', 'הלוואה חדשה: כמו האחרות, עד התשלום הראשון');
  let b = 60000, i = 0; for (let k = 0; k < 3; k++) { const it = b * 0.004; i += it; b -= fixPay - it; }
  near(l.balance, b, 0.001, 'יתרה אחרי 3 תשלומים');
  near(l.interestPaid, i, 0.001, 'ריבית ששולמה');
  eq(`${l.left}|${l.end}`, '57|2031-01-05', 'כמה נשאר ומתי נגמר');
  eq(`${l.check.matched}/${l.check.total}`, '3/3', 'כל התשלומים תואמים');
  near(l.interestLeft + l.balance, 57 * l.payment, 0.01, 'קרן + ריבית שנשארו = 57 תשלומים');

  const s = L.simulate(l, { once: l.balance });
  eq(`${s.months}|${r2(s.interest)}`, '0|0', 'סילוק מלא: בלי תשלומים ובלי ריבית');
  near(L.simulate(l).saved, 0, 1e-6, 'בלי הקדמה אין חיסכון');
  const x = L.simulate(l, { monthly: 500 });
  let bb = l.balance, n = 0, it2 = 0; while (bb > 0.005) { const it = bb * 0.004; it2 += it; bb -= Math.min(bb, l.payment + 500 - it); n++; }
  eq(x.months, n, 'תוספת חודשית: מספר החודשים'); near(x.interest, it2, 0.01, 'תוספת חודשית: הריבית');

  /* שמירה נצמדת לשורה, גם כשנקלטים אחר כך חודשים ישנים */
  const saved = { items: { [l.id]: { ...l.terms, anchor: l.anchor, name: 'רכב' } } };
  const again = L.loansView([row('2025-12-05', '293', '99', -50), ...bank], saved).loans.find(q => q.id === l.id);
  eq(`${again.status}|${again.name}`, 'ok|רכב', 'הגדרה שמורה');
  const bad = L.loansView(bank, { items: { [l.id]: { ...l.terms, rate: 6, anchor: l.anchor } } }).loans[0];
  eq(bad.check.matched, 0, 'ריבית שגויה → אף תשלום לא תואם');
  const gap = L.loansView(bank, { items: { [l.id]: { ...l.terms, anchor: l.anchor, reported: { balance: r2(b) + 100, date: '2026-04-10' } } } }).loans[0];
  near(gap.reported.gap, 100, 0.02, 'פער מול היתרה של הבנק מוצג');
  const miss = L.loansView(bank.filter(r => r.date !== '2026-03-05'), saved).loans[0];
  eq(miss.check.missing, 1, 'תשלום שלא נמצא בעו"ש מסומן');
}

section('הלוואות — ריבית משתנה, והבנק מפצל את התשלום');
{
  /* 80,000 ל-48 תשלומים. 6% עד 10/03, ואז 5.75%. תשלום ב-1 בחודש, 30/360. */
  const p1 = r2(payFor(80000, 6, 48));
  let b = 80000; b -= p1 - b * 0.005;                              // תשלום 1.3
  const d = 10, i1 = b * 0.06 * d / 360, pr1 = (p1 - b * 0.005) * d / 30, b1 = b - pr1;
  let x = 0; for (let i = 0; i < 50; i++) { const end = b1 - (x - b1 * 0.0575 * (30 - d) / 360); x = payFor(end, 5.75, 46) * (30 - d) / 30; }
  const b2 = b1 - (r2(x) - b1 * 0.0575 * (30 - d) / 360), p3 = r2(payFor(b2, 5.75, 46));
  const bank = [
    row('2026-03-01', '293', '40', -p1), row('2026-03-01', '293', '40', -fixPay),
    row('2026-04-01', '293', '40', -fixPay), row('2026-04-01', '293', '40', -r2(x)),
    row('2026-04-01', '290', '888', -r2(pr1)), row('2026-04-01', '495', '60000', -r2(i1), 'ריבית על הלוואה 10/03 00600'),
    row('2026-05-01', '293', '40', -p3), row('2026-05-01', '293', '40', -fixPay),
  ];
  const V = L.loansView(bank, null);
  eq(V.loans.length, 2, 'שתי הלוואות עם אותה אסמכתא מופרדות לפי הסכום');
  const l = V.loans.find(q => q.status === 'proposed');
  eq(`${l.terms.principal}|${l.terms.rate}|${l.terms.months}|${l.terms.rateType}`, '80000|6|48|prime', 'הקרן מתוך הריבית שהבנק כתב');
  eq(l.rates.map(r => r.rate).join('→'), '6→5.75', 'השינוי בריבית זוהה');
  eq(`${l.check.matched}/${l.check.total}`, '3/3', 'גם החודש המפוצל תואם');
  const b3 = b2 - (p3 - b2 * 0.0575 / 12);
  near(l.balance, b3, 0.05, 'יתרה');
  eq(V.loans.find(q => q !== l).status, 'needs', 'תשלומים בלי סכום ובלי ריבית → חסרים פרטים, לא ניחוש');
  eq(V.unknownBalance, 1, 'והיתרה שלה לא ידועה, לא 0');
  near(L.rateShock(l, 0.5), payFor(l.balance, 6.25, 45) - payFor(l.balance, 5.75, 45), 0.001, 'עלייה של 0.5%');
}

section('הלוואות — בלי תשלומים, ידנית, ושיטות אחרות');
{
  const bank = [row('2026-01-05', '240', '31', 60000), row('2026-02-01', '1', '', -5)];
  const V = L.loansView(bank, null);
  eq(`${V.loans[0].status}|${V.balance}`, 'needs|60000', 'הלוואה חדשה: היתרה היא כל הסכום, והתנאים חסרים');
  const T = { principal: 12000, start: '2026-01-01', first: '2026-02-01', months: 12, rate: 6, rateType: 'fixed' };
  const one = method => L.loansView(bank, { items: { m1: { ...T, method } } }).loans.find(l => l.id === 'm1');
  near(one('equal').balance, 11000, 1e-9, 'קרן שווה: 1,000 לחודש');
  eq(one('equal').interestPaid, 60, 'קרן שווה: ריבית ראשונה');
  eq(`${one('bullet').balance}|${one('bullet').rows[11].pay}`, '12000|12060', 'ריבית בלבד: הקרן בתשלום האחרון');
  eq(L.loansView(bank, { items: { m1: { ...T, method: 'equal', hidden: true } } }).loans.length, 1, 'הלוואה שהוסרה לא מוצגת');
  near(L.byYear([one('spitzer')]).reduce((s, y) => s + y.principal, 0), 12000, 0.001, 'סך הקרן לפי שנים = הקרן');
  const S = L.balanceSeries(V.loans.concat(one('equal')), V.asOf);
  eq(`${S.past[S.past.length - 1].value}|${S.plan[S.plan.length - 1].value}`, '71000|60000', 'סדרה כוללת: הלוואה בלי פרטים נשארת קבועה');
  const sp = one('spitzer'), G = L.balanceLines([V.loans[0], one('equal'), sp, { ...sp, id: 'twin' }], V.asOf);
  eq(G.map(g => g.loans.length).join(), '1,1,2', 'קו לכל הלוואה, ושתי הלוואות זהות בקו אחד');
  const T2 = L.balanceSeries(G.flatMap(g => g.loans), V.asOf), end = g => g.plan[g.plan.length - 1];
  near(G.reduce((s, g) => s + g.loans.length * g.past[g.past.length - 1].value, 0), T2.past[T2.past.length - 1].value, 0.02, 'סכום הקווים = הקו הכולל');
  eq(`${end(G[0]).time}|${end(G[0]).value}`, `${end(T2).time}|60000`, 'הלוואה בלי פרטים נמשכת עד סוף הגרף');
  /* לוח סילוקין של הבנק: 28 ימים לפני החודש המלא הראשון, 1/365 ליום */
  const N = { principal: 24000, start: '2026-01-04', first: '2026-03-01', months: 24, rate: 6, rateType: 'fixed', method: 'spitzer' };
  const late = pays => L.walk(N, pays, '2026-03-05', { bankFrom: '2026-01-01' }).rows;
  const reg = L.annuity(24000, 6, 24), stub = 24000 * 0.06 * 28 / 365;
  const plan1 = L.loanState({ id: 'x', saved: N, pays: [], receipt: null }, { asOf: '2026-02-01', bankFrom: '2026-01-01' });
  near(plan1.rows[0].pay, reg + stub, 1e-9, 'התשלום הראשון כולל ריבית על הימים שלפני');
  near(plan1.rows[0].balance, 24000 - (reg - 120), 1e-9, 'והקרן יורדת כמו בחודש רגיל');
  near(plan1.payment, reg, 1e-9, 'ההחזר החודשי הוא התשלום הרגיל');
  near(L.simulate(plan1).saved, 0, 0.01, 'בלי הקדמה לא נחסכת ריבית');
  const paid = late([{ date: '2026-03-01', amount: r2(reg + stub), main: r2(reg + stub), part: 0, notes: [], rows: [] }])[0];
  eq(`${paid.match}|${r2(paid.balance)}`, `true|${r2(24000 - (reg - 120))}`, 'כשהבנק גובה אותו הוא תואם ללוח');
  const sep = late([{ date: '2026-03-01', amount: r2(reg), main: r2(reg), part: 0, notes: [], rows: [] }])[0];
  near(sep.interest, 120, 1e-9, 'נגבתה בנפרד: לא נוספת לתשלום');
  eq(L.addMonths('2026-01-31', 1), '2026-02-28', 'סוף חודש קצר');
}
