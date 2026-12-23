/**
 * GET /api/cron/weekly-digest — ההודעה השבועית למשתתפים (ראה src/lib/weeklyDigest.ts).
 * כל יום ראשון 05:00 UTC (07:00/08:00 בישראל).
 *
 * `?dry` — מחזיר את הטקסט בלי לשלוח.
 * ⚠️ בלי `DIGEST_LIVE=1` המייל מגיע לנתי בלבד (טסט), כמו שאר המיילים האוטומטיים.
 */
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { buildDigest, digestEmail, type DigestEvent } from "@/lib/weeklyDigest";
import { sendMail } from "@/lib/mail";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const TEST_TO = "nati@tech-career.org";
const LIVE_TO = "mayar@tech-career.org";

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const dry = req.nextUrl.searchParams.has("dry");

  // אירועים קרובים (ימים פתוחים וכו׳) — אם הטבלה זמינה; בלעדיה ההודעה עדיין יוצאת
  let events: DigestEvent[] = [];
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SECRET_KEY;
  if (url && key) {
    const db = createClient(url, key, { auth: { persistSession: false } });
    // row-cap-ok: אירועים עתידיים פעילים בלבד — עשרות לכל היותר
    const { data } = await db.from("events").select("title,organizer,starts_at,city,link,note")
      .eq("active", true).gte("starts_at", new Date(Date.now() - 14 * 3600_000).toISOString()).order("starts_at").limit(50);
    events = (data ?? []) as DigestEvent[];
  }

  const digest = buildDigest(new Date(), events);
  const mail = digestEmail(digest);
  const live = process.env.DIGEST_LIVE === "1";
  const to = live ? LIVE_TO : TEST_TO;

  if (dry) return NextResponse.json({ to, live, subject: mail.subject, ...digest });

  const sent = await sendMail({ to, subject: mail.subject, html: mail.html });
  return NextResponse.json({ to, live, sent, empty: digest.empty, items: {
    closing: digest.closing.length, opening: digest.opening.length,
    courses: digest.courses.length, events: digest.events.length, toCheck: digest.toCheck.length,
  } });
}
