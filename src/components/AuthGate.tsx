"use client";
/**
 * השער על כל המסכים (11.12.2026, נתי — אחרי המקרה של אברהם).
 *
 * עד היום הטלפון נדרש כדי *לסיים הרשמה*, לא כדי *להשתמש*: כל מסך פנימי יצר לעצמו
 * זהות אנונימית (ensureCandidateId ⇐ signInAnonymously), וקישור ישיר פתח את כל
 * האפליקציה בלי זיהוי. משתתף עבד ככה חודש שלם — בלתי נראה לרכזת, עם פגישות רפאים.
 *
 * הכלל: מסך פנימי + אין זהות מאומתת ⇐ מסך הכניסה, וחזרה לאותו מסך אחרי האימות.
 * לפני ההפניה זוכרים את הזהות האנונימית של הדפדפן (prev-anon-uid) — אחרי האימות
 * השרת מאחד אותה לתוך הזהות המאומתת (merge_anonymous, מיגרציה 029), כך שמי שכבר
 * התקדם בלי להתחבר לא מאבד כלום.
 *
 * פתוח בלי כניסה: דף הבית (הוא עצמו מנתב), הרשמה, כניסה, "מה מחכה לך", אזור הניהול,
 * המפות, האיפוס, ותצוגות ?demo / ?cohort (רכז/ת שמציג/ה בפגישה). כיבוי חירום:
 * NEXT_PUBLIC_AUTH_GATE=0.
 */
import { useEffect } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { rememberAnonymousIdentity } from "@/lib/candidate";
import { LAST_LOCATION_KEY } from "@/components/ResumeTracker";

const PUBLIC_PREFIXES = ["/login", "/onboarding", "/how-it-works", "/admin", "/map", "/reset", "/api", "/guides"];

export function isPublicPath(pathname: string, search: { has(k: string): boolean }): boolean {
  if (pathname === "/") return true;
  if (PUBLIC_PREFIXES.some(p => pathname === p || pathname.startsWith(p + "/"))) return true;
  return search.has("demo") || search.has("cohort") || search.has("reset");
}

export default function AuthGate() {
  const pathname = usePathname();
  const search = useSearchParams();
  const router = useRouter();

  useEffect(() => {
    if (process.env.NEXT_PUBLIC_AUTH_GATE === "0") return;
    if (!supabase || !pathname || isPublicPath(pathname, search)) return;
    let cancelled = false;
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (cancelled) return;
      /* מזוהה = לא אנונימי. (טלפון הוא הדרך הרגילה; כניסה עם Google, אם קיימת, היא עדיין זהות) */
      if (session?.user && !session.user.is_anonymous) return;
      if (session?.user?.is_anonymous) rememberAnonymousIdentity(session.user.id);
      try { localStorage.setItem(LAST_LOCATION_KEY, pathname + (search.toString() ? `?${search.toString()}` : "")); } catch { /* ignore */ }
      router.replace("/login?gate=1");
    })().catch(() => { /* בלי Supabase אין שער — אין מה לנעול */ });
    return () => { cancelled = true; };
  }, [pathname, search, router]);

  return null;
}
