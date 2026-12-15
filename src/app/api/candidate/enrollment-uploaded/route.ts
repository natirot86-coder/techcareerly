/**
 * /api/candidate/enrollment-uploaded — אישור לימודים הועלה ⇐ "נרשמ/ה ללימודים" בלוח (נתי, 23.11).
 *
 * POST (משתתף/ת, Bearer): נקרא מיד אחרי ההעלאה, ושוב כשהמשתתף/ת שומר/ת תאריכים. **לא סומך על הלקוח:**
 * בודק בעצמו שיש קובץ בתיקייה של המשתמש/ת ושהטלפון אומת, ורק אז כותב ללוח.
 * גוף אופציונלי (15.12): { enrollmentDate?, startDate? } (YYYY-MM-DD) — התאריך שעל האישור ומתי
 * מתחילים ללמוד, לדיווח למשרד העבודה. בלי תאריך הרשמה — תאריך ההעלאה. נשמר ב-candidates ומשוקף ללוח.
 * GET (CRON_SECRET): כל מי שכבר העלה/תה — `?dry` מחזיר מה *היה* משתנה, בלעדיו כותב. אותה פונקציה בשני המסלולים.
 */
import { NextRequest, NextResponse } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { mondayMarkEnrolled, mondayWriteDetails } from "@/lib/monday";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function admin(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SECRET_KEY;
  return url && key ? createClient(url, key, { auth: { persistSession: false } }) : null;
}

async function hasDoc(db: SupabaseClient, userId: string) {
  const { data } = await db.storage.from("enrollment-docs").list(userId, { limit: 1 });
  return !!data?.length;
}

const isoDate = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(+new Date(v)) ? v : null;
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Jerusalem" });

/**
 * התאריכים אצלנו ובלוח — משותף להעלאה של המשתתף/ת ולהעלאה של הרכז/ת (/api/enrollment-doc POST).
 * תאריך הרשמה שלא ניתן ⇐ היום (תאריך ההעלאה), פעם אחת; מה שכבר נשמר לא נדרס בלי ערך חדש.
 */
export async function recordEnrollment(db: SupabaseClient, candidateId: string, p: { enrollmentDate?: string | null; startDate?: string | null; itemId?: string | null }) {
  const { data: c } = await db.from("candidates").select("enrollment_date, studies_start_date, enrollment_doc_at").eq("id", candidateId).maybeSingle();
  const patch: Record<string, unknown> = {};
  if (!c?.enrollment_doc_at) patch.enrollment_doc_at = new Date().toISOString();
  const enroll = p.enrollmentDate ?? (c?.enrollment_date ? null : today());
  if (enroll) patch.enrollment_date = enroll;
  if (p.startDate !== undefined && p.startDate !== null) patch.studies_start_date = p.startDate;
  if (Object.keys(patch).length) await db.from("candidates").update(patch).eq("id", candidateId);
  const finalEnroll = (patch.enrollment_date as string | undefined) ?? c?.enrollment_date ?? null;
  const finalStart = (patch.studies_start_date as string | undefined) ?? c?.studies_start_date ?? null;
  if (p.itemId) await mondayWriteDetails(p.itemId, { enrollmentDate: finalEnroll, startDate: finalStart });
  return { enrollmentDate: finalEnroll, startDate: finalStart };
}

export async function POST(req: NextRequest) {
  const auth = req.headers.get("authorization");
  const token = auth?.startsWith("Bearer ") ? auth.slice(7) : null;
  const db = admin();
  if (!token || !db) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { data: { user } } = await db.auth.getUser(token);
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!user.phone_confirmed_at) return NextResponse.json({ ok: true, skipped: "phone not verified" });
  if (!(await hasDoc(db, user.id))) return NextResponse.json({ ok: true, skipped: "no document" });
  const { data: c } = await db.from("candidates").select("is_test").eq("id", user.id).maybeSingle();
  if (c?.is_test) return NextResponse.json({ ok: true, skipped: "test" });
  const body = await req.json().catch(() => null) as { enrollmentDate?: unknown; startDate?: unknown } | null;
  const res = await mondayMarkEnrolled({ phone: user.phone, email: user.email });
  const dates = await recordEnrollment(db, user.id, { enrollmentDate: isoDate(body?.enrollmentDate), startDate: isoDate(body?.startDate), itemId: res?.item ?? null });
  return NextResponse.json({ ok: !!res, ...(res ?? { result: "monday unavailable" }), dates });
}

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  return NextResponse.json(await syncEnrollments(req.nextUrl.searchParams.has("dry")));
}

/** כל מי שהעלה/תה אישור — גם מבדיקת הבוקר, למקרה שהקריאה אחרי ההעלאה נכשלה */
export async function syncEnrollments(dry: boolean) {
  const db = admin();
  if (!db) return { skipped: "no db" };
  const { data: folders } = await db.storage.from("enrollment-docs").list("", { limit: 1000 });
  const out: { result: string; from?: string }[] = [];
  for (const f of folders ?? []) {
    if (!(await hasDoc(db, f.name))) continue;
    const { data: u } = await db.auth.admin.getUserById(f.name);
    if (!u?.user?.phone_confirmed_at) { out.push({ result: "phone not verified" }); continue; }
    const { data: c } = await db.from("candidates").select("is_test").eq("id", f.name).maybeSingle();
    if (c?.is_test) { out.push({ result: "test" }); continue; }
    const r = await mondayMarkEnrolled({ phone: u.user.phone, email: u.user.email, dry });
    if (!dry) await recordEnrollment(db, f.name, { itemId: r?.item ?? null });
    out.push({ result: r?.result ?? "monday unavailable", from: r?.from });
  }
  return { dry, withDocs: out.length, results: out };
}
