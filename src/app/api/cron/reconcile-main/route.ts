/**
 * GET /api/cron/reconcile-main — רשת ביטחון יומית ללוח הראשי → לוח אינטק.
 *
 * ─── למה זה קיים (11.10) ─────────────────────────────────────────────────────
 *
 * שישה אנשים מהטופס של 6.10 קיבלו "החלטה סופית = חשיפה" ולא נוצרה להם שורה
 * באינטק. אף אחד לא קיבל הודעה, ואף שגיאה לא נרשמה — הם פשוט לא היו.
 * הסיבה הסבירה: השורה נולדה מהטופס כשההחלטה כבר מלאה, ומאנדיי לא שולח
 * אירוע *שינוי* על ערך שנולד ככה. נוסף webhook על יצירת שורה — אבל את
 * הסיבה לא הוכחנו, ולכן **ה-webhook הוא המסלול המהיר וזו ההגנה**: היא לא
 * צריכה לדעת למה אירוע התפספס, רק להשוות את שני הלוחות.
 *
 * ⚠️ **אותה פונקציה בדיוק כמו ה-webhook** (`promoteFromMain`) — כולל בדיקת
 * הכפילות לפי טלפון/מייל. שני מסלולים שיוצרים שורה היו שתי דרכים ליצור
 * אותו אדם פעמיים.
 *
 * ⚠️ **רק יוצרת, לעולם לא מוחקת ולא מעדכנת** — אותו כלל כמו ה-webhook.
 */
import { NextRequest, NextResponse } from "next/server";
import { promoteFromMain, drainPendingWelcome } from "@/app/api/monday-webhook/route";
import { createClient } from "@supabase/supabase-js";
import { mondayBoardAll, mondayWriteDetails, normPhone, TRACK_LABEL } from "@/lib/monday";
import { JOURNEY, journeyFor, stageNumFor, type CohortId } from "@/data/journey";
import { syncIntechHistory } from "@/app/api/cron/intech-history/route";
import { ensureAllVerifiedOnBoard } from "@/lib/ensureBoardRows";
import { flushStaleNotices } from "@/lib/linkSentGuard";
import { scanBounces } from "@/lib/bounces";
import { runDuplicateMarks } from "@/app/api/cron/duplicates/route";
import { syncAdminLinks } from "@/lib/adminLinks";
import { syncMeetingCount } from "@/lib/meetingCount";
import { syncEnrollments } from "@/app/api/candidate/enrollment-uploaded/route";
import { liveBookings, BOOKING_UID_COLS } from "@/lib/bookings";
import { fetchAll } from "@/lib/fetchAll";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAIN_BOARD = process.env.MONDAY_MAIN_BOARD ?? "18396761860";
const INTECH_BOARD = process.env.MONDAY_INTECH_BOARD ?? "18433888639";
const MAIN = { decision: "color_mm4ms1kq", phone: "phone_mm46se7z", phoneText: "text_mkyqhj10", email: "text_mkyq3a1" };
const INTECH = { phone: "text_mm7tmnqc", email: "text_mm7tase7" };

type Item = { id: string; name: string; column_values: { id: string; text: string | null }[] };

async function gql<T>(query: string): Promise<T | null> {
  const token = process.env.MONDAY_TOKEN;
  if (!token) return null;
  const r = await fetch("https://api.monday.com/v2", {
    method: "POST",
    headers: { Authorization: token, "Content-Type": "application/json", "API-Version": "2024-10" },
    body: JSON.stringify({ query }),
  });
  const j = await r.json();
  if (j.errors) { console.error("[reconcile-main]", JSON.stringify(j.errors).slice(0, 300)); return null; }
  return j.data as T;
}

/** הלוח הראשי גדל מעבר ל-500 — חייבים לעבור עמוד אחרי עמוד */
async function allItems(board: string, cols: string[]): Promise<Item[] | null> {
  const ids = cols.map(c => `"${c}"`).join(", ");
  const sel = `cursor items { id name column_values(ids: [${ids}]) { id text } }`;
  const first = await gql<{ boards: { items_page: { cursor: string | null; items: Item[] } }[] }>(
    `{ boards(ids: ${board}) { items_page(limit: 500) { ${sel} } } }`);
  if (!first) return null;
  const out = [...first.boards[0].items_page.items];
  let cursor = first.boards[0].items_page.cursor;
  while (cursor) {
    const next = await gql<{ next_items_page: { cursor: string | null; items: Item[] } }>(
      `{ next_items_page(limit: 500, cursor: "${cursor}") { ${sel} } }`);
    if (!next) return null;
    out.push(...next.next_items_page.items);
    cursor = next.next_items_page.cursor;
  }
  return out;
}

const norm = (raw: unknown) => {
  const d = String(raw ?? "").replace(/\D/g, "");
  if (!d) return "";
  if (d.startsWith("972")) return d;
  if (d.startsWith("0")) return "972" + d.slice(1);
  return d.length === 9 ? "972" + d : d;
};

export async function GET(req: NextRequest) {
  /* Vercel Cron שולח את CRON_SECRET כ-Bearer. בלי הסוד — אין ריצה */
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  /* זמני השלבים בתשובה (15.12) — הריצה חצתה פעם אחת את 60 השניות, ובלי זה אי אפשר לדעת איפה */
  const t0 = Date.now();
  const timings: Record<string, number> = {};
  const mark = (k: string) => { timings[k] = Date.now() - t0; };
  const [main, intech] = await Promise.all([
    allItems(MAIN_BOARD, Object.values(MAIN)),
    allItems(INTECH_BOARD, Object.values(INTECH)),
  ]);
  if (!main || !intech) return NextResponse.json({ ok: false, error: "monday unavailable" }, { status: 502 });
  mark("boards");

  const cv = (it: Item, id: string) => (it.column_values.find(c => c.id === id)?.text ?? "").trim();
  const phones = new Set(intech.map(i => norm(cv(i, INTECH.phone))).filter(Boolean));
  const emails = new Set(intech.map(i => cv(i, INTECH.email).toLowerCase()).filter(Boolean));

  const missing = main.filter(i => {
    if (cv(i, MAIN.decision) !== "חשיפה") return false;
    const p = norm(cv(i, MAIN.phone) || cv(i, MAIN.phoneText));
    const e = cv(i, MAIN.email).toLowerCase();
    return !(p && phones.has(p)) && !(e && emails.has(e));
  });

  const created: string[] = [];
  const skipped: { name: string; why: string }[] = [];
  for (const m of missing) {
    const res = await (await promoteFromMain(Number(m.id))).json();
    if (res.created) created.push(res.name);
    else skipped.push({ name: m.name, why: res.skipped ?? "failed" });
  }
  if (created.length) console.log(`[reconcile-main] נוצרו ${created.length}: ${created.join(", ")}`);
  /*
    מי שאין לו טלפון ולא מייל לא ייווצר לעולם — אי אפשר לבדוק כפילות בלי
    מזהה. הוא נשאר ברשימה הזאת כל יום, וזה בכוונה: מישהו צריך להשלים לו פרטים.
  */
  mark("promote");
  const mirror = await mirrorAppToBoard(req.nextUrl.searchParams.has("dry"));
  mark("mirror");
  /* היסטוריית הלוח: יומן הפעילות נשמר במאנדיי 90 יום בלבד — נקלט כל בוקר */
  const history = await syncIntechHistory({ dry: req.nextUrl.searchParams.has("dry") });
  mark("history");
  /* מי שנרשם/ה ישירות ואימת/ה טלפון — שורה בלוח, גם אם הקריאה אחרי ההרשמה התפספסה (31.10) */
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SECRET_KEY;
  const direct = url && key
    ? await ensureAllVerifiedOnBoard(createClient(url, key, { auth: { persistSession: false } }), { dry: req.nextUrl.searchParams.has("dry") })
    : { skipped: "no db" };
  /*
    מיילי פתיחה שממתינים למרות שהשלישייה שלמה (31.10) — למשל שיוך אוטומטי
    שה-webhook שלו התפספס. הבדיקה היומית היא ההגנה, לא האירוע.
  */
  mark("direct");
  /*
   * ⚠️ 15.12: הריצה היומית הגיעה ל-58 שניות בניסיון (dry) ונפלה על 60 בריצה אמיתית
   * (FUNCTION_INVOCATION_TIMEOUT) — כלומר כל מה שאחרי "direct" לא רץ, בלי שגיאה. חמשת השלבים
   * שלמטה אינם תלויים זה בזה (כל אחד קורא את הלוח בעצמו, ~2.5 שניות), ולכן רצים במקביל.
   * `timed` תופס שגיאה של שלב אחד כדי שלא תפיל את השאר, ומודד.
   */
  const dry = req.nextUrl.searchParams.has("dry");
  const timed = async <T,>(k: string, f: () => Promise<T>, fallback: T): Promise<T> => {
    const t = Date.now();
    try { return await f(); } catch (e) { console.error(`[reconcile-main] ${k} failed`, e); return fallback; }
    finally { timings[k] = Date.now() - t; }
  };
  const [{ drained, notices }, bounces, duplicates, adminLinks, enrollments, meetingCount] = await Promise.all([
    timed("mail", async () => {
      let drained = 0;
      if (!dry && url && key) {
        const { data: staff } = await createClient(url, key, { auth: { persistSession: false } })
          .from("coordinators").select("name").eq("active", true).eq("takes_participants", true);
        for (const c of staff ?? []) drained += await drainPendingWelcome(String(c.name));
      }
      /* הודעות "נשלח קישור בלי רכז/ת" שהשליחה הדחויה שלהן נקטעה */
      const notices = dry ? 0 : await flushStaleNotices();
      return { drained, notices };
    }, { drained: 0, notices: 0 }),
    /* מיילי פתיחה שחזרו — "נשלח" אינו "הגיע" (1.11) */
    timed<Awaited<ReturnType<typeof scanBounces>> | { skipped: string }>("bounces", () => scanBounces({ days: 3, dry }), { skipped: "failed" }),
    /* "חשד לכפילות" בשורות — רק אחרי אישור ההרצה הראשונה (2.11) */
    timed("duplicates", async () => process.env.DUP_MARK_LIVE === "1" ? await runDuplicateMarks(dry) : { skipped: "DUP_MARK_LIVE not set" }, { skipped: "failed" }),
    /* "פתח במסך הרכזים" בשורה של כל מי שנרשם/ה (23.11) — רק אחרי אישור ההרצה הראשונה */
    timed("adminLinks", async () => process.env.ADMIN_LINKS_LIVE === "1" && url && key
      ? await syncAdminLinks(createClient(url, key, { auth: { persistSession: false } }), { dry })
      : { skipped: "ADMIN_LINKS_LIVE not set" }, { skipped: "failed" }),
    /* אישור לימודים באפליקציה ⇐ "נרשמ/ה ללימודים" — אם הקריאה אחרי ההעלאה נכשלה (23.11) */
    timed("enrollments", async () => process.env.ENROLL_SYNC_LIVE === "1" ? await syncEnrollments(dry) : { skipped: "ENROLL_SYNC_LIVE not set" }, { skipped: "failed" }),
    /* "מספר פגישה" — רק פגישות שרכז/ת סימן/ה "התקיימה" (22.12) */
    timed("meetingCount", async () => url && key
      ? await syncMeetingCount(createClient(url, key, { auth: { persistSession: false } }), { dry })
      : { skipped: "no db" }, { skipped: "failed" }),
  ]);
  mark("total");
  return NextResponse.json({ ok: true, checked: main.length, created, skipped, mirror, history, direct, drained, notices, bounces, duplicates, adminLinks, enrollments, meetingCount, timings });
}

/*
  ── הכיוון ההפוך: האפליקציה ⇐ הלוח (נתי, 16.10) ─────────────────────────────
  מרגע שמשתתף/ת אימת/ה טלפון, האפליקציה בעלת הפרטים והלוח מראה. העריכה
  במסך הניהול כותבת ללוח מיד — אבל אם מאנדיי לא היה זמין, או שמישהו ערך
  בלוח ישירות, הלוח סוטה. כאן מיישרים אותו לאפליקציה.
  ⚠️ **ערך ריק באפליקציה לעולם לא מוחק ערך בלוח** — ריק אצלנו אומר "לא
  ידוע", לא "אין". ⚠️ `?dry` מחזיר מה *היה* משתנה בלי לכתוב.
*/
async function mirrorAppToBoard(dry: boolean) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secret) return { skipped: "no db" };
  const db = createClient(url, secret, { auth: { persistSession: false } });
  const { data: cands } = await fetchAll(() => db.from("candidates")
    .select("id, first_name, last_name, gender, city, phone, current_stage, cohort, is_test, enrollment_date, studies_start_date, fast_track_domain")
    .eq("phone_verified", true).not("phone", "is", null).order("id"));
  const board = await mondayBoardAll();
  if (!board) return { skipped: "monday unavailable" };
  const byPhone = new Map(board.filter(r => r.phone).map(r => [r.phone, r]));

  /*
   * "התקדמות באפליקציה" ו"מסלול לימודים נבחר" (15.12): עד היום ריקות אצל כל השורות, עם תיאור
   * "נכתב אוטומטית". נבנות מהאירועים — אותן הגדרות כמו מסך הרכזים: טעימה = הגיע/ה לשאלון
   * החוויה; המסלול = track_choice האחרון; הפגישה הבאה = Cal. הלוח מראה, לא בעלים — נכתב רק כשהשתנה.
   */
  const ids = (cands ?? []).map(c => c.id);
  const { data: evs } = ids.length ? await fetchAll(() => db.from("funnel_events")
    .select("id, candidate_id, name, props, created_at")
    .in("name", ["taste_done", "scct_done", "track_choice"]).in("candidate_id", ids).order("created_at").order("id")) : { data: [] };
  const { data: bookings } = ids.length ? await fetchAll(() => db.from("cal_bookings")
    .select("id, candidate_id, start_time, title, outcome, trigger, " + BOOKING_UID_COLS)
    .in("candidate_id", ids).gte("start_time", new Date().toISOString()).order("start_time").order("id")) : { data: [] };
  const tasted = new Map<string, Set<string>>(), track = new Map<string, string>(), nextMeet = new Map<string, { when: string; title: string }>();
  for (const e of (evs ?? []) as { candidate_id: string; name: string; props: Record<string, unknown> | null }[]) {
    const p = e.props ?? {};
    if ((e.name === "scct_done" || (e.name === "taste_done" && (p.step === "experience" || !p.step))) && p.domain) {
      if (!tasted.has(e.candidate_id)) tasted.set(e.candidate_id, new Set());
      tasted.get(e.candidate_id)!.add(String(p.domain));
    }
    if (e.name === "track_choice" && p.track) track.set(e.candidate_id, String(p.track));
  }
  /* 28.12: פגישה שבוטלה הוצגה בלוח כ"פגישה הבאה" — שורת הקביעה שלה נשארה (bookings.ts) */
  for (const b of liveBookings((bookings ?? []) as { candidate_id: string; start_time: string; title: string; trigger: string; outcome: string | null }[])) {
    if (nextMeet.has(b.candidate_id)) continue;
    nextMeet.set(b.candidate_id, { when: b.start_time, title: b.title });
  }
  /*
   * current_stage נשמר במספור של הקהל הרחב (deriveStage). לבוגרים יש 5 שלבים — בלי טעימות —
   * ולכן "שלב 4 · בחירת מסלול" בלוח היה שלב 3 שלהם (סריקה #19, 28.12). מתרגמים לפי מזהה השלב.
   */
  const progressText = (c: { id: string; current_stage: number | null; cohort: string | null; fast_track_domain: string | null }) => {
    const mainN = Number(c.current_stage ?? 1) || 1;
    const cohort: CohortId = c.cohort === "alumni" ? "alumni" : "main";
    const n = stageNumFor(cohort, mainN) || mainN;
    const name = journeyFor(cohort).find(s => s.n === n)?.candidate ?? JOURNEY.find(s => s.n === mainN)?.candidate ?? `שלב ${n}`;
    const parts = [`שלב ${n} · ${name}`];
    const t = tasted.get(c.id)?.size ?? 0;
    if (c.cohort !== "alumni") parts.push(t ? `טעימות: ${t} הושלמו` : "טעימות: עוד לא");
    if (c.fast_track_domain) parts.push("מסלול מקוצר ⚡");
    const m = nextMeet.get(c.id);
    parts.push(m ? `פגישה הבאה: ${new Date(m.when).toLocaleDateString("he-IL", { day: "numeric", month: "numeric", timeZone: "Asia/Jerusalem" })}` : "אין פגישה קבועה");
    return parts.join(" · ");
  };

  const diffs: { item: string; field: string; board: string; app: string }[] = [];
  /*
   * הכתיבות ללוח יוצאות במקבצים של 6 ולא אחת-אחת: ביום הראשון של "התקדמות באפליקציה" (15.12)
   * 39 כתיבות בטור הוסיפו ~20 שניות והריצה כולה חצתה את 60 השניות (FUNCTION_INVOCATION_TIMEOUT)
   * — ההתקדמות נכתבה, אבל כל מה שאחריה בבדיקת הבוקר לא רץ.
   */
  const writes: { item: string; d: Parameters<typeof mondayWriteDetails>[1] }[] = [];
  for (const c of cands ?? []) {
    if (c.is_test) continue;
    const row = byPhone.get(normPhone(c.phone));
    if (!row) continue;
    const name = [c.first_name, c.last_name].map(x => String(x ?? "").trim()).filter(Boolean).join(" ");
    const gender = c.gender === "male" ? "זכר" : c.gender === "female" ? "נקבה" : "";
    const city = String(c.city ?? "").trim();
    const d: Parameters<typeof mondayWriteDetails>[1] = {};
    if (name && name !== row.name) { d.name = name; diffs.push({ item: row.id, field: "name", board: row.name, app: name }); }
    if (gender && gender !== row.gender) { d.gender = c.gender; diffs.push({ item: row.id, field: "gender", board: row.gender, app: gender }); }
    if (city && city !== row.city) { d.city = city; diffs.push({ item: row.id, field: "city", board: row.city, app: city }); }
    /* ⚠️ ריק אצלנו לעולם לא מוחק בלוח — ריק אומר "לא ידוע", לא "אין" */
    if (c.enrollment_date && c.enrollment_date !== row.enrollDate) { d.enrollmentDate = c.enrollment_date; diffs.push({ item: row.id, field: "enrollDate", board: row.enrollDate, app: c.enrollment_date }); }
    if (c.studies_start_date && c.studies_start_date !== row.startDate) { d.startDate = c.studies_start_date; diffs.push({ item: row.id, field: "startDate", board: row.startDate, app: c.studies_start_date }); }
    const prog = progressText(c);
    if (prog !== row.progress) { d.progress = prog; diffs.push({ item: row.id, field: "progress", board: row.progress, app: prog }); }
    const tr = track.get(c.id);
    if (tr && TRACK_LABEL[tr] && TRACK_LABEL[tr] !== row.chosenTrack) { d.chosenTrack = tr; diffs.push({ item: row.id, field: "chosenTrack", board: row.chosenTrack, app: TRACK_LABEL[tr] }); }
    if (Object.keys(d).length) writes.push({ item: row.id, d });
  }
  if (!dry) {
    for (let i = 0; i < writes.length; i += 6) {
      await Promise.all(writes.slice(i, i + 6).map(w => mondayWriteDetails(w.item, w.d).catch(e => console.error("[reconcile-main] mirror write failed", w.item, e))));
    }
  }
  return { dry, changes: diffs.length, rows: writes.length, diffs };
}
