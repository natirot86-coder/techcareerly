/**
 * קריאת טבלה עד הסוף — בעמודים, מעבר לתקרת השורות של Supabase.
 *
 * 🐛 למה זה קיים (1.12): ל-Supabase יש תקרה של **1,000 שורות לבקשה** (`max_rows`
 * בהגדרות PostgREST), והיא גוברת על `.limit()` **בלי שגיאה**. מסך הרכזים ביקש
 * `.limit(2000)` אירועים וקיבל 1,000 — כלומר רק מ-9.11 והלאה. משתתף בוגר
 * שהתקדם עד שלב 5 ולא נכנס מ-26.10 הופיע עם מפת מסע ריקה ("פגישה 1 — כאן
 * עכשיו"). האנליטיקות ביקשו 20,000 וקיבלו אותם 1,000. וטבלת המשתתפים עברה
 * את ה-1,000 (1,013) — כל קריאה מלאה שלה איבדה שורות.
 *
 * ⚠️ הכלל: **כל קריאה של טבלה שגדלה עם הזמן עוברת דרך כאן.** `.limit(N)` עם
 * N מעל 1,000 הוא שקר — הוא לא יגיע לשם.
 *
 * ממשיכים עד **עמוד ריק** ולא עד "עמוד קצר מ-1,000": אם התקרה תשתנה יום אחד,
 * עמוד "קצר" לא יעצור אותנו באמצע. עולה בקשה אחת נוספת, וזה המחיר.
 * הבונה נקרא מחדש לכל עמוד — בונה של Supabase אי אפשר להריץ פעמיים.
 * חובה סדר יציב (`.order(...)`, ועדיף עם `id` שני) — אחרת עמודים חופפים.
 */
type Page<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;

export async function fetchAll<T>(
  make: () => { range(from: number, to: number): Page<T> },
  { pageSize = 1000, max = 100_000 }: { pageSize?: number; max?: number } = {},
): Promise<{ data: T[]; error: { message: string } | null }> {
  const out: T[] = [];
  while (out.length < max) {
    const { data, error } = await make().range(out.length, out.length + pageSize - 1);
    if (error) return { data: out, error };
    if (!data?.length) break;
    out.push(...data);
  }
  return { data: out, error: null };
}
