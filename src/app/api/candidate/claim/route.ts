/**
 * POST /api/candidate/claim — מי שאימת טלפון מקבל את הרשומה שנרשמה עליו.
 *
 * משתתף נרשם ב-5.10 בלי SMS (משתמש אנונימי), וב-7.10 נכנס עם הטלפון —
 * ונוצר לו משתמש מאומת **ריק**. כל ההתקדמות נשארה בזהות הישנה, ולכן הוא
 * נזרק למסך הפתיחה. השחזור מהשרת לא עזר: הנתונים לא היו של מי שנכנס.
 *
 * כל הלוגיקה ב-`claim_candidate` (מיגרציה 016) — טרנזקציה אחת, ובתנאים:
 * הטלפון מאומת ב-SMS · הרשומה הישנה **לא** מאומתת · החדשה ריקה. כל
 * מקרה אחר מוחזר כסיבה ולא מתבצע — שתי היסטוריות הן החלטה של רכז/ת.
 *
 * ⚠️ אידמפוטנטי: אחרי איחוד אין יותר מה לאחד, וקריאה חוזרת מחזירה
 * "nothing to claim". לכן בטוח לקרוא לו בכל כניסה.
 */
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const auth = req.headers.get("authorization");
  const token = auth?.startsWith("Bearer ") ? auth.slice(7) : null;
  if (!token) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!url || !anon || !secret) return NextResponse.json({ error: "not configured" }, { status: 503 });

  const { data: { user } } = await createClient(url, anon).auth.getUser(token);
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (user.is_anonymous || !user.phone) return NextResponse.json({ claimed: false, why: "not verified" });

  const db = createClient(url, secret, { auth: { persistSession: false } });
  const { data, error } = await db.rpc("claim_candidate", { p_new: user.id });
  if (error) {
    console.error("[claim]", error.message);
    return NextResponse.json({ claimed: false, why: "error" }, { status: 500 });
  }
  if (data?.claimed) console.log(`[claim] ${String(data.from).slice(0, 8)} → ${user.id.slice(0, 8)}`);
  /* שתי היסטוריות — הרכז/ת צריכ/ה לדעת. נרשם כאירוע שמסך הרכזת יכול להציג */
  if (data?.why === "both have history" || data?.why === "ambiguous") {
    await db.from("funnel_events").insert({ candidate_id: user.id, name: "claim_conflict", props: { why: data.why } });
  }
  /*
   * הזהות האנונימית שהדפדפן עבד בה לפני הכניסה (11.12, מיגרציה 029). לזהות אנונימית אין
   * טלפון, אז claim_candidate לא רואה אותה — המפתח כאן הוא המכשיר. השרת בודק שהמקור
   * באמת אנונימי/לא מאומת והיעד מאומת; מזהה מומצא לא מזיז כלום.
   */
  type Merged = { merged?: boolean; why?: string; events?: number };
  const body = await req.json().catch(() => null) as { anon?: string } | null;
  let merged: Merged | null = null;
  if (body?.anon && /^[0-9a-f-]{36}$/i.test(body.anon) && body.anon !== user.id) {
    const m = await db.rpc("merge_anonymous", { p_new: user.id, p_anon: body.anon });
    if (m.error) console.error("[claim] merge_anonymous", m.error.message);
    merged = (m.data as Merged | null) ?? null;
    if (merged?.merged) console.log(`[claim] anonymous ${body.anon.slice(0, 8)} → ${user.id.slice(0, 8)} (${merged.events} events)`);
  }
  return NextResponse.json({ ...(data ?? { claimed: false }), merged: !!merged?.merged, mergedWhy: merged?.why ?? null });
}
