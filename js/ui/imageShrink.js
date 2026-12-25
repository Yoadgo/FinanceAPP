/* ================================================================
   IMAGE SHRINK — תמונה של יועד → JPEG שנכנס במסמך אחד במסד.

   מסמך ב-Firestore מוגבל ל-1MB. הצלע הארוכה עד 2000 פיקסל, איכות 0.8;
   אם עדיין גדול, יורדים בשלבים, ואם גם זה לא מספיק התמונה נדחית. JPEG
   ולא WebP: ספארי לא תמיד מקודד WebP ומחזיר PNG כבד. הקידוד מחדש גם
   מוחק את פרטי הצילום (מיקום, מכשיר).
   ================================================================ */
export const MAX_IMAGE_BYTES = 900 * 1024;
export const STEPS = [[2000, 0.8], [2000, 0.6], [1600, 0.6], [1200, 0.6]];

/* הקטנה בלבד, ביחס המקורי */
export function fitSize(w, h, max) {
  const k = Math.min(1, max / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

/* encode(w, h, quality) → Blob. מחזיר { blob, w, h } של השלב הראשון שנכנס. */
export async function shrinkWith(w, h, encode) {
  for (const [max, q] of STEPS) {
    const size = fitSize(w, h, max), blob = await encode(size.w, size.h, q);
    if (!blob || blob.type !== 'image/jpeg') throw new Error('הדפדפן לא הצליח להמיר את התמונה');
    if (blob.size <= MAX_IMAGE_BYTES) return { blob, ...size };
  }
  throw new Error('התמונה גדולה מדי גם אחרי הקטנה');
}

/* file — File או Blob, מבחירה, מגרירה או מהדבקה. */
export async function shrinkImage(file) {
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch (e) { throw new Error('הקובץ אינו תמונה שהדפדפן יודע לפתוח'); }
  try {
    return await shrinkWith(bmp.width, bmp.height, (w, h, q) => {
      const c = document.createElement('canvas'), g = c.getContext('2d');
      c.width = w; c.height = h;
      g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);                    // ל-JPEG אין שקיפות
      g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, w, h);
      return new Promise(done => c.toBlob(done, 'image/jpeg', q));
    });
  } finally { bmp.close(); }
}
