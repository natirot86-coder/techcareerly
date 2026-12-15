"use client";
/**
 * הפניה לגורם חיצוני (15.12, נתי) — למי שרוצה משהו שאינו הייטק. כפתור + טופס קצר:
 * לאן (הישגים / עולים ביחד / מרכז הזדמנות), מה האדם רוצה, והסכמה להעברת פרטים.
 * השרת (/api/coordinator/refer) כותב ללוח (סטטוס + "לאן הפנינו?" + בועית) ולרשימת ההפניות.
 * מופיע בכותרת מסך המשתתף/ת ובטופס "עריכת פרטים" (גם לשורת לוח של מי שעוד לא נרשם/ה).
 * מי מתאים לאן — מסקר השוק 15.12 (docs/research/referral-*.md), עד שמאיה סוגרת עם הגופים.
 */
import { useState } from "react";
import { coordinatorAuthHeaders } from "@/lib/coordinatorAuth";

const NAVY = "#023e8a";
const HEEBO = { fontFamily: "'Heebo', sans-serif" } as const;

const TARGETS: { id: string; hint: string }[] = [
  { id: "הישגים", hint: "אקדמיה שאינה הייטק. ארצי, חינם, גילאי 18–40. גם שער חובה למלגת מרום" },
  { id: "עולים ביחד", hint: "יוצאי אתיופיה. \"הכוון אקדמי\" למי שיש בגרות שעומדת בתנאי אוניברסיטה" },
  { id: "מרכז הזדמנות", hint: "תעסוקה או הכשרה שאינה הייטק. לפי עיר (רמלה, רחובות, ב״ש…); \"למרחק\" ליוצאי אתיופיה 20–44" },
];

export default function ReferralControl({ candidateId, itemId, onSaved, compact }: { candidateId?: string; itemId?: string; onSaved: () => void; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState<string | null>(null);
  const [target, setTarget] = useState<string>("");
  const [city, setCity] = useState("");
  const [need, setNeed] = useState("");
  const [consent, setConsent] = useState(false);

  async function save() {
    if (!target || need.trim().length < 3) { setErr("לבחור לאן, ולכתוב כמה מילים על מה האדם רוצה"); return; }
    setBusy(true); setErr("");
    try {
      const r = await fetch("/api/coordinator/refer", { method: "POST",
        headers: { "Content-Type": "application/json", ...(await coordinatorAuthHeaders()) },
        body: JSON.stringify({ candidateId, itemId, target, city: target === "מרכז הזדמנות" ? city : "", need, consent }) });
      const j = await r.json();
      if (!r.ok) { setErr(j.error ?? "לא נשמר"); return; }
      setDone(j.boardWarning ?? `הופנה/תה ל${target}. נרשם בלוח וברשימת ההפניות.`);
      setOpen(false); onSaved();
    } catch { setErr("אין חיבור"); } finally { setBusy(false); }
  }

  const btn = { border: "1px solid rgba(2,62,138,0.18)", background: done ? "rgba(2,62,138,0.07)" : "#fff", color: NAVY,
    borderRadius: 999, padding: "4px 12px", fontSize: 12.5, fontWeight: 800, cursor: "pointer", ...HEEBO } as const;
  const field = { width: "100%", border: "1px solid rgba(0,0,0,0.14)", borderRadius: 10, padding: "8px 10px", fontSize: 13.5, ...HEEBO } as const;

  return (
    <span style={{ position: "relative", display: compact ? "inline-flex" : "inline-block", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
      <button type="button" onClick={() => setOpen(o => !o)} title="רוצה משהו שאינו הייטק — להפנות להישגים / עולים ביחד / מרכז הזדמנות" style={btn}>
        ↗ הפניה לגורם חיצוני
      </button>
      {done && <span style={{ fontSize: 12.5, color: "#0f7a52", fontWeight: 700 }}>{done}</span>}
      {open && (
        <div style={{ position: "absolute", top: "110%", insetInlineStart: 0, zIndex: 30, background: "#fff", border: "1px solid rgba(2,62,138,0.18)",
          borderRadius: 12, padding: 14, boxShadow: "0 8px 24px rgba(2,62,138,.12)", width: "min(360px, 90vw)", ...HEEBO, textAlign: "start" }}>
          <div style={{ fontSize: 12.5, color: "#5c554c", lineHeight: 1.6, marginBottom: 10 }}>
            הסטטוס בלוח יהפוך ל"הופנה לגורם חיצוני", "לאן הפנינו?" יתמלא, ותיכתב בועית. מאיה רואה את כל ההפניות ברשימה.
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 10 }}>
            {TARGETS.map(t => (
              <label key={t.id} style={{ display: "flex", gap: 8, alignItems: "flex-start", cursor: "pointer", fontSize: 13.5 }}>
                <input type="radio" name="ref-target" checked={target === t.id} onChange={() => setTarget(t.id)} style={{ marginTop: 3 }} />
                <span><b style={{ color: NAVY }}>{t.id}</b><br /><span style={{ fontSize: 12, color: "#6b6558" }}>{t.hint}</span></span>
              </label>
            ))}
          </div>
          {target === "מרכז הזדמנות" && (
            <input value={city} onChange={e => setCity(e.target.value)} placeholder="איזה מרכז? (עיר)" style={{ ...field, marginBottom: 8 }} />
          )}
          <textarea value={need} onChange={e => setNeed(e.target.value)} rows={3} placeholder="מה האדם רוצה, במילים שלך — זה מה שהגוף יקבל" style={{ ...field, resize: "vertical", marginBottom: 8 }} />
          <label style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 12.5, color: "#3d3a33", marginBottom: 10, cursor: "pointer" }}>
            <input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} style={{ marginTop: 2 }} />
            <span>המשתתף/ת הסכים/ה שנעביר את פרטיו/ה לגוף הזה (בלי זה — רק מכוונים, לא מעבירים פרטים)</span>
          </label>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" disabled={busy} onClick={save} style={{ flex: 1, border: "none", background: NAVY, color: "#fff", borderRadius: 10, padding: 9, fontSize: 13.5, fontWeight: 900, cursor: "pointer", opacity: busy ? 0.6 : 1, ...HEEBO }}>
              {busy ? "שומר…" : "להפנות"}
            </button>
            <button type="button" disabled={busy} onClick={() => setOpen(false)} style={{ border: "1px solid rgba(0,0,0,0.12)", background: "#fff", color: "#6b6558", borderRadius: 10, padding: "9px 14px", fontSize: 13.5, fontWeight: 700, cursor: "pointer", ...HEEBO }}>ביטול</button>
          </div>
          {err && <div style={{ color: "#b42318", fontSize: 12.5, marginTop: 8 }}>{err}</div>}
        </div>
      )}
    </span>
  );
}
