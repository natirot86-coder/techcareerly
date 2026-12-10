/**
 * /api/coordinator/fast-track — מסלול מקוצר למי שכבר סגור/ה על תחום (9.12, נתי).
 *
 * המשמעות למשתתף/ת: **שלב 4 (מסלולי לימוד) נפתח מיד**, בלי טעימות ובלי לחכות לפגישה 2,
 * והתחום מסומן כראשי. ההגדרה היחידה — src/lib/tastes.ts (tastesNeeded = 0).
 *
 * שני מצבים (10.12 — נתי חיפש את זה אצל מי שעוד לא נכנס/ה לאפליקציה):
 *  · { candidateId } — יש שורה ב-candidates: נכתב שם, ומשוקף ללוח לפי טלפון.
 *  · { itemId }      — רק שורה בלוח (עוד לא נרשם/ה): נכתב לעמודת "מסלול מקוצר" בלוח,
 *                      ו-sync-cohort מעתיק ל-candidates אחרי אימות הטלפון.
 * רכז/ת — רק למשתתפים שלו/ה; מנהלת/בעלים — לכולם. כניסה אישית בלבד.
 */
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { verifyCoordinator, canSeeEveryone } from "@/lib/serverCoordinatorAuth";
import { TASTE_DOMAINS, FAST_TRACK_LABELS, fastTrackLabelToDomain } from "@/lib/tastes";
import { mondayGetFastTrackById, mondaySetFastTrackById, mondaySetFastTrackByPhone, mondayBoard } from "@/lib/monday";
import { matchCoordinator } from "@/lib/coordinatorLookup";

export const dynamic = "force-dynamic";

function db() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SECRET_KEY;
  return url && key ? createClient(url, key, { auth: { persistSession: false } }) : null;
}

/** GET ?candidateId= | ?itemId= — המצב הנוכחי, כדי שהכפתור יציג "מסלול מקוצר: סייבר" */
export async function GET(req: NextRequest) {
  const auth = await verifyCoordinator(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const itemId = req.nextUrl.searchParams.get("itemId");
  if (itemId) {
    const label = await mondayGetFastTrackById(itemId);
    return NextResponse.json({ domain: fastTrackLabelToDomain(label), board: label === null ? "no-column" : "ok" });
  }
  const client = db();
  if (!client) return NextResponse.json({ error: "no db" }, { status: 503 });
  const id = req.nextUrl.searchParams.get("candidateId") ?? "";
  const { data } = await client.from("candidates").select("fast_track_domain").eq("id", id).maybeSingle();
  return NextResponse.json({ domain: data?.fast_track_domain ?? null });
}

export async function POST(req: NextRequest) {
  const auth = await verifyCoordinator(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (auth.breakGlass || !auth.coordinatorId) return NextResponse.json({ error: "סימון מסלול מקוצר רק בכניסה אישית" }, { status: 403 });

  const b = await req.json().catch(() => null) as { candidateId?: string; itemId?: string; domain?: string | null } | null;
  const domain = b?.domain ? String(b.domain) : null;
  if (domain && !(TASTE_DOMAINS as readonly string[]).includes(domain)) return NextResponse.json({ error: "תחום לא מוכר" }, { status: 400 });
  const label = domain ? FAST_TRACK_LABELS[domain as keyof typeof FAST_TRACK_LABELS] : null;

  /* ── שורה בלוח בלבד (עוד לא באפליקציה) ── */
  if (b?.itemId && !b.candidateId) {
    const itemId = String(b.itemId);
    if (!canSeeEveryone(auth.role)) {
      const row = (await mondayBoard(null))?.find(r => r.id === itemId);
      if (!row) return NextResponse.json({ error: "השורה לא נמצאה בלוח" }, { status: 404 });
      /* תווית הרכז/ת בלוח ⇐ רכז/ת: רק דרך coordinatorLookup (11.10) */
      const client0 = db();
      const { data: staff } = client0 ? await client0.from("coordinators").select("id, name, phone, cal_m1, cal_m2, cal_m3, takes_participants, is_intake").eq("active", true) : { data: null };
      const owner = matchCoordinator((staff ?? []) as Parameters<typeof matchCoordinator>[0], row.coordinator);
      if (owner?.id !== auth.coordinatorId) return NextResponse.json({ error: "אפשר לסמן רק למשתתפים שלך" }, { status: 403 });
    }
    const ok = await mondaySetFastTrackById(itemId, label);
    if (ok === null) return NextResponse.json({ error: "עמודת ״מסלול מקוצר״ עוד לא קיימת בלוח (MONDAY_COL_FAST_TRACK)" }, { status: 503 });
    if (!ok) return NextResponse.json({ error: "הכתיבה ללוח נכשלה" }, { status: 502 });
    return NextResponse.json({ ok: true, domain, where: "board" });
  }

  /* ── שורה ב-candidates ── */
  const client = db();
  if (!client) return NextResponse.json({ error: "no db" }, { status: 503 });
  const candidateId = String(b?.candidateId ?? "");
  if (!candidateId) return NextResponse.json({ error: "חסר מזהה" }, { status: 400 });
  const { data: c } = await client.from("candidates").select("id, coordinator_id, fast_track_domain, phone").eq("id", candidateId).maybeSingle();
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
  /* מראה ללוח — האפליקציה בעלים, הלוח מראה (16.10). כשל כאן לא מפיל את השמירה */
  const mirrored = c.phone ? await mondaySetFastTrackByPhone(String(c.phone), label).catch(() => null) : null;
  return NextResponse.json({ ok: true, domain, where: "app", mirrored });
}
