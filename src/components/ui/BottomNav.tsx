"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { JOURNEY, journeyFor, stageNumFor, type CohortId } from "@/data/journey";
import { cachedCohort } from "@/lib/candidate";
import { useEvents, whenText } from "@/components/ui/EventsList";
import { completedTastes, tastesNeeded, fastTrackDomain } from "@/lib/tastes";
import { meetingHappened } from "@/data/meetings";

/**
 * מגירת המסע (נתי 25.8) — טאב "המסע" פותח מגירת שלבים במקום לנווט לדשבורד:
 * שישה שלבים, שהושלם נפתח לתחנות שכבר עבר (חזרה-לאחור שמכבדת את הנעילות
 * מעצם המבנה), הנוכחי מוביל לפעולה הבאה, והעתידי נעול עם מנעול נראה.
 * גזירת השלב זהה לדשבורד — ממה שקרה, לא ממה שהוצהר.
 */
/*
 * ⚠️ מחזירה תמיד את **המספור של הקהל הרחב**, גם לבוגרים. כך הגזירה נשארת
 * מקום אחד, והתרגום לקוהורט קורה רק בתצוגה — אחרת כל תנאי כאן היה צריך
 * להכיר קוהורטים, וזה בדיוק הפיזור שהמפרט אוסר.
 */
export function deriveStage(): number {
  const flag = (k: string) => localStorage.getItem(k) === "true";
  const has = (k: string) => !!localStorage.getItem(k);
  /* פגישה 1 התקיימה — מקור אחד (meetings.ts, 28.12): הסימון של הרכז/ת, "היה טוב", או רשת הביטחון */
  const attended = () => meetingHappened(1, localStorage);
  /* לבוגרים אין שלב טעימות: אחרי פגישת ההיכרות הם ישר בשלב המסלול */
  if (cachedCohort() === "alumni" && !has("paths-quiz") && !has("paths-journey")
      && !has("plan-tasks") && !has("plan-intro-seen") && !has("enrollment-doc-path")) {
    return attended() ? 4 : flag("meeting-1-booked") ? 2 : 1;
  }
  return has("enrollment-doc-path") ? 6
    : has("plan-tasks") || has("plan-intro-seen") ? 5
    : has("paths-quiz") || has("paths-journey") || !!fastTrackDomain(localStorage) ? 4 /* מסלול מקוצר = ישר לשלב 4 (9.12) */
    /*
     * 🐛 28.12: היה `has("waiting-taste") && attended()` — המבוא להייטק הוא הכנה רשות,
     * ומי שדילג/ה עליו נשאר/ה בשלב 2 לתמיד: הפס הציג "היכרות", הטעימות שעשה/תה ננעלו,
     * ודף הבית החזיר למרחב ההמתנה. שלב 3 מתחיל כשפגישה 1 התקיימה — או כשיש עדות
     * שהוא כבר בעיצומו (טעימה שלמה, לפי ההגדרה היחידה ב-tastes.ts).
     */
    : attended() || completedTastes(localStorage).length > 0 ? 3
    : flag("meeting-1-booked") ? 2
    : 1;
}

/**
 * שלב שנפתח **להכנה** לפני שהגיע תורו (28.12). שלב 4 פתוח במצב הכנה לפני פגישה 2 — השאלון
 * והיכרות שלוש הדרכים (20.8) — אבל הפס והמסע הציגו אותו נעול, ולא הייתה אליו דרך מהמפה.
 * נפתח כשהטעימות הנדרשות הושלמו או שפגישה 2 נקבעה — אותו תנאי שפותח את היומן שלה.
 */
export function prepStage(): number | null {
  try {
    if (deriveStage() !== 3 || fastTrackDomain(localStorage)) return null;
    const ready = localStorage.getItem("meeting-2-booked") === "true"
      || completedTastes(localStorage).length >= tastesNeeded(localStorage);
    return ready ? 4 : null;
  } catch { return null; }
}

/** הפעולה הבאה של השלב הנוכחי — המסך הבא הוא הפעולה הבאה, גם כאן */
export const STAGE_CTA: Record<number, { label: string; href: string }> = {
  1: { label: "להשלמת הפתיחה ←", href: "/onboarding" },
  2: { label: "למרחב ההמתנה ←", href: "/waiting" },
  3: { label: "לטעימות ←", href: "/explore" },
  4: { label: "לבחירת המסלול ←", href: "/paths" },
  5: { label: "לתוכנית שלך ←", href: "/plan" },
  6: { label: "למסך הסטודנט ←", href: "/enroll" },
};

/**
 * המסכים של כל שלב (מספור הקהל הרחב). משמש ל"להמשיך מאיפה שעצרת" (28.12): ResumeTracker שומר
 * את המסך האחרון שהיה בתוך שלב, והפס מחזיר אליו — לא לתחילת השלב, ולא למסך המסע עצמו.
 */
export const STAGE_PATHS: Record<number, string[]> = {
  2: ["/waiting"], 3: ["/explore"], 4: ["/paths"], 5: ["/plan"], 6: ["/enroll"],
};
export const STAGE_LOCATION_KEY = "last-stage-location";

/** לאיזה שלב שייך מסך (או null — מסך המסע, הרכז/ת, שאלות...) */
export function stageOfPath(path: string): number | null {
  const p = path.split("?")[0];
  for (const [n, prefixes] of Object.entries(STAGE_PATHS)) {
    if (prefixes.some(x => p === x || p.startsWith(x + "/"))) return Number(n);
  }
  return null;
}

/** המסך האחרון שבו היה/תה בשלב n — או תחילת השלב, אם עוד לא היה/תה בו */
export function resumeHref(n: number): string {
  const base = STAGE_CTA[n]?.href ?? "/";
  try {
    const last = localStorage.getItem(STAGE_LOCATION_KEY) ?? "";
    if (last && stageOfPath(last) === n) return last;
  } catch { /* ignore */ }
  return base;
}

const TABS = [
  { href: "/journey", label: "המסע", icon: "⊞" },
  { href: "/explore", label: "חקר", icon: "⊙" },
  /* הצ'אט ירד (נתי 25.8): ייעוץ מגיע מהרכזת, לא ממודל בלי שליטה.
     במקומו — שאלות ותשובות סגורות על התהליך, שכל מילה בהן נכתבה ידנית */
  { href: "/faq", label: "שאלות", icon: "?" },
  { href: "/squad", label: "קהילה", icon: "◈" },
  { href: "/contact", label: "רכז/ת", icon: "◉" },
];

export default function BottomNav() {
  const path = usePathname();
  const [exploreHref, setExploreHref] = useState("/explore");

  useEffect(() => {
    // הטאב "חקר" מוביל למקום שבו המשתמש באמת נמצא במסע, ולא לדף קבוע.
    // נבדק מהמאוחר למוקדם.
    //
    // ⚠️ `meeting-booked` הוא דגל היסטורי מהתקופה שבה הייתה במערכת פגישה אחת
    // בלבד — פגישה 2. מאז הוא נדלק גם לפגישה 1, ולכן **אסור להסתמך עליו כאן**:
    // מי שקבע פגישת היכרות היה מגיע לשלב 4 לפני שדיבר עם אדם אחד.
    // הדגלים הממוספרים הם המקור היחיד.
    /*
     * 🐛 28.12: הטאב חישב שלב משלו — "נקבעה פגישה 1" ⇐ /waiting, ושם הטאב **מוסתר**.
     * מי שבאמצע הטעימות (שלב 3) נשאר בלי דרך חזרה אליהן. עכשיו מאותה גזירה כמו הכל.
     */
    const st = deriveStage();
    if (st >= 5) setExploreHref("/plan");
    else if (st === 4) setExploreHref("/paths");
    else if (st === 2) setExploreHref("/waiting");
  }, []);

  /* התווית מתחלפת עם היעד (נתי 25.8): "חקר" שמוביל לתוכנית שלב 5 היא
     תווית שמשקרת. הטאב תמיד אומר מה באמת מחכה מאחוריו */
  const exploreLabel =
    exploreHref === "/plan" ? "תוכנית"
    : exploreHref === "/paths" ? "מסלול"
    : exploreHref === "/waiting" ? "הכנה"
    : "חקר";

  const hrefFor = (t: (typeof TABS)[number]) => (t.href === "/explore" ? exploreHref : t.href);
  const labelFor = (t: (typeof TABS)[number]) => (t.href === "/explore" ? exploreLabel : t.label);
  const visibleTabs = TABS.filter(t => !(t.href === "/explore" && exploreHref === "/waiting"));
  const isActive = (href: string) =>
    path.startsWith(href) ||
    ((href === "/paths" || href === "/plan" || href === "/waiting") && path.startsWith("/explore"));

  return (
    <>
    {/*
      סרגל עליון לדסקטופ. עד עכשיו הניווט כולו ישב ב-BottomNav שמוסתר ב-md,
      כלומר בדסקטופ לא היה ניווט בכלל — וגם הלוגו נעלם איתו.
    */}
    <header className="hidden md:flex fixed top-0 inset-x-0 z-50 items-center gap-6 px-8 py-2.5 bg-card border-b border-[rgba(2,62,138,0.1)]">
      <Link href="/" className="shrink-0">
        <img src="/logo_tech.png" alt="Techcareerly" className="object-contain" style={{ height: "34px" }} />
      </Link>
      <nav className="flex items-center gap-1">
        {visibleTabs.map(tab => {
          const href = hrefFor(tab);
          const active = isActive(href);
          const style = {
            color: active ? "#023e8a" : "rgba(0,0,0,0.45)",
            background: active ? "rgba(2,62,138,0.07)" : "transparent",
          };
          const cls = "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[13px] font-bold transition-colors";
          return (
            <Link key={tab.href} href={href} className={cls} style={style}>
              <span className="text-[14px]">{tab.icon}</span>
              {labelFor(tab)}
            </Link>
          );
        })}
      </nav>
    </header>
    {/* המרווח שמפצה על הסרגל הקבוע עבר ל-globals.css, על ה-body.
        כאן הוא היה חסר תועלת: BottomNav מרונדר בתחתית כל דף, ולכן המרווח
        ישב מתחת לתוכן במקום מעליו והסרגל חתך את ראש המסך */}

    <nav className="fixed bottom-0 inset-x-0 z-50 md:hidden flex border-t border-[rgba(2,62,138,0.1)] bg-card" style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
      {/* Logo */}
      <Link href="/" className="flex flex-col items-center justify-center py-2 px-2 shrink-0" style={{ width: "52px" }}>
        <img src="/logo_tech.png" alt="Techcareerly" className="object-contain" style={{ height: "30px" }} />
      </Link>
      {visibleTabs.map((tab) => {
        const href = hrefFor(tab);
        const active = isActive(href);
        const inner = (
          <>
            <span
              className="text-[18px]"
              style={{ color: active ? "#023e8a" : "rgba(0,0,0,0.3)" }}
            >
              {tab.icon}
            </span>
            <span
              className="text-[10.5px] font-bold"
              style={{ color: active ? "#023e8a" : "rgba(0,0,0,0.35)" }}
            >
              {labelFor(tab)}
            </span>
          </>
        );
        return (
          <Link
            key={tab.href}
            href={href}
            className="flex-1 flex flex-col items-center py-3 gap-[3px]"
          >
            {inner}
          </Link>
        );
      })}
    </nav>

    {/* הפס הצדי — רק במסכים רחבים באמת, כדי לא לדחוק את התוכן */}
    <JourneyRail />
    </>
  );
}

function JourneyRail() {
  const [stageNow, setStageNow] = useState(0);
  const [prepN, setPrepN] = useState<number | null>(null);
  const [cohort, setCohort] = useState<CohortId>("main");
  useEffect(() => {
    const read = () => {
      try { setStageNow(deriveStage()); setPrepN(prepStage()); setCohort(cachedCohort()); } catch { /* ignore */ }
    };
    read();
    /* הסימון של הרכז/ת מגיע מהשרת אחרי הטעינה — הפס מתעדכן בלי לרענן */
    window.addEventListener("meetings-synced", read);
    return () => window.removeEventListener("meetings-synced", read);
  }, []);
  if (!stageNow) return null;
  /* התצוגה במספור של הקוהורט; הגזירה נשארה במספור של הקהל הרחב */
  const railStages = journeyFor(cohort);
  const railNow = stageNumFor(cohort, stageNow) || stageNow;
  return (
    <aside
      dir="rtl"
      className="journey-rail hidden min-[1200px]:flex fixed right-0 top-14 bottom-0 w-[225px] flex-col gap-1.5 p-5 overflow-y-auto z-40"
      style={{ background: "linear-gradient(180deg, #023e8a 0%, #03318f 100%)", fontFamily: "'Heebo', sans-serif" }}
    >
      <Link href="/journey" className="flex flex-col gap-0.5 text-[11px] font-black tracking-wide mb-1" style={{ color: "rgba(255,255,255,0.6)" }}>
        <span>המסע שלך · {railNow > 1 ? `${railNow - 1} מתוך ${railStages.length} מאחוריך` : `${railStages.length} שלבים`}</span>
        <span style={{ color: "#fff", textDecoration: "underline", textUnderlineOffset: 3 }}>לכל המסע ←</span>
      </Link>
      {railStages.map(st => {
        const done = st.n < railNow;
        const current = st.n === railNow;
        const prep = !done && !current && prepN !== null && st.n === (stageNumFor(cohort, prepN) || prepN);
        /* שלב שעבר, הנוכחי, ושלב שפתוח להכנה — לחיצים. עד 28.12 אף שורה לא הייתה קישור */
        /* STAGE_CTA במספור הקהל הרחב — מתרגמים לפי מזהה השלב, לא לפי מספרו */
        const mainN = JOURNEY.findIndex(j => j.id === st.id) + 1;
        /* פתיחת החשבון — אין לאן לחזור, ההרשמה נגמרה. הנוכחי — בדיוק למקום שבו עצר/ה */
        const href = mainN === 1 ? undefined
          : current ? resumeHref(mainN)
          : done || prep ? STAGE_CTA[mainN]?.href : undefined;
        const Row = href ? Link : "div";
        return (
          <Row key={st.n} href={href as string} className="flex items-center gap-2.5 rounded-xl px-2.5 py-2"
            style={{ background: current ? "rgba(251,133,0,0.18)" : "transparent", opacity: done || current || prep ? 1 : 0.45 }}>
            <span className="w-[24px] h-[24px] rounded-full flex items-center justify-center text-[11px] font-black shrink-0"
              style={{ background: done ? "#fff" : current ? "#fb8500" : "rgba(255,255,255,0.25)", color: done ? "#023e8a" : "#fff" }}>
              {done ? "✓" : st.n}
            </span>
            <span className="text-[12.5px] font-bold" style={{ color: "#fff" }}>
              {st.candidate}
            </span>
            {prep && <span className="mr-auto text-[10px] font-black rounded-full px-1.5 py-0.5" style={{ background: "rgba(255,255,255,0.16)", color: "#fff" }}>פתוח להכנה</span>}
            {!done && !current && !prep && <span className="mr-auto text-[10px]" style={{ color: "rgba(255,255,255,0.5)" }}>🔒</span>}
          </Row>
        );
      })}
      <Link
        href={resumeHref(stageNow)}
        className="mt-3 text-center text-[13px] font-black rounded-xl py-2.5"
        style={{ background: "#fb8500", color: "#fff" }}
      >
        {resumeHref(stageNow) !== STAGE_CTA[stageNow]?.href ? "להמשיך מאיפה שעצרת ←" : STAGE_CTA[stageNow]?.label ?? "להמשיך ←"}
      </Link>
      <div className="mt-auto text-[10.5px] leading-[1.6] pt-3" style={{ color: "rgba(255,255,255,0.45)" }}>
        שלבים שעברת נשארים פתוחים — לוחצים על שם השלב כדי לחזור אליו
      </div>
    </aside>
  );
}
