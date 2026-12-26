/* ================================================================
   TRADE RULES — הכללים מול טרייד אחד מהיומן. טהור.
   (יועד, 26.12.2026: לא בתוך עמוד הטרייד, אלא במסך שנפתח משמאל,
   "כפוף להמשך פיתוח".) הכללים והספים לקוחים מההמלצות של תחקיר 2026;
   הם עוד לא אושרו אחד אחד, ולכן הרשימה כאן היא נקודת פתיחה.

   כל כלל מחזיר { id, label, state, text }:
     ok — הטרייד עמד בכלל · no — לא עמד · unknown — אין ביומן מספיק
     כדי לדעת · na — עוד לא רלוונטי לטרייד הזה.
   לא מנחשים: סטופ שלא נרשם הוא "לא ידוע" בטרייד מלפני היומן, ו"לא"
   רק בטרייד שהיומן כבר חייב בו סטופ.
   ================================================================ */
export const RULES = { nearStop: 0.04, minSize: 5000, cooldown: 5, protectAt: 0.10 };

const DAY = 86400000;
/* ימי חול (שני עד שישי) אחרי from ועד to כולל. חגים בארה"ב לא מנוכים. */
export function weekdaysBetween(from, to) {
  let n = 0;
  for (let d = Date.parse(`${from}T00:00:00Z`) + DAY, z = Date.parse(`${to}T00:00:00Z`); d <= z; d += DAY) { const w = new Date(d).getUTCDay(); if (w !== 0 && w !== 6) n++; }
  return n;
}

const pc = v => `${(v * 100).toFixed(1)}%`, whole = v => `${Math.round(v * 100)}%`, usd = v => `$${Math.round(v).toLocaleString('en-US')}`, p2 = v => `$${v.toFixed(2)}`, dm = d => `${+d.slice(8)}.${+d.slice(5, 7)}`;

/* t — טרייד מ-journalView · list — כל הטריידים (לבדיקת חזרה מהירה לאותו נייר) */
export function tradeRules(t, list = []) {
  if (!t || t.pending || !t.active) return [];
  const R = (id, label, state, text) => ({ id, label, state, text }), risk = t.risk || { state: 'missing' }, out = [];
  const prices = (t.stops || []).filter(e => e.stop && e.stop.state !== 'none' && e.stop.price > 0).map(e => ({ date: e.date, price: e.stop.price }));

  /* 1. סטופ עד יום הכניסה */
  const had = risk.state === 'known' || risk.state === 'above';
  out.push(R('stopDay', 'סטופ נרשם עד יום הכניסה', had ? 'ok' : risk.state === 'missing' && t.legacy ? 'unknown' : 'no',
    had ? 'היה סטופ ביום הכניסה.' : risk.state === 'late' ? 'הסטופ הראשון נרשם אחרי יום הכניסה.' : risk.state === 'none' ? 'נכנסת בלי סטופ, בכוונה.' : t.legacy ? 'הטרייד מלפני היומן, ואין בו סטופים.' : 'לא נרשם סטופ.'));

  /* 2. הסטופ הראשון קרוב */
  const far = risk.state === 'known' ? risk.perShare / risk.price : null;
  out.push(R('stopNear', `הסטופ הראשון עד ${whole(RULES.nearStop)} מהכניסה`, far === null ? 'unknown' : far <= RULES.nearStop + 1e-9 ? 'ok' : 'no',
    far === null ? (risk.state === 'above' ? 'הסטופ הראשון לא מתחת למחיר הקנייה, ולכן אין מרחק למדוד.' : 'אין סטופ מיום הכניסה, ולכן המרחק לא ידוע.') : `הסטופ הראשון ${p2(risk.stop)}, במרחק ${pc(far)} מהכניסה ב-${p2(risk.price)}.`));

  /* 3. הסטופ רק עולה */
  const downs = [];
  prices.forEach((s, i) => { if (i && s.price < prices[i - 1].price - 1e-9) downs.push(`ב-${dm(s.date)} הסטופ ירד מ-${p2(prices[i - 1].price)} ל-${p2(s.price)}.`); });
  out.push(R('stopUp', 'הסטופ רק עולה', !prices.length ? 'unknown' : downs.length ? 'no' : 'ok',
    !prices.length ? 'אין סטופים רשומים.' : downs.length ? downs.join(' ') : prices.length === 1 ? 'נרשם סטופ אחד, והוא לא ירד.' : `${prices.length} סטופים נרשמו, ואף אחד לא ירד.`));

  /* 4. לא באותו יום */
  out.push(R('sameDay', 'לא פותחים וסוגרים באותו יום', t.sameDay ? 'no' : 'ok', t.sameDay ? 'הטרייד נפתח ונסגר באותו יום.' : 'הטרייד נמשך יותר מיום.'));

  /* 5. חזרה מהירה לאותו נייר, באותה קבוצת תיקים */
  const before = list.filter(x => x !== t && !x.pending && x.symbol === t.symbol && x.accounts[0] === t.accounts[0] && !x.open && x.end <= t.start && x.start < t.start).sort((a, b) => b.end.localeCompare(a.end))[0];
  const gap = before ? weekdaysBetween(before.end, t.start) : null;
  out.push(R('cooldown', `${RULES.cooldown} ימי מסחר לפני חזרה לאותו נייר`, gap === null || gap >= RULES.cooldown ? 'ok' : 'no',
    gap === null ? 'אין טרייד קודם בנייר הזה.' : gap === 0 ? `הטרייד הקודם נסגר באותו יום, ${dm(before.end)}.` : `הטרייד הקודם נסגר ב-${dm(before.end)}, ${gap === 1 ? 'יום חול אחד' : `${gap} ימי חול`} לפני הכניסה.`));

  /* 6. רצפת גודל */
  const size = t.size ? t.size.max : null;
  out.push(R('minSize', `גודל של ${usd(RULES.minSize)} ומעלה`, size === null ? 'unknown' : size >= RULES.minSize ? 'ok' : 'no', size === null ? 'הגודל לא ידוע (העברה בין תיקים).' : `הגודל ${t.size.sure ? '' : 'עד '}${usd(size)}.`));

  /* 7. אחרי רווח של 10%: הסטופ לפחות במחיר הקנייה. רק בטרייד פתוח: בסגור לא ידוע
     איפה היה הסטופ ביום שבו הרווח הגיע לשם */
  const top = size && t.peak !== null && t.peak !== undefined ? t.peak / size : null, last = prices[prices.length - 1] || null, label = `אחרי רווח של ${whole(RULES.protectAt)}: הסטופ לפחות במחיר הקנייה`;
  if (!t.open) out.push(R('protect', label, 'unknown', 'בטרייד סגור לא ידוע איפה היה הסטופ ביום שבו הרווח הגיע לשם.'));
  else if (top === null) out.push(R('protect', label, 'unknown', 'הגודל לא ידוע, ולכן גם אחוז הרווח בשיא.'));
  else if (top < RULES.protectAt) out.push(R('protect', label, 'na', `הרווח בשיא ${pc(top)}, עוד לא ${whole(RULES.protectAt)}.`));
  else out.push(R('protect', label, last && last.price >= t.avgBuy - 1e-9 ? 'ok' : 'no', last ? `הרווח בשיא ${pc(top)}. הסטופ ${p2(last.price)}, והקנייה בממוצע ${p2(t.avgBuy)}.` : `הרווח בשיא ${pc(top)}, ואין סטופ רשום.`));
  return out;
}
