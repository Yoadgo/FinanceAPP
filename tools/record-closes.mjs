/* רושם את סגירת היום לקובץ data/closes-{YEAR}.json. רץ ב-GitHub Actions
   (.github/workflows/closes.yml), בלי תלויות ובלי מפתחות.
   המקור: אותו גיליון מחירים שהאפליקציה קוראת. איזה יום זה — לפי זמן
   העסקה שבגיליון (closeTarget), לא לפי השעון. עותק ישן = מנסים שוב. */
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { PRICES_URL, PRICES_RANGE } from '../js/config.js';
import { parseCsv } from '../js/ingest/csv.js';
import { parsePricesSheet } from '../js/engines/pricesSheet.js';
import { closeTarget, closesFrom, expectedTradeDate, addToFile, historyForSymbol } from '../js/engines/closes.js';

const TRIES = 8, WAIT_MS = 30000;
const expected = expectedTradeDate();
let p = null;
for (let i = 0; i < TRIES; i++) {
  if (i) await new Promise(r => setTimeout(r, WAIT_MS));
  try {
    const res = await fetch(`${PRICES_URL}&range=${PRICES_RANGE}&cb=${Date.now()}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const q = parsePricesSheet(parseCsv(await res.text()));
    /* נייר יכול להיות "בטעינה" בניסיון אחד ומוכן בבא — מאחדים בתוך אותו יום */
    if (q.tradeAt && p && q.tradeAt.date === p.tradeAt.date) { q.latest = { ...p.latest, ...q.latest }; q.fx = { ...p.fx, ...q.fx }; }
    if (q.tradeAt && (!p || q.tradeAt.date >= p.tradeAt.date)) p = q;
    console.log(`ניסיון ${i + 1}: עסקה אחרונה ${q.tradeAt ? q.tradeAt.date : 'לא ידועה'}`);
    if (p && p.tradeAt.date >= expected && Object.keys(p.latest).length >= p.symbols) break;
  } catch (e) { console.log(`ניסיון ${i + 1}: ${e.message}`); }
}
if (!p) { console.error('הגיליון לא החזיר מחירים עם זמן עסקה'); process.exit(1); }

try { await backfillNew(p.latest); } catch (e) { console.log(`היסטוריה: ${e.message}`); }

const target = closeTarget(p.tradeAt);
/* derive = הסגירה הקודמת מחושבת מהשינוי. לקובץ נכנסות רק סגירות ממש. */
if (!target || target.mode !== 'price') { console.log('אין סגירה סופית לרשום'); process.exit(0); }

const year = Number(target.date.slice(0, 4)), path = `data/closes-${year}.json`;
const file = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : { year, closes: {}, fx: {} };
/* שער רק אם המחירים של היום: בחג או בעותק ישן השער לא שייך ליום המסחר */
const fx = p.fx.USDILS && target.date === expected ? [{ date: target.date, rate: p.fx.USDILS.rate }] : [];
const added = addToFile(file, closesFrom(p.latest, target), fx);
if (added) { mkdirSync('data', { recursive: true }); writeFileSync(path, serialize(file)); }
console.log(`${target.date}: נוספו ${added}`);

/* נייר שנוסף לגיליון ואינו באינדקס: מושכים פעם אחת את כל ההיסטוריה שלו.
   כישלון לא עוצר את הסגירה היומית, והלילה הבא מנסה שוב. */
async function backfillNew(latest) {
  const path = 'data/history/index.json';
  const index = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {};
  const fresh = Object.keys(latest).filter(s => /^[A-Z]{1,5}$/.test(s) && index[s] === undefined);
  if (!fresh.length) return;
  mkdirSync('data/history', { recursive: true });
  const got = await sheetHistory(fresh);
  fresh.forEach(sym => {
    if (!got[sym]) { console.log(`${sym}: ההיסטוריה עוד בטעינה, ננסה בלילה הבא`); return; }
    const h = historyForSymbol(got[sym], knownCloses(sym)), days = Object.keys(h).sort();
    if (!days.length) return;
    writeFileSync(`data/history/${sym}.json`, `${JSON.stringify(h)}\n`);
    index[sym] = days[0];
    console.log(`${sym}: היסטוריה מ-${days[0]}, ${days.length} ימים`);
  });
  const body = Object.keys(index).sort().map(s => `  ${JSON.stringify(s)}: ${JSON.stringify(index[s])}`);
  writeFileSync(path, `{\n${body.join(',\n')}\n}\n`);
}

/* כל ההיסטוריה מהפרסום, בבקשה אחת. לפעמים חוזר "מתבצעת טעינה..." לחלק
   מהניירות — אוספים מה שהגיע ומנסים שוב. סדרה שלא מסתיימת ביום מסחר קרוב
   נחשבת קטועה ולא נשמרת. */
async function sheetHistory(syms) {
  const out = {}, range = PRICES_RANGE.replace(/\d+$/, '5000');
  for (let i = 0; i < 15 && syms.some(s => !out[s]); i++) {
    if (i) await new Promise(r => setTimeout(r, 10000));
    try {
      const res = await fetch(`${PRICES_URL}&range=${range}&cb=${Date.now()}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const { history } = parsePricesSheet(parseCsv(await res.text()));
      syms.forEach(s => {
        const rows = history[s];
        if (rows && Date.parse(expected) - Date.parse(rows[rows.length - 1][0]) <= 5 * 86400000) out[s] = rows;
      });
    } catch (e) { console.log(`היסטוריה, ניסיון ${i + 1}: ${e.message}`); }
  }
  return out;
}
function knownCloses(sym) {
  const out = {};
  readdirSync('data').filter(f => /^closes-\d{4}\.json$/.test(f)).forEach(f => {
    const j = JSON.parse(readFileSync(`data/${f}`, 'utf8'));
    Object.entries((j.closes || {})[sym] || {}).forEach(([k, v]) => { out[`${j.year}-${k}`] = v; });
  });
  return out;
}

/* שורה לכל נייר — כדי שההבדל בין לילה ללילה יהיה קריא ב-GitHub */
function serialize(f) {
  const line = o => JSON.stringify(Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1))));
  const syms = Object.keys(f.closes).sort().map(s => `  ${JSON.stringify(s)}: ${line(f.closes[s])}`);
  return `{"year": ${f.year}, "closes": {\n${syms.join(',\n')}\n},\n"fx": ${line(f.fx)}}\n`;
}
