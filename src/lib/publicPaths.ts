/**
 * אילו מסכים פתוחים בלי זהות (11.12) — מקום אחד, לשער (AuthGate) ול-ResumeTracker
 * (שלא ייצור סשן אנונימי על מסך שהשער עומד לנעול). שני עותקים של הרשימה היו יוצאים מסנכרון.
 *
 * ציבורי: דף הבית (מנתב בעצמו), הרשמה, כניסה, "מה מחכה לך", אזור הניהול, המפות, האיפוס,
 * ה-API, המדריכים — וכל כתובת עם ?demo או ?reset (תצוגה/בדיקה, לא כותבות).
 * ⚠️ ?cohort לבד **אינו** ציבורי — הוא מסתנכרן כרגיל; רק יחד עם demo.
 */
export const PUBLIC_PREFIXES = ["/login", "/onboarding", "/how-it-works", "/admin", "/map", "/reset", "/api", "/guides", "/digest"];

export function isPublicPath(pathname: string, search: { has(k: string): boolean }): boolean {
  if (pathname === "/") return true;
  if (PUBLIC_PREFIXES.some(p => pathname === p || pathname.startsWith(p + "/"))) return true;
  return search.has("demo") || search.has("reset");
}

export const GATE_ACTIVE = process.env.NEXT_PUBLIC_AUTH_GATE !== "0";
