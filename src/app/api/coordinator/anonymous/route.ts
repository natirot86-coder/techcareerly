/**
 * /api/coordinator/anonymous — זהויות אנונימיות עם התקדמות אמיתית, ואיחוד ידני (11.12.2026).
 *
 * אברהם עבד חודש בדפדפן שני בלי להתחבר — בלתי נראה לסיון. השער (AuthGate) סוגר את זה
 * מעכשיו, ומי שעדיין על אותו מכשיר מתאחד מעצמו בכניסה. מי שלא יחזור — נשאר שורה אנונימית
 * שמישהו צריך לזהות: הרכז/ת רואה מתי נוצרה, מתי פעלה, מה טעמה — ומחבר/ת לטלפון של
 * המשתתף/ת שהיא מזהה. **הזיהוי אנושי**: אין לזהות אנונימית שום מפתח שאפשר להתאים לפיו.
 *
 * GET  — הרשימה (anonymous_progress(), מיגרציה 029). מנהלת/בעלים.
 * POST — { anonId, phone } ⇐ merge_anonymous(המשתתף/ת עם הטלפון הזה, anonId). מנהלת/בעלים, כניסה אישית.
 */
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { verifyCoordinator, canSeeEveryone } from "@/lib/serverCoordinatorAuth";
import { phoneKey } from "@/lib/personIdentity";

export const dynamic = "force-dynamic";

function db() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SECRET_KEY;
  return url && key ? createClient(url, key, { auth: { persistSession: false } }) : null;
}

export async function GET(req: NextRequest) {
  const auth = await verifyCoordinator(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (!canSeeEveryone(auth.role)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const client = db();
  if (!client) return NextResponse.json({ error: "no db" }, { status: 503 });
  const { data, error } = await client.rpc("anonymous_progress");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ rows: data ?? [] });
}

export async function POST(req: NextRequest) {
  const auth = await verifyCoordinator(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (!canSeeEveryone(auth.role)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  if (auth.breakGlass || !auth.coordinatorId) return NextResponse.json({ error: "איחוד זהויות רק בכניסה אישית" }, { status: 403 });
  const client = db();
  if (!client) return NextResponse.json({ error: "no db" }, { status: 503 });

  const b = await req.json().catch(() => null) as { anonId?: string; phone?: string } | null;
  const anonId = String(b?.anonId ?? "");
  const key = phoneKey(b?.phone ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(anonId)) return NextResponse.json({ error: "חסר מזהה" }, { status: 400 });
  if (key.length < 9) return NextResponse.json({ error: "צריך מספר טלפון מלא של המשתתף/ת" }, { status: 400 });

  /* המאומתים בלבד — עשרות, לא הטבלה כולה. row-cap-ok: מסונן ל-phone_verified=true */
  const { data: verified, error } = await client.from("candidates")
    .select("id, first_name, last_name, phone").eq("phone_verified", true).not("phone", "is", null);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const hits = (verified ?? []).filter(c => phoneKey(c.phone) === key);
  if (hits.length === 0) return NextResponse.json({ error: "לא נמצא/ה משתתף/ת מאומת/ת עם הטלפון הזה" }, { status: 404 });
  if (hits.length > 1) return NextResponse.json({ error: "יותר ממשתתף/ת אחד/ת עם הטלפון הזה — לבדוק בכפילויות קודם" }, { status: 409 });
  const target = hits[0];

  const { data, error: mErr } = await client.rpc("merge_anonymous", { p_new: target.id, p_anon: anonId });
  if (mErr) return NextResponse.json({ error: mErr.message }, { status: 500 });
  const m = data as { merged?: boolean; why?: string; events?: number } | null;
  if (!m?.merged) return NextResponse.json({ error: `לא אוחד: ${m?.why ?? "לא ידוע"}` }, { status: 409 });
  /* מי חיבר/ה — לצד identity_merged שהפונקציה כותבת */
  await client.from("funnel_events").insert({ candidate_id: target.id, name: "identity_merge_by", props: { by: auth.name ?? auth.coordinatorId, anon: anonId } });
  return NextResponse.json({ ok: true, events: m.events ?? 0, name: [target.first_name, target.last_name].filter(Boolean).join(" ") });
}
