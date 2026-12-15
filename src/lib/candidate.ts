import { supabase, supabaseEnabled } from "./supabase";
import { clearParticipantState } from "./stateSync";
import { isPublicPath, GATE_ACTIVE } from "./publicPaths";
import { isCohort, type CohortId } from "@/data/journey";

export type Candidate = {
  id: string;
  first_name: string | null;
  last_name: string | null;
  gender: "male" | "female" | "other" | null;
  age: number | null;
  region: string | null;
  tech_interest_score: number | null;
  blockers: string[];
  current_stage: number;
  status: "active" | "at_risk" | "manual_intervention";
  chosen_domain: string | null;
  domain_selected_at: string | null;
  onboarding_completed_at: string | null;
  last_active_at: string;
  created_at: string;
  /** main = הקהל הרחב · alumni = בוגרי הכשרה של טק-קריירה (28.8) */
  cohort: CohortId;
};

export type OnboardingInput = {
  firstName: string;
  lastName: string;
  gender: "male" | "female" | "other";
  age: number;
  region: string;
  /** עיר מגורים — עמודה מ-16.10, כדי שהאפליקציה תהיה הבעלים שלה ותשקף ללוח */
  city?: string;
  techInterestScore: number;
  blockers: string[];
};

/**
 * מבטיח session — אם אין משתמש מחובר, נכנס כ-Anonymous.
 * זה נותן auth.uid() יציב עוד לפני שיש Phone Auth (שלב "מה צריך מישראל").
 * כשיתחבר Phone Auth אמיתי, אפשר לשדרג את אותו anonymous user עם
 * supabase.auth.updateUser + verifyOtp בלי לאבד את ה-id/הנתונים.
 */
/**
 * נרמול טלפון ישראלי לפורמט אחד: 972XXXXXXXXX.
 * בלעדיו "050-1234567" מהאונבורדינג ו-"+972501234567" מטופס Cal הם
 * שתי מחרוזות שונות — ואז אף התאמה לא תעבוד.
 */
export function normalizePhone(raw: string | null | undefined): string {
  const d = (raw ?? "").replace(/\D/g, "");
  if (!d) return "";
  if (d.startsWith("972")) return d;
  if (d.startsWith("0")) return "972" + d.slice(1);
  return d.length === 9 ? "972" + d : d;
}

let anonSignIn: Promise<string | null> | null = null;
let phoneSyncInFlight = false;

export async function ensureCandidateId(): Promise<string | null> {
  if (!supabase) return null;

  const { data: { session } } = await supabase.auth.getSession();
  let candidateId = session?.user?.id ?? null;

  if (!candidateId) {
    /*
     * השער (11.12): על מסך פנימי שהשער עומד לנעול לא יוצרים זהות אנונימית — כל הפניה
     * לכניסה הייתה מולידה שורת candidates ריקה (QA 11.12: 77 מ-79 שורות בשעה). ההרשמה
     * ודף הבית ציבוריים ועדיין יוצרים (אירועי ההרשמה לפני ה-OTP).
     */
    if (GATE_ACTIVE && typeof window !== "undefined" && !isPublicPath(window.location.pathname, new URLSearchParams(window.location.search))) return null;
    /*
     * ⚠️ כאן נולד כל משתמש — **בלי טלפון**, ואף מסך לא מבקש ממנו אחד
     * עד StepPhone בסוף האונבורדינג. מי שמדלג (או נושר קודם) נשאר
     * אנונימי לצמיתות — ושובר התאמת הזמנות Cal, שיוך בוגרי הפיילוט
     * (`alumni_roster` לפי טלפון), והחלפת מכשיר (זהות אנונימית חדשה
     * בכל ניקוי דפדפן).
     *
     * `sendPhoneOtp`/`verifyPhoneOtp` למטה **לא** משדרגות את הסשן
     * האנונימי הזה דרך updateUser/phone_change (6.10) — ראו ההסבר שם.
     */
    /*
     * נעילה אחת לכל הדף (QA 11.12): בטעינה ראשונה ResumeTracker, logEvent ו-saveDraft קוראים
     * במקביל, כולם רואים "אין סשן", וכל אחד הריץ signInAnonymously — 3–4 זהויות אנונימיות
     * לטעינה, רק האחרונה בטוקן והשאר שורות ריקות יתומות. זה כנראה המקור העיקרי ל-"403 מ-432
     * שורות ריקות" (31.10). Promise משותף: הראשון יוצר, השאר ממתינים לאותה זהות.
     */
    if (!anonSignIn) {
      anonSignIn = supabase.auth.signInAnonymously()
        .then(({ data, error }) => {
          if (error || !data.user) {
            /*
             * הכניסה האנונימית כבויה ב-Supabase מ-12.12 — זה המצב הצפוי, לא תקלה. עד 14.12 כל
             * הרשמה הדפיסה שגיאה אדומה פעמיים (422 anonymous_provider_disabled), שהסתירה
             * שגיאות אמיתיות. ההרשמה עצמה לא תלויה בזה (אירועי הטרום-הרשמה הולכים ב-pre-reg-id).
             */
            const code = (error as { code?: string } | null)?.code ?? "";
            if (code !== "anonymous_provider_disabled" && !/anonymous/i.test(error?.message ?? "")) console.error("ensureCandidateId failed", error);
            return null;
          }
          return data.user.id;
        })
        .finally(() => { anonSignIn = null; });
    }
    candidateId = await anonSignIn;
    if (!candidateId) return null;
  }

  // כל טבלה תלויה (domain_rankings, tasks וכו') מצביעה ל-candidates.id — מבטיחים שהשורה קיימת
  // לפני שקוראים חוזר, כדי שלא ניפול על foreign key violation אם saveOnboarding עוד לא רץ.
  const { error: ensureError } = await supabase
    .from("candidates")
    .upsert({ id: candidateId }, { onConflict: "id", ignoreDuplicates: true });

  /*
   * הטלפון מ-Phone Auth יורד ל-candidates מנורמל — הוא המפתח שמאפשר
   * ל-webhook של Cal להתאים הזמנה למועמד. נכתב פעם אחת לכל מכשיר.
   */
  const authPhone = normalizePhone(session?.user?.phone);
  /*
   * QA 14.12: אחרי כניסה במכשיר שני claim ו-sync-cohort נקראו 4 פעמים בו-זמנית — ארבעה קוראים
   * (ResumeTracker, logEvent, pullState, AuthGate) עברו את בדיקת phone-synced לפני שהראשון
   * הספיק לכתוב אותה. אותה תבנית כמו anonSignIn: הראשון מסנכרן, השאר מדלגים.
   */
  if (authPhone && !phoneSyncInFlight) {
    try {
      if (localStorage.getItem("phone-synced") !== authPhone) {
        phoneSyncInFlight = true;
        await supabase.from("candidates").update({ phone: authPhone }).eq("id", candidateId);
        localStorage.setItem("phone-synced", authPhone);
        phoneSyncInFlight = false;
        /*
         * שיוך אוטומטי לפיילוט הבוגרים (16.9, docs/pilot-alumni-spec.md) —
         * בדיוק הרגע שהמפרט מכנה "הקוהורט נקבע בהרשמה". רץ ברקע (לא
         * await) כדי לא לעכב את זרימת האונבורדינג בשביל בדיקה שרלוונטית
         * למיעוט המועמדים; המסך הבא שקורא cachedCohort/refreshCohort
         * כבר יראה alumni אם הייתה התאמה.
         */
        if (session?.access_token) {
          fetch("/api/candidate/sync-cohort", {
            method: "POST",
            headers: { Authorization: `Bearer ${session.access_token}` },
          }).catch(() => { /* ignore — לא קריטי לאונבורדינג עצמו */ });
          /* רשומה שנרשמה על הטלפון הזה בלי אימות (12.10), וגם הזהות האנונימית של הדפדפן הזה (11.12) — עוברות לזהות המאומתת */
          void claimRecordByPhone(); /* /login קורא לזה שוב, והוא אידמפוטנטי */
        }
      }
    } catch { /* ignore */ }
  }
  // אובייקט גולמי מתקפל ל-{} ב-overlay של Next — מדפיסים מחרוזת כדי שהשדות תמיד יראו
  if (ensureError) console.error(
    `ensureCandidateId: failed to ensure candidates row — code=${ensureError.code} message=${ensureError.message} details=${ensureError.details} hint=${ensureError.hint}`
  );

  return candidateId;
}

/* ─── קוהורט (28.8) ──────────────────────────────────────────────────────────
 *
 * מקור האמת הוא `candidates.cohort` בשרת. localStorage הוא **מטמון בלבד**:
 * הדליפה המסוכנת אינה הקישור (הוא עובר בוואטסאפ ותמיד ידלוף) אלא איבוד
 * הקוהורט באמצע המסע — ניקוי דפדפן או מכשיר חדש — שהיה מקפיץ אדם באמצע
 * פיילוט חזרה לשישה שלבים ולטאב טעימות. לכן קוראים מהשרת ומרעננים מטמון.
 *
 * הקריאה סינכרונית בכוונה: מסך שממתין לרשת כדי לדעת כמה שלבים לצייר היה
 * מהבהב. ברירת המחדל main, כלומר ההתנהגות הקיימת בדיוק.
 */
export function cachedCohort(): CohortId {
  try {
    /*
      תצוגה מקדימה של המסע השני: ?demo=1&cohort=alumni.
      **לא נכתבת לשום מקום** — לא ל-localStorage ולא ל-DB — ותקפה רק לצפייה
      הנוכחית. מותנית ב-demo, שהוא ממילא הדגל הפנימי לסקירה; פרמטר ב-URL
      שמשנה קוהורט באמת היה בדיוק ערוץ הזליגה שנבנינו נגדו.

      היא יושבת כאן ולא בכל מסך בנפרד, כדי שפס ההתקדמות, מסך המסע, ה-FAQ
      ושלב 5 יראו את **אותו** קוהורט. תצוגה מקדימה שחלק מהמסך מכיר וחלק לא
      היא בדיוק מה שגרם לפס להראות "טעימות" בזמן שהזרימה כבר הייתה של בוגרים.
    */
    const q = new URLSearchParams(window.location.search);
    if (q.has("demo")) {
      const preview = q.get("cohort");
      if (isCohort(preview)) return preview;
    }
    const v = localStorage.getItem("cohort");
    return isCohort(v) ? v : "main";
  } catch { return "main"; }
}

/** מרענן את המטמון מהשרת. רץ ברקע ואינו חוסם רינדור */
export async function refreshCohort(): Promise<CohortId> {
  /*
    בתצוגה מקדימה השרת היה דורס את הפריוויו וכל רכיב שמרענן היה חוזר ל-main
    — וזה בדיוק מה שגרם לפס ההתקדמות להראות "טעימות" מעל זרימת בוגרים.
  */
  const q = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
  if (q?.has("demo") && isCohort(q.get("cohort"))) return q.get("cohort") as CohortId;
  const c = await getCandidate();
  const v = isCohort(c?.cohort) ? c!.cohort : "main";
  try {
    localStorage.setItem("cohort", v);
    /* מסלול מקוצר (9.12) — נגזר מהשרת בכל טעינה; ריק = המסלול הרגיל */
    const ft = (c as { fast_track_domain?: string | null } | null)?.fast_track_domain;
    const had = localStorage.getItem("fast-track");
    if (ft) localStorage.setItem("fast-track", ft); else localStorage.removeItem("fast-track");
    /* הרכז/ת רואה שזה "באמת נעשה" רק כשהסימון הגיע למכשיר של המשתתף/ת (10.12) */
    if (ft && had !== ft) logEvent("fast_track_received", { domain: ft });
  } catch { /* ignore */ }
  return v;
}

export async function getCandidate(): Promise<Candidate | null> {
  if (!supabase) return null;
  const candidateId = await ensureCandidateId();
  if (!candidateId) return null;

  const { data, error } = await supabase
    .from("candidates")
    .select("*")
    .eq("id", candidateId)
    .maybeSingle();

  if (error) {
    console.error("getCandidate failed", error);
    return null;
  }
  return data as Candidate | null;
}

export async function saveOnboarding(input: OnboardingInput): Promise<void> {
  if (!supabase) return;
  const candidateId = await ensureCandidateId();
  if (!candidateId) return;

  // שיוך מקישור אישי של רכזת (?coord=) — נקבע כבר בהרשמה, מאנדיי גובר בהמשך
  let coordinatorId: string | null = null;
  try { coordinatorId = localStorage.getItem("assigned-coord"); } catch { /* ignore */ }

  const { error } = await supabase.from("candidates").upsert({
    id: candidateId,
    ...(coordinatorId ? { coordinator_id: coordinatorId } : {}),
    first_name: input.firstName,
    last_name: input.lastName,
    gender: input.gender,
    age: input.age,
    region: input.region,
    ...(input.city ? { city: input.city } : {}),
    tech_interest_score: input.techInterestScore,
    blockers: input.blockers,
    onboarding_completed_at: new Date().toISOString(),
    last_active_at: new Date().toISOString(),
  });

  if (error) console.error("saveOnboarding failed", error);

  /*
   * מי שנרשם/ה ישירות (קישור שהועבר, לא מהלוח) — מקבל/ת שורה בלוח אינטק,
   * אחרת הרכז/ת לא רואה אותו/ה (31.10). לא חוסם את ההרשמה: נכשל ⇒ בדיקת הבוקר.
   */
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (session?.access_token) {
      void fetch("/api/candidate/ensure-board-row", {
        method: "POST", headers: { Authorization: `Bearer ${session.access_token}` },
      }).catch(() => { /* הבדיקה היומית תשלים */ });
    }
  } catch { /* ignore */ }
}

export async function updateCurrentStage(stage: number): Promise<void> {
  if (!supabase) return;
  const candidateId = await ensureCandidateId();
  if (!candidateId) return;

  const { error } = await supabase
    .from("candidates")
    .update({ current_stage: stage, last_active_at: new Date().toISOString() })
    .eq("id", candidateId);

  if (error) console.error("updateCurrentStage failed", error);
}

export async function getDomainRankings(): Promise<string[]> {
  if (!supabase) return [];
  const candidateId = await ensureCandidateId();
  if (!candidateId) return [];

  const { data, error } = await supabase
    .from("domain_rankings")
    .select("domain_id, rank")
    .eq("candidate_id", candidateId)
    .order("rank", { ascending: true });

  if (error) {
    console.error("getDomainRankings failed", error);
    return [];
  }
  return (data ?? []).map((row: { domain_id: string }) => row.domain_id);
}

export async function saveDomainRankings(domainIds: string[]): Promise<void> {
  if (!supabase) return;
  const candidateId = await ensureCandidateId();
  if (!candidateId) return;

  await supabase.from("domain_rankings").delete().eq("candidate_id", candidateId);

  if (domainIds.length === 0) return;

  const { error } = await supabase.from("domain_rankings").insert(
    domainIds.map((domainId, index) => ({
      candidate_id: candidateId,
      domain_id: domainId,
      rank: index + 1,
    }))
  );

  if (error) console.error("saveDomainRankings failed", error);
}

/**
 * שומר את התחום שנבחר דרך POST /api/domain-choice.
 * שולח את ה-access token של הסשן הנוכחי כדי שהשרת יזהה את המשתמש ויעדכן ב-Supabase.
 */
export async function saveChosenDomain(domainId: string): Promise<string | null> {
  if (!supabase) return "Supabase לא מוגדר — חסרים משתני סביבה";

  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) return "אין סשן פעיל";

  const response = await fetch("/api/domain-choice", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ domainId, accessToken: session.access_token }),
  });

  if (!response.ok) {
    const { error } = await response.json().catch(() => ({ error: "שגיאה בשמירת התחום" }));
    return error ?? "שגיאה בשמירת התחום";
  }
  return null;
}

/**
 * תרגום שגיאות אימות טלפון לעברית (6.10) — בדיקה חיה מול production חשפה
 * `otp_expired` מוצג כ-"Token has expired or is invalid" באנגלית, על מסך
 * שכולו עברית ובלי שום הכוונה להקיש קוד חדש. זה בדיוק מה שגרם למועמדים
 * "לא להצליח להתחבר": קוד שפג אחרי כ-60 שניות (ברירת המחדל של Supabase)
 * הוא זמן סביר לגמרי לקרוא SMS ולהקליד, ובלי תרגום/כפתור מיידי לקוד חדש
 * המסך פשוט נראה שבור. יושב כאן — מקור אחד לכל נקודות הכניסה שקוראות
 * ל-sendPhoneOtp/verifyPhoneOtp (login ואונבורדינג).
 */
function translatePhoneAuthError(error: { code?: string; message?: string } | null): string | null {
  if (!error) return null;
  switch (error.code) {
    case "otp_expired":
      return "הקוד שגוי או שפג תוקפו — אפשר לבקש קוד חדש";
    case "over_sms_send_rate_limit":
    case "over_request_rate_limit":
      return "יותר מדי ניסיונות — אפשר לנסות שוב בעוד כמה דקות";
    case "sms_send_failed":
    case "phone_provider_disabled":
      return "שליחת ה-SMS נכשלה — אפשר לנסות שוב בעוד רגע";
    case "validation_failed":
    case "phone_invalid":
      return "המספר לא נראה כמו נייד ישראלי — כדאי לבדוק אותו";
    default: {
      /*
        ⚠️ QA 16.10: משתתף ראה "{}" — Supabase החזיר message שאינו מחרוזת
        (אובייקט ריק). "עדיף אנגלית גולמית" נכון לנו, לא למשתתף: מה שמוצג
        חייב להיות משפט שאפשר לפעול לפיו. הגולמי נשאר בקונסול.
      */
      console.error("phone auth error", error);
      const m = typeof error.message === "string" ? error.message.trim() : "";
      if (m && m !== "{}" && /[א-ת]/.test(m)) return m;
      return "לא הצלחנו לשלוח קוד למספר הזה. כדאי לבדוק שהמספר נכון ולנסות שוב";
    }
  }
}

/** נייד ישראלי: 05X-XXXXXXX, עם או בלי 0 / 972 בהתחלה */
export function isIsraeliMobile(raw: string): boolean {
  const d = raw.replace(/\D/g, "");
  const national = d.startsWith("972") ? d.slice(3) : d.startsWith("0") ? d.slice(1) : d;
  return /^5\d{8}$/.test(national);
}

/**
 * שולח קוד OTP למספר טלפון — **תמיד** דרך signInWithOtp, לא updateUser (6.10).
 *
 * עד עכשיו, session אנונימי (זה שכל מועמד/ת מתחיל/ה איתו) עבר דרך
 * updateUser({phone}) כדי "לשדרג" אותו ולשמור את אותו id. בבדיקה חיה
 * מול production זה נכשל ב-100% מהמקרים עם `unexpected_failure:
 * "Invalid payload sent to hook"` — זו תקלה מתועדת של Supabase עצמה,
 * לא קוד שלנו: gotrue דוחה כל payload עם phone_change על session
 * אנונימי כש-Send SMS Hook מותאם אישית מוגדר (מה שיש לנו, כי 019sms
 * לא פרובайдר native נתמך).
 * https://supabase.com/docs/guides/troubleshooting/auth-hooks-invalid-payload-when-anonymous-users-attempt-phone-changes-022c47
 * Supabase ממליצים במפורש להימנע מ-phone_change על session אנונימי —
 * לא "לחכות לתיקון".
 *
 * המחיר של המעבר ל-signInWithOtp: הוא לא משדרג את ה-session האנונימי,
 * הוא יוצר/מזהה זהות נפרדת. באונבורדינג הרגיל זה בטוח — StepPhone קודם
 * ל-saveOnboarding, כך שאין עדיין שום נתון אמיתי על ה-id האנונימי לאבד.
 * מי שכבר צבר התקדמות אמיתית כאנונימי/ת (טעימות, דירוגים) ורק אז מאמת/ת
 * טלפון (בעיקר דרך /login, לא דרך אונבורדינג רגיל) עדיין יכול/ה לאבד
 * היסטוריה כזו — זה לא נפתר כאן, נרשם כפריט פתוח נפרד.
 */
export async function sendPhoneOtp(phone: string): Promise<string | null> {
  if (!supabase) return "Supabase לא מוגדר — חסרים משתני סביבה";

  const { error } = await supabase.auth.signInWithOtp({ phone });
  return translatePhoneAuthError(error);
}

export async function verifyPhoneOtp(phone: string, token: string): Promise<string | null> {
  if (!supabase) return "Supabase לא מוגדר — חסרים משתני סביבה";

  const { error } = await supabase.auth.verifyOtp({ phone, token, type: "sms" });
  return translatePhoneAuthError(error);
}

export async function isAnonymousSession(): Promise<boolean> {
  if (!supabase) return false;
  const { data: { session } } = await supabase.auth.getSession();
  return Boolean(session?.user?.is_anonymous);
}

/**
 * כניסה עם Google — מפנה לגוגל ואז חוזרת ל-redirectTo כשה-session כבר מוכן.
 * אם יש session אנונימי (המצב הרגיל לפני התחברות), מקשרים את חשבון Google
 * אליו עם linkIdentity במקום signInWithOAuth — בדיוק כמו phone_change אצל
 * sendPhoneOtp — כדי לשדרג את אותו משתמש בלי לאבד את ה-id והנתונים שלו.
 */
export async function signInWithGoogle(redirectTo: string): Promise<string | null> {
  if (!supabase) return "Supabase לא מוגדר — חסרים משתני סביבה";

  const { data: { session } } = await supabase.auth.getSession();

  if (session?.user?.is_anonymous) {
    const { error } = await supabase.auth.linkIdentity({ provider: "google", options: { redirectTo } });
    return error?.message ?? null;
  }

  const { error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo } });
  return error?.message ?? null;
}

/**
 * התנתקות — מסיימת את ה-session **ומנקה את מצב המשתתף/ת בדפדפן** (11.12).
 * עד היום (16.9) ההתקדמות נשארה "של המכשיר" — זה נכתב כשהדפדפן היה מקור האמת.
 * מ-12.10 השרת הוא המקור, ומי שמתנתק/ת ומישהו אחר נכנס/ת אחריו/ה (טלפון משותף)
 * היה מוריש/ה לו/ה את הכל. הזהות הבאה מושכת את שלה מהשרת.
 */
export async function signOutCandidate(): Promise<void> {
  if (supabase) await supabase.auth.signOut().catch(() => { /* ignore */ });
  clearParticipantState();
}

export const supabaseReady = supabaseEnabled;

// ─── Tasks ───────────────────────────────────────────────────────────────────

export type Task = {
  id: string;
  candidate_id: string;
  stage: number;
  task_key: string;
  label: string;
  status: "pending" | "in-progress" | "done";
  progress: number;
  fail_count: number;
};

// Default tasks to seed per stage on first visit
const STAGE_TASKS: Record<number, Array<{ task_key: string; label: string; status: Task["status"]; progress: number }>> = {
  1: [
    { task_key: "app-download",       label: "הורדת האפליקציה",           status: "done",        progress: 100 },
    { task_key: "base-questionnaire", label: "מילוי שאלון בסיס",           status: "done",        progress: 100 },
    { task_key: "awaiting-approval",  label: "המתנה לאישור הרכזת",         status: "in-progress", progress: 0   },
  ],
  2: [
    { task_key: "intake-meeting",   label: "הגעה למפגש הפתיחה",            status: "pending", progress: 0 },
    { task_key: "roadmap-signing",  label: "חתימה על מפת הדרכים האישית",   status: "pending", progress: 0 },
  ],
  3: [
    { task_key: "sim-code",    label: "השלמת סימולציית קוד",   status: "pending", progress: 0 },
    { task_key: "sim-data",    label: "השלמת סימולציית דאטה",  status: "pending", progress: 0 },
    { task_key: "sim-cyber",   label: "השלמת סימולציית סייבר", status: "pending", progress: 0 },
    { task_key: "sim-ai",      label: "השלמת סימולציית AI",    status: "pending", progress: 0 },
    { task_key: "sim-ux",      label: "השלמת סימולציית UX",    status: "pending", progress: 0 },
    { task_key: "sim-marketing", label: "השלמת סימולציית מרקטינג", status: "pending", progress: 0 },
  ],
  4: [
    { task_key: "research-institutes", label: "חקר מוסדות לימוד",            status: "pending", progress: 0 },
    { task_key: "compare-programs",    label: "השוואת תוכניות לימוד",         status: "pending", progress: 0 },
    { task_key: "third-meeting",       label: "מפגש שלישי עם הרכזת",          status: "pending", progress: 0 },
  ],
  5: [
    { task_key: "scholarship-check", label: "בדיקת זכאות למלגה",       status: "pending", progress: 0 },
    { task_key: "financial-docs",    label: "הכנת מסמכים פיננסיים",     status: "pending", progress: 0 },
    { task_key: "contact-institute", label: "יצירת קשר עם המוסד",       status: "pending", progress: 0 },
  ],
  6: [
    { task_key: "final-registration", label: "אימות רישום סופי", status: "pending", progress: 0 },
  ],
};

/**
 * Seed default tasks for a stage if none exist, then return all tasks for that stage.
 */
export async function getTasks(stage: number): Promise<Task[]> {
  if (!supabase) return [];
  const candidateId = await ensureCandidateId();
  if (!candidateId) return [];

  const defaults = STAGE_TASKS[stage] ?? [];

  // Upsert defaults — ignore if already exist (on_conflict = task_key per candidate)
  if (defaults.length > 0) {
    await supabase.from("tasks").upsert(
      defaults.map((t) => ({
        candidate_id: candidateId,
        stage,
        task_key: t.task_key,
        label: t.label,
        status: t.status,
        progress: t.progress,
      })),
      { onConflict: "candidate_id,task_key", ignoreDuplicates: true }
    );
  }

  const { data, error } = await supabase
    .from("tasks")
    .select("*")
    .eq("candidate_id", candidateId)
    .eq("stage", stage)
    .order("updated_at", { ascending: true });

  if (error) { console.error("getTasks failed", error); return []; }
  return (data ?? []) as Task[];
}

export async function updateTask(
  taskKey: string,
  status: Task["status"],
  progress?: number
): Promise<void> {
  if (!supabase) return;
  const candidateId = await ensureCandidateId();
  if (!candidateId) return;

  const patch: Record<string, unknown> = { status, updated_at: new Date().toISOString() };
  if (progress !== undefined) patch.progress = progress;

  const { error } = await supabase
    .from("tasks")
    .update(patch)
    .eq("candidate_id", candidateId)
    .eq("task_key", taskKey);

  if (error) console.error("updateTask failed", error);
}

// ─── Simulation progress ─────────────────────────────────────────────────────

export type SimProgress = {
  domain_id: string;
  step: number;
  completed: boolean;
  score: number | null;
};

export async function getSimulationProgress(domainId: string): Promise<SimProgress | null> {
  if (!supabase) return null;
  const candidateId = await ensureCandidateId();
  if (!candidateId) return null;

  const { data, error } = await supabase
    .from("simulation_progress")
    .select("domain_id, step, completed, score")
    .eq("candidate_id", candidateId)
    .eq("domain_id", domainId)
    .maybeSingle();

  if (error) { console.error("getSimulationProgress failed", error); return null; }
  return data as SimProgress | null;
}

export async function saveSimulationProgress(
  domainId: string,
  step: number,
  completed: boolean,
  score?: number
): Promise<void> {
  if (!supabase) return;
  const candidateId = await ensureCandidateId();
  if (!candidateId) return;

  const { error } = await supabase.from("simulation_progress").upsert({
    candidate_id: candidateId,
    domain_id: domainId,
    step,
    completed,
    score: score ?? null,
    updated_at: new Date().toISOString(),
  }, { onConflict: "candidate_id,domain_id" });

  if (error) console.error("saveSimulationProgress failed", error);
}

// ─── Stage 3-5 sync + funnel events (14.8.2026, אחרי המיגרציה) ────────────────

/**
 * אירוע פאנל — fire-and-forget. לעולם לא מפיל את ה-UI: מדידה היא תוצר
 * לוואי, לא תנאי. זה מה שממלא את funnel_events שדף האנליטיקות קורא.
 */
export function logEvent(name: string, props: Record<string, unknown> = {}): void {
  if (!supabase) return;
  ensureCandidateId().then(candidateId => {
    if (!candidateId) return;
    supabase!.from("funnel_events")
      .insert({ candidate_id: candidateId, name, props })
      .then(({ error }) => { if (error) console.error("logEvent failed", error); });
  });
}

/**
 * נגיעה — "מתי האדם היה כאן בפעם האחרונה".
 *
 * נקרא מ-ResumeTracker בכל ניווט, כלומר גם עצם פתיחת האפליקציה נספרת.
 * **מרוסן לפעם בשעה** דרך חותמת ב-localStorage: אנחנו סופרים ימים, לא
 * לחיצות, ואין שום סיבה לכתוב לבסיס הנתונים על כל מסך.
 *
 * למה זה קיים בכלל: עד היום last_active_at התעדכן רק בהרשמה ובמעבר שלב,
 * כך שמי שנכנס כל יום ולא עבר שלב נראה לרכזת כאילו נעלם מיום ההרשמה.
 * הסיגנל שנראה הכי אמין במסך היה בעצם השקרי ביותר.
 *
 * הערה על השעון: הזמן נכתב מהמכשיר, ואצל חלק מהאנשים הוא שגוי. לכן
 * /api/coordinator לוקח את המקסימום בין השדה הזה לבין האירוע האחרון
 * ב-funnel_events, שמקבל חותמת מהשרת.
 */
const TOUCH_KEY = "last-touch-at";
const TOUCH_EVERY_MS = 60 * 60 * 1000;

/**
 * סנכרון התקדמות הטעימות לשרת (נתי 20.8 — מפת המסע של הרכזת).
 *
 * סיום day/mystery/experience נכתב עד היום רק ל-localStorage, ולכן מפה
 * שתציג אותו אצל הרכזת הייתה מציגה ריק גם למי שסיים. במקום לתקן שנים-עשר
 * כפתורי "מיציתי" שונים — נקודת סנכרון אחת שרואה את הדגלים מכל תחום,
 * מדווחת רק הפרשים (taste_done), ותופסת רטרואקטיבית גם השלמות עבר.
 */
export function syncTasteProgress(): void {
  if (!supabase || typeof window === "undefined") return;
  try {
    const domains = ["code", "data", "cyber", "networks", "hardware", "ai", "ux", "marketing", "qa"];
    const steps = ["sim", "day", "mystery", "experience", "analytics"];
    const synced: Record<string, boolean> = JSON.parse(localStorage.getItem("taste-synced") ?? "{}");
    let changed = false;
    for (const d of domains) {
      const raw = localStorage.getItem(`${d}-journey`);
      if (!raw) continue;
      const j = JSON.parse(raw) as Record<string, unknown>;
      for (const step of steps) {
        const key = `${d}.${step}`;
        if (j[step] === true && !synced[key]) {
          logEvent("taste_done", { domain: d, step });
          synced[key] = true;
          changed = true;
        }
      }
    }
    if (changed) localStorage.setItem("taste-synced", JSON.stringify(synced));
  } catch { /* ignore */ }
}

export function touchActivity(): void {
  if (!supabase || typeof window === "undefined") return;
  try {
    const prev = Number(localStorage.getItem(TOUCH_KEY) ?? 0);
    if (Date.now() - prev < TOUCH_EVERY_MS) return;
    localStorage.setItem(TOUCH_KEY, String(Date.now()));
  } catch { /* מצב פרטי — ממשיכים בלי ריסון */ }

  ensureCandidateId().then(candidateId => {
    if (!candidateId) return;
    supabase!.from("candidates")
      .update({ last_active_at: new Date().toISOString() })
      .eq("id", candidateId)
      .then(({ error }) => { if (error) console.error("touchActivity failed", error); });
  });
}

/** ציוני SCCT מכלי עיבוד החוויה. הסקאלות באפליקציה הן 1–5 */
export async function saveScctScore(
  domainId: string,
  interest: number | null,
  selfEfficacy: number | null,
  outcomeExpect: number | null,
  note?: string
): Promise<void> {
  if (!supabase) return;
  const candidateId = await ensureCandidateId();
  if (!candidateId) return;
  const { error } = await supabase.from("scct_scores").upsert({
    candidate_id: candidateId,
    domain_id: domainId,
    interest: interest ?? null,
    self_efficacy: selfEfficacy ?? null,
    outcome_expect: outcomeExpect ?? null,
    note: note ?? null,
  }, { onConflict: "candidate_id,domain_id" });
  if (error) console.error("saveScctScore failed", error);
}

/** שלב 4 — התשובות, ההמלצה והרשימה. upsert על שורת המועמד */
export async function savePathsAnswers(patch: {
  answers?: Record<string, string>;
  recommendation?: "degree" | "mahat" | "bootcamp";
  scores?: Record<string, number>;
  shortlist?: unknown[];
  research?: Record<string, unknown>;
  completed?: boolean;
}): Promise<void> {
  if (!supabase) return;
  const candidateId = await ensureCandidateId();
  if (!candidateId) return;
  const row: Record<string, unknown> = { candidate_id: candidateId, updated_at: new Date().toISOString() };
  if (patch.answers) row.answers = patch.answers;
  if (patch.recommendation) row.recommendation = patch.recommendation;
  if (patch.scores) row.scores = patch.scores;
  if (patch.shortlist) row.shortlist = patch.shortlist;
  if (patch.research) row.research = patch.research;
  if (patch.completed) row.completed_at = new Date().toISOString();
  const { error } = await supabase.from("paths_answers").upsert(row, { onConflict: "candidate_id" });
  if (error) console.error("savePathsAnswers failed", error);
}

/**
 * הרכז/ת של המשתתף/ת — **נקבע/ת בשרת** (/api/candidate/my-coordinator).
 *
 * ⚠️ עד 11.10 זה נבחר כאן, בדפדפן: בלי שיוך — "הרכז/ת הפעיל/ה הראשון/ה
 * בטבלה", כלומר נתי, שלא מלווה משתתפים. משתתפת של סיון ראתה את היומן ואת
 * השם שלו. השרת בודק שיוך ⇐ טלפון בלוח אינטק ⇐ רכז/ת קליטה, ולעולם לא
 * בוחר מי שלא מלווה. null = לא ידוע — והמסך אומר את זה ולא מנחש.
 */
export type MyCoordinator = {
  id: string;
  name: string;
  /** "פגישה ראשונה עם סיון" — שם פרטי בלבד */
  firstName: string;
  phone: string;
  /** קישורי Cal פר-פגישה (מה שאחרי cal.com/). ריק = לרכז/ת אין עדיין יומן לפגישה הזאת */
  calLinks: { 1: string; 2: string; 3: string };
};

let coordinatorCache: Promise<MyCoordinator | null> | null = null;

export async function myCoordinator(): Promise<MyCoordinator | null> {
  if (!supabase) return null;
  /* כמה מסכים שואלים באותה טעינה — קריאה אחת לשרת */
  if (coordinatorCache) return coordinatorCache;
  coordinatorCache = (async () => {
    try {
      await ensureCandidateId();
      const { data: { session } } = await supabase!.auth.getSession();
      if (!session?.access_token) return null;
      const r = await fetch("/api/candidate/my-coordinator", {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      if (!r.ok) return null;
      const j = await r.json();
      return (j.coordinator ?? null) as MyCoordinator | null;
    } catch {
      return null;
    }
  })();
  const res = await coordinatorCache;
  /* כישלון לא נשמר — הניסיון הבא ינסה שוב */
  if (!res) coordinatorCache = null;
  return res;
}

/**
 * אישור הלימודים — המסמך היחיד שאנחנו כן שומרים (נתי 20.8): האסמכתא
 * שמשרד העבודה דורש. כל מועמד כותב רק לתיקייה של עצמו (RLS לפי auth.uid).
 */
export async function uploadEnrollmentDoc(file: File): Promise<string | null> {
  if (!supabase) return null;
  const candidateId = await ensureCandidateId();
  if (!candidateId) return null;
  const ext = file.name.split(".").pop() || "pdf";
  const path = `${candidateId}/enrollment-${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from("enrollment-docs").upload(path, file, { upsert: true });
  if (error) { console.error("uploadEnrollmentDoc failed", error); return null; }
  logEvent("enrollment_doc_uploaded", {});
  try { localStorage.setItem("enrollment-doc-path", path); } catch { }
  /* "נרשמ/ה ללימודים" בלוח — השרת בודק בעצמו שהקובץ קיים (23.11). לא חוסם */
  void (async () => {
    try {
      const { data: { session } } = await supabase!.auth.getSession();
      if (session?.access_token) await fetch("/api/candidate/enrollment-uploaded", {
        method: "POST", headers: { Authorization: `Bearer ${session.access_token}` } });
    } catch { /* בדיקת הבוקר משלימה (ENROLL_SYNC_LIVE) */ }
  })();
  return path;
}

/**
 * תאריכי הלימודים לדיווח למשרד העבודה (15.12, נתי): התאריך שעל האישור, ומתי מתחילים ללמוד.
 * המשתתף/ת מקליד/ה אחרי ההעלאה; השרת בודק שיש קובץ, שומר ב-candidates ומשקף ללוח.
 */
export async function saveStudyDates(d: { enrollmentDate: string; startDate: string }): Promise<boolean> {
  if (!supabase) return false;
  try {
    localStorage.setItem("enrollment-date", d.enrollmentDate);
    localStorage.setItem("studies-start-date", d.startDate);
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) return false;
    const r = await fetch("/api/candidate/enrollment-uploaded", {
      method: "POST", headers: { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" },
      body: JSON.stringify(d),
    });
    logEvent("study_dates_saved", { enrollmentDate: d.enrollmentDate, startDate: d.startDate });
    return r.ok;
  } catch { return false; }
}

/** קישור חתום לצפייה חוזרת — שעה אחת, מספיק לפתיחה */
export async function enrollmentDocUrl(): Promise<string | null> {
  if (!supabase) return null;
  try {
    const path = localStorage.getItem("enrollment-doc-path");
    if (!path) return null;
    const { data, error } = await supabase.storage.from("enrollment-docs").createSignedUrl(path, 3600);
    if (error) { console.error("enrollmentDocUrl failed", error); return null; }
    return data.signedUrl;
  } catch { return null; }
}

/** הכיוון שנבחר בשער שלב 4 — עד שני תחומים, מופרדים בפסיק */
export async function saveChosenDomains(domains: string[]): Promise<void> {
  if (!supabase) return;
  const candidateId = await ensureCandidateId();
  if (!candidateId) return;
  const { error } = await supabase
    .from("candidates")
    .update({ chosen_domain: domains.join(",") })
    .eq("id", candidateId);
  if (error) console.error("saveChosenDomains failed", error);
}

/**
 * שלב 5 — סנכרון המשימות. localStorage נשאר מקור האמת המקומי; זה השיקוף
 * שהרכזת והאנליטיקות רואים.
 *
 * **עודכן 17.8: upsert במקום מחיקה-והכנסה.** הגרסה הקודמת מחקה את כל
 * השורות בכל שמירה, ולכן open_count התאפס בכל פעם — כלומר הסיגנל
 * "נפתחה שלוש פעמים ולא נסגרה" לא יכול היה לירות גם אם מישהו היה סופר.
 * שורות שנמחקו מקומית עדיין נמחקות, אבל לפי הפרש ולא בגריפה.
 */
export async function syncPlanTasks(tasks: Array<{
  id: string; title: string; note?: string; area: string;
  due: string | null; source: string; status: string;
  openCount?: number; doneAt?: string | null;
}>): Promise<void> {
  if (!supabase) return;
  const candidateId = await ensureCandidateId();
  if (!candidateId) return;

  if (tasks.length) {
    const { error } = await supabase.from("plan_tasks").upsert(tasks.map(t => ({
      candidate_id: candidateId,
      id: t.id,
      title: t.title,
      note: t.note ?? null,
      area: t.area,
      due_date: t.due ? t.due.slice(0, 10) : null,
      source: t.source,
      status: t.status,
      open_count: t.openCount ?? 0,
      // מתי נסגרה בפועל — לא מתי סונכרנה
      done_at: t.status === "done" ? (t.doneAt ?? new Date().toISOString()) : null,
      updated_at: new Date().toISOString(),
    })), { onConflict: "candidate_id,id" });
    if (error) console.error("syncPlanTasks upsert failed", error);
  }

  // מה שנמחק מקומית — נמחק גם כאן, אבל רק הוא
  const { data: existing } = await supabase
    .from("plan_tasks").select("id").eq("candidate_id", candidateId);
  const local = new Set(tasks.map(t => t.id));
  const stale = (existing ?? []).map(r => r.id as string).filter(id => !local.has(id));
  if (stale.length) {
    await supabase.from("plan_tasks").delete().eq("candidate_id", candidateId).in("id", stale);
  }
}

export async function syncPlanDocuments(docs: Array<{
  id: string; name: string; have: boolean; locations: string[];
}>): Promise<void> {
  if (!supabase) return;
  const candidateId = await ensureCandidateId();
  if (!candidateId) return;
  await supabase.from("plan_documents").delete().eq("candidate_id", candidateId);
  if (!docs.length) return;
  const { error } = await supabase.from("plan_documents").insert(
    docs.map(d => ({ candidate_id: candidateId, id: d.id, name: d.name, have: d.have, locations: d.locations }))
  );
  if (error) console.error("syncPlanDocuments failed", error);
}

export async function syncPlanApplications(apps: Record<string, string>): Promise<void> {
  if (!supabase) return;
  const candidateId = await ensureCandidateId();
  if (!candidateId) return;
  const rows = Object.entries(apps).map(([fundingId, status]) => ({
    candidate_id: candidateId,
    funding_id: fundingId,
    status,
    decided_at: status === "accepted" || status === "rejected" ? new Date().toISOString() : null,
    updated_at: new Date().toISOString(),
  }));
  if (!rows.length) return;
  const { error } = await supabase.from("plan_applications")
    .upsert(rows, { onConflict: "candidate_id,funding_id" });
  if (error) console.error("syncPlanApplications failed", error);
}

/**
 * שחזור ההתקדמות לדפדפן ריק (סיון, 11.10) — ראה /api/candidate/restore.
 *
 * משתתף בפגישה 2 נכנס עם הטלפון בדפדפן אחר ונזרק לאונבורדינג: הכניסה
 * החזירה זהות ולא מקום, כי המקום חי ב-localStorage. כאן מושכים מהשרת את
 * המפתחות שהמסכים קוראים, ו**כותבים רק את מה שחסר** — מצב מקומי תמיד גובר.
 * מחזיר true אם יש הרשמה שהושלמה בשרת (כלומר: לא לשלוח לאונבורדינג).
 */
export async function restoreProgressFromServer(): Promise<boolean> {
  if (!supabase || typeof window === "undefined") return false;
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) return false;
    const r = await fetch("/api/candidate/restore", {
      headers: { Authorization: `Bearer ${session.access_token}` },
    });
    if (!r.ok) return false;
    const j = await r.json() as { restored: boolean; keys: Record<string, string> };
    if (!j.restored) return false;
    for (const [k, v] of Object.entries(j.keys)) {
      if (v && localStorage.getItem(k) === null) localStorage.setItem(k, v);
    }
    logEvent("progress_restored", { keys: String(Object.keys(j.keys).length) });
    return true;
  } catch {
    return false;
  }
}

/**
 * איחוד: מי שאימת טלפון מקבל את הרשומה שנרשמה עליו בלי אימות (12.10).
 * ראה /api/candidate/claim ומיגרציה 016. נקרא **לפני** השחזור — אחרת
 * השחזור קורא שורה ריקה. אידמפוטנטי, ולכן בטוח בכל כניסה.
 */
export async function claimRecordByPhone(): Promise<boolean> {
  if (!supabase) return false;
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token || session.user?.is_anonymous) return false;
    /* הזהות האנונימית שהדפדפן הזה עבד בה לפני הכניסה (11.12) — השרת מאחד אותה לתוך המאומתת */
    const anon = localStorage.getItem(PREV_ANON_KEY);
    const r = await fetch("/api/candidate/claim", {
      method: "POST",
      headers: { Authorization: `Bearer ${session.access_token}`, "Content-Type": "application/json" },
      body: JSON.stringify(anon && anon !== session.user.id ? { anon } : {}),
    });
    if (!r.ok) return false;
    const j = await r.json() as { claimed?: boolean; merged?: boolean };
    /* נקרא פעם אחת לכל מעבר זהות — אחרי שהשרת ענה (גם "אין מה לאחד") אין יותר מה לזכור */
    if (anon) localStorage.removeItem(PREV_ANON_KEY);
    return !!j.claimed || !!j.merged;
  } catch {
    return false;
  }
}

/* ─── מעבר מזהות אנונימית לזהות מאומתת על אותו מכשיר (11.12) ───────────────────── */
const PREV_ANON_KEY = "prev-anon-uid";

/** השער (AuthGate) זוכר את הזהות האנונימית של הדפדפן לפני שהוא שולח להתחברות */
export function rememberAnonymousIdentity(uid: string): void {
  try { localStorage.setItem(PREV_ANON_KEY, uid); } catch { /* ignore */ }
}

/**
 * לפני המשיכה מהשרת אחרי כניסה שהחליפה זהות אנונימית: דגלי הפגישות של הדפדפן
 * **אינם מצב מכשיר** — פגישות הן עובדה מ-Cal ומהרכז/ת. אצל אברהם (11.12) "פגישה 2
 * נקבעה/התקיימה" שהוצהרו בזהות האנונימית נשפכו למאומתת ויצרו פגישות רפאים.
 * רק כשבאמת היה מעבר (prev-anon-uid קיים) — אחרת מחיקה מקומית הייתה נשלחת לשרת כמחיקה.
 */
export function dropAnonymousDeviceFlags(): void {
  try {
    if (!localStorage.getItem(PREV_ANON_KEY)) return;
    for (const k of Object.keys(localStorage)) if (/^meeting-/.test(k) || k === "at-risk") localStorage.removeItem(k);
  } catch { /* ignore */ }
}
