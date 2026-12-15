"use client";
/**
 * רשימת ההפניות לגורם חיצוני (15.12) — ב"תמונה הגדולה", למנהלת/בעלים (רכז/ת רואה את שלו/ה).
 * זה השולחן שמאיה "מנקה": לכל הפניה — לאן, מה האדם רוצה, מי הפנה, ומה הגוף ענה (לולאת המשוב).
 * הנתונים מ-/api/coordinator/refer (GET/PATCH), לא מהקריאה הגדולה של המסך — כדי לא להכביד עליה.
 */
import { useEffect, useState } from "react";
import { coordinatorAuthHeaders } from "@/lib/coordinatorAuth";

const NAVY = "#023e8a";
const HEEBO = { fontFamily: "'Heebo', sans-serif" } as const;
type Ref = { id: number; created_at: string; name: string; item_id: string | null; candidate_id: string | null; coordinator_name: string | null;
  target: string; target_city: string | null; need: string; consent: boolean; board_ok: boolean | null; outcome: string | null; outcome_at: string | null; outcome_note: string | null };
const OUTCOME: Record<string, string> = { contacted: "נוצר קשר", started: "התחיל/ה אצלם", not_relevant: "לא רלוונטי אצלם", unknown: "לא ידוע" };
const dateHe = (iso: string) => new Date(iso).toLocaleDateString("he-IL", { day: "numeric", month: "numeric", year: "2-digit" });

export default function ReferralsList() {
  const [rows, setRows] = useState<Ref[] | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<number | null>(null);
  async function load() {
    const r = await fetch("/api/coordinator/refer", { headers: await coordinatorAuthHeaders() });
    if (r.ok) setRows((await r.json()).referrals ?? []);
  }
  useEffect(() => { load().catch(() => setRows([])); }, []);
  async function setOutcome(id: number, outcome: string) {
    setBusy(id);
    try {
      await fetch("/api/coordinator/refer", { method: "PATCH", headers: { "Content-Type": "application/json", ...(await coordinatorAuthHeaders()) }, body: JSON.stringify({ id, outcome }) });
      await load();
    } finally { setBusy(null); }
  }
  if (!rows?.length) return null;
  const pending = rows.filter(r => !r.outcome).length;
  return (
    <div style={{ background: "#fff", border: "1px solid rgba(2,62,138,0.12)", borderRadius: 14, padding: "15px 17px" }}>
      <button onClick={() => setOpen(v => !v)} style={{ all: "unset", cursor: "pointer", display: "flex", justifyContent: "space-between", width: "100%", alignItems: "baseline", gap: 10 }}>
        <span style={{ fontSize: 15, fontWeight: 900, color: NAVY }}>↗ הפניות לגורם חיצוני ({rows.length}{pending ? ` · ${pending} בלי משוב` : ""})</span>
        <span style={{ fontSize: 12.5, fontWeight: 800, color: NAVY }}>{open ? "סגירה ▲" : "פתיחה ▼"}</span>
      </button>
      <div style={{ fontSize: 12.5, color: "#8d867a", marginTop: 3 }}>
        מי הופנה לאן ולמה, ומה הגוף ענה. המשוב נכנס כאן ביד, עד שיש לולאה מסודרת מול הגופים.
      </div>
      {open && (
        <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 12 }}>
          {rows.map(r => (
            <div key={r.id} style={{ border: "1px solid rgba(0,0,0,0.08)", borderRadius: 12, padding: "10px 13px", fontSize: 13.5, ...HEEBO }}>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "baseline" }}>
                <b style={{ color: NAVY }}>{r.name}</b>
                <span>⇐ {r.target}{r.target_city ? ` (${r.target_city})` : ""}</span>
                <span style={{ color: "#8d867a", fontSize: 12 }}>· {dateHe(r.created_at)} · {r.coordinator_name ?? "—"}</span>
                {!r.consent && <span style={{ fontSize: 11.5, color: "#8a4d00", background: "#fff7ec", borderRadius: 999, padding: "1px 8px" }}>בלי הסכמה להעברת פרטים</span>}
                {r.board_ok === false && <span style={{ fontSize: 11.5, color: "#a33", background: "#fdecea", borderRadius: 999, padding: "1px 8px" }}>הבועית בלוח לא נכתבה</span>}
              </div>
              <div style={{ color: "#3d3a33", marginTop: 4, whiteSpace: "pre-line" }}>{r.need}</div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8, alignItems: "center" }}>
                <span style={{ fontSize: 12, color: "#8d867a" }}>מה הגוף ענה:</span>
                {Object.entries(OUTCOME).map(([k, he]) => (
                  <button key={k} type="button" disabled={busy === r.id} onClick={() => setOutcome(r.id, k)}
                    style={{ border: "1px solid rgba(2,62,138,0.15)", borderRadius: 999, padding: "2px 10px", fontSize: 12, cursor: "pointer", ...HEEBO,
                      background: r.outcome === k ? NAVY : "#fff", color: r.outcome === k ? "#fff" : NAVY }}>{he}</button>
                ))}
                {r.outcome_at && <span style={{ fontSize: 11.5, color: "#8d867a" }}>· עודכן {dateHe(r.outcome_at)}</span>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
