/**
 * /api/handbook-bot — הצ'טבוט של תיק החפיפה (נתי, 30.11).
 *
 * עונה **רק** מתוך התיק (src/data/handbookKb.json, נבנה מ-docs/handbook/handbook.html).
 * בלי ידע כללי, בלי חיפוש ברשת. אין ודאות ⇒ אומר את זה ומפנה: תוכן ותהליך
 * ⇐ מאיה, אפליקציה ומערכות ⇐ נתי. שורה מסומנת ⏳ ⇐ "עוד לא מאושר", לא עובדה.
 *
 * POST — שאלה. כל שאלה נרשמת (handbook_questions), ושאלה בלי תשובה ודאית
 *        יוצאת במייל: לנתי, ולמאיה רק כש-HANDBOOK_BOT_NOTIFY_LIVE=1.
 * GET  — השאלות שנשאלו (מנהלת/בעלים), לדף "מה הכי לא מובן".
 *
 * פתוח לכל הרכזים מ-3.12 (HANDBOOK_BOT_LIVE=1, נתי). GET — רשימת השאלות — נשאר למנהלת ולבעלים.
 */
import { NextRequest, NextResponse, after } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { verifyCoordinator, canSeeEveryone } from "@/lib/serverCoordinatorAuth";
import { sendMail } from "@/lib/mail";
import { MODEL, HANDBOOK_URL, TITLE, CATALOG, askHandbook, type Turn, type HandbookUpdate } from "@/lib/handbookBot";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function db() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SECRET_KEY;
  return url && key ? createClient(url, key, { auth: { persistSession: false } }) : null;
}


export async function POST(req: NextRequest) {
  const auth = await verifyCoordinator(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (process.env.HANDBOOK_BOT_LIVE !== "1" && !canSeeEveryone(auth.role)) {
    return NextResponse.json({ error: "הבוט עוד לא פתוח — הוא ייפתח אחרי שתיק החפיפה יאושר" }, { status: 403 });
  }
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return NextResponse.json({ error: "ANTHROPIC_API_KEY not configured" }, { status: 503 });

  const body = await req.json().catch(() => null) as { question?: string; history?: Turn[] } | null;
  const question = String(body?.question ?? "").trim().slice(0, 1000);
  if (!question) return NextResponse.json({ error: "חסרה שאלה" }, { status: 400 });
  const history = Array.isArray(body?.history) ? body!.history : [];
  const client = db();
  /* העדכונים הפעילים (2.12) — נקראים בכל שאלה, כך שעדכון של מאיה זמין מיד, בלי deploy */
  const { data: upd } = client
    ? await client.from("handbook_updates").select("id, title, body, section, author_name, created_at")
        .is("deleted_at", null).is("merged_at", null).order("created_at", { ascending: false }).limit(200)
    : { data: [] };
  const updates = (upd ?? []) as HandbookUpdate[];
  const { result: out, status, raw } = await askHandbook(question, history, key, updates);
  const result = out ?? { answer: "משהו השתבש בתשובה. אפשר לנסות שוב, ואם זה חוזר — לכתוב לנתי.", reflection: "", status: "error", clarify: null, unapproved: false, ask_who: "nati", sources: [] as string[], updates_used: [] as number[], catalog_used: [] as string[], topic: "אחר" };
  if (!out) console.error("[handbook-bot]", status, JSON.stringify(raw).slice(0, 300));

  let rowId: number | null = null;
  if (client) {
    const { data } = await client.from("handbook_questions").insert({
      coordinator_id: auth.coordinatorId, coordinator_name: auth.name, question,
      answer: result.answer, status: result.status, unapproved: result.unapproved,
      ask_who: result.ask_who, topic: result.topic, sources: result.sources, updates_used: result.updates_used, model: MODEL,
      catalog_used: result.catalog_used,
    }).select("id").single();
    rowId = data?.id ?? null;
  }

  /*
   * שאלה בלי תשובה ודאית ⇒ מייל. אחרי התשובה, כדי שהרכז/ת לא יחכה לשליחה.
   * כשהשואל/ת הוא/היא ההנהלה (מנהלת/בעלים) — "הבוט הפנה למאיה" הוא הפניה של מאיה למאיה (10.12);
   * אז הנוסח הוא "אין את זה בתיק ולא בקטלוג — להוסיף כעדכון לבוט".
   */
  if (result.status === "unsure" || result.status === "error") {
    const askerIsManagement = canSeeEveryone(auth.role);
    after(async () => {
      const to = "nati@tech-career.org";
      const cc = process.env.HANDBOOK_BOT_NOTIFY_LIVE === "1" ? "MayaR@tech-career.org" : undefined;
      const esc = (s: string) => s.replace(/[<>&]/g, c => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" }[c]!));
      const ok = await sendMail({
        to, cc,
        subject: `אינטק · שאלה שהבוט לא ידע לענות עליה${auth.name ? ` · ${auth.name}` : ""}`,
        html: `<div dir="rtl" style="font-family:Arial,sans-serif;font-size:15px;line-height:1.7;color:#1c1a16">
          <p><b>${esc(auth.name ?? "רכז/ת")}</b> שאל/ה את הצ'טבוט של תיק החפיפה:</p>
          <blockquote style="margin:0 0 14px;padding:10px 14px;background:#f3f1ec;border-radius:8px">${esc(question)}</blockquote>
          ${askerIsManagement
            ? `<p style="color:#6b6558">הבוט לא מצא תשובה ודאית — לא בתיק ולא בקטלוג של האפליקציה (מלגות, תארים, מוסדות, קורסים, שוברים). נושא: ${esc(result.topic)}.</p>
          <p>אם התשובה ידועה — להוסיף אותה בלשונית "עדכונים לבוט", והוא יידע בשאלה הבאה. אם זה נתון שחסר בקטלוג (מלגה, סכום, מוסד) — לכתוב לנתי, זה נכנס לקבצי הנתונים.</p>`
            : `<p style="color:#6b6558">הבוט ענה שאין לו תשובה ודאית בתיק, והפנה ל${result.ask_who === "nati" ? "נתי" : "מאיה"}. נושא: ${esc(result.topic)}.</p>
          <p>כדאי לענות לרכז/ת, ואם התשובה כללית — להוסיף אותה לתיק, כדי שהבוט יידע בפעם הבאה.</p>`}
          <p><a href="${HANDBOOK_URL}">לתיק החפיפה</a></p></div>`,
      });
      if (ok && client && rowId) await client.from("handbook_questions").update({ notified_at: new Date().toISOString() }).eq("id", rowId);
    });
  }

  return NextResponse.json({
    ...result,
    id: rowId,
    sources: result.sources.map(id => ({ id, title: TITLE[id] ?? id, url: `${HANDBOOK_URL}#${id}` })),
    /* פריטי הקטלוג שהתשובה נשענה עליהם — עם המסך שבו רואים אותם, ולא רק המזהה */
    catalog: result.catalog_used.map(id => CATALOG[id]).filter(Boolean).map(c => ({ id: c!.id, title: c!.title, screen: c!.screen, url: c!.url ?? null, unverified: c!.unverified, checked: c!.checked ?? null })),
    updates: result.updates_used.map(id => updates.find(u => u.id === id)).filter(Boolean)
      .map(u => ({ id: u!.id, title: u!.title, author: u!.author_name, date: u!.created_at })),
    live: process.env.HANDBOOK_BOT_LIVE === "1",
  });
}

export async function GET(req: NextRequest) {
  const auth = await verifyCoordinator(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (!canSeeEveryone(auth.role)) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const client = db();
  if (!client) return NextResponse.json({ error: "no db" }, { status: 503 });
  const { data } = await client.from("handbook_questions")
    .select("id, asked_at, coordinator_name, question, answer, status, unapproved, ask_who, topic, sources, answered_update_id")
    .order("asked_at", { ascending: false }).limit(300);
  return NextResponse.json({ questions: data ?? [], live: process.env.HANDBOOK_BOT_LIVE === "1" });
}
