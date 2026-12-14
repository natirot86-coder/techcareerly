"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Button from "@/components/ui/Button";
import { saveOnboarding, logEvent, sendPhoneOtp, verifyPhoneOtp, supabaseReady, isIsraeliMobile } from "@/lib/candidate";
import { clearParticipantState } from "@/lib/stateSync";
import { journeyFor, type CohortId } from "@/data/journey";
import { cachedCohort } from "@/lib/candidate";
import { pullState } from "@/lib/stateSync";
import SmsHelp from "@/components/SmsHelp";

// שמות השלבים — מ-src/data/journey.ts בלבד, אין כאן רשימה שנייה
/* השלבים נגזרים מהקוהורט — הרשימה מגיעה מהקורא, לא מקבוע במודול */

// ─── Types ────────────────────────────────────────────────────────────────────
type Step = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/*
  ── איפה נעצרים בהרשמה (נתי, 31.10) ─────────────────────────────────────────
  8 מתוך 24 שקיבלו קישור לחצו ולא נרשמו — ולא היה אף אירוע שאומר באיזה שלב
  עצרו: בשאלות, במסך הטלפון, או אחרי שקיבלו קוד. כל אחד מהם דורש תיקון אחר.
  נטישה לא נרשמת, היא מוסקת מהשלב האחרון שהגיעו אליו. `board-ref` (מהקישור
  בלוח, דרך /api/r) מחבר את האירועים לשורה של האדם עוד לפני אימות הטלפון.
  ⚠️ בלי טלפון ובלי קוד באירוע — רק השלב והתוצאה.
*/
const STEP_NAMES = ["welcome", "details", "interest", "blockers", "summary", "tour", "phone"] as const;
/**
 * צעד הרשמה לפני ה-OTP — בלי זהות (12.12). עד היום זה עבר דרך logEvent ⇐ סשן אנונימי, וזו
 * הייתה הסיבה היחידה שכניסה אנונימית נשארה דלוקה. עכשיו: מזהה אקראי לדפדפן (pre-reg-id)
 * ⇐ /api/onboarding/event ⇐ onboarding_events. "אדם" במדידה = המזהה הזה; ref = השורה בלוח.
 */
function obEvent(name: string, props: Record<string, unknown> = {}) {
  try {
    let pre = localStorage.getItem("pre-reg-id");
    if (!pre) { pre = crypto.randomUUID(); localStorage.setItem("pre-reg-id", pre); }
    /* גם מהכתובת: אירוע מסך הפתיחה יוצא לפני ש-ResumeTracker שמר את ?ref (QA 12.12) */
    const ref = localStorage.getItem("board-ref") ?? new URLSearchParams(window.location.search).get("ref");
    void fetch("/api/onboarding/event", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pre, name, props: ref ? { ...props, ref } : props }), keepalive: true }).catch(() => {});
  } catch { /* מדידה היא תוצר לוואי — לעולם לא מפילה את ההרשמה */ }
}
type Gender = "male" | "female" | "other" | "";

const REGION_OPTIONS = ["מרכז", "צפון", "דרום", "ירושלים", "אחר"];
const BLOCKER_OPTIONS = [
  "לא ידעתי מאיפה להתחיל",
  "חשבתי שזה לא מתאים לי",
  "הכסף / המימון הדאיג אותי",
  "לא היה לי מי שיוביל אותי",
  "לא היה לי זמן",
  "פחד מכישלון",
];
/*
 * "שום דבר מיוחד" (נתי 14.12, סקירת UX): עד היום היה חובה לסמן חסם — כל שש
 * האפשרויות וידוי, ומי שפשוט לא יצא לו נאלץ להודות במשהו שלא קרה. הערך
 * נשמר כמפתח נפרד ("none") ולא כטקסט, בלעדי מול השאר, ומסך הסיכום והרכזת
 * לא מציגים עליו "שמנו לב מה עצר אותך".
 */
const BLOCKER_NONE = "none";
const BLOCKER_NONE_LABEL = "שום דבר מיוחד — פשוט לא יצא";

const HEEBO = { fontFamily: "'Heebo', sans-serif", fontWeight: 900 };

// ─── Gender text helper ────────────────────────────────────────────────────────
function g(gender: Gender, male: string, female: string, neutral?: string): string {
  if (gender === "male") return male;
  if (gender === "female") return female;
  return neutral ?? `${male}/${female}`;
}

function sliderLabel(score: number, gender: Gender): string {
  if (score <= 2) return "מה זה בכלל...";
  if (score <= 4) return "שמעתי על זה, נראה לי";
  if (score <= 6) return g(gender, "מכיר, לא נכנסתי לעומק", "מכירה, לא נכנסתי לעומק", "מכיר/ה, לא נכנסתי לעומק");
  if (score <= 8) return g(gender, "מתעניין רציני", "מתעניינת רצינית", "מתעניין/ת רציני/ת");
  return g(gender, "בלי טק אני לא מתפקד", "בלי טק אני לא מתפקדת", "בלי טק אני לא מתפקד/ת");
}

// ─── Chip ─────────────────────────────────────────────────────────────────────
function Chip({ label, selected, onClick }: { label: string; selected: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="px-4 py-[10px] rounded-xl text-[13.5px] font-bold border transition-all"
      style={{
        background: selected ? "#fb8500" : "#fff",
        color: selected ? "#fff" : "#023e8a",
        borderColor: selected ? "#fb8500" : "rgba(2,62,138,0.18)",
      }}
    >
      {label}
    </button>
  );
}

// ─── Text input ───────────────────────────────────────────────────────────────
function TextInput({
  value, onChange, placeholder, type = "text", inputMode, autoComplete, pattern, dir,
}: {
  value: string; onChange: (v: string) => void; placeholder: string; type?: string;
  inputMode?: "numeric" | "tel" | "text"; autoComplete?: string; pattern?: string; dir?: "ltr" | "rtl";
}) {
  return (
    <input
      type={type}
      inputMode={inputMode}
      autoComplete={autoComplete}
      pattern={pattern}
      dir={dir}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className="w-full border rounded-xl px-4 py-3 text-[15px] outline-none bg-white"
      style={{
        borderColor: value ? "rgba(2,62,138,0.35)" : "rgba(2,62,138,0.18)",
        color: "#1c1c1c",
      }}
    />
  );
}

// ─── Header ───────────────────────────────────────────────────────────────────
function OnboardingHeader({ step, onBack }: { step: Step; onBack?: () => void }) {
  if (step === 0 || step === 4 || step === 5 || step === 6) return null;
  return (
    <div className="bg-navy text-white px-[22px] pt-[22px] pb-[20px]">
      <div className="flex items-center gap-3 mb-4">
        {step > 1 && (
          <button type="button" onClick={onBack} className="text-[13px] opacity-70 hover:opacity-100">
            חזרה
          </button>
        )}
        <div className="flex-1" />
        <div className="text-[11px] opacity-50 font-bold uppercase tracking-widest">techcareerly</div>
      </div>
      <div className="flex items-center">
        {[1, 2, 3].map((n) => {
          const done = n < step;
          const active = n === step;
          return (
            <div key={n} className="flex items-center" style={{ flex: n < 3 ? 1 : "none" }}>
              <div
                style={{
                  width: active ? 24 : 20, height: active ? 24 : 20,
                  borderRadius: "50%",
                  background: done ? "#fb8500" : active ? "#fff" : "rgba(255,255,255,0.15)",
                  border: active ? "2px solid #fb8500" : "none",
                  flexShrink: 0,
                }}
              />
              {n < 3 && <div style={{ height: 2, flex: 1, background: done ? "#fb8500" : "rgba(255,255,255,0.2)" }} />}
            </div>
          );
        })}
      </div>
      {/* עד עכשיו היו כאן שלוש נקודות בלי מילה אחת — לא היה ברור מה נשאר */}
      <div className="flex mt-2">
        {["פרטים", "עניין", "מה עצר אותך"].map((label, i) => (
          <div key={label} style={{ flex: i < 2 ? 1 : "none" }} className="flex justify-start">
            <span className="text-[10px] font-bold leading-none"
              style={{ color: "#fff", opacity: i + 1 === step ? 1 : 0.45 }}>
              {label}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Journey Map SVG ──────────────────────────────────────────────────────────
function JourneyMap({ stages }: { stages: { candidate: string }[] }) {
  /*
    RTL: שלב 1 מימין, וה-x-ים יורדים כדי שהדרך תיקרא לכיוון הקריאה.
    המיקומים מחושבים מכמות השלבים ולא מוקלדים — לבוגרי טק-קריירה יש חמישה
    שלבים, וציור של שישה היה מבטיח להם תחנה שלא קיימת אצלם.
  */
  const n = stages.length;
  const pts = Array.from({ length: n }, (_, i) => ({
    x: Math.round(340 - (i * 312) / Math.max(1, n - 1)),
    y: i % 2 === 0 ? 28 : 58,
  }));

  const pathD = pts
    .map((p, i) => {
      if (i === 0) return `M ${p.x} ${p.y}`;
      const prev = pts[i - 1];
      const mx = Math.round((prev.x + p.x) / 2);
      return `C ${mx} ${prev.y} ${mx} ${p.y} ${p.x} ${p.y}`;
    })
    .join(" ");

  return (
    <svg viewBox="0 0 368 98" className="w-full" fill="none" aria-hidden="true">
      {/* Road border */}
      <path d={pathD} stroke="rgba(2,62,138,0.15)" strokeWidth="14" strokeLinecap="round" />
      {/* Road surface */}
      <path d={pathD} stroke="rgba(2,62,138,0.05)" strokeWidth="10" strokeLinecap="round" />
      {/* Center dashes */}
      <path d={pathD} stroke="rgba(2,62,138,0.22)" strokeWidth="1.5" strokeLinecap="round" strokeDasharray="5 8" />

      {pts.map((p, i) => {
        const words = stages[i].candidate.split(" ");
        return (
          <g key={i}>
            {/* Pin shadow */}
            <ellipse cx={p.x} cy={p.y + 12} rx={6} ry={2.5} fill="rgba(2,62,138,0.1)" />
            {/* Pin head */}
            <circle cx={p.x} cy={p.y - 10} r={12} fill="#023e8a" />
            {/* Pin tail */}
            <polygon
              points={`${p.x - 7},${p.y - 2} ${p.x + 7},${p.y - 2} ${p.x},${p.y + 12}`}
              fill="#023e8a"
            />
            {/* Number */}
            <text
              x={p.x} y={p.y - 10}
              textAnchor="middle" dominantBaseline="middle"
              fill="white" fontSize="10" fontWeight="800" fontFamily="sans-serif"
            >
              {i + 1}
            </text>
            {/* Label lines */}
            {words.map((word, wi) => (
              <text
                key={wi}
                x={p.x} y={p.y + 22 + wi * 12}
                textAnchor="middle"
                fill="rgba(2,62,138,0.5)"
                fontSize="8" fontWeight="700" fontFamily="sans-serif"
              >
                {word}
              </text>
            ))}
          </g>
        );
      })}
    </svg>
  );
}

// ─── Wizard Tour (Step 5) ─────────────────────────────────────────────────────
type TourSlideDef = {
  tag: string;
  iconBg: string;
  bg: string;
  icon: "meeting" | "explore" | "checklist" | "app";
  headline: string;
  body?: string;
  /** צילום מסך אמיתי מהאפליקציה — מוצג במסגרת טלפון. מה שרואים בסיור זה מה שמקבלים */
  shot?: string;
  /** איור רחב 16:9 — נוצר בננו בננה בשפה הוויזואלית שלנו (25.8) */
  hero?: string;
  appTabs?: { sym: string; label: string; desc: string }[];
};

const TOUR_SLIDES: TourSlideDef[] = [
  /* כוכב הצפון קודם — כל שקף אחריו עונה "איך זה מקרב אותך אליו" (נתי 25.8) */
  {
    tag: "לפני שמתחילים — בשביל מה כל זה",
    iconBg: "#023e8a",
    bg: "#dce8ff",
    icon: "meeting",
    hero: "/tour/northstar.jpeg",
    headline: "שתי מטרות. זהו.",
    body: "לעזור לך לגלות איזה תחום הייטק באמת מתאים לך — ולוודא שתצא/י מפה רשומ/ה למסלול הלימודים הנכון עבורך. כל מסך באפליקציה משרת את זה, ורכז/ת אמיתי/ת מלווים אותך מהפגישה הראשונה ועד האישור ביד.",
  },
  {
    tag: "טעימות הייטק — איך תדע/י מה מתאים לך",
    iconBg: "#fb8500",
    bg: "#fff3e0",
    icon: "explore",
    headline: "מתנסים באמת, לא מנחשים",
    body: "9 תחומים — קוד, AI, סייבר, עיצוב, דאטה ועוד — כל אחד בסימולציה אמיתית קצרה. מגלים מה מדליק אותך מתוך עשייה.",
    shot: "/tour/explore.png",
  },
  {
    tag: "בחירת מסלול — הדרך אל התחום שבחרת",
    iconBg: "#023e8a",
    bg: "#e8efff",
    icon: "checklist",
    headline: "רואים בדיוק מה כל מסלול נותן",
    body: "תואר, הכשרה או הנדסאים — השוואה כנה, מספרים אמיתיים, והמלצה אישית לפי התשובות שלך. ההחלטה נשארת שלך.",
    shot: "/tour/paths.png",
  },
  {
    tag: "מלגות והרשמה — שהכסף לא יעצור אותך",
    iconBg: "#2e7d46",
    bg: "#e8f5e9",
    icon: "checklist",
    headline: "כמה זה באמת עולה — ומי עוזר לשלם",
    body: "רוב הסטודנטים שלנו לא משלמים את המחיר המלא. נראה לך בדיוק כמה עולה המסלול שבחרת, אילו מלגות מגיעות לך — ומה באמת נשאר לסגור.",
    shot: "/tour/money.png",
  },
  {
    tag: "היעד — סטודנט/ית",
    iconBg: "#023e8a",
    bg: "#dce8ff",
    icon: "meeting",
    headline: "עד שהאישור ביד",
    body: "המסע נגמר ברגע אמיתי אחד: אישור לימודים. וגם אז — הליווי ממשיך איתך לתוך הלימודים.",
    hero: "/tour/graduate.jpeg",
  },
  {
    tag: "מה יש לך כאן",
    iconBg: "#023e8a",
    bg: "#f2ede6",
    icon: "app",
    hero: "/tour/support.jpeg",
    headline: "האנשים והכלים שילוו אותך",
    appTabs: [
      { sym: "⊞", label: "המסע", desc: "לדעת בכל רגע איפה את/ה — ולחזור לכל מקום שהיית" },
      { sym: "⊙", label: "הצעד שלך", desc: "מה לעשות עכשיו — טעימות, אחר כך מסלול, אחר כך תוכנית. תמיד הצעד הבא, לא יותר" },
      { sym: "?", label: "שאלות", desc: "כמה טעימות צריך? כמה זה עולה? פספסתי פגישה? — תשובות ישרות, בלי אותיות קטנות" },
      { sym: "◉", label: "הרכז/ת", desc: "בן-אדם אמיתי שמכיר אותך — פגישות, וואטסאפ, ותשובות מדויקות לך" },
    ],
  },
];

function TourIcon({ type, strokeColor }: { type: TourSlideDef["icon"]; strokeColor: string }) {
  if (type === "meeting") {
    return (
      <svg width="64" height="64" viewBox="0 0 64 64" fill="none" aria-hidden="true">
        <circle cx="20" cy="18" r="10" fill="rgba(255,255,255,0.9)" />
        <circle cx="44" cy="18" r="10" fill="rgba(255,255,255,0.9)" />
        <path d="M4 48 C4 37 11 30 20 30 C26 30 31 33 33 39" stroke="rgba(255,255,255,0.9)" strokeWidth="5" strokeLinecap="round" fill="none" />
        <path d="M31 48 C33 37 38 30 44 30 C53 30 60 37 60 48" stroke="rgba(255,255,255,0.9)" strokeWidth="5" strokeLinecap="round" fill="none" />
        <circle cx="32" cy="44" r="5" fill="rgba(255,255,255,0.7)" />
      </svg>
    );
  }
  if (type === "explore") {
    return (
      <svg width="64" height="64" viewBox="0 0 64 64" fill="none" aria-hidden="true">
        <path d="M36 4L10 34H28L20 60L54 30H36L36 4Z" fill="rgba(255,255,255,0.9)" />
      </svg>
    );
  }
  if (type === "checklist") {
    return (
      <svg width="64" height="64" viewBox="0 0 64 64" fill="none" aria-hidden="true">
        <rect x="12" y="6" width="40" height="52" rx="5" fill="rgba(255,255,255,0.9)" />
        <path d="M20 26L27 33L42 18" stroke={strokeColor} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M20 42L27 49L42 34" stroke={strokeColor} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  return (
    <svg width="64" height="64" viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <rect x="4" y="4" width="26" height="26" rx="6" fill="rgba(255,255,255,0.9)" />
      <rect x="34" y="4" width="26" height="26" rx="6" fill="rgba(255,255,255,0.9)" />
      <rect x="4" y="34" width="26" height="26" rx="6" fill="rgba(255,255,255,0.9)" />
      <rect x="34" y="34" width="26" height="26" rx="6" fill="rgba(255,255,255,0.9)" />
    </svg>
  );
}

function WizardTour({ gender, onDone }: { gender: Gender; onDone: () => void }) {
  const [slide, setSlide] = useState(0);
  const cur = TOUR_SLIDES[slide];
  const isLast = slide === TOUR_SLIDES.length - 1;

  function next() {
    if (isLast) onDone();
    else setSlide((s) => s + 1);
  }

  const ctaLabel = isLast
    ? g(gender, "יאללה, מתחיל!", "יאללה, מתחילה!", "יאללה, למסע!")
    : "הבא";

  return (
    <div className="flex flex-col min-h-full" style={{ background: cur.bg }}>
      {/* Top bar */}
      <div className="flex items-center justify-between px-[22px] pt-[20px] pb-4">
        <div className="flex items-center gap-3">
          {/* בלי זה הסיור הוא כיוון אחד: מי שלחץ "הבא" מהר מדי איבד את ההסבר */}
          {slide > 0 && (
            <button type="button" onClick={() => setSlide(s => s - 1)}
              className="text-[13px] font-bold" style={{ color: "rgba(0,0,0,0.45)" }}>
              → חזרה
            </button>
          )}
          <span className="text-[11px] font-bold tracking-wide" style={{ color: cur.iconBg, opacity: 0.8 }}>
            {cur.tag}
          </span>
        </div>
        {/* "דלג" ככפתור משני גלוי (14.12, סקירת UX): שש שקופיות בין "כל הכבוד" לטלפון,
            ומי שבאוטובוס צריך לראות שאפשר לדלג — קישור אפור בפינה נראה כמו כלום */}
        <button type="button" onClick={onDone}
          className="text-[13px] font-bold rounded-full px-3.5 py-1.5"
          style={{ color: "#023e8a", background: "rgba(255,255,255,0.8)", border: "1px solid rgba(2,62,138,0.25)" }}>
          דלג על ההסבר ←
        </button>
      </div>

      {/* Illustration — תמונת hero / צילום מסך אמיתי בטלפון / אייקון */}
      {cur.hero ? (
        <div className="mx-[22px] rounded-2xl overflow-hidden" style={{ background: "#fff", boxShadow: "0 4px 18px rgba(2,30,60,0.08)" }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={cur.hero} alt="" className="w-full" style={{ aspectRatio: "16/9", objectFit: "cover" }} />
        </div>
      ) : cur.shot ? (
        <div className="mx-auto" style={{ width: 172 }}>
          <div
            className="overflow-hidden"
            style={{
              borderRadius: 26, border: "5px solid #1b1f27", background: "#1b1f27",
              boxShadow: "0 14px 34px rgba(2,30,60,0.25)", height: 300,
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={cur.shot} alt="" className="w-full h-full object-cover object-top" style={{ borderRadius: 21 }} />
          </div>
        </div>
      ) : (
        <div
          className="mx-[22px] rounded-2xl flex items-center justify-center"
          style={{ height: 174, background: cur.iconBg }}
        >
          <TourIcon type={cur.icon} strokeColor={cur.bg} />
        </div>
      )}

      {/* Content */}
      <div className="flex-1 px-[22px] pt-5 flex flex-col gap-4">
        <div className="text-[24px] text-navy leading-tight" style={HEEBO}>{cur.headline}</div>
        {cur.body && (
          <div className="text-[14.5px] leading-[1.65]" style={{ color: "rgba(0,0,0,0.6)" }}>{cur.body}</div>
        )}
        {cur.appTabs && (
          <div className="flex flex-col gap-[10px]">
            {cur.appTabs.map((tab) => (
              <div
                key={tab.label}
                className="flex items-center gap-3 rounded-xl px-4 py-[11px]"
                style={{ background: "rgba(255,255,255,0.75)" }}
              >
                <span className="text-[20px]" style={{ color: "#023e8a" }}>{tab.sym}</span>
                <div>
                  <div className="text-[13px] font-bold text-navy">{tab.label}</div>
                  <div className="text-[11.5px]" style={{ color: "rgba(0,0,0,0.5)" }}>{tab.desc}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Bottom nav */}
      <div className="px-[22px] pb-8 pt-4 flex flex-col gap-4">
        <div className="flex justify-center gap-[6px]">
          {TOUR_SLIDES.map((_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => setSlide(i)}
              aria-label={`שקופית ${i + 1}`}
              style={{
                width: i === slide ? 22 : 8,
                height: 8,
                borderRadius: 4,
                border: "none",
                padding: 0,
                cursor: "pointer",
                background: i === slide ? cur.iconBg : "rgba(0,0,0,0.15)",
                transition: "width 0.2s, background 0.2s",
              }}
            />
          ))}
        </div>
        <Button variant={isLast ? "orange" : "primary"} onClick={next}>{ctaLabel}</Button>
      </div>
    </div>
  );
}

// ─── Step 0 — Welcome ─────────────────────────────────────────────────────────
/* השלבים נגזרים מהקוהורט — לבוגרים חמישה, ולכולם השאר שישה */
function useJourneyStages() {
  const [c, setC] = useState<CohortId>("main");
  useEffect(() => { try { setC(cachedCohort()); } catch { /* ignore */ } }, []);
  return journeyFor(c);
}

function Step0({ onNext }: { onNext: () => void }) {
  const obStages = useJourneyStages();
  return (
    <div className="flex flex-col min-h-full">
      {/* Hero */}
      <div className="bg-navy px-[22px] pt-8 pb-10 text-white">
        <div className="text-[11px] opacity-40 font-bold uppercase tracking-widest mb-7">techcareerly</div>
        <div className="text-[38px] leading-[1.1] mb-5" style={HEEBO}>
          נמאס לך לשמוע<br />
          <span style={{ color: "#fb8500" }}>&quot;הייטק זה לא בשבילך&quot;?</span>
        </div>
        <div className="text-[15px] leading-relaxed" style={{ opacity: 0.8 }}>
          אנחנו כאן בדיוק בשביל זה. תהליך מובנה, רכז/ת אישי/ת, ומסלול לימודים שמתאים לך — לא לכולם.
        </div>
      </div>

      {/* Journey */}
      <div className="px-[22px] py-7 flex flex-col gap-6">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-widest mb-5" style={{ color: "rgba(0,0,0,0.35)" }}>
            התהליך שלנו — {obStages.length} שלבים
          </div>
          <JourneyMap stages={obStages} />
        </div>

        <div className="text-[13px]" style={{ color: "rgba(0,0,0,0.45)" }}>
          כל שלב בקצב שלך, עם רכז/ת לאורך כל הדרך
        </div>

        <Button variant="orange" onClick={onNext}>יאללה, מתחילים</Button>

        <Link href="/login" className="text-center text-[13px] font-bold" style={{ color: "#023e8a", opacity: 0.6 }}>
          כבר יש לך חשבון? כניסה עם טלפון
        </Link>
      </div>
    </div>
  );
}

// ─── Step 1 ───────────────────────────────────────────────────────────────────
function Step1({
  firstName, setFirstName, lastName, setLastName,
  gender, setGender, age, setAge, region, setRegion, city, setCity,
  service, setService, discharge, setDischarge, miluim, setMiluim, onNext,
}: {
  firstName: string; setFirstName: (v: string) => void;
  lastName: string; setLastName: (v: string) => void;
  gender: Gender; setGender: (v: Gender) => void;
  age: string; setAge: (v: string) => void;
  region: string; setRegion: (v: string) => void;
  city: string; setCity: (v: string) => void;
  service: string; setService: (v: string) => void;
  discharge: string; setDischarge: (v: string) => void;
  miluim: boolean; setMiluim: (v: boolean) => void;
  onNext: () => void;
}) {
  const ageNum = age ? Math.floor((Date.now() - new Date(age).getTime()) / (365.25 * 24 * 3600 * 1000)) : NaN;
  const ageValid = !isNaN(ageNum) && ageNum >= 15 && ageNum <= 80;
  const dischargeNeeded = service === "done-army" || service === "done-national";
  const valid = firstName.trim() && lastName.trim() && gender && ageValid && region &&
    city.trim() && service && (!dischargeNeeded || discharge);
  /*
   * מה חסר (14.12, סקירת UX): הכפתור היה אפור בלי להגיד למה, והחובה הסמויה —
   * אזור ויישוב — ישבה בתחתית מסך של שתי גלילות וחצי. זה המסך שבו נופלים
   * באמת (31 ⇐ 23 באנליטיקות), ולכן מתחת לכפתור כתוב בדיוק מה עוד צריך.
   */
  const missing = [
    !firstName.trim() && "שם פרטי",
    !lastName.trim() && "שם משפחה",
    !gender && "מגדר",
    !age ? "תאריך לידה" : !ageValid && "תאריך לידה תקין",
    !service && "שירות",
    dischargeNeeded && !discharge && "מתי השתחררת",
    !region && "אזור",
    !city.trim() && "יישוב מגורים",
  ].filter((m): m is string => typeof m === "string");
  const req = <span style={{ color: "#fb8500" }} aria-hidden="true"> *</span>;

  const title = gender
    ? g(gender, "קודם כל, ספר לנו עליך", "קודם כל, ספרי לנו עליך", "קודם כל, ספר/י לנו עליך")
    : "קודם כל, ספר/י לנו עליך";

  const regionLabel = g(gender, "מאיפה אתה?", "מאיפה את?", "מאיפה את/ה?");

  return (
    <div className="flex flex-col gap-5 px-[22px] py-6">
      <div>
        <div className="text-[24px] text-navy mb-1" style={HEEBO}>{title}</div>
        <div className="text-[14px]" style={{ color: "rgba(0,0,0,0.5)" }}>
          כמה פרטים קצרים ואנחנו בדרך
        </div>
      </div>

      {/* Names */}
      <div className="flex gap-3">
        <div className="flex-1 flex flex-col gap-1">
          <label className="text-[12px] font-bold" style={{ color: "rgba(0,0,0,0.5)" }}>שם פרטי{req}</label>
          <TextInput value={firstName} onChange={setFirstName} placeholder="שם פרטי" />
        </div>
        <div className="flex-1 flex flex-col gap-1">
          <label className="text-[12px] font-bold" style={{ color: "rgba(0,0,0,0.5)" }}>שם משפחה{req}</label>
          <TextInput value={lastName} onChange={setLastName} placeholder="שם משפחה" />
        </div>
      </div>

      {/* Gender */}
      <div className="flex flex-col gap-2">
        <label className="text-[13px] font-bold" style={{ color: "rgba(0,0,0,0.55)" }}>מגדר{req}</label>
        <div className="flex gap-2">
          <Chip label="זכר" selected={gender === "male"} onClick={() => setGender("male")} />
          <Chip label="נקבה" selected={gender === "female"} onClick={() => setGender("female")} />
          {/* "אחר" הוסר (נתי 27.8) — שתי אפשרויות בלבד; הצורה המשולבת בקוד נשארת רק כ-fallback טכני לפני תשובה */}
        </div>
      </div>

      {/* Age */}
      <div className="flex flex-col gap-2">
        <label className="text-[13px] font-bold" style={{ color: "rgba(0,0,0,0.55)" }}>תאריך לידה{req}</label>
        {/* תאריך במקום גיל (נתי 20.8): אותה שאלה אחת — הגיל נגזר, ויום ההולדת
            נותן לרכזת נקודת מגע חמה שאי אפשר להמציא */}
        <TextInput value={age} onChange={setAge} placeholder="" type="date" />
        {age && !ageValid && (
          <div className="text-[12px]" style={{ color: "#c0392b" }}>נראה שהתאריך לא מסתדר — גיל בין 15 ל-80</div>
        )}

        {/*
          שירות — עובדות, לא הגדרות (נתי 23.8): לא שואלים "אתה חייל משוחרר?"
          כי אף אחד לא מכיר את ההגדרה המשפטית. שואלים מה היה ומתי השתחרר —
          והמערכת גוזרת: זכאות האגף (5 שנים משחרור, 10 לבודדים/מילואים),
          ייעוד 44 (שירות לאומי 12 חוד' = 50%), ומלגות המילואים.
        */}
        <label className="text-[13px] font-bold mt-1" style={{ color: "rgba(0,0,0,0.55)" }}>שירות צבאי או לאומי{req}</label>
        <div className="flex flex-wrap gap-2">
          {[
            ["done-army", "סיימתי שירות צבאי"],
            ["done-national", "סיימתי שירות לאומי/אזרחי"],
            ["serving", "משרת/ת עכשיו"],
            ["none", "לא שירתתי"],
          ].map(([v, label]) => (
            <button
              key={v}
              type="button"
              onClick={() => setService(v)}
              className="px-3.5 py-2 rounded-xl text-[13px] font-bold"
              style={{
                background: service === v ? "#023e8a" : "#fff",
                color: service === v ? "#fff" : "rgba(0,0,0,0.6)",
                border: service === v ? "none" : "1px solid rgba(0,0,0,0.15)",
              }}
            >
              {label}
            </button>
          ))}
        </div>

        {(service === "done-army" || service === "done-national") && (
          <>
            <label className="text-[13px] font-bold mt-1" style={{ color: "rgba(0,0,0,0.55)" }}>
              מתי השתחררת? (חודש ושנה בערך)
            </label>
            <TextInput value={discharge} onChange={setDischarge} placeholder="" type="month" />
            <div className="text-[11px] -mt-1" style={{ color: "rgba(0,0,0,0.4)" }}>
              רוב המימון למשוחררים תקף חמש שנים מהשחרור — התאריך עוזר לנו לראות כמה זמן נשאר לך.
            </div>
            <button
              type="button"
              onClick={() => setMiluim(!miluim)}
              className="flex items-center gap-2 text-[13px] font-bold text-right"
              style={{ color: miluim ? "#023e8a" : "rgba(0,0,0,0.55)" }}
            >
              <span className="w-5 h-5 rounded-md flex items-center justify-center text-white text-[12px]"
                style={{ background: miluim ? "#023e8a" : "rgba(0,0,0,0.15)" }}>{miluim ? "✓" : ""}</span>
              יש לי תעודת משרת/ת מילואים פעיל/ה
            </button>
            {miluim && (
              <div className="text-[11px] -mt-1" style={{ color: "rgba(0,0,0,0.4)" }}>
                מעולה — זה מאריך זכאויות ופותח מלגות ייעודיות. נסמן את זה לרכזת.
              </div>
            )}
          </>
        )}

      </div>

      {/* Region */}
      <div className="flex flex-col gap-2">
        <label className="text-[13px] font-bold" style={{ color: "rgba(0,0,0,0.55)" }}>{regionLabel}{req}</label>
        <div className="flex flex-wrap gap-2">
          {REGION_OPTIONS.map((opt) => (
            <Chip key={opt} label={opt} selected={region === opt} onClick={() => setRegion(opt)} />
          ))}
        </div>

        {/* היישוב המדויק פותח את מלגת פריפריה 45 — שנקבעת לפי כתובת המגורים
            (5 מתוך 6 השנים האחרונות), לא לפי מקום הלימודים */}
        <label className="text-[13px] font-bold mt-1" style={{ color: "rgba(0,0,0,0.55)" }}>
          באיזה יישוב גרת רוב שש השנים האחרונות?{req}
        </label>
        <TextInput value={city} onChange={setCity} placeholder="לדוגמה: קריית מלאכי" />
        <div className="text-[11px] -mt-1" style={{ color: "rgba(0,0,0,0.4)" }}>
          למה זה חשוב: יש מלגה ששווה שנת לימודים שלמה ונקבעת לפי היישוב שגרים בו.
        </div>
      </div>

      <Button variant="primary" onClick={onNext} disabled={!valid}>המשך</Button>
      {missing.length > 0 && (
        <div className="text-[12.5px] -mt-3 text-center" style={{ color: "rgba(0,0,0,0.5)" }} aria-live="polite">
          חסר: {missing.join(", ")}
        </div>
      )}
    </div>
  );
}

// ─── Step 2 ───────────────────────────────────────────────────────────────────
function Step2({ firstName, gender, score, setScore, onNext }: {
  firstName: string; gender: Gender; score: number; setScore: (v: number) => void; onNext: () => void;
}) {
  const title = g(
    gender,
    `${firstName}, כמה אתה בעניין הטכנולוגיה?`,
    `${firstName}, כמה את בעניין הטכנולוגיה?`,
    `${firstName}, כמה את/ה בעניין הטכנולוגיה?`
  );
  const maxLabel = g(gender, "משוגע על טק", "משוגעת על טק", "משוגע/ת על טק");

  return (
    <div className="flex flex-col gap-6 px-[22px] py-6">
      <div>
        <div className="text-[24px] text-navy mb-1" style={HEEBO}>{title}</div>
        <div className="text-[14px]" style={{ color: "rgba(0,0,0,0.5)" }}>
          בכנות. כל תשובה בסדר גמור — גם 1.
        </div>
      </div>

      <div className="flex flex-col gap-3">
        <div className="flex justify-between text-[12px]" style={{ color: "rgba(0,0,0,0.45)" }}>
          <span>בכלל לא</span>
          <span>{maxLabel}</span>
        </div>
        <input
          type="range" min={1} max={10} value={score}
          onChange={(e) => setScore(Number(e.target.value))}
          className="w-full accent-orange h-2 rounded-full"
        />
        <div className="text-center">
          <span className="text-[34px] font-bold text-navy" style={HEEBO}>{score}</span>
          <span className="text-[13px] opacity-50 mr-2">מתוך 10</span>
          <div className="text-[13px] mt-1" style={{ color: "rgba(0,0,0,0.5)" }}>
            {sliderLabel(score, gender)}
          </div>
        </div>
      </div>

      <Button variant="primary" onClick={onNext}>המשך</Button>
    </div>
  );
}

// ─── Step 3 — Barrier question ────────────────────────────────────────────────
function Step3({ firstName, gender, blockers, setBlockers, onNext }: {
  firstName: string; gender: Gender;
  blockers: string[]; setBlockers: (v: string[]) => void;
  onNext: () => void;
}) {
  const title = g(
    gender,
    `${firstName}, שאלה אחת אחרונה`,
    `${firstName}, שאלה אחת אחרונה`,
    `${firstName}, שאלה אחת אחרונה`
  );

  function toggle(item: string) {
    if (blockers.includes(item)) { setBlockers(blockers.filter((b) => b !== item)); return; }
    // "שום דבר מיוחד" בלעדי: בחירה בו מנקה את השאר, ובחירה בחסם מנקה אותו
    if (item === BLOCKER_NONE) { setBlockers([BLOCKER_NONE]); return; }
    setBlockers([...blockers.filter((b) => b !== BLOCKER_NONE), item]);
  }

  return (
    <div className="flex flex-col gap-5 px-[22px] py-6">
      <div>
        <div className="text-[24px] text-navy mb-1" style={HEEBO}>{title}</div>
        <div className="text-[14px]" style={{ color: "rgba(0,0,0,0.5)" }}>
          מה עצר אותך עד היום מלהיכנס לתחום הטק? (אפשר לסמן כמה)
        </div>
      </div>

      <div className="flex flex-col gap-2">
        {BLOCKER_OPTIONS.map((opt) => (
          <Chip key={opt} label={opt} selected={blockers.includes(opt)} onClick={() => toggle(opt)} />
        ))}
        <Chip label={BLOCKER_NONE_LABEL} selected={blockers.includes(BLOCKER_NONE)} onClick={() => toggle(BLOCKER_NONE)} />
      </div>

      <Button variant="primary" onClick={onNext} disabled={blockers.length === 0}>המשך</Button>
    </div>
  );
}

// ─── Step 4 — Done ────────────────────────────────────────────────────────────
function Step4({ firstName, gender, blockers, onDone }: {
  firstName: string; gender: Gender; blockers: string[]; onDone: () => void;
}) {
  const obStages = useJourneyStages();
  const blockerNote = blockers.some((b) => b !== BLOCKER_NONE)
    ? "שמנו לב מה עצר אותך עד היום — זה יעלה בפגישה, וזו בדיוק המטרה שלה."
    : null;

  /*
   * הטקסט כאן אמר "הרכזת תיצור איתך קשר לתיאום פגישה — מפגש פנים אל פנים",
   * וזה סתר את האפליקציה: **הוא** קובע את המועד בעצמו, מיד, ואנחנו לא יודעים
   * אם הפגישה פרונטלית או בזום. מה שכתוב עכשיו הוא מה שבאמת קורה.
   */
  /*
   * 14.12 (סקירת UX): "עכשיו בוחרים מועד — ישר מכאן" הבטיח משהו שלא קרה —
   * אחרי המסך הזה באים הסיור, הטלפון וה-SMS. ההבטחה עכשיו היא מה שבאמת נשאר.
   */
  const bullets = [
    "נשארו שני צעדים קצרים: אימות הטלפון ב-SMS, ואז בוחרים מועד לפגישת ההיכרות",
    "בפגישה תכירו, תדברו על מה שמעניין אותך, ותבנו יחד תוכנית",
    "עד אז המסע שלך באפליקציה כבר פתוח, ואפשר להציץ",
  ];

  return (
    <div className="flex flex-col items-center gap-6 px-[22px] py-10 text-center">
      <div
        className="w-[72px] h-[72px] rounded-full flex items-center justify-center"
        style={{ background: "#eef8f0", border: "2px solid #6fbf8a" }}
      >
        <svg width="32" height="24" viewBox="0 0 32 24" fill="none">
          <path d="M2 12L12 22L30 2" stroke="#2e7d46" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>

      <div>
        <div className="text-[28px] text-navy" style={HEEBO}>
          כל הכבוד, {firstName}!
        </div>
        <div className="text-[14px] mt-2" style={{ color: "rgba(0,0,0,0.5)" }}>
          קיבלנו את הפרטים שלך — זה כבר צעד שרוב האנשים לא עושים.
        </div>
        {blockerNote && (
          <div className="text-[13px] mt-2 font-bold" style={{ color: "#023e8a" }}>
            {blockerNote}
          </div>
        )}
      </div>

      <div
        className="w-full rounded-xl p-5 text-right"
        style={{ background: "rgba(2,62,138,0.04)", border: "1px solid rgba(2,62,138,0.1)" }}
      >
        <div className="text-[13px] font-bold text-navy mb-3">מה קורה עכשיו?</div>
        {bullets.map((item, i) => (
          <div key={i} className="flex items-start gap-2 mb-2 last:mb-0">
            <div
              className="w-5 h-5 rounded-full flex items-center justify-center flex-shrink-0 mt-[1px]"
              style={{ background: "#023e8a", fontSize: 10, color: "#fff", fontWeight: 700 }}
            >
              {i + 1}
            </div>
            <div className="text-[13px]" style={{ color: "rgba(0,0,0,0.65)" }}>{item}</div>
          </div>
        ))}
      </div>

      <Button variant="primary" onClick={onDone}>המשך</Button>
    </div>
  );
}

// ─── Step Phone — אימות טלפון ──────────────────────────────────────────────────

/*
  מספר בדיקה שעוקף אימות — **בפיתוח בלבד** (16.9).

  ישראל הוסיף אותו כשה-OTP עוד לא באמת יצא, וזה היה נכון אז. מרגע
  ש-019sms מחובר, מספר וקוד קבועים בקוד פתוח הם דלת אחורית: מי שקורא
  את הריפו עובר אונבורדינג בלי טלפון אמיתי, ואז הוא גם בלתי ניתן לשיוך
  ומזהם את הנתונים. הבדיקה נשארת זמינה מקומית ונעלמת בפרודקשן.
*/
const DEV_ONLY = process.env.NODE_ENV !== "production";
const PHONE_TEST_NUMBER = DEV_ONLY ? "+972545603636" : null;
const PHONE_TEST_CODE = "12345";

/**
 * המרה ל-E.164 ישראלי. **מטפלת גם במספר שכבר נושא קידומת בינלאומית** —
 * הגרסה הקודמת הסירה רק את ה-+ והשאירה את ה-972, ואז הוסיפה 972 שוב:
 * "+972545603636" הפך ל-"+972972545603636" וכל מי שהקליד קידומת נכשל.
 */
function phoneToE164(localNumber: string): string {
  const digits = localNumber.replace(/\D/g, "");
  const national = digits.startsWith("972") ? digits.slice(3)
    : digits.startsWith("0") ? digits.slice(1)
    : digits;
  return `+972${national}`;
}

function StepPhone({ firstName, gender, onDone }: {
  firstName: string; gender: Gender; onDone: () => void;
}) {
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [stage, setStage] = useState<"phone" | "otp">("phone");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /*
    ── מה קורה כשה-SMS לא מגיע ────────────────────────────────────────────────
    4.10: דילוג שמופיע רק אחרי כישלון אמיתי — הוא נולד כשה-019 לא עבד, והפך
    לסיבה שלאף מועמד אין טלפון.
    12.10 (נתי): **הדילוג נמחק.** מי שנרשם בלי SMS הוא אנונימי, וכשאימת אחר
    כך בדפדפן אחר נוצר לו משתמש ריק — משתתף בפגישה 2 נזרק למסך הפתיחה.

    `escape` נשאר — הוא מה שמציג את <SmsHelp>: אחרי שגיאת שליחה, או 45 שניות
    בלי אימות, האדם מקבל את הרכז/ת שלו בשם וכפתור וואטסאפ. **כישלון נגמר
    באדם, לא במבוי סתום.** ואם 019 נופל לגמרי — sms_send_log מתריע לנתי
    ולישראל אחרי שלושה כשלונות ברצף.
  */
  const [escape, setEscape] = useState(false);
  useEffect(() => { if (escape) obEvent("otp_help_shown", { stage }); }, [escape]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (stage !== "otp" || escape) return;
    const t = setTimeout(() => setEscape(true), 45_000);
    return () => clearTimeout(t);
  }, [stage, escape]);


  /* נייד ישראלי בלבד — "000000000" הגיע עד Supabase והחזיר "{}" (QA 16.10) */
  const phoneValid = isIsraeliMobile(phone);
  const phoneHint = phone.replace(/\D/g, "").length >= 9 && !phoneValid;
  const codeValid = code.trim().length >= 4;

  /*
    ── שליחה חוזרת (14.12, סקירת UX) ─────────────────────────────────────────
    הודעת השגיאה אמרה "אפשר לבקש קוד חדש" ולא היה כפתור כזה — רק "שינוי מספר".
    "לשלוח קוד שוב" מופיע 30 שניות אחרי השליחה האחרונה (לפני כן ספירה לאחור,
    כדי שלא ילחצו שלוש פעמים ברצף), ועובר באותו מסלול כמו השליחה הראשונה.
  */
  const RESEND_AFTER = 30;
  const [sentAt, setSentAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (stage !== "otp" || sentAt === null) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [stage, sentAt]);
  const resendIn = sentAt === null ? 0 : Math.max(0, RESEND_AFTER - Math.floor((now - sentAt) / 1000));

  async function handleSend(resend = false) {
    if (PHONE_TEST_NUMBER && phoneToE164(phone) === PHONE_TEST_NUMBER) { setStage("otp"); setSentAt(Date.now()); return; }
    setLoading(true);
    setError(null);
    const err = await sendPhoneOtp(phoneToE164(phone));
    setLoading(false);
    obEvent("otp_sent", err ? { ok: false, error: String(err).slice(0, 80), resend } : { ok: true, resend });
    if (err) { setError(err); setEscape(true); return; }
    setSentAt(Date.now());
    setNow(Date.now());
    if (resend) setCode("");
    setStage("otp");
  }

  async function handleVerify() {
    if (PHONE_TEST_NUMBER && phoneToE164(phone) === PHONE_TEST_NUMBER) {
      if (code.trim() !== PHONE_TEST_CODE) { setError("קוד שגוי"); return; }
      onDone();
      return;
    }
    setLoading(true);
    setError(null);
    const err = await verifyPhoneOtp(phoneToE164(phone), code.trim());
    setLoading(false);
    if (err) { obEvent("otp_failed", { error: String(err).slice(0, 80) }); setError(err); return; }
    obEvent("otp_verified");
    /*
     * הרשמה = "אני חדש/ה" (11.12, סקירת קוד): מה שהדפדפן הזה צבר לפני כן — התקדמות
     * אנונימית או של מישהו אחר (מחשב במרכז, טלפון של אח) — **לא** מתאחד לתוך הנרשם/ת.
     * איחוד של עבודה אנונימית קורה רק דרך השער ⇐ /login (אותו אדם שחוזר להתחבר).
     * נשמרים: הטיוטה שבאמצע, ומאיפה הגיע/ה (רכז/ת, שורה בלוח, קוהורט).
     */
    try { localStorage.removeItem("prev-anon-uid"); } catch { /* ignore */ }
    clearParticipantState(["onboarding-draft", "assigned-coord", "board-ref", "cohort", "sms-help-shown"]);
    onDone();
  }

  return (
    <div className="flex flex-col items-center gap-6 px-[22px] py-10 text-center">
      <div
        className="w-[72px] h-[72px] rounded-full flex items-center justify-center"
        style={{ background: "rgba(2,62,138,0.08)", border: "2px solid rgba(2,62,138,0.25)" }}
      >
        <svg width="26" height="32" viewBox="0 0 26 32" fill="none">
          <rect x="2" y="2" width="22" height="28" rx="3" stroke="#023e8a" strokeWidth="2.5" />
          <line x1="10" y1="26" x2="16" y2="26" stroke="#023e8a" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      </div>

      <div>
        <div className="text-[24px] text-navy" style={HEEBO}>
          {stage === "phone" ? "עוד דבר אחד, " + firstName : g(gender, "הזן את הקוד שקיבלת", "הזיני את הקוד שקיבלת", "הזן/י את הקוד שקיבלת")}
        </div>
        <div className="text-[14px] mt-2" style={{ color: "rgba(0,0,0,0.5)" }}>
          {stage === "phone"
            ? g(gender,
                "מספר הטלפון שומר לך את המקום — כדי שתחזור בדיוק לאיפה שהיית, ושנמצא אותך",
                "מספר הטלפון שומר לך את המקום — כדי שתחזרי בדיוק לאיפה שהיית, ושנמצא אותך",
                "מספר הטלפון שומר את המקום — כדי לחזור בדיוק לאיפה שהיית, ושנמצא אותך")
            : `שלחנו קוד אימות למספר ${phoneToE164(phone)}`}
        </div>
      </div>

      <div className="w-full flex flex-col gap-3">
        {!supabaseReady && (
          <div className="text-[13px] rounded-xl px-4 py-3 text-right" style={{ background: "rgba(192,57,43,0.08)", color: "#c0392b" }}>
            החיבור ל-Supabase עדיין לא מוגדר — אימות טלפון לא זמין כרגע.
          </div>
        )}

        {stage === "phone" ? (
          <>
            <div className="flex gap-2" dir="ltr">
              <div
                className="flex items-center px-3 rounded-xl border shrink-0"
                style={{ borderColor: "rgba(2,62,138,0.18)", background: "rgba(2,62,138,0.04)" }}
              >
                <span className="text-[15px] font-bold" style={{ color: "#023e8a" }}>+972</span>
              </div>
              <input
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                dir="ltr"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && phoneValid) handleSend(); }}
                placeholder="50-1234567"
                autoFocus
                className="flex-1 min-w-0 border rounded-xl px-4 py-3 text-[15px] outline-none bg-white tracking-wide"
                style={{ borderColor: phone ? "rgba(2,62,138,0.35)" : "rgba(2,62,138,0.18)", color: "#1c1c1c" }}
              />
            </div>
            {phoneHint && !error && <div className="text-[12.5px] text-right" style={{ color: "#b45309" }}>מספר נייד מתחיל ב-05 — כדאי לבדוק את המספר</div>}
            {error && <div className="text-[12.5px] text-right" style={{ color: "#c0392b" }}>{error}</div>}
            <Button variant="primary" onClick={() => handleSend()} disabled={!phoneValid || loading || !supabaseReady}>
              {loading ? "שולח..." : "שליחת קוד אימות"}
            </Button>
          </>
        ) : (
          <>
            {/* מקלדת מספרית + מילוי אוטומטי מה-SMS באנדרואיד (14.12). ה-placeholder
                הראה 5 ספרות (זלג מ-PHONE_TEST_CODE) בזמן שהקוד האמיתי הוא 6 */}
            <TextInput value={code} onChange={setCode} placeholder="123456" dir="ltr"
              inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]*" />
            {error && <div className="text-[12.5px] text-right" style={{ color: "#c0392b" }}>{error}</div>}
            <Button variant="primary" onClick={handleVerify} disabled={!codeValid || loading}>
              {loading ? "מאמת..." : "אימות והמשך"}
            </Button>
            {resendIn > 0 ? (
              <div className="text-[12.5px]" style={{ color: "rgba(0,0,0,0.4)" }}>
                לא הגיע? אפשר לבקש קוד חדש בעוד {resendIn} שנ׳
              </div>
            ) : (
              <button
                type="button"
                onClick={() => handleSend(true)}
                disabled={loading}
                className="text-[13px] font-bold"
                style={{ color: "#023e8a" }}
              >
                {loading ? "שולח..." : "לשלוח קוד שוב"}
              </button>
            )}
            <button
              type="button"
              onClick={() => { setStage("phone"); setCode(""); setError(null); }}
              className="text-[13px] font-bold"
              style={{ color: "rgba(0,0,0,0.4)" }}
            >
              שינוי מספר טלפון
            </button>
          </>
        )}

        {/*
          ⚠️ **אין יותר דילוג** (נתי, 12.10). מי שלא מאמת טלפון לא מסיים הרשמה.
          הדילוג נולד כשה-019 לא עבד, והפך לסיבה שאנשים נרשמו אנונימיים —
          ואז, כשאימתו בדפדפן אחר, נוצר להם משתמש ריק וההתקדמות נעלמה.
          במקומו: אדם. כפתור וואטסאפ לרכז/ת ומייל אליו/ה עם הטלפון שהוקלד.
        */}
        {escape && <SmsHelp phone={phone} name={firstName} where="הרשמה" />}
      </div>
    </div>
  );
}

// ─── Main ─────────────────────────────────────────────────────────────────────
export default function OnboardingPage() {
  const router = useRouter();
  const [step, setStep] = useState<Step>(0);
  const obStages = useJourneyStages();
  useEffect(() => { obEvent("onboarding_step", { step, name: STEP_NAMES[step] }); }, [step]);

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [gender, setGender] = useState<Gender>("");
  const [age, setAge] = useState("");
  // שירות — עובדות שגוזרות זכאות: סוג, תאריך שחרור, מילואים פעיל (נתי 23.8)
  const [service, setService] = useState("");
  const [discharge, setDischarge] = useState("");
  const [miluim, setMiluim] = useState(false);
  // היישוב המדויק — פותח את פריפריה 45 (נקבעת לפי כתובת מגורים)
  const [city, setCity] = useState("");
  const [region, setRegion] = useState("");
  const [score, setScore] = useState(5);
  const [blockers, setBlockers] = useState<string[]>([]);

  /*
    ── טיוטה: טעינה מחדש לא מוחקת את ההרשמה (QA 16.10) ──────────────────────
    מסך הטלפון הוא בדיוק הרגע שבו יוצאים לקרוא את ה-SMS — ובטלפון, ובמיוחד
    בדפדפן של וואטסאפ, הדף נטען מחדש כשחוזרים. עד היום זה החזיר למסך הפתיחה
    עם כל השדות ריקים. הטיוטה נשמרת בכל שינוי ונמחקת בסיום (handleDone).
  */
  const DRAFT = "onboarding-draft";
  const [draftLoaded, setDraftLoaded] = useState(false);
  useEffect(() => {
    try {
      if (!localStorage.getItem("onboarding-done") && !new URLSearchParams(window.location.search).has("step")) {
        const d = JSON.parse(localStorage.getItem(DRAFT) ?? "null");
        if (d) {
          setFirstName(d.firstName ?? ""); setLastName(d.lastName ?? ""); setGender(d.gender ?? "");
          setAge(d.age ?? ""); setService(d.service ?? ""); setDischarge(d.discharge ?? "");
          setMiluim(!!d.miluim); setCity(d.city ?? ""); setRegion(d.region ?? "");
          setScore(d.score ?? 5); setBlockers(d.blockers ?? []);
          if (typeof d.step === "number" && d.step > 0) setStep(d.step as Step);
        }
      }
    } catch { /* טיוטה פגומה — מתחילים נקי */ }
    setDraftLoaded(true);
  }, []);
  useEffect(() => {
    if (!draftLoaded) return;
    try {
      if (localStorage.getItem("onboarding-done")) return;
      localStorage.setItem(DRAFT, JSON.stringify({ step, firstName, lastName, gender, age, service, discharge, miluim, city, region, score, blockers }));
    } catch { /* ignore */ }
  }, [draftLoaded, step, firstName, lastName, gender, age, service, discharge, miluim, city, region, score, blockers]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const q = new URLSearchParams(window.location.search);
      if (q.get("reset") === "1") {
        localStorage.removeItem("onboarding-done");
        return;
      }
      // קפיצה ישירה למסך לבדיקה — ?step=6 מגיע ישר לאימות טלפון (כמו ?demo בשאר המסכים)
      /*
        ⚠️ QA 16.10: Number(null) הוא 0 — כלומר בלי ?step זה "קפץ" לשלב 0 בכל
        טעינה וחזר מכאן. לכן הטיוטה התאפסה, **וההפניה של משתתף רשום אף פעם לא
        רצה** — רשום שנחת כאן ראה "יאללה, מתחילים". קופצים רק כשיש ?step.
      */
      const jumpRaw = q.get("step");
      const jump = jumpRaw === null ? -1 : Number(jumpRaw);
      if (jump >= 0 && jump <= 6) {
        setStep(jump as Step);
        return;
      }
      if (localStorage.getItem("onboarding-done")) {
        router.replace("/");
        return;
      }
      /*
        ⚠️ דפדפן ריק אינו אדם חדש (QA 16.10). משתתף רשום שהגיע לכאן מדפדפן
        אחר ראה "יאללה, מתחילים" — ואם היה ממלא שוב, היה דורס את הפרטים שלו.
        אם יש זהות, שואלים את השרת לפני שמציגים הרשמה.
      */
      pullState().then(() => {
        if (localStorage.getItem("onboarding-done") || localStorage.getItem("user-name")) router.replace("/");
      }).catch(() => {});
    }
  }, [router]);

  function handleDone() {
    localStorage.setItem("onboarding-done", "1");
    localStorage.removeItem(DRAFT);
    localStorage.setItem("user-name", firstName.trim());
    /* שם המשפחה לטופס הקביעה ב-Cal (14.12) — עד היום הטופס קיבל רק שם פרטי */
    localStorage.setItem("user-lastname", lastName.trim());
    const derivedAge = Math.floor((Date.now() - new Date(age).getTime()) / (365.25 * 24 * 3600 * 1000));
    try {
      localStorage.setItem("user-gender", gender);
      localStorage.setItem("birth-date", age);
      localStorage.setItem("service-status", service);
      localStorage.setItem("home-city", city.trim());
      if (discharge) localStorage.setItem("discharge-date", discharge);
      localStorage.setItem("miluim-active", miluim ? "1" : "0");
    } catch { /* ignore */ }
    // צד שרת בלי מיגרציה: האירוע נושא הכל, ומסך הרכזת גוזר משם
    logEvent("profile", { birthDate: age, service, city: city.trim(), discharge, miluim: miluim ? "1" : "0" });
    saveOnboarding({
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      gender: gender || "other",
      age: derivedAge,
      region,
      city: city.trim(),
      techInterestScore: score,
      blockers,
    });
    // ישר לקביעת הפגישה — לא לדשבורד. שיא המוטיבציה הוא רגע הבקשה הנכון,
    // והדשבורד הוא מסך של מי שכבר יש לו מסע (החלטת נתי 20.8)
    router.push("/contact?m=1&welcome=1");
  }

  /*
    ── "חזרה" של הטלפון (14.12, סקירת UX) ──────────────────────────────────────
    כל ההרשמה הייתה כתובת אחת, ולכן Back מכל שלב יצא מהאפליקציה (בדפדפן של
    וואטסאפ — חזרה לצ'אט). הטיוטה שרדה, אבל האדם לא ידע את זה. עכשיו כל שלב
    הוא רשומה בהיסטוריה — **ב-state בלבד, בלי ?step בכתובת**: `?step` הוא קפיצת
    בדיקה שעוקפת את טעינת הטיוטה ואת ההפניה של מי שכבר רשום (QA 16.10), ורענון
    עם ?step בכתובת היה מחזיר את שני הבאגים האלה. Next מוסיף ל-state את המפתחות
    שלו כשקוראים ל-pushState, לכן פורשים את ה-state הקיים ומוסיפים obStep.
  */
  const fromPop = useRef(false);
  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      const s = (e.state as { obStep?: unknown } | null)?.obStep;
      if (typeof s === "number" && s >= 0 && s <= 6) { fromPop.current = true; setStep(s as Step); }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  useEffect(() => {
    if (fromPop.current) { fromPop.current = false; return; }
    try {
      const cur = (window.history.state ?? {}) as { obStep?: unknown };
      if (cur.obStep === step) return;
      if (typeof cur.obStep !== "number") window.history.replaceState({ ...cur, obStep: step }, "");
      else window.history.pushState({ ...cur, obStep: step }, "");
    } catch { /* ignore */ }
  }, [step]);

  function goBack() {
    setStep((s) => (s - 1) as Step);
  }

  const header = <OnboardingHeader step={step} onBack={goBack} />;

  const stepContent = (
    <>
      {step === 0 && <Step0 onNext={() => setStep(1)} />}
      {step === 1 && (
        <Step1
          firstName={firstName} setFirstName={setFirstName}
          lastName={lastName} setLastName={setLastName}
          gender={gender} setGender={setGender}
          age={age} setAge={setAge}
          region={region} setRegion={setRegion}
          city={city} setCity={setCity}
          service={service} setService={setService}
          discharge={discharge} setDischarge={setDischarge}
          miluim={miluim} setMiluim={setMiluim}
          onNext={() => setStep(2)}
        />
      )}
      {step === 2 && (
        <Step2
          firstName={firstName} gender={gender}
          score={score} setScore={setScore}
          onNext={() => setStep(3)}
        />
      )}
      {step === 3 && (
        <Step3
          firstName={firstName} gender={gender}
          blockers={blockers} setBlockers={setBlockers}
          onNext={() => setStep(4)}
        />
      )}
      {step === 4 && (
        <Step4 firstName={firstName} gender={gender} blockers={blockers} onDone={handleDone} />
      )}
    </>
  );

  const brandingTitle = g(gender, "מצא את המסלול שלך להייטק", "מצאי את המסלול שלך להייטק", "מצא/י את המסלול שלך להייטק");
  const brandingDesc = g(
    gender,
    "תוכנית טק-קריירה מלווה צעירים ממשפחות יוצאי אתיופיה למסלולי לימוד בהייטק.",
    "תוכנית טק-קריירה מלווה צעירות ממשפחות יוצאי אתיופיה למסלולי לימוד בהייטק.",
    "תוכנית טק-קריירה מלווה צעירים ממשפחות יוצאי אתיופיה למסלולי לימוד בהייטק."
  );

  // Step 0 desktop: full navy hero centered
  if (step === 0) {
    return (
      <>
        {/* Mobile */}
        <div className="md:hidden w-full max-w-[390px] min-h-screen bg-card flex flex-col shadow-[0_20px_50px_rgba(2,62,138,0.16)]">
          <div className="flex-1 overflow-y-auto">
            <Step0 onNext={() => setStep(1)} />
          </div>
        </div>
        {/* Desktop */}
        <div className="hidden md:flex w-full min-h-screen">
          {/* Left: navy hero */}
          <div className="w-1/2 bg-navy text-white flex flex-col justify-center px-16">
            <div className="text-[11px] opacity-40 font-bold uppercase tracking-widest mb-8">techcareerly</div>
            <div className="text-[48px] leading-[1.1] mb-6" style={HEEBO}>
              נמאס לך לשמוע<br />
              <span style={{ color: "#fb8500" }}>&quot;הייטק זה לא בשבילך&quot;?</span>
            </div>
            <div className="text-[16px] leading-relaxed mb-8" style={{ opacity: 0.75 }}>
              אנחנו כאן בדיוק בשביל זה. תהליך מובנה, רכז/ת אישי/ת, ומסלול לימודים שמתאים לך — לא לכולם.
            </div>
          </div>
          {/* Right: journey + CTA */}
          <div className="w-1/2 bg-cream flex items-center justify-center p-12">
            <div className="w-full max-w-[400px]">
              <div className="text-[11px] font-bold uppercase tracking-widest mb-6" style={{ color: "rgba(0,0,0,0.35)" }}>
                התהליך שלנו — {obStages.length} שלבים
              </div>
              <div className="mb-6">
                <JourneyMap stages={obStages} />
              </div>
              <div className="text-[13px] mb-8" style={{ color: "rgba(0,0,0,0.45)" }}>
                כל שלב בקצב שלך, עם רכז/ת לאורך כל הדרך
              </div>
              <Button variant="orange" onClick={() => setStep(1)}>יאללה, מתחילים</Button>
              <Link
                href="/login"
                className="block text-center text-[13px] font-bold mt-4"
                style={{ color: "#023e8a", opacity: 0.6 }}
              >
                כבר יש לך חשבון? כניסה עם טלפון
              </Link>
            </div>
          </div>
        </div>
      </>
    );
  }

  // Step 4 desktop: centered card, no sidebar
  if (step === 4) {
    return (
      <>
        {/* Mobile */}
        <div className="md:hidden w-full max-w-[390px] min-h-screen bg-card flex flex-col shadow-[0_20px_50px_rgba(2,62,138,0.16)]">
          <div className="flex-1 overflow-y-auto">
            <Step4 firstName={firstName} gender={gender} blockers={blockers} onDone={() => setStep(5)} />
          </div>
        </div>
        {/* Desktop */}
        <div className="hidden md:flex w-full min-h-screen bg-cream items-center justify-center p-10">
          <div className="w-full max-w-[480px] bg-card rounded-2xl overflow-hidden" style={{ boxShadow: "0 8px 32px rgba(2,62,138,0.12)" }}>
            <Step4 firstName={firstName} gender={gender} blockers={blockers} onDone={() => setStep(5)} />
          </div>
        </div>
      </>
    );
  }

  // Step 5 — Wizard Tour → אימות טלפון (שלב 6), לא ישר לסיום
  if (step === 5) {
    return (
      <>
        {/* Mobile */}
        <div className="md:hidden w-full max-w-[390px] min-h-screen flex flex-col shadow-[0_20px_50px_rgba(2,62,138,0.16)]">
          <div className="flex-1 overflow-y-auto">
            <WizardTour gender={gender} onDone={() => setStep(6)} />
          </div>
        </div>
        {/* Desktop */}
        <div className="hidden md:flex w-full min-h-screen bg-cream items-center justify-center p-10">
          <div className="w-full max-w-[480px] rounded-2xl overflow-hidden" style={{ boxShadow: "0 8px 32px rgba(2,62,138,0.12)" }}>
            <WizardTour gender={gender} onDone={() => setStep(6)} />
          </div>
        </div>
      </>
    );
  }

  // Step 6 — אימות טלפון: הצעד האחרון ממש לפני קביעת פגישה 1
  if (step === 6) {
    return (
      <>
        {/* Mobile */}
        <div className="md:hidden w-full max-w-[390px] min-h-screen bg-card flex flex-col shadow-[0_20px_50px_rgba(2,62,138,0.16)]">
          <div className="flex-1 overflow-y-auto">
            <StepPhone firstName={firstName} gender={gender} onDone={handleDone} />
          </div>
        </div>
        {/* Desktop */}
        <div className="hidden md:flex w-full min-h-screen bg-cream items-center justify-center p-10">
          <div className="w-full max-w-[480px] bg-card rounded-2xl overflow-hidden" style={{ boxShadow: "0 8px 32px rgba(2,62,138,0.12)" }}>
            <StepPhone firstName={firstName} gender={gender} onDone={handleDone} />
          </div>
        </div>
      </>
    );
  }

  // Steps 1–3: sidebar + form
  return (
    <>
      {/* Mobile */}
      <div className="md:hidden w-full max-w-[390px] min-h-screen bg-card flex flex-col shadow-[0_20px_50px_rgba(2,62,138,0.16)]">
        {header}
        <div className="flex-1 overflow-y-auto">{stepContent}</div>
      </div>

      {/* Desktop */}
      <div className="hidden md:flex w-full min-h-screen">
        {/* Branding panel */}
        <aside className="w-[400px] shrink-0 bg-navy text-white flex flex-col justify-center px-14">
          <div className="text-[10px] uppercase tracking-widest opacity-40 font-bold mb-10">techcareerly</div>
          <div className="text-[30px] leading-tight mb-4" style={HEEBO}>{brandingTitle}</div>
          <div className="text-[15px] leading-relaxed mb-10" style={{ opacity: 0.65 }}>{brandingDesc}</div>
          {["הכרת עולם הטק", "התאמת מסלול אישי", "ליווי עד רישום"].map((item) => (
            <div key={item} className="flex items-center gap-3 mb-4">
              <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: "#fb8500" }} />
              <div className="text-[14px]" style={{ opacity: 0.8 }}>{item}</div>
            </div>
          ))}
        </aside>

        {/* Form panel */}
        <main className="flex-1 bg-cream flex items-center justify-center p-10 overflow-y-auto">
          <div className="w-full max-w-[480px] bg-card rounded-2xl overflow-hidden" style={{ boxShadow: "0 8px 32px rgba(2,62,138,0.12)" }}>
            {header}
            {stepContent}
          </div>
        </main>
      </div>
    </>
  );
}
