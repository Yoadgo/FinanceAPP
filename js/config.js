/* ================================================================
   CONFIG — ההגדרות היחידות שמשתנות בין סביבות.

   ⚠️ מפתח ה-Firebase כאן הוא **ציבורי מטבעו** ומותר בריפו ציבורי.
   הוא מזהה את הפרויקט, לא מעניק גישה. מה שמגן על הנתונים הוא:
     1. כללי Firestore (firestore.rules) — רק חבר במשק הבית קורא וכותב.
     2. רשימת הדומיינים המורשים ב-Firebase Auth.
   סוד אמיתי (מפתח API בתשלום, סיסמה) — לעולם לא כאן.

   מה ממלאים (שלב 1, יחד עם יועד):
     Firebase console → Project settings → General → Your apps → Web app
     → "SDK setup and configuration" → Config. מעתיקים את ששת השדות.
   ================================================================ */
export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyCB_CePikSed92j22Dx56hf6isiig3lNhA',
  authDomain: 'financeapp-fff57.firebaseapp.com',
  projectId: 'financeapp-fff57',
  storageBucket: 'financeapp-fff57.firebasestorage.app',
  messagingSenderId: '1087395997143',
  appId: '1:1087395997143:web:0b496244e6a78062189792',
};

/* משק בית אחד (אפיון: "משתמשים ומשק הבית"). כל האוספים יושבים תחתיו. */
export const HOUSEHOLD_ID = 'main';

/* גיליון המחירים "FinanceAPP — מחירים" (נוסחאות GOOGLEFINANCE), מפורסם לאינטרנט כ-CSV.
   נבנה ופורסם ב-29.9.2026. מכיל מחירי שוק ציבוריים בלבד — אין בו שום נתון אישי.
   נבדק: נגיש מדפדפן מכל אתר (CORS), 1MB להיסטוריה המלאה, 1.3KB לשורות המחיר בלבד. */
export const PRICES_URL = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vTeeVqldRo9zjBKCnO70WmQVoqKRVbqMVEr92z08j6gcJ5CEtAsMvRz10QT2BbWWlU7pwwylTWA44NH/pub?output=csv';

/* שלוש השורות העליונות של כל הגיליון. רחב בכוונה (351 זוגות עמודות): הטווח הקודם,
   A1:BZ3, נגמר בנייר ה-38, ונייר שנוסף אחריו לגיליון לא נקרא (23.12.2026). עמודות
   ריקות לא חוזרות ב-CSV, אז אין לזה מחיר. */
export const PRICES_RANGE = 'A1:ZZ3';

/* היסטוריית הסגירות — טאב נפרד באותו גיליון, עם **ערכים קבועים** (לא נוסחאות).
   למה (30.9.2026): גוגל לא חושפת היסטוריית GOOGLEFINANCE בפרסום — ה-CSV המפורסם
   החזיר "Loading..." בכל עמודות ההיסטוריה. לכן ההיסטוריה עד 29.9.2026 הועתקה פעם
   אחת כערכים לטאב הזה, ומכאן והלאה האפליקציה שומרת את סגירת כל יום בעצמה
   (engines/closes.js). */
export const HISTORY_URL = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vTeeVqldRo9zjBKCnO70WmQVoqKRVbqMVEr92z08j6gcJ5CEtAsMvRz10QT2BbWWlU7pwwylTWA44NH/pub?gid=2123532702&single=true&output=csv';

/* נרות ליומן המסחר: גיליון נפרד, "FinanceAPP — נרות" (engines/candles.js), מפורסם כ-CSV.
   ריק או לא זמין = הגרף מציג קו סגירות. */
export const CANDLES_URL = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vTSqLqtykrU3DyJTR942bNgMQg853LK47cCZ4_egPPAcTn6MwhKzWpRo_fUxgR0mkilZPIXqlB_kA3A/pub?output=csv';

/* הסגירות שנרשמות כל לילה ב-GitHub Actions (tools/record-closes.mjs), גם כשאף
   אחד לא פותח את האפליקציה. נקרא ישר מהריפו ולא מהאתר: קומיט של Actions לא
   מפעיל בנייה מחדש של GitHub Pages, ולכן העותק שבאתר היה נשאר ישן. */
export const CLOSES_URL = year => `https://raw.githubusercontent.com/yoadgo/financeapp/main/data/closes-${year}.json`;
/* ההיסטוריה המלאה של נייר שנוסף לגיליון אחרי הצילום: name = 'index' או סימול */
export const SYMBOL_HISTORY_URL = name => `https://raw.githubusercontent.com/yoadgo/financeapp/main/data/history/${name}.json`;

/* פיצולים ואיחודים בשוק. הסקריפט הלילי מזהה ומוסיף לבד. העותק באתר הוא גיבוי. */
export const SPLITS_URLS = ['https://raw.githubusercontent.com/yoadgo/financeapp/main/data/splits.json', 'data/splits.json'];

/* מדד ברירת המחדל לאלפא — הוחלט 29.9.2026. */
export const BENCHMARK = 'IVV';

export const isConfigured = () => Boolean(FIREBASE_CONFIG.apiKey && FIREBASE_CONFIG.projectId);
