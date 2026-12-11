"use client";
/**
 * "מי עובד בלי שם" — זהויות אנונימיות עם התקדמות אמיתית (11.12.2026, אחרי אברהם).
 * הרכז/ת רואה מתי נוצרה, מתי פעלה לאחרונה, מה טעמה ומה עוד עשתה, ומחבר/ת אותה
 * לטלפון של המשתתף/ת שהיא מזהה. האיחוד בשרת (merge_anonymous) — איחוד, לא דריסה.
 * מנהלת/בעלים בלבד, בכניסה אישית.
 */
import { useEffect, useState } from "react";
import { coordinatorAuthHeaders } from "@/lib/coordinatorAuth";
import { DOMAIN_LABEL } from "@/data/institutions";

const NAVY = "#023e8a";
const HEEBO = { fontFamily: "'Heebo', sans-serif" } as const;
type Row = { id: string; created_at: string; last_active_at: string | null; current_stage: number | null; events: number; tastes: string | null; flags: string | null; last_event: string };
const FLAG_HE: Record<string, string> = { paths_quiz_done: "שאלון מסלולים", domain_committed: "בחר/ה כיוון", meeting_self_declared: "הצהיר/ה שקבע/ה פגישה", meeting_booked: "קבע/ה ביומן", plan_task_open: "שלב 5" };
const d = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("he-IL", { day: "numeric", month: "numeric" }) : "—");

export default function AnonymousIdentities() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  async function load() {
    const r = await fetch("/api/coordinator/anonymous", { headers: await coordinatorAuthHeaders() });
    if (r.ok) setRows((await r.json()).rows);
  }
  useEffect(() => { load().catch(() => {}); }, []);

  async function merge(row: Row) {
    const p = (phone[row.id] ?? "").trim();
    if (!p) return;
    if (!confirm(`לחבר את ההתקדמות הזאת (${row.events} אירועים) למשתתף/ת עם הטלפון ${p}? הפעולה לא הפיכה.`)) return;
    setBusy(row.id); setMsg(m => ({ ...m, [row.id]: "" }));
    try {
      const r = await fetch("/api/coordinator/anonymous", { method: "POST", headers: { "Content-Type": "application/json", ...(await coordinatorAuthHeaders()) },
        body: JSON.stringify({ anonId: row.id, phone: p }) });
      const j = await r.json();
      if (!r.ok) { setMsg(m => ({ ...m, [row.id]: j.error ?? "לא אוחד" })); return; }
      setMsg(m => ({ ...m, [row.id]: `✓ אוחד ל${j.name ? "-" + j.name : "משתתף/ת"} (${j.events} אירועים)` }));
      setTimeout(() => load().catch(() => {}), 1500);
    } catch { setMsg(m => ({ ...m, [row.id]: "אין חיבור" })); } finally { setBusy(null); }
  }

  if (!rows?.length) return null;
  return (
    <div style={{ background: "#fff", border: "1px solid rgba(2,62,138,0.12)", borderRadius: 14, padding: "15px 17px", ...HEEBO }}>
      <button onClick={() => setOpen(v => !v)} style={{ all: "unset", cursor: "pointer", display: "flex", justifyContent: "space-between", width: "100%", alignItems: "baseline", gap: 10 }}>
        <span style={{ fontSize: 15, fontWeight: 900, color: NAVY }}>👤 עובדים בלי שם — זהויות אנונימיות עם התקדמות ({rows.length})</span>
        <span style={{ fontSize: 12, color: "rgba(0,0,0,0.45)" }}>{open ? "לסגור" : "לפתוח"}</span>
      </button>
      <div style={{ fontSize: 12.5, color: "#5c554c", lineHeight: 1.6, marginTop: 4 }}>
        מישהו פתח את האפליקציה בלי להתחבר בטלפון ועבד — הרכז/ת לא רואה אותו/ה. מעכשיו השער שולח להתחברות והאיחוד קורה לבד;
        מי שכאן — לזהות לפי התאריכים והטעימות, ולחבר לטלפון של המשתתף/ת. האיחוד שומר את שתי ההיסטוריות (פגישות לא עוברות).
      </div>
      {open && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 12 }}>
          {rows.map(r => (
            <div key={r.id} style={{ border: "1px solid rgba(0,0,0,0.07)", borderRadius: 10, padding: "10px 12px", display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ fontSize: 13, color: "#1c1a16", lineHeight: 1.6 }}>
                <b>נוצר/ה {d(r.created_at)}</b> · פעל/ה לאחרונה {d(r.last_event)} · שלב {r.current_stage ?? 1} · {r.events} אירועים
                {r.tastes ? <> · טעימות: <b>{r.tastes.split(", ").map(t => DOMAIN_LABEL[t as keyof typeof DOMAIN_LABEL] ?? t).join(", ")}</b></> : null}
                {r.flags ? <> · {r.flags.split(", ").map(f => FLAG_HE[f] ?? f).join(" · ")}</> : null}
                <span style={{ color: "rgba(0,0,0,0.35)", fontSize: 11.5 }}> · {r.id.slice(0, 8)}</span>
              </div>
              <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                <input value={phone[r.id] ?? ""} onChange={e => setPhone(p => ({ ...p, [r.id]: e.target.value }))} placeholder="טלפון של המשתתף/ת" inputMode="tel" dir="ltr"
                  style={{ border: "1px solid rgba(2,62,138,0.2)", borderRadius: 8, padding: "5px 10px", fontSize: 13, width: 160, ...HEEBO }} />
                <button type="button" disabled={busy === r.id || !(phone[r.id] ?? "").trim()} onClick={() => merge(r)}
                  style={{ border: "none", borderRadius: 999, padding: "5px 14px", fontSize: 12.5, fontWeight: 800, color: "#fff", background: busy === r.id ? "rgba(0,0,0,0.25)" : NAVY, cursor: "pointer", ...HEEBO }}>
                  {busy === r.id ? "מאחד…" : "לחבר למשתתף/ת"}
                </button>
                {msg[r.id] && <span style={{ fontSize: 12.5, color: msg[r.id].startsWith("✓") ? "#0f7a52" : "#b42318" }}>{msg[r.id]}</span>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
