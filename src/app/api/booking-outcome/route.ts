/**
 * POST /api/booking-outcome — הרכזת מסמנת מה קרה בפגישה.
 *
 * ─── למה זה כאן ולא ב-Cal ────────────────────────────────────────────────────
 *
 * Cal יודע מתי נקבעה פגישה, מתי בוטלה ומתי הוזזה — ה-webhook קולט את שלושתם
 * אוטומטית, ולכפול אותם כאן היה יוצר **מקור אמת שני על אותו תאריך**.
 * **מה ש-Cal לעולם לא יידע הוא אם הפגישה באמת התקיימה**, וזה הדבר היחיד
 * שהמסלול הזה מקבל.
 *
 * וזו גם השכבה הראשונה והזולה בשער פגישה 2 (27.8): הרכזת כבר ביומן, וסימון
 * אחד שלה חוסך מהמועמד להיתקע מול מסך נעול — בלי שאיש יצטרך לזכור כלום.
 */
import { NextRequest, NextResponse, after } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { verifyCoordinator, canSeeEveryone } from "@/lib/serverCoordinatorAuth";
import { syncMeetingCount } from "@/lib/meetingCount";
import { mondayMarkActive } from "@/lib/monday";
import { meetingKindAt, phoneKey } from "@/lib/personIdentity";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const OUTCOMES = ["happened", "no_show", "cancelled", null] as const;

export async function POST(req: NextRequest) {
  const auth = await verifyCoordinator(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secret) return NextResponse.json({ error: "SUPABASE_SECRET_KEY not configured" }, { status: 503 });

  const body = await req.json().catch(() => null) as
    | { id?: number; outcome?: string | null; note?: string }
    | null;
  if (!body?.id) return NextResponse.json({ error: "חסר מזהה הזמנה" }, { status: 400 });

  const outcome = body.outcome ?? null;
  if (!OUTCOMES.includes(outcome as never)) {
    return NextResponse.json({ error: "תוצאה לא חוקית" }, { status: 400 });
  }

  const db = createClient(url, secret, { auth: { persistSession: false } });

  /*
   * רכזת מסמנת רק פגישות שלה. מנהלת/בעלים וקוד החירום יכולים לסמן הכל —
   * הם ממילא רואים הכל (canSeeEveryone, 8.10 — owner נפל בטעות לענף
   * המצומצם עד עכשיו), ומי שסימן נשמר ב-outcome_by כדי שתמיד יהיה תיעוד.
   */
  let q = db.from("cal_bookings")
    .update({
      outcome,
      outcome_at: outcome ? new Date().toISOString() : null,
      outcome_by: auth.coordinatorId ?? "manager",
      outcome_note: body.note?.trim() || null,
    })
    .eq("id", body.id);

  if (!canSeeEveryone(auth.role) && auth.coordinatorId) {
    q = q.eq("coordinator_id", auth.coordinatorId);
  }

  const { data, error } = await q.select("id, outcome, title, start_time, candidate_id, attendee_phone, attendee_email, attendee_name, coordinator_id");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data?.length) {
    return NextResponse.json({ error: "הפגישה לא נמצאה או שאינה שלך" }, { status: 404 });
  }

  /*
   * אירוע אצל המשתתף/ת (28.12). המפה במסך הרכזים נבנית מאירועים, והסימון ב-cal_bookings לא הגיע
   * אליה — פגישה 2 סומנה ✓ כבר כשנקבעה. ואצל המשתתף/ת השער נפתח מ-my-meetings, לא מכאן.
   * ההזמנה בלי candidate_id (נקבעה לפני ההרשמה) — לפי הטלפון שבהזמנה.
   */
  after(async () => {
    try {
      const b = data[0] as { title: string | null; start_time: string | null; candidate_id: string | null; attendee_phone: string | null };
      const n = meetingKindAt(b.title, b.start_time);
      if (!n) return;
      let cid = b.candidate_id;
      const pk = phoneKey(b.attendee_phone);
      if (!cid && pk.length >= 9) {
        const { data: c } = await db.from("candidates").select("id").like("phone", `%${pk.slice(-9)}`).limit(2);
        if (c?.length === 1) cid = c[0].id;
      }
      if (!cid) return;
      await db.from("funnel_events").insert({ candidate_id: cid, name: "meeting_outcome", props: { n: String(n), outcome: outcome ?? "cleared", by: auth.coordinatorId ?? "manager" } });
    } catch (e) { console.error("[booking-outcome] event", e); }
  });

  /*
   * "התקיימה" ⇒ "בתהליך פעיל" בלוח (נתי, 30.12) — ההגדרה: בתהליך פעיל = הרכז/ת סימן/ה שפגישה התקיימה.
   * לא לאחור (סיים/ה, נרשמ/ה נשארים), ו"לא הגיע/ה" או ביטול סימון לא מורידים סטטוס.
   */
  if (outcome === "happened") after(async () => {
    try {
      const b = data[0] as { attendee_phone: string | null; attendee_email: string | null; attendee_name: string | null; coordinator_id: string | null; start_time: string | null };
      const { data: co } = b.coordinator_id
        ? await db.from("coordinators").select("name").eq("id", b.coordinator_id).maybeSingle()
        : { data: null };
      const res = await mondayMarkActive({
        phone: b.attendee_phone ?? undefined, email: b.attendee_email ?? undefined, name: b.attendee_name ?? undefined,
        coordinatorName: (co as { name?: string } | null)?.name ?? null, when: b.start_time ?? undefined,
      });
      console.log(`[booking-outcome] monday active: ${res}`);
    } catch (e) { console.error("[booking-outcome] monday active", e); }
  });

  /* "מספר פגישה" בלוח — מיד, לא מחר בבוקר. אחרי התשובה, כדי שהסימון לא יחכה למאנדיי */
  after(() => syncMeetingCount(db, { dry: false }).catch(e => console.error("[booking-outcome] meetingCount", e)));

  return NextResponse.json({ ok: true, outcome });
}
