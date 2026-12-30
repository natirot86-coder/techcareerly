/**
 * GET /api/coordinator — הנתונים למסך הרכזת.
 *
 * רץ בצד שרת עם המפתח הסודי (SUPABASE_SECRET_KEY), כי ה-RLS מגביל כל מועמד
 * לשורה שלו — והרכזת צריכה לראות את כולם. **המפתח לעולם לא מגיע לדפדפן.**
 *
 * כוכב הצפון של המסך: "מי צריך אותי היום" — תור חילוץ, לא CRM. לכן ה-API
 * מחזיר סיגנלים ממוינים לפי דחיפות, וכל סיגנל נושא את הסיבה שלו במילים.
 *
 * שער גישה: verifyCoordinator (7.9) — קוד חירום משותף, או זהות אישית
 * מ-OTP. כשידועה זהות אישית, הרשימה מסוננת ל"שלי" — מועמד/ת ששויכו
 * לרכזת אחרת מוסתרים, אבל מי שעוד לא שויך/ה לאף אחד/ת נשאר/ת גלוי/ה
 * לכולם (אחרת שיוך חסר = מועמד/ת שנעלם/ת בלי שאיש רואה).
 */
import { NextRequest, NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { verifyCoordinator, canSeeEveryone } from "@/lib/serverCoordinatorAuth";
import { mondayBoard, mondaySetCoordinator, heKey, type BoardRow } from "@/lib/monday";
import { clusterPeople, meetingKind, phoneKey } from "@/lib/personIdentity";
import { findDuplicates, type DupGroup } from "@/lib/duplicates";
import { fetchAll } from "@/lib/fetchAll";
import { SELF_ANSWER_UNTIL } from "@/data/meetings";
import { liveBookings } from "@/lib/bookings";
import { buildJourney, type JBooking, type JourneyPerson } from "@/lib/myJourney";

export const dynamic = "force-dynamic";

type Signal = {
  severity: 1 | 2 | 3; // 1 = הכי דחוף
  reason: string;
  action: "call" | "whatsapp" | "watch";
};

export async function GET(req: NextRequest) {
  const auth = await verifyCoordinator(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secret) {
    return NextResponse.json({ error: "SUPABASE_SECRET_KEY not configured" }, { status: 503 });
  }

  const db = createClient(url, secret, { auth: { persistSession: false } });

  /*
   * ── זמנים (14.12) ─────────────────────────────────────────────────────────
   * המסך הציג "טוען…" 10–13 שניות. מדידה מהמכונה המקומית: קריאת לוח אינטק
   * ממאנדיי ~2.5 שניות **וה-GET קרא אותו פעמיים** (הלוח לרכז/ת, ושוב בתוך
   * withPersonContext) — ובמסך "כל הרכזות" גם findDuplicates קורא אותו בעצמו;
   * כל האירועים (3,230) ~1.4 שניות ב-5 עמודים; המשתתפים (1,192) ~0.5.
   * הכל רץ **בטור**. עכשיו הלוח נקרא פעם אחת, במקביל ל-Supabase, והכפילויות
   * מתחילות מוקדם. `timings` בתשובה — כדי שהמספר הבא יימדד ולא ינוחש.
   */
  const t0 = performance.now();
  let tLast = t0;
  const timings: Record<string, number> = {};
  const tick = (k: string) => { const n = performance.now(); timings[k] = Math.round(n - tLast); tLast = n; };

  /* הבורר "צפייה בתור" (ראה ההערה למטה) — מחושב כאן כי שליפת הפגישות תלויה בו */
  const viewAs = req.nextUrl.searchParams.get("as");
  const effectiveId =
    canSeeEveryone(auth.role) ? (viewAs || null) : auth.coordinatorId;

  /* ⚠️ בלי MONDAY_TOKEN מחזיר null והמסך נופל חזרה להתנהגות הקודמת בדיוק */
  const fullBoardP: Promise<BoardRow[] | null> = mondayBoard(null).catch(() => null);

  /*
    כל ההזמנות ב-Cal, כולל ביטולים (22.12) — פעם אחת לבקשה. משמשות גם את הקשר
    האדם בפגישות (withPersonContext, שקרא אותן בעצמו) וגם את "המסע של המשתתפים
    שלי", שצריך את הביטולים כדי לא לספור פגישה שבוטלה כפגישה שנקבעה.
  */
  const allBookingsP: Promise<JBooking[] | null> = fetchAll(() => db.from("cal_bookings")
    .select("id, title, start_time, created_at, attendee_name, attendee_phone, attendee_email, trigger, outcome, uid:raw->>uid, puid:raw->payload->>uid, movedFrom:raw->payload->>rescheduleUid")
    .order("id"))
    .then(r => (r.error ? null : (r.data ?? []) as unknown as JBooking[]))
    .catch(() => null);

  /*
    ⚠️ fetchAll ולא קריאה ישירה (1.12): Supabase מחזיר עד 1,000 שורות לבקשה
    ומתעלם מ-.limit() גבוה יותר בשקט. עד היום האירועים נחתכו ב-9.11, ומי שלא
    נכנס מאז הופיע עם מפת מסע ריקה — גם בשלב 5. וטבלת המשתתפים כבר מעל 1,000.
  */
  const [candidates, events, tasks, scct, ranks, staffRes, bookingsRes, unmatchedRes, everyoneRes] = await Promise.all([
    fetchAll(() => db.from("candidates")
      .select("id, first_name, last_name, gender, age, status, region, current_stage, last_active_at, created_at, chosen_domain, coordinator_id, cohort, phone, phone_verified, onboarding_completed_at, is_test, tag, fast_track_domain")
      .order("last_active_at", { ascending: false, nullsFirst: false }).order("id")),
    fetchAll(() => db.from("funnel_events")
      .select("candidate_id, name, props, created_at")
      .order("created_at", { ascending: false }).order("id")),
    fetchAll(() => db.from("plan_tasks")
      .select("candidate_id, title, due_date, status, open_count").order("candidate_id")),
    db.from("scct_scores")
      .select("candidate_id, domain_id, interest, self_efficacy"),
    // לאן הוא הלך: הדירוג מהחשיפה. מוצג לצד התחום שנבחר בסוף
    db.from("domain_rankings")
      .select("candidate_id, domain_id, rank")
      .order("rank", { ascending: true }),
    /* הסגל — נטען תמיד, גם רכזת צריכה שהמזהה יתורגם לשם על הכרטיס. "צופה בתור" רק מי שמלווה (QA 16.10) */
    db.from("coordinators")
      .select("id, name, quota_weight").eq("active", true).neq("takes_participants", false).neq("name", "").order("name"),
    /* הפגישות שלי — ראה ההערה ליד השימוש */
    (async () => {
      const BASE = "id, title, start_time, attendee_name, attendee_phone, attendee_email, trigger, candidate_id, coordinator_id, outcome, outcome_at, outcome_note";
      const query = (cols: string) => {
        let qb = db.from("cal_bookings").select(cols).order("start_time", { ascending: false }).limit(200);
        /* רכזת רואה את שלה; מנהל התוכנית (בלי זיהוי רכזת) רואה הכל */
        if (effectiveId) qb = qb.eq("coordinator_id", effectiveId);
        return qb;
      };
      try {
        let { data, error } = await query(`${BASE}, uid:raw->>uid, puid:raw->payload->>uid, movedFrom:raw->payload->>rescheduleUid`);
        /* אם שליפת השדות מה-raw נכשלת — בלי סינון המעברים, אבל לא מסך פגישות ריק */
        if (error) {
          console.error("[coordinator] bookings with uids failed:", error.message);
          ({ data, error } = await query(BASE));
        }
        return (data ?? []) as unknown[];
      } catch { return [] as unknown[]; } /* הטבלה או העמודה עוד לא קיימות — לא שוברים את המסך */
    })(),
    /* הזמנות Cal שלא הותאמו לאף מועמד */
    (async () => {
      try {
        const { data } = await db
          .from("cal_bookings")
          .select("id, title, start_time, attendee_name, attendee_phone, trigger")
          .is("candidate_id", null)
          .gte("start_time", new Date().toISOString())
          .neq("trigger", "BOOKING_CANCELLED")
          .order("start_time")
          .limit(20);
        return (data ?? []) as unknown[];
      } catch { return [] as unknown[]; }
    })(),
    /* כל הסגל (גם מי שלא מלווה) — "אצל מי הפגישה" (2.11) */
    db.from("coordinators").select("id, name"),
  ]);
  tick("supabase");

  const err = candidates.error ?? events.error ?? tasks.error ?? scct.error ?? ranks.error;
  if (err) return NextResponse.json({ error: err.message }, { status: 500 });

  /*
    כפילויות בלוח (נתי, 2.11) — למנהלת/בעלים במסך "כל הרכזות" בלבד. קורא את
    הלוח בעצמו (~2.5 שניות), ולכן מתחיל כאן ונאסף בסוף — במקביל לכל השאר.
  */
  const duplicatesP: Promise<DupGroup[] | null> = (canSeeEveryone(auth.role) && !effectiveId)
    ? (async () => {
        try {
          const verified = new Set((candidates.data ?? [])
            .filter(c => c.phone_verified && !c.is_test).map(c => phoneKey(c.phone)).filter(Boolean));
          return await findDuplicates(verified);
        } catch (e) { console.error("[coordinator] duplicates failed:", e); return null; }
      })()
    : Promise.resolve(null);

  const now = Date.now();
  const DAY = 86400000;

  /**
   * תאריך בטוח.
   *
   * `new Date("משהו לא תקין").toISOString()` **זורק RangeError**, ובמסלול
   * הזה שגיאה אחת מפילה את כל התשובה — כלומר שורה פגומה אחת מחשיכה את
   * המסך לכל הרכזות. מחזיר 0 במקום להתפוצץ.
   */
  const ms = (v: unknown): number => {
    const t = v ? new Date(v as string).getTime() : NaN;
    return Number.isFinite(t) ? t : 0;
  };
  const iso = (t: number): string | null =>
    Number.isFinite(t) && t > 0 ? new Date(t).toISOString() : null;

  let skipped = 0;

  // כניסה אישית (7.9) — "מי צריך אותי" מסונן לשלי + מי שעוד לא שויך לאף אחת
  /*
    ⚠️ שורה ב-candidates נוצרת ב**כל כניסה ראשונה לאפליקציה** — ensureCandidateId
    עושה signInAnonymously ואז upsert, עוד לפני שנשאלה שאלה אחת. כלומר הטבלה
    סופרת **דפדפנים, לא אנשים**: ב-4.10 היו בה 87 שורות, מהן 4 עם שם.
    השאר הן בדיקות שלנו וכניסות חטופות.

    בלי הסינון הזה הרכזת פותחת את התור ורואה 87 "מועמדים" שרובם רוחות —
    מסך שמשקר בשקט, ובדיוק בכיוון שהופך אותו לחסר שימוש: מי שבאמת צריך
    אותה נקבר ברעש.

    **הסף הוא התחלת אונבורדינג ולא סיומו** — מי שהתחיל ונטש הוא בדיוק
    מי שהיא צריכה לראות.
  */
  /*
    ── מי רואה מה (4.10) ──────────────────────────────────────────────
    רכזת רואה את שלה. **מנהלת רואה את כולן**, ויכולה לצפות בתצוגה של
    רכזת מסוימת עם ?as= — כדי שתוכל לשבת לידה ולראות בדיוק את המסך שלה.
    זה מחליף את הפתרון שהיה: לחלוק קוד חירום, שמוחק את התיעוד של מי עשה מה.
  */
  const real = (candidates.data ?? []).filter(
    c =>
      /*
        רשומות בדיקה מסומנות ב-is_test (מיגרציה 010). סינון לפי תוכן לא
        יכול לתפוס אותן — "שדגלח ראר" נראה כמו שם — ולכן הסימון מפורש,
        והכלל האוטומטי הוא שטלפון של רכזת לעולם אינו מועמד אמיתי.
      */
      !c.is_test &&
      (String(c.first_name ?? "").trim() || c.onboarding_completed_at || String(c.phone ?? "").trim())
  );

  const myCandidates = effectiveId
    ? real.filter(c => !c.coordinator_id || c.coordinator_id === effectiveId)
    : real;

  const staff = (staffRes.data ?? []) as { id: string; name: string; quota_weight?: number | string | null }[];
  const staffNames = new Map(staff.map(c => [c.id, c.name]));

  const queue = myCandidates.flatMap(c => {
   try {
    const signals: Signal[] = [];
    const myEvents = (events.data ?? []).filter(e => e.candidate_id === c.id);
    const myTasks = (tasks.data ?? []).filter(t => t.candidate_id === c.id);
    const myScct = (scct.data ?? []).filter(s => s.candidate_id === c.id);
    const myRanks = (ranks.data ?? []).filter(r => r.candidate_id === c.id).map(r => r.domain_id as string);

    // 1 — פספוס פגישה: הסיגנל החזק ביותר בפאנל
    const missed = myEvents.find(e => e.name === "meeting1_checkin" && (e.props as { result?: string })?.result === "missed");
    if (missed) {
      const days = Math.floor((now - ms(missed.created_at)) / DAY);
      signals.push({ severity: 1, reason: `סימן/ה "לא הצלחתי להגיע" לפגישת ההיכרות${days > 0 ? ` — לפני ${days} ימים` : " — היום"}`, action: "call" });
    }

    /*
     * 1ב — אמר/ה "היה טוב" ועוד אין סימון ביומן (28.12). מאז ש"רק הסימון של הרכז/ת פותח" (נתי),
     * המשתתף/ת מחכה לרכז/ת כדי להמשיך — וזה צריך להופיע בראש התור, לא להתגלות בעוד שבוע.
     */
    for (const n of ["1", "2", "3"]) {
      const said = [...myEvents].reverse().find(e => e.name === `meeting${n}_checkin` && (e.props as { result?: string })?.result === "yes");
      if (!said || said.created_at < SELF_ANSWER_UNTIL) continue;
      const marked = myEvents.some(e => e.name === "meeting_outcome" && (e.props as { n?: string })?.n === n && e.created_at >= said.created_at);
      if (marked) continue;
      const days = Math.floor((now - ms(said.created_at)) / DAY);
      signals.push({ severity: 1, reason: `אמר/ה שפגישה ${n} התקיימה ומחכה לסימון שלך במסך הפגישות כדי להמשיך${days > 0 ? ` — כבר ${days} ימים` : ""}`, action: "watch" });
    }

    /*
     * 2 — עצר בשער בחירת הכיוון: ראה את המסך ולא בחר.
     * האופציה "עוד לא סגור" הוסרה בכוונה (נתי 20.8) — ולכן מי שעומד מול
     * השער בלי לבחור חייב להפוך לסיגנל, אחרת לקחנו את פתח המילוט
     * בלי לשים שם רכזת.
     */
    const gate = myEvents.find(e => e.name === "paths_domain_gate");
    const committedDomain = myEvents.some(e => e.name === "domain_committed") || !!c.chosen_domain;
    if (gate && !committedDomain) {
      const days = Math.floor((now - ms(gate.created_at)) / DAY);
      if (days >= 2) {
        signals.push({ severity: 2, reason: `הגיע/ה לבחירת הכיוון בשלב 4 ולא בחר/ה — ${days} ימים. שווה שיחה על התחום`, action: "call" });
      }
    }

    // 1 — דדליין מלגה שעבר עם משימה פתוחה: כסף שלא יחזור
    for (const t of myTasks) {
      if (t.status === "open" && t.due_date && ms(t.due_date) < now) {
        signals.push({ severity: 1, reason: `דדליין עבר והמשימה פתוחה: ${t.title}`, action: "call" });
      }
    }

    /*
     * שתי שתיקות שונות — וזו החשובה מבין השתיים היא השנייה.
     *
     * "נכנס" = last_active_at, שנוגעים בו בכל ניווט. אבל השדה נכתב מהשעון
     * של המכשיר, ואצל חלק מהאנשים הוא שגוי — ולכן לוקחים את המקסימום מול
     * האירוע האחרון, שמקבל חותמת מהשרת ואי אפשר לטעות בו.
     *
     * "עשה משהו" = האירוע המשמעותי האחרון. מי שנעלם לגמרי אולי סתם עסוק;
     * מי שנכנס שוב ושוב ולא מצליח להתקדם הוא מי שנתקע ולא יבקש עזרה
     * מעצמו. זה הכי קרוב שנגיע לראות חיכוך דרך המסך.
     */
    const lastEventAt = myEvents.length ? ms(myEvents[0].created_at) : 0;
    const seenAt = Math.max(ms(c.last_active_at), lastEventAt);
    const idleDays = (now - seenAt) / DAY;

    const doing = myEvents.find(e => e.name !== "app_open");
    const actionDays = doing ? (now - ms(doing.created_at)) / DAY : Infinity;

    if (idleDays >= 3 && c.current_stage >= 2) {
      signals.push({ severity: 2, reason: `לא נכנס/ה ${Math.floor(idleDays)} ימים`, action: "whatsapp" });
    } else if (idleDays < 2 && c.current_stage >= 2) {
      // נכנס, אבל לא זז — הסיגנל של "תקוע", לא של "נעלם"
      if (!doing) {
        const since = Math.floor((now - ms(c.created_at)) / DAY);
        signals.push({
          severity: 2,
          reason: `נכנס/ה אבל עוד לא התחיל/ה כלום${since > 0 ? ` — ${since} ימים מאז ההרשמה` : ""}`,
          action: "call",
        });
      } else if (actionDays >= 5) {
        signals.push({
          severity: 2,
          reason: `נכנס/ה לאחרונה אבל לא התקדם/ה ${Math.floor(actionDays)} ימים — כנראה תקוע/ה`,
          action: "call",
        });
      }
    }

    // 2 — משימה שנפתחה 3 פעמים בלי להיסגר: משהו תקוע
    for (const t of myTasks) {
      if (t.status === "open" && (t.open_count ?? 0) >= 3) {
        signals.push({ severity: 2, reason: `נפתחה 3 פעמים בלי להיסגר: ${t.title}`, action: "whatsapp" });
      }
    }

    // 3 — מדד השליחות: עניין גבוה, מסוגלות נמוכה. שיחה מחזקת, לא חילוץ
    for (const s of myScct) {
      if ((s.interest ?? 0) >= 4 && (s.self_efficacy ?? 0) <= 2) {
        signals.push({ severity: 3, reason: `עניין גבוה (${s.interest}) ומסוגלות נמוכה (${s.self_efficacy}) ב${s.domain_id} — שווה שיחה מחזקת`, action: "whatsapp" });
      }
    }

    /*
     * צ'קליסט התהליך — תשע אבני דרך, כולן נגזרות ממה שקרה (אירועים,
     * שדות, משימות) ולא ממה שדווח. זה מה שהרכזת רואה קודם; יומן
     * האירועים הגולמי משרת אנליטיקות, לא אותה.
     */
    const has = (n: string, pred?: (props: Record<string, unknown>) => boolean) =>
      myEvents.some(e => e.name === n && (!pred || pred((e.props ?? {}) as Record<string, unknown>)));
    const tastedDomains = new Set(
      myEvents
        .filter(e => e.name === "scct_done" || e.name === "sim_start")
        .map(e => String((e.props as { domain?: string } | null)?.domain ?? ""))
        .filter(Boolean)
    ).size;
    /*
      הצ׳קליסט נגזר מהקוהורט (31.8): לבוגרי טק-קריירה אין שלב
      טעימות ואין פגישת בחירת תחום. שורה שלעולם לא תסומן אינה
      "משימה פתוחה" — היא רעש שמסתיר את מי שבאמת תקוע.
    */
    const cohort = String(c.cohort ?? "main");
    const checklist = [
      { label: "נרשם/ה לאפליקציה", done: true },
      { label: "קבע/ה פגישת היכרות", done: has("meeting_booked", pr => pr.n === "1") || has("meeting1_checkin") },
      { label: "הגיע/ה לפגישה 1", done: has("meeting_outcome", pr => pr.n === "1" && pr.outcome === "happened")
        || myEvents.some(e => e.name === "meeting1_checkin" && (e.props as { result?: string })?.result === "yes" && e.created_at < SELF_ANSWER_UNTIL) },
      ...(cohort === "alumni" ? [] : [
        { label: "טעם/ה תחומים", done: tastedDomains > 0, detail: tastedDomains ? `${tastedDomains} תחומים` : undefined },
        { label: "קבע/ה פגישת בחירת תחום", done: has("meeting_booked", pr => pr.n === "2") },
        { label: "בחר/ה כיוון", done: has("domain_committed") || !!c.chosen_domain },
      ]),
      { label: cohort === "alumni" ? "קבע/ה פגישה 2 — נעילת מסלול" : "קבע/ה פגישת נעילת מסלול", done: has("meeting_booked", pr => pr.n === "3") },
      { label: "בחר/ה מוסד", done: has("institution_committed") },
      { label: "נרשם/ה ללימודים", done: myTasks.some(t => t.status === "done" && /הרשמה/.test(t.title ?? "")) || has("enrollment_doc_uploaded") },
      { label: "העלה/תה אישור לימודים", done: has("enrollment_doc_uploaded") },
    ];

    const name = [c.first_name, c.last_name].filter(Boolean).join(" ") || "מועמד/ת ללא שם";
    return [{
      id: c.id,
      name,
      anonymous: !c.first_name,
      /* לעריכה (8.10) — השדות הגולמיים, לצד name/anonymous המחושבים למעלה */
      firstName: c.first_name,
      lastName: c.last_name,
      gender: c.gender,
      age: c.age,
      status: c.status,
      region: c.region,
      /* לזיהוי באיזור השיוך (16.9) — אותו טלפון שכבר מוצג לרכזת בכל מקום אחר */
      phone: c.phone || null,
      stage: c.current_stage,
      domain: c.chosen_domain,
      coordinatorId: c.coordinator_id ?? null,
      /*
        ⚠️ **השם ולא רק המזהה** (8.10). המזהה הוחזר מאז 20.8 ואף מסך לא
        הציג אותו — נתי ראה כרטיס מסע בלי רכז/ת והניח שהשיוך חסר, בזמן
        שהוא היה מלא. מזהה שאף אחד לא מתרגם שווה לשדה ריק.
      */
      coordinatorName: staffNames.get(c.coordinator_id ?? "") ?? null,
      /* false = הוקלד ביד ולא אומת ב-SMS. ראה מיגרציה 014 */
      phoneVerified: !!c.phone_verified,
      /* מאיפה/איך האדם נכנס — למשל אינטייק פרונטלי. ריק = ברירת המחדל (020) */
      tag: c.tag ?? null,
      /* בוגרי טק-קריירה מדלגים על שלב הטעימות — בלי זה הם ייראו לרכזת
         תקועים לנצח בתחנה שאינה שלהם, ותור החילוץ יתמלא ברעש */
      cohort: c.cohort ?? "main",
      fastTrack: (c.fast_track_domain as string | null) ?? null,
      ranked: myRanks,
      lastActive: iso(seenAt),
      lastAction: doing?.created_at ?? null,
      checklist,
      signals: signals.sort((a, b) => a.severity - b.severity),
      topSeverity: signals.length ? Math.min(...signals.map(s => s.severity)) : 9,
      /*
        ציר הזמן — למסך הפרט: 40 האחרונים (מה קורה עכשיו) **ועוד כל אבני הדרך** בלי תקרה (13.12).
        מפת המסע נבנית מהציר הזה; עם 40 בלבד, מי שפעיל איבד את התחנות המוקדמות — אברהם (165
        אירועים) הוצג "0 טעימות הושלמו" כי הטעימות שלו מ-22.11 היו מחוץ לחלון. sim_step/paths_question
        וכדומה נשארים רק ב-40 האחרונים — הם רעש לציר, לא ראיה לתחנה.
      */
      timeline: (() => {
        const recent = myEvents.slice(0, 40);
        const milestones = myEvents.slice(40).filter(e => MILESTONE_EVENTS.has(e.name));
        return [...recent, ...milestones].map(e => ({ name: e.name, props: e.props, at: e.created_at }));
      })(),
    }];
   } catch (e) {
    // שורה פגומה לא מפילה את המסך — היא מדולגת ונספרת, כדי שלא תיעלם בשקט
    console.error("coordinator: skipping candidate", c.id, e);
    skipped++;
    return [];
   }
  });

  queue.sort((a, b) => a.topSeverity - b.topSeverity || ms(b.lastActive) - ms(a.lastActive));

  /*
   * הזמנות Cal עתידיות שלא הותאמו למועמד לפי טלפון — תור שיוך ידני.
   * (ההתאמה האוטומטית היא התאמה מלאה בלבד; ניחוש לפי שם היה מסוכן.)
   */
  /*
    כל הפגישות של הרכזת הנצפית — עבר ועתיד, מותאמות ולא (4.10).
    קודם היה כאן רק תור החריגים, וזה ענה על "מי לא זוהה" אבל לא על
    השאלה שהרכזת באמת שואלת: **"מי קבע איתי ומתי"**. היומן שלה מלא
    ומסך הניהול הראה יומן ריק — מסך שאי אפשר לסמוך עליו.
  */


  let myBookings: unknown[] = [];
  {
    /*
      שינוי מועד ב-Cal מגיע כשורה **חדשה** (BOOKING_RESCHEDULED) שמצביעה על
      הישנה, והישנה נשארת עם המועד הקודם. בלי הסינון הזה היא הופכת ל"פגישה
      שעברה ולא סומנה" — פגישה שמעולם לא התקיימה, ואין מה לסמן בה (29.10).
    */
    type B = { uid?: string | null; puid?: string | null; movedFrom?: string | null };
    const rows = bookingsRes as B[];
    const moved = new Set(rows.map(b => b.movedFrom).filter(Boolean));
    myBookings = rows
      .filter(b => !moved.has(b.uid ?? b.puid ?? ""))
      .map(({ uid: _u, puid: _p, movedFrom: _m, ...rest }) => rest);
  }

  const unmatched: unknown[] = unmatchedRes;
  tick("queue");

  /*
   * ── הרשימה מהלוח (נתי, 5.10) ───────────────────────────────────────────────
   * `queue` נבנה מ-candidates, כלומר **רק ממי שכבר נכנס לאפליקציה**. נכון
   * להיום אף אחד מה-44 לא נכנס, ולכן הטאב "כל המשתתפים" היה ריק בזמן
   * שלרכזת 21 אנשים בליווי. הבעלות על "מי נמצא ברשימה" היא של לוח אינטק.
   *
   * ⚠️ הטלפון הוא המפתח שמחבר — `inApp` נגזר ממנו, ולכן אדם שהקליד
   * באפליקציה מספר אחר ייראה כאן כמי שלא נכנס. זו הסיבה שהסתירה הזאת
   * נספרת בסריקת הסנכרון במקום להיות מוסקת כאן בשקט.
   *
   * ⚠️ בלי MONDAY_TOKEN מחזיר null והמסך נופל חזרה להתנהגות הקודמת בדיוק.
   */
  let board: (BoardRow & { inApp: boolean; nextMeeting: string | null; linkSent: LinkSent | null })[] | null = null;
  let fullBoard: BoardRow[] | null = null;
  /* "המסע של המשתתפים שלי" (22.12) — null כשאין לוח */
  let journey: JourneyPerson[] | null = null;
  try {
    /*
     * ⚠️ **הבורר "צפייה בתור" לא הגיע עד לכאן** (נתי, 11.10). הפגישות סוננו
     * לפי effectiveId והלוח לפי תפקיד בלבד — אז כל רכזת שנבחרה הציגה את
     * הפגישות שלה ואת **כל** הלוח. מסך שחצי ממנו מסונן גרוע מכלום.
     * ושם שלא נמצא בסגל ⇒ רשימה ריקה, לא הכל: אנשים של רכזת אחרת גרועים מריק.
     */
    const boardFor = auth.role === "coordinator" ? auth.name
      : effectiveId ? (staffNames.get(effectiveId) ?? "\u0000") : null;
    /* הלוח נקרא פעם אחת לכל הבקשה (14.12); הסינון לרכז/ת — אותו כלל כמו ב-mondayBoard: שם פרטי מכווץ */
    fullBoard = await fullBoardP;
    tick("monday");
    const want = boardFor ? heKey(boardFor.split(/\s+/)[0]) : null;
    const rows = fullBoard ? fullBoard.filter(r => !want || heKey(r.coordinator.split(/\s+/)[0]) === want) : null;
    if (rows) {
      const appPhones = new Set(
        (candidates.data ?? []).map(c => String(c.phone ?? "").replace(/\D/g, "")).filter(Boolean)
      );
      const nextBy = new Map<string, string>();
      /* 28.12: הזמנה תקפה מ-bookings.ts — פגישה שבוטלה הוצגה כ"פגישה הבאה" */
      for (const b of liveBookings(myBookings as { attendee_phone?: string; start_time?: string; trigger?: string }[])) {
        const ph = (b.attendee_phone ?? "").replace(/\D/g, "");
        if (!ph || !b.start_time) continue;
        if (b.start_time < new Date().toISOString()) continue;
        const cur = nextBy.get(ph);
        if (!cur || b.start_time < cur) nextBy.set(ph, b.start_time);
      }
      const sentIds = rows.filter(r => r.status === "נשלח קישור").map(r => r.id);
      /*
        איפה בהרשמה עצר/ה — לכל השורות ולא רק ל"נשלח קישור" (22.12): מי שהסטטוס שלו
        זז הלאה ביד (או נשכח מאחור) עדיין יכול להיות מי שנתקע בהרשמה.
      */
      const allIds = rows.map(r => r.id);
      const [sentAt, stoppedAt, statusLog, allBookings] = await Promise.all([
        linkSentDates(db, sentIds), registrationStops(db, allIds), statusHistory(db, allIds), allBookingsP,
      ]);
      /* 30.12: קביעה כבר לא מעבירה ל"בתהליך פעיל" (רק סימון "התקיימה") — מי שקבע/ה נשאר/ת ב"נשלח קישור" ואינו/ה תקוע/ה */
      const bookedPhones = new Set(liveBookings(allBookings ?? []).map(b => phoneKey(b.attendee_phone).slice(-9)).filter(k => k.length === 9));
      board = rows.map(r => {
        const inApp = !!r.phone && appPhones.has(r.phone);
        const booked = bookedPhones.has(phoneKey(r.phone).slice(-9));
        const ls = booked ? null : linkSentState(r, inApp, sentAt.get(r.id));
        const where = inApp ? null : stoppedAt.get(r.id) ?? null;
        /* אירוע הרשמה עם מזהה השורה = אדם הגיע לאפליקציה (31.10). לחיצה בלבד
           יכולה להיות סורק מייל או תצוגה מקדימה של וואטסאפ */
        const stage = ls && where && ls.stage !== "registered" ? "arrived" as const : ls?.stage;
        return { ...r, inApp, nextMeeting: nextBy.get(r.phone) ?? null, linkSent: ls && { ...ls, stage: stage!, where } };
      });
      try {
        journey = buildJourney({
          rows,
          candidates: real.map(c => ({
            id: c.id, phone: c.phone, cohort: c.cohort, fast_track_domain: c.fast_track_domain,
            chosen_domain: c.chosen_domain, created_at: c.created_at, last_active_at: c.last_active_at,
            phone_verified: c.phone_verified,
          })),
          events: (events.data ?? []) as { candidate_id: string; name: string; props: unknown; created_at: string }[],
          bookings: allBookings ?? [],
          statusLog,
          regStops: stoppedAt,
        });
      } catch (e) { console.error("[coordinator] journey failed:", e); }
    }
  } catch { /* מאנדיי לא זמין — המסך ממשיך בלעדיו */ }

  /*
   * ── אותו אדם, שמות שונים (נתי, 29.10) ──────────────────────────────────────
   * "נתן" ו"נתן קבדה" קבעו שתי פגישות 1 — אותו טלפון. בדיקה ב-29.10: ל-7
   * מתוך 22 אנשים יש פגישה 1 כפולה, ורובן אינן טעות: לא הגיע/ה וקבע/ה שוב,
   * או **כבר נפגשו ונכנס/ה ליומן של פגישה 1 במקום 2**. הרכז/ת צריכ/ה לדעת
   * את זה לפני השיחה. הזהות לפי טלפון/מייל (personIdentity), על **כל**
   * הפגישות — גם אצל רכז/ת אחר/ת — והשם הקנוני מלוח אינטק.
   * ⚠️ לא ממזגים ולא מוחקים. התגית אומרת "זה אותו אדם"; ההחלטה של הרכז/ת.
   */
  /*
   * נרשם/ה ולא קבע/ה, ב"נשלח קישור" יום או יותר — סיגנל בתור "מי צריך אותי
   * היום" (31.10). הכרטיסים מראים את התמונה; התור הוא מה שגורם להרים טלפון.
   * רק מי שבאפליקציה נמצא בתור, ולכן רק השלב הזה — את השאר מראים הכרטיסים.
   */
  /*
    ⚠️ מ-22.12 נגזר מהמסע (מה שקרה) ולא מהסטטוס "נשלח קישור": מי שהסטטוס שלו זז
    הלאה ביד ועדיין לא קבע/ה היה בלתי נראה כאן — 1 מתוך 6 ב-21.12.
  */
  for (const j of journey ?? []) {
    if (j.group !== "m1" || !j.candidateId || j.nextMeeting || j.days === null || j.days < 1) continue;
    if (!j.step.startsWith("לא") && !j.step.startsWith("פתחו")) continue; /* רק מי שלא קבע/ה — לא מי שלא הגיע/ה */
    if (j.step.startsWith("לא הגיעו")) continue;
    const q = queue.find(x => x.id === j.candidateId);
    if (!q) continue;
    q.signals.push({ severity: j.days >= 4 ? 1 : 2, reason: `נרשם/ה לפני ${j.days} ימים ולא קבע/ה פגישת היכרות (${j.step})`, action: "call" });
    q.signals.sort((a, b) => a.severity - b.severity);
    q.topSeverity = Math.min(...q.signals.map(s => s.severity));
  }

  tick("board");
  try {
    myBookings = await withPersonContext(myBookings as Booking[], fullBoard ?? [], await allBookingsP);
  } catch (e) { console.error("[coordinator] person context failed:", e); }
  tick("personContext");

  /*
    אצל מי הפגישה (נתי, 2.11) — במסך "כל הרכזות" מאיה ראתה פגישות בלי לדעת
    של מי. כל הסגל ולא רק מי שמלווה: פגישה ביומן של נתי היא בדיוק מה
    שמנהלת צריכה לראות. מזהה שלא בסגל ⇐ null, והמסך מסמן "לא זוהה".
  */
  {
    const everyone = (everyoneRes.data ?? []) as { id: string; name: string }[];
    const nameOf = new Map(everyone.map(c => [c.id as string, c.name as string]));
    myBookings = (myBookings as { coordinator_id?: string | null }[]).map(b => ({
      ...b, coordinatorName: b.coordinator_id ? nameOf.get(b.coordinator_id) ?? null : null,
    }));
  }

  /*
    כפילויות בלוח (נתי, 2.11) — למנהלת/בעלים במסך "כל הרכזות" בלבד. האפליקציה
    מציגה וממליצה; המחיקה במאנדיי, אחרי שהמנהלת והרכז/ת בדקו (src/lib/duplicates.ts).
  */
  const duplicates: DupGroup[] | null = await duplicatesP;
  tick("duplicates");
  timings.total = Math.round(performance.now() - t0);

  return NextResponse.json({
    generatedAt: new Date().toISOString(),
    /* משכי השלבים במילישניות (14.12) — לדיבאג בלבד, לא מוצג */
    timings,
    duplicates,
    board,
    journey,
    unmatchedBookings: unmatched,
    myBookings,
    role: auth.role,
    viewingAs: effectiveId,
    /* המנהלת צריכה את הרשימה כדי לבחור את מי לצפות */
    /*
      "צופה בתור" — רק מי שנושא/ת מכסה (נתי, 2.11). מאיה (0) קיבלה כפתור משלה
      ומסך כמעט ריק, ועלולה הייתה לחשוב שזו התצוגה שלה כמנהלת. שמות לכרטיסים
      (staffNames) עדיין כוללים את כולם — משתתף/ת שמשויך/ת אליה מוצג/ת עם שמה.
    */
    staff: canSeeEveryone(auth.role) ? staff.filter(c => Number(c.quota_weight ?? 1) > 0).map(({ id, name }) => ({ id, name })) : [],
    needsAttention: queue.filter(q => q.signals.length > 0),
    quiet: queue.filter(q => q.signals.length === 0).length,
    // הרשימה המלאה — לטאב ״כל המשתתפים״ ולדף מנהל התוכנית (20.8)
    quietList: queue.filter(q => q.signals.length === 0),
    total: queue.length,
    skipped, // שורות שלא ניתן היה לחשב — 0 במצב תקין
  });
}

/**
 * POST /api/coordinator — שיוך רכזת למועמד (מדף מנהל התוכנית).
 * אותו שער גישה. דורש את עמודת coordinator_id (מיגרציה 003) — עד שהיא
 * רצה, מוחזרת שגיאה מפורשת במקום כישלון שקט.
 */
export async function POST(req: NextRequest) {
  const auth = await verifyCoordinator(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secret) return NextResponse.json({ error: "SUPABASE_SECRET_KEY not configured" }, { status: 503 });

  const body = await req.json().catch(() => null) as
    { candidateId?: string; coordinatorId?: string; phone?: string } | null;
  if (!body?.candidateId) return NextResponse.json({ error: "candidateId required" }, { status: 400 });

  /*
   * ── טלפון שהוקלד ביד (נתי, 8.10) ─────────────────────────────────────────
   * מי שלא הסתדר עם אימות ה-SMS נכנס בלי טלפון, ואז הוא **בלתי נראה לכל
   * החיבורים**: הזמנת Cal לא מותאמת, השורה בלוח לא מתחברת, והרכזת לא
   * רואה שהוא בכלל נכנס.
   *
   * ⚠️ **נשמר עם `phone_verified = false`.** טלפון מ-OTP הוא הוכחה שהמכשיר
   * ביד שלו; טלפון שהוקלד הוא טענה. השימוש היחיד שדורש הוכחה הוא שיוך
   * לקוהורט — שם ניחוש היה מכניס אדם למסע הלא נכון. לכל השאר טענה מספיקה.
   */
  if (typeof body.phone === "string") {
    const digits = body.phone.replace(/\D/g, "");
    const norm = digits.startsWith("972") ? digits
      : digits.startsWith("0") ? "972" + digits.slice(1)
      : digits.length === 9 ? "972" + digits : digits;
    if (norm && !/^9725\d{8}$/.test(norm)) {
      return NextResponse.json({ error: "זה לא נראה כמו נייד ישראלי" }, { status: 400 });
    }
    const dbp = createClient(url, secret, { auth: { persistSession: false } });
    if (norm) {
      const { data: clash } = await dbp.from("candidates")
        .select("id").eq("phone", norm).neq("id", body.candidateId).limit(1);
      if (clash?.length) {
        return NextResponse.json({ error: "המספר הזה כבר משויך למשתתף אחר" }, { status: 409 });
      }
    }
    const { error: pe } = await dbp.from("candidates")
      .update({ phone: norm || null, phone_verified: false })
      .eq("id", body.candidateId);
    if (pe) return NextResponse.json({ error: pe.message }, { status: 500 });
    if (!body.coordinatorId) return NextResponse.json({ ok: true, phone: norm });
  }

  const db = createClient(url, secret, { auth: { persistSession: false } });
  const { error } = await db
    .from("candidates")
    .update({ coordinator_id: body.coordinatorId || null })
    .eq("id", body.candidateId);

  if (error) {
    const missing = /coordinator_id/.test(error.message);
    return NextResponse.json(
      { error: missing ? "העמודה coordinator_id חסרה — להריץ את supabase/migrations/003 בדשבורד" : error.message },
      { status: missing ? 409 : 500 },
    );
  }
  /*
   * ── השיוך נכתב גם ללוח (נתי, 8.10) ────────────────────────────────────────
   * **הלוח הוא הבעלים של "של מי האדם הזה"**, והמסך הזה הוא שלט רחוק אליו.
   * לא סנכרון דו-כיווני: שני צדדים שכותבים לאותו שדה ודוחפים זה לזה יוצרים
   * לולאה, ו**גרוע מכך — אין תשובה לשאלה מי מנצח כששניהם השתנו**. לשדה
   * "של מי האדם" ערך ישן שמנצח גונב משתתף בשקט.
   *
   * ⚠️ כישלון כאן לא מבטל את השמירה ב-DB — האדם כבר משויך, והלוח יתעדכן
   * בניסיון הבא. אבל הוא מדווח, כדי שלא ייווצר פער שקט בין השניים.
   */
  let board: string | null = null;
  try {
    const { data: who } = await db.from("candidates").select("phone").eq("id", body.candidateId).maybeSingle();
    const { data: co } = body.coordinatorId
      ? await db.from("coordinators").select("name").eq("id", body.coordinatorId).maybeSingle()
      : { data: null };
    if (who?.phone) {
      const res = await mondaySetCoordinator(who.phone, co?.name ?? null);
      if (res === false) board = "השיוך נשמר, אבל לא נמצאה שורה תואמת בלוח אינטק";
    } else {
      board = "השיוך נשמר, אבל אין לאדם הזה טלפון — אי אפשר להתאים לשורה בלוח";
    }
  } catch { board = "השיוך נשמר, אבל העדכון ללוח נכשל"; }

  return NextResponse.json({ ok: true, ...(board ? { boardWarning: board } : {}) });
}

/**
 * PATCH /api/coordinator — עריכת פרטי מועמד/ת (16.9, הורחב 8.10).
 *
 * נולד לשינוי קוהורט בלבד (רשת הביטחון שמפרט הפיילוט,
 * docs/pilot-alumni-spec.md §3 דליפה ד, דורש "ניתן לשינוי באדמין בלבד
 * ולא ע"י ביקור חוזר ב-URL"). הורחב 8.10 לעריכת שאר פרטי המשתתף/ת —
 * אותו עיקרון בדיוק: תיקון טעות הקלדה (שם, טלפון, גיל...) לא אמור
 * לדרוש גישה ישירה ל-DB. כל שדה אופציונלי ונבדק רק אם נשלח, כדי
 * שקריאות קוהורט-בלבד קיימות (setCohort) ימשיכו לעבוד בלי שינוי.
 */
const GENDERS = ["male", "female", "other"] as const;
const STATUSES = ["active", "at_risk", "manual_intervention"] as const;

export async function PATCH(req: NextRequest) {
  const auth = await verifyCoordinator(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secret) return NextResponse.json({ error: "SUPABASE_SECRET_KEY not configured" }, { status: 503 });

  const body = await req.json().catch(() => null) as {
    candidateId?: string; cohort?: string;
    firstName?: string; lastName?: string; gender?: string; age?: number | string;
    region?: string; domain?: string; status?: string;
  } | null;
  if (!body?.candidateId) return NextResponse.json({ error: "candidateId required" }, { status: 400 });

  const patch: Record<string, unknown> = {};

  if (body.cohort !== undefined) {
    if (body.cohort !== "main" && body.cohort !== "alumni") {
      return NextResponse.json({ error: "cohort חייב להיות main או alumni" }, { status: 400 });
    }
    patch.cohort = body.cohort;
  }
  if (body.firstName !== undefined) patch.first_name = body.firstName.trim();
  if (body.lastName !== undefined) patch.last_name = body.lastName.trim();
  if (body.gender !== undefined) {
    if (body.gender && !GENDERS.includes(body.gender as (typeof GENDERS)[number])) {
      return NextResponse.json({ error: "gender חייב להיות male/female/other" }, { status: 400 });
    }
    patch.gender = body.gender || null;
  }
  if (body.age !== undefined) {
    const n = Number(body.age);
    if (body.age !== "" && (!Number.isFinite(n) || n <= 0)) {
      return NextResponse.json({ error: "age חייב להיות מספר חיובי" }, { status: 400 });
    }
    patch.age = body.age === "" ? null : n;
  }
  if (body.region !== undefined) patch.region = body.region.trim();
  /*
    הטלפון בכוונה לא כאן — POST /api/coordinator עם { candidateId, phone }
    (נתי 8.10) הוא הבעלים: הוא גם מנרמל ומאמת פורמט נייד ישראלי, גם בודק
    התנגשות עם מספר ששייך כבר למשתתף/ת אחר/ת, וגם מסמן phone_verified=false
    (טלפון שהוקלד הוא טענה, לא הוכחה כמו OTP). עדכון טלפון מכאן היה עוקף
    את כל זה בשקט ומשאיר phone_verified תקוע על הערך הישן.
  */
  if (body.domain !== undefined) patch.chosen_domain = body.domain.trim() || null;
  if (body.status !== undefined) {
    if (!STATUSES.includes(body.status as (typeof STATUSES)[number])) {
      return NextResponse.json({ error: "status חייב להיות active/at_risk/manual_intervention" }, { status: 400 });
    }
    patch.status = body.status;
  }

  if (!Object.keys(patch).length) return NextResponse.json({ error: "אין מה לעדכן" }, { status: 400 });

  const db = createClient(url, secret, { auth: { persistSession: false } });
  const { error } = await db
    .from("candidates")
    .update(patch)
    .eq("id", body.candidateId);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

/* ── הקשר אדם לכל פגישה (ראה ההערה ב-GET) ───────────────────────────────── */

type Booking = {
  id: number; title?: string | null; start_time: string; attendee_name?: string | null;
  attendee_phone?: string | null; attendee_email?: string | null; trigger?: string | null;
  outcome?: string | null;
};
type AllBooking = Booking & { uid?: string | null; puid?: string | null; movedFrom?: string | null };

export type PersonContext = {
  /** השם בלוח אינטק, כשנמצאה התאמה בטלפון/מייל */
  canonical: string | null;
  /** פגישה 1 בפעם ה-N של אותו אדם (1 = רגיל) */
  attempt: number;
  /** בניסיון הקודם לפגישה 1 — סומן "לא הגיע/ה" */
  prevNoShow: boolean;
  /** כבר נפגשו לפני הפגישה הזו — אולי התכוון/ה לפגישה הבאה */
  metOn: string | null;
};

/** `board` — הלוח שכבר נקרא ב-GET (14.12); קודם נקרא כאן שוב, ~2.5 שניות מיותרות */
async function withPersonContext(mine: Booking[], board: BoardRow[], allBookings: JBooking[] | null) {
  if (!mine.length) return mine;
  /* נקראו פעם אחת ב-GET (22.12) */
  if (!allBookings) throw new Error("cal_bookings read failed");
  /* הקשר על אדם (ניסיון N, "כבר נפגשתם") — רק מהזמנות תקפות; פגישה שבוטלה אינה "ניסיון" */
  const all = liveBookings(allBookings as unknown as AllBooking[]);

  /* פגישות ושורות לוח באותו אשכול — השורה בלוח נותנת את השם הקנוני */
  const ids = clusterPeople([
    ...all.map(b => ({ phone: b.attendee_phone, email: b.attendee_email })),
    ...board.map(r => ({ phone: r.phone, email: r.email })),
  ]);
  const personOf = new Map(all.map((b, i) => [b.id, ids[i]]));
  const nameOf = new Map<string, string>();
  board.forEach((r, j) => { if (r.name) nameOf.set(ids[all.length + j], r.name); });
  const byPerson = new Map<string, AllBooking[]>();
  all.forEach((b, i) => byPerson.set(ids[i], [...(byPerson.get(ids[i]) ?? []), b]));

  return mine.map(b => {
    const person = personOf.get(b.id);
    if (!person) return b;
    const prior = (byPerson.get(person) ?? []).filter(x => x.id !== b.id && x.start_time < b.start_time);
    const kind = meetingKind(b.title);
    const priorM1 = prior.filter(x => meetingKind(x.title) === 1);
    const met = prior.filter(x => x.outcome === "happened" || (meetingKind(x.title) ?? 0) > 1)
      .sort((a, c) => a.start_time.localeCompare(c.start_time))[0];
    const ctx: PersonContext = {
      canonical: nameOf.get(person) ?? null,
      attempt: kind === 1 ? priorM1.length + 1 : 1,
      prevNoShow: kind === 1 && priorM1.at(-1)?.outcome === "no_show",
      metOn: kind === 1 && met ? met.start_time : null,
    };
    return { ...b, ctx };
  });
}

/* ── תקועים ב"נשלח קישור" (נתי, 31.10) ─────────────────────────────────────
 * מי שקבע/ה פגישה מסונן/ת לפני הקריאה לכאן (bookedPhones) — מ-30.12 קביעה כבר
 * לא מעבירה ל"בתהליך פעיל", רק סימון "התקיימה" של הרכז/ת. השאלה היא **איפה** נתקע — וכל שלב דורש פעולה
 * אחרת: לא לחץ (ההודעה לא נראתה/לא נשלחה) · לחץ ולא נרשם (חסם בהרשמה) ·
 * נרשם ולא קבע (חסם ביומן). ⚠️ נרשם גובר על "לא לחץ": הלחיצה נמדדת רק
 * מ-8.10 ורק בקישורים המתועדים. ספים (נתי): יום כדי להופיע, 4 לכתום.
 */
type LinkSent = {
  stage: "noclick" | "clicked" | "arrived" | "registered"; since: string | null; days: number | null; mailFail: string;
  /** איפה בהרשמה עצר/ה — מאירועי ההרשמה שנושאים את מזהה השורה (31.10). null = אין עדות */
  where?: string | null;
};

/** הפעם האחרונה שהסטטוס הפך ל"נשלח קישור", מההיסטוריה (intech_status_log) */
async function linkSentDates(db: SupabaseClient, itemIds: string[]) {
  const out = new Map<string, string>();
  if (!itemIds.length) return out;
  const { data } = await db.from("intech_status_log").select("item_id, changed_at")
    .eq("column_id", "color_mm7t1s7a").eq("to_value", "נשלח קישור")
    .in("item_id", itemIds.map(Number)).order("changed_at");
  for (const r of data ?? []) out.set(String(r.item_id), r.changed_at as string);
  return out;
}

/** כל שינויי הסטטוס של השורות (intech_status_log) — לעדות "ענו בטלפון" ו"קיבלו קישור" גם אחרי שהסטטוס זז */
async function statusHistory(db: SupabaseClient, itemIds: string[]) {
  if (!itemIds.length) return [];
  const { data } = await fetchAll(() => db.from("intech_status_log").select("item_id, to_value, changed_at")
    .eq("column_id", "color_mm7t1s7a").in("item_id", itemIds.map(Number)).order("changed_at").order("id"));
  return (data ?? []) as { item_id: number; to_value: string | null; changed_at: string }[];
}

function linkSentState(r: BoardRow, inApp: boolean, loggedAt: string | undefined): LinkSent | null {
  if (r.status !== "נשלח קישור") return null;
  /* ההיסטוריה נקלטת כל בוקר — שינוי של היום עוד לא בה, ואז מייל הפתיחה הוא העדות */
  const since = [loggedAt, r.mailedAt].filter(Boolean).sort().at(-1) ?? null;
  const days = since ? Math.floor((Date.now() - Date.parse(since)) / 864e5) : null;
  return {
    stage: inApp ? "registered" : r.clickedAt ? "clicked" : "noclick",
    since, days, mailFail: r.mailFail,
  };
}

/*
 * איפה בהרשמה עצר/ה מי שלחץ/ה ולא נרשם/ה (31.10). האירועים נושאים `ref` =
 * מזהה השורה בלוח (הגיע דרך /api/r). הקוד והתוצאה שלו גוברים על מספר השלב:
 * "קיבל/ה קוד ולא הזין/ה" אומר לרכז/ת הרבה יותר מ"הגיע/ה למסך 6".
 */
/**
 * אבני דרך — האירועים שמפת המסע (buildStations במסך) נבנית מהם. נשלחים למסך **בלי תקרה**,
 * לצד 40 האחרונים. אירוע חדש שתחנה נשענת עליו — להוסיף כאן, אחרת הוא ייעלם למי שפעיל.
 */
const MILESTONE_EVENTS = new Set([
  "profile", "intro_done", "meeting_open", "meeting_booked", "meeting_outcome", "meeting_self_declared", "meeting1_checkin", "meeting2_checkin", "meeting3_checkin",
  "sim_start", "scct_done", "taste_done", "fast_track_set", "fast_track_received",
  "paths_domain_gate", "domain_committed", "paths_quiz_done", "track_choice", "track_detail_open",
  "paths_blocker_open", "paths_solution_click", "paths_research_open", "paths_research_done",
  "plan_inst_gate", "institution_committed", "plan_scholarship_pick", "enrollment_doc_uploaded",
  "stage_reset", "identity_merged", "identity_merge_by", "claim_conflict", "recording_open",
]);

const STEP_LABEL: Record<string, string> = {
  welcome: "מסך הפתיחה", details: "פרטים אישיים", interest: "שאלת העניין",
  blockers: "מה עוצר אותך", summary: "הסיכום", tour: "הסיור באפליקציה", phone: "מסך הטלפון",
};
async function registrationStops(db: SupabaseClient, itemIds: string[]) {
  const out = new Map<string, string>();
  if (!itemIds.length) return out;
  const NAMES = ["onboarding_step", "otp_sent", "otp_failed", "otp_help_shown"];
  /* שני מקורות: עד 12.12 — funnel_events דרך סשן אנונימי; מאז — onboarding_events בלי זהות. מסונן לשורות שנשלח להן קישור */
  const [legacy, fresh] = await Promise.all([
    db.from("funnel_events").select("name, props, created_at").in("name", NAMES).in("props->>ref", itemIds).order("created_at"),
    db.from("onboarding_events").select("name, props, created_at").in("name", NAMES).in("board_ref", itemIds).order("created_at"), // row-cap-ok: מסונן לפי שורות הלוח
  ]);
  const data = [...(legacy.data ?? []), ...(fresh.data ?? [])].sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
  const by = new Map<string, { name: string; props: Record<string, unknown> }[]>();
  for (const e of data as { name: string; props: Record<string, unknown> }[]) {
    const ref = String(e.props?.ref ?? "");
    by.set(ref, [...(by.get(ref) ?? []), e]);
  }
  for (const [ref, evs] of by) {
    const sent = evs.filter(e => e.name === "otp_sent");
    const lastSent = sent.at(-1);
    let where: string;
    if (evs.some(e => e.name === "otp_failed")) where = "הזין/ה קוד שגוי";
    else if (lastSent && lastSent.props?.ok === false) where = "שליחת הקוד נכשלה";
    else if (lastSent) where = "קיבל/ה קוד ולא הזין/ה";
    else {
      const steps = evs.filter(e => e.name === "onboarding_step").map(e => Number(e.props?.step) || 0);
      const max = Math.max(...steps, 0);
      const name = evs.find(e => e.name === "onboarding_step" && Number(e.props?.step) === max)?.props?.name as string | undefined;
      where = `עצר/ה ב: ${STEP_LABEL[name ?? ""] ?? `שלב ${max}`}`;
    }
    if (evs.some(e => e.name === "otp_help_shown")) where += " · ראה/תה את עזרת ה-SMS";
    out.set(ref, where);
  }
  return out;
}
