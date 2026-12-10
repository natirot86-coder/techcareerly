/**
 * POST /api/candidate/sync-cohort — שיוך אוטומטי לפיילוט הבוגרים (16.9).
 *
 * החלק שהיה חסר לפי docs/pilot-alumni-spec.md: `alumni_roster` קיימת
 * ב-DB (מיגרציה 009) ומסך הטלפון באונבורדינג קיים — אבל שום קוד לא
 * חיבר ביניהם. בלעדי זה, בוגר/ת אמיתי/ת שנרשמ/ת נשאר/ת cohort=main
 * לנצח ועובר/ת את המסע המלא בן 6 השלבים במקום חמשת השלבים שלו/ה.
 *
 * למה בצד שרת ולא ישירות מהדפדפן: ל-alumni_roster אין מדיניות RLS
 * ציבורית בכוונה (רשימת טלפונים של בוגרים היא לא נתון שנחשף) — הבדיקה
 * חייבת לרוץ עם המפתח הסודי.
 *
 * נקרא פעם אחת מ-`ensureCandidateId` באותו רגע שבו הטלפון מסונכרן
 * לראשונה למכשיר הזה (candidate.ts, דגל `phone-synced`) — בדיוק הרגע
 * שהמפרט מכנה "הקוהורט נקבע בהרשמה". לא דורס שיוך קיים: כותב 'alumni'
 * רק כשיש התאמה, ולעולם לא כותב 'main' — תיקון הפוך (שיוך שגוי) הוא
 * במפורש עניין לרכזת ב-/admin/coordinator (PATCH /api/coordinator),
 * לא למנגנון האוטומטי הזה.
 */
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { normalizePhone } from "@/lib/candidate";
import { normPhone } from "@/lib/monday";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const authHeader = req.headers.get("authorization");
  const token = authHeader?.startsWith("Bearer ") ? authHeader.slice("Bearer ".length) : null;
  if (!token) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!url || !anonKey) return NextResponse.json({ error: "Supabase לא מוגדר" }, { status: 503 });
  if (!secret) return NextResponse.json({ error: "SUPABASE_SECRET_KEY not configured" }, { status: 503 });

  const authClient = createClient(url, anonKey);
  const { data: { user }, error: userError } = await authClient.auth.getUser(token);
  if (userError || !user?.phone) {
    return NextResponse.json({ error: "משתמש לא מזוהה" }, { status: 401 });
  }

  const phone = normalizePhone(user.phone);
  const db = createClient(url, secret, { auth: { persistSession: false } });
  /* הטלפון הגיע מ-OTP ⇒ מאומת. עד 12.10 אף קוד לא כתב true, ומסך הרכזת הראה "הוקלד ידנית" למי שאימת */
  await db.from("candidates").update({ phone_verified: true }).eq("id", user.id);
  /*
    טלפון של מישהו/י מהסגל ⇒ משתמש/ת בדיקה (23.11). רכזים מתרגלים את המסע
    כמשתתפים; בלי זה כל אחד/ת קיבל/ה שורה בלוח ("נרשם ישירות") ונספר/ה
    במספרים — קרה עם שי ומאיה. כאן ולא בכל צרכן בנפרד: is_test כבר מסונן
    בלוח, באנליטיקות ובקישורים. לפי הסגל כולו, גם רשומה כבויה (רכזת בהקמה).
  */
  if (phone) {
    const { data: staff } = await db.from("coordinators").select("phone");
    const staffPhones = new Set((staff ?? []).map(s => normalizePhone(String(s.phone ?? ""))).filter(Boolean));
    if (staffPhones.has(phone)) await db.from("candidates").update({ is_test: true }).eq("id", user.id);
  }

  /*
    מסלול מקוצר שסומן לפני ההרשמה (10.12, רק דרך האפליקציה): הרכז/ת סימן/ה בפגישה 1 ונשמר
    ב-fast_track_pending לפי טלפון. אחרי אימות הטלפון מעבירים ל-candidates — **רק אם ריק** —
    ומוחקים מהממתינים.
  */
  if (phone) {
    const { data: pend } = await db.from("fast_track_pending").select("domain, by_coordinator").eq("phone", normPhone(phone)).maybeSingle();
    if (pend?.domain) {
      await db.from("candidates").update({ fast_track_domain: pend.domain, fast_track_at: new Date().toISOString(), fast_track_by: pend.by_coordinator ?? "pending" })
        .eq("id", user.id).is("fast_track_domain", null);
      await db.from("fast_track_pending").delete().eq("phone", normPhone(phone));
      await db.from("funnel_events").insert({ candidate_id: user.id, name: "fast_track_set", props: { domain: pend.domain, by: pend.by_coordinator ?? "pending", was: null, from: "pending" } });
    }
  }

  const { data: rosterRow, error: rosterError } = await db
    .from("alumni_roster")
    .select("phone")
    .eq("phone", phone)
    .maybeSingle();

  // הטבלה קיימת מאז מיגרציה 009 — שגיאה כאן כנראה זמנית (רשת/הרשאות), לא "אין התאמה"
  if (rosterError) return NextResponse.json({ error: rosterError.message }, { status: 500 });
  if (!rosterRow) return NextResponse.json({ cohort: "main", matched: false });

  const { error: updateError } = await db
    .from("candidates")
    .update({ cohort: "alumni" })
    .eq("id", user.id);
  if (updateError) return NextResponse.json({ error: updateError.message }, { status: 500 });

  return NextResponse.json({ cohort: "alumni", matched: true });
}
