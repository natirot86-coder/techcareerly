/**
 * חיפוש אדם ברשימה — שם, טלפון, מייל ושדות נוספים. מקום אחד לכל מסכי הניהול.
 *
 * 🐛 למה זה קיים (1.12, דיווח של סיון): בחיפוש ב"כל המשתתפים" נבדק הטלפון כך:
 *   phone.includes(q.replace(/\D/g, ""))
 * בחיפוש שם ("יהב") אין ספרות, אז החיפוש בטלפון הפך ל-`includes("")` —
 * וזה תמיד true. **כל שורה התאימה**, והמסך הציג "85 תוצאות" = כל הרשימה.
 * ⚠️ הכלל: מחרוזת שנגזרת מהקלט יכולה להיות ריקה, ו-`"x".includes("")` הוא true.
 * תמיד לבדוק שהנגזרת לא ריקה לפני שמחפשים בה.
 *
 * טלפון: אותו נרמול כמו בכל המערכת (`phoneKey` מ-personIdentity, 972…) — כך
 * "054-247" מוצא "+972542473758". ⚠️ לא לכתוב נרמול טלפון שני: ב-1.12 היו
 * לרגע שתי פונקציות `phoneKey` עם תוצאה הפוכה (אחת מוסיפה 972, אחת מורידה).
 */
import { phoneKey } from "@/lib/personIdentity";

export function matchesPerson(
  query: string,
  p: { name?: string | null; phone?: string | null; email?: string | null; extra?: (string | null | undefined)[] },
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const texts = [p.name, p.email, ...(p.extra ?? [])];
  if (texts.some(t => (t ?? "").toLowerCase().includes(q))) return true;
  /* רק כשהקלט נראה כמו טלפון — לפחות 3 ספרות **בקלט עצמו** (אחרי נרמול "0" הופך ל-"972"), ובלי אותיות */
  if (q.replace(/\D/g, "").length < 3 || /[a-z֐-׿]/i.test(q)) return false;
  return phoneKey(p.phone).includes(phoneKey(q));
}
