"use client";
/**
 * עדכונים לבוט (2.12) — תוכן עדכני של מאיה, שהבוט קורא בשאלה הבאה בלי לחכות
 * לעדכון התיק. עדכון גובר על התיק כשהם סותרים. מדי פעם נתי מכניס אותם לתיק
 * עצמו ומסמן "נכנס לתיק" — ואז הבוט קורא מהתיק, כדי שלא תהיה רשימה מקבילה.
 */
import { useEffect, useState } from "react";
import { coordinatorAuthHeaders } from "@/lib/coordinatorAuth";

const NAVY = "#023e8a";
const ORANGE = "#fb8500";
const HEEBO = { fontFamily: "'Heebo', sans-serif" } as const;

export type Draft = { title: string; body: string; section: string; fromQuestionId?: number };
export const dateHe = (iso: string) => new Date(iso).toLocaleDateString("he-IL", { day: "numeric", month: "numeric" });

type Upd = { id: number; created_at: string; author_name: string | null; title: string; body: string;
  section: string | null; from_question_id: number | null; merged_at: string | null };

export default function UpdatesPanel({ draft, setDraft, onSaved }: { draft: Draft | null; setDraft: (d: Draft | null) => void; onSaved: () => void }) {
  const [list, setList] = useState<Upd[] | null>(null);
  const [sections, setSections] = useState<{ id: string; title: string }[]>([]);
  const [editId, setEditId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  async function load() {
    const r = await fetch("/api/handbook-updates", { headers: await coordinatorAuthHeaders() });
    const j = await r.json();
    if (r.ok) { setList(j.updates); setSections(j.sections); } else setMsg(j.error ?? "שגיאה בטעינה");
  }
  useEffect(() => { load().catch(() => setMsg("אין חיבור")); }, []);

  async function send(method: "POST" | "PATCH", body: Record<string, unknown>) {
    setBusy(true); setMsg("");
    try {
      const r = await fetch("/api/handbook-updates", { method,
        headers: { "Content-Type": "application/json", ...(await coordinatorAuthHeaders()) }, body: JSON.stringify(body) });
      const j = await r.json();
      if (!r.ok) { setMsg(j.error ?? "לא נשמר"); return false; }
      await load(); onSaved(); return true;
    } catch { setMsg("אין חיבור — לא נשמר"); return false; } finally { setBusy(false); }
  }

  async function save() {
    if (!draft) return;
    const ok = editId
      ? await send("PATCH", { id: editId, title: draft.title, body: draft.body, section: draft.section })
      : await send("POST", { title: draft.title, body: draft.body, section: draft.section, fromQuestionId: draft.fromQuestionId });
    if (ok) { setDraft(null); setEditId(null); setMsg("✓ נשמר — הבוט ישתמש בזה מהשאלה הבאה"); }
  }

  const active = (list ?? []).filter(u => !u.merged_at);
  const merged = (list ?? []).filter(u => u.merged_at);
  /* שני עדכונים על אותו פרק הם הזמנה לסתירה — מציעים לערוך את הקיים */
  const sameSection = draft?.section ? active.filter(u => u.section === draft.section && u.id !== editId) : [];
  const titleOf = (id: string | null) => sections.find(s => s.id === id)?.title ?? id;
  const input = { width: "100%", border: "1.5px solid rgba(2,62,138,0.2)", borderRadius: 10, padding: "10px 12px",
    fontSize: 15, background: "#fff", boxSizing: "border-box", ...HEEBO } as const;
  const empty = !draft?.title.trim() || !draft?.body.trim();

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div style={{ fontSize: 14, color: "rgba(0,0,0,0.62)", lineHeight: 1.7 }}>
        מה שנכתב כאן הבוט יודע <b>מהשאלה הבאה</b>, בלי לחכות לעדכון התיק. כשעדכון סותר את התיק — העדכון גובר,
        והבוט אומר שזה השתנה. מדי פעם העדכונים נכנסים לתיק עצמו.
      </div>

      {!draft && (
        <button onClick={() => { setDraft({ title: "", body: "", section: "" }); setEditId(null); setMsg(""); }}
          style={{ alignSelf: "flex-start", border: "none", cursor: "pointer", borderRadius: 12, padding: "10px 18px",
            fontSize: 15, fontWeight: 900, color: "#fff", background: ORANGE, ...HEEBO }}>+ עדכון חדש</button>
      )}

      {draft && (
        <div style={{ background: "#fff", border: "1px solid rgba(2,62,138,0.15)", borderRadius: 14, padding: 16,
          display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ fontSize: 16, fontWeight: 900, color: NAVY }}>
            {editId ? "עריכת עדכון" : draft.fromQuestionId ? "תשובה לשאלה — תיכנס לבוט" : "עדכון חדש"}
          </div>
          <label style={{ fontSize: 13, fontWeight: 700 }}>על מה (כותרת קצרה)
            <input value={draft.title} maxLength={200} onChange={e => setDraft({ ...draft, title: e.target.value })} style={{ ...input, marginTop: 4 }} />
          </label>
          <label style={{ fontSize: 13, fontWeight: 700 }}>התוכן — כמו שהיית מסביר/ה לרכז/ת חדש/ה
            <textarea value={draft.body} maxLength={4000} rows={6} onChange={e => setDraft({ ...draft, body: e.target.value })}
              style={{ ...input, marginTop: 4, resize: "vertical", lineHeight: 1.6 }} />
          </label>
          <label style={{ fontSize: 13, fontWeight: 700 }}>משלים או מחליף פרק בתיק? (רשות)
            <select value={draft.section} onChange={e => setDraft({ ...draft, section: e.target.value })} style={{ ...input, marginTop: 4 }}>
              <option value="">— לא קשור לפרק מסוים —</option>
              {sections.map(s => <option key={s.id} value={s.id}>{s.title}</option>)}
            </select>
          </label>
          {sameSection.length > 0 && (
            <div style={{ fontSize: 13, color: "#8a5a00", background: "#fff6d6", borderRadius: 8, padding: "8px 12px", lineHeight: 1.6 }}>
              כבר יש {sameSection.length === 1 ? "עדכון" : `${sameSection.length} עדכונים`} על הפרק הזה: {sameSection.map(u => `"${u.title}"`).join(", ")}.
              אם זה מחליף — עדיף לערוך את הקיים, כדי שלא יהיו שניים סותרים.
            </div>
          )}
          <div style={{ fontSize: 12.5, color: "#a33", lineHeight: 1.6 }}>
            ⚠️ רק תוכן כללי לכל הרכזים. בלי שמות ופרטים של משתתפים — הבוט מציג את זה לכולם, ומתעלם מעדכון שמזכיר משתתף/ת.
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button onClick={save} disabled={busy || empty} style={{ border: "none", cursor: busy || empty ? "default" : "pointer",
              borderRadius: 10, padding: "9px 18px", fontSize: 15, fontWeight: 900, color: "#fff",
              background: busy || empty ? "rgba(0,0,0,0.2)" : NAVY, ...HEEBO }}>{busy ? "שומר…" : "שמירה"}</button>
            <button onClick={() => { setDraft(null); setEditId(null); }} style={{ border: "1px solid rgba(0,0,0,0.15)", cursor: "pointer",
              borderRadius: 10, padding: "9px 16px", fontSize: 14, background: "#fff", ...HEEBO }}>ביטול</button>
          </div>
        </div>
      )}

      {msg && <div style={{ fontSize: 13.5, fontWeight: 700, color: msg.startsWith("✓") ? "#0f7a52" : "#b42318" }}>{msg}</div>}
      {!list && !msg && <div style={{ color: "rgba(0,0,0,0.45)" }}>טוען…</div>}
      {list && !active.length && <div style={{ color: "rgba(0,0,0,0.5)", fontSize: 14 }}>אין עדיין עדכונים פעילים — הבוט עונה מהתיק בלבד.</div>}

      {active.map(u => (
        <div key={u.id} style={{ background: "#fff", border: "1px solid rgba(0,0,0,0.08)", borderRadius: 12, padding: "12px 14px" }}>
          <div style={{ fontSize: 15, fontWeight: 800, color: NAVY }}>{u.title}</div>
          <div style={{ fontSize: 12, color: "rgba(0,0,0,0.45)", marginTop: 2 }}>
            {u.author_name ?? "ההנהלה"} · {dateHe(u.created_at)}{u.section ? ` · פרק: ${titleOf(u.section)}` : ""}{u.from_question_id ? " · תשובה לשאלה של רכז/ת" : ""}
          </div>
          <div style={{ fontSize: 14, color: "#1c1a16", lineHeight: 1.7, marginTop: 6, whiteSpace: "pre-line" }}>{u.body}</div>
          <div style={{ display: "flex", gap: 14, marginTop: 8, fontSize: 13, fontWeight: 700 }}>
            <button onClick={() => { setDraft({ title: u.title, body: u.body, section: u.section ?? "" }); setEditId(u.id); setMsg(""); window.scrollTo({ top: 0, behavior: "smooth" }); }}
              style={{ border: "none", background: "none", cursor: "pointer", color: NAVY, padding: 0, ...HEEBO }}>עריכה</button>
            <button onClick={() => { if (confirm(`למחוק את "${u.title}"? הבוט יפסיק להשתמש בו.`)) send("PATCH", { id: u.id, delete: true }); }}
              style={{ border: "none", background: "none", cursor: "pointer", color: "#b42318", padding: 0, ...HEEBO }}>מחיקה</button>
            <button onClick={() => send("PATCH", { id: u.id, merged: true })} title="הוכנס לתיק עצמו — הבוט יקרא אותו מהתיק"
              style={{ border: "none", background: "none", cursor: "pointer", color: "rgba(0,0,0,0.5)", padding: 0, ...HEEBO }}>נכנס לתיק ✓</button>
          </div>
        </div>
      ))}

      {merged.length > 0 && (
        <details style={{ fontSize: 13, color: "rgba(0,0,0,0.55)" }}>
          <summary style={{ cursor: "pointer" }}>{merged.length} עדכונים שכבר נכנסו לתיק</summary>
          {merged.map(u => <div key={u.id} style={{ marginTop: 6 }}>{dateHe(u.created_at)} · {u.title}</div>)}
        </details>
      )}
    </div>
  );
}
