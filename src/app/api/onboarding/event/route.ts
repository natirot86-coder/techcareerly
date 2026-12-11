/**
 * POST /api/onboarding/event — צעד הרשמה לפני אימות הטלפון, בלי זהות (12.12.2026).
 *
 * זה מה שאיפשר לכבות את הכניסה האנונימית: עד היום obEvent באונבורדינג יצר סשן אנונימי
 * רק כדי לרשום "הגיע/ה למסך הטלפון". עכשיו הדפדפן שולח מזהה אקראי (pre-reg-id) והשרת
 * רושם ב-onboarding_events עם מפתח השירות. אין כאן אימות — בכוונה: לפני ה-OTP אין מי
 * שיאמת. ההגנות: שמות אירועים ברשימה סגורה, props קטן, pre_id חייב להיות uuid.
 */
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";

const NAMES = new Set(["onboarding_step", "otp_sent", "otp_failed", "otp_verified", "otp_help_shown"]);

export async function POST(req: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) return NextResponse.json({ ok: false }, { status: 503 });
  const b = await req.json().catch(() => null) as { pre?: string; name?: string; props?: Record<string, unknown> } | null;
  const pre = String(b?.pre ?? ""), name = String(b?.name ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(pre) || !NAMES.has(name)) return NextResponse.json({ ok: false }, { status: 400 });
  const raw = b?.props && typeof b.props === "object" ? b.props : {};
  if (JSON.stringify(raw).length > 600) return NextResponse.json({ ok: false }, { status: 413 });
  const ref = typeof raw.ref === "string" && /^[0-9]{1,20}$/.test(raw.ref) ? raw.ref : null;
  const db = createClient(url, key, { auth: { persistSession: false } });
  const { error } = await db.from("onboarding_events").insert({ pre_id: pre, board_ref: ref, name, props: raw });
  if (error) { console.error("[onboarding/event]", error.message); return NextResponse.json({ ok: false }, { status: 500 }); }
  return NextResponse.json({ ok: true });
}
