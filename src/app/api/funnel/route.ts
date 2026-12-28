/**
 * GET /api/funnel — צבירת האירועים החדשים, בלי לגעת ב-SQL.
 *
 * `admin_stats()` נכתבה לפני שהאירועים האלה היו קיימים, ולהוסיף להם צבירה
 * שם היה מחייב מיגרציה נוספת — כלומר את הדפדפן של נתי. במקום זה נצברים כאן,
 * בצד שרת, מאותו לוג בדיוק.
 *
 * מה שנענה כאן ואי אפשר לענות בשום מקום אחר:
 *   1. באיזה **צעד** נוטשים בתוך סימולציה — לא רק כמה סיימו
 *   2. באיזו מ**שש שאלות** כלי עיבוד החוויה עוצרים
 *   3. כמה מהמגיעים למסך הפגישה באמת קובעים — ומי מהם היומן פשוט נפל אצלו
 *   4. אילו מהמענים שלנו לחסמים מישהו טרח לפתוח
 *
 * ⚠️ במספרים נמוכים כל האחוזים כאן חסרי משמעות סטטיסטית. השימוש הכן
 *    הראשון הוא לראות **איפה בכלל יש תנועה**, לא להסיק שיעורים.
 *
 * צבירה בלבד: אין בתשובה שום מזהה של אדם.
 */
import { NextRequest, NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { verifyCoordinator, isOwner } from "@/lib/serverCoordinatorAuth";
import { mondayBoard } from "@/lib/monday";
import { clusterPeople, meetingKindAt } from "@/lib/personIdentity";
import { liveBookings } from "@/lib/bookings";
import { fetchAll } from "@/lib/fetchAll";

const ALUMNI_TRACK = "בוגרים — תואר בלבד";

/*
 * ── משפך התוכנית: אנשים, לא דפדפנים (נתי, 31.10) ────────────────────────────
 * "התקינו" ספר שורות ב-candidates — ו-403 מ-432 היו ריקות: כל פתיחה של
 * האפליקציה בדפדפן חדש (וואטסאפ ואז כרום, צוות, QA) יוצרת סשן אנונימי ושורה.
 * הבסיס היה מנופח פי 20, וכל אחוז שנגזר ממנו נראה גרוע ממה שהוא.
 * כאן כל שלב סופר **אנשים**: הלוח (מי בתוכנית) · הלחיצה המתועדת על הקישור ·
 * אימות טלפון · פגישות ב-Cal לפי personIdentity — אותה זהות כמו בדשבורד.
 * ⚠️ אינו מונוטוני בהכרח: אפשר לקבוע פגישה מקישור היומן בלי להירשם לאפליקציה.
 */
async function programFunnel(db: SupabaseClient, cohort: string) {
  const board = ((await mondayBoard(null)) ?? [])
    .filter(r => (r.track === ALUMNI_TRACK ? "alumni" : "main") === cohort);
  const { data: cands } = await fetchAll(() => db.from("candidates")
    .select("phone, cohort, phone_verified, is_test").eq("phone_verified", true).order("id"));
  const registered = (cands ?? []).filter(c => !c.is_test && String(c.cohort ?? "main") === cohort);
  const { data: raw } = await fetchAll(() => db.from("cal_bookings")
    .select("title, start_time, outcome, attendee_phone, attendee_email, trigger, uid:raw->>uid, puid:raw->payload->>uid, movedFrom:raw->payload->>rescheduleUid")
    .order("id"));
  type B = { title: string | null; start_time: string | null; trigger: string | null; outcome: string | null; attendee_phone: string | null; attendee_email: string | null; uid?: string | null; puid?: string | null; movedFrom?: string | null };
  /* 28.12: פגישה שבוטלה נספרה כ"קבעו" — שורת הקביעה שלה נשארה (bookings.ts) */
  const bookings = liveBookings((raw ?? []) as B[]);

  /* אשכול אחד לכולם: מי מהלוח/מהנרשמים קבע איזו פגישה — גם בשם אחר */
  const items = [
    ...board.map(r => ({ phone: r.phone, email: r.email })),
    ...registered.map(c => ({ phone: c.phone as string, email: null })),
    ...bookings.map(b => ({ phone: b.attendee_phone, email: b.attendee_email })),
  ];
  const ids = clusterPeople(items);
  const members = new Set(ids.slice(0, board.length + registered.length));
  const met = (k: 1 | 2 | 3) => new Set(bookings
    .map((b, i) => (meetingKindAt(b.title, b.start_time) === k ? ids[board.length + registered.length + i] : null))
    .filter((p): p is string => !!p && members.has(p))).size;

  return {
    inProgram: board.length,
    clickedLink: board.filter(r => r.clickedAt).length,
    registered: registered.length,
    m1: met(1), m2: met(2), m3: met(3),
  };
}

export const dynamic = "force-dynamic";

type Ev = { name: string; props: Record<string, unknown> | null; candidate_id: string | null };

const s = (v: unknown) => (v === undefined || v === null ? "" : String(v));

/** כמה **אנשים שונים** הגיעו לכל ערך — לא כמה אירועים, שאותו אדם מנפח */
function peopleBy(events: Ev[], name: string, key: (e: Ev) => string): Record<string, number> {
  const seen = new Map<string, Set<string>>();
  for (const e of events) {
    if (e.name !== name || !e.candidate_id) continue;
    const k = key(e);
    if (!k) continue;
    if (!seen.has(k)) seen.set(k, new Set());
    seen.get(k)!.add(e.candidate_id);
  }
  return Object.fromEntries([...seen].map(([k, v]) => [k, v.size]));
}

function peopleWith(events: Ev[], name: string): number {
  return new Set(events.filter(e => e.name === name && e.candidate_id).map(e => e.candidate_id)).size;
}

export async function GET(req: NextRequest) {
  const auth = await verifyCoordinator(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  /* אנליטיקות ל-owner בלבד (נתי 4.10) — ראה serverCoordinatorAuth */
  if (!isOwner(auth.role)) return NextResponse.json({ error: "המסך הזה מיועד לניהול המוצר" }, { status: 403 });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secret) return NextResponse.json({ error: "SUPABASE_SECRET_KEY not configured" }, { status: 503 });

  const db = createClient(url, secret, { auth: { persistSession: false } });
  /* fetchAll (1.12): .limit(20000) החזיר 1,000 — האנליטיקות ראו רק את שלושת השבועות האחרונים */
  const { data, error } = await fetchAll(() => db
    .from("funnel_events")
    .select("name, props, candidate_id")
    .order("created_at", { ascending: false }).order("id"));

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const all = (data ?? []) as Ev[];

  /*
   * פילוח לפי קוהורט (28.8) — **לפני שהמועמד הראשון נכנס.**
   * בוגרי טק-קריירה מדלגים על שלב הטעימות, ולכן ערבוב שלהם עם
   * הקהל הרחב היה **מצניח את אחוז ההמרה בטעימות ונראה כמו רגרסיה במוצר**.
   * מספר שהתחיל לשקר אינו ניתן לתיקון רטרואקטיבי.
   *
   * ברירת המחדל היא main בכוונה: כך המספר שמוצג באנליטיקות
   * ממשיך להיות בדיוק מה שהוא היה, והפיילוט נוסף ולא מערבב.
   */
  const wanted = (req.nextUrl.searchParams.get("cohort") ?? "main").toLowerCase();
  const { data: people } = await fetchAll(() => db.from("candidates").select("id, cohort, is_test, fast_track_domain").order("id"));
  /* מסלול מקוצר (9.12) נספר כקוהורט משלו ("fast") — טעימה אחת במקום שתיים הייתה מצניחה את משפך הטעימות של כולם */
  const cohortOf = new Map<string, string>((people ?? []).map(p => [String(p.id), p.fast_track_domain ? "fast" : String(p.cohort ?? "main")]));
  /* אירועים של משתמשי בדיקה (צוות, QA) לא נספרים — אחרת כל בדיקה מזיזה את המשפך (31.10) */
  const testIds = new Set((people ?? []).filter(p => p.is_test).map(p => String(p.id)));

  const cohortCounts: Record<string, number> = {};
  for (const c of cohortOf.values()) cohortCounts[c] = (cohortCounts[c] ?? 0) + 1;

  /* מי שאינו בטבלה (אירוע יתום) נחשב main — כמו ברירת המחדל ב-DB */
  const real = all.filter(e => !testIds.has(String(e.candidate_id)));
  const events = wanted === "all" ? real
    : real.filter(e => (cohortOf.get(String(e.candidate_id)) ?? "main") === wanted);

  /*
   * נטישה בסימולציה: לכל תחום, כמה אנשים הגיעו לכל צעד.
   * הצעד נשמר עם המושג שנלמד בו — "צעד 4" לא אומר כלום, "מהו JOIN" כן.
   */
  const simSteps: Record<string, { i: number; of: number; concept: string; n: number }[]> = {};
  const simSeen = new Map<string, Set<string>>();
  const simMeta = new Map<string, { i: number; of: number; concept: string }>();
  for (const e of events) {
    if (e.name !== "sim_step" || !e.candidate_id) continue;
    const d = s(e.props?.domain);
    const i = Number(e.props?.i);
    if (!d || !Number.isFinite(i)) continue;
    const k = `${d}|${i}`;
    if (!simSeen.has(k)) simSeen.set(k, new Set());
    simSeen.get(k)!.add(e.candidate_id);
    if (!simMeta.has(k)) simMeta.set(k, { i, of: Number(e.props?.of) || 0, concept: s(e.props?.concept) });
  }
  for (const [k, who] of simSeen) {
    const [d] = k.split("|");
    const m = simMeta.get(k)!;
    (simSteps[d] ??= []).push({ ...m, n: who.size });
  }
  Object.values(simSteps).forEach(a => a.sort((x, y) => x.i - y.i));

  const meetingOpen = peopleWith(events, "meeting_open");
  const meetingReady = peopleWith(events, "meeting_calendar_ready");
  const meetingFailed = peopleWith(events, "meeting_calendar_failed");
  const meetingBooked = peopleWith(events, "meeting_booked");

  let program: Awaited<ReturnType<typeof programFunnel>> | null = null;
  try { program = await programFunnel(db, wanted); }
  catch (e) { console.error("[funnel] program funnel failed:", e); }

  /*
   * איפה נעצרים בהרשמה (31.10) — כמה אנשים שונים הגיעו לכל שלב. "הגיע לשלב N"
   * = היה בו לפחות פעם אחת, ולכן מי שחזר אחורה נספר בשלב הרחוק שאליו הגיע.
   */
  /*
   * שני מקורות (12.12): עד אז הצעדים נרשמו ל-funnel_events דרך סשן אנונימי ("אדם" = candidate_id);
   * מאז — onboarding_events בלי זהות ("אדם" = pre_id, מזהה אקראי של הדפדפן). מאחדים לרשימה אחת.
   */
  const { data: pre } = await fetchAll(() => db.from("onboarding_events").select("id, pre_id, name, props, created_at").order("created_at").order("id"));
  type PreEv = { pre_id: string; name: string; props: Record<string, unknown> | null; created_at: string };
  /*
   * תאומים (UX 14.12): 28 מ-32 מזהי pre_id היו 14 זוגות — שני דפדפנים שפתחו את הקישור
   * באותה שנייה, לכל אחד אירוע welcome יחיד ואפס המשך. זו תצוגה מקדימה של וואטסאפ וסורק
   * מייל, לא אדם. "112 במסך הפתיחה" היה בפועל ~30. מזהה עם אירוע יחיד שיש לו תאום
   * כזה בתוך 2 שניות לא נספר. מי שהמשיך לשלב הבא נספר תמיד.
   */
  const preAll = (pre ?? []) as PreEv[];
  const perPre = new Map<string, PreEv[]>();
  for (const e of preAll) { if (!perPre.has(e.pre_id)) perPre.set(e.pre_id, []); perPre.get(e.pre_id)!.push(e); }
  const singles = [...perPre.entries()].filter(([, evs]) => evs.length === 1).map(([id, evs]) => ({ id, t: +new Date(evs[0].created_at) })).sort((a, b) => a.t - b.t);
  const bots = new Set<string>();
  for (let i = 0; i < singles.length; i++) {
    const prev = singles[i - 1], next = singles[i + 1];
    if ((prev && singles[i].t - prev.t <= 2000) || (next && next.t - singles[i].t <= 2000)) bots.add(singles[i].id);
  }
  type RegEv = { person: string; name: string; props: Record<string, unknown> | null };
  const reg: RegEv[] = [
    ...events.filter(e => e.candidate_id).map(e => ({ person: e.candidate_id as string, name: e.name, props: e.props as Record<string, unknown> | null })),
    ...preAll.filter(e => !bots.has(e.pre_id)).map(e => ({ person: `pre:${e.pre_id}`, name: e.name, props: e.props })),
  ];
  const regPeople = (name: string) => new Set(reg.filter(e => e.name === name).map(e => e.person)).size;
  const stepPeople = new Map<string, Set<string>>();
  for (const e of reg) {
    if (e.name !== "onboarding_step") continue;
    const k = s(e.props?.name);
    if (!stepPeople.has(k)) stepPeople.set(k, new Set());
    stepPeople.get(k)!.add(e.person);
  }
  const sentOk = new Set(reg.filter(e => e.name === "otp_sent" && e.props?.ok === true).map(e => e.person));
  const sentFail = new Set(reg.filter(e => e.name === "otp_sent" && e.props?.ok === false).map(e => e.person));
  const registration = {
    steps: Object.fromEntries([...stepPeople].map(([k, v]) => [k, v.size])),
    otpSent: sentOk.size, otpSendFailed: sentFail.size,
    otpWrong: regPeople("otp_failed"), otpVerified: regPeople("otp_verified"),
    helpShown: regPeople("otp_help_shown"),
    /* כמה "אנשים" הוצאו כתצוגות מקדימות/סורקים — כדי שהמספר לא ייראה כאילו ירד מעצמו */
    previewsExcluded: bots.size,
  };

  return NextResponse.json({
    generatedAt: new Date().toISOString(),
    cohort: wanted,
    program,
    registration,
    cohortCounts,
    sampled: events.length,
    sampledAll: all.length,
    simSteps,
    scctSteps: peopleBy(events, "scct_step", e => `${s(e.props?.domain)}|${s(e.props?.q)}`),
    blockers: peopleBy(events, "paths_blocker_open", e => s(e.props?.blocker)),
    solutions: peopleBy(events, "paths_solution_click", e => s(e.props?.solution)),
    quiz: peopleBy(events, "paths_question", e => s(e.props?.answered)),
    // המשפך של הפגישה. הפער בין open ל-booked הוא המספר שלא היה לנו קודם,
    // ו-failed מפריד בין "לא רצה" ל"נשבר אצלו" — שני דברים שנראים זהים
    meeting: { open: meetingOpen, ready: meetingReady, failed: meetingFailed, booked: meetingBooked },
    tasksReopened: peopleBy(events, "plan_task_open", e => s(e.props?.task)),
  });
}
