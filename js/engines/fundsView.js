/* ================================================================
   FUNDS VIEW — מסך "קופות". טהור, נבדק ב-node.
   (יועד, 24.12.2026: להפריד בין הקופות. קרן השתלמות = כסף נזיל, כמו
   ההון; פנסיה = חיסכון עד הפרישה. לכן אין כאן סכום של כולן יחד.)

     groups   — נזיל עכשיו · נזיל ממועד עתידי · פנסיה. כל קופה פעם אחת.
     growth   — ממה צמחה הקופה השנה, לפי הדוח של הראל: פתיחה + הפקדות +
                רווחים − ירידות = היתרה בדוח. "ירידות" הוא מה שחסר לשוויון:
                דמי ניהול, ביטוח, והפרש העיגול של הראל.
     months   — ההפקדות לפי חודש משכורת: אני / המעסיק (כולל פיצויים).
   ================================================================ */
import { bySalaryMonth, effectiveMonthly, isLiquid, latestReport } from './harel.js';
import { LIMIT } from './freshness.js';

const STALE_DAYS = LIMIT.pot;
const r2 = n => Math.round(n * 100) / 100;

export function fundGroups(pots, today) {
  const by = f => pots.filter(f).sort((a, b) => (Number(b.balance) || 0) - (Number(a.balance) || 0));
  return {
    liquid: by(p => isLiquid(p, today)),
    later: by(p => p.kind !== 'pension' && !isLiquid(p, today)),
    pension: by(p => p.kind === 'pension'),
  };
}

export function growthOf(rep) {
  if (!rep || rep.startBalance == null || rep.balance == null) return null;
  const start = Number(rep.startBalance) || 0, deposits = Number(rep.depositsYtd) || 0, gains = Number(rep.gainsYtd) || 0, end = Number(rep.balance) || 0;
  return { start, deposits, gains, end, down: r2(start + deposits + gains - end) };
}

export function fundView(pot, today, { months = 12 } = {}) {
  const rep = latestReport(pot);
  const age = pot.asOf ? Math.round((Date.parse(today) - Date.parse(pot.asOf)) / 86400000) : null;
  const val = (o, k) => (o && o[k] != null && o[k] !== '' ? Number(o[k]) : null);
  return {
    balance: Number(pot.balance) || 0, asOf: pot.asOf || null, stale: age !== null && age > STALE_DAYS,
    monthly: effectiveMonthly(pot),
    gains: val(rep, 'gainsYtd'), ytdPct: val(rep, 'ytdPct'), through: (rep && rep.ytdThrough) || null,
    pension: val(rep, 'harelPension'), pensionNow: val(rep, 'harelPensionBalanceOnly'),
    growth: growthOf(rep),
    months: bySalaryMonth(pot.deposits).slice(-months).map(m => ({ month: m.month, total: m.tot, parts: { employer: r2(m.tot - m.me), me: m.me } })),
  };
}
