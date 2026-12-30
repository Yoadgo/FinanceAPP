/* ================================================================
   INBOX — הדוח שהרובוט של IBKR הניח ב-inbox/ibkr. טהור.
   כאן רק פתיחה ומצב: מתי הגיע, ומתי פג המפתח. הבדיקה מול המסד היא
   planIbkr, אותה אחת כמו בקובץ שנגרר ביד.
   ================================================================ */
import { daysOld } from './freshness.js';

export const QUIET_DAYS = 4;         // הרובוט רץ ג'–ש': בין שבת לשלישי 3 ימים בלי דוח זה תקין
export const KEY_WARN_DAYS = 30;

/* בתים מכווצים (gzip) ← טקסט ה-XML */
export async function unzip(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).text();
}

/* ── הצעות של סוכן היומן ── הרובוט מניח מסמך לכל הצעה (inbox/journal-<מזהה>) ואחריהם
   את הרשימה (inbox/journal = { hash, ids }). docs — המסמכים לפי הרשימה; אם אחד חסר
   או לא נקרא מחזירים null, ומנסים שוב בטעינה הבאה. */
export function agentFile(docs) {
  try {
    const proposals = docs.map(d => JSON.parse(d.json));
    return { v: 1, proposals };
  } catch { return null; }
}
/* מפתחות בתיבת ההצעות שהגיעו מהסוכן וכבר לא ברשימה שלו (תוקנו או נדחו בשיחה איתו).
   מה שיועד דחה נשאר כמו שהוא. */
export function goneKeys(items, ids) {
  const live = new Set(ids);
  return Object.entries(items || {}).filter(([, p]) => p && p.auto && !p.no && !p.gone && !live.has(p.id)).map(([k]) => k);
}

export function inboxState(doc, today) {
  if (!doc) return null;                                   // הרובוט עוד לא הוגדר: לא מציגים כלום
  const fetched = String(doc.fetchedAt || '').slice(0, 10);
  const age = fetched ? daysOld(fetched, today) : null;
  const keyDays = doc.keyExpires ? Math.round((Date.parse(doc.keyExpires) - Date.parse(today)) / 86400000) : null;
  return {
    fetched, age, quiet: age === null || age > QUIET_DAYS,
    keyDays, keyWarn: keyDays !== null && keyDays <= KEY_WARN_DAYS,
  };
}
