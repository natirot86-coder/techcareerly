/**
 * /api/enrollment-doc — אישור הלימודים, מצד הרכז/ת.
 *
 * GET ?candidate=<id> — הורדה: האסמכתא נשמרת בתיקייה אישית של המועמד (RLS לפי auth.uid) — הרכזת
 * לא יכולה לגשת אליה מהדפדפן. זה הקובץ שמגישים למשרד העבודה, ולכן צד השרת (מפתח סודי) מייצר
 * קישור חתום קצר-מועד. אותו שער כמו מסך הרכזת.
 * ⚠️ עד 26.10 זה החזיר redirect ישירות מ-<a href> — ולכן נתמך רק ?code= הישן; רכזת שנכנסה עם OTP
 * אישי לא שולחת כלום ב-?code= וקיבלה 401 בשקט. הלקוח שולח Authorization header דרך fetch.
 *
 * POST (multipart: candidate, file) — העלאה במקום המשתתף/ת (נתי 15.12): האישור הגיע בוואטסאפ או
 * במייל. אותו מסלול כמו העלאה עצמית: קובץ בתיקייה של המשתתף/ת, אירוע, "נרשמ/ה ללימודים" בלוח,
 * ותאריך הרשמה (היום, אם אין). רכז/ת — רק למשתתפים שלו/ה; מנהלת — לכולם.
 */
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { verifyCoordinator, canSeeEveryone } from "@/lib/serverCoordinatorAuth";
import { mondayMarkEnrolled } from "@/lib/monday";
import { recordEnrollment } from "@/app/api/candidate/enrollment-uploaded/route";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function admin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SECRET_KEY;
  return url && key ? createClient(url, key, { auth: { persistSession: false } }) : null;
}

export async function GET(req: NextRequest) {
  const auth = await verifyCoordinator(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

  const candidateId = req.nextUrl.searchParams.get("candidate");
  if (!candidateId) return NextResponse.json({ error: "candidate required" }, { status: 400 });
  const db = admin();
  if (!db) return NextResponse.json({ error: "SUPABASE_SECRET_KEY not configured" }, { status: 503 });

  // הקובץ העדכני ביותר בתיקיית המועמד
  const { data: files, error } = await db.storage.from("enrollment-docs").list(candidateId, {
    sortBy: { column: "created_at", order: "desc" }, limit: 1,
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!files?.length) return NextResponse.json({ error: "אין אישור לימודים למועמד הזה" }, { status: 404 });

  const { data: signed, error: sErr } = await db.storage.from("enrollment-docs")
    .createSignedUrl(`${candidateId}/${files[0].name}`, 60 * 10);
  if (sErr || !signed) return NextResponse.json({ error: sErr?.message ?? "sign failed" }, { status: 500 });
  return NextResponse.json({ url: signed.signedUrl });
}

export async function POST(req: NextRequest) {
  const auth = await verifyCoordinator(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (auth.breakGlass) return NextResponse.json({ error: "העלאה רק בכניסה אישית" }, { status: 403 });
  const db = admin();
  if (!db) return NextResponse.json({ error: "SUPABASE_SECRET_KEY not configured" }, { status: 503 });

  const form = await req.formData().catch(() => null);
  const candidateId = String(form?.get("candidate") ?? "");
  const file = form?.get("file");
  if (!candidateId || !(file instanceof File)) return NextResponse.json({ error: "חסר משתתף/ת או קובץ" }, { status: 400 });
  if (file.size > 15 * 1024 * 1024) return NextResponse.json({ error: "הקובץ גדול מדי (עד 15MB)" }, { status: 400 });
  if (!/^(image\/|application\/pdf)/.test(file.type)) return NextResponse.json({ error: "רק תמונה או PDF" }, { status: 400 });

  const { data: c } = await db.from("candidates").select("id, phone, phone_verified, coordinator_id, is_test").eq("id", candidateId).maybeSingle();
  if (!c) return NextResponse.json({ error: "משתתף/ת לא נמצא/ה" }, { status: 404 });
  if (!canSeeEveryone(auth.role) && c.coordinator_id !== auth.coordinatorId) {
    return NextResponse.json({ error: "אפשר להעלות רק למשתתפים שלך" }, { status: 403 });
  }

  const ext = (file.name.split(".").pop() || (file.type === "application/pdf" ? "pdf" : "jpg")).toLowerCase().replace(/[^a-z0-9]/g, "");
  const path = `${candidateId}/enrollment-coord-${Date.now()}.${ext}`;
  const { error } = await db.storage.from("enrollment-docs").upload(path, file, { upsert: true, contentType: file.type });
  if (error) return NextResponse.json({ error: "ההעלאה נכשלה: " + error.message }, { status: 500 });

  const by = auth.name ?? auth.coordinatorId ?? "רכז/ת";
  await db.from("funnel_events").insert({ candidate_id: candidateId, name: "enrollment_doc_uploaded", props: { by, source: "coordinator" } });
  /*
   * (28.12, סריקה #13) גם המסך של המשתתף/ת יודע: אותו מפתח שההעלאה שלו/ה כותבת (enrollment-doc-path),
   * ישר ל-candidate_state — pullState מביא אותו בכניסה הבאה, ו-deriveStage מעביר לשלב 6. עד היום
   * אישור שהרכז/ת העלה/תה עדכן את הלוח, והמשתתף/ת נשאר/ה ב"מלגות והרשמה".
   */
  await db.from("candidate_state").upsert(
    { candidate_id: candidateId, key: "enrollment-doc-path", value: path, updated_at: new Date().toISOString() },
    { onConflict: "candidate_id,key" },
  );
  const { data: { user } } = await db.auth.admin.getUserById(candidateId);
  const res = c.is_test ? null : await mondayMarkEnrolled({ phone: user?.phone ?? c.phone, email: user?.email });
  const dates = await recordEnrollment(db, candidateId, { itemId: res?.item ?? null });
  return NextResponse.json({ ok: true, path, board: res?.result ?? "monday unavailable", dates });
}
