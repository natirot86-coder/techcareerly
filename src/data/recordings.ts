/**
 * הרצאות מוקלטות — וובינרי החשיפה של אינטק (נתי, 30.11).
 *
 * **מקור אחד:** כל מסך שמציג הקלטה קורא מכאן — דף התחום, מרחב ההמתנה,
 * ספריית ההרצאות בקהילה, ומסך הרכזים (שמתרגם את אירוע הצפייה למשפט).
 * הקלטה חדשה = שורה אחת כאן.
 *
 * הקבצים בדרייב של העמותה (ciscodevnet33@ — "מייל בשימוש העמותה", נתי),
 * פתוחים לכל מי שיש לו קישור, ומוטמעים כנגן של דרייב (`/preview`).
 * ⚠️ שינוי הרשאה בדרייב שובר את הנגן בשקט — לא למחוק ולא לסגור את השיתוף.
 *
 * **הרצאה היא העשרה, לא טעימה:** טעימה היא עשייה, והרצאה היא הקשבה.
 * צפייה לא נספרת בשתי הטעימות שפותחות את פגישה 2.
 * שמות המרצים — רק מה שמופיע בשקופית הפתיחה של ההקלטה (נבדק 30.11).
 * **בלי משך מומצא:** אין לנו את האורך המדויק, ולכן כתוב "הרצאה מלאה" בלבד.
 */
export type Recording = {
  id: string;
  title: string;
  /** מי מדבר/ת — רק כשידוע מהקובץ עצמו, לא מנחשים */
  by?: string;
  /** תאריך הוובינר, לתצוגה */
  date: string;
  /** תחום הטעימה שאליו שייכת ההרצאה. null = על התוכנית עצמה */
  domain: string | null;
  /** מזהה הקובץ בדרייב */
  driveId: string;
  /** מזהה המצגת בדרייב, אם יש */
  slidesId?: string;
  /** משפט אחד: על מה ההרצאה — מכותרת המשנה בשקופית כשיש, אחרת ניסוח זהיר */
  why: string;
};

export const RECORDINGS: Recording[] = [
  {
    id: "intech-intro-15-9",
    title: "מה זה אינטק — וובינר החשיפה לתוכנית",
    date: "15.9",
    domain: null,
    driveId: "1_FqC5Ljvk8Yjs_T_dP3uL65bHos3k0pu",
    why: "היכרות עם התוכנית: למי היא מיועדת ואיך היא עובדת",
  },
  {
    id: "cyber-accenture-1-11",
    title: "סייבר — וובינר עם אקסנצ'ר",
    by: "אשר גנחובסקי, אקסנצ'ר",
    date: "1.11",
    domain: "cyber",
    driveId: "1S56GGQ9RK0HXIdsgDdcyEfIiGGQhh5LM",
    slidesId: "1oacKT7n563e4wAisaCKDiPhEHbVXC4BV",
    why: "״סייבר זה גם בשבילכם״ — איך נכנסים לתחום, גם בלי רקע",
  },
  {
    id: "cyber-graduate-8-11",
    title: "דניאל אלמו — בוגר סייבר",
    by: "דניאל אלמו",
    date: "8.11",
    domain: "cyber",
    driveId: "1i68h2a9LAI7OyE1_F-tZSlhhIEVTKW1y",
    why: "איך זה נראה מבפנים, ממי שעשה את הדרך",
  },
  {
    id: "networks-accenture-15-11",
    title: "רשתות תקשורת — וובינר עם אקסנצ'ר",
    by: "אקסנצ'ר",
    date: "15.11",
    domain: "networks",
    driveId: "1PQ2rgA6kG7FB1GCAKkX4ZWfT2Rq3y9pz",
    slidesId: "1fj2BxT4fELw3Gb6hqqDjC3F7hE-p5Wn8",
    why: "היכרות עם תחום הרשתות והעבודה בו",
  },
  {
    id: "qa-29-11",
    title: "בדיקות תוכנה 101 — וובינר עם אקסנצ'ר",
    by: "לי זכאי, אקסנצ'ר",
    date: "29.11",
    domain: "qa",
    driveId: "1dgEbPHiH_AGFNwW3vm_IN83AIOiqzVrK",
    slidesId: "1eXl3Iu85UQgZMV6kUKtf2q-1QutiaCLA",
    why: "איך מוצאים את הבאג לפני שהלקוח מוצא אותו — ואיך אפשר לעשות את זה",
  },
];

export const recordingsFor = (domain: string | null) => RECORDINGS.filter(r => r.domain === domain);
export const recordingById = (id: string) => RECORDINGS.find(r => r.id === id);
export const driveEmbed = (id: string) => `https://drive.google.com/file/d/${id}/preview`;
export const driveView = (id: string) => `https://drive.google.com/file/d/${id}/view`;
