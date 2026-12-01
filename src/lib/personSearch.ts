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
 * טלפון: משווים ספרות בלבד ובלי קידומת — "054-2473758" מוצא "+972542473758".
 */

/** ספרות הטלפון בלי 972 ובלי 0 מוביל — הצורה שמשווים בה */
export function phoneKey(s: string | null | undefined): string {
  const d = (s ?? "").replace(/\D/g, "");
  return d.replace(/^972/, "").replace(/^0+/, "");
}

export function matchesPerson(
  query: string,
  p: { name?: string | null; phone?: string | null; email?: string | null; extra?: (string | null | undefined)[] },
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const texts = [p.name, p.email, ...(p.extra ?? [])];
  if (texts.some(t => (t ?? "").toLowerCase().includes(q))) return true;
  /* רק כשהקלט נראה כמו טלפון — לפחות 3 ספרות, ובלי אותיות */
  const digits = phoneKey(q);
  if (digits.length < 3 || /[a-z֐-׿]/i.test(q)) return false;
  return phoneKey(p.phone).includes(digits);
}
