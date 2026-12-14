"use client";

/**
 * ניווט הצד של אזור הניהול — עד עכשיו כל מסך ניהול היה אי בפני עצמו,
 * עם קישור "← לאפליקציה"/"← למפה" משלו ובלי שום דרך לעבור בין לוחות
 * הניהול עצמם חוץ מהקלדת URL. זו הסיבה שנבנה: מבנה קבוע אחד עם תפריט
 * שמראה תמיד את כל שמונת המסכים ואיפה אתה נמצא ביניהם.
 *
 * לא נוגע בשערי ההזדהות של כל דף (AdminGate או הגרסה המוטבעת) — הם
 * נשארים בדיוק כמו שהיו. הסיידבר הוא רק שכבת ניווט מסביב לתוכן.
 */
import Link from "next/link";
import { useState, useEffect } from "react";
import { usePathname } from "next/navigation";
import { ADMIN_NAV as NAV } from "@/data/adminNav";
import { coordinatorSignOut, getLoginLabel, isOwnerIdentity, isManagerIdentity, isAuditorIdentity } from "@/lib/coordinatorAuth";

const NAVY = "#023e8a";
const HEEBO = { fontFamily: "'Heebo', sans-serif", fontWeight: 900 };

function useActive() {
  const pathname = usePathname();
  return (href: string) => pathname === href || pathname.startsWith(`${href}/`);
}

/** נקרא רק ב-mount, אחרי הידרציה — הזהות יושבת ב-localStorage בלבד */
function useLoginLabel() {
  const [label, setLabel] = useState<string | null>(null);
  /* ברירת מחדל: מסתירים. עדיף לגלות פריט אחרי טעינה מאשר להבהב כפתור אסור */
  const [owner, setOwner] = useState(false);
  const [manager, setManager] = useState(false);
  const [auditor, setAuditor] = useState(false);
  useEffect(() => { setLabel(getLoginLabel()); setOwner(isOwnerIdentity()); setManager(isManagerIdentity()); setAuditor(isAuditorIdentity()); }, []);
  return { label, owner, manager, auditor };
}

/**
 * פריטים שמיועדים לניהול המוצר בלבד מוסתרים מרכזות (8.10); `manager` — גם למנהלת (30.11).
 * `audit` (14.12): גורם בקרה חיצוני רואה **רק** את דף הבקרה; מנהלת ובעלים רואים אותו בנוסף לכל השאר.
 */
const navFor = (owner: boolean, manager = false, auditor = false) => NAV.filter(i => {
  if (auditor) return "audit" in i && i.audit;
  if ("audit" in i && i.audit) return owner || manager;
  return ("owner" in i && i.owner) ? owner : ("manager" in i && i.manager) ? manager : true;
});

/*
 * ניווט מלא (לא router.push) בכוונה: AdminGate יושב ב-layout מעל כל מסכי
 * הניהול ובודק הרשאה פעם אחת ב-mount בלבד. ניווט בצד הלקוח לא ממחזר אותו,
 * ולכן ה"open" היה נשאר דלוק גם אחרי שה-session כבר נמחק. רענון מלא מבטיח
 * ש-AdminGate ייבדק מחדש ויציג את מסך הנעילה.
 */
async function handleSignOut() {
  await coordinatorSignOut();
  window.location.href = "/admin";
}

/** הגרסה לדסקטופ — עמודה קבועה בצד ימין (RTL), תמיד גלויה */
export function AdminSidebar() {
  const isActive = useActive();
  const { label: loginLabel, owner, manager, auditor } = useLoginLabel();
  return (
    <aside
      dir="rtl"
      className="hidden md:flex flex-col shrink-0 w-[230px] h-screen sticky top-0 overflow-y-auto"
      style={{ background: "#fff", borderInlineStart: "1px solid rgba(0,0,0,0.08)" }}
    >
      {/*
        אישור זהות אישי (16.9, עבר לראש הסיידבר לבקשת ישראל) — מקובץ
        עם המותג בראש, לא בתחתית: זה מה שגורם לזהות "מי מחובר" להיראות
        מיד ולא רק אחרי גלילה. אותו מבנה כמו פאנלי ניהול מוכרים —
        שם ארגון/מוצר למעלה, זהות + יציאה ממש מתחתיו.
      */}
      <div className="px-5 pt-6 pb-4" style={{ borderBottom: "1px solid rgba(0,0,0,0.06)" }}>
        <Link href="/admin" className="block">
          <div className="text-[11px] font-bold uppercase tracking-widest" style={{ color: "rgba(0,0,0,0.35)" }}>Techcareerly</div>
          <div className="text-[17px] mt-0.5" style={{ color: NAVY, ...HEEBO }}>אזור ניהול</div>
        </Link>
        {loginLabel && (
          <div className="flex items-center gap-1.5 mt-3 text-[12px] font-bold">
            {/* בלי פועל מגודר ("מחוברת/מחובר") — לא ידוע המגדר של כל רכזת/רכז בסגל */}
            <span className="truncate" style={{ color: "rgba(0,0,0,0.5)" }}>👤 {loginLabel}</span>
            <span style={{ color: "rgba(0,0,0,0.25)" }}>·</span>
            <button type="button" onClick={handleSignOut} style={{ color: "#b91c1c" }}>
              התנתקות
            </button>
          </div>
        )}
      </div>

      <nav className="flex-1 flex flex-col gap-0.5 px-3 py-4">
        {navFor(owner, manager, auditor).map((item) => {
          const active = isActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-[13.5px] font-bold transition-colors"
              style={{
                color: active ? NAVY : "rgba(0,0,0,0.55)",
                background: active ? "rgba(2,62,138,0.08)" : "transparent",
              }}
            >
              <span className="text-[15px]" style={{ opacity: active ? 1 : 0.7 }}>{item.icon}</span>
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="mx-3 mb-5">
        <Link
          href="/map"
          className="block px-3 py-2.5 rounded-xl text-[12px] font-bold text-center"
          style={{ color: "rgba(0,0,0,0.4)", background: "rgba(0,0,0,0.03)" }}
        >
          ← מפת האפליקציה
        </Link>
      </div>
    </aside>
  );
}

/** הגרסה למובייל — פס עליון עם טאבים גוללים, כדי לא לגנוב עוד מסך גובה */
export function AdminTopBar() {
  const isActive = useActive();
  const { label: loginLabel, owner, manager, auditor } = useLoginLabel();
  /* שם המסך הנוכחי בראש — בטלפון אין סיידבר שמראה איפה נמצאים (4.11) */
  const current = navFor(owner, manager, auditor).find(i => isActive(i.href));
  return (
    <div dir="rtl" className="md:hidden sticky top-0 z-40" style={{ background: "#fff", borderBottom: "1px solid rgba(0,0,0,0.08)" }}>
      <div className="px-4 pt-3 pb-1 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[10.5px] font-bold" style={{ color: "rgba(0,0,0,0.4)" }}>אזור ניהול</div>
          <div className="text-[16px]" style={{ color: NAVY, ...HEEBO }}>{current ? `${current.icon} ${current.label}` : "אזור ניהול"}</div>
          {/* אישור זהות אישי (16.9) — מקובץ עם ההתנתקות, אותו עיקרון כמו בסיידבר */}
          {loginLabel && (
            <div className="flex items-center gap-1.5 text-[10.5px] font-bold truncate">
              <span className="truncate" style={{ color: "rgba(0,0,0,0.4)" }}>👤 {loginLabel}</span>
              <span style={{ color: "rgba(0,0,0,0.25)" }}>·</span>
              <button type="button" onClick={handleSignOut} style={{ color: "#b91c1c" }}>
                התנתקות
              </button>
            </div>
          )}
        </div>
        <Link href="/map" className="text-[11px] font-bold shrink-0" style={{ color: "rgba(0,0,0,0.4)" }}>מפת האפליקציה ←</Link>
      </div>
      <nav className="flex gap-1.5 px-3 pb-2.5 overflow-x-auto">
        {navFor(owner, manager, auditor).map((item) => {
          const active = isActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className="shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[12px] font-bold whitespace-nowrap"
              style={{
                color: active ? "#fff" : "rgba(0,0,0,0.55)",
                background: active ? NAVY : "rgba(0,0,0,0.05)",
              }}
            >
              <span>{item.icon}</span>
              {item.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
