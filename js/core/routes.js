/* ================================================================
   ROUTES — מפת המסכים. מקור אמת אחד לניווט העליון, לסרגל הפנימי
   ולסרגל התחתון במובייל. מסך חדש נוסף כאן ורק כאן.

   שלושה עומקים (אפיון, "מפת המסכים"):
     0 — הבית.  1 — ארבעה עולמות.  2 — תת-המסכים של כל עולם.

   hidden — מסך שנפתח מתוך מסך אחר ולא מופיע בסרגל הפנימי. עולם עם
   מסך גלוי אחד מוצג בלי סרגל, על כל הרוחב.

   stage — באיזה שלב של מפת הדרכים המסך נבנה. מסך שעוד לא נבנה
   מציג מצב ריק כן: מה יופיע כאן ומתי. לא נתוני דמה.
   ================================================================ */
export const WORLDS = [
  { id: 'home', label: 'בית', short: 'בית', dot: 'home', question: 'מה המצב ומה דורש טיפול', load: () => import('../screens/home.js') },
  {
    id: 'invest', label: 'השקעות', short: 'השקעות', dot: 'invest',
    question: 'מה יש לי, כמה זה הרוויח, והאם המדד היה עושה טוב יותר',
    tabs: [{ id: 'portfolio', label: 'תיק' }, { id: 'results', label: 'ביצועים' }, { id: 'journal', label: 'יומן מסחר' }, { id: 'income', label: 'דיבידנדים ומס' }],
    subs: [
      { id: 'holdings', tab: 'portfolio', label: 'אחזקות', stage: 3, load: () => import('../screens/invest/holdings.js') },
      { id: 'stock', tab: 'portfolio', label: 'כרטיס נייר', stage: 3, load: () => import('../screens/invest/stock.js') },
      { id: 'transactions', tab: 'portfolio', label: 'תנועות', stage: 3, load: () => import('../screens/invest/transactions.js') },
      { id: 'performance', tab: 'results', label: 'מול המדד', stage: 3, load: () => import('../screens/invest/performance.js') },
      { id: 'periods', tab: 'results', label: 'לפי תקופה', stage: 3, load: () => import('../screens/invest/periods.js') },
      { id: 'strategy', tab: 'results', label: 'לפי אסטרטגיה', stage: 3, load: () => import('../screens/invest/strategy.js') },
      { id: 'journal', tab: 'journal', label: 'יומן מסחר', stage: 3, load: () => import('../screens/invest/journal.js') },
      { id: 'mytrading', tab: 'journal', label: 'המסחר שלי', stage: 3, load: () => import('../screens/invest/myTrading.js') },
      { id: 'dividends', tab: 'income', label: 'דיבידנדים', stage: 3, load: () => import('../screens/invest/dividends.js') },
      { id: 'tax', tab: 'income', label: 'מס ועמלות', stage: 3, load: () => import('../screens/invest/tax.js') },
    ],
  },
  {
    id: 'spend', label: 'הוצאות ועו"ש', short: 'הוצאות', dot: 'spend',
    question: 'על מה הכסף יוצא, ומה עוד צפוי לצאת',
    /* tool = לא מסך יומיומי: כפתור קטן בקצה שורת הלשוניות */
    tabs: [{ id: 'breakdown', label: 'על מה הוצאנו' }, { id: 'cashflow', label: 'עו"ש ותזרים' }, { id: 'pending', label: 'לסיווג' }, { id: 'rules', label: 'כללים', tool: true }],
    subs: [
      { id: 'breakdown', tab: 'breakdown', label: 'על מה הוצאנו', stage: 4, load: () => import('../screens/spend/breakdown.js') },
      { id: 'cashflow', tab: 'cashflow', label: 'עו"ש ותזרים', stage: 4, load: () => import('../screens/spend/cashflow.js') },
      { id: 'pending', tab: 'pending', label: 'לסיווג', stage: 4, load: () => import('../screens/spend/pending.js') },
      { id: 'rules', tab: 'rules', label: 'כללים וקטגוריות', stage: 4, load: () => import('../screens/spend/rules.js') },
    ],
  },
  {
    id: 'save', label: 'הון וחסכונות', short: 'הון', dot: 'save',
    question: 'כמה צברנו, כמה נכנס כל חודש, ולאן זה מגיע',
    tabs: [{ id: 'saving', label: 'חיסכון' }, { id: 'funds', label: 'קופות' }, { id: 'home', label: 'דירה והלוואות' }, { id: 'forecast', label: 'תחזית' }],
    subs: [
      { id: 'saving', tab: 'saving', label: 'חיסכון', stage: 6, load: () => import('../screens/save/saving.js') },
      { id: 'funds', tab: 'funds', label: 'קופות', stage: 6, load: () => import('../screens/save/funds.js') },
      { id: 'house', tab: 'home', label: 'הדירה', stage: 6, load: () => import('../screens/save/house.js') },
      { id: 'loans', tab: 'home', label: 'הלוואות', stage: 4, load: () => import('../screens/spend/loans.js') },
      { id: 'forecast', tab: 'forecast', label: 'תחזית', stage: 6, load: () => import('../screens/save/forecast.js') },
    ],
  },
  {
    id: 'ingest', label: 'קליטה', short: 'קליטה', dot: 'ingest',
    question: 'מה נכנס למערכת, מתי, ומאיזה קובץ',
    tabs: [{ id: 'upload', label: 'קליטה' }, { id: 'health', label: 'תחזוקה' }],
    subs: [
      { id: 'upload', tab: 'upload', label: 'קליטה', stage: 4, load: () => import('../screens/ingest/upload.js') },
      { id: 'health', tab: 'health', label: 'תחזוקה', stage: 4, load: () => import('../screens/ingest/health.js') },
      { id: 'log', tab: 'upload', hidden: true, label: 'יומן קליטות', stage: 4, load: () => import('../screens/ingest/log.js') },
      { id: 'migrate', tab: 'upload', hidden: true, label: 'מיגרציה מהגיליון', stage: 2, load: () => import('../screens/ingest/migrate.js') },
      { id: 'prices', tab: 'upload', hidden: true, label: 'מקורות מחיר', stage: 3, load: () => import('../screens/ingest/prices.js') },
    ],
  },
];

export const STAGE_NAMES = { 1: 'הקמה', 2: 'נתונים ומיגרציה', 3: 'עולם ההשקעות', 4: 'קליטה והוצאות', 5: 'הבית', 6: 'הון וחסכונות', 7: 'ליטוש' };

/* '#/invest/holdings' → { world, sub }. כתובת לא מוכרת → הבית. */
export function parseHash(hash) {
  const parts = String(hash || '').replace(/^#\/?/, '').split('/').filter(Boolean);
  /* ההלוואות עברו ל"הון וחסכונות" (26.12); קישור ישן ממשיך לעבוד */
  if (parts[0] === 'spend' && parts[1] === 'loans') parts[0] = 'save';
  const world = WORLDS.find(w => w.id === parts[0]) || WORLDS[0];
  const sub = world.subs ? (world.subs.find(s => s.id === parts[1]) || world.subs[0]) : null;
  return { world, sub };
}

export const hrefOf = (worldId, subId) => `#/${worldId}${subId ? '/' + subId : ''}`;

/* כרטיס נייר: #/invest/stock/GOOGL */
export const stockHref = sym => `#/invest/stock/${encodeURIComponent(sym)}`;
