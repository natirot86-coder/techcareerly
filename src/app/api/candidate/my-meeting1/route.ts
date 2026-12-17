/**
 * GET /api/candidate/my-meeting1 — מועד פגישה 1 של המשתתף/ת מ-Cal (17.12).
 *
 * למה: מי שקבע/ה את הפגישה מחוץ לאפליקציה (מהוואטסאפ, לפני שנרשם/ה) ולחץ/ה
 * "כבר קבעתי" — לאפליקציה לא היה מועד, ולכן "איך היה?" הוסתר שלושה ימים (14.12).
 * משתתף של סיון נפגש איתה, נרשם אחרי הפגישה, ונתקע מול "אחרי שהיא תהיה — נשאל".
 * ההזמנה כן הייתה ב-cal_bookings, רק בלי candidate_id (נקבעה לפני ההרשמה).
 *
 * הזהות מהטוקן; ההתאמה לפי candidate_id או הטלפון שאומת ב-SMS בלבד.
 * מחזיר את פגישה 1 האחרונה שלא בוטלה ולא הוזזה — בלי שמות, בלי פרטי היומן.
 */
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { meetingKind, phoneKey } from "@/lib/personIdentity";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = req.headers.get("authorization");
  const token = auth?.startsWith("Bearer ") ? auth.slice(7) : null;
  if (!token) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!url || !anon || !secret) return NextResponse.json({ error: "not configured" }, { status: 503 });

  const { data: { user } } = await createClient(url, anon).auth.getUser(token);
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const phone = user.phone_confirmed_at ? phoneKey(user.phone) : "";
  const last9 = phone.slice(-9);
  const filter = last9.length === 9 ? `candidate_id.eq.${user.id},attendee_phone.ilike.%${last9}` : `candidate_id.eq.${user.id}`;

  const db = createClient(url, secret, { auth: { persistSession: false } });
  // row-cap-ok: הזמנות של אדם אחד
  const { data, error } = await db.from("cal_bookings")
    .select("trigger, title, start_time, outcome, candidate_id, attendee_phone, uid:raw->>uid, puid:raw->payload->>uid, movedFrom:raw->payload->>rescheduleUid")
    .or(filter);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const mine = (data ?? []).filter(b => b.candidate_id === user.id || (!!phone && phoneKey(b.attendee_phone) === phone));
  const uidOf = (b: { uid?: string | null; puid?: string | null }) => b.puid ?? b.uid ?? null;
  const cancelled = new Set(mine.filter(b => b.trigger === "BOOKING_CANCELLED").map(uidOf).filter(Boolean));
  const superseded = new Set(mine.map(b => b.movedFrom).filter(Boolean));
  const m1 = mine
    .filter(b => b.trigger !== "BOOKING_CANCELLED" && b.start_time && meetingKind(b.title) === 1 &&
      !cancelled.has(uidOf(b) ?? "") && !superseded.has(uidOf(b) ?? ""))
    .sort((a, b) => Date.parse(b.start_time as string) - Date.parse(a.start_time as string))[0];

  return NextResponse.json(m1 ? { at: new Date(m1.start_time as string).toISOString(), outcome: m1.outcome ?? null } : { at: null });
}
