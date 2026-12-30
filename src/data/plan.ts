/**
 * שלב 5 — לוגיסטיקה ומלגות.
 *
 * שני אילוצים שנקבעו ואסור לשבור אותם בלי החלטה מפורשת:
 *
 * 1. **משימה בגודל ישיבה אחת.** הפחד גדל עם גודל המשימה. "להגיש בקשה למלגת
 *    מרום" מייצר שיתוק; "לבדוק אם אישור השחרור נמצא אצלך בבית" לוקח ארבע
 *    דקות. כל משימה כאן חייבת להיות משהו שאפשר לסיים בישיבה אחת — ואם היא
 *    גדולה מזה, לפרק אותה.
 *
 * 2. **חשבון במקום הרגעה.** הפחד הכלכלי אינו אי-רציונלי, הוא בעיית
 *    אריתמטיקה. התשובה היא לא "אל תדאג" אלא המספר. כל מה שכתוב כאן
 *    מגיע מ-docs/research-findings.md עם תאריך אימות. אין המצאות:
 *    מה שלא אומת מסומן needs-check ולא מוצג כעובדה.
 *
 * המקור לתאריכים ולכללי הצבירה: docs/research-findings.md, חלק א׳.
 */

import { INSTITUTIONS, type Track } from "./institutions";
import { FUNDING, RECOMMENDED_STACK, type Funding } from "./scholarships";

/**
 * המלגות והתוכניות יושבות ב-scholarships.ts — מקור אמת אחד, עם ממשק ניהול
 * ואישור ב-/admin/scholarships. כאן רק מייצאים אותן הלאה, כדי ששלב 5 ימשיך
 * לצרוך אותן מאותו מקום שהוא צרך קודם.
 */
export type Scholarship = Funding;
export const SCHOLARSHIPS: Funding[] = FUNDING.filter(f => f.status !== "hidden");
export { RECOMMENDED_STACK };

// ─── שכר לימוד ────────────────────────────────────────────────────────────────

/*
   הקבוע עצמו יושב ב-scholarships.ts (28.8) כדי שמלגה שמכסה שנה
   מלאה תוכל להצביע עליו — plan.ts מייבא מ-scholarships, ולכן הכיוון
   ההפוך היה סוגר מעגל. מייצא מחדש כדי שאף יבואן לא יצטרך להשתנות.
*/
export { BUDGETED_TUITION } from "./scholarships";

/**
 * מלגות שחוסמות זו את זו — מוצהר בדאטה, לא מפוזר בטקסטים.
 * מי שבוחר את שתיהן בחשבון מקבל הכרעה מפורשת: על מה מוותרים.
 */
export const EXCLUSIONS: { a: string; b: string; why: string }[] = [
  { a: "marom", b: "olim", why: "מרום והמינהל לסטודנטים עולים הם מסלולים חלופיים — נרשמים לאחד מהם" },
  { a: "yeud44", b: "peripheria45", why: "ממלגות הפריפריה (44/45/46) מממשים אחת בלבד" },
  { a: "yeud44", b: "yeud46", why: "ממלגות הפריפריה (44/45/46) מממשים אחת בלבד" },
  { a: "peripheria45", b: "yeud46", why: "ממלגות הפריפריה (44/45/46) מממשים אחת בלבד" },
  /* 23.12 — מדפי האגף ו-gov.il (סריקת המלגות) */
  { a: "yeud44", b: "memadim", why: "בשנה א׳ — ייעוד 44. ממדים ללימודים מתחילה אצלך רק משנה ב׳" },
  { a: "yeud46", b: "memadim", why: "ייעוד 46 לא מצטברת עם ממדים ללימודים" },
  { a: "olim", b: "yeud44", why: "המינהל לסטודנטים עולים לא באותה שנה עם מלגה ממשלתית אחרת — עם ייעוד 44 בשנה א׳, המינהל רק משנה ב׳" },
  { a: "tnufa-colman", b: "olim-beyahad-colman", why: "שתי מלגות המכללה למנהל — מגישים לאחת" },
  { a: "tnufa-colman", b: "perach", why: "תנופה להצלחה מתירה לצידה רק את מרום ואת מינהל הסטודנטים" },
  { a: "olim-beyahad-colman", b: "perach", why: "עולים ביחד מתירה לצידה רק את מרום ואת מינהל הסטודנטים" },
];

// ─── מלגות ────────────────────────────────────────────────────────────────────

// ─── מסמכים ───────────────────────────────────────────────────────────────────

/**
 * קטלוג המסמכים. הוא **לא** מוצג כרשימת משימות — המשתמש מוסיף רק מה שביקשו
 * ממנו בפועל. הקטלוג משמש להשלמה אוטומטית בשדה החיפוש ולהערת ההנפקה.
 *
 * `where` ולא `leadTime`: אין לנו נתון מאומת על כמה זמן לוקחת הנפקה, ולא
 * ממציאים מספר. מאיפה מוציאים — זה מידע שכן יש לנו, והוא שימושי יותר.
 */
export type DocDef = { id: string; name: string; where?: string };

export const DOC_CATALOG: DocDef[] = [
  { id: "id", name: "צילום תעודת זהות + ספח" },
  { id: "discharge", name: "תעודת שחרור", where: "האזור האישי באתר האגף והקרן לחיילים משוחררים" },
  { id: "grades", name: "גיליון ציונים / תעודת בגרות", where: "משרד החינוך או בית הספר שסיימת בו" },
  { id: "income", name: "אישור הכנסה של המשפחה", where: "תלושי שכר, או אישור מביטוח לאומי" },
  { id: "enrollment", name: "אישור לימודים", where: "מזכירות המוסד — רק אחרי שנרשמת" },
  { id: "bank", name: "אישור ניהול חשבון בנק", where: "הסניף או האפליקציה של הבנק" },
  { id: "rent", name: "חוזה שכירות", where: "בעל הדירה" },
  { id: "photo", name: "תמונת פספורט" },
];

// ─── משימות ───────────────────────────────────────────────────────────────────

/* personal (30.12) — משימה שהמשתתף/ת הוסיף/ה. עד היום היא נשמרה כ"הרשמה" ונדחפה לעוגן */
export type TaskArea = "scholarship" | "registration" | "housing" | "money" | "personal";

export const AREA_LABEL: Record<TaskArea, string> = {
  scholarship: "מלגות",
  registration: "הרשמה",
  housing: "מגורים",
  money: "כסף",
  personal: "שלי",
};

export type PlanTask = {
  id: string;
  title: string;
  /** ההקשר. למה זה חשוב, או מה המלכודת */
  note?: string;
  area: TaskArea;
  /** ISO. null = אין דדליין. במשימה שנוצרה ממועד רשמי (s-*) — נעול: לא משתנה מהמסך */
  due: string | null;
  /**
   * "מתי אני עושה את זה" (30.12) — תאריך אישי, לצד המועד הרשמי ולא במקומו. קובע את החודש
   * שבו המשימה מוצגת. נשמר בתוך plan-tasks, שמסתנכרן ל-candidate_state — עובר בין מכשירים.
   */
  plannedAt?: string | null;
  source: "generated" | "user";
  status: "open" | "done";
  /**
   * כמה פעמים המשימה נפתחה בלי שנסגרה — אות התנהגותי, לא שאלון.
   * זה המימוש של "פחד נמדד בהתנהגות": שלוש פתיחות בלי סגירה עוברות
   * לתור החילוץ של הרכזת. נספר כאן ולא ב-DB כי localStorage הוא מקור
   * האמת המקומי, וה-DB הוא השיקוף.
   */
  openCount?: number;
  /** ISO. מתי נסגרה בפועל — ולא מתי סונכרנה, שזה מה שנשמר עד היום */
  doneAt?: string | null;
};

// ─── תאריכים ──────────────────────────────────────────────────────────────────

/** התאריך הקרוב ביותר שבו חל d/m — השנה או בשנה הבאה */
export function nextOccurrence(d: number, m: number, from = new Date()): Date {
  const y = from.getFullYear();
  const thisYear = new Date(y, m - 1, d);
  thisYear.setHours(23, 59, 59, 0);
  return thisYear >= from ? thisYear : new Date(y + 1, m - 1, d, 23, 59, 59);
}

/**
 * החלון פתוח עכשיו: הסגירה הבאה מגיעה לפני הפתיחה הבאה.
 *
 * עד 21.12.2026 הקוד בדק רק "מתי הפתיחה הבאה" — ובאמצע חלון פתוח היא
 * תמיד בשנה הבאה, אז מלגה פתוחה הוצגה כ"נפתחת בדצמבר 2027". נתפס עם
 * מל-GO (16.12 → 14.1), אבל זה נכון לכל מלגה בזמן שהחלון שלה פתוח.
 */
export function windowOpenNow(
  s: { opensAt?: { d: number; m: number }; closesAt?: { d: number; m: number } },
  from = new Date(),
): boolean {
  if (!s.opensAt || !s.closesAt) return false;
  return nextOccurrence(s.closesAt.d, s.closesAt.m, from) < nextOccurrence(s.opensAt.d, s.opensAt.m, from);
}

export function daysUntil(date: Date, from = new Date()): number {
  const a = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const b = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

export const MONTHS = [
  "ינואר", "פברואר", "מרץ", "אפריל", "מאי", "יוני",
  "יולי", "אוגוסט", "ספטמבר", "אוקטובר", "נובמבר", "דצמבר",
];

export function monthKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function monthLabel(key: string): string {
  const [y, m] = key.split("-").map(Number);
  const now = new Date();
  const sameYear = y === now.getFullYear();
  return sameYear ? MONTHS[m - 1] : `${MONTHS[m - 1]} ${y}`;
}

/** "עוד 3 ימים" · "מחר" · "היום" · "עבר" */
export function dueText(iso: string, from = new Date()): string {
  const n = daysUntil(new Date(iso), from);
  if (n < 0) return "עבר התאריך";
  if (n === 0) return "היום";
  if (n === 1) return "מחר";
  if (n <= 21) return `עוד ${n} ימים`;
  const d = new Date(iso);
  return `${d.getDate()} ב${MONTHS[d.getMonth()]}`;
}

// ─── ייצור התוכנית ────────────────────────────────────────────────────────────

export type QuizLike = {
  budget?: string;
  location?: string;
  education?: string;
  when?: string;
};

/**
 * בונה את התוכנית ההתחלתית מהתשובות של שלב 4 ומהמוסדות ברשימה.
 *
 * הכלל שמנחה כל שורה כאן: **מה אפשר לסיים בישיבה אחת.** לכן אין כאן
 * "להגיש בקשה למלגה" — יש "לחתום על כתב ההתחייבות", "להירשם ביום הפתיחה",
 * "לבדוק אם אישור השחרור אצלך". מי שסיים משימה כאן באמת סיים משהו.
 */
export function buildPlan(
  quiz: QuizLike,
  shortlist: { name: string; track: Track }[],
  today = new Date(),
): PlanTask[] {
  const tasks: PlanTask[] = [];
  const track: Track | undefined = shortlist[0]?.track;
  const inPeriphery = quiz.location === "B";

  const add = (t: Omit<PlanTask, "source" | "status">) =>
    tasks.push({ ...t, source: "generated", status: "open" });

  // — מלגות. רק מה שרלוונטי למסלול, ורק מה שהחלון שלו עוד לפנינו —
  for (const s of SCHOLARSHIPS) {
    if (s.tracks && track && !s.tracks.includes(track)) continue;
    /*
      ⚠️ ייעוד 44 נקבעת לפי מיקום **המוסד** (רשימת משרד הביטחון), לא לפי מגורים
      (תוקן 22.10). עד היום המשימה נוצרה למי שענה "פריפריה" בשאלון — כלומר
      משתתף מלוד שבחר בספיר לא קיבל אותה, ומי שגר בדרום ובחר בתל אביב כן.
    */
    if (s.id === "yeud44" && !shortlist.some(x => INSTITUTIONS.find(i => i.name === x.name)?.priority44)) continue;
    if (s.id === "yeud46") continue; // רק לבוגרי מכינה — נכנס ידנית

    /*
      מיל-go! (21.12.2026): תנאי סף הוא ללמוד **באותה שנת לימודים**. החלון
      של דצמבר הוא של מי שכבר לומד/ת — מי שמתחיל/ה באוקטובר הבא מגיש/ה
      בדצמבר שאחריו. כמו ייעוד 44: משימה בלי תאריך, שאומרת מתי.
    */
    if (s.id === "milgo") {
      add({
        id: "s-milgo",
        title: "מיל-go! — בדצמבר של שנת הלימודים: להירשם (בערך 16.12–14.1) ולהשלים את ההגשה (עד סוף ינואר)",
        note: s.catch ?? s.what,
        area: "scholarship",
        due: null,
      });
      continue;
    }

    if (s.opensAt && !windowOpenNow(s, today)) {
      const opens = nextOccurrence(s.opensAt.d, s.opensAt.m, today);
      if (daysUntil(opens, today) >= 0) {
        add({
          id: `s-open-${s.id}`,
          title: `${s.name} — נפתחת. להירשם`,
          note: s.catch ?? s.what,
          area: "scholarship",
          due: opens.toISOString(),
        });
        continue;
      }
    }
    /* ייעוד 44: אין מועד הגשה לפני הלימודים — חותמים אחרי שמתחילים שנה א׳ (22.10) */
    if (s.id === "yeud44") {
      add({
        id: "s-sign-yeud44",
        title: "ייעוד 44 — אחרי שמתחילים שנה א׳: לחתום על כתב ההתחייבות באזור האישי (למתחילי אוקטובר — בקיץ שאחרי שנה א׳)",
        note: s.catch ?? s.what,
        area: "scholarship",
        due: null,
      });
      continue;
    }
    if (s.closesAt) {
      const closes = nextOccurrence(s.closesAt.d, s.closesAt.m, today);
      add({
        id: `s-close-${s.id}`,
        title:
          s.id === "yeud44"
            ? "ייעוד 44 — לחתום על כתב ההתחייבות באזור האישי"
            : `${s.name} — להגיש לפני שנסגר`,
        note: s.catch ?? s.what,
        area: "scholarship",
        due: closes.toISOString(),
      });
    }
  }

  // — הרשמה. משימה אחת קטנה לכל מוסד ברשימה —
  for (const inst of shortlist.slice(0, 3)) {
    add({
      id: `r-check-${inst.name}`,
      title: `${inst.name} — לבדוק מה התאריך האחרון להרשמה`,
      note: "שיחה אחת ליחידת התמיכה. לא למדור רישום — הם לא מכירים מסלולי קבלה חלופיים. וגם אם המועד הרשמי עבר — כמעט תמיד שווה לבדוק בכל זאת: במוסדות רבים יש רשימות המתנה ומחזורים נוספים.",
      area: "registration",
      due: null,
    });
  }

  // — כסף. החשבון עצמו, לא הרגעה —
  if (quiz.budget === "A" || quiz.budget === "B") {
    add({
      id: "m-math",
      title: "לראות את החשבון: כמה זה עולה וכמה המלגות מכסות",
      note: "לוקח שתי דקות. עדיף לדעת את המספר מאשר לנחש אותו.",
      area: "money",
      due: null,
    });
  }

  // — מגורים —
  if (inPeriphery) {
    add({
      id: "h-commute",
      title: "לבדוק כמה זמן לוקחת הנסיעה למוסד בבוקר",
      note: "לא בגוגל מפות בערב — בשעה שבה באמת תיסע.",
      area: "housing",
      due: null,
    });
  }

  return tasks.sort((a, b) => {
    if (a.due && b.due) return a.due < b.due ? -1 : 1;
    if (a.due) return -1;
    if (b.due) return 1;
    return 0;
  });
}
