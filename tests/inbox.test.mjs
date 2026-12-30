/* תיבת הקליטה של הדוח האוטומטי. נתונים מומצאים. */
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { section, ok, eq } from './lib.mjs';
import { unzip, inboxState, agentFile, goneKeys } from '../js/engines/inbox.js';
import { freshness } from '../js/engines/freshness.js';

section('תיבת הקליטה של IBKR');
const xml = '<FlexQueryResponse>שלום</FlexQueryResponse>';
eq(await unzip(new Uint8Array(gzipSync(xml))), xml, 'פותחים את מה שהרובוט כיווץ');

eq(inboxState(null, '2026-12-26'), null, 'בלי דוח בתיבה לא מציגים כלום');
const s = inboxState({ fetchedAt: '2026-12-26T05:00:00.000Z', keyExpires: '2027-01-10' }, '2026-12-29');
eq(JSON.stringify([s.fetched, s.age, s.quiet, s.keyDays, s.keyWarn]), JSON.stringify(['2026-12-26', 3, false, 12, true]), 'משבת לשלישי זה תקין, ומפתח שפג בקרוב מוזכר');
ok(inboxState({ fetchedAt: '2026-12-20T05:00:00Z' }, '2026-12-29').quiet, 'תשעה ימים בלי דוח = לא מגיע');
ok(!inboxState({ fetchedAt: '2026-12-29T05:00:00Z', keyExpires: '2027-12-01' }, '2026-12-29').keyWarn, 'מפתח רחוק לא מוזכר');
ok(inboxState({ fetchedAt: '2026-12-29T05:00:00Z', keyExpires: '2026-12-01' }, '2026-12-29').keyDays < 0, 'מפתח שפג');

const tx = [{ portfolio: 'IBKR', date: '2026-11-01' }];
const until = auto => freshness({ transactions: tx, auto, today: '2026-12-29' }).find(r => r.id === 'pf-IBKR').until;
const same = { status: 'ok', add: 0, updates: 0, portfolio: 'IBKR', to: '2026-12-28' };
eq(until(same), '2026-12-28', 'דוח ששווה למסד בלי שורות חדשות = מעודכן עד סופו');
eq(until({ ...same, add: 1 }), '2026-11-01', 'שורה שמחכה לאישור: עוד לא מעודכן');
eq(until({ ...same, status: 'mismatch' }), '2026-11-01', 'דוח שלא מתיישב לא מעדכן');

eq(JSON.stringify(agentFile([{ json: '{"id":"a"}' }])), JSON.stringify({ v: 1, proposals: [{ id: 'a' }] }), 'מסמכי ההצעות → אותו מבנה כמו הקובץ');
eq(agentFile([{ json: '{"id":"a"}' }, null]), null, 'מסמך חסר: לא טוענים חלקית');
eq(JSON.stringify(goneKeys({ a: { id: 'a', auto: true }, b: { id: 'b', auto: true }, c: { id: 'c' }, d: { id: 'd', auto: true, no: true } }, ['a'])), '["b"]', 'יורדת רק הצעה של הסוכן שכבר לא אצלו, ולא מה שנטען ביד או נדחה');

const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
const block = rules.slice(rules.indexOf('match /households/main/inbox/{id}'), rules.indexOf('match /households/main/{coll}/{id}'));
ok(/household\(\)\.get\('robots', \[\]\)/.test(block) && /id == 'ibkr'/.test(block) && !/allow read/.test(block), 'הרובוט כותב את ibkr, ולא קורא');
ok(/id == 'journal' &&/.test(block) && /\^journal-/.test(block), 'ואת הצעות היומן');
