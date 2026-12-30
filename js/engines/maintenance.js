/* ================================================================
   MAINTENANCE — תחזוקה: אילו נתונים מגיעים, ומה מצב הסוכנים. טהור.

   השיטה (כמו בסוכן הלימודים): המתזמר הוא קוד, לא מודל. רשימה אחת
   של תתי-סוכנים, ולכל אחד שלב, תדירות, מה אמור להגיע ממנו, ומה לא
   קורה בלעדיו. הסוכנים רצים במקומות שונים (Claude, GitHub, הדפדפן),
   ולכן לא מפעילים אותם מכאן: בודקים שהתוצר הגיע ("בדיקת תוצאה").

   נורות: green תקין · yellow מאחר או מחכה לך · red תקלה או איחור כפול
   · gray לא הוקם, לפי בקשה, או שאין ממה לדעת. לא מנחשים "רץ" בלי ראיה.
   ================================================================ */
import { LIMIT, daysOld, ageText } from './freshness.js';
import { QUIET_DAYS, inboxState } from './inbox.js';

export const DOC_DAYS = [4, 16, 27];          // המשימה המתוזמנת של סוכן המסמכים
export const CLOSES_LIMIT = 4;                // סוף שבוע וחג
export const STAGES = [['collect', 'איסוף'], ['prepare', 'הכנה'], ['approve', 'אישור שלך'], ['check', 'בדיקה']];
const RANK = { gray: 0, green: 1, yellow: 2, red: 3 };
export const worst = lights => lights.reduce((a, b) => (RANK[b] > RANK[a] ? b : a), 'gray');

const dm = iso => (iso ? `${Number(iso.slice(8, 10))}.${Number(iso.slice(5, 7))}` : '');

export function nextDocRun(today) {
  const [y, m, d] = today.split('-').map(Number), next = DOC_DAYS.find(x => x >= d);
  return new Date(Date.UTC(y, m - 1 + (next ? 0 : 1), next || DOC_DAYS[0])).toISOString().slice(0, 10);
}

/* היום האחרון שיש לו סגירה בקובץ הלילי: { closes: { SYM: { 'MM-DD': x } }, year } */
export function lastClose(file) {
  let last = '';
  Object.values((file && file.closes) || {}).forEach(c => Object.keys(c).forEach(k => { if (k > last) last = k; }));
  return last ? `${file.year}-${last}` : null;
}

/* שורה של freshness → נורה. איחור כפול מהמותר = אדום. */
function lightOf(r) {
  if (!r.stale) return 'green';
  return r.age !== null && r.age > LIMIT[r.kind] * 2 ? 'red' : 'yellow';
}

function sourceRow(r, today) {
  const age = r.until ? `עד ${dm(r.until)} · ${ageText(r.age)}` : 'אין תאריך';
  const base = { id: r.id, name: r.label, light: lightOf(r), until: age, href: '#/ingest/upload' };
  const run = `הריצה הבאה ${dm(nextDocRun(today))}`;
  if (r.id === 'bank') return { ...base, via: 'סוכן המסמכים', next: run };
  if (r.id === 'credit') {
    const n = r.missing.length;
    return { ...base, via: 'סוכן המסמכים', next: run, until: n ? `חסר פירוט ${n === 1 ? 'של כרטיס אחד' : `של ${n} כרטיסים`}` : r.open ? 'החיוב נקלט לפני שנסגר' : `חיוב חודש ${Number(r.month.slice(5))} נקלט` };
  }
  if (r.kind === 'pot') return { ...base, via: 'סוכן המסמכים (ב-16)', next: run, href: `#/save/funds/${r.id.slice(4)}`, until: r.until ? `נכון ל-${dm(r.until)}` : 'אין תאריך' };
  if (r.kind === 'prices') return { ...base, via: 'גיליון Google', next: 'כל 2 דקות במסחר', href: '#/ingest/prices' };
  return { ...base, via: 'קובץ מהברוקר', next: `מותר עד ${LIMIT.broker} יום` };
}

/* הדוח האוטומטי של IBKR. doc = inbox/ibkr, verdict = בדיקתו מול המסד. */
function robotState(doc, verdict, today) {
  if (!doc) return { light: 'gray', msg: 'בנוי, עוד לא הוגדר', last: '' };
  const s = inboxState(doc, today), last = s.fetched ? `דוח אחרון ${dm(s.fetched)}` : '';
  if (verdict && verdict.status !== 'ok') return { light: 'red', msg: 'הדוח נעצר בבדיקה', last, issue: ['הדוח מ-IBKR לא תואם למסד', verdict.why || 'צריך לפתוח ולבדוק', 'התיק ב-IBKR לא מתעדכן', 'לפתוח את הקליטה', '#/ingest/upload'] };
  if (s.quiet) return { light: s.age === null || s.age > QUIET_DAYS * 2 ? 'red' : 'yellow', msg: 'הדוח לא מגיע', last, issue: ['הדוח מ-IBKR לא הגיע', 'ההרצה ב-GitHub לא רצה או נכשלה', 'התיק ב-IBKR לא מתעדכן', 'לבדוק את ההרצה ב-GitHub', null] };
  if (s.keyWarn) return { light: 'yellow', msg: s.keyDays < 0 ? 'המפתח פג' : `המפתח פג בעוד ${s.keyDays} ימים`, last, issue: ['המפתח של IBKR עומד לפוג', 'מפתח Flex תקף לזמן מוגבל', 'הדוח האוטומטי ייעצר', 'ליצור חדש ב-IBKR ולהחליף ב-GitHub', null] };
  return { light: 'green', msg: 'הדוח מגיע', last };
}

/**
 * rows — פלט freshness(). failed — { שם הטעינה: הודעה } למה שלא נקרא.
 * files — כמה קבצים מחכים בתיקיית הקליטה (null = לא מחוברת במכשיר).
 * proposals — הצעות ליומן שמחכות (null = לא נקרא). closes — היום האחרון בקובץ הסגירות.
 * agentBox — inbox/journal. ibkr — inbox/ibkr.
 */
export function maintenance({ rows = [], today, ibkr = null, verdict = null, agentBox = null, files = null, proposals = null, closes = null, failed = {} }) {
  const issues = [];
  const issue = (light, who, what, why, impact, todo, href = null) => issues.push({ light, who, what, why, impact, todo, href });

  const sources = rows.map(r => sourceRow(r, today));
  const robot = robotState(ibkr, verdict, today);
  sources.push({ id: 'ibkr-auto', name: 'דוח IBKR אוטומטי', via: 'רובוט לילי', light: robot.light, until: robot.last || robot.msg, next: 'ג׳–ש׳ בבוקר', href: '#/ingest/upload' });
  const closeAge = closes ? daysOld(closes, today) : null;
  const closeLight = closeAge === null ? 'gray' : closeAge <= CLOSES_LIMIT ? 'green' : closeAge <= CLOSES_LIMIT * 2 ? 'yellow' : 'red';
  sources.push({ id: 'closes', name: 'סגירות יומיות', via: 'GitHub, בלילה', light: closeLight, until: closes ? `עד ${dm(closes)} · ${ageText(closeAge)}` : 'לא נקרא', next: 'כל לילה', href: '#/ingest/prices' });

  const agent = (id, stage, name, when, state) => ({ id, stage, name, when, light: state.light, msg: state.msg, last: state.last || '' });
  const agents = [];

  /* סוכן המסמכים: בנק, אשראי וקופות */
  const mine = sources.filter(s => s.id === 'bank' || s.id === 'credit' || s.id.startsWith('pot-'));
  const late = mine.filter(s => s.light !== 'green');
  const docs = !mine.length ? { light: 'gray', msg: 'עוד אין נתונים' } : !late.length ? { light: 'green', msg: 'עו"ש, אשראי וקופות מעודכנים' }
    : { light: worst(late.map(s => s.light)), msg: `לא הגיע: ${late.map(s => s.name).join(', ')}` };
  agents.push(agent('docs', 'collect', 'סוכן המסמכים', '4, 16, 27 בערב', { ...docs, last: `הריצה הבאה ${dm(nextDocRun(today))}` }));
  if (late.length) issue(docs.light, 'סוכן המסמכים', docs.msg, 'עוד לא ידוע אם רץ: רואים רק שהנתון לא נקלט. בדרך כלל חסרה התחברות או אישור', 'הבית, החיסכון והצפי החודשי חסרים', 'לפתוח את השרשור של הסוכן ולכתוב "מחובר", ואז לאשר בקליטה', '#/ingest/upload');

  agents.push(agent('ibkr', 'collect', 'רובוט IBKR', 'ג׳–ש׳ בבוקר', robot));
  if (robot.issue) issue(robot.light, 'רובוט IBKR', ...robot.issue);

  const px = sources.filter(s => s.id === 'prices' || s.id === 'closes');
  const pxLight = worst(px.map(s => s.light)), pxBad = px.filter(s => s.light === 'yellow' || s.light === 'red');
  agents.push(agent('prices', 'collect', 'מחירים וסגירות', 'כל הזמן ובלילה', { light: pxLight, msg: pxBad.length ? `לא עדכני: ${pxBad.map(s => s.name).join(', ')}` : pxLight === 'gray' ? 'לא נקרא' : 'הכול הגיע' }));
  if (pxBad.length) issue(pxLight, 'מחירים', `לא עדכני: ${pxBad.map(s => s.name).join(', ')}`, 'הגיליון לא התרענן, או שההרצה הלילית ב-GitHub נעצרה', 'שווי התיק והגרפים לא עדכניים', 'לבדוק ב"מקורות מחיר"', '#/ingest/prices');

  /* יומן המסחר: בלי דיווח ריצה אין ראיה שרץ, ולכן רק מה שמחכה ממנו */
  agents.push(agent('journal', 'prepare', 'סוכן יומן המסחר', 'ג׳–ש׳ 07:42', proposals ? { light: 'green', msg: proposals === 1 ? 'הביא הצעה שמחכה לך' : `הביא ${proposals} הצעות שמחכות לך` } : { light: 'gray', msg: 'אין הצעות. עוד לא מדווח על ריצה' }));
  agents.push(agent('upload', 'prepare', 'העלאת ההצעות לאתר', 'אחרי כל ריצה', agentBox ? { light: 'green', msg: 'ההצעות מגיעות לבד' } : { light: 'gray', msg: 'מחכה להגדרת הרובוט. בינתיים טוענים קובץ ביומן' }));

  agents.push(agent('files', 'approve', 'קבצים לאישור', 'כשמגיע קובץ', files === null ? { light: 'gray', msg: 'תיקיית הקליטה לא מחוברת במכשיר הזה' }
    : files ? { light: 'yellow', msg: files === 1 ? 'קובץ אחד מחכה' : `${files} קבצים מחכים` } : { light: 'green', msg: 'אין קבצים מחכים' }));
  if (files) issue('yellow', 'קליטה', files === 1 ? 'קובץ אחד מחכה לאישור' : `${files} קבצים מחכים לאישור`, 'שום קובץ לא נכנס בלי לחיצה שלך', 'הנתונים שבו עוד לא במסד', 'לאשר במסך הקליטה', '#/ingest/upload');
  if (verdict && verdict.status === 'ok' && verdict.add + verdict.updates) issue('yellow', 'קליטה', 'דוח IBKR מחכה לאישור', 'שום דוח לא נכנס בלי לחיצה שלך', 'התנועות שבו עוד לא במסד', 'לאשר במסך הקליטה', '#/ingest/upload');

  agents.push(agent('proposals', 'approve', 'הצעות ליומן', 'אחרי ריצה', proposals === null ? { light: 'gray', msg: 'לא נקרא' }
    : proposals ? { light: 'yellow', msg: proposals === 1 ? 'הצעה אחת מחכה' : `${proposals} הצעות מחכות` } : { light: 'green', msg: 'אין הצעות מחכות' }));
  if (proposals) issue('yellow', 'יומן מסחר', proposals === 1 ? 'הצעה אחת מחכה לאישור' : `${proposals} הצעות מחכות לאישור`, 'הצעה לא נכנסת ליומן בלי אישור', 'התיעוד של הטריידים חסר', 'לאשר או לדחות ביומן', '#/invest/journal');

  /* מקורות שאין סוכן שמביא אותם (קובץ איביאי ביד) */
  sources.filter(s => s.id.startsWith('pf-') && s.light !== 'green').forEach(s => issue(s.light, s.name, `${s.name} לא עודכן: ${s.until}`, 'קובץ התנועות מגיע רק כשמורידים אותו', 'התיק מוצג בלי התנועות האחרונות', 'להוריד קובץ מהברוקר ולגרור לקליטה', '#/ingest/upload'));

  const errors = Object.entries(failed);
  errors.forEach(([name, message]) => issue('red', 'הדשבורד', `לא נקרא: ${name}`, message, 'המצב שלו לא ידוע', 'לרענן את העמוד. אם חוזר, לבדוק חיבור והרשאה'));
  agents.push(agent('outcome', 'check', 'בדיקת תוצאה', 'בכל פתיחה', errors.length ? { light: 'red', msg: `${errors.length} טעינות נכשלו` } : { light: 'green', msg: `בדקה ${sources.length} מקורות` }));
  agents.push(agent('auditor', 'check', 'מבקר נתונים', 'לפי בקשה', { light: 'gray', msg: 'אחרי שינוי בחישוב כספי' }));

  issues.sort((a, b) => RANK[b.light] - RANK[a.light]);
  const known = sources.filter(s => s.light !== 'gray');
  return {
    sources, agents, issues,
    waiting: issues.filter(i => i.light === 'yellow').length,
    faults: issues.filter(i => i.light === 'red').length,
    fresh: known.filter(s => s.light === 'green').length, known: known.length,
    nextRun: nextDocRun(today),
  };
}
