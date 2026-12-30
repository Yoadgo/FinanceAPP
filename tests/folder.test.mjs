/* תיקיית הקליטה: מה מחכה. כל הנתונים מומצאים. */
import { section, eq } from './lib.mjs';
import { waiting, supported, MAX_AGE_DAYS } from '../js/engines/folder.js';

const now = Date.UTC(2026, 11, 30), day = 86400000;
const f = (name, hash, ago = 1) => ({ name, hash, lastModified: now - ago * day });
const names = list => list.map(x => x.name).join(',');

section('תיקיית הקליטה');
eq(['a.xls', 'b.XLSX', 'c.xml', 'd.pdf', '~$e.xlsx', '.f.xls', 'g.crdownload'].filter(supported).join(','), 'a.xls,b.XLSX,c.xml', 'רק קבצים שהקליטה יודעת לקרוא');
eq(names(waiting([f('new.xls', '1'), f('old.xls', '2', 3)], { now })), 'old.xls,new.xls', 'מהישן לחדש');
eq(names(waiting([f('a.xls', '1'), f('b.xls', '2')], { now, imported: new Set(['1']) })), 'b.xls', 'מה שנקלט לא חוזר');
eq(names(waiting([f('a.xls', '1'), f('b.xls', '2')], { now, settled: new Set(['2']) })), 'a.xls', 'מה שנגמר במכשיר לא חוזר');
eq(names(waiting([f('a.xls', '1', 2), f('a (1).xls', '1')], { now })), 'a.xls', 'אותו תוכן פעמיים = פעם אחת');
eq(waiting([f('a.xls', '1', MAX_AGE_DAYS + 1)], { now }).length, 0, 'קובץ ישן מאוד לא מוצג');
