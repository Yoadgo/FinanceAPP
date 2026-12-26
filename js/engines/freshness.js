/* ================================================================
   FRESHNESS — עד מתי כל מקור מעודכן. טהור, נבדק ב-node.
   משותף למסך הקליטה ולבית, כדי ששניהם יגידו אותו דבר.

   עד מתי = המאוחר מבין התנועה האחרונה לסוף התקופה של הקובץ שנקלט:
   קובץ בלי תנועות בשבוע האחרון עדיין מכסה אותו.
   "כדאי לעדכן": תיק אחרי 35 יום, קופה אחרי 60, אשראי כשחסר חיוב שכבר
   ירד לאחד הכרטיסים (או שנקלט רק לפני שנסגר), ומחירים אחרי 5 ימים (סוף שבוע וחג). עו"ש אחרי 13 יום: מושכים
   אותו ב-3, ב-13 וב-23 לחודש (יועד, 24.12.2026), ועוד יומיים איחור.
   ================================================================ */
const DAY = 86400000;
export const LIMIT = { broker: 35, bank: 13, pot: 60, prices: 5 };
/* החיוב יורד ב-2 בחודש, בכל הכרטיסים (נבדק מול העו"ש, 9–12/2026). */
const BILL_READY = 3;

/* חיוב שנקלט רק לפני היום שבו ירד עוד לא מלא. קליטה בלי fileAt = חיוב סגור. */
const isoOf = billing => String(billing || '').split('/').reverse().join('-');
function openPull(credit, month) {
  const mine = credit.filter(i => isoOf(i.billingMonth).slice(0, 7) === month);
  return mine.length && mine.every(i => i.fileAt && i.fileAt.slice(0, 10) < isoOf(i.billingMonth))
    ? mine.reduce((d, i) => later(d, i.fileAt.slice(0, 10)), '') : null;
}

const later = (a, b) => ((b || '') > (a || '') ? b : a || '');
const live = list => (list || []).filter(x => !x.voided);
export const daysOld = (iso, today) => (iso ? Math.max(0, Math.round((Date.parse(today) - Date.parse(iso)) / DAY)) : null);

export function ageText(days) {
  if (days === null || days === undefined) return '';
  if (days === 0) return 'היום';
  if (days === 1) return 'אתמול';
  if (days < 14) return `לפני ${days} ימים`;
  if (days < 100) return `לפני ${Math.round(days / 7)} שבועות`;
  return `לפני ${Math.round(days / 30.4)} חודשים`;
}

export function freshness({ transactions = [], imports = [], expenses = [], bank = [], pots = [], latest = null, auto = null, today }) {
  const ok = live(imports).filter(i => i.status === 'ok');
  const out = [];
  const push = (id, kind, label, until, extra = {}) => {
    const age = daysOld(until, today);
    out.push({ id, kind, label, until: until || null, age, stale: age === null || age > LIMIT[kind], ...extra });
  };

  const byPf = {};
  live(transactions).forEach(t => { if (t.portfolio) byPf[t.portfolio] = later(byPf[t.portfolio], t.date); });
  ok.filter(i => ['ibi', 'ibkr'].includes(i.kind) && i.portfolio && i.range).forEach(i => { byPf[i.portfolio] = later(byPf[i.portfolio], i.range.to); });
  /* דוח אוטומטי ששווה למסד ואין בו שורות חדשות: מעודכן עד סוף הדוח, בלי לכתוב קליטה */
  if (auto && auto.status === 'ok' && !auto.add && !auto.updates && byPf[auto.portfolio]) byPf[auto.portfolio] = later(byPf[auto.portfolio], auto.to);
  Object.keys(byPf).sort().forEach(p => push(`pf-${p}`, 'broker', p, byPf[p]));

  const month = live(expenses).reduce((m, e) => later(m, e.billingKey), '');
  if (month) {
    const [y, m] = today.split('-').map(Number), ready = Number(today.slice(8, 10)) >= BILL_READY;
    const due = new Date(Date.UTC(y, m - 1 - (ready ? 0 : 1), 1)).toISOString().slice(0, 7);
    const credit = ok.filter(i => i.kind === 'credit'), until = openPull(credit, month), age = until ? daysOld(until, today) : null;
    /* לכל כרטיס לבד: חודש בחשבון מלא רק כשיש פירוט סגור של כולם. כרטיס
       מוכר = כזה שהופיע בשני החיובים שלפני החיוב שכבר ירד. */
    const back = n => new Date(Date.UTC(Number(due.slice(0, 4)), Number(due.slice(5)) - 1 - n, 1)).toISOString().slice(0, 7);
    const cardsIn = months => new Set(live(expenses).filter(e => months.includes(e.billingKey) && e.card).map(e => e.card));
    const have = cardsIn([due]);
    const missing = [...cardsIn([back(1), back(2), due])].filter(c => !have.has(c) || openPull(credit.filter(i => !i.cards || i.cards.includes(c)), due) !== null).sort();
    out.push({ id: 'credit', kind: 'credit', label: 'כרטיסי אשראי', until, month, open: !!until, age, missing,
      stale: month < due || openPull(credit, due) !== null || missing.length > 0 || (until !== null && age > LIMIT.bank) });
  }

  const bankTo = ok.filter(i => i.kind === 'bank' && i.range).reduce((d, i) => later(d, i.range.to), live(bank).reduce((d, b) => later(d, b.date), ''));
  if (bankTo) push('bank', 'bank', 'עו"ש', bankTo > today ? today : bankTo);

  live(pots).filter(p => p.kind === 'study' || p.kind === 'pension').forEach(p => push(`pot-${p.id}`, 'pot', p.name, p.asOf));
  if (latest && latest.asOf) push('prices', 'prices', 'מחירים ושער הדולר', latest.asOf);
  return out;
}
