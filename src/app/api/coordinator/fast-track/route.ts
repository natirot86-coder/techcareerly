/**
 * /api/coordinator/fast-track — מסלול מקוצר למי שכבר סגור/ה על תחום (9.12, נתי).
 *
 * המשמעות למשתתף/ת: **שלב 4 (מסלולי לימוד) נפתח מיד**, בלי טעימות ובלי לחכות לפגישה 2,
 * והתחום מסומן כראשי. ההגדרה היחידה — src/lib/tastes.ts (tastesNeeded = 0).
 *
 * שני מצבים — **שניהם באפליקציה, לא במאנדיי** (נתי 10.12):
 *  · { candidateId } — יש שורה ב-candidates: נכתב שם.
 *  · { itemId }      — רק שורה בלוח (עוד לא נרשם/ה): נשמר ב-fast_track_pending לפי הטלפון
 *                      שבשורת הלוח, ו-sync-cohort מעביר ל-candidates אחרי אימות הטלפון.
 * רכז/ת — רק למשתתפים שלו/ה; מנהלת/בעלים — לכולם. כניסה אישית בלבד.
 */
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { verifyCoordinator, canSeeEveryone } from "@/lib/serverCoordinatorAuth";
import { TASTE_DOMAINS } from "@/lib/tastes";
import { mondayBoard } from "@/lib/monday";
import { matchCoordinator } from "@/lib/coordinatorLookup";

export const dynamic = "force-dynamic";

function db() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SECRET_KEY;
  return url && key ? createClient(url, key, { auth: { persistSession: false } }) : null;
}

/** שורת לוח ⇐ טלפון מנורמל, ובדיקה שהיא של הרכז/ת (מנהלת — הכל) */
async function boardPhone(itemId: string, auth: { role: string; coordinatorId: string | null }, client: NonNullable<ReturnType<typeof db>>) {
  const row = (await mondayBoard(null))?.find(r => r.id === itemId);
  if (!row) return { error: "השורה לא נמצאה בלוח", status: 404 } as const;
  if (!row.phone) return { error: "לשורה הזאת אין טלפון — אי אפשר לקשר אותה למשתתף/ת שיירשם/תירשם", status: 400 } as const;
  if (!canSeeEveryone(auth.role as never)) {
    /* תווית הרכז/ת בלוח ⇐ רכז/ת: רק דרך coordinatorLookup (11.10) */
    const { data: staff } = await client.from("coordinators").select("id, name, phone, cal_m1, cal_m2, cal_m3, takes_participants, is_intake").eq("active", true);
    const owner = matchCoordinator((staff ?? []) as Parameters<typeof matchCoordinator>[0], row.coordinator);
    if (owner?.id !== auth.coordinatorId) return { error: "אפשר לסמן רק למשתתפים שלך", status: 403 } as const;
  }
  return { phone: row.phone } as const;
}

/** GET ?candidateId= | ?itemId= — המצב הנוכחי, כדי שהכפתור יציג "מסלול מקוצר: סייבר" */
export async function GET(req: NextRequest) {
  const auth = await verifyCoordinator(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const client = db();
  if (!client) return NextResponse.json({ error: "no db" }, { status: 503 });
  const itemId = req.nextUrl.searchParams.get("itemId");
  if (itemId) {
    const row = (await mondayBoard(null))?.find(r => r.id === itemId);
    if (!row?.phone) return NextResponse.json({ domain: null });
    const { data } = await client.from("fast_track_pending").select("domain").eq("phone", row.phone).maybeSingle();
    return NextResponse.json({ domain: data?.domain ?? null, pending: !!data });
  }
  const id = req.nextUrl.searchParams.get("candidateId") ?? "";
  const { data } = await client.from("candidates").select("fast_track_domain").eq("id", id).maybeSingle();
  return NextResponse.json({ domain: data?.fast_track_domain ?? null });
}

export async function POST(req: NextRequest) {
  const auth = await verifyCoordinator(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (auth.breakGlass || !auth.coordinatorId) return NextResponse.json({ error: "סימון מסלול מקוצר רק בכניסה אישית" }, { status: 403 });
  const client = db();
  if (!client) return NextResponse.json({ error: "no db" }, { status: 503 });

  const b = await req.json().catch(() => null) as { candidateId?: string; itemId?: string; domain?: string | null } | null;
  const domain = b?.domain ? String(b.domain) : null;
  if (domain && !(TASTE_DOMAINS as readonly string[]).includes(domain)) return NextResponse.json({ error: "תחום לא מוכר" }, { status: 400 });

  /* ── עוד לא באפליקציה: ממתין לפי טלפון ── */
  if (b?.itemId && !b.candidateId) {
    const r = await boardPhone(String(b.itemId), auth, client);
    if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
    const { error } = domain
      ? await client.from("fast_track_pending").upsert({ phone: r.phone, domain, by_coordinator: auth.coordinatorId, created_at: new Date().toISOString() })
      : await client.from("fast_track_pending").delete().eq("phone", r.phone);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, domain, where: "pending" });
  }

  /* ── כבר באפליקציה ── */
  const candidateId = String(b?.candidateId ?? "");
  if (!candidateId) return NextResponse.json({ error: "חסר מזהה" }, { status: 400 });
  const { data: c } = await client.from("candidates").select("id, coordinator_id, fast_track_domain").eq("id", candidateId).maybeSingle();
  if (!c) return NextResponse.json({ error: "משתתף/ת לא נמצא/ה" }, { status: 404 });
  if (!canSeeEveryone(auth.role) && c.coordinator_id !== auth.coordinatorId) {
    return NextResponse.json({ error: "אפשר לסמן רק למשתתפים שלך" }, { status: 403 });
  }
  const { error } = await client.from("candidates").update({
    fast_track_domain: domain,
    fast_track_at: domain ? new Date().toISOString() : null,
    fast_track_by: domain ? auth.coordinatorId : null,
  }).eq("id", candidateId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await client.from("funnel_events").insert({
    candidate_id: candidateId, name: "fast_track_set",
    props: { domain, by: auth.name ?? auth.coordinatorId, was: c.fast_track_domain ?? null },
  });
  return NextResponse.json({ ok: true, domain, where: "app" });
}
