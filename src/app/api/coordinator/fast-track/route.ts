/**
 * POST /api/coordinator/fast-track — מסלול מקוצר למי שכבר סגור/ה על תחום (9.12, נתי).
 *
 * הרכז/ת מסמן/ת אחרי פגישה 1: { candidateId, domain } — או domain: null לביטול.
 * המשמעות למשתתף/ת: פגישה 2 נפתחת אחרי טעימה **אחת** (בתחום שבחר/ה), והתחום כבר
 * מסומן כראשי בשלב המסלולים. ההגדרה היחידה של "כמה טעימות" — src/lib/tastes.ts.
 *
 * רכז/ת — רק למשתתפים שלו/ה; מנהלת/בעלים — לכולם. נרשם כאירוע (fast_track_set) כדי
 * שהציר של המשתתף/ת יראה מי ומתי, והמשפך סופר אותם בנפרד.
 */
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { verifyCoordinator, canSeeEveryone } from "@/lib/serverCoordinatorAuth";
import { TASTE_DOMAINS } from "@/lib/tastes";

export const dynamic = "force-dynamic";

/** GET ?candidateId= — המצב הנוכחי, כדי שהכפתור בטופס העריכה יציג "מסלול מקוצר: סייבר" ולא רק "מסלול מקוצר" */
export async function GET(req: NextRequest) {
  const auth = await verifyCoordinator(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) return NextResponse.json({ error: "no db" }, { status: 503 });
  const id = req.nextUrl.searchParams.get("candidateId") ?? "";
  const { data } = await createClient(url, key, { auth: { persistSession: false } })
    .from("candidates").select("fast_track_domain").eq("id", id).maybeSingle();
  return NextResponse.json({ domain: data?.fast_track_domain ?? null });
}

export async function POST(req: NextRequest) {
  const auth = await verifyCoordinator(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (auth.breakGlass || !auth.coordinatorId) return NextResponse.json({ error: "סימון מסלול מקוצר רק בכניסה אישית" }, { status: 403 });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) return NextResponse.json({ error: "no db" }, { status: 503 });
  const db = createClient(url, key, { auth: { persistSession: false } });

  const b = await req.json().catch(() => null) as { candidateId?: string; domain?: string | null } | null;
  const candidateId = String(b?.candidateId ?? "");
  const domain = b?.domain ? String(b.domain) : null;
  if (!candidateId) return NextResponse.json({ error: "חסר מזהה" }, { status: 400 });
  if (domain && !(TASTE_DOMAINS as readonly string[]).includes(domain)) return NextResponse.json({ error: "תחום לא מוכר" }, { status: 400 });

  const { data: c } = await db.from("candidates").select("id, coordinator_id, fast_track_domain").eq("id", candidateId).maybeSingle();
  if (!c) return NextResponse.json({ error: "משתתף/ת לא נמצא/ה" }, { status: 404 });
  if (!canSeeEveryone(auth.role) && c.coordinator_id !== auth.coordinatorId) {
    return NextResponse.json({ error: "אפשר לסמן רק למשתתפים שלך" }, { status: 403 });
  }

  const { error } = await db.from("candidates").update({
    fast_track_domain: domain,
    fast_track_at: domain ? new Date().toISOString() : null,
    fast_track_by: domain ? auth.coordinatorId : null,
  }).eq("id", candidateId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  await db.from("funnel_events").insert({
    candidate_id: candidateId, name: "fast_track_set",
    props: { domain, by: auth.name ?? auth.coordinatorId, was: c.fast_track_domain ?? null },
  });
  return NextResponse.json({ ok: true, domain });
}
