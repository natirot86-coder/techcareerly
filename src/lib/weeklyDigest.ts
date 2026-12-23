/**
 * ההודעה השבועית למשתתפים (23.12.2026, נתי).
 *
 * כל יום ראשון בבוקר יוצא למאיה מייל עם טקסט מוכן להדבקה בקבוצת הוואטסאפ:
 * מלגות שנסגרות בקרוב, מלגות שנפתחות, מחזורי הכשרה שמתחילים, ואירועים.
 * **נגזר מהקטלוג, לא נכתב ביד** — אותם קבצים שהמסכים קוראים.
 *
 * שני כללים שמגינים על קבוצה של 100 איש:
 *   1. **רק מה שאומת ב-60 הימים האחרונים** נכנס לטקסט להעברה. ישן יותר — יוצא
 *      למאיה בנפרד, "לבדוק לפני שמעבירים". טעות בקטלוג פוגעת באחד; בקבוצה — בכולם.
 *   2. **לכל פריט שורת "למי"** וסיום קבוע "לא בטוחים? כתבו לרכז/ת". הודעה
 *      קבוצתית מגיעה לכולם והזכאות לא — מי שלא זכאי לא אמור לבזבז ערב.
 */
import { FUNDING, type Funding } from "@/data/scholarships";
import { COURSES, type Course } from "@/data/courses";
import { INSTITUTIONS } from "@/data/institutions";
import { nextOccurrence, windowOpenNow, daysUntil } from "@/data/plan";
import { parseVerified } from "@/lib/freshness";
import { createClient } from "@supabase/supabase-js";

export const FRESH_DAYS = 60;

/** כתובת דף ההעתקה — המייל מקשר אליו (23.12: העתקה מתוך Outlook עצרה אחרי 3 שורות) */
export const DIGEST_PAGE = "https://hasifaapp.vercel.app/digest";

/**
 * אירועים קרובים מהטבלה — צד שרת בלבד (מפתח סודי). מקור אחד לקרון ולדף ההעתקה.
 * 14 שעות אחורה: אירוע בלי שעה נשמר ב-00:00 ולא אמור להיעלם בחצות של היום שלו.
 */
export async function upcomingEvents(): Promise<DigestEvent[]> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) return [];
  const db = createClient(url, key, { auth: { persistSession: false } });
  // row-cap-ok: אירועים עתידיים פעילים בלבד — עשרות לכל היותר
  const { data } = await db.from("events").select("title,organizer,starts_at,city,link,note")
    .eq("active", true).gte("starts_at", new Date(Date.now() - 14 * 3600_000).toISOString()).order("starts_at").limit(50);
  return (data ?? []) as DigestEvent[];
}
const CLOSING_WINDOW = 21; // נסגרות בתוך 3 שבועות
const OPENING_WINDOW = 14; // נפתחות בתוך שבועיים
const COURSE_WINDOW = 14;  // מחזורים שמתחילים בתוך שבועיים (23.12: חודש יצר 13 קורסים בהודעה אחת — ארוך מדי לוואטסאפ)
const EVENT_WINDOW = 30;   // אירועים — חודש קדימה, כדי שיהיה זמן להירשם

export type DigestEvent = { title: string; organizer?: string; starts_at: string; city?: string; link?: string; note?: string };

type Line = { text: string; fresh: boolean; why?: string };
export type Digest = {
  date: string;
  closing: Line[];
  opening: Line[];
  courses: Line[];
  events: Line[];
  /** טקסט מוכן לוואטסאפ — רק פריטים טריים */
  whatsapp: string;
  /** לבדיקה של מאיה לפני העברה — פריטים שלא אומתו לאחרונה */
  toCheck: string[];
  empty: boolean;
};

const dm = (d: Date) => `${d.getDate()}.${d.getMonth() + 1}`;
/** תאריך בשעון ישראל — השרת רץ ב-UTC, ואירוע ב-00:00 בישראל הוא 22:00 של אתמול ב-UTC */
const dmIL = (d: Date) => {
  const [day, month] = d.toLocaleDateString("en-GB", { day: "numeric", month: "numeric", timeZone: "Asia/Jerusalem" }).split("/");
  return `${Number(day)}.${Number(month)}`;
};

function isFresh(verified: string | undefined, today: Date): boolean {
  const v = parseVerified(verified);
  if (!v) return false;
  const age = daysUntil(today, v); // today − verified, בימים
  return age >= 0 && age <= FRESH_DAYS;
}

/** שורת "למי" קצרה: הקטע הראשון של `who`, נחתך בפסיק ולא באמצע מילה */
function shortWho(who?: string): string | null {
  if (!who) return null;
  let s = who.split(" · ")[0].replace(/\*\*/g, "").trim();
  if (s.length > 140) {
    const cut = s.lastIndexOf(",", 140);
    s = (cut > 60 ? s.slice(0, cut) : s.slice(0, 140)).trim() + "…";
  }
  return s;
}

const shortName = (f: Funding) => f.name.replace(/ — .*$/, "");

function amountLine(f: Funding): string | null {
  if (f.amount) return `עד ${f.amount.toLocaleString("he-IL")} ₪`;
  return null;
}

function fundingLine(f: Funding, when: string): string {
  const parts = [`*${shortName(f)}* — ${when}`];
  const amt = amountLine(f);
  if (amt) parts.push(`💰 ${amt}`);
  const who = shortWho(f.who);
  if (who) parts.push(`👤 למי: ${who}`);
  if (f.link) parts.push(`🔗 ${f.link}`);
  return parts.join("\n");
}

function courseLine(c: Course, start: Date): string {
  const inst = INSTITUTIONS.find(i => i.id === c.institutionId)?.name;
  const where = c.online ? "אונליין" : c.city;
  // רוב שמות הקורסים כבר נושאים את הספק ("… — קרנליוס") — לא לחזור עליו
  const showInst = inst && !c.name.includes(" — ");
  const head = `*${c.name}*${showInst ? ` · ${inst}` : ""} — מתחיל ב-${dm(start)}`;
  const parts = [head];
  const meta = [where, c.format].filter(Boolean).join(" · ");
  if (meta) parts.push(`📍 ${meta}`);
  if (c.cost) parts.push(`💰 ${c.cost}`);
  const who = shortWho(c.who);
  if (who) parts.push(`👤 למי: ${who}`);
  parts.push(`🔗 ${c.link}`);
  return parts.join("\n");
}

export function buildDigest(today = new Date(), events: DigestEvent[] = []): Digest {
  const closing: Line[] = [];
  const opening: Line[] = [];

  for (const f of FUNDING) {
    if (f.status === "hidden") continue;
    const fresh = isFresh(f.verified, today) && f.status === "active";
    if (f.closesAt) {
      const closes = nextOccurrence(f.closesAt.d, f.closesAt.m, today);
      const left = daysUntil(closes, today);
      const openNow = !f.opensAt || windowOpenNow(f, today);
      if (openNow && left >= 0 && left <= CLOSING_WINDOW) {
        const when = left <= 7 ? `⏰ נסגרת ב-${dm(closes)} (עוד ${left} ימים)` : `נסגרת ב-${dm(closes)}`;
        closing.push({ text: fundingLine(f, when), fresh, why: shortName(f) });
        continue;
      }
    }
    if (f.opensAt && !windowOpenNow(f, today)) {
      const opens = nextOccurrence(f.opensAt.d, f.opensAt.m, today);
      const left = daysUntil(opens, today);
      if (left >= 0 && left <= OPENING_WINDOW) {
        opening.push({ text: fundingLine(f, `נפתחת ב-${dm(opens)}`), fresh, why: shortName(f) });
      }
    }
  }

  const courses: Line[] = COURSES
    .filter(c => c.status !== "hidden" && c.startsAt)
    .map(c => ({ c, start: new Date(c.startsAt!) }))
    .filter(({ start }) => { const l = daysUntil(start, today); return l >= 0 && l <= COURSE_WINDOW; })
    .sort((a, b) => a.start.getTime() - b.start.getTime())
    .map(({ c, start }) => ({ text: courseLine(c, start), fresh: isFresh(c.verified, today), why: c.name }));

  const evLines: Line[] = events
    .filter(e => { const l = daysUntil(new Date(e.starts_at), today); return l >= 0 && l <= EVENT_WINDOW; })
    .map(e => {
      const d = new Date(e.starts_at);
      const hhmm = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jerusalem" });
      const when = hhmm === "00:00" ? dmIL(d) : `${dmIL(d)} ב-${hhmm}`; // 00:00 = השעה לא פורסמה
      const parts = [`*${e.title}* — ${when}`];
      parts.push(`📍 ${e.city || "אונליין"}`);
      if (e.note) parts.push(`ℹ️ ${e.note}`);
      if (e.link) parts.push(`🔗 ${e.link}`);
      return { text: parts.join("\n"), fresh: true };
    });

  const section = (title: string, lines: Line[]) => {
    const ok = lines.filter(l => l.fresh);
    return ok.length ? `${title}\n\n${ok.map(l => l.text).join("\n\n")}` : null;
  };
  const body = [
    section("⏳ *מלגות שנסגרות בקרוב*", closing),
    section("🆕 *נפתחות בקרוב*", opening),
    section("🎓 *מחזורי הכשרה שמתחילים*", courses),
    section("📅 *אירועים וימים פתוחים*", evLines),
  ].filter(Boolean);

  const whatsapp = body.length
    ? [
        "שבוע טוב! 👋 מה חשוב לדעת השבוע:",
        ...body,
        "—\nלא בטוחים שזה מתאים לכם, או צריכים עזרה בהגשה? כתבו לרכז/ת שלכם 💬",
      ].join("\n\n")
    : "";

  const toCheck = [...closing, ...opening, ...courses]
    .filter(l => !l.fresh)
    .map(l => l.why ?? l.text.split("\n")[0]);

  return {
    date: dm(today), closing, opening, courses, events: evLines,
    whatsapp, toCheck, empty: !whatsapp,
  };
}

const esc = (s: string) => s.replace(/[&<>"]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch] as string));

/**
 * הטקסט לוואטסאפ כ-HTML — **שורה = בלוק נפרד** (23.12).
 * הגרסה הראשונה סמכה על white-space:pre-wrap, ו-Outlook (שמרנדר ב-Word) מתעלם
 * ממנו: כל ההודעה התמזגה לפסקה אחת והקישורים הלטיניים הפכו את כיוון העברית סביבם.
 * שורת קישור מקבלת dir="ltr" משלה, כך שהיא לא גוררת את השורה העברית לידה.
 */
function whatsappHtml(text: string): string {
  return text.split("\n").map(line => {
    if (!line.trim()) return `<div style="height:10px;line-height:10px">&nbsp;</div>`;
    const m = line.match(/^🔗 (\S+)$/u);
    if (m) return `<div dir="rtl" style="margin:0">🔗 <span dir="ltr">${esc(m[1])}</span></div>`;
    return `<div dir="rtl" style="margin:0">${esc(line)}</div>`;
  }).join("");
}

/** המייל למאיה: הסבר קצר · הטקסט להעתקה · מה לבדוק לפני שמעבירים */
export function digestEmail(d: Digest): { subject: string; html: string } {
  const subject = d.empty
    ? `הודעה שבועית למשתתפים · ${d.date} — השבוע אין חדש`
    : `הודעה שבועית למשתתפים · ${d.date}`;
  const check = d.toCheck.length
    ? `<p style="margin:18px 0 6px;font-weight:700;color:#8a4b00">לבדוק לפני שמעבירים (לא אומת ב-${FRESH_DAYS} הימים האחרונים — לא נכנס לטקסט):</p>
       <ul style="margin:0;padding-inline-start:20px">${d.toCheck.map(t => `<li>${esc(t)}</li>`).join("")}</ul>`
    : "";
  const html = `<div dir="rtl" style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;color:#1b1f27">
<p>שלום מאיה,</p>
${d.empty
  ? `<p>השבוע אין מלגה שנסגרת או נפתחת בקרוב, ואין מחזור הכשרה שמתחיל בחודש הקרוב — אין מה להעביר.</p>`
  : `<p>זה הטקסט של השבוע לקבוצת הוואטסאפ של המשתתפים (הכוכביות הופכות להדגשה בוואטסאפ).</p>
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:6px 0 14px"><tr><td style="background:#023e8a;border-radius:10px;padding:12px 20px"><a href="${DIGEST_PAGE}" style="color:#ffffff;font-weight:700;font-size:15px;text-decoration:none">📋 להעתקה בלחיצה אחת — לפתוח את ההודעה</a></td></tr></table>
<p style="color:#5b6470;font-size:13px;margin:0 0 10px">העתקה ישירה מהמייל עלולה לתפוס רק חלק מהשורות — בכפתור למעלה זה תמיד כל ההודעה.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td dir="rtl" style="background:#f3f6f4;border:1px solid #d5e0d8;border-radius:8px;padding:14px 16px;font-family:Arial,sans-serif;font-size:14px;line-height:1.55">${whatsappHtml(d.whatsapp)}</td></tr></table>`}
${check}
<p style="margin-top:22px;color:#5b6470;font-size:13px">נבנה אוטומטית מהקטלוג של האפליקציה. רק מה שאומת ב-${FRESH_DAYS} הימים האחרונים נכנס לטקסט.</p>
</div>`;
  return { subject, html };
}
