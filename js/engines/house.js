/* ================================================================
   HOUSE — רכישת הדירה: תחנות תשלום, כמה כבר שולם ומי מימן, עלויות
   נלוות, ומוכנות למשכנתה. טהור, נבדק ב-node.
   (יועד, 24.12.2026: ההלוואות משמשות לבית, "סוג של חסכון שדורש
   התייחסות". אושר לפי דוגמה חיה.)

   נשמר ב-settings/house. נתון אחד, מקום אחד:
     deal     — { price, signed: 'YYYY-MM-DD', permit: 'YYYY-MM', permitKnown,
                  buildMonths, exitMonths }
     stations.<id> — { label, amount, rule, months, date, mortgage }
                rule: 'date' = date · 'permit' = months אחרי ההיתר ·
                'delivery' = months לפני המסירה. date גובר על הכלל.
                mortgage: true = התחנה שבה נלקחת המשכנתה.
     costs.<id>    — { label, planned, final } final = הסכום בפועל, כשידוע
     links.<bankId> — מזהה תחנה או עלות: התנועה בעו"ש ששילמה אותה
     paid.<id>     — { target, date, amount, note }: שולם מחשבון אחר
     loansOff.<id> — הלוואה שלא שייכת לדירה
     mortgage — { amount, rate, years, rent, close: { <loanId>: true } }
   null בכל מקום = הוסר.

   נגזר ולא נשמר: תאריכי תחנות, מה שולם, היתרות. קרן וריבית רק מ-loans.js.

   מה נחשב מה: תשלום לקבלן = כסף שעבר מהנזיל לדירה. קרן בהחזר הלוואה =
   חיסכון לדירה. ריבית, מס, עורכי דין ויועץ = עלות. הריבית לא נכנסת
   להוצאות החודש: ההחזר נוכה מהשכר לפני העו"ש (מלכודת 31).
   ================================================================ */
import { chequeStates, isBounced } from './cheques.js';
import { addMonths } from './forecastView.js';
import { annuity } from './loans.js';

const r2 = v => Math.round(v * 100) / 100;
const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
const num = v => Number(v) || 0;
const entries = o => Object.entries(o || {}).filter(([, v]) => v);
export const HOUSE_CAT = 'קניית הבית';
export const MAX_SHARE = 0.4;   /* החזר מתוך הכנסה: מעל זה המשכנתה מתייקרת או נדחית */
export const MAX_LTV = 0.75;    /* מימון לדירה יחידה */

export const hasHouse = doc => !!(doc && doc.deal && num(doc.deal.price) > 0);

/* חודש של תחנה. null = אין היתר, ולכן אין תאריך */
function monthOf(s, deal) {
  if (s.date) return s.date.slice(0, 7);
  if (!deal.permit || s.rule === 'date') return null;
  return s.rule === 'permit' ? addMonths(deal.permit, num(s.months)) : addMonths(deal.permit, num(deal.buildMonths) - num(s.months));
}

/* view = loansView. today = 'YYYY-MM-DD'. */
export function houseView({ doc, bank: all, loans, today }) {
  if (!hasHouse(doc)) return null;
  const cheques = chequeStates(all), bank = all.filter(r => !isBounced(cheques, r.id));   // שיק שחזר לא שילם על כלום
  const deal = doc.deal, byId = new Map(bank.map(r => [r.id, r]));
  const pays = [
    ...entries(doc.links).filter(([id]) => byId.has(id)).map(([id, target]) => { const r = byId.get(id); return { id, target, date: r.date, amount: r2(-num(r.amount)), row: r }; }),
    ...entries(doc.paid).map(([id, p]) => ({ id, target: p.target, date: p.date || null, amount: num(p.amount), note: p.note || '', manual: true })),
  ].sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const part = (id, due) => { const mine = pays.filter(p => p.target === id), paid = r2(sum(mine, p => p.amount)), left = Math.max(0, r2(due - paid)); return { pays: mine, paid, left, status: left < 1 ? 'done' : paid > 0 ? 'part' : 'open' }; };
  const stations = entries(doc.stations).map(([id, s]) => ({ ...s, id, amount: num(s.amount), pct: (num(s.amount) / num(deal.price)) * 100, month: monthOf(s, deal), guess: !s.date && !deal.permitKnown, ...part(id, num(s.amount)) }))
    .sort((a, b) => (a.month || '9999').localeCompare(b.month || '9999') || a.id.localeCompare(b.id));
  const costs = entries(doc.costs).map(([id, c]) => { const due = c.final > 0 ? num(c.final) : Math.max(num(c.planned), sum(pays.filter(p => p.target === id), p => p.amount)); return { ...c, id, planned: num(c.planned), due, ...part(id, due) }; }).sort((a, b) => b.due - a.due);
  const known = new Set([...stations, ...costs].map(x => x.id)), used = pays.filter(p => known.has(p.target));
  const off = doc.loansOff || {}, mine = loans.loans.filter(l => !off[l.id]);
  const price = r2(sum(stations, s => s.paid)), extra = r2(sum(costs, c => c.paid)), paid = r2(price + extra), debt = r2(sum(mine, l => l.balance || 0));
  const total = r2(num(deal.price) + sum(costs, c => c.due));
  return {
    deal, stations, costs, loans: mine, today,
    delivery: deal.permit ? addMonths(deal.permit, num(deal.buildMonths)) : null,
    exit: deal.signed && deal.exitMonths ? addMonths(deal.signed.slice(0, 7), num(deal.exitMonths)) : null,
    /* own + debt = total תמיד. שלילי = ההלוואות עוד גדולות ממה ששולם */
    paid: { price, extra, total: paid, own: r2(paid - debt), debt, pct: total ? (paid / total) * 100 : 0 }, total,
    planned: r2(sum(costs, c => c.planned)), due: r2(sum(costs, c => c.due)),
    interest: { paid: r2(sum(mine, l => l.interestPaid || 0)), left: r2(sum(mine, l => l.interestLeft || 0)), now: r2(sum(mine, l => l.interestNow || 0)) },
    principalNow: r2(sum(mine, l => (l.interestNow === undefined ? 0 : (l.payment || 0) - l.interestNow))),
    next: stations.find(s => s.status !== 'done') || null, openCosts: costs.filter(c => c.status === 'part'),
    /* תנועות שסווגו "לקניית הבית" ועוד לא שויכו, ולהפך */
    unlinked: bank.filter(r => r.category === HOUSE_CAT && num(r.amount) < 0 && !known.has((doc.links || {})[r.id])),
    unsorted: used.filter(p => p.row && p.row.category !== HOUSE_CAT).map(p => p.row),
  };
}

/* ── המשכנתה, והסגירה של הלוואות באותו שלב ── H = houseView.
   open = הלוואות שעוד יש בהן יתרה בסוף חודש המשכנתה. need = ההכנסה
   שצריך כדי שהמשכנתה וההלוואות שנשארו יהיו עד 40% ממנה. */
export function mortgagePlan(H, doc) {
  const M = doc.mortgage || {}, amount = num(M.amount), st = H.stations.find(s => s.mortgage) || null;
  if (!amount || !st || !st.month) return null;
  const month = st.month, close = M.close || {}, years = num(M.years) || 30;
  const pay = num(M.rate) > 0 ? annuity(amount, num(M.rate), years * 12) : amount / (years * 12);
  const open = H.loans.filter(l => l.status !== 'needs').map(l => {
    const plan = (l.rows || []).filter(r => r.src === 'plan'), before = plan.filter(r => r.date.slice(0, 7) <= month), after = plan.filter(r => r.date.slice(0, 7) > month);
    return { id: l.id, loan: l, left: after.length ? r2(before.length ? before[before.length - 1].balance : l.balance) : 0, payment: after.length ? r2(after[0].pay - (after[0].extra || 0)) : 0, interest: r2(sum(after, r => r.interest)), close: !!close[l.id] };
  }).filter(x => x.left > 0.5).sort((a, b) => b.payment / b.left - a.payment / a.left);
  const shut = open.filter(x => x.close), closing = r2(sum(shut, x => x.left)), kept = r2(sum(open.filter(x => !x.close), x => x.payment)), freed = r2(sum(shut, x => x.payment));
  const fromMortgage = Math.min(amount, st.left), later = H.stations.filter(s => s !== st && s.month && s.month > month);
  return { station: st, month, amount, rate: num(M.rate), years, rent: num(M.rent), pay: r2(pay), ltv: (amount / num(H.deal.price)) * 100,
    open, closing, kept, freed, interestSaved: r2(sum(shut, x => x.interest)), need: r2((pay + kept) / MAX_SHARE), needAlone: r2(pay / MAX_SHARE), fromMortgage,
    own: r2(st.left - fromMortgage + closing + sum(later, s => s.left)) };
}

/* ── מה נכנס לתחזית ── לכל התרחישים, דרך "ידוע מראש". start = החודש
   הנוכחי: תשלום פתוח שהמועד שלו עבר נספר בחודש הבא. shut = הלוואות
   שנסגרות: ההחזר שלהן נפסק אחרי החודש (forecastKnown.js). */
export function houseKnown(H, P, start) {
  if (!H) return null;
  const first = addMonths(start, 1), at = m => (m > first ? m : first);
  const pays = H.costs.filter(c => c.left >= 1).map(c => ({ id: `house-${c.id}`, kind: 'pay', month: first, amount: c.left, label: c.label, house: true }));
  H.stations.filter(s => s.left >= 1 && s.month).forEach(s => {
    const amount = r2(s.left - (P && P.station === s ? P.fromMortgage : 0));
    if (amount >= 1) pays.push({ id: `house-${s.id}`, kind: 'pay', month: at(s.month), amount, label: s.label, house: true });
  });
  const steps = [], shut = {};
  if (P && P.station.left >= 1) {
    const m = at(P.month);
    if (P.closing >= 1) pays.push({ id: 'house-close', kind: 'pay', month: m, amount: P.closing, label: 'סגירת הלוואות', house: true });
    P.open.filter(x => x.close).forEach(x => { shut[x.id] = m; });
    steps.push({ id: 'house-mortgage', kind: 'step', from: addMonths(m, 1), to: addMonths(m, P.years * 12), amount: -P.pay, label: 'משכנתה', house: true });
    if (P.rent > 0 && H.delivery) steps.push({ id: 'house-rent', kind: 'step', from: addMonths(at(H.delivery), 1), to: null, amount: P.rent, label: 'שכר דירה', house: true });
  }
  return { pays: pays.sort((a, b) => a.month.localeCompare(b.month)), steps, shut };
}

/* ── מוכנות ── levels = שלוש רמות התשואה של "ממשיכים כמו היום" מהתחזית
   (compareScenarios), עם התיק. flat = אותו תרחיש בלי תשואה. */
export function readiness({ P, H, known, levels, flat, income }) {
  const pre = p => { const i = p.rows.findIndex(r => r.month === P.month); return i < 1 ? null : r2(p.rows[i].total + sum(known.pays.filter(x => x.month === P.month), x => x.amount)); };
  const after = p => { const r = p.rows.find(x => x.month === H.delivery); return r ? r2(r.total) : null; };
  return { have: pre(levels[0]), haveFlat: pre(flat), after: levels.map(after), afterFlat: after(flat), income };
}

/* ── הכסף שלנו בדירה לאורך הזמן ── מה ששולם פחות החוב, ומכאן: כל תשלום
   וכל קרן שיורדת. בלי הקרן של המשכנתה, ובלי הסכום שהמשכנתה מימנה. */
export function ownPath(H, K, months) {
  const shut = K.shut || {};
  let own = H.paid.own;
  return months.map((month, i) => {
    if (i) {
      own += sum(K.pays.filter(p => p.month === month), p => p.amount);
      own += sum(H.loans.filter(l => !shut[l.id] || month <= shut[l.id]), l => sum((l.rows || []).filter(r => r.src === 'plan' && r.date.slice(0, 7) === month), r => r.principal));
    }
    return { month, value: r2(own) };
  });
}

/* ── לאן הולך מה שנחסך בחודש ── cash = נשאר בממוצע, אחרי שכל ההלוואות
   בהחזר מלא (בחלק מחודשי הממוצע הן עוד לא היו). house = הקרן בלבד. */
export function savingSplit({ left, loans, inAvg, funds }) {
  if (left === null || left === undefined) return null;
  const cash = r2(left + inAvg - loans.payment), house = r2(loans.payment - loans.interestNow), study = r2(sum(funds, f => num(f.monthly)));
  return { cash, house, funds: study, total: r2(cash + house + study), interest: r2(loans.interestNow) };
}
