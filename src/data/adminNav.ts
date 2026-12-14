/**
 * רשימת מסכי הניהול — מקור אמת יחיד לסיידבר (AdminSidebar), לפס העליון
 * במובייל (AdminTopBar) ולדף הבית של האזור (/admin). קובץ נתונים רגיל
 * ולא "use client", כי /admin/page.tsx הוא Server Component: ייבוא ערך
 * (לא קומפוננטה) מקובץ "use client" נשבר בגבול ה-RSC.
 */
/*
  `owner: true` ⇒ מוצג רק לנתי ולישראל (8.10). האנליטיקות חסומות בשרת
  מאז 5.10, אבל הן נשארו בתפריט — כלומר סיון ראתה כפתור שמחזיר לה 403.
  **תפריט שמציג מה שאי אפשר ללחוץ עליו הוא תפריט שמלמדים להתעלם ממנו.**
*/
export const ADMIN_NAV = [
  { href: "/admin/analytics", icon: "📊", label: "אנליטיקות", owner: true },
  /* דף הבקרה למשרד העבודה (14.12): מספרים בלבד, בלי משתתפים. תפקיד `auditor` רואה **רק** אותו;
     מנהלת ובעלים רואים אותו גם כן (כדי לדעת מה חברת הבקרה רואה) */
  { href: "/admin/audit", icon: "🧾", label: "בקרה — משרד העבודה", audit: true },
  /* "מי צריך אותי היום" הוא שם של לשונית בתוך המסך — שם המסך עצמו (4.11) */
  { href: "/admin/coordinator", icon: "🧭", label: "מסך הרכזים" },
  /* הצ׳טבוט של תיק החפיפה (30.11) — פתוח לכל הרכזים מ-3.12 (נתי, HANDBOOK_BOT_LIVE=1).
     רכז/ת רואה רק "לשאול"; השאלות שנשאלו והעדכונים לבוט — מנהלת ובעלים בלבד (נאכף בשרת) */
  { href: "/admin/handbook", icon: "💬", label: "שאלות על התהליך" },
  { href: "/admin/program", icon: "👥", label: "סגל ושיוך" },
  { href: "/admin/events", icon: "📅", label: "לוח האירועים" },
  { href: "/admin/institutions", icon: "🏛️", label: "מוסדות" },
  { href: "/admin/scholarships", icon: "💰", label: "מלגות ותוכניות" },
  { href: "/admin/courses", icon: "📚", label: "קורסים" },
  { href: "/admin/degrees", icon: "🎓", label: "תארים" },
] as const;
