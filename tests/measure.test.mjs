/* שינוי בין שני ימים על גרף, ותוכנית הגלגול של מספר. נתונים מומצאים. */
import { section, eq } from './lib.mjs';
import { diff, growth, indexAt, rollPlan } from '../js/engines/measure.js';

const data = [{ time: '2026-01-01', value: 10 }, { time: '2026-01-05', value: 21 }, { time: '2026-01-09', value: -100 }];

section('מדידה על גרף');
eq(diff(data, 0, 1), 11, 'הפרש: מהמוקדם למאוחר');
eq(diff(data, 1, 0), 11, 'הסדר בין הימים לא משנה');
eq(Math.round(growth(data, 0, 1) * 1e6) / 1e6, 10, 'מ-+10% ל-+21% זו תשואה של 10%');
eq(growth(data, 2, 2), null, 'מ-100%- אין תשואה');
eq(diff(data, 0, 5), null, 'יום שאינו בסדרה');
eq(indexAt(data, '2026-01-07'), 1, 'היום האחרון שלפניו');
eq(indexAt(data, '2025-12-31'), -1, 'לפני תחילת הסדרה');

section('גלגול מספר');
const moved = (a, b) => rollPlan(a, b).filter(x => x.from !== undefined).map(x => `${x.from}>${x.c}`).join();
eq(moved('₪1,234', '₪1,294'), '3>9', 'רק הספרה שהשתנתה');
eq(moved('₪999', '₪1,005'), 'null>1,9>0,9>0,9>5', 'ספרה שנוספה עולה בלי ערך קודם');
eq(moved(null, '₪12'), 'null>1,null>2', 'כניסה למסך');
eq(rollPlan('₪1', '₪2').map(x => x.c).join(''), '₪2', 'הטקסט החדש נשמר');
