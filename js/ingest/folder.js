/* ================================================================
   תיקיית הקליטה: המשתמש בוחר פעם אחת את "הורדות/FinanceAPP",
   והאפליקציה קוראת ממנה לבד (File System Access, כרום במחשב).
   קריאה בלבד. ההרשאה והבחירה נשמרות במכשיר, לא במסד.
   ================================================================ */
import { sha256Hex } from '../engines/hash.js';
import { waiting, supported, recent } from '../engines/folder.js';

const DB = 'financeapp-folder', STORE = 'handles', KEY = 'intake', SETTLED = 'ingest:folder:settled';
const KEEP = 300;

export const available = () => typeof window.showDirectoryPicker === 'function';

function idb(mode, run) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction(STORE, mode), req = run(tx.objectStore(STORE));
      tx.oncomplete = () => { open.result.close(); resolve(req.result); };
      tx.onerror = () => { open.result.close(); reject(tx.error); };
    };
  });
}

/* {handle, state: 'granted' | 'prompt' | 'denied'} או null כשעוד לא נבחרה תיקייה */
export async function current() {
  if (!available()) return null;
  const handle = await idb('readonly', s => s.get(KEY)).catch(() => null);
  if (!handle) return null;
  return { handle, state: await handle.queryPermission({ mode: 'read' }) };
}

/* שתי הפעולות האלה חייבות לבוא מלחיצה */
export async function choose() {
  const handle = await window.showDirectoryPicker({ id: 'financeapp', startIn: 'downloads' });
  await idb('readwrite', s => s.put(handle, KEY));
  return handle;
}
export const allow = handle => handle.requestPermission({ mode: 'read' });

export function settled() {
  try { return new Set(JSON.parse(localStorage.getItem(SETTLED) || '[]')); } catch { return new Set(); }
}
function save(set) {
  try { localStorage.setItem(SETTLED, JSON.stringify([...set].slice(-KEEP))); } catch { /* אין אחסון: הקובץ פשוט יוצג שוב */ }
}
export function settle(hash, on = true) {
  const set = settled();
  set.delete(hash);
  if (on) set.add(hash);
  save(set);
}
export const forgetSettled = () => save(new Set());

/* הקבצים שמחכים, כקובצי File */
export async function pending(handle, imported) {
  const files = [], now = Date.now();
  for await (const entry of handle.values()) {
    if (entry.kind !== 'file' || !supported(entry.name)) continue;
    const file = await entry.getFile();
    if (!recent(file.lastModified, now)) continue;
    files.push({ name: file.name, lastModified: file.lastModified, hash: await sha256Hex(new Uint8Array(await file.arrayBuffer())), file });
  }
  return waiting(files, { imported, settled: settled(), now }).map(f => f.file);
}
