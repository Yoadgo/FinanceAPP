/* ================================================================
   LOANS — מצב ההלוואות: כמה נשאר, מתי זה נגמר, וכמה זה עולה.

   שלושה שלבים, וכל אחד נבדק לבד:
   1. detect  — תשלומי העו"ש מתחלקים להלוואות. הבנק לא נותן מספר הלוואה
      יציב: אותה אסמכתא משותפת לכמה הלוואות, ולכן מפרידים גם לפי הסכום.
   2. propose — תנאי ההלוואה מתוך התשלומים עצמם. הצעה בלבד: מוצגת כ"לאישור"
      עד שהמשתמש שומר. אין התאמה אחת ויחידה → אין הצעה, לא מנחשים.
   3. walk    — לוח הסילוקין חודש אחר חודש, מול מה שהבנק גבה בפועל.

   ⚠️ "ריבית על הלוואה 28/05 00575": המספר בסוף הוא **הריבית** (5.75%) והתאריך
   הוא היום האחרון שלה — לא מספר ההלוואה. כשהריבית משתנה באמצע חודש הבנק
   מפצל את התשלום: ריבית (495) + קרן (290) עד יום השינוי, והשאר (293) אחריו.
   שיטת הבנק: חודש = 30 יום, שנה = 360.
   ================================================================ */
const round2 = n => Math.round((n + Number.EPSILON) * 100) / 100;
const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
const dayNum = iso => Date.parse(iso) / 86400000;

/* 'YYYY-MM-DD' + k חודשים. 31 בחודש קצר → היום האחרון שלו. */
export function addMonths(iso, k) {
  const [y, m, d] = iso.split('-').map(Number), t = y * 12 + m - 1 + k;
  const Y = Math.floor(t / 12), M = (t % 12) + 1, last = new Date(Date.UTC(Y, M, 0)).getUTCDate();
  return `${Y}-${String(M).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}

/* ── לוח שפיצר: תשלום קבוע ── */
export function annuity(balance, rate, n) {
  const r = rate / 1200;
  return n <= 0 ? balance : r === 0 ? balance / n : (balance * r) / (1 - Math.pow(1 + r, -n));
}
const presentValue = (pay, rate, n) => (rate === 0 ? pay * n : (pay * (1 - Math.pow(1 + rate / 1200, -n))) / (rate / 1200));
function rateFor(principal, pay, n) {
  if (pay * n <= principal) return null;
  let lo = 0, hi = 40;
  for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (annuity(principal, m, n) < pay) lo = m; else hi = m; }
  return (lo + hi) / 2;
}

/* ================================================================
   1. זיהוי מהעו"ש
   ================================================================ */
const OPS = { 240: 'receipt', 293: 'pay', 290: 'part', 495: 'interest', 212: 'salary', 262: 'salary' };
export function loanKind(r) {
  const k = OPS[String(r.opCode || '')];
  if (k) return k;
  if (r.category === 'הלוואה שהתקבלה') return 'receipt';
  if (r.category === 'הלוואה בניכוי שכר') return 'salary';
  if (r.category === 'החזר הלוואה') return r.subcategory === 'ריבית' ? 'interest' : 'pay';
  return null;
}

/* "ריבית על הלוואה 28/05 00575" → { rate: 5.75, until: '2026-05-28' } */
export function rateNote(r) {
  const m = String(r.desc || '').match(/(\d{2})\/(\d{2})\s+(\d{5})\s*$/);
  if (!m) return null;
  const y = Number(r.date.slice(0, 4)) - (`${m[2]}-${m[1]}` > r.date.slice(5) ? 1 : 0);
  return { rate: Number(m[3]) / 100, until: `${y}-${m[2]}-${m[1]}` };
}

/* מחזיר [{ id, ref, receipt, pays: [{ date, amount, rows, notes }], rows, saved, viaSalary }] */
export function detect(bank, settings) {
  const rows = bank.filter(r => loanKind(r)).slice().sort((a, b) => a.date.localeCompare(b.date) || String(a.id).localeCompare(String(b.id)));
  const of = k => rows.filter(r => loanKind(r) === k);
  const months = [...new Set(rows.map(r => r.date.slice(0, 7)))];
  const extras = {};
  [...of('part'), ...of('interest')].forEach(r => { (extras[r.date.slice(0, 7)] ||= []).push(r); });

  /* תשלום משויך לזרם עם אותה אסמכתא והסכום הקרוב ביותר בחודש הקודם */
  const streams = [];
  months.forEach(m => {
    const list = of('pay').filter(r => r.date.slice(0, 7) === m);
    const pairs = [];
    streams.forEach(s => list.forEach(r => {
      if (s.ref !== String(r.ref || '')) return;
      const diff = Math.abs(-r.amount - s.last);
      if (dayNum(r.date) - dayNum(s.lastDate) > 100 || (!extras[m] && diff > s.last * 0.5)) return;
      pairs.push({ s, r, diff });
    }));
    const usedS = new Set(), usedR = new Set();
    pairs.sort((a, b) => a.diff - b.diff).forEach(({ s, r }) => {
      if (usedS.has(s) || usedR.has(r)) return;
      usedS.add(s); usedR.add(r); s.pays.push({ date: r.date, main: -r.amount, rows: [r] }); s.lastDate = r.date;
      if (!extras[m]) s.last = -r.amount;                 // בחודש מפוצל 293 הוא רק חלק מהתשלום
    });
    list.filter(r => !usedR.has(r)).forEach(r => streams.push({ ref: String(r.ref || ''), last: -r.amount, lastDate: r.date, pays: [{ date: r.date, main: -r.amount, rows: [r] }] }));
  });

  /* שורות הפיצול שייכות להלוואה שהתשלום שלה משתנה. ריבית קבועה לא מתפצלת. */
  const orphans = [];
  const varies = s => s.pays.some(p => Math.abs(p.main - s.pays[0].main) > 0.01);
  const median = a => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
  Object.entries(extras).forEach(([m, list]) => {
    const here = streams.map(s => ({ s, p: s.pays.find(p => p.date.slice(0, 7) === m) })).filter(x => x.p);
    const vary = here.filter(x => varies(x.s));
    const total = sum(list, r => -r.amount);
    const pool = vary.length ? vary : here.length === 1 ? here : [];
    if (!pool.length) { orphans.push(...list); return; }
    pool.sort((a, b) => Math.abs(a.p.main + total - median(a.s.pays.map(p => p.main))) - Math.abs(b.p.main + total - median(b.s.pays.map(p => p.main))));
    pool[0].p.rows.push(...list);
  });

  const receipts = of('receipt');
  const loans = streams.map(s => ({ ref: s.ref, receipt: null, pays: s.pays.map(p => ({
    ...p, amount: round2(sum(p.rows, r => -r.amount)), part: round2(sum(p.rows.filter(r => loanKind(r) === 'part'), r => -r.amount)),
    notes: p.rows.filter(r => loanKind(r) === 'interest').map(r => ({ ...(rateNote(r) || {}), amount: -r.amount })).filter(x => x.until).sort((a, b) => a.until.localeCompare(b.until)),
  })) }));
  /* קבלת ההלוואה ↔ התשלומים: לפי האסמכתא, וכשיש כמה — לפי הסכום שמסתדר */
  const free = new Set(receipts);
  const link = (l, r) => { l.receipt = r; free.delete(r); };
  const cands = l => [...free].filter(r => String(r.ref || '') === l.ref && r.date < l.pays[0].date && dayNum(l.pays[0].date) - dayNum(r.date) < 100);
  loans.forEach(l => { const r = cands(l).find(x => fitPrincipal(x.amount, l.pays[0].main)); if (r) link(l, r); });
  loans.filter(l => !l.receipt).forEach(l => { const c = cands(l); if (c.length === 1 && loans.filter(x => x.ref === l.ref).length === 1) link(l, c[0]); });
  free.forEach(r => loans.push({ ref: String(r.ref || ''), receipt: r, pays: [] }));

  /* הגדרות שמורות נצמדות לפי שורה אחת בעו"ש (anchor) — כך קליטה של חודשים
     ישנים יותר לא מנתקת אותן. בלי anchor = הלוואה שהוזנה ידנית. */
  const items = Object.entries((settings && settings.items) || {}).filter(([, v]) => v);
  loans.forEach(l => {
    l.rows = [...(l.receipt ? [l.receipt] : []), ...l.pays.flatMap(p => p.rows)];
    const hit = items.find(([k, v]) => v.anchor && !loans.some(x => x.id === k)
      && l.rows.some(r => String(r.ref || '') === v.anchor.ref && r.date === v.anchor.date && Math.abs(r.amount - v.anchor.amount) < 0.005));
    const a = l.receipt || l.pays[0].rows[0];
    l.anchor = { ref: String(a.ref || ''), date: a.date, amount: a.amount };
    if (hit) { [l.id, l.saved] = hit; l.anchor = l.saved.anchor; return; }
    const base = `l${a.date.replace(/-/g, '')}_${String(a.ref || '').replace(/\W/g, '')}_${Math.round(Math.abs(a.amount) * 100)}`;
    let id = base; for (let i = 2; loans.some(x => x.id === id); i++) id = `${base}_${i}`;
    l.id = id; l.saved = null;
  });
  items.filter(([, v]) => !v.anchor && !v.hidden).forEach(([id, saved]) => loans.push({ id, saved, ref: '', receipt: null, pays: [], rows: [], anchor: null }));

  /* מנוכה מהשכר: באותו חודש נכנס לעו"ש זיכוי באותו סכום בדיוק */
  const credits = of('salary').filter(r => r.amount > 0);
  loans.forEach(l => { l.viaSalary = l.pays.filter(p => credits.some(c => c.date.slice(0, 7) === p.date.slice(0, 7) && Math.abs(c.amount - p.amount) < 0.005)).length * 2 > l.pays.length; });
  /* כמה מכל תשלום באמת חזר מהשכר (p.salary). הבנק מבטל לפעמים זיכוי שנרשם
     פעמיים (שורה שלילית באותו סוג), ולכן קובע הנטו של החודש: מה שלא חזר ירד
     מהחשבון. הנטו מתחלק בין ההחזרים של החודש לפי הגודל. */
  const monthOf = r => r.date.slice(0, 7), back = {}, due = {};
  of('salary').forEach(r => { back[monthOf(r)] = (back[monthOf(r)] || 0) + r.amount; });
  loans.filter(l => l.viaSalary).forEach(l => l.pays.forEach(p => { due[monthOf(p)] = (due[monthOf(p)] || 0) + p.amount; }));
  loans.forEach(l => l.pays.forEach(p => { const m = monthOf(p); p.salary = l.viaSalary && due[m] > 0 ? round2(p.amount * Math.min(1, Math.max(0, back[m] || 0) / due[m])) : 0; }));
  /* הלוואה חדשה בעו"ש, לפני התשלום הראשון: מנוכה מהשכר כמו כל השאר (יועד,
     24.12.2026). מרגע שיש תשלום, העו"ש קובע. */
  const paying = loans.filter(l => l.pays.length);
  if (paying.length && paying.every(l => l.viaSalary)) loans.forEach(l => { if (!l.pays.length && l.receipt) l.viaSalary = true; });
  return { loans: loans.filter(l => !(l.saved && l.saved.hidden)), orphans };
}

/* ================================================================
   2. הצעת תנאים
   ================================================================ */
const PAY_TOL = 0.03;      // הבנק מעגל בדרך; הפרש של עד 3 אגורות בתשלום
/* קודם התאמה מדויקת (אגורה), ורק אם אין — עד 3 אגורות. שתי תשובות באותה
   רמה = אין תשובה. */
function single(hits) {
  for (const tol of [0.01, PAY_TOL]) {
    const list = hits.filter(h => h.err <= tol);
    if (list.length) return list.length === 1 ? { principal: list[0].principal, rate: list[0].rate, months: list[0].months } : null;
  }
  return null;
}

/* קרן ידועה: מחפשים שנים שלמות שנותנות ריבית "עגולה" (כפולה של 0.05) */
export function fitPrincipal(principal, pay) {
  const hits = [];
  for (let n = 12; n <= 360; n += 12) {
    const x = rateFor(principal, pay, n);
    if (x === null || x < 0.5 || x > 15) continue;
    const rate = Math.round(x * 20) / 20;
    hits.push({ principal, rate, months: n, err: Math.abs(annuity(principal, rate, n) - pay) });
  }
  return single(hits);
}
/* ריבית ידועה (מהשורה של הבנק): שנים שלמות שנותנות קרן של אלפים שלמים */
export function fitRate(rate, pay) {
  const hits = [];
  for (let n = 12; n <= 360; n += 12) {
    const principal = Math.round(presentValue(pay, rate, n) / 1000) * 1000;
    if (principal > 0) hits.push({ principal, rate, months: n, err: Math.abs(annuity(principal, rate, n) - pay) });
  }
  return single(hits);
}

const nominalDay = pays => Math.min(...pays.map(p => Number(p.date.slice(8))));
export function propose(l) {
  if (!l.pays.length) return null;
  const p0 = l.pays[0], first = `${p0.date.slice(0, 8)}${String(nominalDay(l.pays)).padStart(2, '0')}`;
  const start = l.receipt ? l.receipt.date : addMonths(first, -1);
  const notes = l.pays.flatMap(p => p.notes), rateType = notes.length ? 'prime' : 'fixed';
  let fit = null;
  if (l.receipt) fit = fitPrincipal(l.receipt.amount, p0.main);
  else if (notes.length) {
    const pre = notes.filter(n => n.until < start), next = notes.find(n => n.until >= start);
    for (const r of new Set([next, pre[pre.length - 1]].filter(Boolean).map(n => n.rate))) fit = fit || fitRate(r, p0.main);
  }
  return fit ? { ...fit, start, first, rateType, method: 'spitzer' } : null;
}

/* ================================================================
   3. לוח הסילוקין מול הבנק
   ================================================================ */
const regular = (T, bal, rate, k) => {
  const i = (bal * rate) / 1200, left = T.months - k + 1;
  if (T.method === 'bullet') return i + (left === 1 ? bal : 0);
  if (T.method === 'equal') return i + Math.min(bal, T.principal / T.months);
  return annuity(bal, rate, left);
};
/* חודש שהריבית התחלפה בו אחרי d ימים: x = התשלום על יתר החודש */
function afterChange(bal, rate, d, left) {
  let x = 0;
  for (let i = 0; i < 30; i++) x = (annuity(bal - (x - (bal * rate * (30 - d)) / 36000), rate, left) * (30 - d)) / 30;
  return x;
}
/* הריבית (כפולה של 0.05) שהכי מתאימה, או null אם אף אחת לא מסבירה את התשלום */
function bestRate(near, err, tol) {
  let best = null;
  for (let i = -60; i <= 60; i++) {
    const r = Math.round(near * 20 + i) / 20;
    if (r <= 0) continue;
    const e = Math.abs(err(r));
    if (!best || e < best.e) best = { r, e };
  }
  return best && best.e <= tol ? best.r : null;
}

/* ריבית על הימים שלפני החודש המלא הראשון. הלוואה שהתקבלה ב-3.11 ותשלום ראשון
   ב-1.1: הבנק מוסיף לתשלום הראשון ריבית על 3.11–1.12, לפי ימים מתוך 365 (אומת
   על שני לוחות סילוקין של הבנק, עד האגורה). */
const firstExtra = T => (T.principal * T.rate * Math.max(0, dayNum(addMonths(T.first, -1)) - dayNum(T.start))) / 36500;

/* T = { principal, start, first, months, rate, rateType, method } · asOf = היום
   האחרון שנקלט בעו"ש. שורה לכל תשלום: { k, date, pay, interest, principal,
   balance, rate, extra (ריבית הימים הראשונים), src: 'bank' | 'calc' | 'missing' | 'plan', expected, match } */
export function walk(T, pays, asOf, { bankFrom = asOf, tracked = pays.length > 0 } = {}) {
  const byK = {};
  let preInterest = 0;
  pays.forEach(p => {
    let k = 0;
    while (k < T.months && dayNum(addMonths(T.first, k)) <= dayNum(p.date) + 3) k++;
    if (k) (byK[k] ||= []).push(p);
  });
  let bal = T.principal, rate = T.rate;
  const rows = [], rates = [{ from: T.start, rate }];
  const setRate = (from, r) => { if (r !== rate) { rate = r; rates.push({ from, rate }); } };
  for (let k = 1; k <= T.months && bal > 0.5; k++) {
    const date = addMonths(T.first, k - 1), prev = addMonths(T.first, k - 2), got = byK[k], extra = k === 1 ? firstExtra(T) : 0;
    if (!got) {
      const x = regular(T, bal, rate, k), i = (bal * rate) / 1200;
      /* בתוך תקופה שהעו"ש שלה נקלט, תשלום שלא מופיע = חסר, והיתרה לא יורדת */
      const missing = tracked && date >= bankFrom && dayNum(date) + 4 < dayNum(asOf);
      const src = missing ? 'missing' : date <= asOf ? 'calc' : 'plan';
      if (!missing) bal = Math.max(0, bal - (x - i));
      rows.push({ k, date, pay: missing ? 0 : x + extra, interest: missing ? 0 : i + extra, extra, principal: missing ? 0 : x - i, balance: bal, rate, src, expected: x + extra, match: !missing });
      continue;
    }
    const amount = sum(got, p => p.amount), notes = got.flatMap(p => p.notes);
    const pre = notes.filter(n => n.until < prev), inside = notes.filter(n => n.until >= prev);
    const preSum = sum(pre, n => n.amount), pay = amount - preSum, part = sum(got, p => p.part);
    preInterest += preSum;
    let interest, expected;
    if (inside.length) {
      const [, m, dd] = inside[inside.length - 1].until.split('-').map(Number), [, pm, pd] = prev.split('-').map(Number);
      const d = Math.min(29, ((m - pm + 12) % 12) * 30 + dd - pd + 1), main = pay - part - sum(inside, n => n.amount), left = T.months - k;
      const i1 = sum(inside, n => n.amount), b1 = bal - part;
      const full = (regular(T, bal, rate, k) * d) / 30;
      const r = bestRate(rate, x => afterChange(b1, x, d, left) - main, 0.15);
      setRate(inside[inside.length - 1].until, r ?? rate);
      const i2 = (b1 * rate * (30 - d)) / 36000;
      interest = i1 + i2;
      expected = full + afterChange(b1, rate, d, left);
      bal = b1 - (main - i2);
    } else {
      expected = regular(T, bal, rate, k);
      /* הריבית של הימים הראשונים בתוך התשלום — רק אם הסכום שנגבה אומר את זה
         (לפעמים הבנק גובה אותה בשורה נפרדת, קודם) */
      const add = Math.abs(pay - expected - extra) < Math.abs(pay - expected) ? extra : 0;
      expected += add;
      if (!add && T.rateType === 'prime' && T.method === 'spitzer' && Math.abs(expected - pay) > 0.06) {
        const r = bestRate(rate, x => annuity(bal, x, T.months - k + 1) - pay, 0.06);
        if (r !== null) { setRate(date, r); expected = annuity(bal, r, T.months - k + 1); }
      }
      interest = (bal * rate) / 1200 + add;
      bal -= pay - interest;
    }
    bal = Math.max(0, bal);
    rows.push({ k, date, pay, interest, principal: pay - interest, balance: bal, rate, src: 'bank', expected, match: Math.abs(expected - pay) <= 0.06 });
  }
  return { rows, rates, preInterest };
}

/* מצב של הלוואה אחת. status: ok (נשמר) · proposed (הצעה, לאישור) · needs (חסרים פרטים) */
export function loanState(l, { asOf, bankFrom }) {
  const s = l.saved || {};
  const own = s.principal > 0 && s.months > 0 && s.first && s.start && s.rate >= 0 ? s : null;
  const T = own || propose(l);
  const base = { id: l.id, ref: l.ref, name: s.name || '', viaSalary: l.viaSalary, anchor: l.anchor, saved: l.saved, pays: l.pays };
  if (!T) {
    const got = l.receipt ? l.receipt.amount : null;
    /* בלי תשלומים היתרה היא כל הסכום; עם תשלומים ובלי תנאים אי אפשר לדעת */
    return { ...base, status: 'needs', terms: null, principal: got, start: l.receipt ? l.receipt.date : null, balance: l.pays.length ? null : got, payment: l.pays.length ? l.pays[l.pays.length - 1].amount : null, rows: [], end: null };
  }
  const W = walk(T, l.pays, asOf, { bankFrom, tracked: !!l.anchor });
  const past = W.rows.filter(r => r.src !== 'plan'), plan = W.rows.filter(r => r.src === 'plan'), bankRows = past.filter(r => r.src === 'bank');
  const balance = past.length ? past[past.length - 1].balance : T.principal;
  const st = { ...base, status: own ? 'ok' : 'proposed', terms: T, principal: T.principal, start: T.start, rows: W.rows, rates: W.rates,
    balance, payment: plan.length ? plan[0].pay - plan[0].extra : 0, interestNow: plan.length ? plan[0].interest - plan[0].extra : 0, rate: W.rates[W.rates.length - 1].rate,
    end: plan.length ? plan[plan.length - 1].date : past.length ? past[past.length - 1].date : null, left: plan.length,
    interestPaid: sum(past, r => r.interest) + W.preInterest, interestLeft: sum(plan, r => r.interest), preInterest: W.preInterest,
    paidPct: ((T.principal - balance) / T.principal) * 100,
    check: { matched: bankRows.filter(r => r.match).length, total: bankRows.length, missing: past.filter(r => r.src === 'missing').length, maxGap: Math.max(0, ...bankRows.map(r => Math.abs(r.expected - r.pay))) } };
  /* היתרה שהבנק מציג, אם הוזנה: הפער מוצג, לא מתוקן */
  if (s.reported && s.reported.balance >= 0 && s.reported.date) st.reported = { ...s.reported, calc: balanceAt(st, s.reported.date), gap: round2(s.reported.balance - balanceAt(st, s.reported.date)) };
  return st;
}

/* היתרה בסוף יום. לפני קבלת ההלוואה — 0. */
export function balanceAt(st, iso) {
  if (!st.start || iso < st.start) return 0;
  let b = st.principal;
  for (const r of st.rows) { if (r.date <= iso) b = r.balance; else break; }
  return b;
}

/* ================================================================
   כל ההלוואות יחד
   ================================================================ */
export function loansView(bank, settings, today = new Date().toISOString().slice(0, 10)) {
  const dates = bank.map(r => r.date).sort();
  const asOf = dates[dates.length - 1] || today, bankFrom = dates[0] || null;
  const { loans, orphans } = detect(bank, settings);
  const list = loans.map(l => loanState(l, { asOf, bankFrom }));
  const known = list.filter(l => l.status !== 'needs'), open = list.filter(l => l.balance === null || l.balance > 0.5);
  const ends = known.filter(l => l.left).map(l => l.end).sort();
  return {
    asOf, orphans,
    loans: list.sort((a, b) => (b.balance || 0) - (a.balance || 0)),
    balance: sum(list, l => l.balance || 0), unknownBalance: list.filter(l => l.balance === null).length,
    payment: sum(open, l => l.payment || 0), viaSalary: sum(open.filter(l => l.viaSalary), l => l.payment || 0), interestNow: sum(open, l => l.interestNow || 0),
    interestPaid: sum(known, l => l.interestPaid), interestLeft: sum(known, l => l.interestLeft),
    end: ends[ends.length - 1] || null, needs: list.filter(l => l.status === 'needs'), proposed: list.filter(l => l.status === 'proposed'),
  };
}

/* יתרה כוללת בתחילת כל חודש. הלוואה שחסרים לה פרטים נשארת קבועה. */
export function balanceSeries(list, asOf) {
  const use = list.filter(l => l.start && l.principal);
  if (!use.length) return { past: [], plan: [] };
  const lastPay = l => (l.rows.length ? l.rows[l.rows.length - 1].date : asOf);
  const from = use.map(l => l.start).sort()[0], to = use.map(lastPay).concat(asOf).sort().pop();
  const at = d => totalAt(use, d);
  const days = new Set([from, asOf, ...use.map(l => l.start), ...use.flatMap(l => l.rows.map(r => r.date))]);
  const pts = [...days].filter(d => d >= from && d <= to).sort().map(time => ({ time, value: at(time) }));
  return { past: pts.filter(p => p.time <= asOf), plan: pts.filter(p => p.time >= asOf) };
}

/* כמה חייבים בסך הכול ביום מסוים (הלוואה שהיתרה שלה לא ידועה לא נספרת) */
export const totalAt = (list, d) => round2(sum(list, l => (l.balance === null ? 0 : balanceAt(l, d))));

/* כל הלוואה כקו משלה, מתחת לקו הכולל. הלוואות עם אותו מהלך בדיוק (אותו
   סכום, אותם ימים ואותם תנאים) חוזרות כקו אחד עם כולן ב-loans: שני קווים
   זהים מכסים זה את זה, והגרף היה נראה כאילו חסרה הלוואה. הלוואה בלי
   פרטים נמשכת בסכום קבוע עד סוף הגרף, כמו בקו הכולל. */
export function balanceLines(list, asOf) {
  const use = list.filter(l => l.start && l.principal && l.balance !== null);
  const all = balanceSeries(use, asOf), last = all.plan.length ? all.plan[all.plan.length - 1].time : asOf;
  const groups = new Map();
  use.forEach(l => {
    const s = balanceSeries([l], asOf);
    if (!l.rows.length && last > asOf) s.plan = [...s.plan, { time: last, value: s.plan[0].value }];
    const key = JSON.stringify(s);
    if (groups.has(key)) groups.get(key).loans.push(l); else groups.set(key, { loans: [l], ...s });
  });
  return [...groups.values()];
}

/* קרן וריבית לכל שנה — מה ששולם ומה שצפוי */
export function byYear(list) {
  const m = {};
  const add = (y, k, v) => { (m[y] ||= { year: y, principal: 0, interest: 0 })[k] += v; };
  list.forEach(l => {
    l.rows.forEach(r => { const y = r.date.slice(0, 4); add(y, 'principal', r.principal); add(y, 'interest', r.interest); });
    if (l.preInterest) add(l.rows[0].date.slice(0, 4), 'interest', l.preInterest);
  });
  return Object.values(m).sort((a, b) => a.year.localeCompare(b.year));
}

/* מה קורה אם מקדימים: תוספת לכל חודש ו/או סכום חד-פעמי עכשיו. התשלום
   החודשי נשאר, והתקופה מתקצרת. בלי עמלת פירעון מוקדם. */
export function simulate(st, { monthly = 0, once = 0 } = {}) {
  const plan = st.rows.filter(r => r.src === 'plan');
  let bal = Math.max(0, st.balance - once), interest = 0, end = null;
  const rows = [];
  for (let i = 0; i < plan.length && bal > 0.005; i++) {
    const extra = plan[i].extra, it = (bal * st.rate) / 1200;
    const base = st.terms.method === 'spitzer' ? plan[0].pay - plan[0].extra : st.terms.method === 'equal' ? it + st.terms.principal / st.terms.months : it + (i === plan.length - 1 ? bal : 0);
    const pay = Math.min(bal + it, base + monthly);
    bal = i === plan.length - 1 ? 0 : bal - (pay - it); interest += it + extra; end = plan[i].date;
    rows.push({ time: plan[i].date, value: round2(bal) });
  }
  const months = rows.length;
  return { months, end, interest, saved: st.interestLeft - interest, sooner: plan.length - months, rows };
}

/* כמה ישתנה ההחזר אם הריבית תזוז ב-delta אחוז (הלוואה צמודה לפריים) */
export function rateShock(st, delta) {
  if (!st.left || st.terms.method !== 'spitzer') return null;
  return annuity(st.balance, Math.max(0, st.rate + delta), st.left) - annuity(st.balance, st.rate, st.left);
}
