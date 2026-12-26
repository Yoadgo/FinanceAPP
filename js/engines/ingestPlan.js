/* ================================================================
   INGEST PLAN — "מה יקרה אם נקלוט את הקובץ הזה". פונקציה טהורה.

   מקבלת את תוכן הקובץ ואת מה שכבר במסד, ומחזירה תוכנית: אילו שורות
   ייכתבו, כמה ידולגו ולמה, ואילו אזהרות. **שום דבר לא נכתב כאן.**
   המסך מציג את התוכנית (חוק UX 5: "כל פעולת כתיבה מראה מה היא תעשה
   לפני שהיא עושה"), ורק אחרי אישור store.putMany כותב אותה.

   ארבעת הכללים שאין להפר (אפיון, "קליטת קבצים"):
   1. טביעת אצבע לכל שורה + מונה מופעים.
   2. קליטה אידמפוטנטית — אותו קובץ פעמיים = אפס שורות חדשות
      (גיבוב תוכן + מזהי מסמך דטרמיניסטיים).
   3. שורה שלא הובנה לא נזרקת ולא מנוחשת — status: 'pending'.
   4. סכום מקטע מוצהר = סכום שורותיו. מקטע אחד לא מאוזן פוסל את
      הקובץ כולו: קליטה חלקית גרועה מאי-קליטה.

   הלוגיקה הוסבה מ-ingestInbox_ (v3, apps-script/ingest.gs), שרצה
   בייצור על 574 שורות אשראי ב-5.9.2026 בהתאמה של 9/9 מול הבנק.
   ================================================================ */
import { parseCreditSheet, parseNote, withOccurrence, diffAgainstExisting } from './creditParser.js';
import { parseBankSheet, isBankSheet, withBankOccurrence } from './bankParser.js';
import { normMerchant, prepRules, applyRules } from './merchants.js';
import { suggestBankBucket, inferFreq, billingMonthKey } from './bankRules.js';
import { docId } from './hash.js';
import { plainNote, coveredCards, supersede } from './creditOpen.js';
import { isCardSite, parseCardSite, isCal, parseCal, sameRows } from './cardSite.js';

export function detectKind(values) {
  const lim = Math.min(values.length, 60);
  for (let r = 0; r < lim; r++) {
    for (let c = 0; c < values[r].length; c++) {
      const s = String(values[r][c] == null ? '' : values[r][c]);
      if (s.indexOf('כרטיס:') !== -1 && s.indexOf('חודש החיוב') !== -1) return 'credit';
    }
  }
  if (isCardSite(values) || isCal(values)) return 'credit';
  if (isBankSheet(values)) return 'bank';
  return 'unknown';
}

/* דלי של שורת אשראי נגזר מהקטגוריה — לא נשמר. כך שינוי דעה על
   קטגוריה שלמה ("העברות אינן צריכה") לא דורש לגעת בשורות. */
export const NON_CONSUME = { 'העברות': 'העברה', 'הון': 'הון' };
export const creditBucket = category => NON_CONSUME[category] || 'צריכה';

const iso = d => (d instanceof Date)
  ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  : String(d || '');

/* ctx:
     fileName, hash           — מהקובץ
     importedHashes           — Set של גיבובים שכבר נקלטו בהצלחה
     creditCounts, bankCounts — { key: כמה מופעים כבר במסד }
     rules                    — מסמכי rules מ-Firestore
     fileAt, imports, expenses — לחיוב שנקלט לפני שנסגר (creditOpen.js) */
export async function planImport(values, ctx) {
  const kind = detectKind(values);
  const importId = `i-${ctx.hash.slice(0, 20)}`;
  const base = { kind, importId, fileName: ctx.fileName, hash: ctx.hash, warnings: [], add: [], update: [], gone: [], skipped: 0, parsed: 0 };

  if (ctx.importedHashes && ctx.importedHashes.has(ctx.hash)) {
    return { ...base, status: 'duplicate-file', warnings: ['הקובץ הזה כבר נקלט (תוכן זהה, גם אם השם שונה). אין מה להוסיף.'] };
  }
  if (kind === 'credit') return planCredit(values, ctx, base);
  if (kind === 'bank') return planBank(values, ctx, base);
  return { ...base, status: 'unsupported', warnings: ['סוג הקובץ לא זוהה. נתמכים: פירוט אשראי מהבנק או מחברת האשראי, ודוח עו"ש.'] };
}

async function planCredit(values, ctx, base) {
  const cal = isCal(values), format = cal || isCardSite(values) ? 'site' : 'bank';
  const p = cal ? parseCal(values) : format === 'site' ? parseCardSite(values) : parseCreditSheet(values);
  p.rows.forEach(r => { r.note = plainNote(r.note); });
  const rows = withOccurrence(p.rows);
  const twins = sameRows(rows, ctx.expenses, { format, month: billingMonthKey(p.billingMonth), isoDay: iso });
  const d = diffAgainstExisting(rows, ctx.creditCounts || {});
  const unbalanced = p.sections.filter(s => s.balanced === false);
  const out = {
    ...base, fileAt: ctx.fileAt || null, billingMonth: p.billingMonth, sections: p.sections, parsed: rows.length,
    skipped: d.skipped, warnings: p.warnings.slice(),
    cards: [...new Set(rows.map(r => r.card))],
  };
  if (!rows.length) return { ...out, status: 'rejected', warnings: [...out.warnings, 'לא נמצאו עסקאות בקובץ.'] };
  if (unbalanced.length) {
    return { ...out, status: 'rejected', add: [], warnings: [...out.warnings, `הקובץ נדחה — ${unbalanced.length} מקטעים לא מאוזנים. אף שורה לא נכתבת.`] };
  }

  const file = { billingMonth: p.billingMonth, cards: out.cards, fileAt: out.fileAt, format };
  const covered = coveredCards(ctx.imports, file), fresh = d.add.filter(r => !covered.includes(r.card));
  if (fresh.length < d.add.length) {
    out.warnings.push(`כבר נקלט קובץ חדש יותר של החיוב הזה לכרטיס ${covered.join(', ')}. אין מה להוסיף לו מהקובץ הישן.`);
    if (!fresh.length) return { ...out, status: 'older-file' };
  }
  const next = supersede({ ...file, fileRows: rows, add: fresh, existing: ctx.expenses, imports: ctx.imports, isoDay: iso });

  const rules = prepRules(ctx.rules || []);
  const toItem = async rec => {
    const mn = normMerchant(rec.merchantRaw);
    const note = parseNote(rec.note);
    const hit = applyRules({ merchantNorm: mn, note: rec.note, card: rec.card }, rules);
    return {
      id: await docId('e', rec.key, rec.occ),
      data: {
        date: iso(rec.date), card: rec.card, issuer: rec.issuer,
        billing: rec.billing, billingKey: billingMonthKey(rec.billing),
        merchant: rec.merchantRaw, merchantNorm: mn,
        amount: rec.amount, currency: rec.origCurrency || 'ש"ח',
        charge: rec.charge, chargeCurrency: rec.chargeCurrency || 'ש"ח',
        kindSection: rec.kind,                       // ils / fx
        note: rec.note, noteKind: note.kind,
        installment: note.installment, installments: note.installments,
        category: hit ? hit.category : '', subcategory: hit ? hit.subcategory : '',
        /* auto ולא ok: כלל סיווג, אבל אדם עוד לא ראה. ההבחנה הזו היא
           ההבדל בין אוטומציה להחלטה. */
        status: hit ? 'auto' : 'pending', ruleId: hit ? hit.ruleId : '',
        key: rec.key, occ: rec.occ,
        source: { kind: 'credit', importId: base.importId, fileName: ctx.fileName, sheetRow: rec.sheetRow, ...(format === 'site' ? { format, ...(rec.voucher ? { voucher: rec.voucher } : {}) } : {}) },
      },
    };
  };
  /* שורה שעודכנה שומרת את המזהה הישן שלה: מזהה תפוס לא נדרס. */
  const taken = new Set((ctx.expenses || []).filter(e => !e.voided).map(e => e.id));
  out.add = await Promise.all(next.add.map(async rec => {
    const item = await toItem(rec);
    return taken.has(item.id) ? { ...item, id: await docId('e', rec.key, `${rec.occ}-2`) } : item;
  }));
  out.update = await Promise.all(next.update.map(async ({ old, rec }) => {
    /* המקור נשאר הקליטה הראשונה: ביטול של הקובץ החדש לא מוחק שורה ישנה.
       סיווג שאדם אישר לא מוחלף בכלל. */
    const { source, ...fields } = (await toItem(rec)).data;
    if (old.status === 'ok') ['category', 'subcategory', 'status', 'ruleId'].forEach(k => { delete fields[k]; });
    return { id: old.id, old, fields };
  }));
  /* הבנק יודע למי עברה העברה בפייבוקס, ובאקסל של חברת האשראי זה חסר. */
  for (const { rec, doc } of format === 'bank' ? twins : []) {
    if (doc.note || !rec.note) continue;
    const { note, noteKind, category, subcategory, status, ruleId } = (await toItem(rec)).data;
    out.update.push({ id: doc.id, old: doc, fields: { note, noteKind, ...(doc.status === 'pending' && category ? { category, subcategory, status, ruleId } : {}) } });
  }
  out.gone = next.gone;
  /* שורה חדשה שבאותו כרטיס ובאותו יום יש במסד שורה שהקובץ לא מכיר: אולי
     אותה עסקה בניסוח ובסכום אחרים. לא מנחשים, מציגים לפני אישור. */
  const have = {};
  rows.forEach(r => { have[r.key] = (have[r.key] || 0) + 1; });
  const month = billingMonthKey(p.billingMonth), handled = new Set([...next.update.map(u => u.old.id), ...next.gone.map(e => e.id)]);
  const unknown = (ctx.expenses || []).filter(e => !e.voided && e.billingKey === month && out.cards.includes(e.card))
    .filter(e => !(have[e.key]-- > 0) && !handled.has(e.id));
  out.suspect = next.add.flatMap(r => {
    const old = unknown.find(e => e.card === r.card && e.date === iso(r.date));
    return old ? [{ old, date: old.date, merchant: r.merchantRaw, charge: r.charge }] : [];
  });
  if (next.kept.length) out.warnings.push(`${next.kept.length === 1 ? 'שורה אחת שנקלטה' : `${next.kept.length} שורות שנקלטו`} מהמקור השני (הבנק או חברת האשראי) לא מופיעות בקובץ הזה. הן נשארות.`);
  out.status = 'ok';
  out.totals = {
    charge: round2(out.add.reduce((s, x) => s + x.data.charge, 0)),
    pending: out.add.filter(x => x.data.status === 'pending').length,
    auto: out.add.filter(x => x.data.status === 'auto').length,
  };
  return out;
}

/* ⚠️ נמצא 30.9.2026: מפענח העו"ש (הוסב כמו שהוא מ-v3) קורא תאריך
   ב-getUTC*, כי ב-Apps Script הגיליון החזיר Date של חצות UTC. אבל
   readFile.js מחזיר חצות **מקומית** (כך מפענח האשראי צריך). בישראל
   (UTC+3) חצות 1.6 מקומית = 31.5 21:00 UTC → כל תנועה זזה יום אחורה:
   המשכורת של 1.6 נופלת למאי, והמפתח לא תואם למה שכבר במסד (כפילויות).
   התיקון כאן, במתאם, ולא במפענח המוגן: Date מקומי → אותו יום ב-UTC. */
export function toUtcDays(values) {
  return values.map(r => (r || []).map(c => (c instanceof Date && !isNaN(c.getTime()))
    ? new Date(Date.UTC(c.getFullYear(), c.getMonth(), c.getDate())) : c));
}

async function planBank(values, ctx, base) {
  const bp = parseBankSheet(toUtcDays(values));
  const rows = withBankOccurrence(bp.rows);
  const d = diffAgainstExisting(rows, ctx.bankCounts || {});
  const out = { ...base, range: { from: bp.meta.from, to: bp.meta.to }, parsed: rows.length, skipped: d.skipped, warnings: bp.warnings.slice() };
  if (!rows.length) return { ...out, status: 'rejected', warnings: [...out.warnings, 'לא נמצאו תנועות — הקובץ נדחה.'] };

  const freqMap = inferFreq(rows);
  out.add = await Promise.all(d.add.map(async rec => {
    const sg = suggestBankBucket(rec);
    return {
      id: await docId('b', rec.key, rec.occ),
      data: {
        date: rec.date, valueDate: rec.valueDate, opCode: rec.opCode, ref: rec.ref,
        desc: rec.desc, amount: rec.amount, debit: rec.debit, credit: rec.credit,
        /* שורה שאף כלל לא זיהה נשארת pending **בלי דלי**. ניחוש שקט
           כאן הופך הלוואה לבית להוצאה. */
        bucket: sg.bucket, category: sg.category, subcategory: sg.subcategory,
        freq: sg.freq || freqMap[String(rec.desc).replace(/\d+/g, '#').trim()] || '',
        settlesCard: sg.settlesCard, settlesMonth: '',
        status: sg.hit ? 'auto' : 'pending', ruleId: sg.hit ? sg.why : '',
        key: rec.key, occ: rec.occ,
        source: { kind: 'bank', importId: base.importId, fileName: ctx.fileName, sheetRow: rec.sheetRow },
      },
    };
  }));
  out.status = 'ok';
  out.totals = {
    in: round2(out.add.filter(x => x.data.amount > 0).reduce((s, x) => s + x.data.amount, 0)),
    out: round2(out.add.filter(x => x.data.amount < 0).reduce((s, x) => s - x.data.amount, 0)),
    pending: out.add.filter(x => x.data.status === 'pending').length,
    auto: out.add.filter(x => x.data.status === 'auto').length,
  };
  return out;
}

/* מסמך יומן הקליטות. נכתב גם כשהקובץ נדחה — כדי שיהיה תיעוד לכך
   שנוסה ולמה לא נקלט. יצירה בלבד (כללי Firestore). */
export function importRecord(plan) {
  return {
    fileName: plan.fileName, hash: plan.hash, kind: plan.kind, status: plan.status,
    billingMonth: plan.billingMonth || null, range: plan.range || null,
    sections: plan.sections ? plan.sections.length : null,
    ...(plan.kind === 'credit' ? { cards: plan.cards || [], fileAt: plan.fileAt || null, updated: plan.update.length, gone: plan.gone.length } : {}),
    parsed: plan.parsed, added: plan.status === 'ok' ? plan.add.length : 0, skipped: plan.skipped,
    warnings: plan.warnings,
  };
}

const round2 = x => Math.round(x * 100) / 100;
