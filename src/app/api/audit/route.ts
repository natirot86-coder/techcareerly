/**
 * /api/audit — המספרים לחברת הבקרה של משרד העבודה (14.12.2026, נתי).
 *
 * **מספרים בלבד, בלי משתתפים.** אותו חישוב בדיוק שכותב את לוח הניהול במאנדיי כל בוקר
 * (`computeDashboard` — שורות הצוות), כדי שמה שהבקרה רואה ומה שההנהלה רואה הוא מספר אחד.
 * מי רואה: תפקיד `auditor` (גורם הבקרה), וגם מנהלת ובעלים. רכז/ת — לא (אין לו/ה סיבה).
 * ⚠️ ל-`auditor` זה ה-API **היחיד** שפתוח — verifyCoordinator חוסם אותו בכל נתיב אחר.
 * קריאה בלבד; בלי שמות, בלי טלפונים, בלי פירוט לרכז/ת.
 */
import { NextRequest, NextResponse } from "next/server";
import { verifyCoordinator, canSeeEveryone } from "@/lib/serverCoordinatorAuth";
import { computeDashboard } from "@/lib/intechDashboard";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const auth = await verifyCoordinator(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (auth.role !== "auditor" && !canSeeEveryone(auth.role)) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const res = await computeDashboard();
  if ("error" in res) return NextResponse.json({ error: res.error }, { status: 503 });
  const team = res.rows.filter(r => r.group === "team").map(r => ({
    month: r.month,
    starts: r.values.starts, startsQuota: r.values.startsQuota, startsGap: r.values.startsGap,
    enrolled: r.values.enrolled, enrollQuota: r.values.enrollQuota, enrollGap: r.values.enrollGap,
    firstCalls: r.values.firstCalls, callsNoAnswer: r.values.callsNoAnswer, medianWait: r.values.medianWait,
    waitingNow: r.values.waitingNow, noAnswerNow: r.values.noAnswerNow,
    locked: r.values.locked, updated: r.values.updated,
  }));
  return NextResponse.json({
    generatedAt: new Date().toISOString(),
    program: { yearStart: "2026-07-01", yearEnd: "2027-06-30", target: { starts: 1600, enrolled: 800 } },
    months: team,
    totals: {
      starts: team.reduce((n, r) => n + (Number(r.starts) || 0), 0),
      enrolled: team.reduce((n, r) => n + (Number(r.enrolled) || 0), 0),
      firstCalls: team.reduce((n, r) => n + (Number(r.firstCalls) || 0), 0),
      callsNoAnswer: team.reduce((n, r) => n + (Number(r.callsNoAnswer) || 0), 0),
      notFit: res.notes.notFit,
    },
    notes: res.notes,
    viewer: { role: auth.role, name: auth.name },
  });
}
