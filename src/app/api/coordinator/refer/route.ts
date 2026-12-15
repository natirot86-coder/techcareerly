/**
 * /api/coordinator/refer — הפניה לגורם חיצוני (15.12, נתי: "תבנה את זה").
 *
 * מי שרוצה משהו שאינו הייטק מופנה להישגים / עולים ביחד / מרכז הזדמנות. עד היום זה היה
 * סטטוס שמישהו מסמן ביד ובועית שלפעמים נכתבת. עכשיו: טופס אחד במסך הרכזים ⇐
 *   · בלוח: סטטוס "הופנה לגורם חיצוני" + "לאן הפנינו?" + בועית עם מה האדם רוצה ומי הפנה
 *   · אצלנו: שורה ב-referrals — הרשימה שמאיה "מנקה" ממנה, ולולאת משוב מול הגוף (outcome)
 *   · באפליקציה: אירוע referred_external על ציר המשתתף/ת (אם כבר נרשם/ה)
 * POST  { itemId? | candidateId, target, city?, need, consent }  — רכז/ת: רק את שלו/ה; מנהלת: הכל. כניסה אישית.
 * GET   — הרשימה (מנהלת/בעלים: הכל; רכז/ת: שלו/ה)
 * PATCH { id, outcome, note? }   — משוב מהגוף
 */
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { verifyCoordinator, canSeeEveryone } from "@/lib/serverCoordinatorAuth";
import { mondayBoardAll, mondayRefer, normPhone, REFERRAL_TARGETS, type ReferralTarget } from "@/lib/monday";
import { matchCoordinator } from "@/lib/coordinatorLookup";

export const dynamic = "force-dynamic";

const OUTCOMES = ["contacted", "started", "not_relevant", "unknown"] as const;

function db() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SECRET_KEY;
  return url && key ? createClient(url, key, { auth: { persistSession: false } }) : null;
}

export async function POST(req: NextRequest) {
  const auth = await verifyCoordinator(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (auth.breakGlass || !auth.coordinatorId) return NextResponse.json({ error: "הפניה רק בכניסה אישית" }, { status: 403 });
  const client = db();
  if (!client) return NextResponse.json({ error: "no db" }, { status: 503 });

  const b = await req.json().catch(() => null) as { itemId?: string; candidateId?: string; target?: string; city?: string; need?: string; consent?: boolean } | null;
  const target = String(b?.target ?? "") as ReferralTarget;
  if (!(REFERRAL_TARGETS as readonly string[]).includes(target)) return NextResponse.json({ error: "יעד הפניה לא מוכר" }, { status: 400 });
  const need = String(b?.need ?? "").trim().slice(0, 600);
  if (need.length < 3) return NextResponse.json({ error: "כמה מילים על מה האדם רוצה — בלי זה הגוף לא יודע מה לעשות איתו/ה" }, { status: 400 });
  if (Object.values(b ?? {}).some(v => typeof v === "string" && v.includes("�"))) return NextResponse.json({ error: "הטקסט הגיע עם קידוד שבור — לא נשמר" }, { status: 400 });
  const city = String(b?.city ?? "").trim().slice(0, 60);
  const consent = b?.consent === true;

  /* ── מי זה: שורת לוח ו/או משתתף/ת באפליקציה ── */
  let itemId = b?.itemId ? String(b.itemId) : null;
  let candidateId = b?.candidateId ? String(b.candidateId) : null;
  let candCoord: string | null = null;
  if (candidateId) {
    const { data: c } = await client.from("candidates").select("id, phone, coordinator_id").eq("id", candidateId).maybeSingle();
    if (!c) return NextResponse.json({ error: "משתתף/ת לא נמצא/ה" }, { status: 404 });
    candCoord = c.coordinator_id ?? null;
    if (!itemId && c.phone) itemId = (await mondayBoardAll())?.find(r => r.phone === normPhone(c.phone))?.id ?? null;
  }
  const row = itemId ? (await mondayBoardAll())?.find(r => r.id === itemId) ?? null : null;
  if (itemId && !row) return NextResponse.json({ error: "השורה לא נמצאה בלוח" }, { status: 404 });
  if (!row && !candidateId) return NextResponse.json({ error: "חסר מזהה" }, { status: 400 });

  /* ── הרשאה: רכז/ת רק את שלו/ה (תווית בלוח ⇐ רכז/ת: רק דרך coordinatorLookup) ── */
  if (!canSeeEveryone(auth.role)) {
    let mine = candCoord === auth.coordinatorId;
    if (!mine && row) {
      const { data: staff } = await client.from("coordinators").select("id, name, phone, cal_m1, cal_m2, cal_m3, takes_participants, is_intake").eq("active", true);
      mine = matchCoordinator((staff ?? []) as Parameters<typeof matchCoordinator>[0], row.coordinator)?.id === auth.coordinatorId;
    }
    if (!mine) return NextResponse.json({ error: "אפשר להפנות רק משתתפים שלך" }, { status: 403 });
  }

  /* ── הלוח ── */
  const by = auth.name ?? auth.coordinatorId;
  const board = row ? await mondayRefer(row.id, { target, city: city || undefined, need, by, consent }) : null;
  if (row && board && !board.columns) {
    return NextResponse.json({ error: "העדכון ללוח נכשל (או שהאדם כבר נרשם/ה ללימודים) — לא נשמר" }, { status: 502 });
  }

  /* ── אצלנו ── */
  const { data: saved, error } = await client.from("referrals").insert({
    item_id: row?.id ?? null, candidate_id: candidateId, coordinator_id: auth.coordinatorId, coordinator_name: auth.name ?? null,
    target, target_city: city || null, need, consent, board_ok: board ? board.columns && board.update : null,
  }).select("id").single();
  if (error) return NextResponse.json({ error: "נכתב ללוח אבל לא נשמר ברשימה: " + error.message }, { status: 500 });
  if (candidateId) {
    await client.from("funnel_events").insert({ candidate_id: candidateId, name: "referred_external", props: { target, city: city || null, by } });
  }
  return NextResponse.json({ ok: true, id: saved.id, board: board ?? "no monday", boardWarning: board && !board.update ? "הסטטוס נכתב, אבל הבועית בלוח לא — כדאי לכתוב אותה ביד" : null });
}

export async function GET(req: NextRequest) {
  const auth = await verifyCoordinator(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const client = db();
  if (!client) return NextResponse.json({ error: "no db" }, { status: 503 });
  /* row-cap-ok: הפניות — עשרות בשנה, ו-200 האחרונות מספיקות למסך */
  let q = client.from("referrals").select("*").order("created_at", { ascending: false }).limit(200);
  if (!canSeeEveryone(auth.role)) q = q.eq("coordinator_id", auth.coordinatorId ?? "");
  const { data, error } = await q;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  /* השם — מהלוח, לפי מזהה השורה (לא נשמר אצלנו: הלוח הוא הבעלים של השם לפני ההרשמה) */
  const board = await mondayBoardAll();
  const name = new Map((board ?? []).map(r => [r.id, r.name]));
  return NextResponse.json({ referrals: (data ?? []).map(r => ({ ...r, name: r.item_id ? (name.get(r.item_id) ?? "—") : "—" })) });
}

export async function PATCH(req: NextRequest) {
  const auth = await verifyCoordinator(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (auth.breakGlass) return NextResponse.json({ error: "רק בכניסה אישית" }, { status: 403 });
  const client = db();
  if (!client) return NextResponse.json({ error: "no db" }, { status: 503 });
  const b = await req.json().catch(() => null) as { id?: number; outcome?: string; note?: string } | null;
  const outcome = String(b?.outcome ?? "");
  if (!b?.id || !(OUTCOMES as readonly string[]).includes(outcome)) return NextResponse.json({ error: "חסר מזהה או תוצאה" }, { status: 400 });
  let q = client.from("referrals").update({ outcome, outcome_at: new Date().toISOString(), outcome_by: auth.name ?? auth.coordinatorId, outcome_note: String(b.note ?? "").slice(0, 400) || null }).eq("id", b.id);
  if (!canSeeEveryone(auth.role)) q = q.eq("coordinator_id", auth.coordinatorId ?? "");
  const { error } = await q;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
