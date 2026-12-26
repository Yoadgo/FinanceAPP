/* שם שנמחק מה-import ועוד בשימוש מפיל מסך רק כשפותחים אותו (26.12.2026,
   "על מה הוצאנו" נפל כך באוויר). הבדיקה: כל פונקציה משותפת שקוראים לה
   בקובץ, יובאה אליו או הוגדרה בו. */
import { readdirSync, readFileSync } from 'node:fs';
import { section, eq } from './lib.mjs';

const root = new URL('../js/', import.meta.url);
const files = readdirSync(root, { recursive: true }).map(String).filter(f => f.endsWith('.js'));
const SHARED = ['ui/dom.js', 'ui/components.js', 'ui/explain.js', 'core/format.js', 'core/routes.js', 'screens/spend/common.js', 'engines/month.js'];
const read = f => readFileSync(new URL(f, root), 'utf8');
const names = [...new Set(SHARED.flatMap(f => [...read(f).matchAll(/export (?:async )?(?:function|const) (\w+)/g)].map(m => m[1])))];

section('ייבוא — כל פונקציה משותפת שבשימוש יובאה');
{
  const missing = [];
  files.forEach(f => {
    const code = read(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '');
    names.forEach(n => {
      if (!new RegExp(`(?<![\\w.$'"])${n}\\(`).test(code)) return;
      const known = new RegExp(`import[^;]*\\b${n}\\b[^;]*from|(?:const|let|function)\\s+${n}\\b|[,{(]\\s*${n}\\s*(?:=(?!=)|[,})])|\\b${n}\\s*=(?!=)`).test(code);
      if (!known) missing.push(`${f}: ${n}`);
    });
  });
  eq(missing.join(', '), '', 'אין שם חסר');
}
