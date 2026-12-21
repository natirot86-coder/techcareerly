/**
 * קורסים — הישות השלישית.
 *
 * מוסד הוא מי שמלמד. תוכנית היא מי שמממן ומפנה. **קורס הוא הדבר הקונקרטי**:
 * מחזור עם תאריך, מחיר, תנאי זכאות, ודף נחיתה משלו.
 *
 * למה זה נחוץ: מה שהמועמד צריך הוא לא "IITC" אלא "קורס רשתות והגנת סייבר של
 * IITC בשיתוף לוחמים להייטק". האתר הכללי מציג עשרים קורסים ושיווק גנרי; דף
 * הקמפיין מציג את הקורס האחד עם תנאי הזכאות הנכונים. מי ששולחים לעמוד הבית
 * צריך למצוא את זה שוב לבד, והוא לא ימצא.
 *
 * ─── שני כללים שמגבילים את זה בכוונה ───────────────────────────────────────
 *
 * 1. **רק הכשרות מקצועיות.** בתואר המוסד הוא היחידה — נרשמים לאוניברסיטה ואז
 *    בוחרים מחלקה. בהכשרה הקורס הוא היחידה.
 *
 * 2. **קורס מקבל שורה רק כשהוא טוב יותר מהעמוד הכללי** — שיתוף פעולה, דף
 *    נחיתה ייעודי, או תנאי זכאות ספציפיים. לא ייבוא קטלוג. ל-IITC לבדה יש
 *    קטלוג שלם, ו-34 מוסדות זה כבר יותר ממה שמספיקים לאמת.
 *
 * ─── מחזורים פגים, וזה הסיכון האמיתי ────────────────────────────────────────
 *
 * ראינו את זה בטבלת שירות התעסוקה: כל חמשת התאריכים שפורסמו כבר עברו.
 * **מועמד שלוחץ על קורס שהתחיל לפני שלושה חודשים מסיק שהוא תמיד מאחר.**
 *
 * לכן המחזור הוא מצב נגזר ולא שדה: `courseState()` מחשב מהתאריך, וקורס שעבר
 * **נעלם מהמועמד מעצמו** ומופיע אצל האדמין כפעולה. לא מוחקים ולא ממציאים
 * תאריך חדש — שואלים.
 */

import type { Domain } from "./institutions";

export type CourseState = "open" | "passed" | "rolling" | "unknown" | "stale";

export type Course = {
  id: string;
  name: string;
  /** מזהה מ-institutions.ts — מי מלמד */
  institutionId: string;
  /** מזהה מ-scholarships.ts — מי מממן או מפנה. ריק = הקורס עומד בפני עצמו */
  programId?: string;
  /** הדף שאליו שולחים בפועל. לא עמוד הבית של המוסד */
  link: string;

  /** ISO. ריק = אין מחזור מפורסם */
  startsAt?: string;

  /**
   * איפה המחזור הזה באמת נפגש.
   *
   * **על הקורס ולא על המוסד, וזה לא קפדנות.** בנתיבי אודי, קווליטסט
   * וטק-קריירה מפעילים מחזורים בערים שונות בלי קשר לכתובת המשרד —
   * "יש סניף אורט באשקלון" אינו "קורס הסייבר רץ באשקלון". מיקום הוא
   * מאפיין של המחזור בדיוק כמו התאריך, והוא נקרא מאותו דף נחיתה.
   *
   * `online: true` אינו היעדר מיקום — הוא **התשובה**. למי שיש ילדים
   * או עבודה, "אפשר מהבית" יכול להיות כל ההבדל בין אפשרי ללא אפשרי.
   */
  city?: string;
  address?: string;
  online?: boolean;
  /** כשאין תאריך: איך נרשמים בכל זאת */
  cycleNote?: string;

  what: string;
  who?: string;
  cost?: string;
  format?: string;
  /** מה שצריך לדעת לפני */
  catch?: string;
  /**
   * מעסיקים בקצה הקורס — בשמם. הקדימות העליונה בתצוגת המועמד (הכרעת נתי
   * 17.8): קורס שנגמר אצל מעסיק ששמו ידוע שווה יותר מכל ליווי-השמה כללי.
   * ממולא רק כשהמעסיק נקוב במקור — לא "ליווי השמה" גנרי.
   */
  employerAtEnd?: string;
  domains: Domain[];

  approved?: boolean;
  status: "active" | "hidden";
  notes?: string;
  /** ISO. קורס שלא אומת חצי שנה חשוד גם אם התאריך שלו עתידי */
  verified?: string;
};

/** מעבר לזה, גם קורס עם תאריך עתידי נחשב לא אמין */
export const STALE_DAYS = 180;

export const COURSES: Course[] = [
  {
    id: "iitc-cyber-networks",
    name: "רשתות תקשורת והגנת סייבר",
    institutionId: "iitc",
    programId: "lohamim-hitech",
    link: "https://iitc.co.il/soldiers/cyber-and-communication/",
    what: "בוטקאמפ רשתות וסייבר לחיילים משוחררים, עם מלגת קיום, חונכות אישית וליווי השמה עד השתלבות מלאה.",
    who: "חיילים ומשוחררים",
    cost: "לא אומת — כולל מלגת קיום",
    format: "ראשון–חמישי 9:00–16:30, רמת גן · עד 24 תלמידים בכיתה",
    catch: "לימודי יום מלאים — לא מתאים למי שעובד.",
    domains: ["cyber", "networks"],
    status: "active",
    notes: "📞 לאמת עלות, גובה מלגת הקיום ומועד המחזור הבא.",
    cycleNote: "הקורס שהתחיל ב-11.11 כבר רץ — ״כרגע אין תאריך פתיחה חדש״ (שאלות נפוצות באתר). 14.12: IITC לא מופיעה ברשימת המסלולים הפתוחים באתר לוחמים להייטק",
    verified: "2026-12-09 — iitc.co.il",
  },
  {
    id: "itq-cyber",
    name: "קורס סייבר מורחב",
    institutionId: "itq",
    programId: "taasuka-innovation",
    link: "https://itqco.com/6051-lp/",
    startsAt: "2026-06-21",
    what: "הכשרה מסובסדת לתפקידי SOC ואינטגרציה. אחד משני המסלולים היחידים בערוץ הממשלתי שלא דורשים תואר או פסיכומטרי.",
    who: "רקע במחשבים ואנגלית טובה",
    cost: "5,800 ₪, מסובסד",
    format: "10 שבועות · שלושה בקרים בשבוע · אונליין בזום",
    catch: "בוקר ומרחוק — לא מתאים למי שעובד ביום, וקשה יותר להתמיד בלי כיתה.",
    domains: ["cyber", "networks"],
    status: "active",
    notes: "טבלת שירות התעסוקה מציגה פתח תקווה היברידי ו-10.6; אתר ITQ מציג אונליין ו-21.6. לפי הכלל — אתר הגוף גובר.",
    verified: "2026-12-09 — אין מחזור חדש מפורסם; הרשימה הרשמית לא עודכנה מאמצע 2026",
  },
  {
    id: "infinity-devops",
    name: "DevOps Pro",
    institutionId: "infinity-labs",
    programId: "taasuka-innovation",
    link: "https://infinitylabs.co.il/training-programs/devops/",
    city: "חיפה",
    address: "נחום חת 5, חיפה · פארק מת״ם (או סניף רמת גן)",
    cycleNote: "מועד המחזור הבא לא פורסם — מגישים מועמדות בטופס בדף המסלול, ותהליך הקבלה כולל מבחנים וראיון",
    what: "מסלול DevOps וענן ללא עלות ובלי חובת תואר — אבל רק למי שכבר יש לו רקע טכנולוגי.",
    who: "רקע טכנולוגי וניסיון קודם בכתיבת קוד, IT, סיסטם, רשתות או ענן. תואר — לא חובה",
    cost: "ללא עלות למתקבלים",
    format: "22 שבועות · א׳–ה׳ 8:30–18:30 · חיפה (מת״ם) או רמת גן",
    catch: "יום מלא חמישה ימים בשבוע — לדברי Infinity עצמה, ברוב המקרים אי אפשר לעבוד במקביל. ולא מתאים למי שמתחיל/ה מאפס: בלי רקע בקוד או בתשתיות לא מתקבלים.",
    domains: ["code"],
    status: "active",
    notes: "21.12.2026: אומת מדף המסלול (תנאים, מתכונת, עלות) ומדף הוובינר — 'קריירה בצפון', Infinity + דיפנסטק חיפה + שירות התעסוקה, 24.12.26 19:00 בזום (go.ilrd.co.il/taasukaDTL). בטופס המועמדות יש שאלת נכונות לסיווג ביטחוני (התעשיות הביטחוניות בצפון). ⚠️ 'השתלבות במשרה' ו'אחוזי השמה גבוהים' — בלי מספר ובלי הגדרה, לא מוצגים. הערת הבטחת ההכנסה (22 שבועות < חצי שנה) מ-12.8, מאתר שירות התעסוקה — לא נבדקה שוב. 📞 נוסח ההתחייבות התעסוקתית עדיין לא אומת.",
    verified: "2026-12-21 — infinitylabs.co.il/training-programs/devops + דף הוובינר",
  },
  {
    id: "hackeru-miluim-it",
    name: "נבחרת המילואים — ניהול רשתות IT",
    employerAtEnd: "נס טכנולוגיות · OMC · מלם תים",
    institutionId: "elevation",
    programId: "hackeru-miluim",
    link: "https://bit.ly/4q3EJWT",
    what: "הכשרה לתפקידי ניהול רשתות IT, עם חיבור ישיר לנס טכנולוגיות, OMC ומלם תים.",
    who: "משרתי ומשרתות מילואים",
    cost: "500 ₪, מסובסד",
    format: "חודשיים וחצי · לימודי בוקר",
    catch: "לימודי בוקר, ומספר המקומות מוגבל.",
    domains: ["networks"],
    status: "active",
    notes: "⚠️ הגיע מפרסום שיווקי ולא אומת מול HackerU. שווה לבדוק אם לתוכנית החירום של הג׳וינט יש מסלולים נוספים. · 9.12: לא הרשמה שוטפת — היה מחזור 4.10.26 (עבר). בדף: הג׳וינט + Ness/Malam/OMC, 500 ₪, מילואים 30+ יום, אשכול 0–6",
    startsAt: "2026-10-04",
    verified: "2026-12-09 — סריקת 5 סוכנים, דף הקורס",
  },

  // ── קורסי האגף לחיילים משוחררים ──────────────────────────────────────────
  // אומתו 13.8.2026 ישירות מאתר האגף. **המודל זהה בכולם:** רוב שכר הלימוד
  // ממומן, נשארת השתתפות עצמית קטנה שאפשר לשלם מהפיקדון האישי — כלומר
  // בפועל **בלי הוצאה מהכיס.** זכאות: משוחררים עד 5 שנים, בודדים
  // ומילואימניקים פעילים עד 10 שנים.
  {
    id: "mod-mission-ai",
    name: "Mission AI — בניית מערכות AI ואוטומציה",
    institutionId: "elevation", // המכשירים: Elevation והאקדמית כנרת
    programId: "mod-hitech",
    link: "https://www.hachvana.mod.gov.il/MainEducation/HighTech/Pages/ai-course1.aspx",
    startsAt: "2026-10-25",
    online: true,
    what: "בונים וצוותים סוכני AI וכלי אוטומציה. אונליין ובערב — אחד הבודדים שמתאים למי שעובד ביום.",
    who: "משוחררים עד 5 שנים · בודדים ומילואימניקים פעילים עד 10 שנים. אין צורך בידע מוקדם בתכנות",
    cost: "980 ₪ השתתפות עצמית — ניתן לממן מהפיקדון",
    format: "כ-4 חודשים · אונליין בזום · ראשון ורביעי 17:00–20:00",
    catch: "פתיחת הקורס מותנית במספר מינימלי של נרשמים.",
    domains: ["ai", "code"],
    status: "hidden",
    verified: "2026-12-09 — hachvana.mod.gov.il",
  },
  {
    id: "mod-itq-cyber",
    name: "אבטחת מידע וסייבר — ITQ",
    institutionId: "itq",
    programId: "mod-hitech",
    link: "https://www.hachvana.mod.gov.il/MainEducation/HighTech/Pages/cybersecuritycourse.aspx",
    startsAt: "2027-02-23",
    what: "הכשרה לתפקידי אנליסט אבטחת מידע וסייבר.",
    who: "משוחררים עד 5 שנים · בודדים ומילואימניקים פעילים עד 10 שנים",
    cost: "1,000 ₪ השתתפות עצמית — ניתן לממן מהפיקדון. **מענק התמדה 5,000 ₪ לאוכלוסיות מיוחדות**",
    format: "כ-3.5 חודשים",
    domains: ["cyber"],
    status: "active",
    notes: "מענק ההתמדה גדול פי חמישה מההשתתפות העצמית — כלומר הקורס יכול לצאת ברווח. · 9.12: פתיחה 23.2.2027 מותנית במינימום נרשמים",
    verified: "2026-12-09 — סריקת 5 סוכנים, דף הקורס",
  },
  /* ── לוחמים להייטק (עתידים) — עודכן 14.12.2026 מהאתר; קישור השותפים של טק-קריירה ── */
  {
    id: "lohamim-cornelius-cyber-ccna",
    name: "מיישם הגנת סייבר + הסמכת CCNA — לוחמים להייטק",
    institutionId: "cornelius",
    programId: "lohamim-hitech",
    link: "https://atidim.org/program/lohamim/cyber_security/",
    city: "ראשון לציון",
    what: "הכשרת מיישם/ת הגנת סייבר עם הסמכת CCNA של סיסקו, במסגרת לוחמים להייטק — עם ליווי אישי, מלגת קיום לזכאים והשמה.",
    who: "לוחמים/ות עד 5 שנים מהשחרור (10 במילואים פעיל) · בגרות מלאה או 12 שנות לימוד עם 3 יח׳ מתמטיקה ו-3 יח׳ אנגלית",
    cost: "1,180 ₪ לאחר סבסוד (500 ₪ הכשרה + 680 ₪ הסמכת CCNA) — ניתן לשלם מהפיקדון. מלגת קיום לכל משתתף/ת למשך הקורס (סכום לא פורסם)",
    format: "4.5 חודשים · 4 ימי למידה בשבוע, פרונטלי",
    catch: "לימודי יום ארבעה ימים בשבוע. מיון: מבחן התאמה ואז ראיון אישי. לוחמים/ות בלבד.",
    domains: ["cyber", "networks"],
    status: "active",
    cycleNote: "פתיחה: פברואר 2027 (יום מדויק ודדליין להרשמה לא פורסמו) — ההרשמה דרך הטופס באתר עתידים",
    notes: "14.12.2026: מדף המסלול. שונה מ-mod-cornelius-cyber (האגף) — שם 1,000 ₪ בלי CCNA, מסלול אחר באותה מכללה.",
    verified: "2026-12-14 — atidim.org/program/lohamim/cyber_security",
  },
  {
    id: "lohamim-cyberpro-netsec-cloud",
    name: "Network Security & Cloud — לוחמים להייטק עם גב מערכות",
    institutionId: "cyberpro",
    programId: "lohamim-hitech",
    link: "https://atidim.org/program/lohamim/network_security_cloud/",
    city: "חיפה",
    what: "520 שעות אקדמיות: Routing, Switching ואבטחת רשתות ארגוניות, Linux, AWS, Docker ו-Kubernetes — עם מעסיק בקצה (גב מערכות).",
    who: "לוחמים/ות עד 5 שנים מהשחרור (10 במילואים פעיל) · אוריינטציה טכנולוגית ואנגלית ברמה גבוהה",
    cost: "5,000 ₪ לאחר סבסוד — ניתן לשלם מהפיקדון. מלגת קיום לזכאים (סכום לא פורסם)",
    format: "3.5 חודשים · 5 ימי למידה בשבוע, פרונטלי · חיפה / עכו",
    catch: "לימודי יום מלאים. מיון ארוך: מבחן בית, ראיון אישי, ראיון טלפוני בגב מערכות, ראיון פרונטלי בחברה הביטחונית — והקבלה מותנית בסיווג ביטחוני.",
    domains: ["networks", "cyber"],
    status: "active",
    cycleNote: "פתיחה: דצמבר 2026 (יום מדויק לא פורסם — ייתכן שהמחזור כבר התחיל; לבדוק באתר לפני שמפנים)",
    notes: "14.12.2026: מדף המסלול. ⚠️ 'דצמבר 2026' = החודש הנוכחי — אם המחזור נסגר, לעדכן cycleNote.",
    verified: "2026-12-14 — atidim.org/program/lohamim/network_security_cloud",
  },
  {
    id: "lohamim-habetzefer-marketing",
    name: "פרסום ושיווק דיגיטלי — לוחמים להייטק (הבצפר)",
    institutionId: "habetzefer",
    programId: "lohamim-hitech",
    link: "https://atidim.org/program/lohamim/?utm_source=partners&utm_medium=referral&utm_campaign=tech_career",
    city: "תל אביב-יפו",
    what: "הכשרה בפרסום ושיווק דיגיטלי בבית הספר \"הבצפר\", במסגרת לוחמים להייטק — סבסוד עד 80%, ליווי והשמה.",
    who: "לוחמים/ות עד 5 שנים מהשחרור (10 במילואים פעיל)",
    cost: "לא פורסם בדף הראשי — לפי התוכנית: עד 80% סבסוד, היתרה מהפיקדון",
    format: "חודשיים · תל אביב",
    catch: "דף המסלול לא נקרא — מתכונת, עלות ותנאי מיון לא אומתו. לשאול את הרכז/ת לפני שמפנים.",
    domains: ["marketing"],
    status: "active",
    cycleNote: "פתיחה: דצמבר 2026 (יום מדויק לא פורסם — ייתכן שהמחזור כבר התחיל)",
    notes: "14.12.2026: מהדף הראשי של לוחמים להייטק בלבד. 📞 לקרוא את דף המסלול ולהשלים.",
    verified: "2026-12-14 — atidim.org/program/lohamim (הדף הראשי)",
  },
  {
    id: "mod-cornelius-cyber",
    name: "מיישם הגנת סייבר — קרנליוס",
    institutionId: "cornelius",
    programId: "mod-hitech",
    link: "https://www.hachvana.mod.gov.il/MainEducation/HighTech/Pages/cyber-security-implementation-course.aspx",
    startsAt: "2027-01-24",
    what: "הכשרה מעשית למיישם הגנת סייבר.",
    who: "משוחררים עד 5 שנים · בודדים ומילואימניקים פעילים עד 10 שנים",
    cost: "1,000 ₪ השתתפות עצמית — ניתן לממן מהפיקדון. מענק התמדה 5,000 ₪ לאוכלוסיות מיוחדות",
    format: "כ-4 חודשים · בוקר, ארבעה ימים בשבוע 09:00–16:00",
    catch: "לימודי בוקר ארבעה ימים בשבוע — לא מתאים למי שעובד.",
    domains: ["cyber"],
    status: "active",
    verified: "2026-12-09 — סריקת 5 סוכנים, דף הקורס",
  },
  {
    id: "mod-analiza-data",
    name: "Data Science — אנליזה",
    institutionId: "analiza",
    programId: "mod-hitech",
    link: "https://www.hachvana.mod.gov.il/MainEducation/ProfessionalTraining/Pages/data-SCIENCE-course.aspx",
    startsAt: "2027-01-03",
    what: "מדעי הנתונים — הכשרה מלאה במימון האגף.",
    who: "משוחררים עד 5 שנים · בודדים ומילואימניקים פעילים עד 10 שנים",
    cost: "1,000 ₪ השתתפות עצמית, ופחות ללוחמים ולבודדים — ניתן לממן מהפיקדון",
    format: "כ-3 חודשים · ארבעה ימים בשבוע 09:30–15:00",
    catch: "שעות בוקר — לא מתאים למי שעובד ביום.",
    domains: ["data"],
    status: "active",
    verified: "2026-12-09 — סריקת 5 סוכנים, דף הקורס",
  },
  {
    id: "mod-netivei-devops",
    name: "DevOps — בנתיבי אודי",
    institutionId: "netivei-udi",
    programId: "mod-hitech",
    link: "https://www.hachvana.mod.gov.il/MainEducation/HighTech/Pages/netiveiudi.aspx",
    startsAt: "2026-11-01",
    city: "באר שבע",
    address: "דרך המשחררים 7, באר שבע", // אומת 19.8 מדף הנחיתה
    what: "הכשרת DevOps מלאה, בהפעלת עמותה.",
    who: "משוחררים עד 5 שנים · בודדים ומילואימניקים פעילים עד 10 שנים",
    cost: "2,000 ₪ השתתפות עצמית · ללוחמים ולבודדים 1,000 ₪ — ניתן לממן מהפיקדון",
    format: "כ-4.5 חודשים",
    domains: ["code", "networks"],
    status: "hidden",
    verified: "2026-12-09 — hachvana.mod.gov.il",
  },
  {
    id: "mod-ai-implementation",
    name: "הטמעת מערכות AI",
    institutionId: "cornelius", // אומת 19.8: דף הנחיתה נוקב במכללת קרנליוס, ראשל״צ
    programId: "mod-hitech",
    link: "https://www.hachvana.mod.gov.il/MainEducation/HighTech/Pages/ai-course.aspx",
    startsAt: "2027-03-28",
    city: "ראשון לציון",
    address: "יוסף לישנסקי 27, ראשון לציון", // אומת 19.8 מדף הנחיתה
    what: "הטמעת מערכות בינה מלאכותית בארגונים.",
    who: "משוחררים עד 5 שנים · בודדים ומילואימניקים פעילים עד 10 שנים",
    cost: "1,500 ₪ השתתפות עצמית, ופחות ללוחמים ולבודדים — ניתן לממן מהפיקדון",
    format: "כשלושה חודשים וחצי",
    domains: ["ai"],
    status: "active",
    notes: "📞 לאמת מי מפעיל את הקורס בפועל — האגף לא מציין מכללה. · 9.12: פתיחה 28.3.2027 מותנית במינימום נרשמים",
    verified: "2026-12-09 — סריקת 5 סוכנים, דף הקורס",
  },
  {
    id: "mod-itq-devnet",
    name: "DEVNET — מומחה תשתיות CISCO · ITQ",
    institutionId: "itq",
    programId: "mod-hitech",
    link: "https://www.hachvana.mod.gov.il/MainEducation/HighTech/Pages/DEVNET-course.aspx",
    startsAt: "2027-01-04",
    what: "מומחה תשתיות CISCO — וכולל מימון של שלוש הסמכות בינלאומיות, בהן CCNA.",
    who: "משוחררים עד 5 שנים · בודדים ומילואימניקים פעילים עד 10 שנים",
    cost: "2,000 ₪ השתתפות עצמית · לאוכלוסיות מיוחדות 1,400 ₪ — ניתן לממן מהפיקדון",
    format: "כ-4.5 חודשים",
    catch: "שלוש הסמכות CISCO בינלאומיות נשארות איתך גם אם לא תמצא עבודה מיד — זה נכס בפני עצמו.",
    domains: ["networks", "cyber"],
    status: "active",
    verified: "2026-12-09 — סריקת 5 סוכנים, דף הקורס",
  },
  {
    id: "mod-netivei-cyber",
    name: "סייבר — בנתיבי אודי",
    institutionId: "netivei-udi",
    programId: "mod-hitech",
    link: "https://www.hachvana.mod.gov.il/MainEducation/HighTech/Pages/netiveiudi.aspx",
    cycleNote: "לא אומת — לברר מול העמותה",
    what: "מקורות משניים מייחסים לעמותה גם הכשרת סייבר, לצד ה-DevOps.",
    who: "חיילים משוחררים — בחלק מהמסלולים חינם לגמרי לתושבי העוטף, הדרום והצפון",
    cost: "לא אומת",
    domains: ["cyber"],
    status: "hidden",
    notes: "🔴 מוסתר עד אימות: הכתבה שמצאנו מערבבת בין ׳Cyber Research Experts׳ של Infinity Labs לבין קורסי העמותה, ואי אפשר לדעת מה של מי. 📞 שיחה אחת לעמותה סוגרת את זה — וגם את שאלת החינם לעוטף.",
    verified: "2026-08-13",
  },
  {
    id: "biu-qa-ai",
    name: "בודק/ת תוכנה QA + כלי AI — בר-אילן",
    institutionId: "bar-ilan",
    link: "https://hitech-school.biu.ac.il/course/certified-qa-course",
    startsAt: "2027-01-27",
    city: "רמת גן",
    what: "קורס QA של בית הספר להייטק וסייבר של בר-אילן — ״נקודת פתיחה מצוינת לקריירה בהייטק, ללא ניסיון קודם״, עם תעודה אוניברסיטאית.",
    who: "בלי דרישת תואר או ניסיון",
    cost: "לא פורסם — 077-8040865",
    format: "200 שעות אקדמיות · כ-6 חודשים",
    catch: "המחיר לא שקוף באתר — לברר טלפונית לפני שמפנים.",
    domains: ["qa"],
    status: "active",
    notes: "📞 לאמת מחיר. נמצא במחקר 20.8.2026 — לחיילים משוחררים יש שם דף ייעודי עם מימון מהפיקדון.",
    verified: "2026-12-09 — סריקת 5 סוכנים, דף הקורס",
  },
  {
    id: "biu-cyber-cloud",
    name: "סייבר וארכיטקט ענן AWS — בר-אילן",
    institutionId: "bar-ilan",
    link: "https://hitech-school.biu.ac.il/course/cyber-course",
    startsAt: "2026-12-29",
    city: "רמת גן",
    what: "מסלול כפול — הגנת סייבר וענן AWS — עם שתי תעודות בסיום. היברידי.",
    who: "לא צוינה דרישת תואר",
    cost: "לא פורסם — 077-8040865. לחיילים משוחררים: מימון מהפיקדון",
    format: "400 שעות · כ-10 חודשים · היברידי",
    catch: "ארוך יחסית — 10 חודשים. המחיר לא שקוף.",
    domains: ["cyber", "networks"],
    status: "active",
    notes: "📞 לאמת מחיר ותנאי קבלה מדויקים.",
    verified: "2026-12-09 — סריקת 5 סוכנים, דף הקורס",
  },
  {
    id: "biu-ccna",
    name: "רשתות Cisco CCNA — בר-אילן",
    institutionId: "bar-ilan",
    link: "https://hitech-school.biu.ac.il/course/ccna-course",
    startsAt: "2027-02-24",
    city: "רמת גן",
    what: "הסמכת CCNA — כרטיס הכניסה הקלאסי לעולם הרשתות — בקורס קצר יחסית של בר-אילן.",
    who: "בלי דרישת רקע אקדמי",
    cost: "לא פורסם — 077-8040865",
    format: "85 שעות · כ-4 חודשים",
    catch: "הסמכה היא צעד ראשון — משרה ראשונה דורשת לרוב גם ניסיון מעבדה ביתי.",
    domains: ["networks"],
    status: "active",
    notes: "📞 לאמת מחיר.",
    verified: "2026-12-09 — סריקת 5 סוכנים, דף הקורס",
  },
  {
    id: "biu-data-ai",
    name: "Data Science ו-Agentic AI — בר-אילן",
    institutionId: "bar-ilan",
    link: "https://hitech-school.biu.ac.il/course/data-science-course",
    startsAt: "2026-12-13",
    city: "רמת גן",
    what: "מסלול דאטה עם דגש על סוכני AI — התחום החם של השנה — בתעודת בר-אילן.",
    who: "תנאי קבלה לא פורסמו",
    cost: "לא פורסם — 077-8040865",
    format: "270 שעות · כ-7 חודשים",
    catch: "⚠️ מיועד לבוגרי תואר במדעים מדויקים או הנדסה (דף הקורס, 9.12) — לא לחסרי תואר.",
    domains: ["data", "ai"],
    status: "active",
    notes: "📞 לאמת מחיר ותנאי קבלה.",
    verified: "2026-12-09 — סריקת 5 סוכנים, דף הקורס",
  },
  {
    id: "technion-qa",
    name: "QA — בודקי תוכנה · לימודי המשך הטכניון",
    institutionId: "technion",
    link: "https://cont-edu.technion.ac.il/programs/מחשבים-והייטק/בודקי-תוכנה-tcqa/",
    what: "תעודת טכניון בלי דרישת תואר — בגרות מלאה בלבד + ראיון. אולי ההכשרה היוקרתית-נגישה ביותר שמצאנו.",
    who: "בגרות מלאה — בלי תואר ובלי ניסיון",
    cost: "לא פורסם — 073-3785050. מלגת 1,000 ₪ במסלול הבוקר",
    format: "ערב: כ-5 חודשים (ב׳+ה׳ 17:30–21:30) · בוקר: 3–4 חודשים",
    catch: "אין מחזור מפורסם באתר — המועד נקבע מול מרכז המידע.",
    domains: ["qa"],
    status: "active",
    notes: "📞 לאמת מחיר ומועד מחזור. נמצא במחקר 20.8.2026 — קיימים שם גם מיישמי סייבר ו-AI Full Stack בלי רקע.",
    startsAt: "2026-11-09",
    cycleNote: "מתכונת הערב 9.11.26 כבר התחילה; למתכונת הבוקר אין תאריך — נקבע מול מרכז המידע",
    verified: "2026-12-09 — סריקת 5 סוכנים, דף הקורס",
  },
  {
    id: "grtech-qa",
    name: "QA ואוטומציה — Google & Reichman Tech School",
    institutionId: "google-runi",
    link: "https://www.graitechschool.co.il/",
    what: "המסלול שהוקם במוצהר לפתוח את ההייטק לאוכלוסיות מגוונות: קבלה לפי פוטנציאל, בלי תואר, עם מלגות של 60–94% והשמה מובנית.",
    who: "18+, בסיס במתמטיקה/עברית/אנגלית — בלי ניסיון",
    cost: "מחיר מלא 44,150 ₪ — מלגות 60–94% לאוכלוסיות בתת-ייצוג (במחזור שדרות זכאי עוטף שילמו 2,650 ₪)",
    format: "6 חודשים · היברידי · מיון: שאלון, משימה, מבחן וראיון",
    catch: "המלגה תלויה בזכאות — בלי מלגה זה יקר מאוד. מועד המחזור הבא לא פורסם.",
    domains: ["qa"],
    status: "active",
    notes: "📞 לאמת מועד מחזור וזכאות מלגה לקהל שלנו. יש שם גם סייבר אנליסט ודאטה אנליסט.",
    cycleNote: "QA לא מופיע ברשימת התוכניות הפתוחות לרישום (9.12; פתוחים: AI Marketing, Product, HealthTech Data, דאטה אנליסט) — לשאול מתי המחזור הבא",
    verified: "2026-12-09 — צילום מסך של נתי, graitechschool.co.il",
  },
  {
    id: "mod-naya-data",
    name: "Data & AI Analytics — נאיה",
    institutionId: "naya",
    programId: "mod-hitech",
    link: "https://www.hachvana.mod.gov.il/MainEducation/HighTech/Pages/Data-%26-AI-Analytics-Course.aspx",
    startsAt: "2026-12-27",
    city: "הרצליה",
    what: "אנליטיקת דאטה ו-AI במימון האגף לחיילים משוחררים — 300 שעות, שלושה ימים בשבוע.",
    who: "משוחררים עד 5 שנים · בודדים ומילואים פעילים עד 10",
    cost: "1,000 ₪ מהפיקדון · לאוכלוסייה ייחודית 500 ₪",
    format: "3 ימים בשבוע 9:00–15:30 · 300 שעות",
    catch: "מבחן מיון וראיון. ההרשמה עד יום הפתיחה על בסיס מקום פנוי.",
    domains: ["data"],
    status: "active",
    notes: "נוסף 9.12.2026 מסריקת האגף.",
    verified: "2026-12-09 — hachvana.mod.gov.il",
  },
  {
    id: "mod-hackeru-ux",
    name: "קריאייטיב UX/UI — HackerU",
    institutionId: "hackeru",
    programId: "mod-hitech",
    link: "https://www.hachvana.mod.gov.il/MainEducation/ProfessionalTraining/Pages/uxui-course1.aspx",
    startsAt: "2027-01-10",
    city: "רמת גן",
    what: "קורס UX/UI במימון האגף — ״אין צורך ברקע קודם״. הקורס המסובסד היחיד ב-UX שמצאנו.",
    who: "משוחררים עד 5 שנים · בודדים ומילואים פעילים עד 10",
    cost: "1,700 ₪ מהפיקדון · לאוכלוסיות ייחודיות 1,000 ₪ · מענק התמדה 5,000 ₪ בסיום עם נוכחות מלאה",
    format: "כ-4 חודשים, א׳–ד׳ 09:00–15:00 · בוקר",
    catch: "לימודי בוקר — קשה לשלב עם עבודה. תרגיל מעשי בקבלה. אין טענת השמה בדף.",
    domains: ["ux"],
    status: "active",
    notes: "נוסף 9.12.2026 מסריקת האגף.",
    verified: "2026-12-09 — hachvana.mod.gov.il",
  },
  {
    id: "mod-newmedia-ppc",
    name: "ניהול קמפיינים ממומנים PPC + AI — ניו-מדיה",
    institutionId: "new-media",
    programId: "mod-hitech",
    link: "https://www.hachvana.mod.gov.il/MainEducation/HighTech/Pages/ppc-course.aspx",
    startsAt: "2027-01-03",
    city: "פתח תקווה",
    what: "ניהול קמפיינים ממומנים (PPC) עם כלי AI, במימון האגף — 140 שעות בחודש אינטנסיבי.",
    who: "משוחררים עד 5 שנים · בודדים ומילואים פעילים עד 10",
    cost: "500 ₪ מהפיקדון · לוחמים ובודדים 250 ₪",
    format: "כחודש: א׳ ב׳ ד׳ 09:00–16:00, ה׳ בזום",
    catch: "פתיחה מותנית במינימום נרשמים. רקע בסיסי בסושיאל ואנגלית בסיסית. אין טענת השמה.",
    domains: ["marketing"],
    status: "active",
    notes: "נוסף 9.12.2026 מסריקת האגף.",
    verified: "2026-12-09 — hachvana.mod.gov.il",
  },
  {
    id: "mod-rehovot-social",
    name: "ניהול ושיווק מדיה חברתית — רחובות",
    institutionId: "rehovot-ext",
    programId: "mod-hitech",
    link: "https://www.hachvana.mod.gov.il/MainEducation/ProfessionalTraining/Pages/digital-marketing-content-writing-course.aspx",
    startsAt: "2027-01-12",
    city: "רחובות",
    what: "שיווק ברשתות חברתיות וכתיבת תוכן, במימון האגף — קורס ערב עם תעודת גמר ממשלתית. המסלול הכי נגיש בשיווק למי שעובד/ת ביום.",
    who: "משוחררים עד 5 שנים · בודדים ומילואים פעילים עד 10",
    cost: "400 ₪ מהפיקדון · לוחמים ובודדים 200 ₪",
    format: "124 שעות, כ-4 חודשים · א׳+ג׳ 17:00–21:00 · ערב",
    catch: "⚠️ סגירת הרשמה: האגף ״עד יום הפתיחה״, הספק 7.1.2027 — ללכת לפי המוקדם. אין טענת השמה.",
    domains: ["marketing"],
    status: "active",
    notes: "נוסף 9.12.2026 מסריקת האגף. ⚠️ האגף: ראיון קבלה; הספק: ״ללא תנאי קבלה״.",
    verified: "2026-12-09 — hachvana.mod.gov.il",
  },
  {
    id: "biu-marketing-ai",
    name: "שיווק דיגיטלי + AI — בר-אילן",
    institutionId: "bar-ilan",
    link: "https://hitech-school.biu.ac.il/course/digital-marketing-course",
    startsAt: "2027-01-20",
    city: "רמת גן",
    what: "שיווק דיגיטלי עם כלי AI בבית הספר להייטק של בר-אילן — 200 שעות אקדמיות, ערב, עם תעודה אוניברסיטאית.",
    who: "״מחפשי שינוי תעסוקתי״ — בלי דרישת תואר",
    cost: "לא פורסם — לברר. מימון מהפיקדון ״בכפוף לאישור, לברר לכל קורס״",
    format: "כ-6 חודשים · א׳ זום, ד׳ קמפוס+זום · ערב",
    catch: "המחיר לא שקוף באתר — לברר טלפונית לפני שמפנים.",
    domains: ["marketing"],
    status: "active",
    notes: "נוסף 9.12.2026. 📞 לאמת מחיר.",
    verified: "2026-12-09 — hitech-school.biu.ac.il",
  },
  {
    id: "technion-cyber",
    name: "מיישמי סייבר ואבטחת מידע — לימודי המשך הטכניון",
    institutionId: "technion",
    link: "https://cont-edu.technion.ac.il/programs/מחשבים-והייטק/מיישמי-סייבר-ואבטחת-מידע/",
    startsAt: "2027-03-14",
    online: true,
    what: "מיישמי סייבר בלימודי ההמשך של הטכניון — 500 שעות בערב, בזום, ״בלי רקע קודם״.",
    who: "בלי רקע קודם · מבחן טכנולוגי אונליין, ראיון, אנגלית טובה",
    cost: "לא פורסם — לברר",
    format: "כשנה וחודשיים · ערב · זום + כמה מפגשים בחיפה ובשרונה ת״א",
    catch: "ארוך — יותר משנה. המחיר לא פורסם.",
    domains: ["cyber"],
    status: "active",
    notes: "נוסף 9.12.2026. 📞 לאמת מחיר.",
    verified: "2026-12-09 — cont-edu.technion.ac.il",
  },
  {
    id: "jb-python-fullstack",
    name: "Full Stack Python — ג׳ון ברייס",
    institutionId: "john-bryce",
    link: "https://www.johnbryce.co.il/catalog/hi-tech-courses/python-full-stack-development-new/",
    city: "תל אביב",
    online: true,
    what: "קורס פיתוח Full Stack בפייתון של ג׳ון ברייס — 555 שעות אקדמיות, לחסרי רקע. מסלול ערב פעמיים בשבוע 17:30–21:30, או ג׳ בערב + ו׳ בבוקר.",
    who: "״חסרי רקע״ · ראיון קבלה · בלי תואר ובלי פסיכומטרי",
    cost: "לא פורסם — רק בשיחה. מאושר למימון מהפיקדון; שוברי משרד העבודה עד 85%; עד 60 תשלומים",
    format: "555 ש״א · ערב ×2 בשבוע · היברידי",
    catch: "בתשלום, והמחיר לא שקוף באתר. מועד המחזור לא מפורסם (״ההרשמה בעיצומה״). הקורס המבני היחיד בפיתוח לערב בלי תואר — אבל לא מסובסד.",
    domains: ["code"],
    status: "active",
    notes: "נוסף 9.12.2026 (אישור נתי): מחיר ומועד — לברר בטלפון. סריקת 20 ספקים: אין קורס פיתוח מסובסד לקהל שאינו משוחרר.",
    verified: "2026-12-09 — johnbryce.co.il",
  },
  {
    id: "technion-fullstack",
    name: "AI Full Stack Engineer — לימודי המשך הטכניון (שרונה)",
    institutionId: "technion",
    link: "https://cont-edu.technion.ac.il/programs/מחשבים-והייטק/פיתוח-אתרי-אינטרנט/",
    city: "תל אביב",
    what: "פיתוח Full Stack עם AI בלימודי ההמשך של הטכניון, קמפוס שרונה — ~320 שעות, ערב א׳+ד׳ 17:30–21:30, ״חסרי רקע״.",
    who: "חסרי רקע · ראיון קבלה · אנגלית טכנית ברמה טובה · בלי תואר",
    cost: "לא פורסם — 073-3785050. בלי סבסוד",
    format: "~9 חודשים · ערב א׳+ד׳ · שרונה ת״א (יש גם בוקר בחיפה)",
    catch: "שני המועדים של 2026 (חיפה 22.10, שרונה 11.11) עברו ואין מועד ל-2027 — לשאול בטלפון לפני שמפנים.",
    domains: ["code"],
    status: "active",
    notes: "נוסף 9.12.2026 (אישור נתי). 📞 מועד 2027 ומחיר.",
    verified: "2026-12-09 — cont-edu.technion.ac.il",
  },
  {
    id: "di-fullstack",
    name: "Full Stack & AI Bootcamp — Developers Institute (באנגלית)",
    institutionId: "developers-institute",
    link: "https://www.developers.institute/full-stack-web-development-bootcamp-javascript-python/",
    startsAt: "2027-01-03",
    city: "רמת גן",
    online: true,
    what: "בוטקאמפ Full Stack (JavaScript + Python) — מסלול חלקי של 28 שבועות בערב א׳/ג׳/ה׳ 18:00–21:00, או מלא 12 שבועות. ״לא צריך תואר״. ⚠️ הלימוד באנגלית.",
    who: "בלי תואר · הכנה אונליין + מבחן קצר (לא מבחן קוד) · הלימוד כולו באנגלית",
    cost: "לא פורסם (שיחה). שובר משרד העבודה 6,000–15,000 ₪ (מציינים במפורש יוצאי אתיופיה); פיקדון; הלוואת אוגן",
    format: "28 שבועות ערב ×3 · או 12 שבועות מלא · ר״ג / אונליין",
    catch: "הלימוד באנגלית — חסם אמיתי לרוב הקהל. ההרשמה עד 27.12.2026. ״75% מהבוגרים מצאו עבודה תוך 6 חודשים״ — טענת הספק.",
    domains: ["code"],
    status: "active",
    notes: "נוסף 9.12.2026 (אישור נתי) כ״חלופה באנגלית״.",
    verified: "2026-12-09 — developers.institute",
  },
  {
    id: "techcareer-qa",
    name: "QA בשילוב AI — טק-קריירה (אנליזה + משרד העבודה)",
    institutionId: "tech-career",
    link: "https://tech-career.org/items/qa-automation-bootcamp-lod",
    startsAt: "2026-12-30",
    city: "לוד",
    online: true,
    what: "בוטקאמפ QA עם כלי AI של טק-קריירה, בשיתוף מכללת אנליזה ומיזם משרד העבודה. ״גם בלי רקע טכנולוגי״. מפגש פתיחה 27.12, תחילת לימודים 30.12.",
    who: "בלי רקע · מתמטיקה 3 יח״ל · אנגלית ברמת קריאה · זמינות של כחצי משרה",
    cost: "לא פורסם — לברר",
    format: "ערב א׳+ד׳ · לוד / זום",
    catch: "המחיר לא פורסם. ״לא מכירים דרך להבטיח מציאת משרה״ (שאלות נפוצות באתר) — ליווי אישי, לא הבטחת השמה.",
    domains: ["qa"],
    status: "active",
    notes: "נוסף 9.12.2026 (אישור נתי). 📞 מחיר. הקורס של העמותה עצמה.",
    verified: "2026-12-09 — tech-career.org",
  },
  {
    id: "grtech-marketing",
    name: "AI Marketing Pro — Google & Reichman Tech School",
    institutionId: "google-runi",
    link: "https://www.graitechschool.co.il/",
    startsAt: "2026-12-22",
    city: "הרצליה",
    online: true,
    what: "קורס שיווק עם AI בבית הספר להייטק ו-AI של גוגל ורייכמן — מודל משולב: לימודים פרונטליים ושיעורים מקוונים.",
    who: "״הקבלה על בסיס יכולת ולא ציונים, והמימון אינו חסם״ (דף רייכמן) — לאמת בפנייה",
    cost: "לא פורסם. ״מלגות עידוד לאוכלוסיות בתת-ייצוג״",
    format: "משולב · מרכז הארץ",
    catch: "המחיר והמלגה לא פורסמו — לברר לפני שמפנים.",
    domains: ["marketing"],
    status: "active",
    notes: "נוסף 9.12.2026 מצילום מסך של נתי (האתר חוסם בוטים): ״ההרשמה פתוחה, מועד פתיחה 22-12-2026״. 📞 מחיר ומלגה.",
    verified: "2026-12-09 — צילום מסך של נתי, graitechschool.co.il",
  },
  {
    id: "grtech-data",
    name: "דאטה אנליסט — Google & Reichman Tech School",
    institutionId: "google-runi",
    link: "https://www.graitechschool.co.il/",
    startsAt: "2026-12-15",
    city: "הרצליה",
    online: true,
    what: "קורס דאטה אנליסט בבית הספר להייטק ו-AI של גוגל ורייכמן — מודל היברידי.",
    who: "״הקבלה על בסיס יכולת ולא ציונים, והמימון אינו חסם״ (דף רייכמן) — לאמת בפנייה",
    cost: "לא פורסם. ״מלגות עידוד לאוכלוסיות בתת-ייצוג״",
    format: "היברידי",
    catch: "המחיר והמלגה לא פורסמו — לברר לפני שמפנים.",
    domains: ["data"],
    status: "active",
    notes: "נוסף 9.12.2026 מצילום מסך של נתי: ״ההרשמה פתוחה, מועד פתיחה 15-12-2026״. 📞 מחיר ומלגה.",
    verified: "2026-12-09 — צילום מסך של נתי, graitechschool.co.il",
  },
];

// ─── מחזור ───────────────────────────────────────────────────────────────────

function daysBetween(a: Date, b: Date): number {
  return Math.round(
    (new Date(b.getFullYear(), b.getMonth(), b.getDate()).getTime() -
      new Date(a.getFullYear(), a.getMonth(), a.getDate()).getTime()) / 86400000
  );
}

/**
 * המצב נגזר מהתאריך ולא נשמר, כדי שלא יהיה שדה שצריך לזכור לעדכן.
 *
 * `passed` — המחזור התחיל. הקורס יורד מהמועמד **מיד**, בלי חסד: עדיף שלא
 *            יראה אותו מאשר שיגלה שאיחר.
 * `stale`  — יש תאריך עתידי, אבל לא אומת יותר מחצי שנה. מוצג למועמד, ומסומן
 *            לאדמין — כי דף שלא נבדק חצי שנה כבר לא בהכרח נכון.
 */
export function courseState(c: Course, today = new Date()): CourseState {
  if (c.startsAt) {
    const start = new Date(c.startsAt);
    if (daysBetween(today, start) < 0) return "passed";
  }
  if (c.verified && daysBetween(new Date(c.verified), today) > STALE_DAYS) return "stale";
  if (c.startsAt) return "open";
  if (c.cycleNote) return "rolling";
  return "unknown";
}

export const STATE_LABEL: Record<CourseState, string> = {
  open: "מחזור פתוח",
  passed: "המחזור עבר",
  rolling: "הרשמה מתגלגלת",
  unknown: "אין מידע על מחזור",
  stale: "לא אומת מזמן",
};

/** מה שהמועמד רואה. קורס שהמחזור שלו עבר נעלם מעצמו */
/**
 * 9.12 (נתי): קורס שהמחזור שלו עבר **נשאר מוצג**, אחרון ברשימה, עם "המחזור הבא עוד לא
 * פורסם". עד היום הוא נעלם — ומאז אוגוסט אף אחד לא עדכן תאריכים, אז 14 מ-18 הקורסים
 * נעלמו בשקט וסיון ראתה "אין קורסים" בפיתוח תוכנה. נעלם רק מי שסומן hidden.
 */
export function visibleCourses(today = new Date()): Course[] {
  const rank = (c: Course) => (courseState(c, today) === "passed" ? 1 : 0);
  return COURSES.filter(c => c.status !== "hidden").sort((a, b) => rank(a) - rank(b));
}

/** המשפט על המחזור, למשתתף/ת — מצב "עבר" אומר שלא ידוע, לא שאין */
export function cohortNote(c: Course, today = new Date()): string | null {
  const st = courseState(c, today);
  if (st === "passed") return "המחזור שפרסמנו כבר התחיל, והבא עוד לא פורסם — כדאי לשאול את הרכז/ת או בדף הקורס";
  if (st === "unknown") return "אין מחזור מפורסם באתר — המועד נקבע מול מרכז המידע";
  return null;
}

export function coursesFor(institutionId: string, today = new Date()): Course[] {
  return visibleCourses(today).filter(c => c.institutionId === institutionId);
}

/**
 * מה שדורש פעולה מהאדמין. **זה ה"פינג"** — הרשימה הזו נספרת ומוצגת כמונה
 * בלוחות הניהול, כדי שקורס שפג לא יישכח בשקט.
 *
 * התראה אמיתית במייל או בוואטסאפ תדרוש cron בצד שרת; עד אז המונה הוא
 * המנגנון, והוא לפחות לא תלוי בכך שמישהו יזכור לבדוק.
 */
export function coursesNeedingAttention(today = new Date()): { course: Course; state: CourseState }[] {
  return COURSES
    .map(course => ({ course, state: courseState(course, today) }))
    .filter(({ course, state }) =>
      course.status !== "hidden" && (state === "passed" || state === "stale" || state === "unknown"));
}
