/* ================================================================
   CHEQUES — שיקים בעו"ש (26.12.2026). כלל הבנק מסווג כל שיק כ"העברה",
   ולכן שיק שנפרע לא נספר כהוצאה ואף אחד לא שאל עליו. כאן מחליטים, בזמן
   קריאה ובלי לכתוב למסד:
     bounced  השיק וההחזרה שלו: אותו מספר, אותו סכום, סימן הפוך, וההחזרה
              לא לפני השיק. בכל הפרש ימים. לא נספר, גם אם סווג ביד.
     open     שיק שלא חזר ואף אחד לא אמר על מה הוא. מחכה ב"לסיווג".
   שיק שסווג ביד (קטגוריה אחרת) נשאר כמו שסווג. שיק שהוצג שוב אחרי
   החזרה הוא תנועה חדשה: כל החזרה סוגרת שיק אחד, הקרוב ביותר לפניה.
   ================================================================ */
export const CHEQUE = 'שיק';
const RETURN = /^החזרת שיק/;
const agorot = v => Math.round(Number(v || 0) * 100);

/* מספר השיק = קבוצת הספרות האחרונה בתיאור, בלי אפסים מובילים. */
export function chequeNo(r) {
  const m = String(r.desc || '').match(/(\d{3,})\s*$/);
  return m ? m[1].replace(/^0+/, '') || null : null;
}
const isCheque = r => r.category === CHEQUE || /^(משיכת|החזרת|הפקדת) שיק/.test(String(r.desc || ''));

/* → Map id → { state: 'bounced', no, partner } | { state: 'open', no } */
export function chequeStates(bank) {
  const out = new Map(), mine = (bank || []).filter(isCheque), back = r => RETURN.test(String(r.desc || ''));
  mine.filter(back).sort((a, b) => a.date.localeCompare(b.date)).forEach(r => {
    const no = chequeNo(r);
    if (!no) return;
    const from = mine.filter(x => !back(x) && !out.has(x.id) && chequeNo(x) === no && agorot(x.amount) === -agorot(r.amount) && x.date <= r.date)
      .sort((a, b) => b.date.localeCompare(a.date))[0];
    if (!from) return;
    out.set(r.id, { state: 'bounced', no, partner: from });
    out.set(from.id, { state: 'bounced', no, partner: r });
  });
  mine.filter(r => !out.has(r.id) && r.category === CHEQUE).forEach(r => out.set(r.id, { state: 'open', no: chequeNo(r) }));
  return out;
}

export const isBounced = (states, id) => { const x = states.get(id); return !!x && x.state === 'bounced'; };

/* שיק שחזר = שורה אחת של 0 במקום שתיים. rows = תנועות מ-bankEffective.
   מחזיר { row } לתנועה רגילה, { row, bounced: { no, amount, out, back } } לשיק. */
export function mergeBounced(rows) {
  const seen = new Set();
  return rows.flatMap(row => {
    const c = row.cheque;
    if (seen.has(row.id)) return [];
    if (!c || c.state !== 'bounced') return [{ row }];
    seen.add(c.partner.id);
    const [first, last] = RETURN.test(String(row.desc || '')) ? [c.partner, row] : [row, c.partner];
    return [{ row, bounced: { no: c.no, amount: Math.abs(row.amount), out: first.date, back: last.date } }];
  });
}
