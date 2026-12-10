/**
 * שוברי משרד העבודה להכשרה מקצועית (10.12.2026) — המימון למי שמחוץ לחלון הזכאות של משוחררים.
 *
 * מקור: מנוע החיפוש של משרד העבודה (vocationaltrainingschools.labor.gov.il), 1,623 שורות ב-
 * docs/research/labor-vouchers-tech-2026-12-10.csv. כאן רק מה שהאפליקציה צריכה: אילו מגמות
 * מוכרות אצל **המוסדות שלנו** (לפי קוד המוסד במשרד העבודה — לא לפי שם), ומה התקרה לכל משפחה.
 *
 * **הנוסח למשתתף/ת לא מתחייב** (נתי 10.12: "כנראה תחת תוכנית השוברים") — האתר אומר רק
 * "מוסד X מוכר למגמה Y"; הזכאות האישית, הסכום בפועל והאם הקורס הספציפי נכלל — נקבעים בהגשה.
 * **טק-קריירה היא גוף מפנה מורשה** (נתי 10.12) ⇐ הפעולה היא "לפנות לרכז/ת", לא למוקד.
 * ⏳ נוהל ההפניה בפועל — מאיה עובדת עליו.
 */

/** תנאי הזכאות — מצוטטים מהאתר (10.12.2026) */
export const VOUCHER_ELIGIBILITY =
  "גיל 18 ומעלה · לא עובד/ת, או עובד/ת בשכר עד 75% מהשכר הממוצע · בלי מימון ממשלתי נוסף · יוצאי אתיופיה (מי שהוא/היא או אחד ההורים נולדו באתיופיה) הם אוכלוסיית יעד מפורשת · בכפוף לתקציב";
export const VOUCHER_HOW = "ההגשה רק דרך גוף מפנה מורשה — טק-קריירה היא כזה. לפנות לרכז/ת.";

/** משפחות מקצוע ⇐ תקרה ואחוז (נספח ד׳). מגמה שאינה כאן — זכאית כנראה, אבל הסכום לא ידוע */
type Tier = { cap: number; pct: number };
const T = {
  dev:     { cap: 15000, pct: 90 }, // פיתוח, Java, אפליקציות, סייבר, BI — חתך א׳
  qaNet:   { cap: 12000, pct: 90 }, // QA, רשתות וענן — חתך א׳
  market:  { cap: 9000,  pct: 75 }, // שיווק דיגיטלי — חתך ב׳
  design:  { cap: 9000,  pct: 50 }, // גרפיקה, עיצוב אתרים — חתך ג׳
  cell:    { cap: 9000,  pct: 50 }, // טכנאי סלולר — חתך ג׳
} as const satisfies Record<string, Tier>;

/** קוד מגמה במשרד העבודה ⇐ שם רשמי + משפחה */
export const VOUCHER_MAJORS: Record<number, { name: string; tier?: Tier }> = {
  566: { name: "מעצב אתרים ואפליקציות", tier: T.design },
  567: { name: "גרפיקה ממוחשבת, עיצוב אתרים ואפליקציות", tier: T.design },
  573: { name: "עיצוב מדיה וקריאייטיב", tier: T.design },
  3023: { name: "מיישם טכנולוגיות AI" },
  3360: { name: "תכנות בשפת JAVA", tier: T.dev },
  3374: { name: "הדרכה והטמעת מערכות ERP SAP" },
  3381: { name: "תכנות ופיתוח אפליקציות WEB/WINDOWS", tier: T.dev },
  3443: { name: "תחזוקה ותיקון מכשירי סלולר", tier: T.cell },
  3451: { name: "פיתוח ותכנות מערכות RT/Embedded", tier: T.dev },
  3458: { name: "פיתוח מעשי Full Stack בטכנולוגיית JAVA", tier: T.dev },
  3463: { name: "מיישם הגנת סייבר", tier: T.dev },
  3476: { name: "ניהול רשתות תקשורת CCNA", tier: T.qaNet },
  3479: { name: "מיישם הגנת סייבר – רשתות תקשורת", tier: T.dev },
  3485: { name: "מפתח DevOps (Boot Camp)" },
  3493: { name: "מפתח Front End", tier: T.dev },
  3495: { name: "בדיקות תוכנה QA – הסמכת ITCB", tier: T.qaNet },
  3496: { name: "תמיכה תפעולית Help Desk", tier: T.qaNet },
  3497: { name: "מפתחי מערכות BI", tier: T.dev },
  3505: { name: "Cisco DevNet", tier: T.qaNet },
  3512: { name: "בדיקות תוכנה – בסיסי", tier: T.qaNet },
  3513: { name: "ניהול רשתות תקשורת ותשתיות ענן", tier: T.qaNet },
  3515: { name: "ניהול תשתיות וענן היברידי", tier: T.qaNet },
  3520: { name: "מיישם Salesforce" },
  3523: { name: "פיתוח משחקים ביוניטי" },
  3527: { name: "הגנה בסייבר למערכות OT", tier: T.dev },
  3528: { name: "בודק תוכנה בסביבות DevOps", tier: T.qaNet },
  3529: { name: "פיתוח Full Stack (מורחב)", tier: T.dev },
  3562: { name: "תחזוקן ציוד תקשורת ותשתיות רשת Cisco", tier: T.qaNet },
  3922: { name: "בודק חדירות (Penetration Tester)", tier: T.dev },
  3923: { name: "אבטחת מידע וסייבר", tier: T.dev },
  3924: { name: "אנליסט נתונים (Data Analyst)", tier: T.dev },
  3925: { name: "פיתוח פתרונות דיגיטליים AI & No-Code" },
  3926: { name: "מבואות סייבר ובקר SOC", tier: T.dev },
  3927: { name: "מגן סייבר (Cyber Defense)", tier: T.dev },
  3928: { name: "פיתוח אתרי אינטרנט ואפליקציות", tier: T.dev },
  8150: { name: "ניהול ושיווק מדיה חברתית", tier: T.market },
  8152: { name: "קידום אתרים אורגני", tier: T.market },
  8153: { name: "תוכן שיווקי ופרסומי בדיגיטל", tier: T.market },
  8223: { name: "ניהול קמפיינים דיגיטליים", tier: T.market },
};

/** המוסדות שלנו ⇐ קודי המוסד במשרד העבודה (אותו גוף יכול להופיע בכמה קודים/סניפים) */
export const PROVIDER_CODES: Record<string, number[]> = {
  "tech-career": [40042, 48601],
  "john-bryce": [48252, 59876],
  hackeru: [40043], elevation: [40043],
  "bar-ilan": [40049, 48892],
  cornelius: [40054, 48647, 48740],
  naya: [46009],
  "new-media": [48607],
  "developers-institute": [48687],
  analiza: [48843],
  technion: [58581],
};

/** קוד מוסד ⇐ המגמות שהוא מוכר להן (מהקובץ, 10.12.2026) */
const SCHOOL_MAJORS: Record<number, number[]> = {
  40042: [3023,3360,3381,3458,3463,3476,3479,3495,3497,3505,3512,3513,3515,3527,3528],
  40043: [573,3515,3528,3923,3924,3925,3927,3928,8223],
  40049: [3485,3496,3513,3923,3925,8223],
  40054: [3023,3463,3476,3479,3515],
  46009: [3023,3924],
  48252: [566,573,3023,3360,3381,3443,3451,3458,3463,3476,3479,3485,3493,3495,3496,3497,3505,3512,3513,3515,3520,3523,3527,3528,3529,3562,3922,3923,3924,3925,3926,3927,3928,8152,8153,8223],
  48601: [3360,3374,3381,3458,3463,3476,3479,3485,3493,3495,3497,3505,3512,3513,3515,3527,3528],
  48607: [3515,8150,8153,8223],
  48647: [3023,3458,3463,3476,3479,3496,3515,3527],
  48687: [3023,3485,3529,3924,3925],
  48740: [3023,3458,3463,3476,3479,3496,3515,3527],
  48843: [3360,3512,3924,3925,3928],
  48892: [8223],
  58581: [567,3381,3458,3463,3476,3479,3495,3497,3512,8150],
  59876: [3023,3360,3381,3443,3451,3458,3463,3476,3479,3485,3493,3495,3496,3497,3505,3512,3513,3515,3523,3527,3528,3529,3562,3922,3923,3924,3925,3926,3927,3928,8152],
};

/**
 * הקורסים בקטלוג ⇐ המגמה במשרד העבודה שהם הכי קרובים אליה. **מיפוי ידני ומסומן** — שם
 * הקורס אצל המוסד אינו שם המגמה. קורס שאינו כאן ⇐ "לא ידוע", לא "לא זכאי".
 */
export const COURSE_MAJOR: Record<string, number[]> = {
  "techcareer-qa": [3512, 3495],
  "jb-python-fullstack": [3529, 3381],
  "technion-fullstack": [3458, 3381],
  "technion-qa": [3512, 3495],
  "technion-cyber": [3463],
  "di-fullstack": [3529],
  "biu-qa-ai": [3512, 3495],
  "biu-cyber-cloud": [3923],
  "biu-ccna": [3476, 3513],
  "biu-data-ai": [3924],
  "biu-marketing-ai": [8223],
  "mod-cornelius-cyber": [3463],
  "mod-ai-implementation": [3023],
  "mod-naya-data": [3924],
  "mod-hackeru-ux": [573],
  "mod-newmedia-ppc": [8223],
  "mod-analiza-data": [3924],
};

export type VoucherMatch = { major: number; name: string; max?: number; pct?: number };

/** האם הקורס (מוסד+מגמה) מופיע ברשימה המוכרת — ומה התקרה. null = לא ידוע (לא ממופה) */
export function voucherFor(courseId: string, institutionId: string): VoucherMatch | null {
  const majors = COURSE_MAJOR[courseId];
  const codes = PROVIDER_CODES[institutionId];
  if (!majors || !codes) return null;
  for (const m of majors) {
    if (codes.some(c => (SCHOOL_MAJORS[c] ?? []).includes(m))) {
      const v = VOUCHER_MAJORS[m];
      const t = v?.tier;
      return { major: m, name: v?.name ?? String(m), max: t ? Math.round(t.cap * t.pct / 100) : undefined, pct: t?.pct };
    }
  }
  return null;
}

/** הנוסח על הכרטיס — לא מתחייב בכוונה */
export function voucherTag(v: VoucherMatch): string {
  return v.max ? `🎫 כנראה בתוכנית השוברים — עד ${v.max.toLocaleString("he-IL")} ₪` : "🎫 כנראה בתוכנית השוברים";
}
