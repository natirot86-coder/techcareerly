/**
 * src/lib/meetingCount.ts — עמודת "מספר פגישה" בלוח אינטק (נתי, 22.12).
 *
 * לפני פגישה 1 · אחרי פגישה 1 · אחרי פגישה 2 · אחרי פגישה 3.
 *
 * **החישוב הוא של "המסע של המשתתפים" (buildJourney → meetingsDone), לא חישוב מקביל** —
 * אחרת הלוח ומסך הרכזים היו אומרים שני דברים על אותו אדם. פגישה נספרת רק כשיש
 * עדות שקרתה: **רק** סימון של רכז/ת "התקיימה" במסך הפגישות (נתי). פגישה שעברה
 * ולא סומנה **לא** נספרת — זה בדיוק מה שהעמודה אמורה לחשוף.
 *
 * - שורה בלי טלפון ובלי מייל — ריקה: אין במה להתאים, ו"לפני פגישה 1" היה ניחוש.
 * - דיווח בלבד — ריקה: הם לא בתהליך.
 * - כותב רק כשהשתנה. רץ בבדיקת הבוקר ומיד אחרי סימון פגישה (booking-outcome).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { mondayBoardAll, mondaySetMeetingCount, STATUS } from "@/lib/monday";
import { buildJourney, type JBooking, type JCand, type JEvent, type JRow } from "@/lib/myJourney";
import { fetchAll } from "@/lib/fetchAll";

export const MEETING_LABELS = ["לפני פגישה 1", "אחרי פגישה 1", "אחרי פגישה 2", "אחרי פגישה 3"] as const;

export async function syncMeetingCount(db: SupabaseClient, opts: { dry: boolean; limit?: number }) {
  const [board, bookingsRes, candsRes, eventsRes] = await Promise.all([
    mondayBoardAll(),
    fetchAll(() => db.from("cal_bookings")
      .select("id, title, start_time, created_at, attendee_phone, attendee_email, trigger, outcome, uid:raw->>uid, puid:raw->payload->>uid, movedFrom:raw->payload->>rescheduleUid")
      .order("id")),
    fetchAll(() => db.from("candidates")
      .select("id, phone, cohort, fast_track_domain, chosen_domain, created_at, last_active_at, phone_verified, first_name")
      .eq("is_test", false).not("phone", "is", null).order("id")),
    fetchAll(() => db.from("funnel_events")
      .select("candidate_id, name, props, created_at")
      .in("name", ["meeting1_checkin", "meeting2_checkin", "meeting3_checkin"]).order("id")),
  ]);
  if (!board) return { skipped: "monday unavailable" };
  if (bookingsRes.error || candsRes.error || eventsRes.error) {
    return { skipped: "db error", error: (bookingsRes.error ?? candsRes.error ?? eventsRes.error)?.message };
  }

  const rows = board.filter(r => r.status !== STATUS.reportOnly && (r.phone || r.email));
  const journey = buildJourney({
    rows: rows.map(r => ({ ...r, clickedAt: r.clickedAt ?? "", mailedAt: r.mailedAt ?? "", mailFail: r.mailFail ?? "", firstCall: r.firstCall ?? "" })) as JRow[],
    candidates: (candsRes.data ?? []) as unknown as JCand[],
    events: (eventsRes.data ?? []) as unknown as JEvent[],
    bookings: (bookingsRes.data ?? []) as unknown as JBooking[],
    statusLog: [],
    regStops: new Map(),
  });
  const current = new Map(rows.map(r => [r.id, r.meetingCount ?? ""]));

  const todo = journey
    .map(p => ({ item: p.itemId, label: MEETING_LABELS[p.meetingsDone] as string }))
    .filter(t => current.get(t.item) !== t.label);
  const dist = Object.fromEntries(MEETING_LABELS.map((l, i) => [l, journey.filter(p => p.meetingsDone === i).length]));

  const out = { dry: opts.dry, rows: rows.length, distribution: dist, toWrite: todo.length,
    samples: todo.slice(0, 5).map(t => ({ from: current.get(t.item) || "(ריק)", to: t.label })),
    written: 0, failed: [] as string[] };
  if (opts.dry) return out;

  for (const t of todo.slice(0, opts.limit ?? todo.length)) {
    if (await mondaySetMeetingCount(t.item, t.label)) out.written++; else out.failed.push(t.item);
  }
  return out;
}
