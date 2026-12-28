"use client";

/**
 * זיכרון מיקום — "המערכת מחזירה אותך בדיוק לאיפה שהיית".
 *
 * כל ניווט נשמר ל-localStorage, ודף הבית (/) מחזיר לשם במקום לזרוק את
 * כולם לאונבורדינג. בלי זה, מי שסגר את האפליקציה באמצע שלב 4 חזר למסך
 * הפתיחה — וחוויית "המערכת שכחה אותי" היא בדיוק ההפך ממה שמסע מלווה
 * אמור להרגיש.
 *
 * מה לא נשמר: מסכי ניהול ומפה (פנימיים), reset (בכוונה), login (נקודת
 * כניסה, לא מיקום), ודף הבית עצמו. השחזור ברמת path+query — עומק פנימי
 * (שלב בשאלון, טאב בתוכנית) הוא באחריות כל דף, שכבר שומר אותו בעצמו.
 */

import { useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { touchActivity, syncTasteProgress, updateCurrentStage, refreshCohort } from "@/lib/candidate";
import { pullState, pushState } from "@/lib/stateSync";
import { syncMyMeetings, installMeetingRefresh } from "@/lib/meetingSync";
import { supabase } from "@/lib/supabase";
import { isPublicPath, GATE_ACTIVE } from "@/lib/publicPaths";
import { deriveStage, stageOfPath, STAGE_LOCATION_KEY } from "@/components/ui/BottomNav";

/* משיכה מהשרת פעם אחת לכל טעינת דף; משם והלאה רק שליחת הפרשים */
let pulledThisLoad = false;
/*
  ⚠️ ניווט שני שמגיע *בזמן* שהמשיכה הראשונה עדיין באוויר (SPA, שניות
  ספורות) חייב להמתין לה ולא לדלג ישר ל-pushState (26.10) — push עם
  meta מלפני שהמשיכה סיימה למזג היה יכול לדרוס בחזרה פעולה טרייה
  שהיא עצמה דאגה לשמור. ה-promise חי רק בזמן שהמשיכה בדרך.
*/
let pullPromise: Promise<unknown> | null = null;

/**
 * גזירת השלב — הועברה לכאן מהדשבורד כשהוא בוטל (נתי 25.8): הוא היה
 * המקום היחיד שסנכרן את השלב ל-DB, ומסך הרכזת היה מפסיק להתעדכן בלעדיו.
 * מונוטוני עולה בלבד, ונשלח רק כשהשלב באמת השתנה.
 */
/* ⚠️ אין כאן עותק משלו (28.12) — שני עותקים של אותה גזירה הם איך שהיא נשברת בשקט */

const SKIP = ["/admin", "/map", "/reset", "/login", "/api", "/how-it-works", "/digest", "/calendar"];
export const LAST_LOCATION_KEY = "last-location";

export default function ResumeTracker() {
  const pathname = usePathname();
  const search = useSearchParams();

  useEffect(() => {
    if (!pathname) return;
    if (SKIP.some(p => pathname.startsWith(p))) return;
    /* קישור ההרשמה האישי של רכזת (נתי 27.8): ?coord=<id> בכל כניסה
       נשמר — וההרשמה תשייך את המועמד אליה מהרגע הראשון (יומן, וואטסאפ) */
    const coord = search.get("coord");
    if (coord) { try { localStorage.setItem("assigned-coord", coord); } catch { /* ignore */ } }
    /* מאיזו שורה בלוח הגיע/ה (31.10) — מחבר את אירועי ההרשמה לאדם לפני אימות הטלפון */
    const ref = search.get("ref");
    if (ref && /^[0-9]+$/.test(ref)) { try { localStorage.setItem("board-ref", ref); } catch { /* ignore */ } }

    // ?reset ו-?demo הם מצבי בדיקה — לא מיקום אמיתי ולא פעילות אמיתית
    const qs = search.toString();
    if (/(^|&)(reset|demo)=/.test(qs)) return;

    /*
     * מסך פנימי בלי זהות (11.12): השער עומד להפנות לכניסה — לא נוגעים, לא מסנכרנים,
     * ובעיקר לא יוצרים סשן אנונימי ושורת candidates ריקה על כל הפניה. ההרשמה ודף
     * הבית ציבוריים ועדיין יוצרים סשן אנונימי בכוונה (אירועי ההרשמה לפני ה-OTP).
     */
    let stale = false;
    (async () => {
      const gated = GATE_ACTIVE && !isPublicPath(pathname, search);
      if (gated && supabase) {
        const { data: { session }, error } = await supabase.auth.getSession();
        if (stale) return;
        if (!error && (!session?.user || session.user.is_anonymous)) return;
      }
      if (stale) return;
      track();
    })().catch(() => {});
    return () => { stale = true; };

    function track() {
    /*
     * "מתי הוא היה כאן לאחרונה" — מרוסן לפעם בשעה בתוך touchActivity.
     * יושב כאן כי זה הרכיב היחיד שרואה כל ניווט, כולל הטעינה הראשונה:
     * מי שפתח את האפליקציה והסתכל דקה נספר, גם אם לא לחץ על כלום.
     */
    touchActivity();
    // התקדמות הטעימות עולה לשרת מכל ניווט — הפרשים בלבד
    syncTasteProgress();

    // סנכרון השלב לרכזת — רק כשהוא עלה
    try {
      const derived = deriveStage();
      const prev = Number(localStorage.getItem("stage-synced") ?? 0);
      if (derived > prev) {
        localStorage.setItem("stage-synced", String(derived));
        updateCurrentStage(derived);
      }
    } catch { /* ignore */ }

    /*
      נקודות כניסה אינן מקום לחזור אליו. ⚠️ /onboarding נוסף ב-QA 16.10: דפדפן
      ריק נשלח להרשמה, היא נשמרה כ"מיקום אחרון", ואחרי הכניסה המשתתף חזר
      להרשמה — ודחף אותה לשרת, כך שגם המכשיר הישן שלו נשלח לשם.
    */
    if (!["/", "/onboarding"].includes(pathname)) localStorage.setItem(LAST_LOCATION_KEY, qs ? `${pathname}?${qs}` : pathname);
    /* המסך האחרון **בתוך שלב** — כפתור "להמשיך מאיפה שעצרת" בפס (28.12). last-location לא מתאים:
       הוא מתעדכן גם במסך המסע עצמו, ומשם בדיוק לוחצים */
    if (stageOfPath(pathname)) localStorage.setItem(STAGE_LOCATION_KEY, qs ? `${pathname}?${qs}` : pathname);

    /*
      השרת הוא מקור ההתקדמות (12.10) — ראה stateSync.ts. כאן כי זה הרכיב
      היחיד שרואה כל ניווט. אחרי שמירת המיקום, כדי שגם הוא יעלה: מכשיר אחר
      יחזור **לאותו מסך**, לא רק לאותו שלב.
    */
    if (!pulledThisLoad) {
      pulledThisLoad = true;
      /*
        🐛 9.12: הקוהורט והמסלול המקוצר הגיעו לדפדפן רק דרך JourneyStrip (explore/paths/plan) —
        מי שנחת ב-/journey או ב-/waiting לא קיבל את הסימון של הרכז/ת. מרעננים פעם בטעינה, מכאן.
      */
      void refreshCohort().catch(() => {});
      /*
        מועדי הפגישות והסימון של הרכז/ת מ-Cal (28.12) — **אחרי** המשיכה, כדי שמה שהשרת יודע
        על הפגישות יגבור על עותק ישן מ-candidate_state. מרוסן לחמש דקות בתוך syncMyMeetings.
      */
      pullPromise = pullState().then(() => { void syncMyMeetings(); }).finally(() => { pullPromise = null; });
    } else if (pullPromise) {
      void pullPromise.then(() => pushState());
    } else {
      void pushState();
      void syncMyMeetings();
    }
    } /* track() */
  }, [pathname, search]);

  /* הסימון של הרכז/ת מגיע בלי רענון — בחזרה לאפליקציה, וכל דקה כשפגישה מחכה לסימון (28.12) */
  useEffect(() => installMeetingRefresh(), []);

  /* יציאה מהאפליקציה (מעבר לוואטסאפ, נעילת מסך) — הרגע שבו שינוי אחרון הולך לאיבוד */
  useEffect(() => {
    const flushable = () => !SKIP.some(p => window.location.pathname.startsWith(p));
    const onHide = () => { if (document.visibilityState === "hidden" && flushable()) void pushState(); };
    document.addEventListener("visibilitychange", onHide);
    const t = setInterval(() => { if (flushable()) void pushState(); }, 30_000);
    return () => { document.removeEventListener("visibilitychange", onHide); clearInterval(t); };
  }, []);

  return null;
}
