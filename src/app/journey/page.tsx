"use client";

/**
 * /journey — המסע המפורט (נתי 27.8).
 *
 * החליף את מגירת השלבים. הלקח מהדשבורד שביטלנו: הוא לא נכשל כי היה
 * מסך, אלא כי היה **דל** — שש כותרות בלי תוכן. כאן כל שלב נפתח לתחנות
 * שקרו באמת ("טעמת דאטה", "נפגשת עם נתי"), ולכן יש סיבה לחזור אליו.
 *
 * **שפה של מועמד, לא של ניטור.** אותן תחנות שהרכזת רואה, אבל אצלה
 * "תקוע 5 ימים" ואצלו "הצעד הבא". מי שהמסוגלות שלו נמוכה לא צריך מסך
 * ששופט אותו — הוא צריך לראות כמה כבר עשה.
 *
 * הכל נגזר ממה שקרה (localStorage), לא ממה שהוצהר — כמו בכל המוצר.
 */

import { useState, useEffect } from "react";
import Link from "next/link";
import BottomNav, { deriveStage, prepStage } from "@/components/ui/BottomNav";
import { meetingHappened } from "@/data/meetings";
import EventsList, { useEvents, type AppEvent } from "@/components/ui/EventsList";
import { INSTITUTIONS } from "@/data/institutions";
import { useRouter } from "next/navigation";
import { JOURNEY, journeyFor, stageNumFor, meetingsFor, type CohortId } from "@/data/journey";
import { cachedCohort, signOutCandidate } from "@/lib/candidate";
import { supabase } from "@/lib/supabase";
import { completedTastes, startedTastes, tastesNeeded, fastTrackDomain } from "@/lib/tastes";

const NAVY = "#023e8a";
const ORANGE = "#fb8500";
const GREEN = "#059669";

const DOMAIN_HE: Record<string, string> = {
  code: "פיתוח תוכנה", data: "דאטה", cyber: "סייבר", networks: "רשתות",
  qa: "בדיקות תוכנה", hardware: "חומרה", ai: "AI", ux: "עיצוב UX", marketing: "שיווק דיגיטלי",
};

type Stop = {
  label: string; done: boolean; href?: string;
  /** שורה שנייה, קטנה — "גיבוי: הטכניון", תאריך (30.12). השם עצמו נחתך אחרי שתי שורות במחשב, אז לא מאריכים אותו */
  sub?: string;
  /** פגישה = תחנת מעבר (עיגול כפול) */ meeting?: boolean;
  /** רשות — לא עשה/תה אותה, וזה בסדר; לא עוצרת את המסע ולא נראית כצעד חסר (28.12) */ optional?: boolean;
  /** פתוחה להכנה בשלב שעוד לא הגיע (שאלון המסלולים לפני פגישה 2, 20.8) */ open?: boolean;
};
type Stage = { n: number; title: string; stops: Stop[] };

/** קריאה בטוחה — המסך רץ גם כשאין כלום ב-storage */
function reader() {
  const get = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
  const has = (k: string) => !!get(k);
  const flag = (k: string) => get(k) === "true";
  const json = (k: string) => { try { return JSON.parse(get(k) ?? "null"); } catch { return null; } };
  return { get, has, flag, json };
}

function buildStages(events: AppEvent[] = []): { stages: Stage[]; current: number } {
  const { get, has, flag, json } = reader();

  /*
    מה נבחר — ולא רק שנבחר (נתי 30.12). "בחרת את הכיוון שלך" עם ✓ לא אמר מה; מי שחוזר/ת אחרי שבוע
    היה/הייתה צריך/ה לזכור לבד. תמיד הבחירה הנוכחית (מי שהחליף/ה מוסד רואה את החדש), והגיבוי מסומן כגיבוי.
  */
  const short = (n: string | null) => (n ? n.split(" — ")[0] : "");
  const doms = ((json("paths-domains") ?? []) as string[]).filter(d => DOMAIN_HE[d]);
  const instMain = get("plan-inst-main"), instBackup = get("plan-inst-backup");
  const planTasks = (json("plan-tasks") ?? []) as { id: string; status: string }[];
  const regDone = !!instMain && planTasks.some(t => t.id === `r-register-${instMain}` && t.status === "done");
  const instId = instMain ? INSTITUTIONS.find(i => i.name === instMain)?.id : undefined;
  const openDay = instId
    ? events.filter(e => e.institution_id === instId && +new Date(e.starts_at) > Date.now())
        .sort((a, b) => (a.starts_at < b.starts_at ? -1 : 1))[0]
    : undefined;
  const dayOf = (iso: string) => { const d = new Date(iso); return `${d.getDate()}.${d.getMonth() + 1}`; };

  // אילו תחומים באמת נגע בהם — התחנות האישיות של שלב 3
  /* טעימה נספרת רק כשהגיע/ה לשאלון החוויה — אותה הגדרה כמו נעילת פגישה 2 (22.11) */
  const tasted = completedTastes(localStorage);
  const started = startedTastes(localStorage);

  /* וובינרים שהשתתף/ה בהם — מלוח אינטק, דרך /api/candidate/my-webinars (2.11) */
  const webinars = (json("my-webinars") ?? []) as { topic: string; day: string | null; domain: string | null }[];

  /* האם הפגישה התקיימה — meetingStatus, מקור אחד (28.12): גם הסימון של הרכז/ת, לא רק "היה טוב" */
  const m1 = meetingHappened(1, localStorage);
  const m2 = meetingHappened(2, localStorage);
  const prep = prepStage() === 4;
  const m3 = flag("meeting-3-booked");
  const enrolled = has("enrollment-doc-path");

  /*
    כל שלב נושא את המזהה מ-journey.ts, וכך הסינון לפי קוהורט נעשה לפי
    **מה השלב** ולא לפי מספרו — הבוגרים מאבדים את "tasting" והשאר ממוספר
    מחדש מעצמו. אין כאן רשימה שנייה של שלבים.
  */
  const cohort: CohortId = cachedCohort();
  const allStages: (Stage & { id: string })[] = [
    {
      id: "signup", n: 1, title: JOURNEY[0].candidate,
      stops: [{ label: "מילאת את השאלון הראשוני", done: has("onboarding") || has("user-name"), href: "/onboarding" }],
    },
    {
      id: "intro", n: 2, title: JOURNEY[1].candidate,
      stops: [
        { label: "קבעת את פגישת ההיכרות", done: flag("meeting-1-booked"), href: "/contact?m=1" },
        { label: has("waiting-taste") ? "עברת את המבוא לעולם ההייטק" : "המבוא לעולם ההייטק (רשות)", done: has("waiting-taste"), href: "/waiting", optional: true },
        ...webinars.map(w => ({
          label: `השתתפת בוובינר ${w.topic}${w.day ? ` (${w.day})` : ""}`, done: true,
          ...(w.domain ? { href: `/explore/${w.domain}` } : {}),
        })),
        { label: "נפגשת עם הרכז/ת", done: m1, meeting: true },
      ],
    },
    {
      id: "tasting", n: 3, title: JOURNEY[2].candidate,
      stops: [
        ...tasted.map(d => ({ label: `טעמת ${DOMAIN_HE[d]}`, done: true, href: `/explore/${d}` })),
        ...started.map(d => ({ label: `התחלת לטעום ${DOMAIN_HE[d]} — נשאר לסיים`, done: false, href: `/explore/${d}` })),
        ...(tasted.length < tastesNeeded(localStorage)
          ? [{ label: tastesNeeded(localStorage) - tasted.length === 1 ? "עוד טעימה שלמה אחת והפגישה נפתחת" : `עוד ${tastesNeeded(localStorage) - tasted.length} טעימות שלמות והפגישה נפתחת`, done: false, href: "/explore" }]
          : []),
        { label: "סיכמת את הטעימות", done: has("explore-results"), href: "/explore/results" },
        /* 28.12: לשלב 2 הייתה תחנת "קבעת את פגישת ההיכרות" ולשלב 3 לא — מי שקבע/ה פגישה 2 לא ראה/תה את זה */
        ...(fastTrackDomain(localStorage) ? [] : [{ label: "קבעת את פגישה 2", done: flag("meeting-2-booked"), href: "/contact?m=2" }]),
      ],
    },
    {
      id: "track", n: 4, title: JOURNEY[3].candidate,
      stops: [
        /* בלי פגישה 2 במסע — בוגרים ומסלול מקוצר (meetingsFor, 28.12) */
        ...(!meetingsFor(cohort, !!fastTrackDomain(localStorage)).includes(2)
          ? []
          : [{ label: "נפגשת עם הרכז/ת — פגישה 2", done: m2, meeting: true }]),
        doms.length
          ? { label: `הכיוון שלך: ${DOMAIN_HE[doms[0]]}`, sub: doms[1] ? `גיבוי: ${DOMAIN_HE[doms[1]]}` : undefined, done: true, href: `/explore/${doms[0]}` }
          : { label: "עוד לא בחרת כיוון", done: false, href: "/paths" },
        /* לפני פגישה 2 השאלון פתוח להכנה (20.8) — ועד 28.12 המסע הציג אותו נעול ובלי דרך אליו */
        { label: prep && !has("paths-quiz") ? "הכנה לפגישה: שאלון המסלולים ושלוש הדרכים" : "ענית על שאלון המסלולים", done: has("paths-quiz"), href: "/paths", open: prep },
        { label: "חקרת מוסדות ושמרת רשימה", done: has("paths-shortlist"), href: "/paths" },
        { label: `קבעת את פגישת בחירת המסלול${cohort === "alumni" ? " — פגישה 2" : ""}`, done: m3, href: "/contact?m=3", meeting: true },
      ],
    },
    {
      id: "plan", n: 5, title: JOURNEY[4].candidate,
      stops: [
        instMain
          ? { label: `המוסד שלך: ${short(instMain)}`, sub: instBackup ? `גיבוי: ${short(instBackup)}` : undefined, done: true, href: "/plan" }
          : { label: "עוד לא בחרת מוסד", done: false, href: "/plan" },
        /* 30.12: "ראית" נבדק לפי "בחרת מלגה" — מי שפתח/ה את החשבון ולא בחר/ה ראה/תה תחנה פתוחה. השם אומר עכשיו מה נבדק */
        { label: "בחרת אילו מלגות להכניס לחשבון", done: ((json("plan-picked") ?? []) as unknown[]).length > 0, href: "/plan?view=money" },
        /* יום פתוח במוסד שנבחר — רשות: לא נספר בפס, ונעלם כשעבר */
        ...(openDay && instMain
          ? [{ label: `יום פתוח ב${short(instMain)}`, sub: dayOf(openDay.starts_at), done: false, optional: true, href: "/plan" }]
          : []),
        /* משימת ההרשמה למוסד שנבחר: "סיימתי" בתוכנית עוד אינו אישור — נשאר להעלות אותו */
        {
          label: enrolled ? `נרשמת ל${short(instMain) || "לימודים"}`
            : regDone ? `נרשמת ל${short(instMain)}`
            : instMain ? `להירשם ל${short(instMain)}` : "נרשמת ללימודים",
          sub: !enrolled && regDone ? "נשאר להעלות את האישור" : undefined,
          done: enrolled,
          href: enrolled || regDone || !instMain ? "/enroll" : "/plan",
        },
      ],
    },
    {
      id: "student", n: 6, title: JOURNEY[5].candidate,
      stops: [{ label: "אישור הלימודים שלך שמור", done: enrolled, href: "/enroll" }],
    },
  ];

  /* הרשימה והמיספור מגיעים מ-journeyFor — מקור אחד, גם לקוהורטים */
  const order = journeyFor(cohort);
  const stages: Stage[] = order.flatMap(js => {
    const found = allStages.find(x => x.id === js.id);
    return found ? [{ n: js.n, title: js.candidate, stops: found.stops }] : [];
  });

  /*
    השלב הנוכחי — 🐛 28.12: היה "הראשון שלא הושלם במלואו", ולכן תחנת רשות אחת שלא נעשתה
    (המבוא להייטק) עצרה את המסע בשלב 2 ונעלה טעימות שכבר נעשו. עכשיו: הגזירה המשותפת
    (deriveStage — אותה כמו הפס הצדי ודף הבית), ואם כל התחנות של שלב מאוחר יותר כבר
    הושלמו — הגבוה מבין השניים. תחנה שלא נעשתה בשלב שעבר נשארת פתוחה, לא נעולה.
  */
  const firstOpen = stages.find(s => s.stops.some(t => !t.done && !t.optional && !t.open))?.n ?? stages.length;
  let derived = 1;
  try { derived = stageNumFor(cohort, deriveStage()) || deriveStage(); } catch { /* ignore */ }
  const current = Math.max(firstOpen, derived);
  return { stages, current };
}

/**
 * הסרפנטינה של הווב — כל התחנות, בשפה הוויזואלית של מסך הרכזת.
 * ארבע בשורה, שורות מתחלפות בכיוון (RTL: מתחילים מימין), וקשת מקווקה
 * סוגרת כל מעבר שורה. תג שם השלב מעל התחנה הראשונה שלו.
 */
function Serpentine({ stages, current }: { stages: Stage[]; current: number }) {
  const DASH = "#ddd6c9";
  const PER_ROW = 4, W = 760, ROW_H = 132;
  const R = ROW_H / 2;          // רדיוס חצי-המעגל = חצי המרחק בין השורות
  const PAD = R + 34;           // מקום לקשת המלאה בלי שתיחתך או תיגע בטקסט
  const STEP = (W - PAD * 2) / (PER_ROW - 1);

  // שיטוח: כל תחנה נושאת את שם השלב רק אם היא הראשונה בו
  const flat = stages.flatMap(st =>
    st.stops.map((stop, i) => ({
      ...stop,
      stageTitle: i === 0 ? st.title : null,
      locked: st.n > current && !stop.open,
      isCurrentStage: st.n === current,
    })),
  );
  const rows = Math.ceil(flat.length / PER_ROW);
  const pos = (idx: number): [number, number] => {
    const row = Math.floor(idx / PER_ROW), col = idx % PER_ROW;
    const x = row % 2 === 0 ? W - PAD - col * STEP : PAD + col * STEP; // RTL בשורה זוגית
    return [x, 52 + row * ROW_H];
  };
  const H = 52 + (rows - 1) * ROW_H + 74;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full mb-7 hidden md:block">
      {flat.map((stop, i) => {
        if (i === flat.length - 1) return null;
        const [x1, y1] = pos(i), [x2, y2] = pos(i + 1);
        // צבע הקטע נגזר מהתחנה שאליה הוא מוביל — הקו מספר את הסטטוס
        const next = flat[i + 1];
        const color = next.locked ? "#e3ddd2" : next.done ? GREEN : next.optional ? "#d9d3c7" : ORANGE;
        const d = y1 === y2
          ? `M ${x1} ${y1} L ${x2} ${y2}`
          : `M ${x1} ${y1} A ${R} ${R} 0 0 ${x1 < W / 2 ? 0 : 1} ${x2} ${y2}`;
        return <path key={i} d={d} fill="none" stroke={color} strokeWidth="9" strokeLinecap="round" />;
      })}

      {flat.map((stop, i) => {
        const [x, y] = pos(i);
        const active = stop.isCurrentStage && !stop.done && !stop.optional;
        const ring = stop.locked ? "#e3ddd2" : stop.done ? GREEN : stop.optional ? "#c9c4ba" : ORANGE;
        return (
          <g key={i} onClick={() => stop.href && !stop.locked && (window.location.href = stop.href!)}
            style={{ cursor: stop.href && !stop.locked ? "pointer" : "default" }}>
            {/* 28.12: תחנה לחיצה לא נראתה לחיצה — הצבעה מראה לאן היא מובילה */}
            {stop.href && !stop.locked && <title>{stop.done ? "לחזור לכאן ←" : "לכאן ←"}</title>}
            {stop.stageTitle && (
              <>
                <rect x={x - 58} y={y - 46} width="116" height="20" rx="10" fill="#eef3fa" />
                <text x={x} y={y - 32} fontSize="11.5" fontWeight="900" fill={NAVY} textAnchor="middle">
                  {stop.stageTitle}
                </text>
              </>
            )}
            {active && <circle cx={x} cy={y} r="19" fill="rgba(251,133,0,0.18)" />}
            {/* תחנה בשפת מטרו: עיגול לבן עם טבעת בצבע הקו. פגישה = תחנת מעבר */}
            <circle cx={x} cy={y} r={stop.meeting ? 12 : 9} fill="#fff"
              stroke={ring} strokeWidth={stop.meeting ? 4.5 : 4} />
            {stop.meeting && (
              <circle cx={x} cy={y} r="4.5" fill={ring} />
            )}
            {(() => {
              const lines = stop.label.split(" ").reduce((acc: string[], w) => {
                const last = acc[acc.length - 1];
                if (last && (last + " " + w).length <= 18) acc[acc.length - 1] = last + " " + w;
                else acc.push(w);
                return acc;
              }, []).slice(0, 2);
              return (
                <>
                  {lines.map((line, li) => (
                    <text key={li} x={x} y={y + 30 + li * 13} fontSize="10.5" fontWeight="600"
                      textDecoration={stop.href && !stop.locked ? "underline" : undefined}
                      fill={stop.locked ? "#c9c4ba" : stop.done ? "#5c6473" : NAVY} textAnchor="middle">
                      {line}
                    </text>
                  ))}
                  {stop.sub && (
                    <text x={x} y={y + 30 + lines.length * 13} fontSize="9.5" fontWeight="600"
                      fill={stop.locked ? "#c9c4ba" : "#8a8377"} textAnchor="middle">
                      {stop.sub}
                    </text>
                  )}
                </>
              );
            })()}
          </g>
        );
      })}
    </svg>
  );
}

export default function JourneyPage() {
  const router = useRouter();
  const [data, setData] = useState<{ stages: Stage[]; current: number } | null>(null);
  const [name, setName] = useState("");
  const events = useEvents();

  async function handleSignOut() {
    await signOutCandidate();
    router.push("/login");
  }

  /*
    הוובינרים — המקור הוא מאנדיי, ולכן נמשכים מהשרת בכל כניסה ונשמרים כעותק
    (my-webinars). המסך נבנה מיד ממה שיש, ומתעדכן כשהתשובה מגיעה (2.11).
  */
  useEffect(() => {
    (async () => {
      try {
        const token = (await supabase?.auth.getSession())?.data.session?.access_token;
        if (!token) return;
        const r = await fetch("/api/candidate/my-webinars", { headers: { Authorization: `Bearer ${token}` } });
        if (!r.ok) return;
        const { webinars } = await r.json();
        localStorage.setItem("my-webinars", JSON.stringify(webinars ?? []));
        setData(buildStages());
      } catch { /* ignore — המסך עובד גם בלי */ }
    })();
  }, []);

  /* היום הפתוח בשלב 5 נשען על האירועים, שמגיעים אחרי הטעינה (30.12) */
  useEffect(() => { if (events.length) setData(buildStages(events)); }, [events]);

  useEffect(() => {
    setData(buildStages(events));
    /* מועדי הפגישות והסימון של הרכז/ת מגיעים מהשרת אחרי הטעינה (28.12) */
    const onSync = () => setData(buildStages(events));
    window.addEventListener("meetings-synced", onSync);
    try {
      const ob = JSON.parse(localStorage.getItem("onboarding") || "{}");
      setName(ob.firstName || localStorage.getItem("user-name") || "");
    } catch { /* ignore */ }
    return () => window.removeEventListener("meetings-synced", onSync);
  }, []);

  if (!data) return <div style={{ minHeight: "100vh", background: "#fbf9f5" }} />;

  /* תחנת רשות שלא נעשתה לא נספרת במכנה (30.12) — אחרת מי שדילג/ה עליה לא מגיע/ה ל-100% לעולם */
  const allStops = data.stages.flatMap(s => s.stops).filter(s => !s.optional || s.done);
  const doneCount = allStops.filter(s => s.done).length;

  return (
    <div dir="rtl" className="min-h-screen pb-28" style={{ background: "#fbf9f5", fontFamily: "'Heebo', sans-serif" }}>
      <div className="px-5 pt-10 pb-6" style={{ background: NAVY, color: "#fff" }}>
        <div className="max-w-[620px] mx-auto">
          <h1 className="text-[26px] font-black">
            {name ? `המסע של ${name}` : "המסע שלך"}
          </h1>
          <div className="text-[13.5px] mt-1.5" style={{ opacity: 0.8 }}>
            {doneCount} תחנות כבר מאחוריך · שלב {data.current} מתוך {data.stages.length}
          </div>
          {/* פס התקדמות אחד — הישג לפני רשימה */}
          <div className="h-2 rounded-full mt-3 overflow-hidden" style={{ background: "rgba(255,255,255,0.18)" }}>
            <div className="h-full rounded-full" style={{ width: `${(doneCount / allStops.length) * 100}%`, background: ORANGE, transition: "width .6s" }} />
          </div>
          {/* מפת המסע ברמה גבוהה — מה באפליקציה ומה עם הרכז/ת (23.11) */}
          <Link href={cachedCohort() === "alumni" ? "/how-it-works?cohort=alumni" : "/how-it-works"}
            className="inline-block text-[12.5px] font-bold mt-3" style={{ color: "#fff", opacity: 0.8 }}>
            איך בנוי המסע? ←
          </Link>
        </div>
      </div>

      <div className="max-w-[620px] md:max-w-[720px] mx-auto px-5 pt-5">
        <Serpentine stages={data.stages} current={data.current} />

        {/* אירוע קרוב — מה שדורש פעולה בזמן, לפני הציר */}
        {!!events.length && (
          <div className="mb-5">
            <div className="text-[12px] font-black mb-2" style={{ color: ORANGE }}>קרוב אליך</div>
            <EventsList events={events} limit={1} />
          </div>
        )}

        {data.stages.map((stage, si) => {
          const stageDone = stage.stops.every(s => s.done);
          const isCurrent = stage.n === data.current;
          const isFuture = stage.n > data.current;
          return (
            <div key={stage.n} id={`stage-${stage.n}`} className="flex gap-3.5 md:hidden" style={{ scrollMarginTop: 16 }}>
              {/* הציר — נקודה וקו, בדיוק כמו במרחב ההמתנה */}
              <div className="flex flex-col items-center shrink-0">
                <div className="w-4 h-4 rounded-full mt-1.5"
                  style={{
                    background: stageDone ? GREEN : isCurrent ? ORANGE : "#e3ddd2",
                    boxShadow: isCurrent ? "0 0 0 5px #fff3e2" : "none",
                  }} />
                {si < data.stages.length - 1 && (
                  <div className="w-[2px] flex-1" style={{ background: "#ece7de", marginTop: 4 }} />
                )}
              </div>

              <div className="flex-1 pb-7 min-w-0">
                <div className="text-[12px] font-black" style={{ color: stageDone ? GREEN : isCurrent ? "#b35e00" : "#a8a195" }}>
                  {stageDone ? "הושלם" : isCurrent ? "אתה כאן" : `שלב ${stage.n}`}
                </div>
                <div className="text-[18px] font-black mt-0.5" style={{ color: isFuture ? "#a8a195" : "#1b1f27" }}>
                  {stage.title}
                </div>

                <div className="flex flex-col gap-1.5 mt-2.5">
                  {stage.stops.map(stop => {
                    /*
                      QA 14.12: טעימה שהושלמה הוצגה 🔒 כי שלב 3 "עתידי" (פגישה 1 עוד לא
                      סומנה). מה שנעשה באמת הוא ✓ תמיד — המנעול רק על מה שעוד לא.
                    */
                    const lockedStop = isFuture && !stop.done && !stop.open;
                    const skipped = stop.optional && !stop.done;
                    const inner = (
                      <>
                        <span className="text-[13px] shrink-0" style={{ color: lockedStop || skipped ? "#c9c4ba" : stop.done ? GREEN : ORANGE }}>
                          {lockedStop ? "🔒" : stop.done ? "✓" : skipped ? "◌" : "○"}
                        </span>
                        <span className="flex flex-col min-w-0">
                          <span className="text-[13.5px] leading-snug" style={{ color: lockedStop ? "#a8a195" : stop.done ? "#1b1f27" : "#5c6473" }}>
                            {stop.label}
                          </span>
                          {stop.sub && (
                            <span className="text-[12px] leading-snug" style={{ color: "#8a8377" }}>{stop.sub}</span>
                          )}
                        </span>
                        {stop.done && stop.href && (
                          <span className="text-[12px] mr-auto shrink-0" style={{ color: NAVY }}>←</span>
                        )}
                      </>
                    );
                    const cls = "flex items-center gap-2 rounded-xl px-3 py-2.5";
                    const style = {
                      background: "#fff",
                      border: `1px solid ${stop.done ? "rgba(5,150,105,0.22)" : "rgba(0,0,0,0.07)"}`,
                      opacity: lockedStop ? 0.6 : 1,
                      textDecoration: "none",
                    };
                    // רק תחנות שכבר עברת בהן נלחצות — הנעילות נשמרות מעצם המבנה
                    return stop.href && (stop.done || (isCurrent && !isFuture) || stop.open || stop.optional) ? (
                      <Link key={stop.label} href={stop.href} className={cls} style={style}>{inner}</Link>
                    ) : (
                      <div key={stop.label} className={cls} style={style}>{inner}</div>
                    );
                  })}
                </div>
              </div>
            </div>
          );
        })}

        <div className="text-[12px] text-center pb-4 pt-1" style={{ color: "rgba(0,0,0,0.35)" }}>
          כל מה שעברת נשאר פתוח — אפשר לחזור לכל תחנה מתי שרוצים
        </div>

        <div className="text-center pb-6">
          <button
            type="button"
            onClick={handleSignOut}
            className="text-[12.5px] font-bold underline"
            style={{ color: "rgba(0,0,0,0.4)" }}
          >
            התנתקות
          </button>
        </div>
      </div>
      <BottomNav />
    </div>
  );
}
