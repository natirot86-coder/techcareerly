"use client";
import { useState, useEffect } from "react";
import Link from "next/link";
import BottomNav from "@/components/ui/BottomNav";
import JourneyStrip from "@/components/ui/JourneyStrip";
import { completedTastes, startedTastes, tastesNeeded, fastTrackDomain, TASTES_FOR_MEETING_2 } from "@/lib/tastes";

const HEEBO = { fontFamily: "'Heebo', sans-serif", fontWeight: 900 };
const ORANGE = "#fb8500";
const NAVY = "#023e8a";

const DOMAINS = [
  { id: "code",      badge: "פ",  label: "פיתוח תוכנה",      desc: "בונים אפליקציות, אתרים ומערכות",         color: "#3b82f6", img: "/domains/domain-code.jpeg" },
  { id: "data",      badge: "ד",  label: "דאטה ואנליטיקס",   desc: "מוצאים תובנות בתוך ים של מידע",           color: "#0d9488", img: "/domains/domain-data.jpeg" },
  { id: "networks",  badge: "ר",  label: "רשתות ותקשורת",    desc: "בונים את התשתית שמחזיקה את האינטרנט",     color: "#2563eb", img: "/domains/domain-networks.jpeg" },
  { id: "hardware",  badge: "ח",  label: "חומרה ואלקטרוניקה", desc: "בונים את הכרטיסים, השבבים והמכשירים עצמם", color: "#7c2d12", img: "/domains/domain-code.jpeg" },
  { id: "cyber",     badge: "ס",  label: "סייבר",             desc: "מגנים על מידע ומערכות מפני תקיפות",       color: "#dc2626", img: "/domains/domain-cyber.jpeg" },
  { id: "ai",        badge: "AI", label: "AI ובינה מלאכותית", desc: "מלמדים מחשבים לחשוב ולהחליט",             color: "#7c3aed", img: "/domains/domain-ai.jpeg" },
  { id: "ux",        badge: "UX", label: "עיצוב UX/UI",       desc: "יוצרים חוויות שמרגישות נכון",             color: "#db2777", img: "/domains/domain-ux.jpeg" },
  { id: "marketing", badge: "ש",  label: "שיווק דיגיטלי",    desc: "מחברים מוצרים לאנשים הנכונים",            color: "#f97316", img: "/domains/domain-marketing.jpeg" },
  { id: "qa",        badge: "QA", label: "בדיקות תוכנה",     desc: "תופסים באגים לפני שהלקוחות מוצאים אותם", color: "#d97706", img: "/domains/domain-qa.jpeg" },
];

function MeetingCard({ doneCount }: { doneCount: number }) {
  /* מסלול מקוצר (9.12): טעימה אחת במקום שתיים — ההגדרה ב-tastes.ts */
  const need = typeof window !== "undefined" ? tastesNeeded(localStorage) : TASTES_FOR_MEETING_2;
  const unlocked = doneCount >= need;

  const copyByState = [
    need === 0
      ? "כבר סגרת על תחום, ומסלולי הלימוד פתוחים לך. הטעימות כאן אם תרצה/י לבדוק את עצמך — 20 דקות, בלי מבחן."
      :"שיחה בלי טעימות = 20 דקות של 'לא יודע מה אני רוצה'. שיחה אחרי לפחות 2 טעימות = שיחה שמגיעה לאיפשהו — וכל טעימה נוספת מחדדת.",
    "כמעט שם — עוד טעימה אחת ואפשר לדבר ברצינות.",
    "אפשר לקבוע — וכל טעימה נוספת תחדד את הבחירה בפגישה.",
  ];
  const copy = doneCount === 0 ? copyByState[0] : doneCount === 1 ? copyByState[1] : copyByState[2];

  return (
    <div
      className="mb-4 rounded-2xl overflow-hidden transition-all duration-300"
      style={{
        background: unlocked ? "rgba(251,133,0,0.06)" : "#fff",
        border: unlocked ? "1.5px solid rgba(251,133,0,0.4)" : "1px solid rgba(0,0,0,0.08)",
        boxShadow: unlocked ? "0 2px 16px rgba(251,133,0,0.12)" : "0 1px 6px rgba(0,0,0,0.05)",
      }}
    >
      {/* Card body */}
      <div className="px-4 pt-4 pb-3">
        <div className="flex items-center justify-between mb-2.5">
          {/* Title */}
          <div className="flex items-center gap-2">
            <span className="text-[18px]">{unlocked ? "🎯" : "🔒"}</span>
            <div className="text-[14px]" style={{ ...HEEBO, color: unlocked ? "#92400e" : "rgba(0,0,0,0.55)" }}>
              שיחה עם הרכז/ת
            </div>
          </div>
          {/*
            ריבוע לכל תחום עם טעימה אמיתית (4 היום) — לא רק למינימום.
            שני ריבועים אמרו "המשימה היא 2" והסלילו לעצור שם; קו הסף אחרי
            השניים הראשונים אומר את שתי האמיתות: 2 פותחות, השאר מחדדות.
          */}
          <div className="flex items-center gap-1.5">
            {[0, 1].map((i) => {
              const filled = doneCount > i;
              return (
                <div
                  key={i}
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-[12px] font-black transition-all duration-300"
                  style={{
                    background: filled ? ORANGE : "rgba(0,0,0,0.07)",
                    color: "white",
                  }}
                >
                  {filled ? "✓" : ""}
                </div>
              );
            })}
            <div className="w-px h-6 mx-1" style={{ background: "rgba(0,0,0,0.18)" }} />
            {[2, 3].map((i) => {
              const filled = doneCount > i;
              return (
                <div
                  key={i}
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-[12px] font-black transition-all duration-300"
                  style={{
                    background: filled ? ORANGE : "rgba(0,0,0,0.055)",
                    color: "white",
                    border: filled ? "none" : "1px dashed rgba(0,0,0,0.12)",
                  }}
                >
                  {filled ? "✓" : ""}
                </div>
              );
            })}
          </div>
        </div>

        <div className="text-[10.5px] mb-1 text-left" style={{ color: "rgba(0,0,0,0.35)" }}>
          {need === 0 ? "הפגישה פתוחה — הרכז/ת כבר פתח/ה לך את מסלולי הלימוד" : "לפחות שתי טעימות פותחות את הפגישה · וכל אחת נוספת מחדדת"}
        </div>

        <div className="text-[12px] leading-[1.65]" style={{ color: "rgba(0,0,0,0.45)" }}>
          {copy}
        </div>
      </div>

      {/* Button */}
      {unlocked ? (
        <Link
          href="/explore/results"
          className="block w-full py-3.5 text-center font-black text-[14px] text-white transition-all active:scale-[0.98]"
          style={{ background: ORANGE, ...HEEBO }}
        >
          הכנה לפגישה עם הרכז/ת ←
        </Link>
      ) : (
        <div
          className="py-3.5 text-center text-[12.5px] font-bold"
          style={{ background: "rgba(0,0,0,0.04)", color: "rgba(0,0,0,0.22)" }}
        >
          {need - doneCount === 1 ? "נפתח אחרי עוד טעימה אחת" : `נפתח אחרי ${Math.max(0, need - doneCount)} טעימות נוספות`}
        </div>
      )}
    </div>
  );
}

const DOMAIN_HE_SHORT: Record<string, string> = Object.fromEntries(DOMAINS.map(d => [d.id, d.label]));

export default function ExplorePage() {
  const [completed, setCompleted] = useState<string[]>([]);
  /* מסלול מקוצר (9.12) — התחום שהרכז/ת סימן/ה; משנה את הנוסח, לא את הכרטיסים */
  const [fastTrack, setFastTrack] = useState<string | null>(null);
  /** מי שהתחיל/ה ולא סיים/ה — "נשאר רק הסיכום" אחרי התעלומה, אחרת "התחלת" (22.11) */
  const [partial, setPartial] = useState<Record<string, "summary" | "started">>({});

  useEffect(() => {
    setFastTrack(fastTrackDomain(localStorage));
    setCompleted(completedTastes(localStorage));
    const p: Record<string, "summary" | "started"> = {};
    for (const d of startedTastes(localStorage)) {
      try { p[d] = JSON.parse(localStorage.getItem(`${d}-journey`) || "{}").mystery ? "summary" : "started"; }
      catch { p[d] = "started"; }
    }
    setPartial(p);
  }, []);

  return (
    <div className="min-h-screen flex flex-col" style={{ background: "#fbf9f5" }}>
      {/* Header */}
      <div className="bg-navy text-white px-[22px] md:px-12 pt-[26px] pb-[30px] shrink-0">
        <div className="max-w-[900px] mx-auto">
          <Link href="/dashboard" className="text-[12px] font-bold block mb-5" style={{ opacity: 0.6 }}>
            ← חזרה למסע
          </Link>
          <div className="text-[30px] md:text-[36px] leading-tight" style={HEEBO}>טעימות הייטק</div>
          <div className="text-[13.5px] mt-[6px]" style={{ opacity: 0.72 }}>
            בחר/י מה מסקרן — נסה/י טעימה קצרה, תגלה/י מה מדבר אליך
          </div>
        </div>
      </div>

      <JourneyStrip current={3} phaseLabel="טעימות הייטק" />

      <div className="max-w-[900px] mx-auto w-full px-[22px] md:px-12">

        {/* How it works */}
        {/* האיור בגדול למעלה, הטקסט מתחת — כמו כרטיסי הכתבות (נתי 27.8) */}
        <div
          className="mt-5 mb-4 rounded-2xl overflow-hidden"
          style={{ background: "#fff", border: "1px solid rgba(0,0,0,0.07)", boxShadow: "0 2px 10px rgba(0,0,0,0.04)" }}
        >
          <img src="/domains/gelateria.jpeg" alt="" className="w-full object-cover"
            style={{ aspectRatio: "16/6", objectPosition: "center 72%" }} />
          <div className="px-4 py-3.5 text-[13px] leading-[1.75]" style={{ color: "rgba(0,0,0,0.55)" }}>
            <span className="font-bold" style={{ color: "rgba(0,0,0,0.7)" }}>בגלידריה חדשה — טועמים לפני שמזמינים.</span>{" "}
            קריירה? אותו דבר: כל כרטיס הוא טעימה אמיתית מהתחום (~20 דקות של עשייה, לא קריאה).
            <span className="font-bold" style={{ color: "rgba(0,0,0,0.7)" }}>{fastTrack
              ? ` כבר בחרת כיוון — ${DOMAIN_HE_SHORT[fastTrack] ?? fastTrack} — ומסלולי הלימוד כבר פתוחים לך. הטעימות כאן אם מתחשק לבדוק, בלי חובה.`
              : " התחילו ממה שסיקרן אתכם — לפחות שתי טעימות — כדי שיהיה את מה להשוות, וכל אחת נוספת מחדדת."}</span>{" "}
            אין סדר נכון, אין בוחן, ואי אפשר לטעות 😄
          </div>
        </div>

        {/* Meeting card — always visible, locks/unlocks at 2 */}
        {/* מסלול מקוצר (9.12): הצעד הבא הוא מסלולי הלימוד, לא עוד טעימה — אז הוא ראשון במסך */}
        {fastTrack && (
          <Link href="/paths" className="block rounded-2xl p-4 mb-4"
            style={{ background: "linear-gradient(135deg, #023e8a, #0353b5)", color: "#fff", textDecoration: "none" }}>
            <div className="text-[11px] font-bold" style={{ opacity: 0.8 }}>⚡ מסלול מקוצר</div>
            <div className="text-[16px] font-black mt-0.5">למסלולי הלימוד ב{DOMAIN_HE_SHORT[fastTrack] ?? fastTrack} ←</div>
            <div className="text-[12px] mt-1" style={{ opacity: 0.85 }}>הרכז/ת פתח/ה לך את השלב הבא. הטעימות למטה נשארות פתוחות אם תרצה/י.</div>
          </Link>
        )}
        <MeetingCard doneCount={completed.length} />

      </div>

      {/* Domain cards */}
      <div className="flex-1 max-w-[900px] mx-auto w-full px-4 md:px-12 pb-24">
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3 md:gap-4">
          {DOMAINS.map((domain) => {
            const isDone = completed.includes(domain.id);
            return (
              <Link key={domain.id} href={`/explore/${domain.id}`} className="block h-full">
                <div
                  className="rounded-2xl overflow-hidden flex flex-col h-full transition-all duration-150 active:scale-[0.97]"
                  style={{
                    background: isDone ? `${domain.color}10` : "#fff",
                    border: isDone ? `1.5px solid ${domain.color}55` : "1px solid rgba(2,62,138,0.06)",
                    boxShadow: isDone ? "none" : "0 2px 14px rgba(2,62,138,0.07)",
                  }}
                >
                  {/* Image */}
                  <div className="relative w-full" style={{ aspectRatio: "16/9", overflow: "hidden" }}>
                    <img
                      src={domain.img}
                      alt={domain.label}
                      className="w-full h-full object-cover"
                    />
                    {isDone && (
                      <div
                        className="absolute top-2 left-2 w-[22px] h-[22px] rounded-full flex items-center justify-center text-white text-[11px] font-black"
                        style={{ background: domain.color }}
                      >
                        ✓
                      </div>
                    )}
                  </div>
                  {/* Text */}
                  <div className="p-3 flex flex-col gap-[6px] flex-1">
                    <div className="text-[14px] text-navy leading-tight" style={HEEBO}>{domain.label}</div>
                    <div className="text-[11px] leading-[1.5] flex-1" style={{ color: "rgba(0,0,0,0.45)" }}>{domain.desc}</div>
                    <div
                      className="text-[11px] font-bold"
                      style={{ color: isDone ? domain.color : partial[domain.id] ? "#c2410c" : "rgba(0,0,0,0.22)" }}
                    >
                      {isDone ? "✓ עשית — כניסה חוזרת"
                        : partial[domain.id] === "summary" ? "נשאר רק הסיכום — 5 דק' ←"
                        : partial[domain.id] === "started" ? "התחלת — להמשיך ←"
                        : "לטעימה →"}
                    </div>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      </div>

      <BottomNav />
    </div>
  );
}
