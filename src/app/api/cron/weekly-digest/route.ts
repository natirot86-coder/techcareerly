/**
 * GET /api/cron/weekly-digest — ההודעה השבועית למשתתפים (ראה src/lib/weeklyDigest.ts).
 * כל יום ראשון 05:00 UTC (07:00/08:00 בישראל).
 *
 * `?dry` — מחזיר את הטקסט בלי לשלוח.
 * ⚠️ בלי `DIGEST_LIVE=1` המייל מגיע לנתי בלבד (טסט), כמו שאר המיילים האוטומטיים.
 */
import { NextRequest, NextResponse } from "next/server";
import { buildDigest, digestEmail, upcomingEvents } from "@/lib/weeklyDigest";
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

  const events = await upcomingEvents();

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
