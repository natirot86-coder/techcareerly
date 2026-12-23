/**
 * /digest — ההודעה השבועית למשתתפים, מוכנה להעתקה (23.12, נתי).
 *
 * המייל של יום ראשון מקשר לכאן: העתקה מתוך Outlook עצרה אחרי שלוש שורות.
 * אותו טקסט בדיוק כמו במייל (buildDigest), נבנה מחדש בכל טעינה מהקטלוג
 * ומטבלת האירועים — כלומר תמיד הגרסה העדכנית, גם באמצע השבוע.
 *
 * ⚠️ **ציבורי ולא כותב כלום** (publicPaths + SKIP של ResumeTracker): אין בו מידע
 * אישי — רק מלגות, קורסים וימים פתוחים, שממילא פורסמו. פריטים שלא אומתו
 * ב-60 יום לא מופיעים כאן בכלל (הם רק במייל, ל"לבדוק לפני שמעבירים").
 */
import { buildDigest, upcomingEvents, FRESH_DAYS } from "@/lib/weeklyDigest";
import CopyBox from "./CopyBox";

export const dynamic = "force-dynamic";
export const metadata = { title: "הודעה שבועית למשתתפים · Techcareerly", robots: { index: false } };

const NAVY = "#023e8a";

export default async function DigestPage() {
  const digest = buildDigest(new Date(), await upcomingEvents());

  return (
    <main dir="rtl" className="min-h-screen px-4 py-6" style={{ background: "#fafaf7" }}>
      <div className="max-w-[640px] mx-auto flex flex-col gap-4">
        <header className="flex flex-col gap-1">
          <h1 className="text-[22px] font-black" style={{ color: NAVY }}>הודעה שבועית למשתתפים</h1>
          <p className="text-[14px]" style={{ color: "#4b5563" }}>
            עדכני להיום ({digest.date}). לחיצה על הכפתור מעתיקה את כל ההודעה — ואז מדביקים בקבוצת הוואטסאפ.
            הכוכביות הופכות להדגשה בוואטסאפ.
          </p>
        </header>

        {digest.empty ? (
          <p className="text-[15px] font-bold" style={{ color: "#4b5563" }}>
            השבוע אין מלגה שנסגרת או נפתחת בקרוב, ואין מחזור או אירוע קרוב — אין מה להעביר.
          </p>
        ) : (
          <CopyBox text={digest.whatsapp} />
        )}

        <p className="text-[12.5px]" style={{ color: "#6b7280" }}>
          נבנה אוטומטית מהקטלוג של האפליקציה. רק מה שאומת ב-{FRESH_DAYS} הימים האחרונים נכנס לטקסט.
        </p>
      </div>
    </main>
  );
}
