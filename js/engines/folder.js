/* מה בתיקיית הקליטה מחכה. טהור: רשימת קבצים ← אילו להציג.
   קובץ כבר טופל אם נקלט (hash במסד) או שהמכשיר זוכר שלא היה בו מה להוסיף / שהוסר. */
export const MAX_AGE_DAYS = 45;
const SUPPORTED = /\.(xls|xlsx|xml)$/i;

/* קובץ זמני של אקסל (~$) וקובץ מוסתר לא נקראים */
export const supported = name => SUPPORTED.test(name) && !/^(~\$|\.)/.test(name);

export const recent = (lastModified, now) => now - lastModified <= MAX_AGE_DAYS * 86400000;

/* files = [{name, lastModified, hash}] ← מה שמחכה, מהישן לחדש, בלי אותו תוכן פעמיים */
export function waiting(files, { imported = new Set(), settled = new Set(), now = Date.now() } = {}) {
  const seen = new Set();
  return files
    .filter(f => supported(f.name) && recent(f.lastModified, now))
    .sort((a, b) => a.lastModified - b.lastModified || a.name.localeCompare(b.name))
    .filter(f => {
      if (imported.has(f.hash) || settled.has(f.hash) || seen.has(f.hash)) return false;
      seen.add(f.hash);
      return true;
    });
}
