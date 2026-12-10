"use client";
/**
 * מסלול מקוצר (9.12, נתי) — למי שכבר סגור/ה על תחום. הרכז/ת מסמן/ת, ומסלולי הלימוד
 * (שלב 4) נפתחים למשתתף/ת מיד, בלי טעימות ובלי לחכות לפגישה 2; התחום מסומן כראשי.
 * מופיע בשני מקומות: בכותרת מסך המשתתף/ת, ובטופס "עריכת פרטים" (שם נתי חיפש אותו).
 * ההגדרה של "כמה טעימות" — src/lib/tastes.ts. השרת: /api/coordinator/fast-track.
 */
import { useEffect, useState } from "react";
import { coordinatorAuthHeaders } from "@/lib/coordinatorAuth";

const NAVY = "#023e8a";
const ORANGE = "#fb8500";
const HEEBO = { fontFamily: "'Heebo', sans-serif" } as const;
export const DOMAIN_HE: Record<string, string> = {
  code: "פיתוח תוכנה", data: "דאטה", networks: "רשתות", hardware: "חומרה ואלקטרוניקה", cyber: "סייבר",
  ai: "בינה מלאכותית", ux: "UX/UI", marketing: "שיווק דיגיטלי", qa: "בדיקות תוכנה",
};

/** candidateId — באפליקציה (נכתב ל-candidates ומשוקף ללוח) · itemId — רק בלוח (עוד לא נרשם/ה; נכתב לעמודה בלוח) */
export default function FastTrackControl({ candidateId, itemId, current, onSaved }: { candidateId?: string; itemId?: string; current?: string | null; onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [value, setValue] = useState<string | null | undefined>(current);
  /* בטופס העריכה לא יודעים את המצב הנוכחי — שואלים את השרת */
  useEffect(() => {
    if (current !== undefined) return;
    (async () => {
      const q = candidateId ? `candidateId=${encodeURIComponent(candidateId)}` : `itemId=${encodeURIComponent(itemId ?? "")}`;
      const r = await fetch(`/api/coordinator/fast-track?${q}`, { headers: await coordinatorAuthHeaders() });
      if (r.ok) setValue((await r.json()).domain ?? null);
    })().catch(() => {});
  }, [candidateId, itemId, current]);
  async function save(domain: string | null) {
    setBusy(true); setErr("");
    try {
      const r = await fetch("/api/coordinator/fast-track", { method: "POST",
        headers: { "Content-Type": "application/json", ...(await coordinatorAuthHeaders()) },
        body: JSON.stringify(candidateId ? { candidateId, domain } : { itemId, domain }) });
      const j = await r.json();
      if (!r.ok) { setErr(j.error ?? "לא נשמר"); return; }
      setValue(domain); setOpen(false); onSaved();
    } catch { setErr("אין חיבור"); } finally { setBusy(false); }
  }
  const btn = { border: "1px solid rgba(2,62,138,0.18)", background: value ? "rgba(251,133,0,0.1)" : "#fff",
    color: value ? "#b45309" : NAVY, borderRadius: 999, padding: "4px 12px", fontSize: 12.5, fontWeight: 800, cursor: "pointer", ...HEEBO } as const;
  return (
    <span style={{ position: "relative", display: "inline-block" }}>
      <button type="button" onClick={() => setOpen(o => !o)} title="מסלולי הלימוד נפתחים מיד, בלי טעימות" style={btn}>
        {value ? `⚡ מסלול מקוצר: ${DOMAIN_HE[value] ?? value}` : "⚡ מסלול מקוצר"}
      </button>
      {open && (
        <div style={{ position: "absolute", top: "110%", insetInlineStart: 0, zIndex: 20, background: "#fff", border: "1px solid rgba(2,62,138,0.18)",
          borderRadius: 12, padding: 12, boxShadow: "0 8px 24px rgba(2,62,138,.12)", width: 260, ...HEEBO }}>
          <div style={{ fontSize: 12.5, color: "#5c554c", lineHeight: 1.6, marginBottom: 8 }}>
            כבר סגור/ה על תחום? <b>מסלולי הלימוד נפתחים לו/ה מיד</b>, בלי טעימות ובלי לחכות לפגישה 2, והתחום מסומן כראשי. הטעימות נשארות פתוחות אם ירצה/תרצה.
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {Object.entries(DOMAIN_HE).map(([id, he]) => (
              <button key={id} type="button" disabled={busy} onClick={() => save(id)} style={{ border: "1px solid rgba(2,62,138,0.15)", borderRadius: 999,
                padding: "3px 10px", fontSize: 12, cursor: "pointer", ...HEEBO, background: value === id ? ORANGE : "#fff", color: value === id ? "#fff" : NAVY }}>{he}</button>
            ))}
          </div>
          {value && (
            <button type="button" disabled={busy} onClick={() => save(null)} style={{ marginTop: 8, border: "none", background: "none", cursor: "pointer",
              color: "#b42318", fontSize: 12.5, fontWeight: 700, padding: 0, ...HEEBO }}>ביטול המסלול המקוצר</button>
          )}
          {err && <div style={{ color: "#b42318", fontSize: 12, marginTop: 6 }}>{err}</div>}
        </div>
      )}
    </span>
  );
}
