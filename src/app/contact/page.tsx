"use client";
import { meetingLabelFor, meetingsFor, type CohortId } from "@/data/journey";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Cal, { getCalApi } from "@calcom/embed-react";
import BottomNav from "@/components/ui/BottomNav";
import Link from "next/link";
import { currentMeeting, clearStaleMeetingMarks, meetingStatus, MEETING_META, genderMeetingWhat, type MeetingNum } from "@/data/meetings";
import { logEvent, myCoordinator, cachedCohort } from "@/lib/candidate";
import { completedTastes, tastesNeeded, fastTrackDomain } from "@/lib/tastes";
import { supabase } from "@/lib/supabase";
import { syncMyMeetings } from "@/lib/meetingSync";

/** "פגישה 2 מתוך 2" לבוגרים ולמסלול המקוצר — אין להם פגישה 2 (meetingsFor, 28.12). עד היום: "3 מתוך 3" */
function meetingOfText(n: MeetingNum): string {
  let cohort: CohortId = "main"; let fast = false;
  try { cohort = cachedCohort(); fast = !!fastTrackDomain(localStorage); } catch { /* ignore */ }
  return `פגישה ${meetingLabelFor(cohort, n, fast)} מתוך ${meetingsFor(cohort, fast).length}`;
}


const HEEBO = { fontFamily: "'Heebo', sans-serif", fontWeight: 900 };

/**
 * מחלץ את מועד תחילת הפגישה מהמטען של Cal.com.
 * המבנה לא יציב בין גרסאות, ולכן סורקים כמה שמות מקובלים ומחזירים null
 * אם אף אחד לא נמצא — עדיף בלי מועד מאשר עם מועד שגוי.
 */
function extractStart(e: unknown): string | null {
  const seen = new Set<unknown>();
  const KEYS = ["startTime", "start", "date", "when", "bookingStartTime"];

  const walk = (v: unknown, depth: number): string | null => {
    if (!v || typeof v !== "object" || depth > 5 || seen.has(v)) return null;
    seen.add(v);
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
      if (KEYS.includes(k) && typeof val === "string") {
        const d = new Date(val);
        if (!Number.isNaN(d.getTime())) return d.toISOString();
      }
      const nested = walk(val, depth + 1);
      if (nested) return nested;
    }
    return null;
  };

  return walk(e, 0);
}

export default function ContactPage() {
  const router = useRouter();
  /** null עד שיודעים — כדי לא לטעון את היומן של הפגישה הלא נכונה ואז להחליף */
  const [meeting, setMeeting] = useState<MeetingNum | null>(null);
  /**
   * היומן של הרכזת המשויכת (מהסגל ב-DB). null = עוד בודקים, "" = אין לה
   * קישור משלה — נופלים לברירת המחדל מ-meetings.ts. הרינדור מחכה לבדיקה
   * כדי לא לטעון יומן של רכזת אחת ואז להחליף לשנייה מול העיניים.
   */
  const [assignedCal, setAssignedCal] = useState<string | null>(null);
  /**
   * נעילת פגישה 2 (נתי, 22.11): היומן לא נפתח לפני 2 טעימות שלמות. עד היום
   * זו הייתה נעילה רכה — הכפתור במסך הטעימות הופיע רק אחרי 2, אבל טאב
   * "רכז/ת" שלח ליומן של פגישה 2 כבר אחרי טעימה אחת או אחרי שאלון המסלולים.
   * null = לא נעול; מספר = כמה טעימות חסרות.
   * לא נועל: מי שכבר קבע/ה (קביעה מחדש אחרי פספוס), בוגרים (אין להם
   * טעימות), ותצוגת דמו.
   */
  const [tastesMissing, setTastesMissing] = useState<number | null>(null);

  useEffect(() => {
    const param = new URLSearchParams(window.location.search).get("m");
    const n = param && ["1", "2", "3"].includes(param)
      ? (Number(param) as MeetingNum)
      : currentMeeting(localStorage);
    const q = new URLSearchParams(window.location.search);
    const missing = tastesNeeded(localStorage) - completedTastes(localStorage).length;
    if (n === 2 && missing > 0 && cachedCohort() !== "alumni" && !q.has("demo")
        && localStorage.getItem("meeting-2-booked") !== "true") {
      setTastesMissing(missing);
      logEvent("meeting_locked", { n: "2", missing: String(missing) });
    }
    setMeeting(n);
    try {
      const ob = JSON.parse(localStorage.getItem("onboarding") || "{}");
      const name = [ob.firstName, ob.lastName].filter(Boolean).join(" ")
        || [localStorage.getItem("user-name"), localStorage.getItem("user-lastname")].filter(Boolean).join(" ")
        || "";
      const phone = localStorage.getItem("phone-synced") || "";
      /*
       * UX 14.12: הטלפון נשלח רק לשדה תזכורת ה-SMS של Cal, ולכן שאלת הטלפון בטופס
       * (attendeePhoneNumber, חובה אצל הרכזים) נשארה ריקה 20 שניות אחרי שהאדם אימת
       * אותו ב-SMS. 11 מ-27 ראו יומן ולא קבעו. ממלאים את כל השדות שיש לנו.
       */
      setPrefill(p => ({ ...p,
        ...(name ? { name } : {}),
        ...(phone ? { attendeePhoneNumber: "+" + phone, phone: "+" + phone, smsReminderNumber: "+" + phone } : {}),
      }));
    } catch { /* ignore */ }

    myCoordinator()
      .then(c => {
        setAssignedCal(c?.calLinks[n] ?? "");
        if (c?.phone) setCoord({ name: c.name, phone: c.phone });
      })
      .catch(() => setAssignedCal(""));
  }, []);

  useEffect(() => {
    if (!meeting || tastesMissing !== null) return;
    /*
     * 🐛 28.12: ה-namespace של Cal חי לכל אורך הסשן, ו-cal("on") רק מוסיף מאזינים.
     * ביקור ביומן פגישה 1 ואחריו ביומן פגישה 2 השאירו את המאזין של פגישה 1 חי —
     * קביעת פגישה 2 הפעילה את שניהם: נרשם meeting_booked גם ל-1 וגם ל-2, נכתב
     * meeting-1-booked-at, והמאזין הישן שלח למרחב ההמתנה. כל מאזין נרשם כאן
     * ומוסר ביציאה מהמסך או כשמספר הפגישה משתנה.
     */
    let cancelled = false;
    const registered: { action: string; callback: (e: unknown) => void }[] = [];
    let calRef: ((...args: unknown[]) => void) | null = null;
    (async () => {
      /*
       * מדידת מסך התיאום — עד היום נרשמה רק ההצלחה.
       *
       * מי שהגיע ליומן, הסתכל ויצא פשוט לא היה קיים בנתונים, ולכן לא הייתה
       * שום דרך לדעת אם מסך הפגישה מפיל אנשים. היומן עצמו הוא חלון מוטמע
       * ואנחנו לא רואים לתוכו — אבל ההפרש בין "הגיע" ל"קבע" הוא בדיוק
       * המספר החשוב, ו-linkReady מפריד בין "לא רצה" ל"היומן לא נטען אצלו",
       * שקורה בחיבור איטי ונראה למועמד כמו מסך שבור.
       */
      logEvent("meeting_open", { n: String(meeting) });

      // המקור המדויק למועד, אם Cal שלח אותו. משמש כברירה ראשונה על פני החיטוט
      let startFromV2: string | null = null;

      const calApi = await getCalApi({ namespace: "contact" });
      if (cancelled) return;
      calRef = calApi as unknown as (...args: unknown[]) => void;
      const cal = ((cmd: string, arg: { action?: string; callback?: (e: unknown) => void } & Record<string, unknown>) => {
        if (cmd === "on" && arg.action && arg.callback) registered.push({ action: arg.action, callback: arg.callback });
        (calApi as unknown as (...args: unknown[]) => void)(cmd, arg);
      });
      cal("ui", { hideEventTypeDetails: false, layout: "month_view", theme: "light" });
      cal("on", {
        action: "linkReady",
        callback: () => logEvent("meeting_calendar_ready", { n: String(meeting) }),
      });
      /*
       * היומן לא נטען — כישלון שנראה למועמד כמו מסך ריק ושבור, והוא לעולם
       * לא ידווח עליו. בלי האירוע הזה הוא נספר כמי ש"לא רצה לקבוע".
       */
      cal("on", {
        action: "linkFailed",
        callback: (e: unknown) => {
          const d = (e as { detail?: { data?: { code?: string; msg?: string } } })?.detail?.data;
          logEvent("meeting_calendar_failed", { n: String(meeting), code: d?.code ?? "", msg: d?.msg ?? "" });
        },
      });
      /*
       * מועד הפגישה מהמקור המתועד. הגרסה הישנה (bookingSuccessful) עוטפת
       * את המטען במבנה שמשתנה בין גרסאות, ולכן extractStart מחטט בו — כאן
       * startTime הוא שדה מוצהר. לא רושם meeting_booked כדי לא לספור פעמיים;
       * רק משפר את התאריך, שממנו נגזר "איך היה?" אחרי הפגישה.
       */
      cal("on", {
        action: "bookingSuccessfulV2",
        callback: (e: unknown) => {
          const start = (e as { detail?: { data?: { startTime?: string } } })?.detail?.data?.startTime;
          if (start) startFromV2 = start;
        },
      });
      cal("on", {
        action: "bookingSuccessful",
        callback: (e: unknown) => {
          localStorage.setItem("meeting-booked", "true");
          localStorage.setItem(`meeting-${meeting}-booked`, "true");
          localStorage.setItem(`meeting-${meeting}-booked-at`, new Date().toISOString());
          /* קביעה מחדש: "לא הגעתי" מהפגישה הקודמת כבר לא נכון (סריקה #2, 28.12) */
          clearStaleMeetingMarks(meeting, localStorage);
          // כוכב הצפון: פאנל הפגישות באנליטיקות נבנה מהאירוע הזה
          logEvent("meeting_booked", { n: String(meeting) });

          /*
           * שומרים את **מועד הפגישה** ולא רק את העובדה שנקבעה.
           *
           * זה מה שמאפשר לאפליקציה לדעת לבד שהפגישה עברה, בלי שאף אחד יסמן:
           * לא המועמד (שאלה מוזרה, וגם אפשר לשקר בה) ולא הרכזת (אין לה איפה).
           *
           * המבנה של המטען משתנה בין גרסאות של Cal.com, ולכן מנסים כמה
           * מקומות ולא מניחים אף אחד. אם לא נמצא מועד — לא ממציאים אחד;
           * מרחב ההמתנה יציע במקום זה קישור יזום ("הפגישה כבר הייתה?").
           */
          const at = startFromV2 ?? extractStart(e);
          if (at) localStorage.setItem(`meeting-${meeting}-at`, at);

          // פגישה 1 נוחתת ישירות במרחב ההמתנה: הציר שם כבר מציג את האישור
          // ואת "מה יקרה בפגישה", ומסך אישור נפרד היה מסך כפול.
          // לפגישות 2 ו-3 אין מרחב המתנה, ולכן שם מסך האישור נשאר.
          router.push(meeting === 1 ? "/waiting" : `/contact/booked?m=${meeting}`);
        },
      });
    })();
    return () => {
      cancelled = true;
      for (const r of registered) calRef?.("off", r);
    };
  }, [router, meeting, tastesMissing]);

  /**
   * "כבר קבעתי" / "הרכז/ת כבר קבע/ה איתי" — **בודק ביומן, לא מסמן** (נתי 28.12: פגישה נחשבת
   * רק כשהיא ב-Cal). קבעו מקישור בוואטסאפ, או שהרכז/ת הזמין/ה ביומן בשמם — השרת מוצא אותה לפי
   * המזהה או הטלפון, והמועד נשמר כמו בקביעה רגילה. לא נמצאה — אומרים את זה, ולא ממשיכים.
   * עד היום הכפתור סימן "נקבעה" בלי יומן, ו"איך היה?" פתח את השלב הבא בלי פגישה.
   */
  const [declareState, setDeclareState] = useState<"idle" | "checking" | "notFound">("idle");
  async function selfDeclare() {
    if (!meeting) return;
    setDeclareState("checking");
    await syncMyMeetings({ force: true });
    const found = meetingStatus(meeting, localStorage) !== "none" && !!localStorage.getItem(`meeting-${meeting}-at`);
    logEvent("meeting_self_declared", { n: String(meeting), found: found ? "yes" : "no" });
    if (!found) { setDeclareState("notFound"); return; }
    clearStaleMeetingMarks(meeting, localStorage);
    router.push(meeting === 1 ? "/waiting" : `/contact/booked?m=${meeting}`);
  }

  const meta = meeting ? MEETING_META[meeting] : null;

  /*
   * welcome=1 — הגעה ישירה מסוף האונבורדינג. המשפט האישי הוא כל המעבר:
   * בלי מסך ביניים, בלי מפה — רק מי אתה ומה הצעד. השם מ-localStorage.
   */
  const [welcomeName, setWelcomeName] = useState<string | null>(null);
  /** הרכזת המשויכת מהסגל — כפתור הוואטסאפ מופיע רק כשיש לה טלפון */
  const [coord, setCoord] = useState<{ name: string; phone: string } | null>(null);
  /** מילוי מראש של טופס Cal — שם וטלפון שכבר יש לנו, כדי שלא יוקלדו שוב */
  const [prefill, setPrefill] = useState<Record<string, string>>({});
  /*
   * מזהה המשתתף/ת עובר להזמנה עצמה (28.12). ה-webhook שייך הזמנה רק לפי הטלפון שהוקלד ביומן —
   * מי שהקליד/ה מספר אחר מזה שאומת, ההזמנה שלו/ה לא שויכה, והפגישה לא נמצאה באפליקציה.
   */
  useEffect(() => {
    supabase?.auth.getSession().then(({ data }) => {
      const uid = data.session?.user?.id;
      if (uid && !data.session?.user?.is_anonymous) setPrefill(p => ({ ...p, "metadata[candidate]": uid }));
    }).catch(() => {});
  }, []);
  useEffect(() => {
    try {
      if (new URLSearchParams(window.location.search).get("welcome") === "1") {
        setWelcomeName(localStorage.getItem("user-name") || "");
      }
    } catch { /* ignore */ }
  }, []);

  return (
    <div className="min-h-screen flex flex-col" style={{ background: "#fbf9f5" }}>
      {/* Header */}
      <div className="bg-navy text-white px-[22px] md:px-12 pt-[26px] pb-[30px] shrink-0">
        <div className="max-w-[900px] mx-auto">
          <Link href="/journey" className="text-[12px] font-bold block mb-5" style={{ opacity: 0.6 }}>
            ← חזרה למסע
          </Link>
          <div className="text-[12px] font-bold mb-1.5" style={{ color: "#fb8500" }}>
            {meeting ? meetingOfText(meeting) : ""}
          </div>
          <div className="text-[30px] md:text-[36px] leading-tight" style={HEEBO}>
            {meta?.title ?? "שיחה עם הרכזת"}
          </div>
          <div className="text-[13.5px] mt-[6px]" style={{ opacity: 0.72 }}>
            {meta?.sub ?? "בחר/י תאריך ושעה — תוך שניות תקבל/י אישור ביומן"}
          </div>
        </div>
      </div>

      {welcomeName !== null && (
        <div className="max-w-[900px] mx-auto w-full px-[22px] md:px-12 pt-5">
          <div
            className="rounded-xl px-4 py-3.5 text-[13px] leading-[1.75]"
            style={{ background: "rgba(251,133,0,0.08)", border: "1px solid rgba(251,133,0,0.2)", color: "rgba(0,0,0,0.65)" }}
          >
            <span className="font-black" style={{ color: "#92400e" }}>
              {welcomeName ? `נעים להכיר, ${welcomeName} 👋` : "נעים להכיר 👋"}
            </span>{" "}
            סיימת את הצעד הראשון. עכשיו הדבר היחיד שנשאר כדי לצאת לדרך —
            לבחור מועד לפגישת ההיכרות.
          </div>
        </div>
      )}

      {/* וואטסאפ לרכזת (נתי 25.8) — שאלה מהירה לא צריכה לחכות לפגישה.
          מופיע רק כשיש טלפון בסגל; ההודעה הפותחת מוכנה כדי להוריד את
          מחסום "מה כותבים" */}
      {coord && (
        <div className="max-w-[900px] mx-auto w-full px-[22px] md:px-12 pt-5">
          <a
            href={`https://wa.me/${coord.phone.replace(/\D/g, "")}?text=${encodeURIComponent(`היי ${coord.name.split(" ")[0]}, זו שאלה מהאפליקציה 🙂 `)}`}
            target="_blank" rel="noopener noreferrer"
            onClick={() => logEvent("wa_click", {})}
            className="flex items-center gap-3 rounded-2xl px-4 py-3.5"
            style={{ background: "#e7f6f0", border: "1.5px solid rgba(37,211,102,0.45)", textDecoration: "none" }}
          >
            <svg width="34" height="34" viewBox="0 0 32 32" aria-hidden="true">
              <circle cx="16" cy="16" r="16" fill="#25D366" />
              <path fill="#fff" d="M23.1 8.9A9.9 9.9 0 0 0 6.5 20.6L5.1 26l5.5-1.4a9.9 9.9 0 0 0 12.5-15.7zm-7.1 15a8.2 8.2 0 0 1-4.2-1.1l-.3-.2-3.1.8.8-3-.2-.3a8.2 8.2 0 1 1 7 3.8zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1-.2.2-.7.8-.8 1-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.7-1.3.1-.2 0-.4 0-.5l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.5.1-.7.3-.2.3-.9.9-.9 2.2s.9 2.5 1.1 2.7c.1.2 1.8 2.8 4.5 3.9 1.7.7 2.3.8 3.1.7.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.1-1.2 0-.1-.2-.2-.4-.3z" />
            </svg>
            <div>
              <div className="text-[14px] font-black" style={{ color: "#04543a" }}>
                שאלה מהירה? {coord.name.split(" ")[0]} בוואטסאפ
              </div>
              <div className="text-[12px]" style={{ color: "rgba(0,0,0,0.5)" }}>
                לא צריך לחכות לפגישה — אפשר פשוט לכתוב
              </div>
            </div>
            <span className="mr-auto text-[16px]" style={{ color: "#25D366" }}>←</span>
          </a>
        </div>
      )}

      {/* מה קורה בפגישה, ומה להביא אליה */}
      {meta && (
        <div className="max-w-[900px] mx-auto w-full px-[22px] md:px-12 pt-5 pb-3">
          <div
            className="rounded-xl px-4 py-3.5 text-[12.5px] leading-[1.7]"
            style={{ background: "rgba(2,62,138,0.05)", color: "rgba(0,0,0,0.55)" }}
          >
            <span className="font-bold" style={{ color: "rgba(0,0,0,0.7)" }}>{genderMeetingWhat(meeting!, typeof window !== "undefined" ? localStorage.getItem("user-gender") : null)}</span>
            <br />
            {meta.bring}
          </div>
        </div>
      )}

      {/* Cal.com embed */}
      <div className="flex-1 max-w-[900px] mx-auto w-full px-4 md:px-12 pb-24">
        {/*
          ⚠️ **אין יותר יומן גיבוי** (נתי, 11.10). עד היום, בלי יומן משויך נפתח
          היומן של נתי — ומשתתפת של סיון קבעה כמעט פגישה עם מי שלא מלווה אותה.
          פגישה אצל הרכז/ת הלא נכון/ה גרועה ממסך שאומר "עוד רגע": אותה צריך
          לבטל, ולהסביר, ואת האמון אי אפשר להחזיר. השרת כבר נופל לרכז/ת הקליטה,
          אז ריק כאן אומר "לרכז/ת שלך עוד אין יומן לפגישה הזאת" — ונאמר במילים.
        */}
        {meeting && tastesMissing !== null && (
          <div className="rounded-2xl px-5 py-6 text-center"
            style={{ background: "#fff", border: "1.5px solid rgba(251,133,0,0.35)" }}>
            <div className="text-[28px]" aria-hidden="true">🔒</div>
            <div className="text-[16px] font-extrabold mt-1" style={{ color: "#023e8a" }}>
              {tastesMissing === 1 ? "עוד טעימה אחת והיומן נפתח" : `עוד ${tastesMissing} טעימות והיומן נפתח`}
            </div>
            <div className="text-[13.5px] mt-2 leading-[1.7]" style={{ color: "rgba(0,0,0,0.6)" }}>
              בפגישה הזאת בוחרים תחום, ובשביל זה צריך לפחות שתי טעימות להשוות ביניהן.
              טעימה נספרת כשמגיעים לסופה — לשאלון הקצר על החוויה.
            </div>
            <Link href="/explore" className="block mt-4 py-3 rounded-xl text-[14px] font-black text-white"
              style={{ background: "#fb8500" }}>
              לטעימות ←
            </Link>
          </div>
        )}
        {meeting && tastesMissing === null && assignedCal === "" && (
          <div className="rounded-2xl px-5 py-6 text-center"
            style={{ background: "#fff", border: "1px solid rgba(2,62,138,0.12)" }}>
            <div className="text-[16px] font-extrabold" style={{ color: "#023e8a" }}>
              היומן לפגישה הזאת עוד לא פתוח
            </div>
            <div className="text-[13.5px] mt-2 leading-[1.7]" style={{ color: "rgba(0,0,0,0.6)" }}>
              {coord
                ? <>אפשר לכתוב ל{coord.name.split(" ")[0]} בוואטסאפ ולקבוע ישירות.</>
                : <>נחזור אליך לקביעת מועד. אפשר לנסות שוב בעוד כמה דקות.</>}
            </div>
          </div>
        )}
        {meeting && tastesMissing === null && assignedCal && (
          <Cal
            namespace="contact"
            calLink={assignedCal}
            style={{ width: "100%", minHeight: "600px", borderRadius: "16px", overflow: "hidden" }}
            config={{ layout: "month_view", theme: "light", ...prefill }}
          />
        )}

        {/* מעבר בלי לקבוע. מושתק בכוונה — היומן למעלה הוא הפעולה הראשית */}
        {meeting && (
          <div className="mt-5 pt-5" style={{ borderTop: "1px solid rgba(0,0,0,0.07)" }}>
            <button
              onClick={selfDeclare}
              className="w-full py-3 rounded-xl text-[14px] font-bold"
              style={{ background: "rgba(2,62,138,0.06)", color: "#023e8a" }}
            >
              {declareState === "checking" ? "בודקים ביומן…" : tastesMissing !== null ? "הרכז/ת כבר קבע/ה איתי את הפגישה ←" : "כבר קבעתי פגישה — להמשיך ←"}
            </button>
            {declareState === "notFound" && (
              <div className="text-[12.5px] leading-[1.7] mt-2 text-center rounded-xl px-3 py-2" style={{ background: "#fff3e2", color: "#7a4100" }}>
                לא מצאנו את הפגישה ביומן. אם קבעתם בטלפון — אפשר לבקש מהרכז/ת להזמין אותה ביומן, ואז היא תופיע כאן מעצמה.
              </div>
            )}
            {tastesMissing === null && (
              <div className="text-[11.5px] leading-[1.7] mt-2 text-center" style={{ color: "rgba(0,0,0,0.4)" }}>
                נבדוק ביומן שהפגישה קבועה. אם עוד לא קבעת — בחר/י תאריך למעלה.
              </div>
            )}
          </div>
        )}
      </div>

      <BottomNav />
    </div>
  );
}
