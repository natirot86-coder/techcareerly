/**
 * מה נחשב "טעימה" — הגדרה אחת לכל המסכים (נתי, 22.11).
 *
 * עד היום היו שתיים: מסך הטעימות ספר רק טעימה שהגיעה לכלי עיבוד החוויה,
 * ומסך המסע ספר כל נגיעה בתחום. כך משתתף/ת יכול/ה היה לראות "הפגישה נפתחת"
 * במסך אחד ומנעול במסך השני. **טעימה = הגיע/ה לסוף, לשאלון החוויה** —
 * זו ההגדרה שמסך הטעימות כבר הציג, ועכשיו גם נאכפת ביומן של פגישה 2.
 */
export const TASTE_DOMAINS = ["code", "data", "networks", "hardware", "cyber", "ai", "ux", "marketing", "qa"] as const;

/** תוויות "מסלול מקוצר" — זהות בלוח אינטק (עמודת dropdown) ובאפליקציה. **מקום אחד.** */
export const FAST_TRACK_LABELS: Record<(typeof TASTE_DOMAINS)[number], string> = {
  code: "פיתוח תוכנה", data: "דאטה", networks: "רשתות", hardware: "חומרה ואלקטרוניקה", cyber: "סייבר",
  ai: "בינה מלאכותית", ux: "UX/UI", marketing: "שיווק דיגיטלי", qa: "בדיקות תוכנה",
};
export const fastTrackLabelToDomain = (label: string | null | undefined): string | null =>
  (Object.entries(FAST_TRACK_LABELS).find(([, he]) => he === (label ?? "").trim())?.[0]) ?? null;

/** כמה טעימות צריך לפני פגישה 2 — מהמערך ("לפחות 2 טעימות") */
export const TASTES_FOR_MEETING_2 = 2;

type Reader = Pick<Storage, "getItem">;

/**
 * מסלול מקוצר (9.12, נתי): מי שכבר סגור/ה על תחום. הרכז/ת מסמן/ת אחרי פגישה 1
 * (`candidates.fast_track_domain`, מגיע לדפדפן דרך refreshCohort ⇐ `fast-track`).
 * פגישה 2 נפתחת אחרי **טעימה אחת** — "אני יודע מה אני רוצה" הרבה פעמים אומר שמכירים
 * את השם של התחום ולא את העבודה, ו-20 דקות הן בדיקת מציאות, לא חסם.
 */
export function fastTrackDomain(ls: Reader): string | null {
  const v = ls.getItem("fast-track");
  return v && (TASTE_DOMAINS as readonly string[]).includes(v) ? v : null;
}

/**
 * כמה טעימות שלמות צריך — **0 במסלול המקוצר** (נתי 9.12: "שישר יתחיל במסלולי לימוד"),
 * 2 בכל השאר. **כל המסכים קוראים מכאן.** הטעימות נשארות פתוחות למי שרוצה.
 */
export function tastesNeeded(ls: Reader): number {
  return fastTrackDomain(ls) ? 0 : TASTES_FOR_MEETING_2;
}

function journey(ls: Reader, d: string): Record<string, unknown> | null {
  try { return JSON.parse(ls.getItem(`${d}-journey`) || "null"); } catch { return null; }
}

/** תחומים שהטעימה בהם הושלמה */
export function completedTastes(ls: Reader): string[] {
  return TASTE_DOMAINS.filter(d => journey(ls, d)?.experience === true);
}

/** תחומים שנגע/ה בהם ולא סיים/ה — מוצגים כ"התחלת", לא נספרים */
export function startedTastes(ls: Reader): string[] {
  return TASTE_DOMAINS.filter(d => {
    const j = journey(ls, d);
    return !!j && j.experience !== true && !!(j.sim || j.day || j.mystery || j.analytics);
  });
}
