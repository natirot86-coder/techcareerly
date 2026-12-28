/**
 * GET /api/candidate/my-meetings — שלוש הפגישות של המשתתף/ת מ-Cal: מועד וסימון הרכז/ת (28.12).
 *
 * ─── למה ─────────────────────────────────────────────────────────────────────
 *
 * עד היום האפליקציה ידעה על פגישה רק מה שהדפדפן הספיק לתפוס ברגע הקביעה:
 * - **המועד** נשמר רק כש-Cal החזיר אותו במבנה שזיהינו. אצל רכזת שבדקה את
 *   האפליקציה כמשתמשת (28.12) פגישה 2 נשמרה כ"נקבעה" בלי מועד — ושער שלב 4
 *   שאל "הפגישה כבר הייתה?" יום לפני שהתקיימה.
 * - **הסימון של הרכז/ת** ("התקיימה" / "לא הגיע/ה") נשמר ב-cal_bookings ולא
 *   הגיע לאפליקציה בכלל. השער שנפתח בסימון של הרכז/ת (נתי, 28.12) דורש אותו.
 *
 * המסלול הזה מחליף את my-meeting1 (17.12), שעשה את אותו דבר לפגישה 1 בלבד.
 *
 * הזהות מהטוקן; ההתאמה לפי candidate_id או הטלפון שאומת ב-SMS בלבד.
 * בלי שמות ובלי פרטי היומן — מועד וסימון.
 */
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { meetingKindAt, phoneKey } from "@/lib/personIdentity";
import { meetingsFor } from "@/data/journey";

export const dynamic = "force-dynamic";

type Row = {
  trigger: string | null; title: string | null; start_time: string | null; outcome: string | null;
  candidate_id: string | null; attendee_phone: string | null;
  uid?: string | null; puid?: string | null; movedFrom?: string | null;
};

export type MyMeeting = { at: string; outcome: "happened" | "no_show" | null };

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

  const mine = ((data ?? []) as Row[]).filter(b => b.candidate_id === user.id || (!!phone && phoneKey(b.attendee_phone) === phone));
  const uidOf = (b: Row) => b.puid ?? b.uid ?? null;
  /* בוטלה, או הוזזה (שורת המועד הישן נשארת עם rescheduleUid בשורה החדשה) — לא פגישה */
  const cancelled = new Set(mine.filter(b => b.trigger === "BOOKING_CANCELLED").map(uidOf).filter(Boolean));
  const superseded = new Set(mine.map(b => b.movedFrom).filter(Boolean));
  const valid = mine.filter(b => b.trigger !== "BOOKING_CANCELLED" && b.start_time &&
    !cancelled.has(uidOf(b) ?? "") && !superseded.has(uidOf(b) ?? ""));

  /*
   * בוגרים ומסלול מקוצר — אין פגישה 2 במסע שלהם (meetingsFor, 28.12). הזמנה ביומן של "פגישה 2"
   * (קישור שנשלח ידנית, או הטאב שעד היום שלח לשם) היא פגישת המסלול שלהם — 3 באפליקציה.
   * אותו כלל כמו המסע אצל הרכזים (myJourney).
   */
  const { data: me } = await db.from("candidates").select("cohort, fast_track_domain").eq("id", user.id).maybeSingle();
  const noM2 = !meetingsFor(me?.cohort === "alumni" ? "alumni" : "main", !!me?.fast_track_domain).includes(2);
  const kindOf = (b: Row) => {
    const k = meetingKindAt(b.title, b.start_time);
    return noM2 && k === 2 ? 3 : k;
  };

  const meetings: Partial<Record<1 | 2 | 3, MyMeeting>> = {};
  for (const n of [1, 2, 3] as const) {
    const ofKind = valid.filter(b => kindOf(b) === n)
      .sort((a, b) => Date.parse(b.start_time as string) - Date.parse(a.start_time as string));
    if (!ofKind.length) continue;
    const latest = ofKind[0];
    /*
     * פגישה שהתקיימה נשארת "התקיימה", גם אם אחריה נקבעה עוד אחת מאותו סוג (הזמנה כפולה,
     * או קישור ישן מהוואטסאפ). אחרת — הסימון של ההזמנה האחרונה: אחרי "לא הגיע/ה" וקביעה
     * מחדש, ההזמנה החדשה עוד בלי סימון, וזה נכון.
     */
    const happened = ofKind.some(b => b.outcome === "happened");
    const outcome = happened ? "happened" : latest.outcome === "no_show" ? "no_show" : null;
    meetings[n] = { at: new Date(latest.start_time as string).toISOString(), outcome };
  }

  return NextResponse.json({ meetings });
}
