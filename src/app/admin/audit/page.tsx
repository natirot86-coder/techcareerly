"use client";
/**
 * /admin/audit — דף הבקרה למשרד העבודה (14.12.2026, נתי).
 *
 * גורם בקרה חיצוני (חברת הבקרה של משרד העבודה) רואה **מספרים בלבד**: כמה התחילו, כמה נרשמו
 * ללימודים, מול היעד השנתי — לפי חודש. בלי שמות, בלי טלפונים, בלי מה שהרכזות חושבות.
 * המקור: אותו חישוב שכותב את לוח הניהול במאנדיי כל בוקר (`computeDashboard`) — מספר אחד
 * לכולם. תפקיד `auditor` רואה רק את הדף הזה (התפריט והשרת אוכפים); מנהלת ובעלים רואים אותו
 * כדי לדעת מה הבקרה רואה. ⏳ רשימה שמית — רק אם המשרד יבקש (החלטת נתי: "נתחיל במספרים").
 */
import { useEffect, useState } from "react";
import { coordinatorAuthHeaders } from "@/lib/coordinatorAuth";

const NAVY = "#023e8a";
const HEEBO = { fontFamily: "'Heebo', sans-serif" } as const;
type Month = { month: string; starts: number | null; startsQuota: number | null; startsGap: number | null; enrolled: number | null;
  enrollQuota: number | null; enrollGap: number | null; firstCalls: number | null; callsNoAnswer?: number | null; medianWait: number | null; waitingNow: number | null;
  noAnswerNow: number | null; locked: boolean | null; updated: string | null };
type Data = { generatedAt: string; program: { yearStart: string; yearEnd: string; target: { starts: number; enrolled: number } };
  months: Month[]; totals: { starts: number; enrolled: number; firstCalls: number; callsNoAnswer?: number; notFit?: { status: string; count: number }[] }; notes?: { enrolledReportOnly?: number }; viewer: { role: string; name: string | null } };

const HE_MONTHS = ["ינואר", "פברואר", "מרץ", "אפריל", "מאי", "יוני", "יולי", "אוגוסט", "ספטמבר", "אוקטובר", "נובמבר", "דצמבר"];
const monthHe = (ym: string) => { const [y, m] = ym.split("-").map(Number); return `${HE_MONTHS[m - 1]} ${y}`; };
const n = (v: number | string | null | undefined) => (v === null || v === undefined || v === "" ? "—" : Number(v).toLocaleString("he-IL"));
const gap = (v: number | null) => v === null ? "—" : v > 0 ? `+${n(v)}` : n(v);
const gapColor = (v: number | null) => v === null ? "rgba(0,0,0,0.4)" : v >= 0 ? "#047857" : "#b42318";

export default function AuditPage() {
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    (async () => {
      try {
        const r = await fetch("/api/audit", { headers: await coordinatorAuthHeaders() });
        const j = await r.json();
        if (!r.ok) { setErr(j.error ?? "שגיאה"); return; }
        setData(j);
      } catch { setErr("אין חיבור"); }
    })();
  }, []);

  const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
  const now = data ? data.months.find(m => !m.locked) : null;

  return (
    <div dir="rtl" style={{ maxWidth: 980, margin: "0 auto", padding: "20px 20px 48px", ...HEEBO }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}>
        <h1 style={{ fontSize: 26, fontWeight: 900, color: NAVY, margin: 0 }}>תוכנית אינטק — דוח בקרה</h1>
        {data && <span style={{ fontSize: 12.5, color: "rgba(0,0,0,0.5)" }}>הופק {new Date(data.generatedAt).toLocaleString("he-IL", { timeZone: "Asia/Jerusalem" })}</span>}
      </div>
      <p style={{ fontSize: 14, color: "rgba(0,0,0,0.6)", lineHeight: 1.7, margin: "6px 0 18px" }}>
        מספרים מצטברים לשנת התוכנית (1.7.2026 – 30.6.2027), לפי חודש. המקור: לוח אינטק במאנדיי ויומני הפגישות של הרכזים,
        מחושב כל בוקר — אותם מספרים שמוצגים להנהלת טק-קריירה. הדף אינו מציג פרטים אישיים של משתתפים.
      </p>

      {err && <div style={{ background: "#fef2f2", color: "#b42318", borderRadius: 12, padding: "10px 14px", fontSize: 14 }}>{err}</div>}
      {!data && !err && <div style={{ color: "rgba(0,0,0,0.5)", fontSize: 14 }}>טוען את הנתונים…</div>}

      {data && (
        <>
          {/* ── שתי התוצאות המרכזיות מול היעד ── */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12, marginBottom: 18 }}>
            {[
              { label: "התחילו את התוכנית", value: data.totals.starts, target: data.program.target.starts, sub: "פגישה ראשונה עם רכז/ת, או נרשמו ללימודים" },
              { label: "נרשמו ללימודים", value: data.totals.enrolled, target: data.program.target.enrolled, sub: data.notes?.enrolledReportOnly ? `כולל ${n(data.notes.enrolledReportOnly)} מקורסי רשות החדשנות` : "סטטוס בלוח או אישור לימודים באפליקציה" },
              { label: "שיחות ראשונות שהתקיימו", value: data.totals.firstCalls, target: null, extra: data.totals.callsNoAnswer ? `(+${n(data.totals.callsNoAnswer)} לא ענו)` : "", sub: "הרכז/ת דיבר/ה עם המשתתף/ת. בסוגריים: ניסו ולא ענו עד היום" },
              { label: "לא רלוונטי / לא מעוניין", value: (data.totals.notFit ?? []).reduce((s, x) => s + x.count, 0), target: null, extra: "", sub: (data.totals.notFit ?? []).map(x => `${x.status}: ${n(x.count)}`).join(" · ") || "—" },
            ].map(c => (
              <div key={c.label} style={{ background: "#fff", border: "1px solid rgba(2,62,138,0.12)", borderRadius: 14, padding: "14px 16px" }}>
                <div style={{ fontSize: 13, color: "rgba(0,0,0,0.55)", fontWeight: 700 }}>{c.label}</div>
                <div style={{ fontSize: 34, fontWeight: 900, color: NAVY, lineHeight: 1.15, fontVariantNumeric: "tabular-nums" }}>
                  {n(c.value)}{c.extra ? <span style={{ fontSize: 15, color: "rgba(0,0,0,0.45)", fontWeight: 700 }}> {c.extra}</span> : null}{c.target ? <span style={{ fontSize: 15, color: "rgba(0,0,0,0.4)", fontWeight: 700 }}> / {n(c.target)} ({pct(c.value, c.target)}%)</span> : null}
                </div>
                <div style={{ fontSize: 12, color: "rgba(0,0,0,0.5)", marginTop: 2 }}>{c.sub}{c.target ? " · יעד שנתי" : ""}</div>
              </div>
            ))}
          </div>

          {/* ── לפי חודש ── */}
          <div style={{ overflowX: "auto", background: "#fff", border: "1px solid rgba(2,62,138,0.12)", borderRadius: 14 }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5, fontVariantNumeric: "tabular-nums" }}>
              <thead>
                <tr style={{ background: "#eef3fa", color: NAVY }}>
                  {["חודש", "התחילו", "מכסה חודשית", "פער מצטבר", "נרשמו ללימודים", "מכסה חודשית", "פער מצטבר", "שיחות ראשונות (לא ענו)", "המתנה חציונית (ימים)"].map(h => (
                    <th key={h} style={{ textAlign: "right", padding: "10px 12px", fontWeight: 800, whiteSpace: "nowrap" }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.months.map(m => (
                  <tr key={m.month} style={{ borderTop: "1px solid rgba(0,0,0,0.06)", background: m.locked ? "transparent" : "rgba(251,133,0,0.05)" }}>
                    <td style={{ padding: "9px 12px", fontWeight: 800, color: "#1c1a16", whiteSpace: "nowrap" }}>{monthHe(m.month)}{!m.locked ? <span style={{ fontSize: 11, color: "#b45309", marginInlineStart: 6 }}>בתהליך</span> : ""}</td>
                    <td style={{ padding: "9px 12px", fontWeight: 800 }}>{n(m.starts)}</td>
                    <td style={{ padding: "9px 12px", color: "rgba(0,0,0,0.55)" }}>{n(m.startsQuota)}</td>
                    <td style={{ padding: "9px 12px", color: gapColor(m.startsGap), fontWeight: 700 }}>{gap(m.startsGap)}</td>
                    <td style={{ padding: "9px 12px", fontWeight: 800 }}>{n(m.enrolled)}</td>
                    <td style={{ padding: "9px 12px", color: "rgba(0,0,0,0.55)" }}>{n(m.enrollQuota)}</td>
                    <td style={{ padding: "9px 12px", color: gapColor(m.enrollGap), fontWeight: 700 }}>{gap(m.enrollGap)}</td>
                    <td style={{ padding: "9px 12px" }}>{n(m.firstCalls)}{m.callsNoAnswer ? <span style={{ color: "rgba(0,0,0,0.45)" }}> ({n(m.callsNoAnswer)})</span> : null}</td>
                    <td style={{ padding: "9px 12px" }}>{n(m.medianWait)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr style={{ borderTop: "2px solid rgba(2,62,138,0.2)", fontWeight: 900, color: NAVY }}>
                  <td style={{ padding: "10px 12px" }}>סה״כ מתחילת השנה</td>
                  <td style={{ padding: "10px 12px" }}>{n(data.totals.starts)}</td>
                  <td /><td />
                  <td style={{ padding: "10px 12px" }}>{n(data.totals.enrolled)}</td>
                  <td /><td />
                  <td style={{ padding: "10px 12px" }}>{n(data.totals.firstCalls)}{data.totals.callsNoAnswer ? <span style={{ opacity: 0.6 }}> ({n(data.totals.callsNoAnswer)})</span> : null}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>

          {now && (
            <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginTop: 14, fontSize: 13, color: "#5c554c" }}>
              <span>ממתינים לשיחה ראשונה כרגע: <b>{n(now.waitingNow)}</b></span>
              <span>· ללא מענה (אחרי ניסיונות): <b>{n(now.noAnswerNow)}</b></span>
            </div>
          )}

          <div style={{ marginTop: 22, fontSize: 12.5, color: "rgba(0,0,0,0.55)", lineHeight: 1.8 }}>
            <b>הגדרות:</b> "התחיל/ה" — פגישה עם רכז/ת שהרכז/ת סימן/ה ביומן הפגישות כפגישה שהתקיימה (מ-28.12; עד אז נספרה כל פגישה שמועדה עבר), או שהרכז/ת סימן/ה בלוח מעבר לתהליך פעיל. כל מי שנספר/ת כנרשם/ה נספר/ת גם כמתחיל/ה, לכל המאוחר ביום ההרשמה.
            "נרשם/ה ללימודים" — סטטוס בלוח או אישור לימודים שהועלה באפליקציה, המוקדם מביניהם, פעם אחת לאדם. כולל משתתפי קורסי רשות החדשנות (סייבר ותקשורת ענן), שנספרים ביעד; לרשומות שלהם אין תאריך הרשמה, והם נספרים ב-15.7.2026 — הקורסים נפתחו בין אמצע יולי לאמצע אוגוסט. נוספו לדוח ב-16.12.2026.
            "מכסה חודשית" — היעד שנותר חלקי החודשים שנותרו (מתגלגלת). "פער מצטבר" — מה שנעשה פחות היעד הלינארי עד החודש.
            "שיחה ראשונה" — הרכז/ת דיבר/ה עם המשתתף/ת, ונספרת בחודש שבו קרתה. מי שהרכז/ת ניסה/תה להשיג ולא ענה/תה עד היום מופיע/ה בסוגריים, בחודש הניסיון הראשון. "המתנה חציונית" — מהכניסה ללוח ועד הניסיון הראשון ליצור קשר.
            אדם נספר פעם אחת גם אם יש לו כמה רשומות (זיהוי לפי טלפון ומייל). 
          </div>
        </>
      )}
    </div>
  );
}
