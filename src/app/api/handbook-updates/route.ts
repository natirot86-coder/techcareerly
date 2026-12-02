/**
 * /api/handbook-updates — עדכונים לבוט של תיק החפיפה (נתי, 2.12).
 *
 * מאיה (מנהלת) ונתי (בעלים) מוסיפים תוכן עדכני, והבוט קורא אותו בשאלה הבאה —
 * בלי לחכות לעדכון התיק ובלי deploy. **רק מנהלת ובעלים כותבים**; רכזים שואלים.
 * נתי, 2.12: אין מייל על עדכון חדש — סומכים על מאיה, היא הסמכות על התוכן.
 *
 * GET    — העדכונים הפעילים (ואלה שנכנסו לתיק, לעיון)
 * POST   — עדכון חדש { title, body, section?, fromQuestionId? }
 * PATCH  — { id, title?, body?, section?, delete?: true, merged?: true }
 *          merged = "נכנס לתיק": הבוט מפסיק לקרוא אותו מכאן, כי הוא כבר בתיק.
 *
 * ⚠️ עדכון הוא תוכן כללי לכל הרכזים — לא מידע על משתתף/ת. הבוט מתעלם מעדכון
 * שמזכיר אדם בשם (כלל 10 ב-handbookBot), והמסך מזהיר לפני שמירה.
 */
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { verifyCoordinator, canSeeEveryone } from "@/lib/serverCoordinatorAuth";
import { SECTION_IDS, TITLE } from "@/lib/handbookBot";

export const dynamic = "force-dynamic";

function db() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SECRET_KEY;
  return url && key ? createClient(url, key, { auth: { persistSession: false } }) : null;
}

async function gate(req: NextRequest, write = false) {
  const auth = await verifyCoordinator(req);
  if (!auth.ok) return { error: NextResponse.json({ error: auth.error }, { status: auth.status }) };
  if (!canSeeEveryone(auth.role)) return { error: NextResponse.json({ error: "רק מנהלת יכולה להוסיף עדכונים לבוט" }, { status: 403 }) };
  /* קוד החירום משותף — הוא לא זהות. כתיבה לבוט רק בכניסה אישית, כדי שיהיה ידוע מי כתב */
  if (write && (auth.breakGlass || !auth.coordinatorId)) return { error: NextResponse.json({ error: "הוספת עדכונים רק בכניסה אישית (עם הטלפון), לא בקוד החירום" }, { status: 403 }) };
  const client = db();
  if (!client) return { error: NextResponse.json({ error: "no db" }, { status: 503 }) };
  return { auth, client };
}

/* טקסט עם U+FFFD הוא עברית שהשתבשה בדרך (ראה 16.10) — לא שומרים */
const clean = (v: unknown, max: number) => {
  const s = String(v ?? "").trim().slice(0, max);
  return s.includes("�") ? null : s;
};

export async function GET(req: NextRequest) {
  const g = await gate(req);
  if ("error" in g) return g.error;
  const { data, error } = await g.client.from("handbook_updates")
    .select("id, created_at, updated_at, author_name, title, body, section, from_question_id, merged_at")
    .is("deleted_at", null).order("created_at", { ascending: false }).limit(300);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ updates: data ?? [], sections: SECTION_IDS.map(id => ({ id, title: TITLE[id] ?? id })) });
}

export async function POST(req: NextRequest) {
  const g = await gate(req, true);
  if ("error" in g) return g.error;
  const b = await req.json().catch(() => null) as Record<string, unknown> | null;
  const title = clean(b?.title, 200), body = clean(b?.body, 4000);
  if (title === null || body === null) return NextResponse.json({ error: "הטקסט השתבש בדרך (תווים לא תקינים) — לא נשמר" }, { status: 400 });
  if (!title || !body) return NextResponse.json({ error: "חסרים כותרת או תוכן" }, { status: 400 });
  const section = SECTION_IDS.includes(String(b?.section)) ? String(b?.section) : null;
  const fromQ = Number(b?.fromQuestionId) || null;
  const { data, error } = await g.client.from("handbook_updates").insert({
    author_id: g.auth.coordinatorId, author_name: g.auth.name, title, body, section, from_question_id: fromQ,
  }).select("id").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  /* השאלה שבגללה נכתב העדכון — מסומנת כנענתה, כדי שלא תופיע שוב כ"פתוחה" */
  if (fromQ) await g.client.from("handbook_questions").update({ answered_update_id: data.id }).eq("id", fromQ);
  return NextResponse.json({ ok: true, id: data.id });
}

export async function PATCH(req: NextRequest) {
  const g = await gate(req, true);
  if ("error" in g) return g.error;
  const b = await req.json().catch(() => null) as Record<string, unknown> | null;
  const id = Number(b?.id);
  if (!id) return NextResponse.json({ error: "חסר מזהה" }, { status: 400 });
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (b?.delete) patch.deleted_at = new Date().toISOString();
  if (b?.merged === true) patch.merged_at = new Date().toISOString();
  if (b?.merged === false) patch.merged_at = null;
  if (b?.title !== undefined || b?.body !== undefined) {
    const title = clean(b?.title, 200), body = clean(b?.body, 4000);
    if (title === null || body === null || !title || !body) return NextResponse.json({ error: "כותרת ותוכן — חובה, ובלי תווים משובשים" }, { status: 400 });
    patch.title = title; patch.body = body;
  }
  if (b?.section !== undefined) patch.section = SECTION_IDS.includes(String(b.section)) ? String(b.section) : null;
  const { error } = await g.client.from("handbook_updates").update(patch).eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
