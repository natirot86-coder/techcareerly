/**
 * /admin/coordinator — מסך הרכזת: תור החילוץ.
 *
 * כוכב הצפון: **"מי צריך אותי היום."** לא CRM ולא טבלת כולם — רשימה ממוינת
 * לפי דחיפות, וכל שורה היא אדם + הסיגנל במילים + פעולה אחת.
 *
 * מה שבכוונה אין כאן: ציונים, אחוזים, השוואות בין מועמדים. המסך משרת
 * התערבות, לא הערכה — ברגע שרכזת מדרגת אנשים, המספרים הופכים למטרה.
 *
 * הנתונים מ-/api/coordinator (צד שרת, מפתח סודי). הגישה בקוד רכזת שנשמר
 * מקומית אחרי הזנה ראשונה — שכבת הגנה מינימלית עד שיהיה Auth אמיתי.
 */
"use client";
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { FUNDING } from "@/data/scholarships";
import Link from "next/link";
import ParticipantEdit from "./ParticipantEdit";
import FastTrackControl from "./FastTrackControl";
import ReferralControl from "./ReferralControl";
import ReferralsList from "./ReferralsList";
import AnonymousIdentities from "./AnonymousIdentities";
import MyJourney from "./MyJourney";
import { GROUP_LABEL, type JourneyGroup, type JourneyPerson } from "@/lib/myJourney";
import { coordinatorAuthHeaders, getCoordinatorIdentity } from "@/lib/coordinatorAuth";
import { isPreProgram, SELF_ANSWER_UNTIL } from "@/data/meetings";
import { parseWebinarColumn } from "@/lib/webinars";
import { recordingById } from "@/data/recordings";
import { matchesPerson } from "@/lib/personSearch";
import { meetingKind, phoneKey } from "@/lib/personIdentity";
import { waPhone } from "@/lib/waLink";
import { JOURNEY } from "@/data/journey";

/*
  פגישה "עברה" — ואפשר לסמן מה קרה בה — רק כשהיא הסתיימה, לא כשהתחילה.
  אחרת פגישה שמתקיימת עכשיו נספרת "ממתינה לסימון" באמצע השיחה (29.10).
  שעה = הפגישה הארוכה ביומנים של הרכזים.
*/
const MEETING_LENGTH_MS = 60 * 60 * 1000;
/* תקועים ב"נשלח קישור" (נתי, 31.10): מופיע אחרי יום, כתום מ-4 ימים */
/*
  שמות הרשימות המסוננות (נתי, 4.11) — מקום אחד לכותרת הרשימה ולפירורי הלחם,
  כדי שמי שנכנס/ה מכרטיס יידע/תדע איפה הוא/היא ומה רואים כאן.
*/
const FILTER_LABEL: Record<string, { title: string; hint: string }> = {
  before: { title: "לפני שיחה ראשונה", hint: "עוד לא דיברו איתם. מי שהשתתף/ה בוובינר מופיע/ה ראשון/ה" },
  unknown: { title: "מאיפה הגיעו?", hint: "שורות בלוח בלי \"מאיפה הגיע/ה\" — חלקן נוצרו מעצמן כשמישהו/י קבע/ה ביומן בלי שורה, חלקן נוספו ידנית. כדאי להשלים" },
  stuck: { title: "סומן ולא נשלח", hint: "\"נשלח קישור\" בלי רכז/ת — המייל לא יצא" },
  hot: { title: "ליד חם — השתתפו בוובינר", hint: "ועוד מחכים לשיחה ראשונה. להתקשר קודם" },
  ls_noclick: { title: "לא לחצו על הקישור", hint: "קיבלו קישור ולא לחצו. כדאי לבדוק שהמייל בכלל יצא" },
  ls_clicked: { title: "רק לחיצה", hint: "יש לחיצה ואין עדות שהגיעו לאפליקציה — ייתכן סורק או תצוגה מקדימה" },
  ls_arrived: { title: "הגיעו לאפליקציה, לא נרשמו", hint: "ליד כל אחד/ת — איפה בהרשמה עצר/ה" },
  ls_registered: { title: "נרשמו, לא קבעו פגישה", hint: "נתקעו ביומן — שווה להציע שעה בטלפון" },
  unmarked: { title: "פגישות שממתינות לסימון", hint: "פגישות שעברו ולא סומן אם התקיימו" },
  week: { title: "פגישות השבוע", hint: "שבעת הימים הקרובים" },
};
/** שמות הלשוניות — מקום אחד לכותרת, לפירורי הלחם ולסרגל (14.12) */
const TAB_HE = { big: "התמונה הגדולה", journey: "המסע של המשתתפים", queue: "מי צריך אותי היום", all: "כל המשתתפים", meetings: "הפגישות שלי" } as const;
const filterLabel = (f: string) => f.startsWith("j:") ? { title: GROUP_LABEL[f.slice(2) as JourneyGroup]?.title ?? f, hint: "" } : f.startsWith("web:") ? { title: `וובינר: ${f.slice(4)}`, hint: "מי שמתויג/ת בלוח כמי שהשתתף/ה" } : FILTER_LABEL[f] ?? { title: f, hint: "" };

/* מיקום בתהליך למי שעוד לא באפליקציה — לפי הסטטוס בלוח (4.11) */
function preAppPosition(status: string, stage?: string, firstCall?: string): string {
  if (status === "לפני שיחה ראשונה") return "ממתין/ה לשיחה ראשונה";
  if (status.startsWith("אין מענה")) {
    /* הכלל (נתי 15.12): שלושה ניסיונות לאורך ארבעה שבועות בלי מענה ⇐ "נעלם". הימים נספרים מהשיחה הראשונה */
    const days = firstCall ? Math.floor((Date.now() - +new Date(firstCall)) / 86_400_000) : null;
    if (days !== null && days >= 28) return `ניסו להשיג — אין מענה כבר ${days} ימים · אפשר להעביר ל"נעלם"`;
    return days !== null ? `ניסו להשיג — אין מענה (${days} ימים)` : "ניסו להשיג — אין מענה";
  }
  if (status === "נעלם") return "נעלם — שלושה ניסיונות בלי מענה. פותחים מחדש אם יחזור/תחזור";
  if (status === "נשלח קישור") return stage === "arrived" ? "הגיע/ה לאפליקציה ונעצר/ה בהרשמה"
    : stage === "clicked" ? "לחץ/ה על הקישור, עוד לא נרשם/ה" : "קיבל/ה קישור, עוד לא לחץ/ה";
  if (status === "בתהליך פעיל") return "נפגש/ה עם רכז/ת, עוד לא נרשם/ה לאפליקציה";
  return status || "ללא סטטוס";
}

const STUCK_SHOW_DAYS = 1;
const STUCK_ORANGE_DAYS = 4;
const meetingOver = (startIso: string, now: number) => +new Date(startIso) + MEETING_LENGTH_MS < now;

const HEEBO = { fontFamily: "'Heebo', sans-serif", fontWeight: 900 };
const NAVY = "#023e8a";
const ORANGE = "#fb8500";
const SEV_META: Record<number, { label: string; color: string; bg: string }> = {
  1: { label: "דחוף", color: "#b91c1c", bg: "rgba(220,38,38,0.08)" },
  2: { label: "שווה פנייה", color: "#92400e", bg: "rgba(251,133,0,0.09)" },
  3: { label: "שיחה מחזקת", color: "#0369a1", bg: "rgba(14,165,233,0.08)" },
};


/**
 * ── מה מתעדכן במאנדיי ולמה (נתי, 4.10) ──────────────────────────────────────
 *
 * שני הדברים שהמערכת **לא יכולה לדעת לבד** ולכן הרכזת מסמנת אותם ביד:
 * אם האדם מעוניין אחרי שדיברה איתו, ולאיזה מסע לשלוח אותו. כל השאר נגזר —
 * "בתהליך פעיל" נכתב מעצמו ברגע שהרכז/ת מסמן/ת פגישה "התקיימה" (30.12; עד אז — בקביעה ב-Cal).
 *
 * הכרטיס יושב בטאב הפגישות ולא במסך נפרד: היא כבר כאן כשהיא מסתכלת על
 * היומן, וזה הרגע שבו "מי זה ומה הלאה" רלוונטי. **וכולל קישור ישיר ללוח**,
 * כי "תעדכני במאנדיי" בלי קישור הוא בקשה לחפש.
 */
const MONDAY_BOARD = "https://tech-career-team.monday.com/boards/18433888639";
const APP_URL = "https://hasifaapp.vercel.app";

function MondayCard() {
  const Row = ({ n, title, children }: { n: number; title: string; children: React.ReactNode }) => (
    <div style={{ display: "flex", gap: 9, alignItems: "flex-start" }}>
      <span style={{
        flex: "0 0 auto", width: 20, height: 20, borderRadius: 999, background: NAVY, color: "#fff",
        fontSize: 11.5, fontWeight: 900, display: "grid", placeItems: "center", marginTop: 2,
      }}>{n}</span>
      <div style={{ fontSize: 13.5, lineHeight: 1.65, color: "#3d3a33" }}>
        <b style={{ color: NAVY }}>{title}</b><br />{children}
      </div>
    </div>
  );
  return (
    <div style={{
      background: "#fff", border: `1px solid rgba(2,62,138,0.14)`, borderRadius: 14,
      padding: "15px 17px", display: "flex", flexDirection: "column", gap: 11,
    }}>
      <div style={{ fontSize: 14, fontWeight: 900, color: NAVY }}>שני דברים שרק את/ה יודע/ת</div>
      <Row n={1} title="סטטוס משתתף">
        אחרי השיחה הראשונה: <b>נשלח קישור</b> אם הוא מעוניין וקיבל את המייל,
        או <b>לא מעוניין/ת</b> אם לא. <b>בתהליך פעיל</b> נכתב מעצמו ברגע שהוא
        קובע פגישה — אין צורך לסמן אותו.
      </Row>
      <Row n={2} title="מסלול באפליקציה">
        <b>בוגרים — תואר בלבד</b> למי שסיים הכשרה אצלנו וחותר לתואר: חמישה
        שלבים, בלי טעימות הייטק, ישר למסלולי לימוד. <b>קהל רחב</b> לכל השאר.
        ריק = עוד לא הוחלט, והוא לא יקבל כלום.
      </Row>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 2 }}>
        <a href={MONDAY_BOARD} target="_blank" rel="noopener noreferrer"
          style={{
            fontSize: 13, fontWeight: 800, padding: "7px 14px", borderRadius: 999,
            background: NAVY, color: "#fff", textDecoration: "none",
          }}>
          לוח אינטק במאנדיי ↗
        </a>
        <a href={APP_URL} target="_blank" rel="noopener noreferrer"
          style={{
            fontSize: 13, fontWeight: 800, padding: "7px 14px", borderRadius: 999,
            background: "#fff", color: NAVY, textDecoration: "none",
            border: `1px solid rgba(2,62,138,0.28)`,
          }}>
          הקישור שנשלח למשתתפים ↗
        </a>
      </div>
      <div style={{ fontSize: 12, color: "#8d867a", lineHeight: 1.6 }}>
        הקישור זהה לכולם — <b>מה שקובע מה האדם יראה הוא הטלפון שאיתו הוא
        נכנס</b>, מול הסימון שלך בלוח. לכן קישור שעובר הלאה בוואטסאפ לא
        משנה לאף אחד את המסלול.
      </div>
    </div>
  );
}

/*
  תזכורת מועד — השימוש האמיתי של וואטסאפ במסך הזה. שורה אחת ובלי קישורים:
  האדם כבר בתהליך וכבר קיבל אותם.
*/
function reminderText(b: { attendee_name?: string | null; start_time: string }) {
  const first = (b.attendee_name ?? "").trim().split(/\s+/)[0];
  const when = new Date(b.start_time).toLocaleString("he-IL",
    { weekday: "long", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" });
  return `היי${first ? " " + first : ""}, מזכירה שנפגשים ב${when}. נתראה! 🙂`;
}

const DOMAIN_HE: Record<string, string> = {
  data: "דאטה", cyber: "סייבר", networks: "רשתות", code: "קוד",
  qa: "בדיקות תוכנה", ai: "AI", ux: "UX", marketing: "שיווק דיגיטלי",
};

/** שש שאלות כלי עיבוד החוויה — כדי שנדע *באיזו* מהן נעצרו */
const TRACK_HE: Record<string, string> = {
  degree: "תואר אקדמי",
  bootcamp: "הכשרה טכנולוגית",
  mahat: "מה״ט — הנדסאי",
  prep: "מכינה",
};

const SCCT_HE: Record<string, string> = {
  interest_scale: "שאלת העניין",
  interest_open: "העניין — בכתיבה חופשית",
  efficacy_scale: "שאלת המסוגלות",
  efficacy_open: "המסוגלות — בכתיבה חופשית",
  outcome_scale: "שאלת הציפיות",
  outcome_open: "הציפיות — בכתיבה חופשית",
};

type Ev = { name: string; props: Record<string, unknown>; at: string };

const s = (v: unknown) => (v === undefined || v === null ? "" : String(v));
const dom = (v: unknown) => DOMAIN_HE[s(v)] ?? s(v);
const DOMAIN_DOT: Record<string, string> = {
  code: "#3b82f6", data: "#0d9488", cyber: "#dc2626", networks: "#2563eb",
  qa: "#d97706", hardware: "#0891b2", ai: "#7c3aed", ux: "#db2777", marketing: "#f97316",
};

/**
 * אירוע → משפט בעברית.
 *
 * הרכזת קוראת את זה חמש דקות לפני שיחה, אז אין כאן שמות אירועים ואין
 * JSON — רק מה קרה. מה שאין לו ניסוח מוצג כמו שהוא, כדי שאירוע חדש
 * לא ייעלם מהמסך בשקט.
 */
const TASTE_STEP_HE: Record<string, string> = {
  sim: "את הסימולציה", day: "את יום-בחיי", mystery: "את משימת העומק",
  experience: "את עיבוד החוויה", analytics: "את מרכז הלמידה",
};

/** שם מלגה ממזהה — "poalim-success" ← השם האמיתי מהדאטה */
function fundName(id: string): string {
  const f = FUNDING.find(x => x.id === id);
  return f ? f.name.split(" — ")[0] : id;
}

/** מזהי משימות תוכנית: s-close-<מלגה> / s-open-<מלגה> / r-check-<מוסד> */
function taskName(id: string): string {
  if (id.startsWith("s-close-")) return "להגיש ל" + fundName(id.slice(8));
  if (id.startsWith("s-open-")) return "ההרשמה ל" + fundName(id.slice(7)) + " נפתחת";
  if (id.startsWith("r-check-")) return "בירור הרשמה מול " + id.slice(8).split(" — ")[0];
  if (id.startsWith("r-register-")) return "להירשם ל" + id.slice(11).split(" — ")[0];
  if (id === "m-math") return "לראות את החשבון";
  if (id === "h-commute") return "לבדוק את הנסיעה";
  return id;
}

function describe(e: Ev): string {
  const p = e.props ?? {};
  switch (e.name) {
    case "meeting_booked":         return `קבע/ה את פגישה ${s(p.n)}`;
    case "meeting_outcome":        return s(p.outcome) === "happened" ? `הרכז/ת סימן/ה: פגישה ${s(p.n)} התקיימה`
      : s(p.outcome) === "no_show" ? `הרכז/ת סימן/ה: לא הגיע/ה לפגישה ${s(p.n)} ⚠️`
      : s(p.outcome) === "cancelled" ? `הרכז/ת סימן/ה: פגישה ${s(p.n)} בוטלה` : `הסימון של פגישה ${s(p.n)} נמחק`;
    case "meeting_self_declared":  return `הצהיר/ה שכבר קבע/ה את פגישה ${s(p.n)} — אין לזה אישור ביומן`;
    case "meeting_open":           return `נכנס/ה למסך תיאום פגישה ${s(p.n)}`;
    case "meeting_calendar_ready": return `היומן נטען`;
    case "meeting2_checkin":       return s(p.result) === "yes" ? "פגישה 2 — ״היה טוב״" : "פגישה 2 — לא הצליח/ה להגיע ⚠️";
    case "meeting3_checkin":       return s(p.result) === "yes" ? "פגישה 3 — ״היה טוב״" : "פגישה 3 — לא הצליח/ה להגיע ⚠️";
    case "student_checkin":        return s(p.result) === "ok" ? "צ'ק-אין סטודנט/ית — מסתדר/ת 💪" : "צ'ק-אין סטודנט/ית — קשה לו/לה ⚠️ להתקשר";
    case "meeting1_checkin":       return s(p.result) === "missed" ? "סימן/ה שלא הצליח/ה להגיע לפגישה" : "סימן/ה שהפגישה הייתה טובה";
    case "sim_start":              return `נכנס/ה לסימולציית ${dom(p.domain)}`;
    case "sim_step":               return `סימולציית ${dom(p.domain)} — צעד ${s(p.i)} מתוך ${s(p.of)}${p.concept ? ` · ${s(p.concept)}` : ""}`;
    case "scct_done":              return `סיים/ה את כלי עיבוד החוויה ב${dom(p.domain)}`;
    case "scct_step":              return `כלי עיבוד החוויה ב${dom(p.domain)} — ${SCCT_HE[s(p.q)] ?? s(p.q)}`;
    case "paths_question":         return `ענה/תה על שאלה ${s(p.answered)} בשאלון המסלולים`;
    case "paths_quiz_done":        return `סיים/ה את השאלון — ההמלצה שיצאה: ${s(p.recommendation)}`;
    case "paths_blocker_open":     return `הוצג לו/ה החסם: ${s(p.blocker)}`;
    case "paths_solution_click":   return `פתח/ה פתרון: ${s(p.solution)}`;
    case "paths_research_open":    return "נכנס/ה לערכת חקר המוסדות";
    case "track_choice":           return s(p.followed) === "recommended"
      ? `בחר/ה במסלול ${TRACK_HE[s(p.track)] ?? s(p.track)} — כמו ההמלצה`
      : `בחר/ה במסלול ${TRACK_HE[s(p.track)] ?? s(p.track)} — **לא** המומלץ`;
    case "meeting2_checkin":       return s(p.result) === "missed"
      ? "אמר/ה שפגישה 2 עדיין לא התקיימה"
      : "אישר/ה שפגישה 2 התקיימה";
    case "meeting_self_declared":  return `אמר/ה שקבע/ה את פגישה ${s(p.n)} בעצמו/ה`;
    case "paths_research_done":    return `בירר/ה מול מוסד: ${s(p.institution)}`;
    case "paths_research_remind":  return "ביקש/ה תזכורת — טרם דיבר/ה עם אף מוסד";
    case "paths_prep_done":        return s(p.researched) === "0"
      ? "סיים/ה את שלב המסלולים — בלי שדיבר/ה עם אף מוסד"
      : `סיים/ה את שלב המסלולים — אחרי שבירר/ה ${s(p.researched)} מוסדות`;
    case "plan_money_opened":      return "פתח/ה את מסך החשבון";
    case "plan_task_open":         return `חזר/ה למשימה "${taskName(s(p.task))}" — פעם ${s(p.count)}`;
    /* 30.12 — מחיקה, תאריך וקישור במשימות שלב 5 */
    case "plan_task_removed":      return `${s(p.reason) === "irrelevant" ? "סימן/ה כ״כבר לא רלוונטית״" : "מחק/ה"} את המשימה "${s(p.title) || taskName(s(p.task))}"${Number(p.opens) >= 2 ? ` — אחרי ${s(p.opens)} פתיחות` : ""}`;
    case "plan_task_date": {
      const d = s(p.date) ? s(p.date).split("-").reverse().slice(0, 2).map(Number).join(".") : "";
      const name = s(p.title) || taskName(s(p.task));
      if (!d) return `הסיר/ה את התאריך מהמשימה "${name}"`;
      return s(p.kind) === "planned" ? `קבע/ה מתי לעשות את "${name}": ${d}` : `שינה/תה תאריך למשימה "${name}": ${d}`;
    }
    case "plan_task_link":         return `פתח/ה את הקישור במשימה "${s(p.title) || taskName(s(p.task))}"`;
    case "paths_domain_gate":      return "הגיע/ה לשער בחירת הכיוון";
    case "domain_committed":       return `בחר/ה כיוון: ${s(p.domains).split(",").map(dom).join(" + ")}`;
    case "domain_switch":          return `החליף/ה תחום פעיל ל${dom(p.to)}`;
    case "plan_inst_gate":         return "הגיע/ה לשער בחירת המוסד";
    case "institution_committed":  return `${p.from_main ? "החליף/ה מוסד" : "בחר/ה מוסד"}: ${s(p.main).split(" — ")[0]}${p.backup ? ` · גיבוי: ${s(p.backup).split(" — ")[0]}` : ""}${p.from_main ? ` (קודם: ${s(p.from_main).split(" — ")[0]}${p.from_backup ? ` · גיבוי: ${s(p.from_backup).split(" — ")[0]}` : ""})` : ""}`;
    case "plan_scholarship_pick":  return s(p.on) === "true" ? `הוסיף/ה לחשבון את ${fundName(s(p.id))}` : `הסיר/ה מהחשבון את ${fundName(s(p.id))}`;
    case "paths_solution_open":    return `התעניין/ה בפתרון: ${s(p.solution)}`;
    case "taste_done":             return `השלים/ה ${TASTE_STEP_HE[s(p.step)] ?? s(p.step)} ב${dom(p.domain)}`;
    case "enrollment_doc_uploaded": return s(p.source) === "coordinator" ? `${s(p.by)} העלה/תה אישור לימודים במקום המשתתף/ת 🎓` : "העלה/תה אישור לימודים 🎓";
    case "study_dates_saved":       return `שמר/ה תאריכים: הרשמה ${s(p.enrollmentDate)} · תחילת לימודים ${s(p.startDate)}`;
    case "profile":                return "השלים/ה את פרטי הפרופיל";
    case "plan_update_sent":       return "שלח/ה עדכון לרכזת";
    case "plan_intro_done":        return "נכנס/ה לשלב התוכנית";
    case "waiting_taste_start":    return "התחיל/ה את שתי הדקות";
    case "waiting_taste_done":     return "סיים/ה את שתי הדקות";
    case "intro_start":            return "פתח/ה את המבוא לעולם ההייטק";
    case "intro_step":             return `במבוא להייטק — כרטיס ${s(p.n)} מתוך 7`;
    case "intro_done":             return "סיים/ה את המבוא לעולם ההייטק 🌍";
    case "waiting_prep_open":      return "קרא/ה את ההכנה לפגישה";
    case "waiting_booked_self_declared": return "סימן/ה 'כבר קבעתי'";
    case "fast_track_set":          return s(p.domain) ? `${s(p.by)} סימן/ה מסלול מקוצר: ${dom(p.domain)} ⚡` : `${s(p.by)} ביטל/ה את המסלול המקוצר`;
    case "referred_external":       return `${s(p.by)} הפנה/תה ל${s(p.target)}${s(p.city) ? ` (${s(p.city)})` : ""} ↗`;
    case "fast_track_received":     return `המסלול המקוצר (${dom(p.domain)}) הגיע למכשיר של המשתתף/ת ✓`;
    case "stage_reset":             return `אופס/ה לשלב ${s(p.to)} על ידי ${s(p.by) || "הצוות"}${p.reason ? ` — ${s(p.reason)}` : ""}`;
    case "identity_merged":         return `התקדמות מדפדפן אחר (בלי התחברות) אוחדה לכאן — ${s(p.events)} אירועים`;
    case "identity_merge_by":       return `האיחוד בוצע ידנית על ידי ${s(p.by)}`;
    case "recording_open":         return `פתח/ה הקלטה: ${recordingById(s(p.id))?.title ?? s(p.id)} 🎥`;
    case "recording_slides":       return `פתח/ה מצגת: ${recordingById(s(p.id))?.title ?? s(p.id)}`;
    default: {
      const extra = Object.values(p).map(s).filter(Boolean).join(" · ");
      return extra ? `${e.name} · ${extra}` : e.name;
    }
  }
}

/**
 * כיווץ רצפים.
 *
 * מי שעבר 12 צעדים בסימולציה ייצר 12 שורות שמציפות את הציר. האירועים
 * מגיעים מהחדש לישן, ולכן הראשון ברצף הוא **הרחוק ביותר שהגיע אליו** —
 * בדיוק מה שמעניין: איפה עצר.
 */
function compact(events: Ev[]): Ev[] {
  const out: Ev[] = [];
  for (const e of events) {
    const prev = out[out.length - 1];
    const sameRun =
      prev && prev.name === e.name &&
      (e.name === "sim_step" || e.name === "scct_step" || e.name === "paths_blocker_open") &&
      s(prev.props?.domain) === s(e.props?.domain);
    if (!sameRun) out.push(e);
  }
  return out;
}

/**
 * חלוקה לביקורים.
 *
 * פער של יותר מחצי שעה בין אירועים = יצא וחזר. זה מה שמאפשר להגיד
 * "היה כאן ארבע פעמים" ו"הביקור הזה ארך 12 דקות" — ובעיקר לזהות מי
 * שחוזר שוב ושוב לאותה נקודה בלי לעבור אותה.
 *
 * מה שהמדידה הזו **לא** יודעת: כמה זמן הוא ישב וקרא אחרי האירוע האחרון
 * בביקור. אין בנייד אירוע "יצא", ולכן משך ביקור הוא תמיד הערכת חסר.
 */
const SESSION_GAP = 30 * 60 * 1000;

/*
  ── עומק הטעימה לכל תחום (נתי, 8.10) ────────────────────────────────────────
  "טעם דאטה" לא אומר כלום: אפשר לפתוח סימולציה ולצאת אחרי צעד, ואפשר לעבור
  את כל הארבעה. ארבעת החלקים נגזרים מאירועי שרת:
    סימולציה      sim_start / sim_step
    העמקה         taste_done עם step (יום בחיים / תעלומה)
    כלי החוויה    scct_done — שישה שאלות SCCT
    סיים את התחום taste_done בלי step
*/
type TasteDepth = { domain: string; sim: boolean; learn: boolean; scct: boolean; done: boolean; steps: number };

function tasteDepth(events: Ev[]): TasteDepth[] {
  const by = new Map<string, TasteDepth>();
  const get = (d: string) => {
    if (!by.has(d)) by.set(d, { domain: d, sim: false, learn: false, scct: false, done: false, steps: 0 });
    return by.get(d)!;
  };
  for (const e of events) {
    const d = s(e.props?.domain);
    if (!d) continue;
    const t = get(d);
    if (e.name === "sim_start") t.sim = true;
    if (e.name === "sim_step") { t.sim = true; t.steps = Math.max(t.steps, Number(s(e.props?.i)) || 0); }
    if (e.name === "scct_done") t.scct = true;
    /*
      taste_done נושא step (13.12, אברהם): "sim" = הסימולציה (לא העמקה) · "day"/"mystery"/"analytics" =
      העמקה · "experience" = הגיע/ה לשאלון החוויה = הושלמה (QA שלו נספרה "התחילה" כי אין לו scct_done,
      רק taste_done experience) · בלי step = סיים/ה את התחום.
    */
    if (e.name === "taste_done") {
      const step = s(e.props?.step);
      if (!step) t.done = true;
      else if (step === "experience") t.scct = true;
      else if (step === "sim") t.sim = true;
      else t.learn = true;
    }
  }
  return [...by.values()].sort((a, b) =>
    (Number(b.done) + Number(b.scct) + Number(b.learn) + Number(b.sim)) -
    (Number(a.done) + Number(a.scct) + Number(a.learn) + Number(a.sim)));
}

/*
  ── כמה הוא מנסה (נתי, 8.10) ────────────────────────────────────────────────
  ⚠️ **לא "סה״כ דקות"** — מספר שאי אפשר לעשות איתו כלום, והוא גם מעניש את
  מי שמהיר. שלושה מספרים שאומרים "מנסה" או "נטש", וזו השיחה שהרכזת תעשה.
  ⚠️ **ולא ממוצע** — ביקור אחד ארוך מטה אותו לגמרי, וביקור עם אירוע אחד
  הוא 0 דקות שאינן אפס אמיתי. החציון יציב יותר, וגם הוא רק כשיש 3+ ביקורים.
*/
function engagement(visits: Ev[][]) {
  const spans = visits
    .map(v => +new Date(v[0].at) - +new Date(v[v.length - 1].at))
    .filter(ms => ms > 0);
  const sorted = [...spans].sort((a, b) => a - b);
  const median = sorted.length >= 3 ? sorted[Math.floor(sorted.length / 2)] : null;
  return { count: visits.length, last: spans[0] ?? null, median };
}

/*
  ── פעולות שלא היה חייב (נתי, 8.10) ─────────────────────────────────────────
  באפליקציה יש תוכן שאיש אינו חייב לגעת בו. מי שנגע — עשה את זה כי באמת
  מעניין אותו, **וזה לא מעניש מהירות** כמו מדידת זמן.
*/
const VOLUNTARY: Record<string, string> = {
  faq_open: "שאלות ותשובות",
  paths_research_open: "ערכת החקר",
  paths_research_done: "סיים/ה את החקר",
  paths_solution_open: "פתרונות לחסמים",
  paths_solution_click: "פתרונות לחסמים",
  track_detail_open: "העמקה במסלול",
  plan_money_opened: "חשבון הכסף",
  plan_housing_est: "הערכת דיור",
  event_click: "אירוע קהילה",
};

/*
  ── התנעה מול התמדה (נתי, 8.10) ─────────────────────────────────────────────
  **לחדש אין כמות.** מי שקיבל קישור לפני יומיים ונכנס פעם אחת נראה במדדי
  כמות בדיוק כמו מי שנטש אחרי חודש — וזה הפוך מהמציאות. בהתחלה הסיגנל אינו
  "כמה" אלא **האם הצעד הראשון קרה בכלל, וכמה מהר**.
  לכן המסך בוחר: עד שבועיים או עד סיום אונבורדינג — סולם ההתנעה; אחר כך
  משפטי ההתמדה.
*/
type Momentum =
  | { kind: "start"; steps: { label: string; at: string | null }[]; done: number }
  | { kind: "ongoing"; lines: string[] };

function momentum(p: Person, visits: Ev[][], joinedAt: string | null): Momentum {
  const at = (name: string, filter?: (e: Ev) => boolean) => {
    const hit = [...p.timeline].reverse().find(e => e.name === name && (!filter || filter(e)));
    return hit ? hit.at : null;
  };
  const days = joinedAt ? (Date.now() - +new Date(joinedAt)) / DAY_MS : 0;
  const onboarded = !!at("profile");

  if (!onboarded || days <= 14) {
    const steps = [
      { label: "נכנס/ה לראשונה", at: visits.length ? visits[visits.length - 1][0].at : null },
      { label: "מילא/ה את הפרטים", at: at("profile") },
      { label: "פתח/ה יומן לפגישה", at: at("meeting_open") },
      { label: "קבע/ה פגישה", at: at("meeting_booked") },
      { label: "נגע/ה בתחום ראשון", at: at("sim_start") },
    ];
    return { kind: "start", steps, done: steps.filter(st => st.at).length };
  }

  const lines: string[] = [];
  const opt = [...new Set(p.timeline.filter(e => VOLUNTARY[e.name]).map(e => VOLUNTARY[e.name]))];
  if (opt.length) lines.push(`פתח/ה ${opt.length} ${opt.length === 1 ? "דבר" : "דברים"} שלא היה/תה חייב/ת — ${opt.join(", ")}`);

  /* חזר לאותו מקום אחרי הפסקה — התגברות על חיכוך, לא כישלון */
  const spots = new Map<string, string[]>();
  for (const e of p.timeline) { const k = spot(e); if (k) (spots.get(k) ?? spots.set(k, []).get(k)!).push(e.at); }
  for (const [, times] of spots) {
    if (times.length < 2) continue;
    const gap = (+new Date(times[0]) - +new Date(times[times.length - 1])) / DAY_MS;
    if (gap >= 1) { lines.push(`חזר/ה לאותו מקום אחרי ${Math.round(gap)} ימים — התגבר/ה על עצירה`); break; }
  }

  if (visits.length >= 2) {
    const half = Math.ceil(visits.length / 2);
    if (half < visits.length) lines.push(`${visits.length} ביקורים, ${half} מהם לאחרונה — הקצב לא דועך`);
  }
  return { kind: "ongoing", lines };
}

function sessions(events: Ev[]): Ev[][] {
  const out: Ev[][] = [];
  let run: Ev[] = [];
  for (const e of events) { // מגיעים מהחדש לישן
    const prev = run[run.length - 1];
    if (prev && +new Date(prev.at) - +new Date(e.at) > SESSION_GAP) { out.push(run); run = []; }
    run.push(e);
  }
  if (run.length) out.push(run);
  return out;
}

/** מיקום בתוך המסע — הצעד/השאלה, בלי התחום. משמש לזיהוי "חזר לאותו מקום" */
function spot(e: Ev): string | null {
  if (e.name === "sim_step") return `sim:${s(e.props?.domain)}:${s(e.props?.i)}`;
  if (e.name === "scct_step") return `scct:${s(e.props?.domain)}:${s(e.props?.q)}`;
  if (e.name === "paths_question") return `quiz:${s(e.props?.answered)}`;
  return null;
}

function minutes(ms: number): string {
  const m = Math.round(ms / 60000);
  return m < 1 ? "פחות מדקה" : `${m} דקות`;
}

/**
 * "בקצרה" — המשפט שהרכזת קוראת אם היא קוראת רק דבר אחד.
 *
 * חמש דקות לפני שיחה אין זמן לקרוא ציר זמן. הציר הוא הגיבוי; זה הכותרת.
 */
function summarize(p: Person): string[] {
  const out: string[] = [];
  const visits = sessions(p.timeline);
  if (visits.length) {
    const total = visits.reduce((sum, v) => sum + (+new Date(v[0].at) - +new Date(v[v.length - 1].at)), 0);
    out.push(`${visits.length} כניסות · ${minutes(total)} בסך הכל`);
  }

  // איפה עצר — הצעד הרחוק ביותר בכל סימולציה/כלי, מהאירוע החדש ביותר
  const furthest = p.timeline.find(e => e.name === "sim_step" || e.name === "scct_step");
  if (furthest) out.push(`עצר/ה ב: ${describe(furthest)}`);

  // חזר לאותה נקודה בשתי כניסות נפרדות — סימן לחיכוך, לא לשכחה
  const seen = new Map<string, number>();
  visits.forEach((v, i) => v.forEach(e => {
    const k = spot(e);
    if (k && seen.get(k) !== i) seen.set(k, seen.has(k) ? -1 : i);
  }));
  if ([...seen.values()].some(v => v === -1)) out.push("חזר/ה לאותה נקודה ביותר מכניסה אחת");

  return out;
}

/** "לפני 3 ימים" / "היום" — כמה זמן עבר, במילים */
function ago(iso: string | null): string {
  if (!iso) return "עוד לא";
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  if (days <= 0) return "היום";
  if (days === 1) return "אתמול";
  return `לפני ${days} ימים`;
}

type Person = {
  id: string; name: string; anonymous: boolean; region: string | null;
  /* המפתח שמחבר שורה בלוח לאדם באפליקציה — ראה mondayBoard ב-lib/monday.ts */
  phone?: string | null;
  coordinatorName?: string | null;
  phoneVerified?: boolean;
  cohort?: string;
  /** מסלול מקוצר (9.12): התחום שהרכז/ת סימן/ה — פגישה 2 אחרי טעימה אחת. null = רגיל */
  fastTrack?: string | null;
  /* השדות הגולמיים לעריכה (8.10) — name/anonymous למעלה נגזרים מהם */
  firstName?: string | null; lastName?: string | null;
  gender?: "male" | "female" | "other" | null; age?: number | null;
  status?: "active" | "at_risk" | "manual_intervention" | null;
  stage: number; domain: string | null; ranked: string[]; lastActive: string | null; lastAction: string | null;
  signals: { severity: 1 | 2 | 3; reason: string; action: string }[];
  checklist: { label: string; done: boolean; detail?: string }[];
  timeline: Ev[];
};

/** צ'קליסט התהליך — קודם לציר האירועים: הרכזת צריכה "איפה הוא במסע", לא לוג */
/* ─── מסע הלקוח הוויזואלי (עיצוב 23.8) ──────────────────────────────────────
   סרפנטינה של 12 תחנות ב-6 שלבים. מצבי תחנה נגזרים מאירועים בלבד:
   הושלם / כאן עכשיו / עצר כאן / עוד לא הגיע — בלי רגשות מומצאים ובלי ציונים.
   תחנת עצירה מקבלת את הבולטות הגבוהה ביותר אחרי סיגנל, כולל משך העמידה. */

type Station = {
  id: string;
  stage: string;
  title: string;
  emoji: string;
  state: "done" | "current" | "stuck" | "future";
  date?: string | null;
  stuckDays?: number;
  signal?: boolean;
  /** "הושלם" רק בהסקה — תחנה מאוחרת יותר הושלמה, אבל האירוע של התחנה הזו עצמה חסר (14.12) */
  passed?: boolean;
  chips: { text: string; kind: "info" | "quote" | "talk" | "stop" | "alert" }[];
  events: Ev[];
  action?: string;
};

const DAY_MS = 86400000;

/** בניית 12 התחנות מהאירועים — מקור אמת אחד, אפס דיווח עצמי */
function buildStations(p: Person): Station[] {
  const evs = [...p.timeline].reverse(); // מהישן לחדש
  const S = (v: unknown) => (v == null ? "" : String(v));
  /*
    איפוס (13.12, אברהם): רכז/ת מחזיר/ה משתתף "לאחרי פגישה 2" — המצב באפליקציה נמחק, אבל
    המפה נגזרת מהאירועים, וההיסטוריה נשארת. אירוע `stage_reset {to}` הוא הגבול: תחנות שאחרי
    השלב מסתכלות רק על מה שקרה **אחרי** האיפוס. ההיסטוריה שלפני נשארת בציר ובמסמכים.
  */
  const resetEv = [...evs].reverse().find(e => e.name === "stage_reset") ?? null;
  const resetTo = resetEv ? Number((resetEv.props as Record<string, unknown>)?.to) || 0 : 0;
  const afterReset = resetEv ? evs.filter(e => e.at > resetEv.at) : evs;
  /* byAll/latestAll — כל ההיסטוריה (תחנות עד שלב האיפוס); by/latest — אחרי האיפוס (מהשלב שאחריו) */
  const mk = (src: Ev[]) => {
    const by = (name: string, pred?: (pr: Record<string, unknown>) => boolean) =>
      src.filter(e => e.name === name && (!pred || pred((e.props ?? {}) as Record<string, unknown>)));
    const latest = (name: string, pred?: (pr: Record<string, unknown>) => boolean) => {
      const all = by(name, pred);
      return all.length ? all[all.length - 1] : null;
    };
    return { by, latest };
  };
  const { by: byAll, latest: latestAll } = mk(evs);
  /* שלב 3 (טעימות) ומטה — תמיד ההיסטוריה המלאה; מ-4 ומעלה — אחרי האיפוס, אם היה */
  const { by, latest } = mk(resetTo >= 3 ? afterReset : evs);
  /* הקוהורט של המשתתף — קובע אילו תחנות רלוונטיות לו בכלל */
  const cohort = p.cohort ?? "main";

  /*
    הטעימות לפי עומק (נתי 13.12: "שיהיה ברור"): הושלמה = הגיע/ה לשאלון החוויה (scct_done, או
    taste_done בלי step) — אותה הגדרה כמו במסך המשתתף (tastes.ts). התחילה = סימולציה/העמקה בלבד.
    "4 נגע, 2 השלים" במקום "טעם/ה: AI, שיווק" שהציג את השניים הלא-נכונים.
  */
  const depth = tasteDepth(evs);
  const tastedFull = depth.filter(t => t.scct || t.done).map(t => t.domain);
  const tastedPart = depth.filter(t => !(t.scct || t.done) && (t.sim || t.learn)).map(t => t.domain);
  const tasted = [...tastedFull, ...tastedPart];

  /*
   * הסימון של הרכז/ת (meeting_outcome, 28.12) גובר על תשובת המשתתף/ת — אותו כלל כמו
   * meetingStatus באפליקציה. עד היום פגישה 2 סומנה ✓ כבר כשנקבעה, ופגישה 1 רק מ"היה טוב".
   */
  const outcomeOf = (src: (n: string, pr?: (p: Record<string, unknown>) => boolean) => Ev | null, n: number) => {
    const e = src("meeting_outcome", pr => S(pr.n) === String(n));
    return e ? S((e.props as Record<string, unknown>)?.outcome) : "";
  };
  /* "היה טוב" פותח רק אם נאמר לפני 28.12 — מאז רק הסימון ביומן (נתי). אחרי: צ'יפ "לסמן" */
  const saidYes = (e: Ev | null) => !!e && S((e.props as Record<string, unknown>)?.result) === "yes";
  const grandfathered = (e: Ev | null) => saidYes(e) && e!.at < SELF_ANSWER_UNTIL;
  const m1 = latestAll("meeting1_checkin");
  const o1 = outcomeOf(latestAll, 1);
  const m1ok = o1 === "happened" || (o1 !== "no_show" && grandfathered(m1));
  const m1said = !m1ok && o1 !== "no_show" && saidYes(m1);
  const m1missed = o1 === "no_show" || (o1 !== "happened" && !!m1 && S((m1.props as Record<string, unknown>)?.result) === "missed");

  const gate = latest("paths_domain_gate");
  const m2 = latest("meeting2_checkin");
  const o2 = outcomeOf(latest, 2);
  const m2ok = m2 && S((m2.props as Record<string, unknown>)?.result) === "yes";
  const m2missed = o2 === "no_show" || (o2 !== "happened" && m2 && S((m2.props as Record<string, unknown>)?.result) === "missed");
  const m2held = o2 === "happened" || (o2 !== "no_show" && grandfathered(m2));
  const m2said = !m2held && o2 !== "no_show" && !!m2ok;
  const m2booked = latest("meeting_booked", pr => S(pr.n) === "2");
  /*
    בחירה נגד ההמלצה לגיטימית ובלי חיכוך (24.8) — אבל היא סיגנל
    לרכזת לפני פגישה 3. האירוע נשלח מאז, ועד עכשיו אף מסך לא קרא אותו.
  */
  const trackPick = latest("track_choice");
  const trackOther = trackPick && S((trackPick.props as Record<string, unknown>)?.followed) === "other";
  const trackName = trackPick ? S((trackPick.props as Record<string, unknown>)?.track) : "";

  const committed = latest("domain_committed");
  const instGate = latest("plan_inst_gate");
  const instCommitted = latest("institution_committed");
  const picks = [...new Set(by("plan_scholarship_pick")
    .map(e => S((e.props as Record<string, unknown>)?.id)).filter(Boolean))];
  const quizDone = latest("paths_quiz_done");
  const enrolled = (p.checklist ?? []).find(c => c.label.includes("נרשם/ה ללימודים"))?.done ?? false;
  const docUp = latest("enrollment_doc_uploaded");

  /* `done` ו-`only` הם הגדרה ולא תצוגה, ולכן הם חיים כאן ולא ב-Station */
  type Def = Omit<Station, "state"> & { done: boolean; only?: readonly string[] };
  const def: Def[] = [
    { done: true, id: "signup", stage: "פתיחת חשבון", title: "נרשם/ה ומילא/ה שאלון בסיס", emoji: "📝",
      date: evs[0]?.at ?? null, chips: [], events: byAll("profile") },
    { done: !!m1ok, id: "m1", stage: "היכרות", title: "פגישה 1 — נקבעה והתקיימה", emoji: "🗓",
      date: m1?.at ?? latestAll("meeting_booked", pr => S(pr.n) === "1")?.at ?? null,
      signal: !!m1missed,
      chips: o1 === "happened" ? [{ text: "סומנה ״התקיימה״", kind: "info" as const }]
        : o1 === "no_show" ? [{ text: "סומנה ״לא הגיע/ה״", kind: "alert" as const }]
        : m1ok ? [{ text: "״היה טוב״", kind: "quote" as const }]
        : m1said ? [{ text: "אמר/ה ״היה טוב״ — לסמן ״התקיימה״ במסך הפגישות", kind: "talk" as const }]
        : m1missed ? [{ text: "לא הצליח/ה להגיע", kind: "alert" as const }] : [],
      events: [...byAll("meeting_open", pr => S(pr.n) === "1"), ...byAll("meeting_booked", pr => S(pr.n) === "1"), ...byAll("meeting1_checkin"), ...byAll("meeting_outcome", pr => S(pr.n) === "1")] },
    /* מסלול מקוצר (9.12): טעימה אחת מספיקה — אותה הגדרה כמו במסך המשתתף (tastes.ts) */
    { done: tastedFull.length >= (p.fastTrack ? 1 : 2), only: ["main"] as const, id: "taste", stage: "טעימות הייטק",
      title: tastedFull.length || tastedPart.length
        ? `טעימות: ${tastedFull.length} הושלמו${tastedPart.length ? ` · ${tastedPart.length} התחילו` : ""}`
        : "טעימות תחומים",
      emoji: "🧪",
      date: latestAll("scct_done")?.at ?? latestAll("sim_start")?.at ?? null,
      chips: [
        ...(p.fastTrack ? [{
          text: latestAll("fast_track_received")
            ? `מסלול מקוצר: ${dom(p.fastTrack)} — הגיע למכשיר ✓, שלב 4 פתוח`
            : `מסלול מקוצר: ${dom(p.fastTrack)} — סומן, עוד לא נכנס/ה לאפליקציה מאז`,
          kind: latestAll("fast_track_received") ? ("info" as const) : ("talk" as const) }] : []),
        /*
          שני צ'יפים ולא אחד לתחום (13.12): חמישה צ'יפים גלשו לשורה שמתחת וזה נחתך. "✓ סייבר · QA"
          (הגיעו לשאלון החוויה) ו-"◐ AI · שיווק · רשתות" (רק סימולציה/העמקה). הפירוט לכל תחום — במניפה מתחת למפה.
        */
        ...(tastedFull.length ? [{ text: `✓ ${tastedFull.map(dom).join(" · ")}`, kind: "info" as const }] : []),
        ...(tastedPart.length ? [{ text: `◐ ${tastedPart.map(dom).join(" · ")}`, kind: "talk" as const }] : []),
      ],
      events: [...byAll("fast_track_set"), ...byAll("fast_track_received"), ...byAll("sim_start"), ...byAll("scct_done"), ...byAll("taste_done")] },
    /*
      המועמד עונה בעצמו אם הפגישה התקיימה (שכבה 2 של שער 27.8),
      ועד עכשיו אף אחד לא קרא את התשובה. **הסתירה היא העיקר:**
      הרכזת סימנה no-show ב-Cal והוא אמר "נפגשנו" — אחד מהם טועה,
      וזה בדיוק מה שכדאי שתראה לפני שהיא מרימה טלפון.
    */
    /* 28.12: ✓ = התקיימה (הסימון של הרכז/ת, או "נפגשנו"), לא "נקבעה" — נקבעה מופיעה כצ'יפ */
    { done: m2held, only: ["main"] as const, id: "m2", stage: "מסלול לימודים", title: "פגישה 2 — בחירת תחום", emoji: "🗓",
      date: latest("meeting2_checkin")?.at ?? latest("meeting_booked", pr => S(pr.n) === "2")?.at ?? null,
      signal: !!m2missed,
      chips: [
        /* איפוס (13.12): הרכז/ת רואה שהתחנות שאחרי נבנות מחדש מהתאריך הזה, וההיסטוריה שלפני — בציר */
        ...(resetEv && resetTo >= 3 ? [{ text: `אופס/ה ${new Date(resetEv.at).toLocaleDateString("he-IL", { day: "numeric", month: "numeric" })} — מכאן נבנה מחדש`, kind: "talk" as const }] : []),
        ...(o2 === "happened" ? [{ text: "סומנה ״התקיימה״", kind: "info" as const }]
          : o2 === "no_show" ? [{ text: "סומנה ״לא הגיע/ה״", kind: "alert" as const }]
          : m2held ? [{ text: "אמר/ה שנפגשתם", kind: "quote" as const }]
          : m2said ? [{ text: "אמר/ה שנפגשתם — לסמן ״התקיימה״ במסך הפגישות", kind: "talk" as const }]
          : m2missed ? [{ text: "אמר/ה שעדיין לא נפגשתם", kind: "alert" as const }]
          : m2booked ? [{ text: "נקבעה — מחכה לסימון שהתקיימה", kind: "talk" as const }] : []),
      ],
      events: [...by("meeting_open", pr => S(pr.n) === "2"), ...by("meeting_booked", pr => S(pr.n) === "2"),
               ...by("meeting2_checkin"), ...by("meeting_self_declared", pr => S(pr.n) === "2"), ...by("meeting_outcome", pr => S(pr.n) === "2"), ...(resetEv ? [resetEv] : [])] },
    { done: !!committed, only: ["main"] as const, id: "domain", stage: "", title: "בחירת כיוון", emoji: "🧭",
      date: committed?.at ?? null,
      chips: committed
        /* 30.12: ראשי וגיבוי — כמו שהמשתתף/ת רואה במסע שלו/ה */
        ? S((committed.props as Record<string, unknown>)?.domains).split(",").filter(Boolean).map((d, i) =>
            ({ text: `${i === 0 ? "ראשי" : "גיבוי"}: ${dom(d)}`, kind: "info" as const }))
        : [],
      events: [...by("paths_domain_gate"), ...by("domain_committed")] },
    { done: !!quizDone, id: "quiz", stage: "", title: "שאלון אילוצים", emoji: "📋",
      date: quizDone?.at ?? null, chips: [],
      events: [...by("paths_question"), ...by("paths_quiz_done")] },
    { done: !!trackPick, id: "track", stage: "", title: "בחירת מסלול לימודים", emoji: "🛤",
      date: trackPick?.at ?? null,
      signal: !!trackOther,
      chips: trackPick
        ? [{ text: `${TRACK_HE[trackName] ?? trackName}${trackOther ? " — לא המומלץ לו/לה" : " — כמו ההמלצה"}`,
            kind: trackOther ? ("talk" as const) : ("info" as const) }]
        : [],
      events: [...by("track_choice"), ...by("track_detail_open")] },
    /*
      עד 28.8 התחנה הזאת נגזרה מאירועי מסך החסמים בלבד — כלומר
      היא הדליקה גם למי שלא דיבר עם אף מוסד. השיחה עצמה היא
      הפעולה היחידה בשלב 4 שקורית מחוץ למסך, ולכן היא הצ׳יפ.
    */
    { done: by("paths_solution_click").length > 0 || by("paths_blocker_open").length > 0 || by("paths_research_done").length > 0, id: "inst-research", stage: "", title: "חקר מוסדות וחסמים", emoji: "🔍",
      date: latest("paths_research_done")?.at ?? latest("paths_solution_click")?.at ?? latest("paths_blocker_open")?.at ?? null,
      chips: by("paths_research_done").length > 0
        ? [{ text: `דיבר/ה עם ${by("paths_research_done").length} מוסדות`, kind: "info" as const }]
        : latest("paths_prep_done") || latest("paths_research_remind")
          ? [{ text: "לא דיבר/ה עם אף מוסד — לעשות שיחה אחת יחד בפגישה", kind: "talk" as const }]
          : [],
      events: [...by("paths_blocker_open"), ...by("paths_solution_click"), ...by("paths_solution_open"),
               ...by("paths_research_open"), ...by("paths_research_done"), ...by("paths_research_remind"),
               ...by("paths_prep_done")] },
    { done: outcomeOf(latest, 3) === "happened" || (outcomeOf(latest, 3) !== "no_show" && grandfathered(latest("meeting3_checkin"))),
      id: "m3", stage: "מלגות והרשמה", title: "פגישה 3 — נעילת מסלול", emoji: "🗓",
      date: latest("meeting3_checkin")?.at ?? latest("meeting_booked", pr => S(pr.n) === "3")?.at ?? null,
      signal: outcomeOf(latest, 3) === "no_show",
      chips: outcomeOf(latest, 3) === "happened" ? [{ text: "סומנה ״התקיימה״", kind: "info" as const }]
        : outcomeOf(latest, 3) === "no_show" ? [{ text: "סומנה ״לא הגיע/ה״", kind: "alert" as const }]
        : latest("meeting_booked", pr => S(pr.n) === "3") ? [{ text: "נקבעה — מחכה לסימון שהתקיימה", kind: "talk" as const }] : [],
      events: [...by("meeting_open", pr => S(pr.n) === "3"), ...by("meeting_booked", pr => S(pr.n) === "3"), ...by("meeting3_checkin"), ...by("meeting_outcome", pr => S(pr.n) === "3")] },
    { done: !!instCommitted, id: "inst", stage: "", title: "בחירת מוסד + גיבוי", emoji: "🏛",
      date: instCommitted?.at ?? null,
      chips: instCommitted
        ? [
            { text: `ראשי: ${S((instCommitted.props as Record<string, unknown>)?.main).split(" — ")[0]}`, kind: "info" as const },
            ...(S((instCommitted.props as Record<string, unknown>)?.backup)
              ? [{ text: `גיבוי: ${S((instCommitted.props as Record<string, unknown>)?.backup).split(" — ")[0]}`, kind: "info" as const }] : []),
            ...(S((instCommitted.props as Record<string, unknown>)?.from_main)
              ? [{ text: `החליף/ה מ-${S((instCommitted.props as Record<string, unknown>)?.from_main).split(" — ")[0]}`, kind: "talk" as const }] : []),
          ]
        : [],
      events: [...by("plan_inst_gate"), ...by("institution_committed")] },
    { done: picks.length > 0, id: "scholarships", stage: "", title: "בחירת מלגות", emoji: "💰",
      date: latest("plan_scholarship_pick")?.at ?? null,
      chips: picks.length ? [{ text: `${picks.length} מלגות בחשבון`, kind: "info" as const }] : [],
      events: [...by("plan_money_opened"), ...by("plan_scholarship_pick")] },
    { done: enrolled, id: "anchor", stage: "", title: "העוגן: ההרשמה עצמה", emoji: "⚓",
      date: null, chips: [], events: by("plan_task_open") },
    { done: !!docUp, id: "student", stage: "סטודנט/ית", title: "אישור לימודים הועלה", emoji: "🎓",
      date: docUp?.at ?? null, chips: [], events: by("enrollment_doc_uploaded") },
  ];

  /*
    עד 31.8 היה כאן מערך doneFlags מקביל לרשימת התחנות, והוא נשבר:
    תחנת "בחירת מסלול" נוספה בלי הדגל שלה, וכל התחנות אחריה
    הציגו את המצב של שכנתן. שתי רשימות מקבילות שנשמרות ביד יוצאות
    מסנכרון, ולכן `done` יושב עכשיו בתוך התחנה עצמה ואי אפשר לשכוח אותו.
  */
  const now = Date.now();
  const daysSince = (iso?: string | null) => (iso ? Math.floor((now - +new Date(iso)) / DAY_MS) : 0);

  // התחנה הפתוחה הראשונה היא "כאן עכשיו" — או "עצר כאן" אם יש ראיית עמידה
  /* תחנות שאינן של הקוהורט נעלמות — אחרת בוגר נראה תקוע לנצח בטעימות */
  /* מסלול מקוצר (meetingsFor, 28.12): אין פגישה 2, וטעימות לא נדרשות — תחנת הטעימות רק אם טעם/ה משהו */
  const skipFast = (id: string) => !!p.fastTrack && (id === "m2" || (id === "taste" && !tasted.length));
  const mineRaw = def.filter(d => !skipFast(d.id)).filter(d => !("only" in d) || (d.only as readonly string[]).includes(cohort));

  /*
    ⚠️ באג שנתפס (26.10, משתתף שכבר אחרי פגישה 3): כל תחנה נגזרת מאירוע
    צר משלה (meeting1_checkin result=yes, domain_committed וכו'), וזה
    נכון לתוכן שלה — אבל המסע הוא **רציף**: אי אפשר להגיע לבחירת מסלול
    (שלב 4) בלי לעבור פגישה 1, גם אם ה-checkin הספציפי "איך היה" מעולם
    לא נלחץ (למשל כש-m2Done נגזר משכבת הביטחון/picked.length ב-paths,
    לא מ-attended==="yes"). בלי תיקון, תחנה מוקדמת שהאירוע הצר שלה חסר
    מוצגת כ"כאן עכשיו" או "עוד לא הגיע" — גם כשתחנות מאוחרות ממנה כבר
    ירוקות. אותה תבנית בדיוק כמו "שתי רשימות מקבילות יוצאות מסנכרון":
    כאן זו לא רשימה שנייה, אלא ההנחה שתחנה N יודעת על עצמה בלי להביט
    על N+1. **תחנה מאוחרת שהושלמה היא הוכחה שכל מה שלפניה קרה בפועל.**
  */
  const lastDoneIdx = mineRaw.reduce((acc, d, i) => (d.done ? i : acc), -1);
  const mine = mineRaw.map((d, i) => (i < lastDoneIdx && !d.done ? { ...d, done: true } : d));

  let currentIdx = mine.findIndex(d => !d.done);
  if (currentIdx === -1) currentIdx = mine.length - 1;

  return mine.map((d, i) => {
    /*
      ⚠️ ההסקה נשארת, אבל **נראית** (14.12, QA של הסוכן): "בחירת כיוון ✓" הופיע למי
      שאין לו domain_committed, בזמן שהכותרת אמרה "טרם נבחרו" — שני מסכים שסותרים.
      תחנה שהושלמה רק בהסקה מקבלת ✓ חלול וצ'יפ, לא אותו ✓ כמו השלמה אמיתית.
    */
    if (d.done) {
      const passed = i < lastDoneIdx && !mineRaw[i].done;
      return passed
        ? { ...d, state: "done" as const, passed: true, chips: [{ text: "לא נרשם — עבר/ה הלאה", kind: "info" as const }, ...d.chips] }
        : { ...d, state: "done" as const };
    }
    if (i !== currentIdx) return { ...d, state: "future" as const, date: null };
    // עצירה מוכחת: שער נראה בלי בחירה יומיים+, או אי-תנועה שבוע כשנכנסים
    let stuckDays = 0;
    if (d.id === "domain" && gate && !committed) stuckDays = daysSince(gate.at);
    if (d.id === "inst" && instGate && !instCommitted) stuckDays = daysSince(instGate.at);
    if (!stuckDays && p.lastAction && daysSince(p.lastAction) >= 5 && p.lastActive && daysSince(p.lastActive) < 3) {
      stuckDays = daysSince(p.lastAction);
    }
    if (stuckDays >= 2) {
      return { ...d, state: "stuck" as const, stuckDays,
        chips: [...d.chips, { text: `⏸ ${stuckDays} ימים מול ${d.title}`, kind: "stop" as const }],
        action: p.signals[0]?.reason ? `הסיגנל הפעיל: ${p.signals[0].reason}` : "שיחת וואטסאפ קצרה — לשאול איפה זה עומד" };
    }
    return { ...d, state: "current" as const };
  });
}

/** מסך צר (טלפון) — הסרפנטינה ברוחב 1000 הציגה 3 תחנות מ-12 בלי רמז שיש עוד (QA 14.12) */
function useIsNarrow(maxWidth = 700): boolean {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(`(max-width: ${maxWidth}px)`);
    const on = () => setNarrow(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [maxWidth]);
  return narrow;
}

/* ── וואטסאפ מהכרטיס בתור (נתי, 14.12) ──────────────────────────────────────
   הכרטיס אמר מה קרה ולא מה לעשות. פותח צ'אט עם נוסח מוכן — לא שולח. בלי
   קישורים: המטרה היא שיחה. "כאן X" ולא "זו X" (שי, 22.11). */
function queueWaMessage(participant: string, coordinator: string | null | undefined): string {
  const them = (participant ?? "").trim().split(/\s+/)[0] ?? "";
  const me = (coordinator ?? "").trim();
  return [
    `היי${them && them !== "מועמד/ת" ? " " + them : ""}, ${me ? `כאן ${me} מתוכנית` : "כאן תוכנית"} אינטק של טק-קריירה.`,
    "",
    "רציתי לשמוע איפה זה עומד, ואם יש משהו שאפשר לעזור בו.",
    "מתי נוח לך שנדבר כמה דקות? אפשר גם פשוט לענות כאן.",
  ].join("\n");
}

/** הפגישה הקרובה של משתתף/ת מתוך ההזמנות — לפי מזהה או טלפון (personIdentity), לא לפי שם */
type NextBooking = { start_time: string; title?: string | null };
function nextMeetingFor(p: { id: string; phone?: string | null }, bookings: { start_time: string; title?: string | null; attendee_phone?: string | null; candidate_id?: string | null; trigger?: string | null }[] | undefined): NextBooking | null {
  const key = phoneKey(p.phone);
  const now = Date.now();
  const mine = (bookings ?? []).filter(b => b.trigger !== "BOOKING_CANCELLED" && +new Date(b.start_time) >= now
    && (b.candidate_id === p.id || (!!key && phoneKey(b.attendee_phone) === key)));
  mine.sort((a, b) => +new Date(a.start_time) - +new Date(b.start_time));
  return mine[0] ?? null;
}

const NODE_COLOR: Record<Station["state"], { bg: string; border: string; icon: string }> = {
  done:    { bg: "#059669", border: "#059669", icon: "#fff" },
  current: { bg: "#fb8500", border: "#fb8500", icon: "#fff" },
  stuck:   { bg: "#fff7ed", border: "#fb8500", icon: "#9a3412" },
  future:  { bg: "#fbf9f5", border: "#e2ddd3", icon: "#a8a195" },
};

function JourneyMap({ p: person, onBack, onSaved, webinars, bookings }: {
  p: Person; onBack: () => void; onSaved: () => void; webinars?: string;
  bookings?: { start_time: string; title?: string | null; attendee_phone?: string | null; candidate_id?: string | null; trigger?: string | null }[];
}) {
  /* עדכון אופטימי אחרי הזנת טלפון — כדי שלא צריך לטעון מחדש את כל התור */
  const [phoneOverride, setPhoneOverride] = useState<string | null>(null);
  const p = phoneOverride === null ? person : { ...person, phone: phoneOverride, phoneVerified: false };
  const onPhoneSaved = (ph: string) => setPhoneOverride(ph);
  const stations = useMemo(() => buildStations(p), [p]);
  const isNarrow = useIsNarrow();
  const nextMeeting = useMemo(() => nextMeetingFor(p, bookings), [p, bookings]);
  const [showEdit, setShowEdit] = useState(false);
  /* סטטוס ליווי וגיל — נפרד מהפרטים: אלה לא עוברים ללוח (16.10) */
  const [showStatus, setShowStatus] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);
  const [docLoading, setDocLoading] = useState(false);
  /* העלאת אישור במקום המשתתף/ת (נתי 15.12) — האישור הגיע בוואטסאפ/מייל. אותו מסלול כמו העלאה עצמית */
  const [docUploading, setDocUploading] = useState(false);
  const [docUploaded, setDocUploaded] = useState<string | null>(null);
  const uploadEnrollmentDocFor = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setDocError(null); setDocUploading(true);
    try {
      const fd = new FormData();
      fd.append("candidate", p.id); fd.append("file", file);
      const r = await fetch("/api/enrollment-doc", { method: "POST", headers: await coordinatorAuthHeaders(), body: fd });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) { setDocError(data.error || "ההעלאה נכשלה"); return; }
      setDocUploaded(`האישור נשמר. בלוח: ${data.board === "updated" ? "סומן נרשמ/ה ללימודים" : data.board === "already" ? "כבר מסומן" : data.board}. תאריך הרשמה: ${data.dates?.enrollmentDate ?? "—"} — לתקן ב"עריכת פרטים" אם האישור אומר אחרת`);
      onSaved();
    } catch { setDocError("שגיאת רשת — נסו שוב"); } finally { setDocUploading(false); e.target.value = ""; }
  };
  const downloadEnrollmentDoc = async () => {
    setDocError(null);
    setDocLoading(true);
    try {
      const headers = await coordinatorAuthHeaders();
      const r = await fetch(`/api/enrollment-doc?candidate=${encodeURIComponent(p.id)}`, { headers });
      const data = await r.json().catch(() => ({}));
      if (!r.ok || !data.url) { setDocError(data.error || "לא הצלחנו להביא את הקובץ"); return; }
      window.open(data.url, "_blank", "noopener,noreferrer");
    } catch {
      setDocError("שגיאת רשת — נסו שוב");
    } finally {
      setDocLoading(false);
    }
  };

  /* הפרופיל מאירוע profile — גיל נגזר, שעון זכאות משוחררים נגזר, יו"ה מתנה */
  const profile = useMemo(() => {
    const e = p.timeline.find(ev => ev.name === "profile");
    const pr = (e?.props ?? {}) as Record<string, unknown>;
    const S = (v: unknown) => (v == null ? "" : String(v));
    const birth = S(pr.birthDate);
    const age = birth ? Math.floor((Date.now() - +new Date(birth)) / (365.25 * 24 * 3600 * 1000)) : null;
    const service = S(pr.service);
    const serviceLabel =
      service === "done-army" ? "סיים/ה שירות צבאי"
      : service === "done-national" ? "סיים/ה שירות לאומי"
      : service === "done" ? "סיים/ה שירות"
      : service === "serving" ? "משרת/ת עכשיו"
      : service === "none" ? "ללא שירות" : "";
    const discharge = S(pr.discharge);
    const miluimActive = S(pr.miluim) === "1";
    let clock: string | null = null;
    if (discharge) {
      /*
       * חלון הזכאות של האגף: 5 שנים מהשחרור — ו-10 למשרתי מילואים
       * פעילים ולחיילים בודדים. מילואים אנחנו שואלים באונבורדינג; בדידות
       * לא (שאלה רגישה) — ולכן כשחלון ה-5 נסגר, הנוסח מזכיר לרכזת לבדוק
       * גם את מסלול הבודד לפני שמוותרים.
       */
      const years = miluimActive ? 10 : 5;
      const end = new Date(discharge + "-01");
      end.setFullYear(end.getFullYear() + years);
      const months = Math.floor((+end - Date.now()) / (30.44 * 24 * 3600 * 1000));
      const basis = miluimActive ? " (10 שנים — מילואים פעיל)" : "";
      clock = months <= 0 ? (miluimActive ? "הסתיימה גם במסלול המילואים — לוודא מול האגף" : "חלון ה-5 נסגר — אם בודד/ה או מילואים: 10 שנים. לבדוק לפני שמוותרים")
        : months < 12 ? `עוד ${months} חודשים בלבד ⚠️${basis}`
        : `עוד כ-${Math.floor(months / 12)} שנים${basis}`;
    }
    let birthdaySoon = false;
    if (birth) {
      const b = new Date(birth); const now = new Date();
      const next = new Date(now.getFullYear(), b.getMonth(), b.getDate());
      if (+next < +now) next.setFullYear(next.getFullYear() + 1);
      birthdaySoon = (+next - +now) / 86400000 <= 14;
    }
    return { age, city: S(pr.city), serviceLabel, clock, miluim: S(pr.miluim) === "1", birthdaySoon };
  }, [p.timeline]);
  /* מניפת הטעימות (נתי 26.8): התחומים שהמועמד באמת נגע בהם — מאירועי שרת */
  const tastedD = [...new Set(p.timeline
    .filter(e => ["sim_start", "scct_done", "taste_done"].includes(e.name))
    .map(e => String((e.props as Record<string, unknown>)?.domain ?? ""))
    .filter(d => d && DOMAIN_DOT[d]))];

  const stuck = stations.find(st => st.state === "stuck");
  const current = stuck ?? stations.find(st => st.state === "current") ?? null;
  const [openId, setOpenId] = useState<string | null>(stuck ? stuck.id : null);
  const open = stations.find(st => st.id === openId) ?? null;

  const idleDays = p.lastActive ? Math.floor((Date.now() - +new Date(p.lastActive)) / DAY_MS) : null;
  const actionDays = p.lastAction ? Math.floor((Date.now() - +new Date(p.lastAction)) / DAY_MS) : null;
  const inButStuck = idleDays !== null && idleDays < 2 && actionDays !== null && actionDays >= 5;

  const rows: Station[][] = [stations.slice(0, 4), stations.slice(4, 8), stations.slice(8, 12)];
  const visits = sessions(p.timeline);
  const depths = tasteDepth(p.timeline);
  const eff = engagement(visits);
  const mom = momentum(p, visits, p.timeline.length ? p.timeline[p.timeline.length - 1].at : null);

  return (
    <div style={{ maxWidth: 1240, margin: "0 auto" }}>
      <style>{`@keyframes tcPulse { 0% { box-shadow: 0 0 0 0 rgba(251,133,0,.35); } 70% { box-shadow: 0 0 0 14px rgba(251,133,0,0); } 100% { box-shadow: 0 0 0 0 rgba(251,133,0,0); } }`}</style>

      <button onClick={onBack} style={{ border: "none", background: "none", cursor: "pointer", fontSize: 14, fontWeight: 500, color: NAVY, padding: "4px 0", fontFamily: "'Heebo', sans-serif" }}>
        ← חזרה לרשימת המשתתפים
      </button>

      {/* כרטיס פרסונה */}
      <div style={{ background: "#fff", borderRadius: 18, boxShadow: "0 2px 10px rgba(2,62,138,.06)", padding: "24px 28px", marginTop: 8 }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 16, flexWrap: "wrap", alignItems: "flex-start" }}>
          <div>
            <div style={{ display: "flex", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}>
              <span style={{ fontSize: 30, fontWeight: 900, color: NAVY, fontFamily: "'Heebo', sans-serif" }}>{p.name}</span>
              <button
                onClick={() => setShowEdit(true)}
                title="עריכת פרטי המשתתף/ת"
                style={{
                  border: "1px solid rgba(2,62,138,0.18)", background: "#fff", color: NAVY,
                  borderRadius: 999, padding: "4px 12px", fontSize: 12.5, fontWeight: 800,
                  cursor: "pointer", fontFamily: "'Heebo', sans-serif",
                }}
              >
                ✏️ עריכת פרטים
              </button>
              <FastTrackControl candidateId={p.id} current={p.fastTrack} onSaved={onSaved} />
              <ReferralControl candidateId={p.id} onSaved={onSaved} />
              <button
                onClick={() => setShowStatus(true)}
                title="סטטוס הליווי (פעיל / בסיכון / דרוש טיפול) וגיל"
                style={{
                  border: "1px solid rgba(0,0,0,0.12)", background: "#fff", color: "#6b6558",
                  borderRadius: 999, padding: "4px 12px", fontSize: 12.5, fontWeight: 800,
                  cursor: "pointer", fontFamily: "'Heebo', sans-serif",
                }}
              >
                סטטוס ליווי
              </button>
              <span style={{ fontSize: 14, fontWeight: 500, color: "#8d867a" }}>
                {[profile.age ? `גיל ${profile.age}` : null, profile.city || null, p.region].filter(Boolean).join(" · ")}
              </span>
              {/*
                ── טלפון, ומה הוא שווה (נתי, 8.10) ────────────────────────
                מי שלא הסתדר עם ה-SMS נכנס בלי טלפון ואז הוא בלתי נראה לכל
                החיבורים. הרכז/ת יכולה להקליד — **והתווית אומרת שהוקלד**,
                כי טלפון מאומת הוא הוכחה וטלפון שהוקלד הוא טענה.
              */}
              <PhoneTag p={p} onSaved={onPhoneSaved} />
              {/* הרכז/ת — הנתון היה קיים מאז 20.8 ואף מסך לא תרגם אותו לשם (8.10) */}
              <span style={{ fontSize: 12.5, fontWeight: 800, borderRadius: 999, padding: "3px 11px",
                background: p.coordinatorName ? "rgba(2,62,138,.07)" : "#fff7ec",
                color: p.coordinatorName ? NAVY : "#8a4d00" }}>
                {p.coordinatorName ? `רכז/ת: ${p.coordinatorName}` : "טרם שויך/ה לרכז/ת"}
              </span>
              {profile.birthdaySoon && (
                <span style={{ background: "#eef3fa", color: NAVY, fontWeight: 800, borderRadius: 999, padding: "2px 10px", fontSize: 12 }}>
                  🎂 יום הולדת בקרוב
                </span>
              )}
            </div>
            {/* "מתי הפגישה הבאה" — השאלה השנייה של רכזת לפני טלפון, ולא הייתה על המסך (14.12) */}
            <div style={{ fontSize: 13.5, marginTop: 8, display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap",
              background: nextMeeting ? "#eef3fa" : "#f6f2ea", color: nextMeeting ? NAVY : "#6b6558", borderRadius: 10, padding: "5px 12px", fontWeight: 800 }}>
              {nextMeeting ? (
                <>🗓 הפגישה הבאה: {new Date(nextMeeting.start_time).toLocaleString("he-IL", { weekday: "short", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" })}
                  {meetingKind(nextMeeting.title) ? ` · פגישה ${meetingKind(nextMeeting.title)}` : ""}</>
              ) : "🗓 לא נקבעה פגישה הבאה"}
            </div>
            <div style={{ fontSize: 13.5, color: "#8d867a", marginTop: 6 }}>
              נראה/תה לאחרונה: <b style={{ color: "#1c1a16" }}>{ago(p.lastActive)}</b>
              {inButStuck && (
                <span style={{ marginRight: 10, background: "#fff7ed", border: "1.5px solid #fb8500", color: "#9a3412", fontWeight: 700, borderRadius: 999, padding: "3px 12px", fontSize: 12.5 }}>
                  נכנס/ת — ולא מתקדם/ת
                </span>
              )}
            </div>
          </div>
          {current && (
            <div style={current.state === "stuck"
              ? { background: "#fff7ed", border: "2.5px solid #fb8500", color: "#9a3412", borderRadius: 999, padding: "8px 18px", fontSize: 15, fontWeight: 900 }
              : { background: "#fb8500", color: "#fff", borderRadius: 999, padding: "8px 18px", fontSize: 15, fontWeight: 900, boxShadow: "0 3px 10px rgba(251,133,0,.35)" }}>
              {current.state === "stuck"
                ? `⏸ עצר/ה כאן: ${current.title} · ${current.stuckDays} ימים`
                : `🏃 כאן עכשיו: ${current.title} · בתנועה`}
            </div>
          )}
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
          {p.signals.length === 0 ? (
            <span style={{ background: "#ecfdf5", color: "#059669", fontWeight: 700, borderRadius: 999, padding: "4px 12px", fontSize: 12.5 }}>אין סיגנלים פעילים</span>
          ) : p.signals.map((sig, i) => (
            <span key={i} style={{ background: "#fef2f2", border: "1.5px solid #dc2626", color: "#dc2626", fontWeight: 700, borderRadius: 999, padding: "4px 12px", fontSize: 12.5, whiteSpace: "nowrap" }}>
              ⚠ {sig.reason}
            </span>
          ))}
        </div>

        <div style={{ borderTop: "1px solid #f0ece2", marginTop: 14, paddingTop: 12, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10 }}>
          {[
            ["תחומים שבחר/ה", p.domain ? p.domain.split(",").map(dom).join(" + ") : "טרם נבחרו"],
            ["מוסד + גיבוי", (() => {
              const e = [...p.timeline].find(ev => ev.name === "institution_committed");
              if (!e) return "טרם נבחר";
              const pr = (e.props ?? {}) as Record<string, unknown>;
              const main = String(pr.main ?? "").split(" — ")[0];
              return pr.backup ? `${main} · גיבוי: ${String(pr.backup).split(" — ")[0]}` : main;
            })()],
            // ⚠️ עד 26.10 קרא פרופ coordName שנשלח קשיח כ-"" — תמיד "—",
            // בזמן שהתגית למעלה כבר הציגה נכון מ-p.coordinatorName. עכשיו מקור אחד.
            ["רכזת מלווה", p.coordinatorName || "—"],
            ["שירות", profile.serviceLabel ? `${profile.serviceLabel}${profile.miluim ? " · מילואים פעיל ✓" : ""}` : "—"],
            ...(profile.clock ? [["שעון זכאות משוחררים", profile.clock] as [string, string]] : []),
            ["שלב במסע", `שלב ${p.stage || 1} מתוך 6`],
          ].map(([label, val]) => (
            <div key={label as string}>
              <div style={{ fontSize: 11.5, fontWeight: 700, color: "#a8a195" }}>{label}</div>
              <div style={{ fontSize: 14.5, fontWeight: 700, color: "#1c1a16" }}>{val}</div>
            </div>
          ))}
        </div>
        {/* האסמכתא למשרד העבודה — קישור חתום מצד השרת, כי הקובץ בתיקייה אישית.
            ⚠️ עד 26.10 היה <a href> עם ?code= הישן בלבד — רכזת שנכנסה עם
            OTP אישי (הדרך הרגילה) לא שולחת כלום שם וקיבלה 401 בשקט. עכשיו
            fetch עם אותם headers כמו כל קריאת ניהול אחרת, ואז פתיחת הקישור
            החתום שחוזר. */}
        {p.timeline.some(e => e.name === "enrollment_doc_uploaded") && (
          <div style={{ marginTop: 14 }}>
            <button
              onClick={downloadEnrollmentDoc}
              disabled={docLoading}
              style={{
                display: "inline-flex", alignItems: "center", gap: 8,
                background: "#e8f6ef", color: "#04543a", borderRadius: 12,
                padding: "9px 14px", fontSize: 13.5, fontWeight: 800, border: "none",
                cursor: docLoading ? "default" : "pointer", opacity: docLoading ? 0.7 : 1,
              }}
            >
              🎓 {docLoading ? "טוען..." : "הורדת אישור הלימודים — האסמכתא למשרד העבודה"}
            </button>
          </div>
        )}
        {/* העלאה במקום המשתתף/ת (15.12) — תמיד זמינה: האישור הגיע בוואטסאפ או במייל */}
        <div style={{ marginTop: 10, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 8, border: "1px dashed rgba(2,62,138,0.35)", color: NAVY, borderRadius: 12,
            padding: "8px 14px", fontSize: 13, fontWeight: 800, cursor: docUploading ? "default" : "pointer", opacity: docUploading ? 0.7 : 1 }}>
            {docUploading ? "מעלה…" : "📎 להעלות אישור לימודים במקום המשתתף/ת"}
            <input type="file" accept="image/*,.pdf" onChange={uploadEnrollmentDocFor} disabled={docUploading} style={{ display: "none" }} />
          </label>
          <span style={{ fontSize: 12, color: "#8d867a" }}>הגיע בוואטסאפ או במייל? זה מסמן "נרשמ/ה ללימודים" בלוח, בדיוק כמו העלאה עצמית.</span>
        </div>
        {docUploaded && <div style={{ color: "#04543a", fontSize: 12.5, fontWeight: 700, marginTop: 6 }}>{docUploaded}</div>}
        {docError && (
          <div style={{ color: "#dc2626", fontSize: 12.5, fontWeight: 700, marginTop: 6 }}>{docError}</div>
        )}
      </div>

      {/*
        ── כמה הוא מנסה (נתי, 8.10) ──────────────────────────────────────────
        ⚠️ **בלי "סה״כ דקות" ובלי ממוצע.** סה״כ הוא מספר שאי אפשר לעשות איתו
        כלום; ממוצע מוטה לגמרי מביקור ארוך אחד. ו**זמן אינו מעורבות** — מי
        שמסיים מהר ייראה בו כמי שלא התאמץ, וזו בדיוק ההטיה שאסור לקודד אצל
        קהל שתחושת המסוגלות שלו נמוכה מלכתחילה.
      */}
      {visits.length > 0 && (
        <div style={{ background: "#fff", borderRadius: 18, boxShadow: "0 2px 10px rgba(2,62,138,.06)", padding: "18px 24px", marginTop: 20 }}>
          <div style={{ fontSize: 15, fontWeight: 900, color: NAVY, fontFamily: "'Heebo', sans-serif", marginBottom: 12 }}>כמה הוא/היא מנסה</div>
          <div style={{ display: "flex", gap: 26, flexWrap: "wrap" }}>
            {[
              [String(eff.count), eff.count === 1 ? "ביקור באפליקציה" : "ביקורים באפליקציה"],
              [eff.last ? minutes(eff.last) : "—", "הביקור האחרון"],
              [eff.median ? minutes(eff.median) : "—", "ביקור טיפוסי"],
              [idleDays === null ? "—" : idleDays === 0 ? "היום" : `${idleDays} ימים`, "מאז הכניסה האחרונה"],
            ].map(([v, label]) => (
              <div key={label}>
                <div style={{ fontSize: 21, fontWeight: 900, color: NAVY, lineHeight: 1.2 }}>{v}</div>
                <div style={{ fontSize: 12, color: "#8d867a", marginTop: 1 }}>{label}</div>
              </div>
            ))}
          </div>
          {inButStuck && (
            <div style={{ marginTop: 12, background: "#fff7ec", color: "#8a4d00", borderRadius: 10, padding: "9px 12px", fontSize: 13, lineHeight: 1.65 }}>
              נכנס/ת שוב ושוב ולא מתקדם/ת — <b>זה מי שתקוע/ה ולא יבקש/תבקש עזרה לבד.</b>
            </div>
          )}

          {/*
            בהתחלה אין כמות — ולכן מוצג סולם ההתנעה ולא המדדים. חמישה צעדים
            קטנים, וכל אחד שנדלק הוא חדשות טובות שצריך לשדר לרכזת.
          */}
          {mom.kind === "start" ? (
            <div style={{ marginTop: 14, borderTop: "1px solid rgba(0,0,0,.06)", paddingTop: 13 }}>
              <div style={{ fontSize: 13, fontWeight: 900, color: NAVY, marginBottom: 9 }}>
                הצעדים הראשונים — {mom.done} מתוך {mom.steps.length}
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {mom.steps.map(st => (
                  <div key={st.label} style={{ display: "flex", alignItems: "center", gap: 9, fontSize: 13.5 }}>
                    <span style={{
                      width: 17, height: 17, borderRadius: 999, flex: "0 0 auto", display: "grid", placeItems: "center",
                      background: st.at ? "#059669" : "#f0ece3", color: "#fff", fontSize: 11, fontWeight: 900,
                    }}>{st.at ? "✓" : ""}</span>
                    <span style={{ color: st.at ? "#1c1a16" : "#a8a195", fontWeight: st.at ? 700 : 500 }}>{st.label}</span>
                    {st.at && (
                      <span style={{ fontSize: 12, color: "#8d867a" }}>
                        {new Date(st.at).toLocaleDateString("he-IL", { day: "numeric", month: "numeric" })}
                      </span>
                    )}
                  </div>
                ))}
              </div>
              <div style={{ fontSize: 12, color: "#8d867a", marginTop: 10, lineHeight: 1.6 }}>
                בתחילת הדרך לא מודדים כמה — מודדים <b>האם הצעד הבא קרה</b>.
              </div>
            </div>
          ) : mom.lines.length > 0 && (
            <div style={{ marginTop: 14, borderTop: "1px solid rgba(0,0,0,.06)", paddingTop: 13,
              display: "flex", flexDirection: "column", gap: 7 }}>
              {mom.lines.map((l, i) => (
                <div key={i} style={{ fontSize: 13.5, lineHeight: 1.65, color: "#3d3a33", display: "flex", gap: 8 }}>
                  <span style={{ flex: "0 0 auto" }}>{["✨", "🔁", "📈"][i] ?? "•"}</span>
                  <span>{l}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/*
        ── מה עשה בטעימות ──────────────────────────────────────────────────
        בתרשים נשאר מספר; כאן רואים **כמה עמוק** נכנס לכל תחום. "טעם דאטה"
        לא אומר כלום — אפשר לפתוח סימולציה ולצאת אחרי צעד אחד.
      */}
      {depths.length > 0 && (
        <div style={{ background: "#fff", borderRadius: 18, boxShadow: "0 2px 10px rgba(2,62,138,.06)", padding: "18px 24px", marginTop: 20 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
            <div style={{ fontSize: 15, fontWeight: 900, color: NAVY, fontFamily: "'Heebo', sans-serif" }}>מה עשה/תה בטעימות</div>
            {/* "הושלמה" = הגיע/ה לשאלון החוויה (src/lib/tastes.ts) — אותה הגדרה כמו תחנת הטעימות במפה (14.12; קודם נספר רק taste_done בלי step ⇒ "0 הושלמו" מול "4 הושלמו") */}
            <div style={{ fontSize: 12, color: "#8d867a" }}>{depths.length} תחומים · {depths.filter(d => d.scct || d.done).length} הושלמו</div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
            {depths.map(d => (
              <div key={d.domain} style={{
                display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap",
                background: d.done ? "rgba(5,150,105,.05)" : "#fbfaf7",
                border: `1px solid ${d.done ? "rgba(5,150,105,.2)" : "rgba(0,0,0,.06)"}`,
                borderRadius: 12, padding: "9px 13px",
              }}>
                <span style={{ width: 11, height: 11, borderRadius: 999, background: DOMAIN_DOT[d.domain] ?? "#c4bfb4", flex: "0 0 auto" }} />
                <span style={{ fontSize: 14, fontWeight: 800, color: NAVY, minWidth: 74 }}>{dom(d.domain)}</span>
                <span style={{ display: "flex", gap: 7, flexWrap: "wrap", flex: 1 }}>
                  {([["סימולציה", d.sim], ["יום בחיים ותעלומה", d.learn], ["כלי החוויה", d.scct]] as [string, boolean][]).map(([label, on]) => (
                    <span key={label} style={{
                      fontSize: 11.5, fontWeight: 700, borderRadius: 999, padding: "3px 10px",
                      background: on ? "rgba(5,150,105,.12)" : "rgba(0,0,0,.04)",
                      color: on ? "#0f7a52" : "#a8a195",
                    }}>
                      {on ? "✓ " : ""}{label}
                    </span>
                  ))}
                </span>
                {d.steps > 0 && <span style={{ fontSize: 11.5, color: "#8d867a" }}>הגיע/ה לצעד {d.steps}</span>}
                {d.done && <span style={{ fontSize: 11.5, fontWeight: 800, color: "#0f7a52" }}>סיים/ה</span>}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* מפת המסע */}
      <div style={{ background: "#fff", borderRadius: 18, boxShadow: "0 2px 10px rgba(2,62,138,.06)", padding: "22px 24px", marginTop: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
          <div style={{ fontSize: 19, fontWeight: 900, color: NAVY, fontFamily: "'Heebo', sans-serif" }}>מפת המסע</div>
          <div style={{ display: "flex", gap: 14, fontSize: 12, color: "#8d867a", flexWrap: "wrap" }}>
            {[["#059669", "הושלם"], ["#fb8500", "כאן עכשיו"], ["stuck", "עצר/ה כאן"], ["#e2ddd3", "עוד לא הגיע/ה"], ["#dc2626", "סיגנל פעיל"]].map(([c, label]) => (
              <span key={label} style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                <span style={c === "stuck"
                  ? { width: 11, height: 11, borderRadius: 999, background: "#fff7ed", border: "2px solid #fb8500", display: "inline-block" }
                  : { width: 11, height: 11, borderRadius: 999, background: c as string, display: "inline-block" }} />
                {label}
              </span>
            ))}
          </div>
        </div>

        {isNarrow ? (
          /* טלפון: רשימה אנכית של אותן תחנות (14.12). הסרפנטינה נשארת לדסקטופ */
          <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 14 }}>
            {stations.map(st => {
              const c = NODE_COLOR[st.state];
              const isOpen = openId === st.id;
              const statusText = st.state === "done" ? (st.passed ? "עבר/ה הלאה" : "הושלם")
                : st.state === "current" ? "כאן עכשיו" : st.state === "stuck" ? `עצר/ה — ${st.stuckDays} ימים` : "עוד לא";
              return (
                <button key={st.id} onClick={() => setOpenId(isOpen ? null : st.id)}
                  style={{ display: "flex", alignItems: "center", gap: 10, textAlign: "start", width: "100%", cursor: "pointer",
                    border: isOpen ? `1.5px solid ${c.border}` : "1px solid #eee9dd", borderRadius: 12, padding: "8px 10px",
                    background: st.state === "stuck" ? "#fffdf8" : "#fff", fontFamily: "'Heebo', sans-serif" }}>
                  <span style={{ width: 38, height: 38, borderRadius: 999, flex: "0 0 auto", display: "inline-flex", alignItems: "center", justifyContent: "center",
                    fontSize: 18, background: c.bg, border: `2px solid ${c.border}`, position: "relative" }}>
                    <span style={{ filter: st.state === "future" ? "grayscale(1) opacity(.55)" : "none" }}>{st.emoji}</span>
                    {st.state === "done" && (
                      <span style={{ position: "absolute", bottom: -4, insetInlineStart: -4, width: 16, height: 16, borderRadius: 999, background: "#fff",
                        color: st.passed ? "#a8a195" : "#059669", border: st.passed ? "1.5px dashed #a8a195" : "none",
                        fontSize: 10, fontWeight: 900, display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 1px 3px rgba(0,0,0,.15)" }}>✓</span>
                    )}
                    {st.signal && <span style={{ position: "absolute", top: -4, insetInlineEnd: -4, width: 16, height: 16, borderRadius: 999, background: "#dc2626", color: "#fff", fontSize: 9, display: "flex", alignItems: "center", justifyContent: "center" }}>⚠</span>}
                  </span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: "block", fontSize: 11, fontWeight: 800, color: "#a8a195" }}>{st.stage}</span>
                    <span style={{ display: "block", fontSize: 14, fontWeight: st.state === "stuck" ? 900 : 700,
                      color: st.state === "future" ? "#b8b1a4" : st.state === "stuck" ? "#9a3412" : "#1c1a16" }}>{st.title}</span>
                    {st.chips[0] && <span style={{ display: "block", fontSize: 11.5, color: "#6b6558", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{st.chips[0].text}</span>}
                  </span>
                  <span style={{ flex: "0 0 auto", textAlign: "end" }}>
                    <span style={{ display: "block", fontSize: 11.5, fontWeight: 800, borderRadius: 999, padding: "2px 9px",
                      background: st.state === "done" ? (st.passed ? "#f6f2ea" : "rgba(5,150,105,.12)") : st.state === "current" ? "#fb8500" : st.state === "stuck" ? "#fff7ed" : "rgba(0,0,0,.04)",
                      color: st.state === "done" ? (st.passed ? "#8d867a" : "#0f7a52") : st.state === "current" ? "#fff" : st.state === "stuck" ? "#9a3412" : "#a8a195",
                      border: st.state === "stuck" ? "1.5px solid #fb8500" : "none" }}>{statusText}</span>
                    {st.state === "done" && st.date && <span style={{ display: "block", fontSize: 11, color: "#a8a195", marginTop: 3 }}>{new Date(st.date).toLocaleDateString("he-IL")}</span>}
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
        <div style={{ overflowX: "auto", overflowY: "hidden", paddingBottom: 16 }}>
          <div style={{ minWidth: 1000 }}>
            {rows.map((row, ri) => (
              <div key={ri} style={{ position: "relative", height: 196, display: "flex", flexDirection: ri === 1 ? "row-reverse" : "row", alignItems: "flex-start" }}>
                {/* הקו המקווקו של השורה */}
                <div style={{ position: "absolute", top: 60, right: "6%", left: "6%", borderTop: "3px dashed #ddd6c9" }} />
                {/*
                  הקשת המקווקה שמחברת שורה לשורה (נתי 25.8 — הייתה חסרה):
                  הסרפנטינה זורמת ימין←שמאל←ימין, אז אחרי שורה 0 הקשת בצד
                  שמאל, ואחרי שורה 1 בצד ימין. חצי-טבעת ב-CSS: מסגרת מקווקה
                  בלי הצלע הפנימית, מעוגלת כלפי חוץ.
                */}
                {ri < rows.length - 1 && (
                  <div style={{
                    position: "absolute", top: 60, height: 196, width: "5.5%",
                    ...(ri % 2 === 0
                      ? { left: "0.5%", border: "3px dashed #ddd6c9", borderRight: "none", borderRadius: "110px 0 0 110px" }
                      : { right: "0.5%", border: "3px dashed #ddd6c9", borderLeft: "none", borderRadius: "0 110px 110px 0" }),
                  }} />
                )}
                {row.map(st => {
                  const c = NODE_COLOR[st.state];
                  const isOpen = openId === st.id;
                  return (
                    <button key={st.id} onClick={() => setOpenId(isOpen ? null : st.id)}
                      style={{ flex: 1, border: "none", background: "none", cursor: "pointer", position: "relative", paddingTop: 30, textAlign: "center", fontFamily: "'Heebo', sans-serif" }}>
                      {/*
                        ── הטעימות ירדו מהתרשים (נתי, 8.10) ───────────────────
                        המניפה דחסה חמישה עיגולי צבע עם תוויות מתחת לתחנה
                        ברוחב 56 פיקסל — הטקסט נחתך ולא היה אפשר לקרוא איזה
                        תחום, ובטח לא כמה עמוק הוא נכנס. בתחנה נשאר **מספר**,
                        והפירוט המלא יושב בבלוק משלו מתחת למפה.
                      */}
                      {/* "N תחומים ↓" הוסר (13.12): ישב על הכותרת ונחתך; המספר עכשיו בכותרת התחנה עצמה, והפירוט בצ'יפים */}
                      {st.stage && (
                        <span style={{ position: "absolute", top: 0, right: "50%", transform: "translateX(50%)", background: "#eef3fa", color: NAVY, fontSize: 11.5, fontWeight: 900, borderRadius: 999, padding: "3px 12px", whiteSpace: "nowrap" }}>
                          {st.stage}
                        </span>
                      )}
                      <span style={{
                        position: "relative", zIndex: 1, width: 56, height: 56, borderRadius: 999, display: "inline-flex",
                        alignItems: "center", justifyContent: "center", fontSize: 24,
                        background: c.bg, border: `${st.state === "stuck" ? 3 : 2}px solid ${c.border}`,
                        boxShadow: st.state === "stuck" ? "0 0 0 6px rgba(251,133,0,.14)" : "none",
                        animation: st.state === "current" ? "tcPulse 2s infinite" : "none",
                      }}>
                        <span style={{ filter: st.state === "future" ? "grayscale(1) opacity(.55)" : "none" }}>{st.emoji}</span>
                        {st.state === "done" && (
                          /* ✓ חלול ואפור = הושלם בהסקה בלבד (14.12) */
                          <span title={st.passed ? "לא נרשם — עבר/ה הלאה" : "הושלם"} style={{ position: "absolute", bottom: -3, left: -3, width: 20, height: 20, borderRadius: 999,
                            background: "#fff", color: st.passed ? "#a8a195" : "#059669", border: st.passed ? "1.5px dashed #a8a195" : "none",
                            fontSize: 12, fontWeight: 900, display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 1px 3px rgba(0,0,0,.15)" }}>✓</span>
                        )}
                        {st.state === "stuck" && (
                          <span style={{ position: "absolute", bottom: -3, left: -3, width: 22, height: 22, borderRadius: 999, background: "#fb8500", color: "#fff", fontSize: 11, display: "flex", alignItems: "center", justifyContent: "center" }}>⏸</span>
                        )}
                        {st.signal && (
                          <span style={{ position: "absolute", top: -4, right: -4, width: 22, height: 22, borderRadius: 999, background: "#dc2626", color: "#fff", fontSize: 11, display: "flex", alignItems: "center", justifyContent: "center" }}>⚠</span>
                        )}
                      </span>
                      {st.state === "current" && (
                        <div><span style={{ display: "inline-block", marginTop: 5, background: "#fb8500", color: "#fff", fontSize: 12.5, fontWeight: 900, borderRadius: 999, padding: "2px 12px" }}>כאן עכשיו</span></div>
                      )}
                      <div style={{ fontSize: 13.5, fontWeight: st.state === "stuck" ? 900 : 700, marginTop: 6, maxWidth: 170, marginRight: "auto", marginLeft: "auto",
                        color: st.state === "future" ? "#b8b1a4" : st.state === "stuck" ? "#9a3412" : "#1c1a16" }}>
                        {st.title}
                      </div>
                      {st.state === "done" && st.date && (
                        <div style={{ fontSize: 11.5, color: "#a8a195", marginTop: 2 }}>{new Date(st.date).toLocaleDateString("he-IL")}</div>
                      )}
                      <div style={{ display: "flex", flexDirection: "column", gap: 3, alignItems: "center", marginTop: 4 }}>
                        {/* עד שני צ'יפים לתחנה — בטעימות הם "✓ הושלמו" ו-"◐ התחילו", כל אחד עם כל התחומים שלו (13.12) */}
                        {st.chips.slice(0, 2).map((ch, i) => (
                          <span key={i} style={{
                            fontSize: ch.kind === "stop" ? 12.5 : 11.5, borderRadius: 999, padding: "2px 10px", maxWidth: 190,
                            overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
                            ...(ch.kind === "info" ? { background: "#f6f2ea", color: "#5b5648" }
                              : ch.kind === "quote" ? { background: "#ecfdf5", color: "#059669" }
                              : ch.kind === "talk" ? { background: "#eef3fa", color: NAVY, fontWeight: 700 }
                              : ch.kind === "stop" ? { background: "#fff7ed", border: "2px solid #fb8500", color: "#9a3412", fontWeight: 900 }
                              : { background: "#fef2f2", border: "1.5px solid #dc2626", color: "#dc2626", fontWeight: 700 }),
                          }}>{ch.text}</span>
                        ))}
                      </div>
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
        )}

        {/* פאנל פירוט תחנה */}
        {open && (
          <div style={{
            borderRadius: 14, padding: "18px 22px", marginTop: 6,
            background: open.state === "stuck" ? "#fffdf8" : "#fdfcf9",
            border: open.state === "stuck" ? "2px solid #fb8500" : "1.5px solid #eee9dd",
          }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
              <div style={{ fontSize: 15.5, fontWeight: 900, color: NAVY, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                {open.emoji} {open.title}
                <span style={{ marginRight: 10, fontSize: 12, fontWeight: 700, color: "#8d867a" }}>
                  {open.state === "done" ? (open.passed ? "לא נרשם — עבר/ה הלאה (תחנה מאוחרת יותר הושלמה)" : "הושלם") : open.state === "current" ? "כאן עכשיו" : open.state === "stuck" ? `עצירה — ${open.stuckDays} ימים` : "עוד לא הגיע/ה"}
                </span>
              </div>
              <button onClick={() => setOpenId(null)} style={{ width: 28, height: 28, borderRadius: 999, border: "1px solid #e2ddd3", background: "#fff", cursor: "pointer", fontSize: 13 }}>✕</button>
            </div>
            <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 6 }}>
              {open.events.length === 0 && <div style={{ fontSize: 13, color: "#a8a195" }}>אין אירועים בתחנה זו עדיין</div>}
              {[...open.events].reverse().slice(0, 12).map((e, i) => (
                <div key={i} style={{ display: "flex", gap: 10, fontSize: 14 }}>
                  <span style={{ minWidth: 52, fontSize: 12.5, fontWeight: 700, color: "#8d867a" }}>
                    {new Date(e.at).toLocaleDateString("he-IL", { day: "numeric", month: "numeric" })}
                  </span>
                  <span style={{ fontWeight: 500, color: "#1c1a16" }}>{describe(e)}</span>
                </div>
              ))}
            </div>
            {open.action && (
              <div style={{ marginTop: 12, background: NAVY, color: "#fff", borderRadius: 12, padding: "10px 14px", fontSize: 14, fontWeight: 700 }}>
                הפעולה שלך: {open.action}
              </div>
            )}
          </div>
        )}
      </div>

      {/*
        "לקראת השיחה" במקום ציר ביקורים גולמי (נתי 23.8): הכרונולוגיה שירתה
        אנליטיקות, לא רכזת. מה שרכזת צריכה לפני שהיא מרימה טלפון: במה הוא
        מתעניין, איפה הוא מסתובב במעגלים, וכמה הוא בכלל פה. הכל נגזר, כרגיל.
      */}
      <div style={{ marginTop: 20, background: "#fff", borderRadius: 18, boxShadow: "0 2px 10px rgba(2,62,138,.06)", padding: "20px 24px" }}>
        <div style={{ fontSize: 17, fontWeight: 900, color: NAVY, fontFamily: "'Heebo', sans-serif" }}>לקראת השיחה</div>
        <div style={{ fontSize: 12.5, color: "#8d867a", marginTop: 2 }}>מה שכדאי לדעת לפני שמרימים טלפון — נגזר מהפעילות שלו/ה</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 12, marginTop: 14 }}>
          {(() => {
            const evs = p.timeline; // מהחדש לישן
            const S = (v: unknown) => (v == null ? "" : String(v));
            const cards: { icon: string; title: string; body: string }[] = [];

            // 0 — וובינרים (מהלוח, 2.11): עניין שהוא/היא הביע/ה בעצמו/ה, לפני כל דבר אחר
            const web = parseWebinarColumn(webinars);
            if (web.length) cards.push({
              icon: "🎥", title: "השתתף/ה בוובינר",
              body: web.map(w => `${w.topic}${w.day ? ` (${w.day})` : ""}`).join(" · ")
                + (web.some(w => w.domain) ? " — נקודת פתיחה טובה: מה תפס אותו/ה שם?" : ""),
            });

            // 0ב — הקלטות שפתח/ה באפליקציה (30.11). פתיחת נגן אינה צפייה — לכן "פתח/ה" ולא "צפה/תה"
            const recs = [...new Set(evs.filter(e => e.name === "recording_open").map(e => S((e.props as Record<string, unknown>)?.id)))]
              .map(id => recordingById(id)?.title).filter(Boolean);
            if (recs.length) cards.push({
              icon: "🎬", title: "פתח/ה הקלטה של וובינר",
              body: recs.join(" · ") + " — לא ידוע כמה צפה/תה. אפשר לשאול מה תפס.",
            });

            // 1 — במה מתעניין/ת: פתרונות ומלגות שנפתחו, מהחדש לישן, בלי כפולים
            const interests: string[] = [];
            for (const e of evs) {
              const pr = (e.props ?? {}) as Record<string, unknown>;
              let t = "";
              if (e.name === "paths_solution_open" || e.name === "paths_solution_click") t = S(pr.solution);
              if (e.name === "plan_scholarship_pick" && S(pr.on) === "true") t = fundName(S(pr.id));
              if (t && !interests.includes(t)) interests.push(t);
              if (interests.length >= 3) break;
            }
            if (interests.length) cards.push({
              icon: "✨", title: "במה הוא/היא מתעניין/ת",
              body: interests.join(" · "),
            });

            // 2 — איפה מסתובב/ת במעגלים: המשימה עם הכי הרבה חזרות
            let loopTask = ""; let loopCount = 0;
            for (const e of evs) {
              if (e.name !== "plan_task_open") continue;
              const pr = (e.props ?? {}) as Record<string, unknown>;
              const c = parseInt(S(pr.count) || "0", 10);
              if (c > loopCount) { loopCount = c; loopTask = taskName(S(pr.task)); }
            }
            if (loopCount >= 2) cards.push({
              icon: "🔄", title: "חוזר/ת לאותו מקום",
              body: `"${loopTask}" נפתחה ${loopCount} פעמים בלי להיסגר — כנראה תקוע/ה שם, וזו נקודת פתיחה טובה לשיחה.`,
            });

            // 3 — כמה הוא/היא פה: ביקורים בשבוע האחרון + הביקור האחרון
            const weekAgo = Date.now() - 7 * DAY_MS;
            const recent = visits.filter(v => +new Date(v[0].at) >= weekAgo);
            if (visits.length) {
              const last = visits[0];
              const lastStart = new Date(last[last.length - 1].at);
              const lastTook = +new Date(last[0].at) - +lastStart;
              const what = describe(compact(last)[0]);
              cards.push({
                icon: "📈", title: "כמה הוא/היא פה",
                body: `${recent.length} ביקורים בשבוע האחרון. האחרון: ${lastStart.toLocaleDateString("he-IL", { day: "numeric", month: "numeric" })}, ${minutes(lastTook)} — ${what}.`,
              });
            }

            // 4 — פערי SCCT: עניין גבוה ומסוגלות נמוכה — שיחה מחזקת
            const talk = p.signals.find(sig => sig.reason.includes("מסוגלות נמוכה"));
            if (talk) cards.push({ icon: "💬", title: "שיחה מחזקת", body: talk.reason });

            if (!cards.length) cards.push({ icon: "🌱", title: "עוד אין מספיק פעילות", body: "כשיתחיל/תתחיל לזוז — התובנות יופיעו כאן מעצמן." });

            return cards.map((c, i) => (
              <div key={i} style={{ background: "#fdfcf9", border: "1px solid #eee9dd", borderRadius: 14, padding: "14px 16px" }}>
                <div style={{ fontSize: 13, fontWeight: 900, color: NAVY, marginBottom: 5 }}>{c.icon} {c.title}</div>
                <div style={{ fontSize: 13.5, fontWeight: 500, color: "#5b5648", lineHeight: 1.65 }}>{c.body}</div>
              </div>
            ));
          })()}
        </div>
      </div>

      {/* הפרטים — טופס אחד ללוח ולאפליקציה, השרת מחליט לאן נכתב (16.10) */}
      {showEdit && (
        <ParticipantEdit candidateId={p.id} onClose={() => setShowEdit(false)} onSaved={() => { setShowEdit(false); onSaved(); }} />
      )}
      {showStatus && (
        <EditParticipantModal p={p} onClose={() => setShowStatus(false)} onSaved={() => { setShowStatus(false); onSaved(); }} />
      )}
    </div>
  );
}

const DOMAIN_OPTIONS = Object.keys(DOMAIN_HE);

/**
 * עריכת פרטי משתתף/ת (8.10) — השדות הגולמיים של candidates בלבד
 * (שם, מגדר, גיל, אזור, טלפון, תחום, סטטוס). לא כולל שדות שנגזרים
 * מאירוע profile (עיר, שירות) — אלה לא עמודות, ועריכתם דורשת מנגנון
 * אחר (כתיבת אירוע מתקן), לא PATCH פשוט על candidates.
 */
function EditParticipantModal({ p, onClose, onSaved }: { p: Person; onClose: () => void; onSaved: () => void }) {
  const [draft, setDraft] = useState<{
    firstName: string; lastName: string; gender: string; age: string;
    region: string; domain: string; status: string;
  }>({
    firstName: p.firstName ?? "",
    lastName: p.lastName ?? "",
    gender: p.gender ?? "",
    age: p.age != null ? String(p.age) : "",
    region: p.region ?? "",
    domain: p.domain ?? "",
    status: p.status ?? "active",
  });
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = prevOverflow; };
  }, [onClose]);

  async function save() {
    setSaving(true);
    setErr("");
    try {
      const headers = { "content-type": "application/json", ...(await coordinatorAuthHeaders()) };
      const r = await fetch("/api/coordinator", {
        method: "PATCH",
        headers,
        /*
          16.10: שם ומגדר עברו ל-ParticipantEdit (נכתבים גם ללוח), והתחום
          הוא בחירה של המשתתף/ת — לא נערך ע"י הצוות (נתי). כאן נשאר מה
          ששייך לליווי עצמו ולא קיים בלוח.
        */
        body: JSON.stringify({
          candidateId: p.id,
          age: draft.age,
          region: draft.region,
          status: draft.status,
        }),
      });
      if (!r.ok) {
        const j = await r.json().catch(() => null);
        setErr(j?.error ?? "השמירה נכשלה");
        return;
      }
      onSaved();
    } catch {
      setErr("אין חיבור לשרת — השינוי לא נשמר");
    } finally {
      setSaving(false);
    }
  }

  const field = (label: string, input: React.ReactNode) => (
    <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, fontWeight: 700, color: "#8d867a" }}>
      {label}
      {input}
    </label>
  );
  const inputStyle: React.CSSProperties = {
    padding: "9px 12px", borderRadius: 10, border: "1px solid rgba(0,0,0,0.15)",
    fontSize: 14, fontFamily: "'Heebo', sans-serif", color: "#1c1a16",
  };

  return (
    <div
      onClick={onClose}
      style={{ position: "fixed", inset: 0, zIndex: 50, background: "rgba(0,0,0,0.4)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}
    >
      <div
        dir="rtl"
        onClick={e => e.stopPropagation()}
        style={{ width: "100%", maxWidth: 480, maxHeight: "90vh", overflowY: "auto", background: "#fff", borderRadius: 18, padding: 22, display: "flex", flexDirection: "column", gap: 14 }}
      >
        <div style={{ fontSize: 18, fontWeight: 900, color: NAVY, fontFamily: "'Heebo', sans-serif" }}>סטטוס ליווי</div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          {field("גיל", <input type="number" value={draft.age} onChange={e => setDraft(d => ({ ...d, age: e.target.value }))} style={inputStyle} />)}
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          {field("אזור", <input value={draft.region} onChange={e => setDraft(d => ({ ...d, region: e.target.value }))} style={inputStyle} />)}
        </div>

        {/* הטלפון נערך בתגית ליד השם (נתי 8.10) — יש לו סימון "אומת/הוקלד" שלא שייך לטופס הזה */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr", gap: 10 }}>
          {field("סטטוס", (
            <select value={draft.status} onChange={e => setDraft(d => ({ ...d, status: e.target.value }))} style={inputStyle}>
              <option value="active">פעיל/ה</option>
              <option value="at_risk">בסיכון</option>
              <option value="manual_intervention">דרוש טיפול ידני</option>
            </select>
          ))}
        </div>

        {err && <div style={{ fontSize: 12.5, color: "#dc2626", fontWeight: 700 }}>{err}</div>}

        <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
          <button
            onClick={save}
            disabled={saving}
            style={{ flex: 1, padding: "11px", borderRadius: 12, border: "none", background: NAVY, color: "#fff", fontSize: 14.5, fontWeight: 900, cursor: saving ? "default" : "pointer", opacity: saving ? 0.6 : 1, fontFamily: "'Heebo', sans-serif" }}
          >
            {saving ? "שומר…" : "שמירה"}
          </button>
          <button
            onClick={onClose}
            disabled={saving}
            style={{ flex: 1, padding: "11px", borderRadius: 12, border: "1px solid rgba(0,0,0,0.15)", background: "#fff", color: "#5b5648", fontSize: 14.5, fontWeight: 800, cursor: "pointer", fontFamily: "'Heebo', sans-serif" }}
          >
            ביטול
          </button>
        </div>
      </div>
    </div>
  );
}

/** תגית הטלפון — מציגה, ומאפשרת להקליד כשחסר (8.10) */
function PhoneTag({ p, onSaved }: { p: Person; onSaved: (phone: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function save() {
    setBusy(true); setErr(null);
    try {
      const headers = { "content-type": "application/json", ...(await coordinatorAuthHeaders()) };
      const r = await fetch("/api/coordinator", { method: "POST", headers,
        body: JSON.stringify({ candidateId: p.id, phone: draft }) });
      const j = await r.json().catch(() => null);
      if (!r.ok) { setErr(j?.error ?? "השמירה נכשלה"); return; }
      onSaved(j?.phone ?? draft);
      setEditing(false);
    } catch { setErr("אין חיבור לשרת"); }
    finally { setBusy(false); }
  }

  if (editing) {
    return (
      <span style={{ display: "inline-flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
        <input value={draft} onChange={e => setDraft(e.target.value)} placeholder="050-1234567" dir="ltr"
          autoFocus
          style={{ width: 130, padding: "4px 9px", borderRadius: 8, fontSize: 13,
            border: "1px solid rgba(2,62,138,.25)", fontFamily: "'Heebo', sans-serif" }} />
        <button onClick={save} disabled={busy}
          style={{ fontSize: 12, fontWeight: 800, padding: "4px 11px", borderRadius: 999, border: "none",
            background: NAVY, color: "#fff", cursor: "pointer", fontFamily: "'Heebo', sans-serif" }}>
          {busy ? "שומר…" : "שמירה"}
        </button>
        <button onClick={() => { setEditing(false); setErr(null); }}
          style={{ fontSize: 12, fontWeight: 700, background: "none", border: "none", color: "#8d867a", cursor: "pointer" }}>
          ביטול
        </button>
        {err && <span style={{ fontSize: 12, color: "#b91c1c" }}>{err}</span>}
      </span>
    );
  }

  if (!p.phone) {
    return (
      <button onClick={() => { setDraft(""); setEditing(true); }}
        style={{ fontSize: 12.5, fontWeight: 800, borderRadius: 999, padding: "3px 11px", cursor: "pointer",
          background: "#fff7ec", color: "#8a4d00", border: "1px dashed rgba(180,83,9,.4)", fontFamily: "'Heebo', sans-serif" }}>
        + הוספת טלפון
      </button>
    );
  }

  /*
    ⚠️ טלפון מאומת הוא הזהות ולא נערך מכאן (16.10) — ועד 14.12 המספר עצמו היה כפתור
    שפתח שדה עריכה עם "שמירה". רכזת שלחצה כדי לחייג נבהלה (QA). עכשיו: טקסט, חיוג, העתקה.
  */
  const local = "0" + (p.phone ?? "").slice(3);
  const copy = () => { navigator.clipboard?.writeText(local).catch(() => {}); };
  const pill = (bg: string, color: string): React.CSSProperties => ({
    fontSize: 12.5, fontWeight: 800, borderRadius: 999, padding: "3px 11px", border: "none",
    fontFamily: "'Heebo', sans-serif", background: bg, color, display: "inline-flex", alignItems: "center", gap: 6, textDecoration: "none",
  });
  if (p.phoneVerified) {
    return (
      <span style={{ display: "inline-flex", gap: 5, alignItems: "center", flexWrap: "wrap" }}>
        <span style={pill("rgba(15,122,82,.1)", "#0f7a52")}>
          <span dir="ltr">{local}</span> · אומת ב-SMS
        </span>
        <a href={`tel:${local}`} title="חיוג" style={{ ...pill("#fff", NAVY), border: "1px solid rgba(2,62,138,0.18)", cursor: "pointer" }}>📞 חיוג</a>
        <button onClick={copy} title="העתקת המספר" style={{ ...pill("#fff", "#6b6558"), border: "1px solid rgba(0,0,0,0.12)", cursor: "pointer" }}>העתקה</button>
      </span>
    );
  }
  return (
    <span style={{ display: "inline-flex", gap: 5, alignItems: "center", flexWrap: "wrap" }}>
      <span style={pill("#fff7ec", "#8a4d00")}>
        <span dir="ltr">{local}</span> · הוקלד ידנית
      </span>
      <a href={`tel:${local}`} title="חיוג" style={{ ...pill("#fff", NAVY), border: "1px solid rgba(2,62,138,0.18)", cursor: "pointer" }}>📞 חיוג</a>
      <button onClick={() => { setDraft(local); setEditing(true); }} title="טלפון שהוקלד ידנית אפשר לתקן"
        style={{ ...pill("#fff", "#8a4d00"), border: "1px dashed rgba(180,83,9,.4)", cursor: "pointer" }}>
        ✏️ לתקן
      </button>
    </span>
  );
}

/**
 * זיקוק סיגנלים (16.9) — `/api/coordinator` שולח סיגנל אחד **לכל משימה**
 * שעברה דדליין או נפתחה 3 פעמים (route.ts:117,162). מי שצובר ארבע מלגות
 * חורגות קיבל ארבע שורות זהות במילה הראשונה — הרשימה נראתה כמו לוג, לא
 * כמו תמונת מצב. כאן, בתצוגה בלבד (לא נוגע ב-API), אותה קטגוריה מתקבצת
 * לשורה אחת עם ספירה + עד שתי דוגמאות; סיגנלים ייחודיים נשארים כמו שהם.
 */
type SigGroup = { severity: 1 | 2 | 3; text: string };
const DEADLINE_RE = /^דדליין עבר והמשימה פתוחה: (.+)$/;
const REOPEN_RE = /^נפתחה 3 פעמים בלי להיסגר: (.+)$/;

function groupSignals(signals: Person["signals"]): SigGroup[] {
  const pack = (re: RegExp) => {
    const items = signals.filter(sg => re.test(sg.reason));
    if (!items.length) return null;
    const names = items.map(sg => re.exec(sg.reason)![1]);
    const severity = Math.min(...items.map(sg => sg.severity)) as 1 | 2 | 3;
    const label = names.length === 1 ? names[0]
      : `${names.slice(0, 2).join(" · ")}${names.length > 2 ? ` ועוד ${names.length - 2}` : ""}`;
    return { severity, label, count: items.length };
  };

  const deadlines = pack(DEADLINE_RE);
  const reopened = pack(REOPEN_RE);
  const out: SigGroup[] = [];
  if (deadlines) out.push({
    severity: deadlines.severity,
    text: deadlines.count === 1 ? `דדליין עבר: ${deadlines.label}` : `${deadlines.count} דדליינים עברו — ${deadlines.label}`,
  });
  if (reopened) out.push({
    severity: reopened.severity,
    text: reopened.count === 1 ? `נפתחה 3 פעמים בלי להיסגר: ${reopened.label}` : `${reopened.count} משימות נפתחו 3 פעמים בלי להיסגר — ${reopened.label}`,
  });
  for (const sg of signals) {
    if (DEADLINE_RE.test(sg.reason) || REOPEN_RE.test(sg.reason)) continue;
    out.push({ severity: sg.severity, text: sg.reason });
  }
  return out.sort((a, b) => a.severity - b.severity);
}

function Checklist({ items }: { items: { label: string; done: boolean; detail?: string }[] }) {
  if (!items.length) return null;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4, margin: "4px 0 12px" }}>
      {items.map((it, i) => (
        <div key={i} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5 }}>
          <span style={{
            width: 16, height: 16, borderRadius: 999, flexShrink: 0,
            display: "inline-flex", alignItems: "center", justifyContent: "center",
            background: it.done ? "#059669" : "rgba(0,0,0,0.08)", color: "#fff", fontSize: 10, fontWeight: 900,
          }}>{it.done ? "✓" : ""}</span>
          <span style={{ color: it.done ? "#1c1a16" : "rgba(0,0,0,0.4)", fontWeight: it.done ? 700 : 500 }}>
            {it.label}{it.detail ? ` — ${it.detail}` : ""}
          </span>
        </div>
      ))}
    </div>
  );
}

export default function CoordinatorPage() {
  const [data, setData] = useState<{
    needsAttention: Person[]; quiet: number; quietList?: Person[]; total: number; generatedAt: string;
    unmatchedBookings?: { id: number; title: string; start_time: string; attendee_name: string; attendee_phone: string }[];
    myBookings?: {
      id: number; title: string; start_time: string; attendee_name: string;
      attendee_phone: string; attendee_email: string; trigger: string; candidate_id: string | null;
      outcome: string | null; outcome_at: string | null; outcome_note: string | null;
      /* אותו אדם בפגישות אחרות — לפי טלפון/מייל, לא לפי שם (29.10) */
      ctx?: { canonical: string | null; attempt: number; prevNoShow: boolean; metOn: string | null };
      /* אצל מי הפגישה — מוצג במסך "כל הרכזות" (2.11). null = היומן לא זוהה בסגל */
      coordinatorName?: string | null;
    }[];
    /* כפילויות בלוח — למנהלת/בעלים במסך "כל הרכזות" (2.11), ראה src/lib/duplicates.ts */
    duplicates?: {
      level: "sure" | "check" | "weak"; reason: string; keep: string; why: string[];
      wouldLose: Record<string, string[]>;
      rows: { id: string; name: string; createdAt: string; updates: number; inApp: boolean; fields: Record<string, string> }[];
    }[] | null;
    board?: {
      id: string; name: string; phone: string; email: string; coordinator: string;
      status: string; source: string; track: string; inApp: boolean; nextMeeting: string | null;
      mailedAt?: string;
      /* "שיחה ראשונה" מהלוח (YYYY-MM-DD) — ל"4 שבועות בלי מענה ⇐ נעלם" (15.12) */
      firstCall?: string;
      /* תגי "השתתפות בוובינרים" מהלוח, כפי שהם ("א, ב") — 2.11 */
      webinars?: string;
      /* תקוע/ה ב"נשלח קישור" — איפה ומאז מתי (31.10). null למי שבסטטוס אחר */
      linkSent?: { stage: "noclick" | "clicked" | "arrived" | "registered"; since: string | null; days: number | null; mailFail: string; where?: string | null } | null;
    }[] | null;
    /* "המסע של המשתתפים שלי" (22.12) — נבנה בשרת ממה שקרה, src/lib/myJourney.ts. null בלי לוח */
    journey?: JourneyPerson[] | null;
    role?: "coordinator" | "manager" | "owner";
    viewingAs?: string | null;
    staff?: { id: string; name: string }[];
  } | null>(null);
  /* מנהלת בלבד: באיזו רכזת היא צופה כרגע. ריק = כולן יחד */
  const [viewAs, setViewAs] = useState<string>("");
  /* קישור ישיר לתצוגה של רכז/ת: ?as=<מזהה>. השרת בודק שהצופה מנהל/ת או בעלים */
  useEffect(() => {
    const as = new URLSearchParams(window.location.search).get("as");
    if (as) setViewAs(as);
  }, []);
  /* עריכת שורה מהלוח — גם למי שעוד לא נכנס לאפליקציה (16.10) */
  const [editRow, setEditRow] = useState<string | null>(null);
  // ברירת המחדל היא תור החילוץ — ההחלטה מ-14.8. הרשימה המלאה היא טאב, לא הבית
  /*
    ── הטאב הראשי (נתי, 5.10) ──────────────────────────────────────────────────
    "מי צריך אותי היום" הוא תור חילוץ — בכוונה **רק החריגים**. מה שחסר היה
    "איפה כולם עומדים", והוא הפך את המסך לכזה שעונה על שאלה אחת מתוך שתיים.
    ה"תמונה הגדולה" היא עכשיו הבית, ותור החילוץ נשאר בדיוק מה שהוא.
  */
  const [tab, setTab] = useState<"big" | "journey" | "queue" | "all" | "meetings">("big");
  const [bigFilter, setBigFilter] = useState<string | null>(null);
  /* סינון הפגישות לפי רכז/ת במסך "כל הרכזות" (נתי, 2.11). null = כולם · "?" = יומן לא מזוהה */
  const [meetCoord, setMeetCoord] = useState<string | null>(null);
  /* רשימת הכפילויות פתוחה/סגורה ב"תמונה הגדולה" */
  const [showDups, setShowDups] = useState(false);
  /* חיפוש ברשימת המשתתפים (נתי, 8.10) — 62 שורות הן יותר מדי לגלילה */
  const [search, setSearch] = useState("");
  const [showPre, setShowPre] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  /*
    "מי צריך אותי היום" אצל מאיה (נתי, 23.11): של מי כל אחד/ת, סינון לפי רכז/ת,
    ומיון חלופי. ברירת המחדל נשארת דחיפות — היא משלבת את כל הסיגנלים, וימים
    בלי כניסה לבד היו מקדימים "נעלם/ה חודש" על "לא הגיע/ה לפגישה אתמול".
  */
  const [queueSort, setQueueSort] = useState<"urgency" | "idle" | "stuck">("urgency");
  const [queueCoord, setQueueCoord] = useState<string | null>(null);
  // מסע הלקוח: לחיצה על שם בטאב "כל המשתתפים" פותחת את המפה של האדם
  const [journeyFor, setJourneyFor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  /*
    ── ניווט שנשמר בכתובת (נתי, 4.11) ─────────────────────────────────────────
    הלשונית, הסינון והמשתתף/ת הפתוח/ה חיו רק בזיכרון — ולכן "חזרה" של הטלפון
    או הדפדפן יצא מהמסך במקום לחזור צעד. עכשיו כל צעד נכנס להיסטוריה
    (?view= &f= &p=, לצד ?as=), ו"חזרה" חוזר צעד. `depth` — כמה צעדים עשינו
    כאן, כדי שכפתור "חזרה" במסך לא יוציא אל מחוץ לאפליקציה.
  */
  const fromPop = useRef(false);
  const depth = useRef(0);
  useEffect(() => {
    const read = (isPop: boolean) => {
      const q = new URLSearchParams(window.location.search);
      fromPop.current = true;
      if (isPop) depth.current = Math.max(0, depth.current - 1);
      const v = q.get("view");
      setTab(v === "journey" || v === "queue" || v === "all" || v === "meetings" ? v : "big");
      setBigFilter(q.get("f"));
      setJourneyFor(q.get("p"));
    };
    read(false);
    const onPop = () => read(true);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  useEffect(() => {
    if (fromPop.current) { fromPop.current = false; return; }
    const q = new URLSearchParams(window.location.search);
    const put = (k: string, v: string | null) => { if (v) q.set(k, v); else q.delete(k); };
    put("view", tab === "big" ? null : tab); put("f", bigFilter); put("p", journeyFor);
    const next = window.location.pathname + (q.toString() ? `?${q}` : "");
    if (next !== window.location.pathname + window.location.search) {
      window.history.pushState(null, "", next);
      depth.current++;
    }
  }, [tab, bigFilter, journeyFor]);
  const goHome = () => { setJourneyFor(null); setBigFilter(null); setTab("big"); };
  const goBack = () => { if (depth.current > 0) window.history.back(); else goHome(); };
  /*
   * רשת הביטחון לשיוך שגוי (16.9, pilot-alumni-spec.md §3 דליפה ד) —
   * עדכון אופטימי מקומי כדי שלא צריך לטעון מחדש את כל התור אחרי כל תיקון.
   * המפתח האמיתי (`candidates.cohort`) מתעדכן דרך PATCH /api/coordinator.
   */
  const [cohortOverride, setCohortOverride] = useState<Record<string, "main" | "alumni">>({});
  const [cohortSaving, setCohortSaving] = useState<string | null>(null);

  /*
    סימון תוצאת פגישה. **רק "התקיימה / לא הגיע" — לא ביטול ולא שינוי תאריך**,
    כי את אלה Cal כבר יודע וה-webhook קולט; מקור אמת שני על אותו תאריך הוא
    בדיוק מה שיוצא מסנכרון. מה ש-Cal לעולם לא יידע הוא אם היא באמת התקיימה.
  */
  const [savingOutcome, setSavingOutcome] = useState<number | null>(null);
  async function setOutcome(id: number, outcome: string | null) {
    setSavingOutcome(id);
    try {
      const headers = await coordinatorAuthHeaders();
      const r = await fetch("/api/booking-outcome", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({ id, outcome }),
      });
      if (r.ok) {
        setData(d => d && ({
          ...d,
          myBookings: (d.myBookings ?? []).map(b => b.id === id ? { ...b, outcome } : b),
        }));
      }
    } finally { setSavingOutcome(null); }
  }

  async function setCohort(candidateId: string, cohort: "main" | "alumni") {
    setCohortSaving(candidateId);
    try {
      const headers = await coordinatorAuthHeaders();
      const r = await fetch("/api/coordinator", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({ candidateId, cohort }),
      });
      if (r.ok) setCohortOverride(o => ({ ...o, [candidateId]: cohort }));
    } finally { setCohortSaving(null); }
  }

  // השער עבר ל-AdminGate ברמת ה-layout (7.9) — הגעה לכאן כבר אומרת שהזדהינו
  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const headers = await coordinatorAuthHeaders();
      const r = await fetch(`/api/coordinator${viewAs ? `?as=${encodeURIComponent(viewAs)}` : ""}`, { headers });
      if (r.status === 401) { setError("ההזדהות פגה — רענון הדף אמור לפתור"); return; }
      if (r.status === 503) { setError((await r.json()).error); return; }
      if (!r.ok) {
        const body = await r.json().catch(() => null);
        setError(body?.error ? `שגיאה ${r.status} — ${body.error}` : `שגיאה ${r.status}. אם זה קרה בזמן עדכון של האתר, רענון אמור לפתור`);
        return;
      }
      setData(await r.json());
    } catch { setError("שגיאת רשת"); }
    finally { setLoading(false); }
  }, [viewAs]);

  useEffect(() => { load(); }, [load]);

  return (
    <div dir="rtl" style={{ minHeight: "100vh", background: "#f5f3ef" }}>
      <div style={{ background: NAVY, color: "#fff", padding: "22px 24px" }}>
        <div style={{ maxWidth: 760, margin: "0 auto" }}>
          <Link href="/map" style={{ fontSize: 12, opacity: 0.6, fontWeight: 700 }}>← למפת האפליקציה</Link>
          {/* הכותרת משקפת את הלשונית (14.12) — "מי צריך אותי היום" מעל "התמונה הגדולה" היו שלושה שמות לאותו מסך */}
          <div style={{ fontSize: 26, marginTop: 8, ...HEEBO }}>{journeyFor ? "מסע המשתתף/ת" : TAB_HE[tab]}</div>
          {data && (
            <div style={{ fontSize: 12.5, marginTop: 5, opacity: 0.7 }}>
              באפליקציה: {data.needsAttention.length} דורשים תשומת לב · {data.quiet} בסדר גמור · {data.total} סה״כ
            </div>
          )}
        </div>
      </div>

      <div style={{ maxWidth: journeyFor ? 1240 : 760, margin: "0 auto", padding: "16px 24px 60px" }}>
        {error && (
          <div style={{ background: "rgba(220,38,38,0.07)", border: "1px solid rgba(220,38,38,0.2)", color: "#b91c1c", borderRadius: 12, padding: 14, fontSize: 13, lineHeight: 1.7 }}>
            {error === "SUPABASE_SECRET_KEY not configured" ? (
              <><b>המפתח הסודי עוד לא בוורסל.</b> Settings → Environment Variables → להוסיף SUPABASE_SECRET_KEY (הערך מ-Supabase → API Keys → server_side_app) ולעשות deploy.</>
            ) : error === "COORDINATOR_CODE not configured" ? (
              <><b>קוד הרכזת עוד לא הוגדר.</b> להוסיף COORDINATOR_CODE ב-Vercel — זה הקוד שרכזות יזינו כאן.</>
            ) : error}
          </div>
        )}

        {/* פירורי לחם + חזרה — בכל מקום שאינו "התמונה הגדולה" (4.11) */}
        {data && (tab !== "big" || bigFilter || journeyFor) && (() => {
          const fLabel = bigFilter ? filterLabel(bigFilter).title : null;
          const person = journeyFor ? [...data.needsAttention, ...(data.quietList ?? [])].find(q => q.id === journeyFor) : null;
          const crumbs = [TAB_HE[tab], fLabel, person ? `${person.firstName ?? ""} ${person.lastName ?? ""}`.trim() || "משתתף/ת" : null].filter(Boolean);
          return (
            <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 12,
              position: "sticky", top: "env(safe-area-inset-top, 0px)", zIndex: 5, background: "#f5f3ef", padding: "8px 0" }}>
              <button onClick={goBack}
                style={{ fontSize: 13, fontWeight: 800, padding: "6px 14px", borderRadius: 999, cursor: "pointer",
                  fontFamily: "'Heebo', sans-serif", background: NAVY, color: "#fff", border: "none" }}>
                → חזרה
              </button>
              <span style={{ fontSize: 12.5, color: "#6b6558", minWidth: 0 }}>
                <button onClick={goHome} style={{ all: "unset", cursor: "pointer", color: NAVY, fontWeight: 800 }}>התמונה הגדולה</button>
                {crumbs.filter(c => c !== "התמונה הגדולה").map((c, i) => <span key={i}> › {c}</span>)}
              </span>
            </div>
          );
        })()}

        {journeyFor && data && (() => {
          const person = [...data.needsAttention, ...(data.quietList ?? [])].find(q => q.id === journeyFor);
          if (!person) { setJourneyFor(null); return null; }
          const row = data?.board?.find(r => r.phone && r.phone === String(person.phone ?? "").replace(/[^0-9]/g, ""));
          return <JourneyMap p={person} onBack={() => setJourneyFor(null)} onSaved={load} webinars={row?.webinars} bookings={data.myBookings} />;
        })()}

        {/*
          בורר הרכזת — **למנהלת ולבעלים** (4.10, תוקן 8.10). רואים את כולן
          יחד כברירת מחדל, ויכולים לצפות בתצוגה של רכזת מסוימת כדי לשבת
          לידה ולראות בדיוק את המסך שלה. קודם הדרך היחידה לזה הייתה לחלוק
          קוד חירום, שמוחק את התיעוד של מי עשה מה.
        */}
        {!journeyFor && (data?.role === "manager" || data?.role === "owner") && !!data.staff?.length && (
          <div style={{ display: "flex", gap: 7, alignItems: "center", marginBottom: 12, flexWrap: "wrap" }}>
            <span style={{ fontSize: 12.5, fontWeight: 800, color: "#6b6558" }}>צופה בתור:</span>
            {[{ id: "", name: "כל הרכזות" }, ...data.staff].map(c => {
              const on = viewAs === c.id;
              return (
                <button key={c.id || "all"} onClick={() => setViewAs(c.id)}
                  style={{
                    fontSize: 12.5, fontWeight: 800, padding: "6px 13px", borderRadius: 999,
                    cursor: "pointer", fontFamily: "'Heebo', sans-serif",
                    background: on ? NAVY : "#fff", color: on ? "#fff" : "#4a463e",
                    border: `1px solid ${on ? NAVY : "rgba(0,0,0,0.12)"}`,
                  }}>
                  {c.name}
                </button>
              );
            })}
          </div>
        )}

        {!journeyFor && data && (
          <div style={{ display: "flex", gap: 6, background: "rgba(2,62,138,0.06)", borderRadius: 12, padding: 4, marginBottom: 14 }}>
            {([
              ["big", "התמונה הגדולה", "איפה כולם עומדים"],
              ...(data.journey ? [["journey", "המסע של המשתתפים", "איפה כל אחד/ת נעצר/ה"] as const] : []),
              ["queue", "מי צריך אותי היום", "רק מי שתקוע או שקט"],
              ["all", `כל המשתתפים (${data.board?.length ?? data.total})`, "הרשימה המלאה"],
              ["meetings", `הפגישות שלי (${data.myBookings?.length ?? 0})`, "היומן וסימון מה קרה"],
            ] as const).map(([v, label, hint]) => (
              <button key={v} onClick={() => setTab(v)}
                style={{
                  flex: 1, padding: "7px 2px", borderRadius: 9, border: "none", cursor: "pointer",
                  fontSize: 12.5, fontWeight: 800, fontFamily: "'Heebo', sans-serif", lineHeight: 1.25,
                  background: tab === v ? "#fff" : "transparent",
                  color: tab === v ? NAVY : "rgba(0,0,0,0.45)",
                  boxShadow: tab === v ? "0 1px 3px rgba(2,62,138,0.12)" : "none",
                }}>
                <span style={{ display: "block" }}>{label}</span>
                <span style={{ display: "block", fontSize: 10.5, fontWeight: 700, opacity: 0.62, marginTop: 1 }}>{hint}</span>
              </button>
            ))}
          </div>
        )}

        {/* שלד + משפט כן (14.12): "טוען…" לבד במשך 10 שניות נראה כמו מסך תקוע */}
        {loading && !data && (
          <div style={{ padding: "10px 0 30px" }}>
            <div style={{ textAlign: "center", color: "rgba(0,0,0,0.5)", fontSize: 13.5, fontWeight: 700, marginBottom: 14 }}>
              טוען את כל המשתתפים והאירועים — בדרך כלל 5–10 שניות
            </div>
            <style>{`@keyframes tcShimmer { 0% { opacity: .45 } 50% { opacity: .9 } 100% { opacity: .45 } }`}</style>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10, marginBottom: 14 }}>
              {[0, 1, 2, 3].map(i => <div key={i} style={{ height: 64, borderRadius: 14, background: "#e9e5dc", animation: "tcShimmer 1.4s infinite" }} />)}
            </div>
            {[0, 1, 2, 3, 4].map(i => (
              <div key={i} style={{ height: 58, borderRadius: 14, background: "#ece8df", marginBottom: 10, animation: "tcShimmer 1.4s infinite", animationDelay: `${i * 0.12}s` }} />
            ))}
          </div>
        )}
        {loading && data && <div style={{ padding: 12, textAlign: "center", color: "rgba(0,0,0,0.4)", fontSize: 12.5 }}>מרענן…</div>}

        {/*
          הזמנות Cal שלא הותאמו לאף מועמד לפי טלפון. הן מופיעות ראשונות
          כי הן היחידות שדורשות פעולה שאי אפשר לגזור: מישהו קבע פגישה
          ואנחנו לא יודעים מי. השיוך עצמו נעשה בדף מנהל התוכנית.
        */}
        {/*
          ── התמונה הגדולה ──────────────────────────────────────────────────
          ארבעה מספרים ומשפך, והכל **נגזר משלושה מקורות**: הלוח (מי שלי
          ובאיזה סטטוס), Cal (פגישות ומה קרה בהן), והאפליקציה (מי נכנס).

          ⚠️ אין כאן השוואה בין רכזות ולא "הישגים". המסך נבנה מלכתחילה בלי
          דירוגים, כי ברגע שרכזת רואה את המספר שלה מול של אחרת — המספר הופך
          למטרה והאדם לאמצעי. משפך אישי כן, טבלת ליגה לא.
        */}
        {!journeyFor && tab === "big" && data && (() => {
          const board = data.board ?? [];
          const now = Date.now();
          const week = now + 7 * 864e5;
          const bk = (data.myBookings ?? []).filter(b => b.trigger !== "BOOKING_CANCELLED");
          const live = bk.filter(b => !isPreProgram(b.start_time));
          const thisWeek = bk.filter(b => +new Date(b.start_time) >= now && +new Date(b.start_time) <= week);
          const unmarked = live.filter(b => meetingOver(b.start_time, now) && !b.outcome);
          const by = (s: string) => board.filter(r => r.status === s);

          const cards: { n: number; label: string; hint: string; key: string; warn?: boolean }[] = [
            /* במסך "כל הרכזות" המספר הוא של כל הלוח, לא "שלי" (14.12) */
            { n: board.length, ...(!data.viewingAs && (data.role === "manager" || data.role === "owner")
              ? { label: "בלוח אינטק", hint: "כל הרכזים יחד" } : { label: "בליווי שלי", hint: "בלוח אינטק" }), key: "all" },
            { n: thisWeek.length, label: "פגישות השבוע", hint: "שבעת הימים הקרובים", key: "week" },
            { n: unmarked.length, label: "ממתינות לסימון", hint: "פגישות שעברו", key: "unmarked", warn: unmarked.length > 0 },
            { n: by("לפני שיחה ראשונה").length, label: "לפני שיחה ראשונה", hint: "עוד לא דיברתי איתם", key: "before" },
          ];
          /*
            מי שקבע פגישה בלי לעבור במאנדיי נוצר שם אוטומטית, אבל **אין לנו
            מושג מאיפה הוא הגיע** — וזו שאלה שרק הרכזת יכולה לסגור. הכרטיס
            הזה הוא הבדיקה היומית, במקום שבו היא כבר מסתכלת.
          */
          /*
            סומן "נשלח קישור" — אבל בלי רכז/ת או בלי קישור יומן שום דבר לא
            יצא. הרכזת מאמינה ששלחה, והאדם ממתין להודעה שלא קיימת.
          */
          const stuckSend = board.filter(r => r.status === "נשלח קישור" && !r.coordinator);
          if (stuckSend.length) cards.push({
            n: stuckSend.length, label: "סומן ולא נשלח", hint: "אין רכז/ת משויך/ת",
            key: "stuck", warn: true,
          });
          /*
            ליד חם (נתי, 2.11): השתתף/ה בוובינר ועוד מחכה לשיחה ראשונה. זה שיא
            העניין, וכל יום שעובר מוריד את הסיכוי — לכן כרטיס משלו, וראש הרשימה.
          */
          const hot = board.filter(r => r.status === "לפני שיחה ראשונה" && parseWebinarColumn(r.webinars).length);
          if (hot.length) cards.unshift({
            n: hot.length, label: "🔥 השתתפו בוובינר, מחכים לשיחה", hint: "ליד חם — להתקשר קודם", key: "hot", warn: true,
          });
          const byWebinar = new Map<string, { topic: string; day: string | null; n: number }>();
          for (const r of board) for (const w of parseWebinarColumn(r.webinars)) {
            const cur = byWebinar.get(w.label);
            byWebinar.set(w.label, { topic: w.topic, day: w.day, n: (cur?.n ?? 0) + 1 });
          }
          for (const [label, w] of byWebinar) cards.push({
            n: w.n, label: `🎥 וובינר ${w.topic}`, hint: w.day ? `השתתפו ב-${w.day}` : "השתתפו", key: `web:${label}`,
          });
          const unknownSrc = board.filter(r => !r.source || r.source === "לא ידוע עדיין");
          if (unknownSrc.length) cards.push({
            n: unknownSrc.length, label: "מאיפה הגיעו?", hint: "חסר \"מאיפה הגיע/ה\" בלוח",
            key: "unknown", warn: true,
          });

          /* המשפך — אותן תחנות שהלוח מחזיק, בסדר שבו אדם עובר אותן */
          const funnel = [
            { label: "לפני שיחה", n: by("לפני שיחה ראשונה").length },
            { label: "נשלח קישור", n: by("נשלח קישור").length },
            { label: "בתהליך פעיל (נפגשו)", n: by("בתהליך פעיל").length },
            { label: "נכנסו לאפליקציה", n: board.filter(r => r.inApp).length },
            { label: "נרשמו ללימודים", n: by("נרשמ/ה ללימודים").length },
          ];
          const peak = Math.max(1, ...funnel.map(f => f.n));

          return (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {!data.board && (
                <div style={{ background: "#fff7ec", border: "1px solid #f5dcb8", borderRadius: 12, padding: "11px 14px", fontSize: 13, color: "#8a4d00", lineHeight: 1.6 }}>
                  הלוח לא נטען כרגע — המספרים כאן מבוססים על היומן בלבד.
                </div>
              )}

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 9 }}>
                {cards.map(c => (
                  <button key={c.key}
                    onClick={() => { setBigFilter(c.key); setTab(c.key === "unmarked" || c.key === "week" ? "meetings" : "all"); }}
                    style={{
                      background: c.warn ? "#fff7ec" : "#fff", textAlign: "right", cursor: "pointer",
                      border: `1px solid ${c.warn ? "rgba(180,83,9,0.25)" : "rgba(2,62,138,0.12)"}`,
                      borderRadius: 14, padding: "13px 15px", fontFamily: "'Heebo', sans-serif",
                    }}>
                    <div style={{ fontSize: 28, fontWeight: 900, lineHeight: 1.1, color: c.warn ? "#b45309" : NAVY }}>{c.n}</div>
                    <div style={{ fontSize: 13, fontWeight: 800, color: "#3d3a33", marginTop: 2 }}>{c.label}</div>
                    <div style={{ fontSize: 11.5, color: "#8d867a", marginTop: 1 }}>{c.hint}</div>
                  </button>
                ))}
              </div>

              {(() => {
                /*
                  ── עומס הרכזים — לשיוך מושכל (נתי ומאיה, 2.11) ─────────────────
                  פגישות ביומן הן רק חלק מהעבודה: מי שמחכה לשיחה ראשונה הוא טלפון
                  שצריך לעשות, ומי ששויך עכשיו נכנס בדיוק לשם. לכן העמודה היא
                  האנשים הפתוחים לפי שלב, והפגישות (כולל שלישיות — מי שעומד לסיים)
                  בשורה לידה. למנהלת/בעלים בלבד, במסך "כל הרכזות" — זה עומס, לא
                  ביצועים: בלי מיון לפי "מי עשה פחות". השורה האחרונה היא הבריכה
                  שממנה משייכים.
                */
                if (data.viewingAs || !(data.role === "manager" || data.role === "owner") || !data.staff?.length) return null;
                const first = (n: string) => n.trim().split(/\s+/)[0] ?? "";
                const SEG = [
                  { key: "call", label: "מחכים לשיחה ראשונה", color: "#d97706", test: (st: string) => st === "לפני שיחה ראשונה" },
                  { key: "follow", label: "מעקב (נשלח קישור / אין מענה)", color: "#6c8ebf", test: (st: string) => st === "נשלח קישור" || st.startsWith("אין מענה") },
                  { key: "active", label: "בתהליך פעיל", color: "#0f7a52", test: (st: string) => st === "בתהליך פעיל" },
                ] as const;
                const soon = Date.now() + 14 * 864e5;
                const meetings = (data.myBookings ?? []).filter(b => b.trigger !== "BOOKING_CANCELLED"
                  && +new Date(b.start_time) >= Date.now() && +new Date(b.start_time) <= soon);
                const rowsFor = (who: string | null) => {
                  const mine = board.filter(r => who === null ? !r.coordinator : first(r.coordinator) === who);
                  const segs = SEG.map(g => mine.filter(r => g.test(r.status)).length);
                  const m = who === null ? [] : meetings.filter(b => first(b.coordinatorName ?? "") === who);
                  return { segs, total: segs.reduce((a, b) => a + b, 0), meet: m.length, third: m.filter(b => meetingKind(b.title) === 3).length };
                };
                const lines = [
                  ...data.staff.map(c => ({ name: first(c.name), ...rowsFor(first(c.name)) })),
                  { name: "ללא רכז/ת", ...rowsFor(null), pool: true },
                ];
                const max = Math.max(1, ...lines.map(l => l.total));
                return (
                  <div style={{ background: "#fff", border: "1px solid rgba(2,62,138,0.12)", borderRadius: 14, padding: "15px 17px" }}>
                    <div style={{ fontSize: 15, fontWeight: 900, color: NAVY }}>עומס הרכזים — מי פנוי/ה לשיוך חדש</div>
                    <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 6, fontSize: 12, color: "#6b6558" }}>
                      {SEG.map(g => (
                        <span key={g.key} style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                          <span style={{ width: 10, height: 10, borderRadius: 3, background: g.color, display: "inline-block" }} />{g.label}
                        </span>
                      ))}
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 12 }}>
                      {lines.map(l => (
                        <div key={l.name} style={{ display: "grid", gridTemplateColumns: "72px minmax(0,1fr)", gap: 10, alignItems: "center" }}>
                          <div style={{ fontSize: 13.5, fontWeight: 800, color: "pool" in l ? "#8d867a" : "#3d3a33" }}>{l.name}</div>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ display: "flex", height: 16, borderRadius: 5, overflow: "hidden", background: "rgba(2,62,138,0.05)", width: `${Math.max(2, (l.total / max) * 100)}%` }}>
                              {SEG.map((g, i) => l.segs[i] ? (
                                <div key={g.key} title={`${g.label}: ${l.segs[i]}`}
                                  style={{ width: `${(l.segs[i] / Math.max(1, l.total)) * 100}%`, background: g.color, opacity: "pool" in l ? 0.45 : 1 }} />
                              ) : null)}
                            </div>
                            <div style={{ fontSize: 12, color: "#6b6558", marginTop: 3, fontVariantNumeric: "tabular-nums" }}>
                              <b style={{ color: "#3d3a33" }}>{l.total}</b> פתוחים
                              {" · "}{l.segs[0]} שיחות לעשות · {l.segs[1]} במעקב · {l.segs[2]} בתהליך
                              {!("pool" in l) && <> · {l.meet} פגישות ב-14 יום{l.third ? ` (${l.third} שלישיות — עומדים לסיים)` : ""}</>}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {/* זהויות אנונימיות עם התקדמות (11.12) — למנהלת/בעלים, לא בתצוגת "כרכז/ת" */}
              {!data.viewingAs && (data.role === "manager" || data.role === "owner") && <AnonymousIdentities />}

              {/* הפניות לגורם חיצוני (15.12) — השולחן של מאיה; רכז/ת רואה את שלו/ה */}
              {!data.viewingAs && <ReferralsList />}

              {(() => {
                /*
                  ── כפילויות לבדיקה (נתי, 2.11) ─────────────────────────────────
                  האפליקציה מציגה וממליצה; מאיה והרכז/ת מחליטים; המחיקה במאנדיי.
                  "חלש" (אותו שם בלבד) מוצג בנפרד — שמות חוזרים אינם כפילות.
                */
                const groups = data.duplicates;
                if (!groups?.length) return null;
                const strong = groups.filter(g => g.level !== "weak").length;
                const LEVEL = { sure: ["כמעט ודאי", "#a33", "#fdecea"], check: ["לבדיקה", "#8a4d00", "#fff7ec"], weak: ["חלש — לעיון", "#6b6558", "#f1efe9"] } as const;
                const FIELD: [string, string][] = [["status", "סטטוס"], ["coord", "רכז/ת"], ["phone", "טלפון"], ["email", "מייל"],
                  ["mailed", "מייל פתיחה"], ["clicked", "לחיצה"], ["firstCall", "שיחה ראשונה"], ["webinars", "וובינרים"], ["channel", "ערוץ"]];
                return (
                  <div style={{ background: "#fff", border: "1px solid rgba(2,62,138,0.12)", borderRadius: 14, padding: "15px 17px" }}>
                    <button onClick={() => setShowDups(v => !v)}
                      style={{ all: "unset", cursor: "pointer", display: "flex", justifyContent: "space-between", width: "100%", alignItems: "baseline", gap: 10 }}>
                      <span style={{ fontSize: 15, fontWeight: 900, color: NAVY }}>🧬 כפילויות לבדיקה בלוח ({strong}{groups.length > strong ? ` · עוד ${groups.length - strong} לעיון` : ""})</span>
                      <span style={{ fontSize: 12.5, fontWeight: 800, color: NAVY }}>{showDups ? "סגירה ▲" : "פתיחה ▼"}</span>
                    </button>
                    <div style={{ fontSize: 12.5, color: "#8d867a", marginTop: 3 }}>
                      המלצה בלבד. אחרי שמבינים איפה הבעיה, מוחקים או מאחדים במאנדיי, והרשימה מתעדכנת מעצמה.
                    </div>
                    {showDups && (
                      <div style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 12 }}>
                        <style>{`.dup-row:hover, .dup-row:focus-visible { border-color: rgba(2,62,138,0.35) !important; box-shadow: 0 1px 6px rgba(2,62,138,0.08); outline: none; }`}</style>
                        {groups.map((g, gi) => {
                          const [lvl, fg, bg] = LEVEL[g.level];
                          const differs = (k: string) => new Set(g.rows.map(r => r.fields[k] ?? "")).size > 1;
                          return (
                            <div key={gi} style={{ border: "1px solid rgba(0,0,0,0.08)", borderRadius: 12, padding: "11px 13px" }}>
                              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                                <span style={{ fontSize: 11.5, fontWeight: 800, padding: "2px 9px", borderRadius: 999, background: bg, color: fg }}>{lvl}</span>
                                <span style={{ fontSize: 13, fontWeight: 700, color: "#3d3a33" }}>{g.reason}</span>
                              </div>
                              <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 9 }}>
                                {g.rows.map(r => {
                                  const keep = r.id === g.keep;
                                  return (
                                    /* כל המלבן הוא קישור לשורה במאנדיי (נתי, 2.11) — שם הבדיקה והמחיקה נעשות */
                                    <a key={r.id} href={`https://tech-career-team.monday.com/boards/18433888639/pulses/${r.id}`}
                                      target="_blank" rel="noopener noreferrer" className="dup-row"
                                      style={{ display: "block", textDecoration: "none", color: "inherit", cursor: "pointer",
                                        background: keep ? "rgba(15,122,82,0.06)" : "#faf9f6", borderRadius: 10, padding: "9px 11px", minWidth: 0,
                                        border: "1px solid transparent" }}>
                                      <div style={{ display: "flex", gap: 8, alignItems: "baseline", flexWrap: "wrap" }}>
                                        <span style={{ fontSize: 14, fontWeight: 800, color: NAVY }}>{r.name || "ללא שם"}</span>
                                        <span style={{ fontSize: 11.5, fontWeight: 700, color: NAVY, opacity: 0.7, marginInlineStart: "auto" }}>פתיחה במאנדיי ↗</span>
                                        {keep && <span style={{ fontSize: 11.5, fontWeight: 800, color: "#0f7a52" }}>✓ מומלץ להשאיר — {g.why.join(" · ")}</span>}
                                        {r.inApp && <span style={{ fontSize: 11.5, fontWeight: 800, padding: "1px 8px", borderRadius: 999, background: "rgba(15,122,82,.1)", color: "#0f7a52" }}>באפליקציה</span>}
                                        {r.updates > 0 && <span style={{ fontSize: 11.5, color: "#6b6558" }}>💬 {r.updates} עדכונים</span>}
                                      </div>
                                      <div style={{ display: "flex", gap: "4px 12px", flexWrap: "wrap", marginTop: 5, fontSize: 12.5, color: "#6b6558" }}>
                                        {FIELD.filter(([k]) => r.fields[k]).map(([k, label]) => (
                                          <span key={k} style={differs(k) ? { color: "#8a4d00", fontWeight: 800 } : undefined}>
                                            {label}: <span dir={k === "phone" || k === "email" ? "ltr" : undefined}>{r.fields[k]}</span>
                                          </span>
                                        ))}
                                      </div>
                                      {!keep && !!g.wouldLose[r.id]?.length && (
                                        <div style={{ marginTop: 6, fontSize: 12.5, color: "#a33", lineHeight: 1.6 }}>
                                          <b>לפני מחיקה, להעביר:</b> {g.wouldLose[r.id].join(" · ")}
                                        </div>
                                      )}
                                    </a>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/*
                ── המסע — סיכום (22.12) ──────────────────────────────────────────
                מחליף את "תקועים בנשלח קישור" (31.10) ואת "המסע שלהם" לפי סטטוס: שניהם
                נשענו על הסטטוס בלוח, ושתי מפות עם מספרים שונים באותו מסך הן מה שמבלבל.
                המקור עכשיו אחד — המסע שנבנה ממה שקרה (src/lib/myJourney.ts).
              */}
              {data.journey ? (() => {
                const j = data.journey!;
                const KEY: JourneyGroup[] = ["call", "reg", "m1", "taste", "m2", "domain", "m3", "inst", "doc"];
                const rows = KEY.map(g => ({ g, n: j.filter(p => p.group === g).length })).filter(x => x.n);
                return (
                  <div style={{ background: "#fff", border: "1px solid rgba(2,62,138,0.12)", borderRadius: 14, padding: "15px 17px" }}>
                    <div style={{ fontSize: 13.5, fontWeight: 900, color: NAVY, marginBottom: 2 }}>איפה נעצרו</div>
                    <div style={{ fontSize: 11.5, color: "#8d867a", marginBottom: 10 }}>ממה שקרה בפועל — לא מהסטטוס בלוח. לחיצה פותחת את הרשימה</div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                      {rows.map(({ g, n }) => (
                        <button key={g} onClick={() => { setTab("journey"); setBigFilter(`j:${g}`); }}
                          style={{ all: "unset", cursor: "pointer", display: "flex", alignItems: "center", gap: 10, padding: "5px 6px", borderRadius: 9 }}>
                          <span style={{ fontSize: 16, fontWeight: 900, color: NAVY, minWidth: 28, textAlign: "center" }}>{n}</span>
                          <span style={{ fontSize: 12.5, color: "#3d3a33", fontWeight: 700 }}>{GROUP_LABEL[g].title}</span>
                        </button>
                      ))}
                    </div>
                    <button onClick={() => { setTab("journey"); setBigFilter(null); }}
                      style={{ marginTop: 10, fontSize: 12.5, fontWeight: 800, padding: "6px 14px", borderRadius: 999, cursor: "pointer",
                        fontFamily: "'Heebo', sans-serif", background: NAVY, color: "#fff", border: "none" }}>
                      למפת המסע המלאה ←
                    </button>
                  </div>
                );
              })() : (
              <div style={{ background: "#fff", border: "1px solid rgba(2,62,138,0.12)", borderRadius: 14, padding: "15px 17px" }}>
                  <div style={{ fontSize: 13.5, fontWeight: 900, color: NAVY, marginBottom: 2 }}>המסע שלהם</div>
                  <div style={{ fontSize: 11.5, color: "#8d867a", marginBottom: 12 }}>כמה אנשים בכל תחנה — איפה הם נעצרים</div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
                    {funnel.map(f => (
                      <div key={f.label} style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <span style={{ fontSize: 12.5, color: "#5b5648", width: 118, flex: "0 0 auto" }}>{f.label}</span>
                        <span style={{ flex: 1, height: 9, background: "rgba(2,62,138,0.07)", borderRadius: 99, overflow: "hidden" }}>
                          <span style={{ display: "block", height: "100%", width: `${Math.round(f.n / peak * 100)}%`, background: NAVY, borderRadius: 99 }} />
                        </span>
                        <span style={{ fontSize: 13.5, fontWeight: 900, color: f.n ? NAVY : "#c4bfb4", width: 26, textAlign: "left", flex: "0 0 auto" }}>{f.n}</span>
                      </div>
                    ))}
                  </div>
                  <div style={{ fontSize: 11.5, color: "#8d867a", marginTop: 11, lineHeight: 1.6 }}>
                    שלוש התחנות הראשונות מגיעות מהלוח במאנדיי · &quot;נכנסו לאפליקציה&quot; מהאפליקציה עצמה.
                  </div>
                </div>
              )}
            </div>
          );
        })()}

        {!journeyFor && tab === "journey" && data?.journey && (() => {
          const allView = !data.viewingAs && (data.role === "manager" || data.role === "owner");
          const who = allView ? null : (data.staff?.find(c => c.id === data.viewingAs)?.name ?? null);
          const openable = new Set([...data.needsAttention, ...(data.quietList ?? [])].map(q => q.id));
          const me = getCoordinatorIdentity()?.name ?? null;
          const sel = bigFilter?.startsWith("j:") ? bigFilter.slice(2) as JourneyGroup : null;
          return (
            <MyJourney people={data.journey}
              title={allView ? "המסע של המשתתפים — כל הרכזים" : who ? `המסע של המשתתפים של ${who}` : "המסע של המשתתפים שלי"}
              showCoordinator={allView} openable={openable} onOpen={id => setJourneyFor(id)}
              waText={name => queueWaMessage(name, me)}
              selected={sel} onSelect={g => setBigFilter(g ? `j:${g}` : null)} />
          );
        })()}

        {!journeyFor && tab === "queue" && !!data?.unmatchedBookings?.length && (
          <div style={{ background: "#fff7ec", border: "1px solid #f5dcb8", borderRadius: 14, padding: "16px 18px", marginBottom: 14 }}>
            <div style={{ fontSize: 15, fontWeight: 900, color: "#8a4d00" }}>
              הזמנות שלא זוהו ({data.unmatchedBookings.length})
            </div>
            <div style={{ fontSize: 13, color: "#8a4d00", lineHeight: 1.6, marginTop: 4, marginBottom: 10 }}>
              מישהו קבע פגישה ביומן, אבל הטלפון שהוקלד לא תואם לאף משתתף באפליקציה.
              שווה לבדוק מי זה — ואם הוא באפליקציה, לשייך אותו בדף מנהל התוכנית.
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {data.unmatchedBookings.map(b => (
                <div key={b.id} style={{ background: "#fff", borderRadius: 10, padding: "10px 12px", fontSize: 13.5 }}>
                  <span style={{ fontWeight: 800, color: NAVY }}>{b.attendee_name || "ללא שם"}</span>
                  {b.attendee_phone && (
                    <span style={{ color: "#5b5648" }} dir="ltr"> · +{b.attendee_phone}</span>
                  )}
                  <div style={{ fontSize: 12.5, color: "#8d867a", marginTop: 2 }}>
                    {new Date(b.start_time).toLocaleString("he-IL", { weekday: "short", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" })}
                    {b.title ? ` · ${b.title.split(" between ")[0]}` : ""}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {!journeyFor && tab === "queue" && data && data.needsAttention.length === 0 && !loading && (
          <div style={{ background: "#eef8f3", border: "1px solid #cfe9dd", color: "#08694c", borderRadius: 14, padding: 22, textAlign: "center", fontSize: 15, fontWeight: 700 }}>
            אף אחד לא תקוע כרגע 🎉
          </div>
        )}

        {!journeyFor && tab === "queue" && data && data.needsAttention.length > 0 && (() => {
          const allView = !data.viewingAs && (data.role === "manager" || data.role === "owner");
          const coords = Array.from(new Set(data.needsAttention.map(p => p.coordinatorName ?? "")));
          const chip = (on: boolean) => ({ border: "none", cursor: "pointer", fontSize: 12.5, fontWeight: 800, borderRadius: 999, padding: "5px 12px",
            background: on ? NAVY : "rgba(2,62,138,0.07)", color: on ? "#fff" : NAVY, fontFamily: "'Heebo', sans-serif" });
          return (
            <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 12 }}>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                <span style={{ fontSize: 12, color: "rgba(0,0,0,0.45)", fontWeight: 700 }}>מיון:</span>
                {([["urgency", "דחיפות"], ["idle", "הכי הרבה ימים בלי כניסה"], ["stuck", "הכי הרבה ימים בלי התקדמות"]] as const).map(([k, l]) => (
                  <button key={k} onClick={() => setQueueSort(k)} style={chip(queueSort === k)}>{l}</button>
                ))}
              </div>
              {allView && coords.length > 1 && (
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                  <span style={{ fontSize: 12, color: "rgba(0,0,0,0.45)", fontWeight: 700 }}>אצל מי:</span>
                  <button onClick={() => setQueueCoord(null)} style={chip(queueCoord === null)}>כולם ({data.needsAttention.length})</button>
                  {coords.map(c => (
                    <button key={c || "none"} onClick={() => setQueueCoord(c)} style={chip(queueCoord === c)}>
                      {c ? c.split(" ")[0] : "ללא רכז/ת"} ({data.needsAttention.filter(p => (p.coordinatorName ?? "") === c).length})
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })()}

        {!journeyFor && tab === "queue" && data && (() => {
          const t = (x: string | null) => x ? new Date(x).getTime() : 0;
          const list = data.needsAttention.filter(p => queueCoord === null || (p.coordinatorName ?? "") === queueCoord);
          return queueSort === "idle" ? [...list].sort((a, b) => t(a.lastActive) - t(b.lastActive))
            : queueSort === "stuck" ? [...list].sort((a, b) => t(a.lastAction) - t(b.lastAction))
            : list;
        })().map(p => {
          const sev = SEV_META[p.signals[0]?.severity ?? 3];
          const isOpen = open === p.id;
          const grouped = groupSignals(p.signals);
          return (
            <div key={p.id} style={{ background: "#fff", borderRadius: 14, border: `1px solid ${sev.color}33`, marginBottom: 10, overflow: "hidden" }}>
              <button onClick={() => setOpen(isOpen ? null : p.id)}
                style={{ width: "100%", textAlign: "right", border: "none", background: "none", cursor: "pointer", padding: "14px 16px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                  <span style={{ fontSize: 11, fontWeight: 800, padding: "3px 10px", borderRadius: 99, background: sev.bg, color: sev.color }}>{sev.label}</span>
                  <span style={{ fontSize: 15.5, fontWeight: 800, color: "#1c1a16" }}>
                    {p.name}
                    {/* מזהה קצר (16.9) — בלי זה שני "מועמד/ת ללא שם" ברצף נראים כמו כפילות תצוגה */}
                    {p.anonymous && <span style={{ fontWeight: 700, color: "rgba(0,0,0,0.3)" }}> #{p.id.slice(-4)}</span>}
                  </span>
                  {p.anonymous && <span style={{ fontSize: 10.5, color: "rgba(0,0,0,0.35)" }}>עוד לא השלים/ה שאלון</span>}
                  {/* של מי — רק אצל מי שרואה את כולם; "ללא רכז/ת" בכתום (23.11) */}
                  {!data.viewingAs && (data.role === "manager" || data.role === "owner") && (
                    <span style={{ fontSize: 11.5, fontWeight: 800, padding: "2px 8px", borderRadius: 999,
                      background: p.coordinatorName ? "rgba(2,62,138,0.07)" : "#fff7ec", color: p.coordinatorName ? NAVY : "#b45309" }}>
                      {p.coordinatorName ? `רכז/ת: ${p.coordinatorName.split(" ")[0]}` : "ללא רכז/ת"}
                    </span>
                  )}
                  <span style={{ fontSize: 11.5, color: "rgba(0,0,0,0.4)" }}>
                    שלב {p.stage}{p.region ? ` · ${p.region}` : ""}{p.domain ? ` · ${p.domain}` : ""}
                    {` · נכנס/ה ${ago(p.lastActive)}`}
                  </span>
                </div>
                <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 4 }}>
                  {grouped.map((g, i) => (
                    <div key={i} style={{ fontSize: 13, lineHeight: 1.5, color: "rgba(0,0,0,0.7)" }}>
                      {g.severity === 1 ? "🔴" : g.severity === 2 ? "🟠" : "🔵"} {g.text}
                    </div>
                  ))}
                </div>
              </button>

              {/*
                הפעולה (נתי, 14.12): הכרטיס אמר מה קרה ולא מה עושים. וואטסאפ עם נוסח
                מוכן (פותח צ'אט, לא שולח), חיוג, ו"לפרטים" כדי שיהיה ברור שהכרטיס נפתח.
                מחוץ ל-<button> של הכרטיס — כפתור בתוך כפתור אינו HTML תקין. בלי "טיפלתי" (לא הוחלט).
              */}
              {(() => {
                const wa = waPhone(p.phone);
                const me = getCoordinatorIdentity()?.name ?? null;
                const act: React.CSSProperties = { fontSize: 12, fontWeight: 800, padding: "5px 11px", borderRadius: 999, textDecoration: "none",
                  display: "inline-flex", alignItems: "center", gap: 5, fontFamily: "'Heebo', sans-serif", cursor: "pointer", border: "none" };
                return (
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", padding: "0 16px 12px" }}>
                    {wa ? (
                      <a href={`https://wa.me/${wa}?text=${encodeURIComponent(queueWaMessage(p.name, me))}`} target="_blank" rel="noopener noreferrer"
                        style={{ ...act, background: "#25d366", color: "#fff" }}>וואטסאפ</a>
                    ) : (
                      <span style={{ ...act, background: "#fff7ec", color: "#8a4d00", cursor: "default" }}>אין טלפון</span>
                    )}
                    {wa && <a href={`tel:0${wa.slice(3)}`} style={{ ...act, background: "#fff", color: NAVY, border: "1px solid rgba(2,62,138,0.18)" }}>📞 חיוג</a>}
                    <button onClick={() => setJourneyFor(p.id)} style={{ ...act, background: "rgba(2,62,138,0.06)", color: NAVY, marginInlineStart: "auto" }}>
                      לפרטים ←
                    </button>
                  </div>
                );
              })()}

              {isOpen && (
                <div style={{ borderTop: "1px solid rgba(0,0,0,0.06)", padding: "12px 16px", background: "#fcfbf9" }}>
                  <div style={{ display: "flex", gap: 18, flexWrap: "wrap", marginBottom: 12, fontSize: 12 }}>
                    <span style={{ color: "rgba(0,0,0,0.5)" }}>
                      נכנס/ה: <b style={{ color: "#1c1a16" }}>{ago(p.lastActive)}</b>
                    </span>
                    <span style={{ color: "rgba(0,0,0,0.5)" }}>
                      התקדם/ה: <b style={{ color: "#1c1a16" }}>{ago(p.lastAction)}</b>
                    </span>
                  </div>

                  <button onClick={(e) => { e.stopPropagation(); setJourneyFor(p.id); }}
                    style={{ border: "none", background: "rgba(2,62,138,0.06)", color: NAVY, fontWeight: 800, fontSize: 12.5, borderRadius: 10, padding: "7px 14px", cursor: "pointer", marginBottom: 10, fontFamily: "'Heebo', sans-serif" }}>
                    🗺 למפת המסע המלאה ←
                  </button>

                  <Checklist items={p.checklist ?? []} />

                  {/* בקצרה — מה שקוראים אם קוראים רק שורה אחת */}
                  {summarize(p).map((line, i) => (
                    <div key={i} style={{ fontSize: 13, fontWeight: 700, color: "#1c1a16", lineHeight: 1.7 }}>· {line}</div>
                  ))}

                  {p.ranked.length > 0 && (
                    <div style={{ fontSize: 12.5, color: "rgba(0,0,0,0.6)", marginTop: 6, lineHeight: 1.7 }}>
                      דירג/ה: {p.ranked.map(dom).join(" › ")}
                      {p.domain ? ` · בחר/ה בסוף: ${dom(p.domain)}` : ""}
                    </div>
                  )}

                  <div style={{ fontSize: 11, fontWeight: 800, color: "rgba(0,0,0,0.4)", margin: "14px 0 8px" }}>
                    הביקורים — מהאחרון לראשון, ובתוך כל ביקור לפי הסדר שקרה
                  </div>
                  {p.timeline.length === 0 && <div style={{ fontSize: 12.5, color: "rgba(0,0,0,0.4)" }}>אין עדיין אירועים</div>}

                  {sessions(p.timeline).map((visit, vi) => {
                    const end = new Date(visit[0].at);
                    const start = new Date(visit[visit.length - 1].at);
                    const took = +end - +start;
                    return (
                      <div key={vi} style={{ marginTop: vi ? 12 : 0, borderRight: `2px solid ${vi === 0 ? ORANGE : "rgba(0,0,0,0.08)"}`, paddingRight: 10 }}>
                        <div style={{ fontSize: 11.5, fontWeight: 800, color: NAVY, opacity: 0.7 }}>
                          {start.toLocaleDateString("he-IL", { weekday: "long", day: "numeric", month: "numeric" })}
                          {" · "}
                          <span style={{ direction: "ltr", display: "inline-block" }}>
                            {start.toLocaleTimeString("he-IL", { hour: "2-digit", minute: "2-digit" })}
                          </span>
                          {took > 60000 ? ` · ${minutes(took)}` : ""}
                        </div>
                        {compact(visit).reverse().map((e, i) => (
                          <div key={i} style={{ display: "flex", gap: 10, padding: "3px 0", fontSize: 12.5, color: "rgba(0,0,0,0.72)", lineHeight: 1.6 }}>
                            <span style={{ color: "rgba(0,0,0,0.28)", flexShrink: 0, direction: "ltr", minWidth: 36 }}>
                              {new Date(e.at).toLocaleTimeString("he-IL", { hour: "2-digit", minute: "2-digit" })}
                            </span>
                            <span>{describe(e)}</span>
                          </div>
                        ))}
                      </div>
                    );
                  })}

                  <div style={{ marginTop: 12, fontSize: 11.5, color: "rgba(0,0,0,0.4)", lineHeight: 1.6 }}>
                    רצף צעדים באותה סימולציה מכווץ לשורה אחת. משך ביקור הוא הערכת חסר —
                    אין דרך לדעת כמה זמן הוא קרא אחרי הפעולה האחרונה.
                    <br />
                    טלפון יופיע כאן כשיהיה שדה טלפון — עד אז הזיהוי דרך השם והשלב.
                  </div>
                </div>
              )}
            </div>
          );
        })}


        {/*
          ── הפגישות שלי (4.10) ──────────────────────────────────────────
          היומן של הרכזת מלא, ומסך הניהול הראה רק את החריגים. כאן היא רואה
          מי קבע איתה ומתי — עתיד קודם, כי זה מה שהיא צריכה לפני מחר.
          "לא באפליקציה" הוא סיגנל אמיתי: קבע פגישה ולא נרשם, או נרשם בלי
          טלפון — ובשני המקרים אי אפשר להתאים והיא צריכה לדעת.
        */}
        {!journeyFor && tab === "meetings" && data && (() => {
          /* מסך "כל הרכזות" של מנהלת/בעלים — שם לכל פגישה וסינון לפי רכז/ת (2.11) */
          const allView = !data.viewingAs && (data.role === "manager" || data.role === "owner");
          const everyone = data.myBookings ?? [];
          const coordKey = (b: (typeof everyone)[number]) => b.coordinatorName ? b.coordinatorName.split(" ")[0] : "?";
          const coordCounts = new Map<string, number>();
          for (const b of everyone) if (b.trigger !== "BOOKING_CANCELLED") coordCounts.set(coordKey(b), (coordCounts.get(coordKey(b)) ?? 0) + 1);
          const all = allView && meetCoord ? everyone.filter(b => coordKey(b) === meetCoord) : everyone;
          const now = Date.now();
          const upcoming = all.filter(b => !meetingOver(b.start_time, now) && b.trigger !== "BOOKING_CANCELLED")
            .sort((a, b) => +new Date(a.start_time) - +new Date(b.start_time));
          /*
            פגישות שקדמו לתוכנית (אוגוסט) — סבב השיחות עם בוגרי הקורס.
            נשמרות ומוצגות, אבל **בקבוצה משלהן ובלי סימון תוצאה**: הן אינן
            חלק מהמסע, ו-15 שורות "ממתינות לסימון" שאיש לא יסמן הופכות את
            המונה לרעש שמלמדים להתעלם ממנו. ראה PROGRAM_START ב-meetings.ts.
          */
          const pastAll = all.filter(b => meetingOver(b.start_time, now) || b.trigger === "BOOKING_CANCELLED");
          const pre = pastAll.filter(b => isPreProgram(b.start_time));
          const past = pastAll.filter(b => !isPreProgram(b.start_time));

          const Row = (b: NonNullable<typeof data.myBookings>[number]) => {
            const cancelled = b.trigger === "BOOKING_CANCELLED";
            const when = new Date(b.start_time);
            return (
              <div key={b.id} style={{
                background: "#fff", borderRadius: 12, padding: "11px 13px",
                border: "1px solid rgba(2,62,138,0.1)", opacity: cancelled ? 0.5 : 1,
              }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "baseline", flexWrap: "wrap" }}>
                  <span style={{ fontSize: 14.5, fontWeight: 800, color: NAVY, textDecoration: cancelled ? "line-through" : "none" }}>
                    {b.ctx?.canonical || b.attendee_name || "ללא שם"}
                    {/* השם בלוח הוא הקנוני; מה שהוקלד ב-Cal — לידו, כדי שיהיה ברור שזה אותו אדם */}
                    {b.ctx?.canonical && b.attendee_name && b.ctx.canonical.trim() !== b.attendee_name.trim() && (
                      <span style={{ fontSize: 12, fontWeight: 600, color: "#8d867a", marginInlineStart: 6 }}>
                        (בהזמנה: {b.attendee_name})
                      </span>
                    )}
                  </span>
                  <span style={{ fontSize: 12.5, color: "#6b6558", fontWeight: 700 }}>
                    {when.toLocaleString("he-IL", { weekday: "short", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" })}
                  </span>
                </div>
                <div style={{ fontSize: 12.5, color: "#8d867a", marginTop: 3, lineHeight: 1.55, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                  {/*
                    אצל מי (נתי, 2.11) — רק כשרואים את כולם; ברכז/ת אחד/ת זה ידוע.
                    "לא זוהה" = יומן שלא מחובר לאף אחד בסגל — שווה בדיקה.
                  */}
                  {allView && (
                    <span style={{ fontSize: 11.5, fontWeight: 800, padding: "2px 9px", borderRadius: 999,
                      background: b.coordinatorName ? "rgba(2,62,138,0.08)" : "#fff7ec",
                      color: b.coordinatorName ? NAVY : "#8a4d00" }}>
                      {b.coordinatorName ? `אצל ${b.coordinatorName.split(" ")[0]}` : "⚠️ יומן לא מזוהה"}
                    </span>
                  )}
                  <span>{b.title ? b.title.split(/ between | בין /)[0] : "—"}</span>
                </div>
                {/*
                  ההקשר שהרכז/ת צריכ/ה לפני השיחה (29.10). "כבר נפגשתם" גובר על
                  "ניסיון שני": מי שכבר נפגש/ה ונכנס/ה ליומן של פגישה 1 כנראה
                  התכוון/ה לפגישה הבאה — ואת זה צריך לתקן, לא רק לדעת.
                */}
                {!cancelled && b.ctx && (b.ctx.metOn || b.ctx.attempt > 1) && (
                  <div style={{
                    marginTop: 6, fontSize: 12, fontWeight: 800, padding: "4px 10px", borderRadius: 8,
                    display: "inline-block",
                    background: b.ctx.metOn ? "#fff7ec" : "rgba(2,62,138,0.07)",
                    color: b.ctx.metOn ? "#8a4d00" : NAVY,
                  }}>
                    {b.ctx.metOn
                      ? `⚠️ כבר נפגשתם ב-${new Date(b.ctx.metOn).toLocaleDateString("he-IL", { day: "numeric", month: "numeric" })} — אולי התכוון/ה לפגישה הבאה?`
                      : `ניסיון ${b.ctx.attempt} לפגישה 1${b.ctx.prevNoShow ? " · בקודם לא הגיע/ה" : ""}`}
                  </div>
                )}
                <div style={{ display: "flex", gap: 7, marginTop: 7, flexWrap: "wrap", alignItems: "center" }}>
                  {/*
                    ⚠️ **זה אינו כפתור "שליחת הקישור"** (נתי, 5.10). ההודעה הראשונה —
                    זו עם האפליקציה והיומן — יושבת **רק במאנדיי**, כי שתי דרכים
                    לשלוח אותה הן שתי דרכים לשכוח אם כבר שלחת. כאן הרגע אחר:
                    האדם כבר קבע, ומה שצריך הוא תזכורת מועד. התווית אומרת את זה
                    במפורש — שני כפתורים ירוקים שכתוב עליהם "וואטסאפ" בשני
                    מקומות הם בדיוק הבלבול שנתפס בצילום המסך.
                  */}
                  {b.attendee_phone && (
                    <a href={`https://wa.me/${b.attendee_phone}${cancelled ? "" : `?text=${encodeURIComponent(reminderText(b))}`}`}
                      target="_blank" rel="noopener noreferrer"
                      style={{ fontSize: 12, fontWeight: 800, padding: "3px 10px", borderRadius: 999, background: "#25d366", color: "#fff", textDecoration: "none" }}>
                      {cancelled ? "פתיחת צ׳אט" : "תזכורת פגישה"}
                    </a>
                  )}
                  {b.attendee_phone && (
                    <span dir="ltr" style={{ fontSize: 12, color: "#6b6558" }}>+{b.attendee_phone}</span>
                  )}
                  {cancelled ? (
                    <span style={{ fontSize: 11.5, fontWeight: 800, padding: "3px 9px", borderRadius: 999, background: "#fdecea", color: "#a33" }}>בוטלה</span>
                  ) : b.candidate_id ? (
                    <span style={{ fontSize: 11.5, fontWeight: 800, padding: "3px 9px", borderRadius: 999, background: "rgba(15,122,82,.1)", color: "#0f7a52" }}>באפליקציה ✓</span>
                  ) : (
                    <span style={{ fontSize: 11.5, fontWeight: 800, padding: "3px 9px", borderRadius: 999, background: "#fff7ec", color: "#8a4d00" }}>לא באפליקציה</span>
                  )}
                </div>

                {/*
                  מה שרק היא יודעת: האם זה קרה. ביטול ושינוי תאריך נשארים
                  ב-Cal — ה-webhook קולט אותם, ומקור אמת שני על אותו תאריך
                  הוא בדיוק מה שיוצא מסנכרון.
                */}
                {!cancelled && (
                  <div style={{ display: "flex", gap: 6, marginTop: 9, alignItems: "center", flexWrap: "wrap" }}>
                    {([["happened", "התקיימה ✓"], ["no_show", "לא הגיע/ה"]] as const).map(([v, label]) => {
                      const on = b.outcome === v;
                      return (
                        <button key={v}
                          disabled={savingOutcome === b.id}
                          onClick={() => setOutcome(b.id, on ? null : v)}
                          style={{
                            fontSize: 12, fontWeight: 800, padding: "5px 12px", borderRadius: 999,
                            cursor: "pointer", fontFamily: "'Heebo', sans-serif",
                            background: on ? (v === "happened" ? "#0f7a52" : "#b45309") : "#fff",
                            color: on ? "#fff" : "#6b6558",
                            border: `1px solid ${on ? "transparent" : "rgba(0,0,0,0.14)"}`,
                            opacity: savingOutcome === b.id ? 0.5 : 1,
                          }}>
                          {label}
                        </button>
                      );
                    })}
                    {b.outcome && (
                      <span style={{ fontSize: 11.5, color: "#8d867a" }}>
                        לחיצה שנייה מבטלת את הסימון
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          };

          /*
            פגישה שעברה בלי סימון היא מועמד שתקוע בסטטוס של היום שבו קבע.
            אחרי חודשיים "בתהליך פעיל" כבר לא אומר כלום, ולכן המונה כאן —
            לא כדי לנדנד, אלא כי בלי הסימון אי אפשר להבדיל בין מי שנפגש
            והתקדם למי שנפגש ונעלם.
          */
          const unmarkedList = past.filter(b => b.trigger !== "BOOKING_CANCELLED" && !b.outcome);
          const unmarked = unmarkedList.length;
          /*
            סינון "רק מה שמחכה לסימון" (נתי, 29.10). בלעדיו היה צריך לגלול
            ולחפש — וגרוע מזה: הרשימה מציגה רק את 30 האחרונות, אז פגישה ישנה
            שלא סומנה **נספרה במונה ולא הופיעה בשום מקום**. במצב הסינון אין
            תקרה, והסדר מהוותיקה — היא זו שהכי קרוב שתישכח.
          */
          const onlyUnmarked = bigFilter === "unmarked";
          const pastShown = onlyUnmarked
            ? [...unmarkedList].sort((a, b) => +new Date(a.start_time) - +new Date(b.start_time))
            : [...past].sort((a, b) => +new Date(b.start_time) - +new Date(a.start_time)).slice(0, 30);

          return (
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              {allView && coordCounts.size > 1 && (
                <div style={{ display: "flex", gap: 7, alignItems: "center", flexWrap: "wrap" }}>
                  <span style={{ fontSize: 12.5, fontWeight: 800, color: "#6b6558" }}>אצל:</span>
                  {[[null, "כולם", everyone.filter(b => b.trigger !== "BOOKING_CANCELLED").length] as const,
                    ...[...coordCounts].sort((a, b) => b[1] - a[1]).map(([k, n]) => [k, k === "?" ? "⚠️ לא מזוהה" : k, n] as const)]
                    .map(([k, label, n]) => {
                      const on = meetCoord === k;
                      return (
                        <button key={String(k)} onClick={() => setMeetCoord(k)}
                          style={{
                            fontSize: 12.5, fontWeight: 800, padding: "5px 12px", borderRadius: 999,
                            cursor: "pointer", fontFamily: "'Heebo', sans-serif",
                            background: on ? NAVY : "#fff", color: on ? "#fff" : "#4a463e",
                            border: `1px solid ${on ? NAVY : "rgba(0,0,0,0.12)"}`,
                          }}>
                          {label} ({n})
                        </button>
                      );
                    })}
                </div>
              )}
              {unmarked > 0 && !onlyUnmarked && (
                <div onClick={() => setBigFilter("unmarked")} role="button" style={{
                  cursor: "pointer",
                  background: "#fff7ec", border: "1px solid rgba(180,83,9,0.22)",
                  borderRadius: 12, padding: "10px 13px", fontSize: 13.5, lineHeight: 1.6, color: "#8a4d00",
                }}>
                  <b>{unmarked} פגישות שעברו וטרם סומנו.</b> שתי לחיצות לכל אחת —
                  התקיימה או לא הגיע/ה — ומי שנפגש ונעלם מפסיק להיראות כמו מי שנפגש אתמול.
                  <span style={{ fontWeight: 900, marginInlineStart: 6 }}>להציג רק אותן ←</span>
                </div>
              )}
              <MondayCard />
              <div>
                <div style={{ fontSize: 13, fontWeight: 900, color: NAVY, marginBottom: 8 }}>
                  הקרובות ({upcoming.length})
                </div>
                {upcoming.length ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>{upcoming.map(Row)}</div>
                ) : (
                  <div style={{ fontSize: 13.5, color: "#8d867a" }}>אין פגישות עתידיות ביומן.</div>
                )}
              </div>

              {past.length > 0 && (
                <div>
                  <div style={{ display: "flex", gap: 7, alignItems: "center", marginBottom: 8, flexWrap: "wrap" }}>
                    {([[false, `שהיו (${past.length})`], [true, `ממתינות לסימון (${unmarked})`]] as const).map(([v, label]) => {
                      const on = onlyUnmarked === v;
                      return (
                        <button key={String(v)} onClick={() => setBigFilter(v ? "unmarked" : null)}
                          style={{
                            fontSize: 12.5, fontWeight: 800, padding: "5px 12px", borderRadius: 999,
                            cursor: "pointer", fontFamily: "'Heebo', sans-serif",
                            background: on ? (v ? "#b45309" : NAVY) : "#fff", color: on ? "#fff" : "#4a463e",
                            border: `1px solid ${on ? "transparent" : "rgba(0,0,0,0.12)"}`,
                          }}>
                          {label}
                        </button>
                      );
                    })}
                  </div>
                  {onlyUnmarked && !unmarked ? (
                    <div style={{ fontSize: 13.5, color: "#0f7a52", fontWeight: 700 }}>הכל מסומן ✓</div>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>{pastShown.map(Row)}</div>
                  )}
                  {!onlyUnmarked && past.length > 30 && (
                    <div style={{ fontSize: 12, color: "#8d867a", marginTop: 6 }}>מוצגות 30 האחרונות.</div>
                  )}
                </div>
              )}

              {pre.length > 0 && (
                <div>
                  <button onClick={() => setShowPre(v => !v)}
                    style={{ background: "none", border: "none", padding: 0, cursor: "pointer",
                      fontSize: 13, fontWeight: 900, color: "#8d867a", marginBottom: 8, textAlign: "right" }}>
                    {showPre ? "▾" : "▸"} לפני התוכנית ({pre.length})
                  </button>
                  <div style={{ fontSize: 12, color: "#8d867a", lineHeight: 1.6, marginBottom: 8 }}>
                    סבב השיחות עם בוגרי הקורס, לפני שהתוכנית התחילה — אין מה לסמן בהן.
                  </div>
                  {showPre && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 8, opacity: 0.75 }}>
                      {pre.sort((a, b) => +new Date(b.start_time) - +new Date(a.start_time)).map(Row)}
                    </div>
                  )}
                </div>
              )}

              <div style={{ fontSize: 12, color: "#8d867a", lineHeight: 1.6 }}>
                מגיע מ-Cal.com דרך ה-webhook. &quot;לא באפליקציה&quot; = הטלפון שהוקלד בהזמנה
                לא תואם לאף משתתף — או שהוא לא נרשם, או שנרשם בלי טלפון.
              </div>
            </div>
          );
        })()}

        {/*
          ── הרשימה מהלוח ────────────────────────────────────────────────────
          עד 5.10 הרשימה נבנתה מ-candidates, כלומר **רק ממי שנכנס לאפליקציה**.
          אף אחד מה-44 לא נכנס, ולכן הטאב היה ריק לגמרי בזמן שלרכזת 21 אנשים
          בליווי. עכשיו הבעלות היא של הלוח, והאפליקציה מעשירה — ומי שכבר נכנס
          מקבל את מפת המסע המלאה שלו בלחיצה (זה נשאר כפי שהיה).
        */}
        {!journeyFor && tab === "all" && data?.board && (() => {
          const rows = bigFilter === "hot"
            ? data.board!.filter(r => r.status === "לפני שיחה ראשונה" && parseWebinarColumn(r.webinars).length)
            : bigFilter?.startsWith("web:")
            ? data.board!.filter(r => parseWebinarColumn(r.webinars).some(w => w.label === bigFilter.slice(4)))
            : bigFilter === "before"
            ? data.board!.filter(r => r.status === "לפני שיחה ראשונה")
            : bigFilter === "unknown"
            ? data.board!.filter(r => !r.source || r.source === "לא ידוע עדיין")
            : bigFilter === "stuck"
            ? data.board!.filter(r => r.status === "נשלח קישור" && !r.coordinator)
            : bigFilter?.startsWith("ls_")
            ? data.board!.filter(r => r.linkSent && `ls_${r.linkSent.stage}` === bigFilter
                && (r.linkSent.days === null || r.linkSent.days >= STUCK_SHOW_DAYS))
            : data.board!;
          const byApp = new Map((data.quietList ?? []).concat(data.needsAttention)
            .map(p => [(p.phone ?? "").replace(/\D/g, ""), p]));
          /*
            ── סדר התצוגה (נתי, 8.10) ────────────────────────────────────────
            **מי שכבר באפליקציה קודם לכל השאר** — הוא היחיד שיש לו מפת מסע
            להסתכל עליה, וזה מה שהרכזת באה לראות. אחריו לפי התקדמות בסטטוס,
            ובתוך כל קבוצה לפי א״ב.
          */
          const order = ["נרשמ/ה ללימודים", "סיימ/ה תהליך", "בתהליך פעיל", "נשלח קישור", "לפני שיחה ראשונה", "לא מעוניין/ת"];
          const rank = (st: string) => { const i = order.indexOf(st); return i < 0 ? order.length : i; };
          const q = search.trim().toLowerCase();
          /* matchesPerson ולא includes ידני — הגרסה הקודמת החזירה את כל הרשימה לכל חיפוש שם (1.12) */
          const filtered = !q ? rows : rows.filter(r => matchesPerson(q, { name: r.name, phone: r.phone, email: r.email }));
          const sorted = [...filtered].sort((a, b) =>
            /* ליד חם בראש "לפני שיחה ראשונה" (2.11) */
            (bigFilter === "before" ? Number(!!parseWebinarColumn(b.webinars).length) - Number(!!parseWebinarColumn(a.webinars).length) : 0) ||
            (bigFilter?.startsWith("ls_") ? (b.linkSent?.days ?? 999) - (a.linkSent?.days ?? 999) : 0) ||
            Number(b.inApp) - Number(a.inApp) ||
            rank(a.status) - rank(b.status) ||
            a.name.localeCompare(b.name, "he"));
          return (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder={`חיפוש בין ${rows.length} משתתפים — שם, טלפון או מייל`}
                style={{
                  width: "100%", padding: "10px 14px", borderRadius: 12, fontSize: 13.5,
                  border: "1px solid rgba(2,62,138,0.16)", background: "#fff",
                  fontFamily: "'Heebo', sans-serif", color: "#1c1a16", outline: "none",
                }}
              />
              {q && (
                <div style={{ fontSize: 12.5, color: "#8d867a" }}>
                  {sorted.length ? `${sorted.length} תוצאות` : "לא נמצא אף אחד — אולי השם כתוב אחרת בלוח"}
                </div>
              )}
              {bigFilter && (
                <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "flex-start", flexWrap: "wrap" }}>
                  <div style={{ minWidth: 0 }}>
                    <h2 style={{ margin: 0, fontSize: 19, fontWeight: 900, color: NAVY, fontFamily: "'Heebo', sans-serif" }}>
                      {filterLabel(bigFilter).title} ({rows.length})
                    </h2>
                    <div style={{ fontSize: 12.5, color: "#8d867a", marginTop: 2 }}>{filterLabel(bigFilter).hint}</div>
                  </div>
                  <button onClick={() => setBigFilter(null)}
                    style={{ fontSize: 12, fontWeight: 800, color: NAVY, background: "rgba(2,62,138,0.07)",
                      border: "none", borderRadius: 999, padding: "5px 12px", cursor: "pointer", fontFamily: "'Heebo', sans-serif" }}>
                    ✕ הצג את כולם
                  </button>
                </div>
              )}
              {sorted.map(r => {
                const linked = r.phone ? byApp.get(r.phone) : undefined;
                return (
                  <div key={r.id} style={{ background: "#fff", borderRadius: 12, padding: "11px 14px",
                    border: "1px solid rgba(2,62,138,0.1)", display: "flex", flexDirection: "column", gap: 5 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "baseline", flexWrap: "wrap" }}>
                      <span style={{ fontSize: 14.5, fontWeight: 800, color: NAVY }}>{r.name}</span>
                      <span style={{ fontSize: 11.5, fontWeight: 800, padding: "3px 9px", borderRadius: 999,
                        background: r.status === "בתהליך פעיל" ? "rgba(15,122,82,.1)" : "rgba(2,62,138,0.07)",
                        color: r.status === "בתהליך פעיל" ? "#0f7a52" : NAVY }}>{r.status || "ללא סטטוס"}</span>
                    </div>
                    {r.linkSent && (r.linkSent.days === null || r.linkSent.days >= STUCK_SHOW_DAYS) && (
                      <div style={{ fontSize: 12, fontWeight: 700, display: "flex", gap: 8, flexWrap: "wrap",
                        color: (r.linkSent.days ?? 0) >= STUCK_ORANGE_DAYS ? "#b45309" : "#6b6558" }}>
                        <span>
                          {r.linkSent.days === null ? "ב״נשלח קישור״ — לא ידוע ממתי" : `${r.linkSent.days} ימים ב״נשלח קישור״`}
                          {" · "}{r.linkSent.stage === "registered" ? "נרשם/ה ולא קבע/ה" : r.linkSent.stage === "arrived" ? "הגיע/ה לאפליקציה ולא נרשם/ה" : r.linkSent.stage === "clicked" ? "לחיצה בלבד, בלי עדות להגעה" : "לא לחץ/ה על הקישור"}
                        </span>
                        {/* איפה בהרשמה עצר/ה — מאירועי ההרשמה (31.10) */}
                        {r.linkSent.where && <span style={{ color: "#8a4d00" }}>{r.linkSent.where}</span>}
                        {r.linkSent.stage === "noclick" && (
                          <span style={{ color: r.linkSent.mailFail ? "#a33" : "#8d867a" }}>
                            {r.linkSent.mailFail ? `⚠️ מייל הפתיחה לא יצא: ${r.linkSent.mailFail}` : r.mailedAt ? "מייל הפתיחה יצא" : "מייל הפתיחה לא יצא"}
                          </span>
                        )}
                      </div>
                    )}
                    <div style={{ fontSize: 12, color: "#8d867a", display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                      {/* אצל מי — במסך "כל הרכזות"; "ללא רכז/ת" בכתום, כי אף אחד לא יתקשר (4.11) */}
                      {!data.viewingAs && (data.role === "manager" || data.role === "owner") && (
                        <span style={{ fontSize: 11.5, fontWeight: 800, padding: "2px 8px", borderRadius: 999,
                          background: r.coordinator ? "rgba(2,62,138,0.07)" : "#fff7ec", color: r.coordinator ? NAVY : "#b45309" }}>
                          {r.coordinator ? `רכז/ת: ${r.coordinator.split(" ")[0]}` : "ללא רכז/ת"}
                        </span>
                      )}
                      {r.phone && <span dir="ltr">+{r.phone}</span>}
                      {parseWebinarColumn(r.webinars).map(w => (
                        <span key={w.label} style={{ fontSize: 11.5, fontWeight: 800, padding: "2px 8px", borderRadius: 999,
                          background: r.status === "לפני שיחה ראשונה" ? "#fff1e6" : "rgba(2,62,138,0.07)",
                          color: r.status === "לפני שיחה ראשונה" ? "#b45309" : NAVY }}>
                          {r.status === "לפני שיחה ראשונה" ? "🔥 " : "🎥 "}{w.topic}{w.day ? ` · ${w.day}` : ""}
                        </span>
                      ))}
                      {r.source && <span>· {r.source}</span>}
                      {r.track === "בוגרים — תואר בלבד" && <span style={{ color: "#0369a1", fontWeight: 700 }}>· בוגר/ת</span>}
                      {r.nextMeeting && (
                        <span style={{ color: "#0f7a52", fontWeight: 700 }}>
                          · פגישה {new Date(r.nextMeeting).toLocaleString("he-IL", { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" })}
                        </span>
                      )}
                      {r.inApp
                        ? <span style={{ color: "#0f7a52", fontWeight: 700 }}>· באפליקציה ✓</span>
                        : <span style={{ color: "#8a4d00" }}>· עוד לא נכנס/ה לאפליקציה</span>}
                    </div>
                    {/*
                      ── איפה בתהליך (נתי, 4.11) ──────────────────────────────────
                      באפליקציה: השלב, אבני הדרך שעבר/ה (נקודות), והצעד הבא — מאותו
                      צ'קליסט שבמפת המסע. לפני האפליקציה: מהסטטוס בלוח, במילים.
                    */}
                    {(() => {
                      if (!linked) return (
                        <div style={{ fontSize: 12.5, color: /נעלם/.test(preAppPosition(r.status, r.linkSent?.stage, r.firstCall)) ? "#8a4d00" : "#6b6558" }}>📍 לפני האפליקציה · {preAppPosition(r.status, r.linkSent?.stage, r.firstCall)}</div>
                      );
                      const done = linked.checklist.filter(c => c.done).length;
                      const next = linked.checklist.find(c => !c.done)?.label;
                      return (
                        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 12.5, color: "#3d3a33" }}>
                          <span style={{ fontWeight: 800 }}>📍 שלב {linked.stage} · {JOURNEY[linked.stage - 1]?.candidate ?? ""}</span>
                          <span aria-label={`${done} מתוך ${linked.checklist.length} אבני דרך`} style={{ display: "inline-flex", gap: 3 }}>
                            {linked.checklist.map((c, i) => (
                              <span key={i} title={c.label} style={{ width: 8, height: 8, borderRadius: 999,
                                background: c.done ? "#0f7a52" : "rgba(0,0,0,0.12)" }} />
                            ))}
                          </span>
                          <span style={{ color: "#6b6558" }}>{done}/{linked.checklist.length}{next ? ` · הבא: ${next}` : " · הכל הושלם"}</span>
                        </div>
                      );
                    })()}
                    <div style={{ display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap" }}>
                    <button onClick={() => setEditRow(r.id)}
                      style={{ fontSize: 12, fontWeight: 800, color: "#6b6558", background: "none", border: "none",
                        padding: 0, cursor: "pointer", fontFamily: "'Heebo', sans-serif" }}>
                      ✏️ עריכת פרטים
                    </button>
                    {linked && (
                      <button onClick={() => setJourneyFor(linked.id)}
                        style={{ alignSelf: "flex-start", fontSize: 12, fontWeight: 800, color: NAVY,
                          background: "none", border: "none", padding: 0, cursor: "pointer", textDecoration: "underline",
                          fontFamily: "'Heebo', sans-serif" }}>
                        מפת המסע שלו/ה ←
                      </button>
                    )}
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })()}

        {/* נפילה לאחור: בלי לוח — ההתנהגות הקודמת בדיוק */}
        {!journeyFor && tab === "all" && data && !data.board && (() => {
          const everyone = [...data.needsAttention, ...(data.quietList ?? [])]
            .sort((a, b) => (b.stage ?? 0) - (a.stage ?? 0));
          return everyone.map(p => {
            const isOpen = open === p.id;
            const doneCount = (p.checklist ?? []).filter(c => c.done).length;
            const total = (p.checklist ?? []).length || 9;
            const cohort = cohortOverride[p.id] ?? (p.cohort === "alumni" ? "alumni" : "main");
            const savingThis = cohortSaving === p.id;
            return (
              <div key={p.id} style={{ background: "#fff", borderRadius: 14, border: "1px solid rgba(0,0,0,0.08)", marginBottom: 8, overflow: "hidden" }}>
                {/* div ולא button: יש כאן כפתור-קוהורט מקונן, ושני <button> לא יכולים לקנן זה בזה */}
                <div onClick={() => setJourneyFor(p.id)} role="button" tabIndex={0}
                  onKeyDown={e => { if (e.key === "Enter") setJourneyFor(p.id); }}
                  style={{ width: "100%", textAlign: "right", cursor: "pointer", padding: "12px 16px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                    <span style={{ fontSize: 14.5, fontWeight: 800, color: NAVY, textDecoration: "underline", textUnderlineOffset: 3 }}>{p.name}</span>
                    <span style={{ fontSize: 11.5, color: "rgba(0,0,0,0.45)" }}>שלב {p.stage || "—"}</span>
                    {p.signals.length > 0 && (
                      <span style={{ fontSize: 10.5, fontWeight: 800, color: "#b91c1c" }}>● {p.signals.length} סיגנלים</span>
                    )}
                    {/*
                      מתג קוהורט (16.9) — רשת הביטחון לתיקון שיוך שגוי מ-pilot-alumni-spec.md.
                      stopPropagation כי הוא יושב בתוך שורה שכולה קליקבילית לניווט.
                    */}
                    <button
                      type="button"
                      disabled={savingThis}
                      onClick={e => { e.stopPropagation(); setCohort(p.id, cohort === "alumni" ? "main" : "alumni"); }}
                      title="לחיצה משנה את הקוהורט — משפיע על מספר השלבים והתוכן שהמועמד/ת רואה"
                      style={{
                        fontSize: 10.5, fontWeight: 800, borderRadius: 999, padding: "3px 10px", border: "none", cursor: savingThis ? "default" : "pointer",
                        background: cohort === "alumni" ? "rgba(15,122,82,0.1)" : "rgba(0,0,0,0.05)",
                        color: cohort === "alumni" ? "#0f7a52" : "rgba(0,0,0,0.45)",
                        opacity: savingThis ? 0.5 : 1,
                      }}>
                      {savingThis ? "שומר…" : cohort === "alumni" ? "🎓 בוגר/ת" : "קהל רחב"}
                    </button>
                    <span style={{ marginRight: "auto", fontSize: 11.5, fontWeight: 800, color: NAVY }}>
                      {doneCount}/{total}
                    </span>
                  </div>
                  {/* פס התקדמות דק — סריקה של שנייה על כל הרשימה */}
                  <div style={{ height: 4, borderRadius: 999, background: "rgba(0,0,0,0.06)", marginTop: 8 }}>
                    <div style={{ height: "100%", width: `${(doneCount / total) * 100}%`, borderRadius: 999, background: doneCount === total ? "#059669" : ORANGE }} />
                  </div>
                </div>
                {isOpen && (
                  <div style={{ padding: "0 16px 14px", borderTop: "1px solid rgba(0,0,0,0.05)" }}>
                    <div style={{ paddingTop: 10 }}>
                      <Checklist items={p.checklist ?? []} />
                    </div>
                    {summarize(p).map((line, i2) => (
                      <div key={i2} style={{ fontSize: 12.5, fontWeight: 700, color: "#1c1a16", lineHeight: 1.7 }}>· {line}</div>
                    ))}
                  </div>
                )}
              </div>
            );
          });
        })()}

        {editRow && (() => {
          /* מי שכבר באפליקציה — המסלול המקוצר נכתב ל-candidates (ומשוקף ללוח), לא לעמודה בלוח (10.12) */
          const row = data?.board?.find(r => r.id === editRow);
          const digits = (row?.phone ?? "").replace(/\D/g, "");
          const linked = digits ? [...(data?.quietList ?? []), ...(data?.needsAttention ?? [])].find(p => (p.phone ?? "").replace(/\D/g, "") === digits) : undefined;
          return <ParticipantEdit itemId={editRow} appId={linked?.id} onClose={() => setEditRow(null)} onSaved={() => { setEditRow(null); load(); }} />;
        })()}

        {data && (
          <button onClick={() => load()} style={{ marginTop: 8, fontSize: 12.5, fontWeight: 700, padding: "8px 16px", borderRadius: 9, border: "1px solid rgba(0,0,0,0.14)", background: "#fff", color: NAVY, cursor: "pointer" }}>
            רענון
          </button>
        )}
      </div>
    </div>
  );
}
