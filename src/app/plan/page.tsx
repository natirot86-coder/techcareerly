"use client";

/**
 * שלב 5 — לוגיסטיקה ומלגות.
 *
 * מה שהוחלט כאן ואסור לשבור בלי החלטה מפורשת:
 *
 * **אין מסך חששות ואין שאלון עליהם.** שאלון שלב 4 מודד נסיבות, לא פחד —
 * שני אנשים עונים "אני זקוק למלגה" ואחד מהם משותק. לגזור פחד מנסיבה זה
 * לגזור סטריאוטיפ ולהגיש אותו למי שלא ביקש. במקום זה שני מנגנונים:
 * משימה בגודל ישיבה אחת (ב-data/plan.ts), וחשבון אמיתי במקום נחמה (מסך money).
 * הפחד עצמו נמדד בהתנהגות ועובר לרכזת — לא מאובחן ולא מטופל כאן.
 *
 * **האפליקציה לא שומרת קבצים.** הארון עוקב אחרי סטטוס ומיקום בלבד.
 * החזקת תעודות זהות ותלושי שכר של מועמדים היא אחריות שלא מחזירים אחורה,
 * ולא בשלב שאין בו עדיין הרשאות מסודרות. אם זה משתנה — לשנות גם את הטקסט.
 *
 * **סרגל ניווט אחד.** BottomNav הוא הניווט של האפליקציה. הניווט הפנימי כאן
 * הוא מקטעים בראש התוכן, לא סרגל תחתון שני.
 */

import { useState, useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import BottomNav from "@/components/ui/BottomNav";
import JourneyStrip from "@/components/ui/JourneyStrip";
import MeetingCheckin from "@/components/ui/MeetingCheckin";
import { meetingHappened } from "@/data/meetings";
import EventsList, { useEvents } from "@/components/ui/EventsList";
import { track as trackEvent } from "@vercel/analytics";
import { stageCountFor, stageNumFor, type CohortId } from "@/data/journey";
import { cachedCohort } from "@/lib/candidate";
import { syncPlanTasks, syncPlanDocuments, syncPlanApplications, logEvent, uploadEnrollmentDoc, enrollmentDocUrl, myCoordinator } from "@/lib/candidate";
import type { Track } from "@/data/institutions";
import {
  BUDGETED_TUITION, SCHOLARSHIPS, RECOMMENDED_STACK, DOC_CATALOG,
  AREA_LABEL, buildPlan, monthKey, monthLabel, dueText, daysUntil,
  nextOccurrence, windowOpenNow, MONTHS, EXCLUSIONS, type PlanTask, type TaskArea, type Scholarship,
} from "@/data/plan";
import { INSTITUTIONS } from "@/data/institutions";
import { freshness } from "@/lib/freshness";


const NAVY = "#023e8a";
const ORANGE = "#fb8500";
const GREEN = "#059669";
const RED = "#dc2626";
const SURFACE = "#fbf9f5";
const BORDER = "#ece7dc";

type View = "intro" | "plan" | "money" | "docs" | "coord" | "rejected";

const VIEW_LABEL: Record<string, string> = {
  plan: "התוכנית שלי",
  money: "החשבון",
  docs: "המסמכים",
  coord: "לרכז/ת",
};

type PlanDoc = { id: string; name: string; have: boolean; locations: string[] };
type AppStatus = "waiting" | "accepted" | "rejected";

const LS = {
  tasks: "plan-tasks",
  docs: "plan-docs",
  apps: "plan-apps",
  intro: "plan-intro-seen",
  sent: "plan-last-sent",
};

/* ── משימות: מועד רשמי, תאריך אישי, עבר המועד (30.12) ─────────────────────── */
const ymd = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const isoDay = (iso: string) => ymd(new Date(iso));
const fmtDay = (iso: string) => { const d = new Date(iso); return `${d.getDate()}.${d.getMonth() + 1}`; };
/** משימה שנוצרה ממועד רשמי של מלגה — התאריך שלה נעול */
const isOfficial = (t: PlanTask) => t.source === "generated" && !!t.due && t.id.startsWith("s-");
/** התאריך שקובע את מקום המשימה: האישי אם נקבע, אחרת המועד */
const whenOf = (t: PlanTask) => t.plannedAt || t.due;
const isOverdue = (t: PlanTask) => { const w = whenOf(t); return !!w && isoDay(w) < ymd(); };
function fundingOf(t: PlanTask): Scholarship | null {
  const m = t.id.match(/^s-(?:open|close|sign)-(.+)$/);
  return m ? SCHOLARSHIPS.find(f => f.id === m[1]) ?? null : null;
}
function instOf(t: PlanTask) {
  if (t.area !== "registration") return null;
  const name = t.id.replace(/^r-(?:register|check)-/, "");
  return INSTITUTIONS.find(i => i.name === name) ?? null;
}

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

// ─────────────────────────────────────────────────────────────────────────────

export default function PlanPage() {
  const [view, setView] = useState<View>("plan");
  /*
   * שער המוסד (נתי 20.8): פגישה 3 היא נעילת מסלול — התוצר שלה הוא מוסד.
   * מוסד אחד + גיבוי אופציונלי, לא שניים שקולים: שניים שקולים = החלטה
   * שלא התקבלה, וכל מהות השלב היא צמצום.
   */
  const [instMain, setInstMain] = useState<string | null>(null);
  const [instBackup, setInstBackup] = useState<string | null>(null);
  useEffect(() => {
    try {
      const m0 = localStorage.getItem("plan-inst-main");
      setInstMain(m0);
      setInstBackup(localStorage.getItem("plan-inst-backup"));
      // ריפוי לאחור: מי שבחר מוסד לפני התיקון מקבל את משימת העוגן עכשיו
      if (m0) setTimeout(() => ensureAnchorTasks(m0, localStorage.getItem("plan-inst-backup")), 0);
    } catch { /* ignore */ }
  }, []);
  /* "להחליף מוסד" (נתי 30.12) — השער נפתח שוב עם הבחירה הקיימת */
  const [changingInst, setChangingInst] = useState(false);
  function commitInstitution(main: string, backup: string | null) {
    const prevMain = instMain, prevBackup = instBackup;
    setInstMain(main);
    setInstBackup(backup);
    setChangingInst(false);
    localStorage.setItem("plan-inst-main", main);
    if (backup) localStorage.setItem("plan-inst-backup", backup);
    else localStorage.removeItem("plan-inst-backup");
    /* החלפה נרשמת באותו אירוע, עם "מה היה" — מפת הרכז/ת קוראת את האחרון ומציגה את ההחלפה */
    const props: Record<string, string> = backup ? { main, backup } : { main };
    if (prevMain && (prevMain !== main || (prevBackup ?? null) !== (backup ?? null))) {
      props.from_main = prevMain;
      if (prevBackup) props.from_backup = prevBackup;
    }
    logEvent("institution_committed", props);
    /* משימת ההרשמה של מוסד שירד (או שהחליף תפקיד) יורדת — אלא אם כבר בוצעה */
    const drop = [prevMain !== main ? prevMain : null, prevBackup !== backup ? prevBackup : null].filter((x): x is string => !!x);
    ensureAnchorTasks(main, backup, drop);
  }

  /*
   * משימת העוגן נוצרת מהשער עצמו (נתי 23.8): קודם היא נוצרה רק למוסדות
   * מהשורטליסט של שלב 4 — מי שבחר בשער מוסד אחר נשאר בלי משימת הרשמה,
   * והעוגן נפל לדדליין של מלגה. הבחירה בשער מולידה את המשימה.
   */
  function ensureAnchorTasks(main: string, backup: string | null, drop: string[] = []) {
    setTasks(prev => {
      const next = prev.filter(t => !(t.status !== "done" && drop.some(d => t.id === `r-register-${d}`)));
      const shortOf = (n: string) => n.split(" — ")[0];
      const addIfMissing = (inst: string, isBackup: boolean) => {
        const short = shortOf(inst);
        const existing = next.find(t => t.area === "registration" && t.title.includes(short));
        /*
          30.12: למוסד הראשי — משימת "לבדוק תאריך אחרון" מהרשימה הקצרה של שלב 4 מוחלפת במשימת
          "להירשם". עד היום היא חסמה את יצירת העוגן, ודווקא המוסד הראשי קיבל את הנוסח של הגיבוי.
        */
        let carry: Partial<PlanTask> = {};
        if (existing) {
          if (isBackup || existing.status === "done" || existing.id === `r-register-${inst}`) return;
          carry = { openCount: existing.openCount, due: existing.due };
          next.splice(next.indexOf(existing), 1);
        }
        next.unshift({
          id: `r-register-${inst}`,
          title: isBackup ? `${short} (גיבוי) — לבדוק תאריך אחרון להרשמה` : `להירשם ל${short} — זו המשימה שהכול תלוי בה`,
          note: "שיחה אחת ליחידת התמיכה, לא למדור רישום. וגם אם המועד הרשמי עבר — כמעט תמיד שווה לבדוק: במוסדות רבים יש רשימות המתנה ומחזורים נוספים.",
          area: "registration",
          due: null,
          status: "open",
          openCount: 0,
          doneAt: null,
          ...carry,
        } as PlanTask);
      };
      if (backup) addIfMissing(backup, true);
      addIfMissing(main, false);
      localStorage.setItem(LS.tasks, JSON.stringify(next));
      syncPlanTasks(next);
      return next;
    });
  }
  const [ready, setReady] = useState(false);
  const [tasks, setTasks] = useState<PlanTask[]>([]);
  const [docs, setDocs] = useState<PlanDoc[]>([]);
  const [apps, setApps] = useState<Record<string, AppStatus>>({});
  const [sheet, setSheet] = useState(false);
  const [rejectedId, setRejectedId] = useState<string | null>(null);
  const [openMonths, setOpenMonths] = useState<Record<string, boolean>>({});
  const [showDone, setShowDone] = useState(false);

  // — טעינה ראשונית. אם אין תוכנית, בונים אותה מנתוני שלב 4 —
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("reset") === "1") {
      Object.values(LS).forEach(k => localStorage.removeItem(k));
      window.history.replaceState({}, "", "/plan");
    }

    let t = read<PlanTask[]>(LS.tasks, []);
    if (t.length === 0) {
      const quiz = read<Record<string, string>>("paths-quiz", {});
      const shortlist = read<{ name: string; track: Track }[]>("paths-shortlist", []);
      t = buildPlan(quiz, shortlist);
      localStorage.setItem(LS.tasks, JSON.stringify(t));
    }
    /* משימות שהמשתתף/ת הוסיף/ה נשמרו כ"הרשמה" ונדחפו לעוגן (עד 30.12) — "להוציא: X" מהמסמכים כן שייכות להרשמה */
    if (t.some(x => x.source === "user" && x.area === "registration" && !x.title.startsWith("להוציא:"))) {
      t = t.map(x => (x.source === "user" && x.area === "registration" && !x.title.startsWith("להוציא:") ? { ...x, area: "personal" as TaskArea } : x));
      localStorage.setItem(LS.tasks, JSON.stringify(t));
    }
    setTasks(t);
    setDocs(read<PlanDoc[]>(LS.docs, []));
    setApps(read<Record<string, AppStatus>>(LS.apps, {}));

    const v = params.get("view") as View | null;
    const remembered = localStorage.getItem("plan-last-view") as View | null;
    if (v) setView(v);
    else if (!localStorage.getItem(LS.intro)) setView("intro");
    else if (remembered && remembered !== "intro" && remembered !== "rejected") setView(remembered);
    setReady(true);
  }, []);

  const saveTasks = (next: PlanTask[]) => {
    setTasks(next);
    localStorage.setItem(LS.tasks, JSON.stringify(next));
    syncPlanTasks(next); // שיקוף — fire-and-forget, לא חוסם UI
  };
  const saveDocs = (next: PlanDoc[]) => {
    setDocs(next);
    localStorage.setItem(LS.docs, JSON.stringify(next));
    syncPlanDocuments(next);
  };
  const saveApps = (next: Record<string, AppStatus>) => {
    setApps(next);
    localStorage.setItem(LS.apps, JSON.stringify(next));
    syncPlanApplications(next);
  };

  const open = tasks.filter(t => t.status === "open");
  const done = tasks.filter(t => t.status === "done");

  /**
   * העוגן: קודם ההרשמה עצמה למוסד שנבחר — היא תנאי מקדים לרוב המשימות
   * המתוארכות (מלגות דורשות אישור קבלה). רק אחריה, הדדליין הקרוב.
   */
  /*
    שלב 5 נשאר פתוח לגמרי לפני פגישה 3 (נתי 28.8) — מאחורי הדלת
    יושבים תאריכים, וחסימה כאן מפספסת דדליין: מלגה שנסגרה
    אינה נפתחת כי הפגישה נדחתה בשבועיים. **חוץ מהרשמה עצמה** —
    הטעות היחידה במסע שעולה כסף וזמן אמיתיים לתקן, והיא ממילא
    תלויה בבחירת מוסד שנסגרת בפגישה. לא נועלים — אומרים.
  */
  const [m3Done, setM3Done] = useState(true);
  useEffect(() => {
    /* מקור אחד (28.12): גם הסימון של הרכז/ת ורשת הביטחון, לא רק "היה טוב" */
    const read = () => { try { setM3Done(meetingHappened(3, localStorage)); } catch { /* ignore */ } };
    read();
    window.addEventListener("meetings-synced", read);
    return () => window.removeEventListener("meetings-synced", read);
  }, []);

  const anchor = useMemo(() => {
    if (instMain) {
      const short = instMain.split(" — ")[0];
      const reg = open.find(t => t.area === "registration" && t.title.includes(short));
      if (reg) return reg;
    }
    /* משימה שעבר המועד שלה לא הופכת ל"הכי דחוף" — היא מחכה להחלטה בקבוצה שלה */
    const live = open.filter(t => !isOverdue(t));
    const dated = live.filter(t => whenOf(t)).sort((a, b) => (whenOf(a)! < whenOf(b)! ? -1 : 1));
    return dated[0] ?? live[0] ?? null;
  }, [open, instMain]);

  /* "סומן כבוצע · ביטול" (30.12) — לחיצה בטעות היא המקרה הנפוץ, והמשימה נעלמה לתחתית בלי דרך ברורה חזרה */
  const [undo, setUndo] = useState<{ id: string; title: string } | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toggle = (id: string) => {
    const cur = tasks.find(t => t.id === id);
    const nowDone = cur?.status !== "done";
    saveTasks(tasks.map(t => (t.id !== id ? t : { ...t, status: nowDone ? "done" : "open", doneAt: nowDone ? new Date().toISOString() : null })));
    if (undoTimer.current) clearTimeout(undoTimer.current);
    if (nowDone && cur) {
      setUndo({ id, title: cur.title });
      undoTimer.current = setTimeout(() => setUndo(null), 7000);
    } else setUndo(null);
  };

  /**
   * פתיחת משימה — האות ההתנהגותי של שלב 5.
   *
   * הסכמנו לא לשאול אנשים על פחדים אלא למדוד אותם בהתנהגות, וזו המדידה:
   * מי שפותח את אותה משימה שוב ושוב בלי לסגור אותה תקוע במשהו, ולא יבקש
   * עזרה מעצמו. שלוש פתיחות מעבירות אותו לתור החילוץ של הרכזת.
   */
  const noteOpen = (id: string) => {
    const t = tasks.find(x => x.id === id);
    if (!t || t.status === "done") return;
    const count = (t.openCount ?? 0) + 1;
    saveTasks(tasks.map(x => (x.id === id ? { ...x, openCount: count } : x)));
    logEvent("plan_task_open", { task: id, area: t.area, count: String(count) });
  };

  /*
   * חזרה למשימה העוגן — הסיגנל החזק יותר.
   *
   * המשימה הדחופה מוצגת פתוחה בראש המסך, אז אין עליה "לחיצת פתיחה".
   * מה שכן אומר משהו הוא לחזור אליה בהזדמנות אחרת ולמצוא אותה עדיין
   * פתוחה. מרוסן לפעם בשעה לכל משימה, כדי שמעבר בין טאבים לא ייחשב.
   */
  const counted = useRef(false);
  useEffect(() => {
    if (!ready || !anchor || counted.current) return;
    counted.current = true;
    try {
      const key = `plan-seen-${anchor.id}`;
      const prev = Number(localStorage.getItem(key) ?? 0);
      if (Date.now() - prev < 60 * 60 * 1000) return;
      localStorage.setItem(key, String(Date.now()));
    } catch { return; }
    noteOpen(anchor.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, anchor]);

  /*
    מחיקה אינה שקטה (נתי 30.12): המשימה המפחידה היא זו שהכי קל למחוק, ומחיקה שקטה הייתה
    מעלימה בדיוק את הסיגנל. נרשמת עם מספר הפתיחות, והרכז/ת רואה אותה בציר.
  */
  const remove = (id: string, reason: "deleted" | "irrelevant" = "deleted") => {
    const t = tasks.find(x => x.id === id);
    if (t) logEvent("plan_task_removed", { task: id, title: t.title.slice(0, 80), area: t.area, reason, opens: String(t.openCount ?? 0) });
    saveTasks(tasks.filter(x => x.id !== id));
  };

  /** במועד רשמי — רק "מתי אני עושה את זה"; במשימה אחרת — התאריך עצמו */
  const setTaskDate = (id: string, date: string | null) => {
    const t = tasks.find(x => x.id === id);
    if (!t) return;
    const iso = date ? new Date(`${date}T12:00:00`).toISOString() : null;
    const official = isOfficial(t);
    saveTasks(tasks.map(x => (x.id !== id ? x : official ? { ...x, plannedAt: iso } : { ...x, due: iso, plannedAt: null })));
    logEvent("plan_task_date", { task: id, title: t.title.slice(0, 80), kind: official ? "planned" : "due", date: date ?? "" });
  };

  /* לחיצה על קישור אינה ביצוע — "פתח/ה את האתר ולא סימן/ה" הוא משפט לרכז/ת */
  const linkClick = (t: PlanTask) => logEvent("plan_task_link", { task: t.id, title: t.title.slice(0, 80), area: t.area });

  /**
   * "אחר כך" — דוחה את המשימה ביום, והעוגן עובר לבאה בתור.
   * ⚠️ 30.12: עד היום זה הזיז את **המועד הרשמי** עצמו. עכשיו רק את התאריך האישי, ולא אחרי המועד.
   */
  const snooze = (id: string) => {
    const t = tasks.find(x => x.id === id);
    if (!t) return;
    const base = new Date(Math.max(Date.now(), t.plannedAt ? +new Date(t.plannedAt) : 0));
    base.setDate(base.getDate() + 1);
    if (t.due && isOfficial(t) && base > new Date(t.due)) base.setTime(+new Date(t.due));
    saveTasks(tasks.map(x => (x.id === id ? { ...x, plannedAt: base.toISOString() } : x)));
  };

  if (!ready) return <div style={{ background: SURFACE, minHeight: "100vh" }} />;

  if (view === "intro")
    return (
      <Intro
        onStart={() => {
          localStorage.setItem(LS.intro, "1");
          trackEvent("plan_intro_done");
          setView("plan");
        }}
      />
    );

  return (
    <div className="min-h-screen flex flex-col" style={{ background: SURFACE }} dir="rtl">
      {/* אותה כותרת כמו בשלבים 3–4 (נתי 30.12) — עד היום לשלב 5 לא היה "חזרה למסע" */}
      <div className="text-white px-[22px] pt-[26px] pb-[30px] shrink-0" style={{ background: NAVY }}>
        <div className="max-w-[720px] mx-auto">
          <Link href="/journey" className="text-[12px] font-bold block mb-5" style={{ opacity: 0.6 }}>← חזרה למסע</Link>
          <div className="text-[28px] leading-tight" style={{ fontFamily: "'Heebo', sans-serif", fontWeight: 900 }}>מלגות והרשמה</div>
          <div className="text-[13px] mt-[6px]" style={{ opacity: 0.72 }}>ההרשמה, המלגות והחשבון — צעד אחרי צעד</div>
        </div>
      </div>
      <JourneyStrip current={5} phaseLabel={VIEW_LABEL[view] ?? "לוגיסטיקה ומלגות"} />
      <div className="px-4 pt-3"><MeetingCheckin n={3} title="פגישת בחירת המסלול" /></div>

      {/* ניווט פנימי — מקטעים, לא סרגל שני */}
      <div className="max-w-[560px] w-full mx-auto px-4 pt-3">
        <div className="flex gap-1 p-1 rounded-xl" style={{ background: "rgba(2,62,138,0.06)" }}>
          {(["plan", "money", "docs", "coord"] as const).map(v => (
            <button
              key={v}
              onClick={() => { setView(v); localStorage.setItem("plan-last-view", v); }}
              className="flex-1 py-2 rounded-lg text-[12.5px] font-bold transition-colors"
              style={{
                background: view === v ? "#fff" : "transparent",
                color: view === v ? NAVY : "rgba(0,0,0,0.45)",
                boxShadow: view === v ? "0 1px 3px rgba(2,62,138,0.12)" : "none",
              }}
            >
              {VIEW_LABEL[v]}
            </button>
          ))}
        </div>
      </div>

      <div className="max-w-[560px] w-full mx-auto flex-1 pb-40">
        {view === "plan" && (!instMain || changingInst) && (
          <InstGate
            onCommit={commitInstitution}
            initialMain={changingInst ? instMain : null}
            initialBackup={changingInst ? instBackup : null}
            onCancel={changingInst ? () => setChangingInst(false) : undefined}
            m3Done={m3Done}
          />
        )}
        {view === "plan" && instMain && !changingInst && (
          <div className="px-4 pt-4">
            <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-[14px]" style={{ background: "#fff", border: "1px solid rgba(2,62,138,0.14)" }}>
              <div className="min-w-0">
                <div className="text-[11px] font-black" style={{ color: "#8a8377" }}>המוסד שלי</div>
                <div className="text-[14px] font-extrabold truncate" style={{ color: NAVY }}>{instMain.split(" — ")[0]}</div>
                {instBackup && <div className="text-[12px] truncate" style={{ color: "#6b6558" }}>גיבוי: {instBackup.split(" — ")[0]}</div>}
              </div>
              <button onClick={() => setChangingInst(true)} className="shrink-0 text-[12.5px] font-bold px-3 py-2 rounded-xl" style={{ background: "rgba(2,62,138,0.06)", color: NAVY }}>
                להחליף מוסד
              </button>
            </div>
          </div>
        )}
        {view === "plan" && instMain && !changingInst && (
          <PlanView
            m3Done={m3Done}
            anchor={anchor}
            open={open}
            done={done}
            openMonths={openMonths}
            setOpenMonths={setOpenMonths}
            showDone={showDone}
            setShowDone={setShowDone}
            onToggle={toggle}
            onOpen={noteOpen}
            onRemove={remove}
            onSnooze={snooze}
            onSetDate={setTaskDate}
            onLink={linkClick}
            onMoney={() => setView("money")}
            onAdd={(title, date) =>
              saveTasks([
                ...tasks,
                { id: `u-${Date.now()}`, title, area: "personal", due: date ? new Date(`${date}T12:00:00`).toISOString() : null, source: "user", status: "open" },
              ])
            }
            onIntro={() => setView("intro")}
          />
        )}

        {/* ימים פתוחים — של המוסד שנבחר (מודגש) ושל התוכנית */}
        {view === "plan" && instMain && !changingInst && <PlanEvents instMain={instMain} />}

        {view === "money" && <MoneyOnce />}

        {view === "docs" && (
          <DocsView
            docs={docs}
            onOpenSheet={() => setSheet(true)}
            onRemove={id => saveDocs(docs.filter(d => d.id !== id))}
          />
        )}

        {view === "coord" &&
          (rejectedId ? (
            <RejectedView
              id={rejectedId}
              onUndo={() => {
                const next = { ...apps };
                delete next[rejectedId];
                saveApps(next);
                setRejectedId(null);
              }}
              onBack={() => setRejectedId(null)}
            />
          ) : (
            <CoordView
              tasks={tasks}
              docs={docs}
              apps={apps}
              onStatus={(id, s) => {
                saveApps({ ...apps, [id]: s });
                if (s === "rejected") setRejectedId(id);
              }}
            />
          ))}
      </div>

      {sheet && (
        <AddDocSheet
          onClose={() => setSheet(false)}
          onSave={(name, have, locations) => {
            if (have) {
              saveDocs([...docs, { id: `d-${Date.now()}`, name, have: true, locations }]);
            } else {
              saveTasks([
                ...tasks,
                {
                  id: `u-${Date.now()}`,
                  title: `להוציא: ${name}`,
                  note: DOC_CATALOG.find(d => d.name === name)?.where,
                  area: "registration",
                  due: null,
                  source: "user",
                  status: "open",
                },
              ]);
            }
            setSheet(false);
          }}
        />
      )}

      {undo && (
        <div
          role="status"
          className="fixed bottom-[150px] left-4 right-4 max-w-[460px] mx-auto z-50 flex items-center justify-between gap-3 rounded-2xl px-4 py-3"
          style={{ background: "#1c1a16", color: "#fff", boxShadow: "0 8px 24px rgba(0,0,0,0.25)" }}
        >
          <span className="text-[13.5px] truncate">✓ סומן כבוצע: {undo.title}</span>
          <button onClick={() => toggle(undo.id)} className="shrink-0 text-[13.5px] font-black" style={{ color: "#ffb259" }}>ביטול</button>
        </div>
      )}

      {instMain && !changingInst && typeof window !== "undefined" && !localStorage.getItem("enrollment-doc-path") && (
        <EnrollNudge short={instMain.split(" — ")[0]} />
      )}

      <BottomNav />
    </div>
  );
}

/*
  קו הסיום (נתי 25.8 · 30.12) — רק אחרי שער המוסד ורק כל עוד האישור לא הועלה.
  היה פס צף שכיסה טקסט בגלילה. עכשיו: בטלפון כפתור עגול בפינה שנפתח בלחיצה (כמו וואטסאפ),
  ובמחשב רחב — כרטיס בשוליים הריקים, מחוץ לעמודת התוכן.
*/
function EnrollNudge({ short }: { short: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Link
        href="/enroll"
        className="hidden min-[1320px]:flex fixed left-6 bottom-8 w-[220px] flex-col gap-1.5 p-4 rounded-2xl z-30"
        style={{ background: "#fff", border: "1px solid rgba(2,62,138,0.16)", boxShadow: "0 6px 24px rgba(2,62,138,0.12)" }}
      >
        <span className="text-[14px] font-black" style={{ color: NAVY }}>🎓 נרשמת ל{short}?</span>
        <span className="text-[12.5px]" style={{ color: "#5c574e", lineHeight: 1.5 }}>עדכן/י אותנו — ועבור/י לשלב האחרון</span>
        <span className="text-[13px] font-bold" style={{ color: ORANGE }}>לשלב 6 ←</span>
      </Link>
      <div className="min-[1320px]:hidden fixed left-4 bottom-[88px] z-40 flex items-center gap-2">
        {open && (
          <Link
            href="/enroll"
            className="rounded-2xl px-4 py-2.5 text-[13px] font-bold leading-snug"
            style={{ background: "#fff", color: NAVY, border: `1.5px solid ${NAVY}`, boxShadow: "0 6px 20px rgba(0,0,0,0.2)", maxWidth: "calc(100vw - 96px)" }}
          >
            נרשמת ל{short}? <span style={{ color: ORANGE }}>לשלב האחרון ←</span>
          </Link>
        )}
        <button
          onClick={() => setOpen(!open)}
          aria-label={open ? "לסגור" : "נרשמת ללימודים? לשלב האחרון"}
          aria-expanded={open}
          className="w-[52px] h-[52px] rounded-full text-[22px] flex items-center justify-center shrink-0"
          /* כתום עם טבעת לבנה: כחול נבלע על כרטיס העוגן הכחול (30.12) */
          style={{ background: open ? "#fff" : ORANGE, color: open ? NAVY : "#fff", border: open ? `2px solid ${NAVY}` : "2.5px solid #fff", boxShadow: "0 6px 20px rgba(0,0,0,0.22)" }}
        >
          {open ? "✕" : "🎓"}
        </button>
      </div>
    </>
  );
}

// ─── 2a — מסך פתיחה ───────────────────────────────────────────────────────────

function Intro({ onStart }: { onStart: () => void }) {
  /* מסך הפתיחה של השלב — מספר השלבים נגזר מהקוהורט ולא מוקלד */
  const [planCohort, setPlanCohort] = useState<CohortId>("main");
  useEffect(() => { try { setPlanCohort(cachedCohort()); } catch { /* ignore */ } }, []);
  const seen = typeof window !== "undefined" && !!localStorage.getItem(LS.intro);
  return (
    <div className="min-h-screen flex flex-col" style={{ background: NAVY, color: "#fff" }} dir="rtl">
      <div className="max-w-[560px] w-full mx-auto flex-1 flex flex-col px-6 pt-7 pb-7">
        {/* מקטע לכל שלב — המספר נגזר מהקוהורט, כי לבוגרים יש חמישה */}
        <div className="flex gap-1.5">
          {Array.from({ length: stageCountFor(planCohort) }, (_, i) => i + 1).map(n => {
            const here = stageNumFor(planCohort, 5);
            return (
              <div
                key={n}
                style={{
                  width: 26, height: 4, borderRadius: 999,
                  background: n <= here ? ORANGE : "rgba(255,255,255,0.25)",
                  opacity: n < here ? 0.55 : 1,
                }}
              />
            );
          })}
        </div>

        <div className="text-[13px] font-bold mt-[22px]" style={{ color: ORANGE, letterSpacing: "0.04em" }}>
          שלב {stageNumFor(planCohort, 5)} מתוך {stageCountFor(planCohort)}
        </div>

        <h1 className="text-[30px] font-extrabold mt-2" style={{ lineHeight: 1.25 }}>
          בחרת מסלול.
          <br />
          עכשיו מסדרים את הדרך אליו.
        </h1>

        <div className="flex flex-col gap-3 mt-[22px]">
          {[
            "השלב הזה נמשך כמה חודשים — לא ישיבה אחת. אין מה לסיים היום.",
            "יש כאן ארבעה דברים: המלגות, ההרשמה, הכסף, ואיפה תגור.",
            "לחלק מהם יש תאריך אחרון. את הקרוב תראה בראש המסך בכל פעם שתיכנס.",
          ].map(t => (
            <div key={t} className="flex gap-3">
              <div style={{ width: 8, height: 8, borderRadius: 999, background: ORANGE, marginTop: 8, flexShrink: 0 }} />
              <div className="text-[16px]" style={{ lineHeight: 1.55, color: "#e4ecf7" }}>{t}</div>
            </div>
          ))}
        </div>

        <div className="mt-6 p-[18px] rounded-2xl" style={{ background: "rgba(255,255,255,0.1)" }}>
          <div className="text-[16px] font-extrabold mb-1.5">התוכנית כבר מוכנה</div>
          <div className="text-[15px]" style={{ lineHeight: 1.55, color: "#dbe6f5" }}>
            בנינו אותה ממה שענית בשלב הקודם ומהמוסדות שבחרת. אם משהו לא נכון לך — תמחק אותו.
            זו התוכנית שלך.
          </div>
        </div>

        <div className="flex-1 min-h-[24px]" />

        <button
          onClick={onStart}
          className="w-full py-4 rounded-2xl text-[17px] font-extrabold"
          style={{ background: ORANGE, color: "#fff" }}
        >
          {seen ? "חזרה לתוכנית" : "לראות את התוכנית שלי"}
        </button>
        <div className="text-center text-[14px] mt-2.5" style={{ color: "#a9c1e0" }}>
          לוקח 3 דקות לעבור עליה
        </div>
      </div>
    </div>
  );
}

// ─── 2b — התוכנית שלי ─────────────────────────────────────────────────────────

/**
 * שער המוסד — תחילת שלב 5 (נתי 20.8).
 *
 * פגישה 3 היא נעילת מסלול; השער מתעד את התוצר שלה: מוסד אחד, וגיבוי
 * אופציונלי שמסומן ככזה. אין כאן "עוד לא החלטתי" — מי שמגיע לשער בלי
 * החלטה נמדד (plan_inst_gate בלי institution_committed) ועולה לרכזת:
 * יציאה מפגישת נעילה בלי מוסד היא אולי הסיגנל החזק במערכת.
 */
function InstGate({ onCommit, initialMain = null, initialBackup = null, onCancel, m3Done = true }: {
  onCommit: (main: string, backup: string | null) => void;
  /** לפני פגישה 3 השער מנוסח ככיוון ולא כהחלטה (30.12) — "יצאת מפגישת הנעילה" נאמר למי שעוד לא היה בה */
  m3Done?: boolean;
  initialMain?: string | null;
  initialBackup?: string | null;
  /** במצב "להחליף מוסד" — חזרה בלי שינוי */
  onCancel?: () => void;
}) {
  const [shortnames, setShortnames] = useState<string[]>([]);
  const [main, setMain] = useState<string | null>(initialMain);
  const [backup, setBackup] = useState<string | null>(initialBackup);
  const [pickingBackup, setPickingBackup] = useState(false);
  /* חיפוש נפרד לכל רשימה (30.12): חיפוש משותף הופיע בשתיהן כשהיו פתוחות יחד */
  const [qMain, setQMain] = useState("");
  const [qBackup, setQBackup] = useState("");

  useEffect(() => {
    if (!initialMain) logEvent("plan_inst_gate", {});
    try {
      const sl = JSON.parse(localStorage.getItem("paths-shortlist") ?? "[]") as { name: string }[];
      setShortnames(sl.map(x => x.name));
    } catch { /* ignore */ }
  }, []);

  const allNames = INSTITUTIONS.filter(i => i.status !== "hidden").map(i => i.name);
  const hitsFor = (q: string) => q.trim().length >= 2
    ? allNames.filter(n => n.includes(q.trim()) && n !== main && n !== backup).slice(0, 6)
    : [];

  /*
   * הלחיצה יודעת לאיזו רשימה היא שייכת (30.12, באג שנתי מצא): עד היום היא נקבעה לפי
   * "האם אנחנו באמצע בחירת גיבוי" — ואחרי "החלפה" של הראשי, כל לחיצה ברשימה העליונה
   * נרשמה כגיבוי והראשי נשאר ריק.
   */
  type Role = "main" | "backup";
  const choose = (name: string, role: Role) => {
    if (role === "backup") { setBackup(name); setPickingBackup(false); setQBackup(""); }
    else { setMain(name); setQMain(""); if (name === backup) setBackup(null); }
  };

  const Chip = ({ name, fromList, role }: { name: string; fromList?: boolean; role: Role }) => (
    <button
      onClick={() => choose(name, role)}
      className="w-full rounded-xl px-4 py-3 text-right flex items-center gap-3 active:scale-[0.99] transition-transform"
      style={{ background: "#fff", border: "1px solid rgba(2,62,138,0.22)" }}
    >
      {/* עיגול בחירה — שהשורה תיראה כאפשרות ולא כשורת מידע (30.12) */}
      <span aria-hidden className="shrink-0 w-[18px] h-[18px] rounded-full" style={{ border: "2px solid rgba(2,62,138,0.35)" }} />
      <span className="text-[13.5px] font-bold" style={{ color: NAVY }}>{name}</span>
      {fromList && (
        <span className="text-[10.5px] font-bold mr-2 px-2 py-0.5 rounded-full" style={{ background: "rgba(251,133,0,0.12)", color: "#92400e" }}>
          מהרשימה שלך
        </span>
      )}
    </button>
  );

  const options = (exclude: (string | null)[], role: Role) => {
    const q = role === "main" ? qMain : qBackup;
    const setQ = role === "main" ? setQMain : setQBackup;
    return (
    <>
      {shortnames.filter(n => !exclude.includes(n)).map(n => <Chip key={n} name={n} fromList role={role} />)}
      <input
        value={q}
        onChange={e => setQ(e.target.value)}
        placeholder="או חיפוש בכל המוסדות…"
        className="w-full rounded-xl px-4 py-3 text-[13.5px]"
        style={{ background: "#fff", border: "1px solid rgba(0,0,0,0.12)" }}
      />
      {hitsFor(q).map(n => <Chip key={n} name={n} role={role} />)}
    </>
    );
  };

  return (
    <div className="pt-4 px-4 pb-6 flex flex-col gap-4">
      <div className="px-1">
        <h1 className="text-[22px] font-extrabold" style={{ color: NAVY }}>{m3Done ? "עם מה יוצאים לדרך?" : "לאיזה מוסד הכי קרוב לך עכשיו?"}</h1>
        <p className="text-[15px] mt-1.5" style={{ color: "#5c574e", lineHeight: 1.6 }}>
          {m3Done
            ? "יצאת מפגישת הנעילה עם מוסד — נסמן אותו, וכל התוכנית תיבנה סביבו: ההרשמה, המלגות והחשבון."
            : "מסמנים כיוון, כדי שהמלגות והחשבון יתאימו לו כבר עכשיו. את הבחירה הסופית סוגרים בפגישה עם הרכז/ת, ואפשר להחליף מוסד בכל רגע."}
        </p>
      </div>

      {/* שני חלקים גלויים מההתחלה (30.12): הגיבוי היה מוסתר עד שנבחר ראשי, ואיש לא ידע שהוא קיים */}
      <section className="flex flex-col gap-2.5">
        <div className="text-[13px] font-black px-1" style={{ color: NAVY }}>מוסד ראשי</div>
        {!main ? options([backup], "main") : (
          <div className="p-4 rounded-[14px]" style={{ background: "rgba(2,62,138,0.05)", border: "1.5px solid rgba(2,62,138,0.2)" }}>
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-3">
                <span aria-hidden className="shrink-0 w-[18px] h-[18px] rounded-full" style={{ border: `5px solid ${NAVY}` }} />
                <span className="text-[15px] font-extrabold" style={{ color: NAVY }}>{main}</span>
              </span>
              <button onClick={() => { setMain(null); setPickingBackup(false); setQBackup(""); }} className="text-[11.5px] font-bold" style={{ color: "rgba(0,0,0,0.45)" }}>החלפה</button>
            </div>
          </div>
        )}
      </section>

      <section className="flex flex-col gap-2.5">
        <div className="text-[13px] font-black px-1" style={{ color: main ? NAVY : "rgba(0,0,0,0.35)" }}>
          מוסד גיבוי <span className="font-bold" style={{ color: "#8a8377" }}>· רשות</span>
        </div>
        {!main ? (
          <div className="px-4 py-3 rounded-[14px] text-[12.5px]" style={{ background: "rgba(0,0,0,0.03)", border: "1px dashed rgba(0,0,0,0.14)", color: "#8a8377", lineHeight: 1.6 }}>
            נפתח אחרי שבוחרים מוסד ראשי. אם משהו לא מסתדר עם הראשון — הגיבוי מקבל משימת הרשמה משלו.
          </div>
        ) : backup ? (
          <div className="p-4 rounded-[14px]" style={{ background: "#fff", border: "1px dashed rgba(0,0,0,0.18)" }}>
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-3">
                <span aria-hidden className="shrink-0 w-[18px] h-[18px] rounded-full" style={{ border: "5px solid #8a8377" }} />
                <span className="text-[14px] font-bold" style={{ color: "#5c574e" }}>{backup}</span>
              </span>
              <button onClick={() => setBackup(null)} className="text-[11.5px] font-bold" style={{ color: "rgba(0,0,0,0.45)" }}>הסרה</button>
            </div>
          </div>
        ) : pickingBackup ? (
          <>
            {options([main], "backup")}
            <button onClick={() => { setPickingBackup(false); setQBackup(""); }} className="text-[12px] font-bold" style={{ color: "rgba(0,0,0,0.45)" }}>בעצם לא צריך</button>
          </>
        ) : (
          <button onClick={() => setPickingBackup(true)} className="w-full rounded-xl px-4 py-3 text-right text-[13px] font-bold" style={{ background: "#fff", border: "1px dashed rgba(2,62,138,0.3)", color: NAVY }}>
            + להוסיף מוסד גיבוי
          </button>
        )}
      </section>

      <button
        onClick={() => main && onCommit(main, backup)}
        disabled={!main}
        className="w-full py-4 rounded-2xl text-white text-[15px] font-black active:scale-[0.98] transition-transform"
        style={{ background: main ? ORANGE : "rgba(0,0,0,0.15)" }}
      >
        {onCancel ? "לשמור את השינוי ←" : "נבנה את התוכנית סביב זה ←"}
      </button>
      {!main && (
        <div className="text-[12.5px] text-center -mt-2" style={{ color: "#8a4d00" }}>קודם בוחרים מוסד ראשי, ואז ממשיכים</div>
      )}
      {onCancel && (
        <button onClick={onCancel} className="text-[12.5px] font-bold" style={{ color: "rgba(0,0,0,0.45)" }}>ביטול — להשאיר כמו שהיה</button>
      )}
      <div className="text-[12px] text-center" style={{ color: "rgba(0,0,0,0.4)" }}>
        הדדליינים של המלגות לא מחכים — טאב ״החשבון״ פתוח גם עכשיו
      </div>
    </div>
  );
}

function PlanView({
  m3Done, anchor, open, done, openMonths, setOpenMonths, showDone, setShowDone,
  onToggle, onOpen, onRemove, onSnooze, onSetDate, onLink, onMoney, onAdd, onIntro,
}: {
  m3Done: boolean;
  anchor: PlanTask | null;
  open: PlanTask[];
  done: PlanTask[];
  openMonths: Record<string, boolean>;
  setOpenMonths: (v: Record<string, boolean>) => void;
  showDone: boolean;
  setShowDone: (v: boolean) => void;
  onToggle: (id: string) => void;
  onRemove: (id: string, reason?: "deleted" | "irrelevant") => void;
  onOpen: (id: string) => void;
  onSnooze: (id: string) => void;
  onSetDate: (id: string, date: string | null) => void;
  onLink: (t: PlanTask) => void;
  onMoney: () => void;
  onAdd: (title: string, date: string | null) => void;
  onIntro: () => void;
}) {
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const [draftDate, setDraftDate] = useState("");
  const [showOverdue, setShowOverdue] = useState(false);
  const [movingId, setMovingId] = useState<string | null>(null);
  /* עבר המועד — קבוצה נפרדת שמחכה להחלטה (30.12), לא חלק מהחודשים */
  const overdue = useMemo(() => open.filter(t => t.area !== "registration" && isOverdue(t)), [open]);

  /** קיבוץ לפי חודש, ולא לפי תחום — כדי שתחום בלי משימות החודש לא יופיע כשורה ריקה */
  const groups = useMemo(() => {
    /* ההרשמה תמיד למעלה: תנאי מקדים, לא "משימה בלי תאריך" (נתי 20.8) */
    const pinned = open.filter(t => t.area === "registration");
    const rest = open.filter(t => t.area !== "registration" && !isOverdue(t));
    const withDue = rest.filter(t => whenOf(t)).sort((a, b) => (whenOf(a)! < whenOf(b)! ? -1 : 1));
    const noDue = rest.filter(t => !whenOf(t));
    const map = new Map<string, PlanTask[]>();
    for (const t of withDue) {
      const k = monthKey(whenOf(t)!);
      map.set(k, [...(map.get(k) ?? []), t]);
    }
    const sorted = [...map.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1));
    if (noDue.length) sorted.push(["none", noDue]);
    if (pinned.length) sorted.unshift(["pinned", pinned]);
    return sorted;
  }, [open]);

  const todayKey = monthKey(new Date().toISOString());

  return (
    <div className="pt-4">
      <div className="px-5 flex items-baseline justify-between mb-3">
        <h1 className="text-[22px] font-extrabold" style={{ color: NAVY }}>התוכנית שלי</h1>
        <button onClick={onIntro} className="text-[12.5px] font-bold" style={{ color: NAVY, opacity: 0.7 }}>
          מה זה השלב הזה?
        </button>
      </div>

      {/*
        המסך אומר מה פתוח ומה נסגר בפגישה, במקום להיראות כאילו
        הכל פתוח. זה ההפך מ-"אתה עוד לא מוכן": הדחוף נמסר לו עכשיו,
        ומה שקובע נשמר לרכז/ת.
      */}
      {!m3Done && (
        <div className="mx-4 mb-3 px-4 py-3 rounded-2xl text-[13px] leading-[1.7]"
          style={{ background: "rgba(251,133,0,0.08)", border: "1px solid rgba(251,133,0,0.25)", color: "#8a4d00" }}>
          <span className="font-black">המלגות פתוחות עכשיו</span> — לחלקן יש תאריך אחרון, ולא כדאי לחכות לפגישה.
          {" "}את ההרשמה עצמה סוגרים יחד עם הרכז/ת בפגישה — רישום למוסד הלא נכון עולה כסף וזמן לתקן.
        </div>
      )}

      {/* כרטיס עוגן — פעולה אחת. לעולם לא נעלם */}
      {anchor ? (
        <div className="mx-4 p-[18px] rounded-[18px] flex flex-col gap-3" style={{ background: NAVY, color: "#fff" }}>
          <div className="flex items-center gap-2.5">
            {anchor.due && (
              <span
                className="px-2.5 py-1 rounded-full text-[12px] font-bold"
                style={{ background: daysUntil(new Date(anchor.due)) <= 7 ? RED : "rgba(255,255,255,0.16)" }}
              >
                {dueText(anchor.due)}
              </span>
            )}
            <span className="text-[12px]" style={{ color: "#b9cdea" }}>
              {anchor.area === "registration" ? "העוגן — הכול תלוי בזה" : "הכי דחוף"}
            </span>
          </div>
          <div className="text-[21px] font-extrabold" style={{ lineHeight: 1.3 }}>{anchor.title}</div>
          {anchor.note && (
            <div className="text-[14px]" style={{ lineHeight: 1.55, color: "#dbe6f5" }}>{anchor.note}</div>
          )}
          {!m3Done && anchor.area === "registration" && (
            <div className="text-[13px] px-3 py-2 rounded-lg" style={{ background: "rgba(255,255,255,0.12)", color: "#ffd9a8", lineHeight: 1.6 }}>
              את זה סוגרים בפגישה עם הרכז/ת. עד אז — שווה לבדוק מה צריך להביא ומה מועדי ההרשמה, אבל לא להירשם לבד.
            </div>
          )}
          <div className="flex gap-2.5">
            <button
              onClick={() => (anchor.id === "m-math" ? onMoney() : onToggle(anchor.id))}
              className="flex-1 py-3 rounded-xl text-[15px] font-bold"
              style={{ background: ORANGE }}
            >
              {anchor.id === "m-math" ? "לראות את החשבון" : "סיימתי את זה"}
            </button>
            <button
              onClick={() => onSnooze(anchor.id)}
              className="px-4 py-3 rounded-xl text-[15px]"
              style={{ background: "rgba(255,255,255,0.14)" }}
            >
              אחר כך
            </button>
          </div>
        </div>
      ) : (
        <div
          className="mx-4 p-5 rounded-[18px] text-center"
          style={{ background: "#eef8f3", border: "1px solid #cfe9dd", color: "#08694c" }}
        >
          <div className="text-[16px] font-extrabold mb-1">אין משימות פתוחות</div>
          <div className="text-[14px]">כשיצוץ משהו חדש הוא יופיע כאן.</div>
        </div>
      )}

      {/*
        עבר המועד (נתי 30.12). שורה אחת מקופלת למעלה ולא קבוצה בתחתית: למטה איש לא מחליט עליהן,
        והן נשארות סיגנל "דדליין שעבר" אצל הרכז/ת לנצח. כאן הן לא תופסות מקום — אבל מבקשות החלטה אחת.
      */}
      {overdue.length > 0 && (
        <div className="mx-4 mt-4">
          <button
            onClick={() => setShowOverdue(!showOverdue)}
            className="w-full p-3.5 rounded-2xl flex items-center justify-between gap-3 text-right"
            style={{ background: "#fdf3f3", border: "1px solid #f0d5d5" }}
          >
            <span className="text-[14px] font-bold" style={{ color: "#9b2c2c" }}>
              {overdue.length === 1 ? "משימה אחת שהמועד שלה עבר" : `${overdue.length} משימות שהמועד שלהן עבר`} — מה איתן?
            </span>
            <span className="text-[13px] font-bold shrink-0" style={{ color: "#9b2c2c" }}>{showOverdue ? "לסגור" : "לפתוח"}</span>
          </button>
          {showOverdue && (
            <div className="flex flex-col gap-2.5 mt-2.5">
              {overdue.map(t => (
                <div key={t.id} className="p-3.5 rounded-[14px] flex flex-col gap-2" style={{ background: "#fff", border: "1px solid #f0d5d5" }}>
                  <div className="text-[15px] font-bold" style={{ color: "#1c1a16" }}>{t.title}</div>
                  <div className="text-[12.5px]" style={{ color: RED }}>
                    {t.plannedAt && t.due && isoDay(t.plannedAt) !== isoDay(t.due)
                      ? `תכננת ל-${fmtDay(t.plannedAt)}${isOfficial(t) ? ` · המועד הרשמי ${fmtDay(t.due)}` : ""}`
                      : `המועד היה ${fmtDay(whenOf(t)!)}`}
                  </div>
                  {movingId === t.id ? (
                    <label className="flex items-center gap-2 text-[13px]" style={{ color: "#5c574e" }}>
                      תאריך חדש:
                      <input
                        type="date"
                        min={ymd()}
                        autoFocus
                        onChange={e => { if (e.target.value) { onSetDate(t.id, e.target.value); setMovingId(null); } }}
                        className="p-2 rounded-lg text-[14px]"
                        style={{ border: "1px solid #d8d2c6" }}
                      />
                      <button onClick={() => setMovingId(null)} className="text-[12px]" style={{ color: "#a8a196" }}>ביטול</button>
                    </label>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      <button onClick={() => onToggle(t.id)} className="px-3 py-2 rounded-xl text-[13px] font-bold text-white" style={{ background: GREEN }}>סיימתי</button>
                      <button onClick={() => onRemove(t.id, "irrelevant")} className="px-3 py-2 rounded-xl text-[13px] font-bold" style={{ background: "#f4f1ea", color: "#5c574e" }}>כבר לא רלוונטי</button>
                      <button onClick={() => setMovingId(t.id)} className="px-3 py-2 rounded-xl text-[13px] font-bold" style={{ background: "rgba(2,62,138,0.07)", color: NAVY }}>להזיז</button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="px-5 pt-6 pb-2.5 text-[13px] font-bold" style={{ color: "#8a8377", letterSpacing: "0.04em" }}>
        כל התוכנית
      </div>

      <div className="px-4 flex flex-col gap-5">
        {groups.map(([key, items]) => {
          const isNow = key === todayKey;
          const isNone = key === "none";
          const isPinned = key === "pinned";
          const far = !isNow && !isNone && key > todayKey && items.length > 0 && openMonths[key] !== true
            && [...groups].findIndex(g => g[0] === key) > 1;

          return (
            <div key={key}>
              <div className="flex items-center gap-2.5 mb-2.5">
                <div
                  style={{
                    width: 10, height: 10, borderRadius: 999,
                    background: isPinned ? NAVY : isNone ? "#cfc9bd" : isNow ? RED : "#fb8500",
                  }}
                />
                <div className="text-[17px] font-extrabold" style={{ color: "#1c1a16" }}>
                  {isPinned ? "העוגן — ההרשמה עצמה" : isNone ? "בלי תאריך" : monthLabel(key)}
                </div>
                <div className="text-[13px]" style={{ color: "#8a8377" }}>
                  {isPinned ? "תנאי לכל השאר" : isNow ? "החודש" : isNone ? "מתי שנוח" : ""}
                </div>
              </div>

              {far ? (
                <button
                  onClick={() => setOpenMonths({ ...openMonths, [key]: true })}
                  className="w-full p-4 rounded-2xl flex items-center justify-between"
                  style={{ background: "#f6f3ec", border: "1px dashed #ddd6c8" }}
                >
                  <span className="text-[14px]" style={{ color: "#7a746a" }}>{items.length === 1 ? "משימה אחת" : `${items.length} משימות`}</span>
                  <span className="text-[14px] font-bold" style={{ color: NAVY }}>לפתוח</span>
                </button>
              ) : (
                <div
                  className="flex flex-col gap-2.5"
                  style={{
                    borderRight: `2px solid ${isNow ? "#f0d5d5" : BORDER}`,
                    marginRight: 4,
                    paddingRight: 16,
                  }}
                >
                  {items.map(t => (
                    <TaskRow
                      key={t.id} task={t} compact={!isNow && !isNone}
                      canDelete={t.id !== anchor?.id || t.area !== "registration"}
                      onToggle={onToggle} onOpen={onOpen} onRemove={onRemove} onSetDate={onSetDate} onLink={onLink}
                    />
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* "כבר סגור" — בתחתית, מקופל, ירוק. ראיה להתקדמות בלי לדחוף את הדחוף למטה */}
      {done.length > 0 && (
        <div className="mx-4 mt-5">
          <button
            onClick={() => setShowDone(!showDone)}
            className="w-full p-4 rounded-2xl flex items-center justify-between"
            style={{ background: "#eef8f3", border: "1px solid #cfe9dd" }}
          >
            <span className="text-[14px] font-bold" style={{ color: "#08694c" }}>
              כבר סגור · {done.length}
            </span>
            <span className="text-[14px] font-bold" style={{ color: GREEN }}>
              {showDone ? "לסגור" : "לפתוח"}
            </span>
          </button>
          {showDone && (
            <div className="flex flex-col gap-2 mt-2.5">
              {/* "להחזיר" גלוי (30.12) — עד היום לחיצה על השורה החזירה אותה, בלי שום רמז שזה אפשרי */}
              <div className="text-[12px] px-1" style={{ color: "#8a8377" }}>סימנת בטעות? ״להחזיר״ מחזיר את המשימה לתוכנית.</div>
              {done.map(t => (
                <div
                  key={t.id}
                  className="p-3 rounded-xl flex items-center gap-2.5"
                  style={{ background: "#fff", border: `1px solid ${BORDER}` }}
                >
                  <span style={{ color: GREEN }}>✓</span>
                  <span className="flex-1 text-[14px]" style={{ color: "#7a746a", textDecoration: "line-through" }}>
                    {t.title}
                  </span>
                  <button onClick={() => onToggle(t.id)} className="shrink-0 text-[12.5px] font-bold px-2.5 py-1.5 rounded-lg" style={{ background: "rgba(2,62,138,0.07)", color: NAVY }}>
                    ↩ להחזיר
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* הוספה */}
      <div className="mx-4 mt-4 mb-5">
        {adding ? (
          <div className="p-4 rounded-2xl flex flex-col gap-2.5" style={{ background: "#fff", border: `1px solid ${BORDER}` }}>
            <input
              autoFocus
              value={draft}
              onChange={e => setDraft(e.target.value)}
              placeholder="מה צריך לעשות?"
              className="w-full p-3 rounded-xl text-[15px] outline-none"
              style={{ border: "1px solid #d8d2c6" }}
            />
            <label className="flex items-center gap-2.5 text-[13.5px]" style={{ color: "#5c574e" }}>
              עד מתי? <span style={{ color: "#a8a196" }}>(לא חובה)</span>
              <input
                type="date"
                value={draftDate}
                onChange={e => setDraftDate(e.target.value)}
                className="flex-1 p-2.5 rounded-xl text-[14px]"
                style={{ border: "1px solid #d8d2c6" }}
              />
            </label>
            <div className="flex gap-2.5">
              <button
                onClick={() => {
                  if (draft.trim()) onAdd(draft.trim(), draftDate || null);
                  setDraft("");
                  setDraftDate("");
                  setAdding(false);
                }}
                className="flex-1 py-3 rounded-xl text-[15px] font-bold text-white"
                style={{ background: ORANGE }}
              >
                להוסיף
              </button>
              <button onClick={() => setAdding(false)} className="px-4 py-3 rounded-xl text-[15px]" style={{ background: "#f4f1ea" }}>
                ביטול
              </button>
            </div>
          </div>
        ) : (
          <button
            onClick={() => setAdding(true)}
            className="w-full p-3.5 rounded-2xl text-[14px] font-bold"
            style={{ border: "1px dashed #ddd6c8", color: "#8a8377" }}
          >
            להוסיף משימה
          </button>
        )}
      </div>
    </div>
  );
}

/*
  שורת משימה — אחת לכל החודשים (30.12). עד היום בחודשים הבאים לא הייתה תיבת סימון ולא מחיקה:
  אבל דדליין אומר "עד", לא "בחודש הזה". "פרטים" פותח את כל מה שידוע: על המלגה, קישור, תאריך, מחיקה.
*/
function TaskRow({
  task, compact, canDelete, onToggle, onOpen, onRemove, onSetDate, onLink,
}: {
  task: PlanTask;
  compact: boolean;
  canDelete: boolean;
  onToggle: (id: string) => void;
  onOpen: (id: string) => void;
  onRemove: (id: string, reason?: "deleted" | "irrelevant") => void;
  onSetDate: (id: string, date: string | null) => void;
  onLink: (t: PlanTask) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const when = whenOf(task);
  const urgent = when ? daysUntil(new Date(when)) <= 7 : false;
  const official = isOfficial(task);

  // פתיחה נספרת, סגירה לא — מה שמעניין הוא כמה פעמים חזר אליה
  const handleExpand = () => {
    if (!expanded) onOpen(task.id);
    setExpanded(!expanded);
  };

  return (
    <div
      className="p-3.5 rounded-[14px] flex gap-3"
      style={{ background: "#fff", border: `1px solid ${urgent && !compact ? "#f3d2d2" : BORDER}` }}
    >
      <button
        onClick={() => onToggle(task.id)}
        aria-label="סימון כבוצע"
        className="shrink-0 flex items-center justify-center"
        style={{ width: 44, height: 44, marginRight: -11, marginTop: -11, marginBottom: -11 }}
      >
        <span style={{ width: 22, height: 22, borderRadius: 7, border: "2px solid #d8d2c6", display: "block" }} />
      </button>
      <div className="flex-1 flex flex-col gap-1.5 min-w-0">
        <button onClick={handleExpand} className="text-right text-[15.5px] font-bold" style={{ color: "#1c1a16" }}>
          {task.title}
        </button>
        {(task.due || task.plannedAt) && (
          <div className="text-[12.5px] font-semibold flex flex-wrap gap-x-2" style={{ color: urgent ? RED : "#7a746a" }}>
            {official && task.due ? (
              <>
                <span>מועד רשמי · {dueText(task.due)}</span>
                {task.plannedAt && <span style={{ color: NAVY }}>· אני עושה את זה: {fmtDay(task.plannedAt)}</span>}
              </>
            ) : (
              <span>{dueText(when!)}</span>
            )}
          </div>
        )}
        {!compact && task.note && (
          <div className="text-[13px]" style={{ color: "#5c574e", lineHeight: 1.55 }}>{task.note}</div>
        )}
        {task.id.endsWith("-olim") && <OlimCheck onNo={() => onRemove(task.id, "irrelevant")} />}
        <div className="flex items-center gap-3 mt-0.5">
          <span className="px-2.5 py-[3px] rounded-full text-[11px] font-bold" style={{ background: "#f4f1ea", color: "#7a746a" }}>
            {AREA_LABEL[task.area]}
          </span>
          <button onClick={handleExpand} className="text-[12.5px] font-bold" style={{ color: NAVY }} aria-expanded={expanded}>
            {expanded ? "פחות ▴" : "פרטים ▾"}
          </button>
        </div>
        {expanded && (
          <TaskDetails task={task} showNote={compact} canDelete={canDelete} onRemove={onRemove} onSetDate={onSetDate} onLink={onLink} />
        )}
      </div>
    </div>
  );
}

function DetailLine({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="text-[13px]" style={{ color: "#3f3b35", lineHeight: 1.6 }}>
      <span className="font-black" style={{ color: "#8a8377" }}>{label}: </span>{children}
    </div>
  );
}

/* כל מה שידוע על המשימה (נתי 30.12) — על המלגה או על המוסד, קישור עם תאריך הבדיקה, תאריך ומחיקה */
function TaskDetails({ task, showNote, canDelete, onRemove, onSetDate, onLink }: {
  task: PlanTask;
  showNote: boolean;
  canDelete: boolean;
  onRemove: (id: string, reason?: "deleted" | "irrelevant") => void;
  onSetDate: (id: string, date: string | null) => void;
  onLink: (t: PlanTask) => void;
}) {
  const f = fundingOf(task);
  const inst = instOf(task);
  const official = isOfficial(task);
  const fr = f ? freshness(f.verified) : inst ? freshness(inst.verified) : null;
  const notVerified = f?.status === "needs-check";
  const dateVal = official ? (task.plannedAt ? isoDay(task.plannedAt) : "") : (task.due ? isoDay(task.due) : "");
  const link = f?.link || inst?.link || "";
  const short = inst?.name.split(" — ")[0];

  return (
    <div className="mt-1.5 p-3 rounded-xl flex flex-col gap-2" style={{ background: "#faf8f3", border: `1px solid ${BORDER}` }}>
      {/* ההערה של משימת מלגה היא בדרך כלל "מה זה" או "שימו לב" — לא מציגים פעמיים */}
      {showNote && task.note && task.note !== f?.what && task.note !== f?.catch && (
        <div className="text-[13px]" style={{ color: "#5c574e", lineHeight: 1.6 }}>{task.note}</div>
      )}

      {f && (
        <>
          {f.what && (showNote || task.note !== f.what) && <DetailLine label="מה זה">{f.what}</DetailLine>}
          {f.who && <DetailLine label="למי">{f.who}</DetailLine>}
          {(f.amount || f.amountNote) && (
            <DetailLine label="סכום">
              {f.amount ? `${f.amount.toLocaleString("he-IL")} ₪` : ""}{f.amount && f.amountNote ? " · " : ""}{f.amountNote ?? ""}
            </DetailLine>
          )}
          {f.covers && f.covers.length > 0 && <DetailLine label="מה מכסה">{f.covers.join(" · ")}</DetailLine>}
          {f.windowNote && <DetailLine label="מתי">{f.windowNote}</DetailLine>}
          {f.annualHours ? <DetailLine label="התחייבות">{f.annualHours} שעות התנדבות בשנה</DetailLine> : null}
          {f.docs.length > 0 && (
            <DetailLine label="מה צריך להגיש">
              {/* הקודים מתורגמים מ-DOC_CATALOG — עד 30.12 הוצגו "id · discharge" */}
              {f.docs.map(d => DOC_CATALOG.find(c => c.id === d)?.name ?? d).join(" · ")}
            </DetailLine>
          )}
          {f.catch && (showNote || task.note !== f.catch) && <DetailLine label="שימו לב">{f.catch}</DetailLine>}
        </>
      )}

      {inst && (
        <>
          {inst.support && <DetailLine label="יחידת התמיכה">{inst.support}</DetailLine>}
          <div className="text-[12.5px] px-2.5 py-2 rounded-lg" style={{ background: "rgba(251,133,0,0.08)", color: "#8a4d00", lineHeight: 1.6 }}>
            בשיחה — לבקש את <b>יחידת התמיכה</b>, לא את מדור הרישום. מדור הרישום לא מכיר מסלולי קבלה חלופיים.
          </div>
        </>
      )}

      {link && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <a
            href={link}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => onLink(task)}
            className="text-[13.5px] font-bold underline underline-offset-2"
            style={{ color: NAVY }}
          >
            {f ? "לאתר המלגה ↗" : `לאתר ${short} ↗`}
          </a>
          {fr && <span className="text-[11.5px]" style={{ color: fr.color }}>{notVerified ? "⚠︎ לא אומת — לבדוק עם הרכז/ת" : `נבדק אצלנו · ${fr.label.replace("עודכן ", "")}`}</span>}
        </div>
      )}

      {task.area !== "registration" && (
        <label className="flex flex-wrap items-center gap-2 text-[13px]" style={{ color: "#5c574e" }}>
          {official ? "מתי אני עושה את זה:" : "תאריך:"}
          <input
            type="date"
            value={dateVal}
            max={official && task.due ? isoDay(task.due) : undefined}
            onChange={e => onSetDate(task.id, e.target.value || null)}
            className="p-2 rounded-lg text-[14px]"
            style={{ border: "1px solid #d8d2c6", background: "#fff" }}
          />
          {dateVal && (
            <button onClick={() => onSetDate(task.id, null)} className="text-[12px]" style={{ color: "#a8a196" }}>להסיר</button>
          )}
          {official && task.due && (
            <span className="w-full text-[11.5px]" style={{ color: "#8a8377" }}>המועד הרשמי — {fmtDay(task.due)}. הוא לא משתנה מכאן.</span>
          )}
        </label>
      )}

      {canDelete ? (
        <button onClick={() => onRemove(task.id)} className="self-start text-[12.5px]" style={{ color: "#a8a196" }}>
          למחוק את המשימה
        </button>
      ) : (
        <span className="text-[11.5px]" style={{ color: "#a8a196" }}>משימת העוגן — אי אפשר למחוק אותה. אפשר להחליף מוסד למעלה.</span>
      )}
    </div>
  );
}

/*
  ── המינהל לסטודנטים עולים: שאלה אחת, רק כאן (22.10) ─────────────────────────
  המשימה הופיעה לכולם, והיא רק לעולים. ליוצאי אתיופיה הכלל מקל במיוחד — עד 15
  שנים מקבלת המעמד (בלי שנות השירות) ועד גיל 28 לתואר ראשון — אבל מי שנולד
  בארץ אינו עולה. שאלה בהרשמה הייתה חיכוך לכולם בשביל חלק; כאן היא נשאלת רק
  כשהיא רלוונטית. "לא" מסיר את המשימה; "כן" נשמר כדי שלא תישאל שוב.
*/
function OlimCheck({ onNo }: { onNo: () => void }) {
  const [answered, setAnswered] = useState(false);
  useEffect(() => {
    try { setAnswered(localStorage.getItem("olim-eligible") === "yes"); } catch { /* ignore */ }
  }, []);
  if (answered) return null;
  const btn = "px-3 py-1.5 rounded-lg text-[12.5px] font-bold";
  return (
    <div className="mt-1 p-2.5 rounded-lg" style={{ background: "#f4f1ea" }}>
      <div className="text-[13px] font-bold mb-1.5" style={{ color: "#1c1a16" }}>
        עלית לארץ ב-15 השנים האחרונות (לא כולל שנות השירות)?
      </div>
      <div className="text-[12px] mb-2" style={{ color: "#7a746a", lineHeight: 1.5 }}>
        המינהל מיועד לעולים. ליוצאי אתיופיה — עד 15 שנה מקבלת המעמד, ועד גיל 28 לתואר ראשון.
      </div>
      <div className="flex gap-2">
        <button className={btn} style={{ background: NAVY, color: "#fff" }}
          onClick={() => { try { localStorage.setItem("olim-eligible", "yes"); } catch { /* ignore */ } setAnswered(true); }}>
          כן
        </button>
        <button className={btn} style={{ background: "#fff", color: "#5c574e", border: `1px solid ${BORDER}` }}
          onClick={() => { try { localStorage.setItem("olim-eligible", "no"); } catch { /* ignore */ } onNo(); }}>
          לא — המשימה לא בשבילי
        </button>
      </div>
    </div>
  );
}

// ─── החשבון — מספר במקום הרגעה ────────────────────────────────────────────────

/** עוטף שרושם פתיחה אחת של מסך החשבון — אחד ממדדי שלב 5 באנליטיקות */
function MoneyOnce() {
  useEffect(() => { logEvent("plan_money_opened"); }, []);
  return <MoneyView />;
}


/**
 * חשבון השעות — התאום של חשבון הכסף.
 *
 * כמעט לכל מלגה יש מחיר בזמן: רוטשילד עשר שעות שבועיות, ISEF שעתיים,
 * פר״ח מאה שעות בשנה. אף אחד לא סופר אותן יחד, ולכן מי שצובר שלוש
 * מלגות מגלה באמצע השנה שהתחייב ליותר ממה שיש לו — ואז הוא לא נושר
 * ממלגה אחת, הוא נושר מהלימודים.
 *
 * ההשוואה נעשית מול מה שהוא **עצמו** אמר בשאלון שלב 4 על שעות פנויות,
 * כי סף כללי היה שרירותי. אותו עיקרון של מסך הכסף: מספר, לא הרגעה.
 */
function HoursAccount({ picked }: { picked: string[] }) {
  const [apps, setApps] = useState<Record<string, string>>({});
  const [freeHours, setFreeHours] = useState<number | null>(null);

  useEffect(() => {
    try {
      setApps(JSON.parse(localStorage.getItem("plan-apps") ?? "{}"));
      const quiz = JSON.parse(localStorage.getItem("paths-quiz") ?? "{}");
      const map: Record<string, number> = { A: 10, B: 20, C: 30 };
      if (quiz.time) setFreeHours(map[quiz.time as string] ?? null);
    } catch { /* ignore */ }
  }, []);

  /* גם מה שהוגש וגם מה שנבחר בחשבון — ההתחייבות נספרת מרגע הכוונה */
  const ids = new Set([
    ...Object.entries(apps).filter(([, st]) => st !== "rejected").map(([id]) => id),
    ...picked,
  ]);
  const active = [...ids]
    .map(id => SCHOLARSHIPS.find(f => f.id === id))
    .filter((f): f is NonNullable<typeof f> => !!f && !!f.annualHours);

  if (active.length === 0) return null;

  const annual = active.reduce((sum, f) => sum + (f.annualHours ?? 0), 0);
  const weekly = Math.round((annual / 40) * 10) / 10;
  const tight = freeHours !== null && weekly > freeHours * 0.4;

  return (
    <div className="p-[18px] rounded-[18px]" style={{ background: "#fff", border: `1px solid ${tight ? "#f0c9c9" : BORDER}` }}>
      <div className="text-[16px] font-extrabold mb-1" style={{ color: NAVY }}>ומה זה עולה בזמן</div>
      <p className="text-[13px] mb-3" style={{ color: "#5c574e", lineHeight: 1.6 }}>
        לרוב המלגות יש מחיר בשעות — התנדבות, חונכות או מפגשים. זה הסכום שלהן יחד.
      </p>
      {active.map(f => (
        <Row key={f.id} label={f.name.split(" — ")[0]} value={`${f.annualHours} שעות בשנה`} />
      ))}
      <Row label="סה״כ" value={`${annual} שעות — כ-${weekly} שעות בשבוע`} bold />
      {tight && (
        <div className="mt-3 p-3 rounded-xl text-[12.5px]" style={{ background: "rgba(220,38,38,0.05)", color: "#991b1b", lineHeight: 1.7 }}>
          <b>שים/י לב:</b> אמרת שיש לך כ-{freeHours} שעות בשבוע ללימודים, וההתחייבויות
          האלה לוקחות כ-{weekly}. זה אפשרי — אבל כדאי לדבר על זה עם הרכז/ת לפני שמגישים,
          ולא באמצע השנה.
        </div>
      )}
    </div>
  );
}

function MoneyView() {
  /*
   * החשבון מותאם למוסד שנבחר בשער (נתי 20.8): שכר הלימוד לפי סוג המוסד,
   * המלגות מסוננות לרלוונטיות, ולחיצה על מלגה מורידה אותה מהחשבון —
   * כולל שעות ההתנדבות המצטברות והתנגשויות שמחייבות ויתור.
   */
  const [instMain, setInstMain] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  /** הערכת מגורים חודשית — קלט של המשתמש, לא מספר שלנו. null = גר/ה בבית */
  const [housing, setHousingState] = useState<number | null>(null);
  const setHousing = (v: number | null) => {
    setHousingState(v);
    try {
      if (v === null) localStorage.removeItem("plan-housing-monthly");
      else localStorage.setItem("plan-housing-monthly", String(v));
    } catch { /* ignore */ }
    logEvent("plan_housing_est", { monthly: String(v ?? 0) });
  };

  useEffect(() => {
    try {
      setInstMain(localStorage.getItem("plan-inst-main"));
      setPicked(JSON.parse(localStorage.getItem("plan-picked") ?? "[]"));
      const h = localStorage.getItem("plan-housing-monthly");
      if (h) setHousingState(Number(h));
    } catch { /* ignore */ }
  }, []);

  const inst = instMain ? INSTITUTIONS.find(i => i.name === instMain) ?? null : null;
  const track = inst?.track ?? "degree";

  const base = track === "degree" ? BUDGETED_TUITION : track === "mahat" ? 10900 : 0;
  const baseLabel =
    track === "degree" ? "שכר לימוד לשנה, במוסד מתוקצב"
    : track === "mahat" ? "שכר לימוד הנדסאים לשנה (יסוד + נלווים)"
    : "עלות ההכשרה";

  const savePicked = (next: string[]) => {
    setPicked(next);
    localStorage.setItem("plan-picked", JSON.stringify(next));
  };
  const togglePick = (id: string) => {
    const on = !picked.includes(id);
    savePicked(on ? [...picked, id] : picked.filter(x => x !== id));
    logEvent("plan_scholarship_pick", { id, on: String(on) });
  };

  /* רלוונטיות: לפי מסלול המוסד, ולפי רשימת המוסדות של המלגה אם הוצהרה */
  const relevantTo = (f: Scholarship): boolean => {
    if (f.tracks && !f.tracks.includes(track)) return false;
    if (inst && f.institutions && f.institutions.length > 0 && !f.institutions.includes(inst.id)) return false;
    /*
      ייעוד 44 — לפי מיקום **המוסד** ברשימת משרד הביטחון, לא לפי מגורים (22.10).
      עד היום הוצגה "רלוונטית לבן-גוריון" ואיפסה את החשבון — ובן-גוריון באר
      שבע בכלל לא ברשימה (רק קמפוס אילת). `priority44` חסר ⇐ לא מזכה.
    */
    if (f.id === "yeud44" && inst && !inst.priority44) return false;
    return true;
  };
  const relevant = SCHOLARSHIPS.filter(relevantTo);
  const others = SCHOLARSHIPS.filter(f => !relevantTo(f));

  /*
    מלגה שהמועד שלה כבר עבר השנה (22.10): נשארת ברשימה ומסומנת "לשנה הבאה",
    אבל **לא נספרת בחשבון**. כשנספרה, משתתף שמתחיל עכשיו ראה "0 ₪" על סמך
    מלגה שכבר לא יקבל. הסתרה גמורה הייתה גרועה יותר — למי שמתחיל בשנה הבאה
    היא רלוונטית, ומלגה מוסתרת היא מלגה שלא ידע עליה.
  */
  const missedThisYear = (f: Scholarship) => {
    if (!f.closesAt) return false;
    if (windowOpenNow(f)) return false; // חלון פתוח עכשיו — גם אם נסגר בינואר הבא (מיל-go!, 21.12)
    return nextOccurrence(f.closesAt.d, f.closesAt.m).getFullYear() > new Date().getFullYear();
  };
  const pickedItems = picked
    .map(id => SCHOLARSHIPS.find(f => f.id === id))
    .filter((f): f is Scholarship => !!f);
  const missedPicked = pickedItems.filter(missedThisYear);
  const covered = pickedItems.filter(f => !missedThisYear(f)).reduce((sum, f) => sum + (f.amount ?? 0), 0);
  const unknownAmount = pickedItems.filter(f => !f.amount);
  const gap = Math.max(0, base - covered);

  const conflicts = EXCLUSIONS.filter(e => picked.includes(e.a) && picked.includes(e.b));
  const nameOf = (id: string) => SCHOLARSHIPS.find(f => f.id === id)?.name.split(" — ")[0] ?? id;

  const Card = (f: Scholarship, dimmed: boolean) => {
    const closes = f.closesAt ? nextOccurrence(f.closesAt.d, f.closesAt.m) : null;
    const d = closes ? daysUntil(closes) : null;
    /*
      nextOccurrence מגלגל לשנה הבאה, ולכן מלגה שנסגרה מוצגת
      כ"בעוד 350 יום". זה נכון — ומטעה: מי שמתחיל השנה קורא
      "יש לי המון זמן" בזמן שלשנה א׳ שלו החלון כבר נסגר. זו מלגה
      ששווה שנה שלמה, ולכן אומרים את זה במפורש במקום לסמוך על השנה.
    */
    const missedWindow = !!closes && missedThisYear(f); // כולל "פתוח עכשיו" (21.12)
    const on = picked.includes(f.id);
    return (
      <div
        key={f.id}
        onClick={() => !dimmed && togglePick(f.id)}
        className="p-4 rounded-[14px] cursor-pointer select-none"
        style={{
          background: on ? "rgba(5,150,105,0.05)" : "#fff",
          border: on ? "1.5px solid rgba(5,150,105,0.45)" : `1px solid ${d !== null && d <= 14 ? "#f3d2d2" : BORDER}`,
          opacity: dimmed ? 0.55 : 1,
        }}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="text-[16px] font-bold" style={{ color: "#1c1a16" }}>
            {on ? "✓ " : ""}{f.name}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {on && (
              <span className="px-2 py-1 rounded-full text-[11.5px] font-black" style={{ background: GREEN, color: "#fff" }}>
                {f.amount ? `− ${f.amount.toLocaleString("he-IL")} ₪` : "ללא סכום ידוע"}
              </span>
            )}
            {closes ? (
              <span
                className="px-2.5 py-1 rounded-full text-[11.5px] font-bold"
                style={{
                  background: d !== null && d <= 14 ? RED : "#f4f1ea",
                  color: d !== null && d <= 14 ? "#fff" : "#7a746a",
                }}
              >
                {dueText(closes.toISOString())}
              </span>
            ) : null}
          </div>
        </div>
        <div className="text-[13.5px] mt-1.5" style={{ color: "#5c574e", lineHeight: 1.55 }}>{f.what}</div>
        {missedWindow && closes && (
          <div className="text-[13px] mt-1.5 px-2.5 py-2 rounded-lg" style={{ background: "#fff7ec", color: "#8a4d00", lineHeight: 1.55 }}>
            לשנה הבאה: המועד השנה עבר ב-{f.closesAt!.d}.{f.closesAt!.m}, והבא ב-{f.closesAt!.d} ב{MONTHS[f.closesAt!.m - 1]} {closes.getFullYear()}.
            {" "}אם מתחילים ללמוד השנה — היא לא נספרת בחשבון. שווה לשאול את הרכז/ת אם יש חריגה או מסלול אחר.
          </div>
        )}
        {f.windowNote && <div className="text-[13px] mt-1.5" style={{ color: "#8a8377" }}>{f.windowNote}</div>}
        {f.catch && !dimmed && (
          <div className="text-[13.5px] mt-2 p-2.5 rounded-lg" style={{ background: "#fff7ec", color: "#8a4d00", lineHeight: 1.55 }}>
            {f.catch}
          </div>
        )}
        {f.status === "needs-check" && (
          <div className="text-[12.5px] mt-2" style={{ color: "#8a8377" }}>⚠︎ הפרטים לא אומתו מול הגוף עצמו — לשאול את הרכז/ת</div>
        )}
        {!on && !dimmed && (
          <div className="text-[11.5px] mt-2 font-bold" style={{ color: NAVY, opacity: 0.6 }}>לחיצה מוסיפה לחשבון +</div>
        )}
      </div>
    );
  };

  return (
    <div className="pt-4 px-4 pb-6 flex flex-col gap-4">
      <div className="px-1">
        <h1 className="text-[22px] font-extrabold" style={{ color: NAVY }}>כמה זה באמת עולה</h1>
        <p className="text-[15px] mt-1.5" style={{ color: "#5c574e", lineHeight: 1.55 }}>
          {inst
            ? `החשבון של ${inst.name.split(" — ")[0]}. `
            : "המספרים כאן הם מה שאומת מול הגופים עצמם. "}
          לחצו על מלגה כדי לראות איך הפער יורד.
        </p>
      </div>

      <div className="p-[18px] rounded-[18px]" style={{ background: "#fff", border: `1px solid ${BORDER}` }}>
        {track === "bootcamp" ? (
          <div className="text-[14px]" style={{ color: "#5c574e", lineHeight: 1.7 }}>
            בהכשרות העלות משתנה לפי קורס — רוב ההכשרות שאנחנו מציגים מסובסדות
            עמוק (980–6,000 ₪, חלקן מהפיקדון). המספר המדויק נמצא בכרטיס הקורס.
          </div>
        ) : (
          <>
            <Row label={baseLabel} value={`${base.toLocaleString("he-IL")} ₪`} />
            {pickedItems.filter(f => f.amount).map(f => (
              <div key={f.id}>
                <div style={{ height: 1, background: BORDER, margin: "10px 0" }} />
                <Row label={`${f.name.split(" — ")[0]} מכסה עד`} value={`− ${f.amount!.toLocaleString("he-IL")} ₪`} tone={GREEN} />
              </div>
            ))}
            <div style={{ height: 1, background: BORDER, margin: "12px 0" }} />
            <Row label="נשאר" value={`${gap.toLocaleString("he-IL")} ₪`} bold />
            {/*
              "הסכום יפורסם" נכתב עד 28.8 באותן ארבע מילים בשלושה מצבים
              שונים לגמרי: מתפרסם בספטמבר (מרום) · ידוע שהוא גדול אבל לא
              אומת (עולים ביחד) · פשוט לא הזנו. `amountNote` כבר מחזיק
              את ההסבר — ורק הוא מאפשר לאדם לדעת אם יש לו מה לחכות לו.
            */}
            {unknownAmount.length > 0 && (
              <div className="text-[12.5px] mt-2 flex flex-col gap-1" style={{ color: "#8a8377", lineHeight: 1.6 }}>
                {unknownAmount.map(f => (
                  <div key={f.id}>
                    <span className="font-bold">{f.name.split(" — ")[0]}</span> —{" "}
                    {f.amountNote ?? "הסכום לא פורסם"}. לכן אינו בחשבון.
                  </div>
                ))}
              </div>
            )}
            {missedPicked.length > 0 && (
              <div className="text-[12.5px] mt-2 flex flex-col gap-1" style={{ color: "#8a4d00", lineHeight: 1.6 }}>
                {missedPicked.map(f => (
                  <div key={f.id}>
                    <span className="font-bold">{f.name.split(" — ")[0]}</span> — המועד השנה כבר עבר, לכן אינה בחשבון. רלוונטית אם מתחילים ללמוד בשנה הבאה.
                  </div>
                ))}
              </div>
            )}
            {pickedItems.length === 0 && (
              <div className="text-[13px] mt-2.5" style={{ color: "#8a8377" }}>
                עוד לא בחרת מלגות — לחצו על מלגה ברשימה למטה והחשבון יתעדכן.
              </div>
            )}
            {inst && inst.tuition && !inst.tuition.includes("מתוקצב") && (
              <div className="text-[12.5px] mt-2.5 p-2.5 rounded-lg" style={{ background: "#fff7ec", color: "#8a4d00", lineHeight: 1.6 }}>
                שים/י לב: {inst.name.split(" — ")[0]} אינה מוסד מתוקצב — שכר הלימוד בפועל
                גבוה מהמספר המפוקח שמוצג כאן. המספר המדויק בכרטיס המוסד, וזו שאלה לרכז/ת.
              </div>
            )}
          </>
        )}
      </div>

      {conflicts.map(e => (
        <div key={`${e.a}-${e.b}`} className="p-[18px] rounded-[18px]" style={{ background: "rgba(220,38,38,0.05)", border: "1.5px solid rgba(220,38,38,0.3)" }}>
          <div className="text-[15px] font-extrabold mb-1" style={{ color: "#b91c1c" }}>
            {nameOf(e.a)} ו{nameOf(e.b)} לא עובדות יחד
          </div>
          <div className="text-[13.5px] mb-3" style={{ color: "#4b4740", lineHeight: 1.6 }}>{e.why}. על מה מוותרים?</div>
          <div className="flex gap-2">
            {[e.a, e.b].map(id => (
              <button
                key={id}
                onClick={() => savePicked(picked.filter(x => x !== id))}
                className="flex-1 py-2.5 rounded-xl text-[12.5px] font-bold"
                style={{ background: "#fff", border: "1px solid rgba(220,38,38,0.3)", color: "#b91c1c" }}
              >
                מוותר/ת על {nameOf(id)}
              </button>
            ))}
          </div>
        </div>
      ))}

      <HousingCard inst={inst} onMonthly={setHousing} monthly={housing} />
      <MonthSim gap={gap} track={track} housing={housing} />

      <HoursAccount picked={picked} />

      <div className="p-[18px] rounded-[18px]" style={{ background: "#fff7ec", border: "1px solid #f5dcb8" }}>
        <div className="text-[15px] font-extrabold mb-1.5" style={{ color: "#b35f00" }}>
          המלגות לא מתחברות אוטומטית
        </div>
        <div className="text-[14px]" style={{ color: "#4b4740", lineHeight: 1.6 }}>
          חלק מהן חוסמות אחת את השנייה — אם תבחרו שתיים כאלה, נגיד לכם. הצירוף
          שעובד למועמד טיפוסי: <b>{RECOMMENDED_STACK
            .map(id => SCHOLARSHIPS.find(f => f.id === id))
            /* ייעוד 44 תלויה במוסד (22.10) — לא מציעים אותה למי שהמוסד שלו לא ברשימה */
            .filter((f): f is Scholarship => !!f && relevantTo(f))
            .map(f => f.name).join(" ← ")}</b>.
        </div>
      </div>

      <div className="text-[13px] font-bold px-1" style={{ color: "#8a8377", letterSpacing: "0.04em" }}>
        {inst ? `רלוונטיות ל${inst.name.split(" — ")[0]}, לפי סדר הסגירה` : "כל המלגות, לפי סדר הסגירה"}
      </div>
      <div className="flex flex-col gap-2.5">{relevant.map(f => Card(f, false))}</div>

      {others.length > 0 && (
        <>
          <div className="text-[13px] font-bold px-1 mt-2" style={{ color: "#b3ada2", letterSpacing: "0.04em" }}>
            פחות רלוונטיות למסלול שבחרת
          </div>
          <div className="flex flex-col gap-2.5">{others.map(f => Card(f, true))}</div>
        </>
      )}

      <div className="p-4 rounded-[14px] text-[13px]" style={{ background: "#f6f3ec", border: `1px solid ${BORDER}`, color: "#5c574e", lineHeight: 1.6 }}>
        הרשימה הזו חלקית — יש מלגות שלא מצאנו, ותנאים משתנים משנה לשנה. אם שמעת על
        מלגה שלא מופיעה כאן, זה לא אומר שהיא לא קיימת. שווה לשאול את הרכז/ת.
      </div>
    </div>
  );
}

/**
 * מגורים (נתי 25.8) — לא מסך נפרד אלא סעיף בחשבון, ורק למי שזה רלוונטי לו:
 * המוסד בעיר אחרת מהיישוב שלו (שני הנתונים כבר אצלנו). אין לנו מחירי
 * מעונות מאומתים — ולכן אין כאן מספר שלנו: יש שאלות נכונות, וההערכה
 * היא של המשתמש ומזינה את התזרים.
 */
function HousingCard({ inst, monthly, onMonthly }: {
  inst: { name: string; city?: string } | null;
  monthly: number | null;
  onMonthly: (v: number | null) => void;
}) {
  const [homeCity, setHomeCity] = useState("");
  useEffect(() => {
    try { setHomeCity((localStorage.getItem("home-city") ?? "").trim()); } catch { /* ignore */ }
  }, []);
  if (!inst?.city) return null;
  const far = !homeCity || homeCity !== inst.city.trim();
  if (!far) return null;
  const short = inst.name.split(" — ")[0];
  const OPTIONS: [string, number | null][] = [["גר/ה בבית ונוסע/ת", null], ["מעונות (הערכה שלי)", 1200], ["שכירות (הערכה שלי)", 2500]];
  return (
    <div className="p-[18px] rounded-[18px]" style={{ background: "#fff", border: `1px solid ${BORDER}` }}>
      <div className="text-[16px] font-extrabold mb-1" style={{ color: NAVY }}>🏠 מגורים — ההחלטה השנייה בגודלה</div>
      <p className="text-[13.5px] mb-3" style={{ color: "#5c574e", lineHeight: 1.65 }}>
        {short} ב{inst.city}{homeCity ? `, ואת/ה מ${homeCity}` : ""} — אז מגורים הם חלק מהחשבון.
        אין לנו מחיר מעונות מאומת ל{short}, ולכן זו <b>שאלה מצוינת לרכז/ת וליום הפתוח</b>:
        כמה עולים המעונות, ומה עדיפות הקבלה אליהם. חלק מהמלגות (כמו יואל בבר-אילן) כוללות סיוע במגורים.
      </p>
      <div className="text-[12.5px] font-bold mb-2" style={{ color: "#8a8377" }}>מה התכנון שלך? (אפשר לשנות בכל רגע)</div>
      <div className="flex flex-col gap-2">
        {OPTIONS.map(([label, def]) => {
          const on = def === null ? monthly === null || monthly === 0 : monthly !== null && monthly > 0 && (label.includes("מעונות") ? monthly <= 1800 : monthly > 1800);
          return (
            <button key={label} onClick={() => onMonthly(def)} className="py-2.5 px-3 rounded-xl text-[13.5px] font-bold text-right"
              style={{ background: on ? "rgba(2,62,138,0.07)" : "#fff", border: on ? `1.5px solid ${NAVY}` : `1px solid ${BORDER}`, color: on ? NAVY : "#5c574e" }}>
              {label}{def ? ` — כ-${def.toLocaleString("he-IL")} ₪ לחודש` : ""}
            </button>
          );
        })}
      </div>
      {monthly !== null && monthly > 0 && (
        <div className="flex items-center gap-2 mt-3">
          <span className="text-[12.5px] font-bold" style={{ color: "#5c574e" }}>ההערכה שלי לחודש:</span>
          <input
            type="number" value={monthly} min={0} max={6000} step={100}
            onChange={e => onMonthly(Math.max(0, Number(e.target.value)))}
            className="w-24 px-2 py-1.5 rounded-lg text-[14px] font-bold"
            style={{ border: `1px solid ${BORDER}`, direction: "ltr" }}
          />
          <span className="text-[13px]" style={{ color: "#8a8377" }}>₪</span>
        </div>
      )}
    </div>
  );
}

/**
 * "החודש שלי כסטודנט" (נתי 25.8) — תזרים גס מהמספרים שהוא עצמו בחר:
 * שכ"ל אחרי מלגות חלקי 10 חודשים + הערכת המגורים שלו + הערכת מחיה שלו.
 * חשבון במקום הרגעה — והמטרה המוצהרת: להגיע לפגישה עם השאלות הנכונות.
 */
function MonthSim({ gap, track, housing }: { gap: number; track: string; housing: number | null }) {
  const [living, setLiving] = useState<number>(0);
  const [income, setIncome] = useState<number>(0);
  useEffect(() => {
    try {
      setLiving(Number(localStorage.getItem("plan-living-monthly") ?? 0));
      setIncome(Number(localStorage.getItem("plan-income-monthly") ?? 0));
    } catch { /* ignore */ }
  }, []);
  const save = (k: string, v: number, set: (n: number) => void) => {
    set(v);
    try { localStorage.setItem(k, String(v)); } catch { /* ignore */ }
  };
  if (track === "bootcamp") return null;
  const tuitionMonthly = Math.round(gap / 10);
  const out = tuitionMonthly + (housing ?? 0) + living;
  const net = income - out;
  const Chips = ({ value, onPick, opts }: { value: number; onPick: (v: number) => void; opts: [string, number][] }) => (
    <div className="flex flex-wrap gap-1.5">
      {opts.map(([l, v]) => (
        <button key={l} onClick={() => onPick(v)} className="px-2.5 py-1.5 rounded-full text-[12px] font-bold"
          style={{ background: value === v ? NAVY : "#fff", color: value === v ? "#fff" : "#5c574e", border: value === v ? "none" : `1px solid ${BORDER}` }}>
          {l}
        </button>
      ))}
    </div>
  );
  return (
    <div className="p-[18px] rounded-[18px]" style={{ background: "#fff", border: `1px solid ${BORDER}` }}>
      <div className="text-[16px] font-extrabold mb-1" style={{ color: NAVY }}>📅 החודש שלי כסטודנט/ית</div>
      <p className="text-[13px] mb-3" style={{ color: "#8a8377", lineHeight: 1.6 }}>
        חשבון גס, מההערכות שלך — כדי שתגיע/י לפגישה עם השאלות הנכונות, לא כדי להפחיד.
      </p>
      <div className="flex flex-col gap-3">
        <div>
          <div className="text-[12.5px] font-bold mb-1.5" style={{ color: "#5c574e" }}>הוצאות מחיה חוץ ממגורים (ההערכה שלך)</div>
          <Chips value={living} onPick={v => save("plan-living-monthly", v, setLiving)}
            opts={[["מינימלי · 1,000", 1000], ["בינוני · 2,000", 2000], ["מרווח · 3,000", 3000]]} />
        </div>
        <div>
          <div className="text-[12.5px] font-bold mb-1.5" style={{ color: "#5c574e" }}>הכנסה חודשית צפויה (עבודה בזמן הלימודים)</div>
          <Chips value={income} onPick={v => save("plan-income-monthly", v, setIncome)}
            opts={[["בלי עבודה · 0", 0], ["חלקי · 3,000", 3000], ["משרת סטודנט · 6,000", 6000]]} />
          <div className="text-[11.5px] mt-1.5" style={{ color: "#8a8377" }}>משרת סטודנט נפתחת בדרך כלל מסוף שנה א׳ — בשנה הראשונה כדאי לחשב בלעדיה.</div>
        </div>
        <div style={{ height: 1, background: BORDER }} />
        <Row label="שכר לימוד אחרי המלגות שבחרת (÷10 חודשים)" value={`${tuitionMonthly.toLocaleString("he-IL")} ₪`} />
        {(housing ?? 0) > 0 && <Row label="מגורים (ההערכה שלך)" value={`${(housing ?? 0).toLocaleString("he-IL")} ₪`} />}
        {living > 0 && <Row label="מחיה (ההערכה שלך)" value={`${living.toLocaleString("he-IL")} ₪`} />}
        {income > 0 && <Row label="הכנסה" value={`− ${income.toLocaleString("he-IL")} ₪`} tone={GREEN} />}
        <Row label={net < 0 ? "הפער החודשי לכסות" : "נשאר ביד"} value={`${Math.abs(net).toLocaleString("he-IL")} ₪`} bold tone={net < 0 ? "#b91c1c" : GREEN} />
        <div className="text-[12.5px] p-2.5 rounded-lg" style={{ background: "#fff7ec", color: "#8a4d00", lineHeight: 1.65 }}>
          פער זה לא סוף הדרך — זו רשימת השאלות לפגישה: אילו מלגות קיום קיימות,
          מה מותר לממן מהפיקדון האישי, ואיזו עבודה מסתדרת עם המערכת. הרכז/ת עובר/ת על זה כל יום.
        </div>
      </div>
    </div>
  );
}

function Row({ label, value, tone, bold }: { label: string; value: string; tone?: string; bold?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-[14.5px]" style={{ color: "#5c574e" }}>{label}</span>
      <span
        className="shrink-0"
        style={{ fontSize: bold ? 22 : 18, fontWeight: bold ? 800 : 700, color: tone ?? (bold ? NAVY : "#1c1a16") }}
      >
        {value}
      </span>
    </div>
  );
}

// ─── 3 — ארון המסמכים ─────────────────────────────────────────────────────────

/**
 * העלאת אישור הלימודים — החריג היחיד ל"הארון לא שומר קבצים" (נתי 20.8):
 * זו האסמכתא שמשרד העבודה, שמממן את התוכנית, דורש. מסמך אחד, תיקייה
 * אישית, וכפתור צפייה קבוע כדי שיהיה קל לחזור אליו.
 */
function EnrollmentUpload() {
  const [state, setState] = useState<"none" | "uploading" | "done" | "error">("none");

  useEffect(() => {
    try { if (localStorage.getItem("enrollment-doc-path")) setState("done"); } catch { /* ignore */ }
  }, []);

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setState("uploading");
    const path = await uploadEnrollmentDoc(file);
    setState(path ? "done" : "error");
  }

  async function view() {
    const url = await enrollmentDocUrl();
    if (url) window.open(url, "_blank");
  }

  return (
    <div className="p-[18px] rounded-[18px]" style={{ background: state === "done" ? "#eef8f3" : "#fff", border: state === "done" ? "1px solid #cfe9dd" : `1px solid ${BORDER}` }}>
      <div className="text-[16px] font-extrabold mb-1" style={{ color: state === "done" ? "#08694c" : NAVY }}>
        {state === "done" ? "✓ אישור הלימודים שלך שמור" : "אישור לימודים / הרשמה"}
      </div>
      <p className="text-[13.5px] mb-3" style={{ color: "#5c574e", lineHeight: 1.6 }}>
        {state === "done"
          ? "אפשר לפתוח אותו מכאן בכל רגע — או להחליף בגרסה עדכנית."
          : "זה המסמך היחיד שכן מעלים לכאן: משרד העבודה, שמלווה את התוכנית, צריך את האסמכתא. צילום או PDF."}
      </p>
      <div className="flex gap-2">
        {state === "done" && (
          <button onClick={view} className="flex-1 py-3 rounded-xl text-[14px] font-bold text-white" style={{ background: GREEN }}>
            לפתוח את האישור
          </button>
        )}
        <label className="flex-1 py-3 rounded-xl text-[14px] font-bold text-center cursor-pointer"
          style={{ background: state === "done" ? "rgba(0,0,0,0.05)" : ORANGE, color: state === "done" ? "#5c574e" : "#fff" }}>
          {state === "uploading" ? "מעלה…" : state === "done" ? "החלפה" : "העלאת האישור"}
          <input type="file" accept="image/*,.pdf" onChange={onFile} className="hidden" />
        </label>
      </div>
      {state === "error" && (
        <div className="text-[12px] mt-2 font-bold" style={{ color: "#b91c1c" }}>
          ההעלאה נכשלה — ייתכן שהאחסון עוד לא הופעל (SQL אצל נתי). המסמך לא אבד לך.
        </div>
      )}
    </div>
  );
}

function DocsView({
  docs, onOpenSheet, onRemove,
}: {
  docs: PlanDoc[];
  onOpenSheet: () => void;
  onRemove: (id: string) => void;
}) {
  return (
    <div className="pt-4 px-4 pb-6 flex flex-col gap-4">
      <div className="px-1">
        <h1 className="text-[22px] font-extrabold" style={{ color: NAVY }}>ארון המסמכים</h1>
        <p className="text-[15px] mt-1.5" style={{ color: "#5c574e", lineHeight: 1.55 }}>
          כלי עזר, לא מבחן: רוב המלגות מבקשות את אותם מסמכים, ומי שמסמן כאן
          מה כבר יש לו — לא מחפש הכל בלחץ ברגע האחרון. שום דבר כאן לא חוסם אותך.
        </p>
      </div>

      <EnrollmentUpload />

      {docs.length === 0 ? (
        <>
          {/* מצב ריק — לא מציגים רשימה מוכנה של מסמכים חסרים. שישה מסמכים שאין
              לו זה שישה כישלונות במסך אחד. הוא מוסיף רק מה שביקשו ממנו בפועל */}
          <div className="p-[22px] rounded-[18px] flex flex-col gap-3.5" style={{ background: "#fff", border: `1px solid ${BORDER}` }}>
            <div className="text-[17px] font-extrabold" style={{ color: "#1c1a16" }}>הארון ריק — וזה בסדר</div>
            <div className="text-[15px]" style={{ color: "#4b4740", lineHeight: 1.6 }}>
              כשמוסד או מלגה מבקשים ממך מסמך, תוסיף אותו לכאן. בפעם הבאה שיבקשו את אותו
              מסמך — הוא כבר יהיה מסומן, ותדע איפה הוא.
            </div>
            <button onClick={onOpenSheet} className="w-full py-3.5 rounded-xl text-[16px] font-bold text-white" style={{ background: ORANGE }}>
              להוסיף מסמך
            </button>
          </div>

          <div className="p-4 rounded-2xl" style={{ background: "#fff7ec", border: "1px solid #f5dcb8" }}>
            <div className="text-[15px] font-extrabold mb-1" style={{ color: "#b35f00" }}>שווה לדעת</div>
            <div className="text-[14px]" style={{ color: "#4b4740", lineHeight: 1.6 }}>
              חלק מהמסמכים לא נמצאים אצלך בבית וצריך להוציא אותם — אישור שחרור, גיליון
              ציונים, אישור הכנסה. אם אתה יודע שתצטרך אחד מהם, כדאי להתחיל מוקדם.
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="p-[18px] rounded-[18px]" style={{ background: GREEN, color: "#fff" }}>
            <div className="text-[22px] font-extrabold">{docs.length} מסמכים בארון</div>
            <div className="text-[15px] mt-1.5" style={{ color: "#e3f6ee", lineHeight: 1.5 }}>
              בהגשה הבאה לא תתחיל מאפס — תדע מה יש לך ואיפה הוא.
            </div>
          </div>

          <div className="flex flex-col gap-2.5">
            {docs.map(d => (
              <div key={d.id} className="p-3.5 rounded-[13px] flex items-center gap-3" style={{ background: "#fff", border: `1px solid ${BORDER}` }}>
                <span style={{ width: 20, height: 20, borderRadius: 999, background: GREEN, flexShrink: 0 }} />
                <div className="flex-1 min-w-0">
                  <div className="text-[16px] font-bold" style={{ color: "#1c1a16" }}>{d.name}</div>
                  {d.locations.length > 0 && (
                    <div className="text-[13px]" style={{ color: "#7a746a" }}>{d.locations.join(" · ")}</div>
                  )}
                </div>
                <button onClick={() => onRemove(d.id)} className="text-[12.5px] shrink-0" style={{ color: "#a8a196" }}>
                  למחוק
                </button>
              </div>
            ))}
          </div>

          <button onClick={onOpenSheet} className="w-full p-3.5 rounded-2xl text-[14px] font-bold" style={{ border: "1px dashed #ddd6c8", color: "#8a8377" }}>
            להוסיף מסמך
          </button>
        </>
      )}

      <div className="p-3.5 rounded-[14px] text-[14px]" style={{ background: "#f6f3ec", border: `1px solid ${BORDER}`, color: "#5c574e", lineHeight: 1.55 }}>
        האפליקציה לא שומרת קבצים — רק את מה שסימנת כאן. המסמכים עצמם נשארים אצלך.
      </div>
    </div>
  );
}

// ─── 3c — הוספת מסמך ──────────────────────────────────────────────────────────

const LOCATIONS = ["בטלפון", "במייל", "מודפס בבית", "בדרייב", "אצל ההורים"];

function AddDocSheet({
  onClose, onSave,
}: {
  onClose: () => void;
  onSave: (name: string, have: boolean, locations: string[]) => void;
}) {
  const [name, setName] = useState("");
  const [have, setHave] = useState<boolean | null>(null);
  const [locs, setLocs] = useState<string[]>([]);
  const known = DOC_CATALOG.find(d => d.name === name);

  const toggleLoc = (l: string) => setLocs(locs.includes(l) ? locs.filter(x => x !== l) : [...locs, l]);

  return (
    <div className="fixed inset-0 z-[60] flex items-end" style={{ background: "rgba(2,62,138,0.35)" }} onClick={onClose} dir="rtl">
      <div
        className="w-full max-w-[560px] mx-auto p-5 pb-6 flex flex-col gap-4"
        style={{ background: SURFACE, borderRadius: "24px 24px 0 0", maxHeight: "88vh", overflowY: "auto" }}
        onClick={e => e.stopPropagation()}
      >
        <div style={{ width: 44, height: 5, borderRadius: 999, background: "#ddd6c8", margin: "0 auto" }} />

        <div className="text-[21px] font-extrabold" style={{ color: NAVY }}>איזה מסמך ביקשו ממך?</div>

        <input
          autoFocus
          value={name}
          onChange={e => setName(e.target.value)}
          placeholder="שם המסמך"
          className="w-full p-3.5 rounded-[13px] text-[16px] outline-none"
          style={{ background: "#fff", border: "1px solid #d8d2c6" }}
        />

        <div className="flex flex-wrap gap-2">
          {DOC_CATALOG.map(d => (
            <button
              key={d.id}
              onClick={() => setName(d.name)}
              className="px-3 py-2 rounded-full text-[13px] font-bold"
              style={{
                background: name === d.name ? NAVY : "#f4f1ea",
                color: name === d.name ? "#fff" : "#4b4740",
                border: name === d.name ? "none" : "1px solid #e7e2d9",
              }}
            >
              {d.name}
            </button>
          ))}
        </div>

        {known?.where && (
          <div className="p-3 rounded-xl text-[13.5px]" style={{ background: "#fff7ec", color: "#8a4d00", lineHeight: 1.55 }}>
            מאיפה מוציאים: {known.where}
          </div>
        )}

        <div className="text-[16px] font-bold" style={{ color: "#1c1a16" }}>כבר יש לך אותו?</div>
        <div className="flex gap-2.5">
          {[
            { v: true, l: "כן, יש לי" },
            { v: false, l: "עוד אין לי" },
          ].map(o => (
            <button
              key={o.l}
              onClick={() => setHave(o.v)}
              className="flex-1 py-3 rounded-xl text-[15px] font-bold"
              style={{
                background: have === o.v ? (o.v ? GREEN : NAVY) : "#fff",
                color: have === o.v ? "#fff" : "#4b4740",
                border: have === o.v ? "none" : "1px solid #d8d2c6",
              }}
            >
              {o.l}
            </button>
          ))}
        </div>

        {have === true && (
          <>
            <div className="text-[16px] font-bold" style={{ color: "#1c1a16" }}>איפה הוא שמור?</div>
            <div className="flex flex-wrap gap-2">
              {LOCATIONS.map(l => (
                <button
                  key={l}
                  onClick={() => toggleLoc(l)}
                  className="px-3.5 py-2 rounded-full text-[14px] font-bold"
                  style={{
                    background: locs.includes(l) ? NAVY : "#fff",
                    color: locs.includes(l) ? "#fff" : "#4b4740",
                    border: locs.includes(l) ? "none" : "1px solid #d8d2c6",
                  }}
                >
                  {l}
                </button>
              ))}
            </div>
          </>
        )}

        {have === false && (
          <div className="p-3.5 rounded-xl text-[14px]" style={{ background: "#f6f3ec", color: "#5c574e", lineHeight: 1.55 }}>
            נוסיף את זה כמשימה בתוכנית, כדי שלא תשכח להוציא אותו.
          </div>
        )}

        <button
          disabled={!name.trim() || have === null}
          onClick={() => onSave(name.trim(), have === true, locs)}
          className="w-full py-4 rounded-[13px] text-[16px] font-extrabold text-white"
          style={{ background: !name.trim() || have === null ? "#c9c3b8" : ORANGE }}
        >
          {have === false ? "להוסיף כמשימה" : "לשמור בארון"}
        </button>
      </div>
    </div>
  );
}

// ─── 4a — סיכום לרכזת ─────────────────────────────────────────────────────────

function CoordView({
  tasks, docs, apps, onStatus,
}: {
  tasks: PlanTask[];
  docs: PlanDoc[];
  apps: Record<string, AppStatus>;
  onStatus: (id: string, s: AppStatus) => void;
}) {
  const done = tasks.filter(t => t.status === "done");
  const stuck = tasks.filter(t => t.status === "open" && t.due && daysUntil(new Date(t.due)) < 0);
  const next = tasks
    .filter(t => t.status === "open" && t.due && daysUntil(new Date(t.due)) >= 0)
    .sort((a, b) => (a.due! < b.due! ? -1 : 1))[0];

  const [excluded, setExcluded] = useState<string[]>([]);
  const lines = useMemo(() => {
    const out: { id: string; text: string }[] = [];
    /*
     * השורה הראשונה שהרכזת צריכה: מצב ההרשמה עצמה — משימת העוגן.
     * וגם המלגות שנבחרו בחשבון והתנגשויות פתוחות — זה בדיוק מה שרכזת מכריעה.
     */
    try {
      const main = localStorage.getItem("plan-inst-main");
      if (main) {
        const short = main.split(" — ")[0];
        const reg = tasks.find(t => t.area === "registration" && t.title.includes(short));
        out.push({
          id: "inst",
          text: reg?.status === "done"
            ? `✓ ההרשמה ל${short} — בוצעה`
            : `☐ ההרשמה ל${short} — עוד לא בוצעה (זו המשימה המרכזית שלי)`,
        });
      }
      const picked: string[] = JSON.parse(localStorage.getItem("plan-picked") ?? "[]");
      if (picked.length) {
        const names = picked.map(id => SCHOLARSHIPS.find(x => x.id === id)?.name.split(" — ")[0] ?? id);
        out.push({ id: "picked", text: `המלגות שבחרתי בחשבון: ${names.join(" · ")}` });
        for (const e of EXCLUSIONS) {
          if (picked.includes(e.a) && picked.includes(e.b)) {
            const an = SCHOLARSHIPS.find(x => x.id === e.a)?.name.split(" — ")[0] ?? e.a;
            const bn = SCHOLARSHIPS.find(x => x.id === e.b)?.name.split(" — ")[0] ?? e.b;
            out.push({ id: `x-${e.a}-${e.b}`, text: `צריך הכרעה: ${an} מול ${bn} — הן לא עובדות יחד` });
          }
        }
      }
    } catch { /* ignore */ }
    done.forEach(t => out.push({ id: t.id, text: `✓ ${t.title}` }));
    Object.entries(apps).forEach(([id, s]) => {
      const name = SCHOLARSHIPS.find(x => x.id === id)?.name ?? id;
      out.push({
        id: `a-${id}`,
        text: s === "accepted" ? `✓ התקבלתי ל${name}` : s === "rejected" ? `✕ לא התקבלתי ל${name}` : `⋯ ממתין לתשובה מ${name}`,
      });
    });
    if (docs.length) out.push({ id: "docs", text: `יש לי ${docs.length} מסמכים מוכנים` });
    stuck.forEach(t => out.push({ id: `st-${t.id}`, text: `תקוע: ${t.title}` }));
    if (next) out.push({ id: "next", text: `הדדליין הבא: ${next.title} — ${dueText(next.due!)}` });
    return out;
  }, [tasks, docs, apps]);

  const included = lines.filter(l => !excluded.includes(l.id));
  const message = `עדכון מהאפליקציה:\n\n${included.map(l => l.text).join("\n")}`;
  /*
   * ישירות לרכז/ת של המשתתף/ת — myCoordinator() ⇐ השרת (שיוך · טלפון בלוח
   * אינטק · רכז/ת קליטה). ריק עד שהשרת עונה, ולא ממלאים מרשימה קשיחה (11.10).
   * ⚠️ הכפתור כבוי עד התשובה: לחיצה מוקדמת פתחה wa.me בלי מספר — בוחר אנשי
   * קשר, בזמן שהכפתור אמר "לרכזת". בלי רכז/ת בכלל — כן בוחר, אבל אומרים את זה.
   */
  const [coord, setCoord] = useState<{ first: string; phone: string } | null>(null);
  const [coordLoaded, setCoordLoaded] = useState(false);
  useEffect(() => {
    myCoordinator()
      .then(c => { if (c?.phone) setCoord({ first: c.name.split(" ")[0], phone: c.phone }); })
      .catch(() => { /* ignore */ })
      .finally(() => setCoordLoaded(true));
  }, []);
  const waLink = coord
    ? `https://wa.me/${coord.phone}?text=${encodeURIComponent(message)}`
    : `https://wa.me/?text=${encodeURIComponent(message)}`;
  const canSend = included.length > 0 && coordLoaded;

  return (
    <div className="pt-4 px-4 pb-6 flex flex-col gap-4">
      <div className="px-1">
        <h1 className="text-[22px] font-extrabold" style={{ color: NAVY }}>{coord ? `עדכון ל${coord.first}` : "עדכון לרכז/ת"}</h1>
        <p className="text-[15px] mt-1.5" style={{ color: "#5c574e", lineHeight: 1.55 }}>
          נבנה מעצמו ממה שסימנת. רואים בדיוק מה יישלח, ואפשר להוריד שורות.
        </p>
      </div>

      {/* סטטוס הגשות. האדום מרוסן בכוונה — נקודה על רקע לבן ולא כרטיס אדום,
          כדי שדחייה תיקרא כמצב לגיטימי ולא ככישלון */}
      <div className="text-[13px] font-bold px-1" style={{ color: "#8a8377", letterSpacing: "0.04em" }}>
        מה קרה עם ההגשות
      </div>
      <div className="flex flex-col gap-2">
        {RECOMMENDED_STACK.map(id => {
          const s = SCHOLARSHIPS.find(x => x.id === id)!;
          const st = apps[id];
          const style =
            st === "accepted"
              ? { background: "#eef8f3", border: "1px solid #cfe9dd", dot: GREEN, color: "#08694c" }
              : st === "waiting"
                ? { background: "#fff7ec", border: "1px solid #f5dcb8", dot: ORANGE, color: "#8a4d00" }
                : st === "rejected"
                  ? { background: "#fff", border: `1px solid ${BORDER}`, dot: RED, color: "#1c1a16" }
                  : { background: "#fff", border: `1px solid ${BORDER}`, dot: "#cfc9bd", color: "#7a746a" };
          return (
            <div key={id} className="p-3.5 rounded-[13px]" style={{ background: style.background, border: style.border }}>
              <div className="flex items-center gap-3">
                <span style={{ width: 18, height: 18, borderRadius: 999, background: style.dot, flexShrink: 0 }} />
                <span className="text-[15px] font-semibold flex-1" style={{ color: style.color }}>
                  {s.name}
                  {st === "accepted" && " — התקבלתי"}
                  {st === "waiting" && " — ממתין לתשובה"}
                  {st === "rejected" && " — לא התקבלתי"}
                </span>
              </div>
              <div className="flex gap-2 mt-2.5">
                {([
                  ["waiting", "הגשתי"],
                  ["accepted", "התקבלתי"],
                  ["rejected", "לא התקבלתי"],
                ] as const).map(([v, l]) => (
                  <button
                    key={v}
                    onClick={() => onStatus(id, v)}
                    className="flex-1 py-2 rounded-lg text-[12.5px] font-bold"
                    style={{
                      background: st === v ? NAVY : "#f4f1ea",
                      color: st === v ? "#fff" : "#4b4740",
                    }}
                  >
                    {l}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      <div className="text-[13px] font-bold px-1 mt-1" style={{ color: "#8a8377", letterSpacing: "0.04em" }}>
        מה יישלח
      </div>
      {lines.length === 0 ? (
        <div className="p-4 rounded-[14px] text-[14px]" style={{ background: "#f6f3ec", border: `1px solid ${BORDER}`, color: "#5c574e" }}>
          עוד אין מה לעדכן. סמן משימה שסיימת, והיא תופיע כאן.
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {lines.map(l => {
            const off = excluded.includes(l.id);
            return (
              <button
                key={l.id}
                onClick={() => setExcluded(off ? excluded.filter(x => x !== l.id) : [...excluded, l.id])}
                className="p-3.5 rounded-[13px] text-right flex items-center gap-3"
                style={{ background: "#fff", border: `1px solid ${BORDER}`, opacity: off ? 0.4 : 1 }}
              >
                <span className="text-[14.5px] flex-1" style={{ color: "#1c1a16", textDecoration: off ? "line-through" : "none" }}>
                  {l.text}
                </span>
                <span className="text-[12px] shrink-0" style={{ color: "#a8a196" }}>{off ? "להחזיר" : "להוריד"}</span>
              </button>
            );
          })}
        </div>
      )}

      <a
        href={waLink}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => {
          trackEvent("plan_update_sent");
          localStorage.setItem(LS.sent, new Date().toISOString());
        }}
        className="w-full py-4 rounded-[14px] text-[17px] font-extrabold text-white text-center"
        style={{ background: canSend ? GREEN : "#c9c3b8", pointerEvents: canSend ? "auto" : "none" }}
      >
        {coord ? `לשלוח ל${coord.first} בוואטסאפ` : "לשלוח בוואטסאפ"}
      </a>
      <div className="text-center text-[13px] -mt-2" style={{ color: "#8a8377" }}>
        {!coordLoaded ? "רגע…"
          : coord ? `נפתח אצלך בוואטסאפ, בצ'אט עם ${coord.first}. השליחה בידיים שלך.`
          : "עוד אין לנו מספר של רכז/ת בשבילך — בוואטסאפ בוחרים למי לשלוח."}
      </div>
    </div>
  );
}

// ─── 4b — לא התקבלתי ──────────────────────────────────────────────────────────

function RejectedView({ id, onUndo, onBack }: { id: string; onUndo: () => void; onBack: () => void }) {
  const s = SCHOLARSHIPS.find(x => x.id === id);
  const blockedBy = s?.blocks ?? [];

  /** מה שעדיין פתוח — לפי סדר הסגירה, בלי מה שהמלגה הזו חסמה ממילא */
  const stillOpen = SCHOLARSHIPS.filter(x => {
    if (x.id === id || blockedBy.includes(x.id)) return false;
    if (!x.closesAt) return !!x.opensAt || !!x.windowNote;
    return daysUntil(nextOccurrence(x.closesAt.d, x.closesAt.m)) >= 0;
  }).slice(0, 3);

  return (
    <div className="pt-4 px-4 pb-6 flex flex-col gap-4">
      <div className="text-[13px] font-bold px-1" style={{ color: "#8a8377" }}>{s?.name}</div>
      <h1 className="text-[24px] font-extrabold px-1" style={{ color: NAVY, lineHeight: 1.3 }}>
        לא התקבלת לזו.
        <br />
        אלה עדיין פתוחות.
      </h1>
      <p className="text-[15px] px-1" style={{ color: "#5c574e", lineHeight: 1.55 }}>
        המסמכים שהכנת נשארים בארון. בהגשה הבאה לא תתחיל מאפס.
      </p>

      <div className="flex flex-col gap-2.5">
        {stillOpen.map((x, i) => {
          const closes = x.closesAt ? nextOccurrence(x.closesAt.d, x.closesAt.m) : null;
          return (
            <div
              key={x.id}
              className="p-4 rounded-[14px] flex items-center gap-3"
              style={{ background: "#fff", border: `1px solid ${i === 0 ? "#f3d2d2" : BORDER}` }}
            >
              <div className="flex-1 min-w-0">
                <div className="text-[16px] font-bold" style={{ color: "#1c1a16" }}>{x.name}</div>
                <div className="text-[13px] mt-0.5" style={{ color: "#7a746a" }}>
                  {closes ? dueText(closes.toISOString()) : x.windowNote ?? "החלון עוד פתוח"}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="p-4 rounded-2xl" style={{ background: "#eef8f3", border: "1px solid #cfe9dd" }}>
        <div className="text-[15px] font-extrabold mb-1" style={{ color: "#08694c" }}>שווה לספר לרכז/ת</div>
        <div className="text-[14px]" style={{ color: "#17614a", lineHeight: 1.55 }}>
          לפעמים יש מסלול נוסף שלא מפורסם, או הגשה מחדש במחזור הבא. היא תדע.
        </div>
      </div>

      <button onClick={onBack} className="w-full py-4 rounded-[14px] text-[16px] font-bold text-white" style={{ background: NAVY }}>
        חזרה לעדכון
      </button>
      <button onClick={onUndo} className="text-center text-[13px]" style={{ color: "#8a8377" }}>
        לבטל את הסימון
      </button>
    </div>
  );
}

/**
 * ימים פתוחים ואירועים בשלב 5. מציג את האירועים של המוסד שנבחר ואת
 * הכלליים בלבד — אירוע של מוסד אחר אינו רלוונטי למי שכבר בחר.
 */
function PlanEvents({ instMain }: { instMain: string }) {
  const events = useEvents();
  const inst = INSTITUTIONS.find(i => i.name === instMain);
  const mine = events.filter(e => !e.institution_id || e.institution_id === inst?.id);
  if (!mine.length) return null;
  return (
    <div className="px-4 pb-6">
      <div className="text-[13px] font-black mb-2" style={{ color: NAVY }}>
        ימים פתוחים ואירועים
      </div>
      <p className="text-[12.5px] mb-3" style={{ color: "#8a8377", lineHeight: 1.6 }}>
        יום פתוח הוא ההזדמנות הכי טובה לשאול על מעונות, מלגות ותנאי קבלה —
        פנים אל פנים, לפני שנרשמים.
      </p>
      <EventsList events={mine} highlightInstitution={inst?.id ?? null} limit={3} />
    </div>
  );
}
