"use client";
/**
 * /admin/handbook — שאלות על התהליך: הצ'טבוט של תיק החפיפה (נתי, 30.11).
 *
 * עונה רק מתוך התיק, ומפנה לפרק. אין ודאות ⇒ אומר ומפנה למאיה או לנתי.
 * לשונית שנייה (מנהלת/בעלים): השאלות שנשאלו, לפי נושא — "מה הכי לא מובן".
 * פתוח לכל הרכזים מ-3.12. רכז/ת רואה רק "לשאול" — שתי הלשוניות האחרות למנהלת ולבעלים.
 * לשונית שלישית (2.12): "עדכונים לבוט" — מאיה מוסיפה תוכן עדכני והבוט קורא אותו
 * בשאלה הבאה, בלי לחכות לעדכון התיק. מהשאלות שלא נענו: "לענות ולהוסיף לבוט".
 */
import { useEffect, useRef, useState } from "react";
import { coordinatorAuthHeaders } from "@/lib/coordinatorAuth";
import UpdatesPanel, { type Draft, dateHe } from "./UpdatesPanel";
import { freshness } from "@/lib/freshness";

const NAVY = "#023e8a";
const ORANGE = "#fb8500";
const HEEBO = { fontFamily: "'Heebo', sans-serif" } as const;
const HANDBOOK = "https://hasifaapp.vercel.app/guides/handbook.html";

type Source = { id: string; title: string; url: string };
type UpdRef = { id: number; title: string; author: string | null; date: string };
type CatRef = { id: string; title: string; screen: string; url: string | null; unverified: boolean; checked: string | null };
type Reply = { id?: number | null; answer: string; reflection?: string; status: string; clarify?: { question: string; options: string[] } | null;
  unapproved: boolean; ask_who: string; sources: Source[]; updates?: UpdRef[]; catalog?: CatRef[]; topic: string };
type Turn = { q: string; r: Reply | null; err?: string };
type Logged = { id: number; asked_at: string; coordinator_name: string | null; question: string; answer: string | null;
  status: string; unapproved: boolean; ask_who: string | null; topic: string | null; answered_update_id: number | null };


const EXAMPLES = [
  "מה עושים כשמשתתף/ת לא ענה/תה לטלפון?",
  "מתי מסמנים \"נשלח קישור\"?",
  "למה היומן של פגישה 2 נעול למשתתף/ת?",
  "מה בודקים במסך הרכזים לפני פגישה 1?",
  "מה ההבדל בין \"לא רלוונטי\" ל\"לא מעוניין בתוכנית\"?",
  "איך פותחים יומן Cal לרכזת חדשה?",
];
const WHO = (w: string) => (w === "nati" ? "נתי" : "מאיה");

export default function HandbookBotPage() {
  const [tab, setTab] = useState<"chat" | "log" | "updates">("chat");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<Logged[] | null>(null);
  const [canLog, setCanLog] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    (async () => {
      const r = await fetch("/api/handbook-bot", { headers: await coordinatorAuthHeaders() });
      if (r.ok) { setCanLog(true); setLog((await r.json()).questions); }
    })().catch(() => {});
  }, []);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [turns]);

  async function ask(text: string) {
    const question = text.trim();
    if (!question || busy) return;
    setBusy(true); setQ("");
    /* תור של שאלת דיוק נכנס להיסטוריה עם סימון, כדי שהבוט ידע שכבר שאל ולא ישאל שוב (15.12) */
    const history = turns.filter(t => t.r).slice(-3).map(t => ({ q: t.q, a: t.r!.status === "clarify" ? `[דיוק] ${t.r!.clarify?.question ?? ""} ${(t.r!.clarify?.options ?? []).join(" / ")}` : t.r!.answer }));
    setTurns(t => [...t, { q: question, r: null }]);
    try {
      const r = await fetch("/api/handbook-bot", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(await coordinatorAuthHeaders()) },
        body: JSON.stringify({ question, history }),
      });
      const j = await r.json();
      setTurns(t => t.map((x, i) => i === t.length - 1 ? (r.ok ? { ...x, r: j } : { ...x, err: j.error ?? "שגיאה" }) : x));
    } catch {
      setTurns(t => t.map((x, i) => i === t.length - 1 ? { ...x, err: "אין חיבור. אפשר לנסות שוב." } : x));
    } finally { setBusy(false); }
  }

  return (
    <div dir="rtl" style={{ maxWidth: 820, margin: "0 auto", padding: "20px 20px 40px", ...HEEBO }}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <h1 style={{ fontSize: 26, fontWeight: 900, color: NAVY, margin: 0 }}>שאלות על התהליך</h1>
        <a href={HANDBOOK} target="_blank" rel="noopener noreferrer" style={{ fontSize: 14, fontWeight: 700, color: NAVY }}>לתיק החפיפה ←</a>
      </div>
      <p style={{ fontSize: 14, color: "rgba(0,0,0,0.6)", lineHeight: 1.7, margin: "6px 0 14px" }}>
        הבוט עונה רק מתוך תיק החפיפה (איך עובדים) והקטלוג של האפליקציה (מלגות, תארים, מה״ט, קורסים, מוסדות, שוברים —
        מה שהמשתתף/ת רואה במסכים), ומפנה למקור. כשאין לו תשובה ודאית הוא אומר את זה ומפנה למאיה (תוכן ותהליך)
        או לנתי (אפליקציה ומערכות). שאלה שהוא לא ידע לענות עליה מגיעה אליהם במייל.
      </p>

      {canLog && (
        <div style={{ display: "flex", gap: 6, marginBottom: 14 }}>
          {([["chat", "לשאול"], ["log", `השאלות שנשאלו${log ? ` (${log.length})` : ""}`], ["updates", "עדכונים לבוט"]] as const).map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)} style={{ border: "none", cursor: "pointer", fontSize: 13.5, fontWeight: 800,
              borderRadius: 999, padding: "6px 14px", background: tab === k ? NAVY : "rgba(2,62,138,0.07)", color: tab === k ? "#fff" : NAVY, ...HEEBO }}>{l}</button>
          ))}
        </div>
      )}

      {tab === "chat" && (
        <>
          {turns.length === 0 && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 16 }}>
              {EXAMPLES.map(e => (
                <button key={e} onClick={() => ask(e)} style={{ border: "1px solid rgba(2,62,138,0.18)", background: "#fff", color: NAVY,
                  borderRadius: 12, padding: "8px 12px", fontSize: 13.5, cursor: "pointer", textAlign: "right", ...HEEBO }}>{e}</button>
              ))}
            </div>
          )}

          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {turns.map((t, i) => (
              <div key={i} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{ alignSelf: "flex-start", maxWidth: "85%", background: NAVY, color: "#fff", borderRadius: 14,
                  padding: "10px 14px", fontSize: 15, lineHeight: 1.6 }}>{t.q}</div>
                <div style={{ alignSelf: "flex-end", maxWidth: "92%", background: "#fff", border: "1px solid rgba(0,0,0,0.08)",
                  borderRadius: 14, padding: "12px 14px", fontSize: 15, lineHeight: 1.75, color: "#1c1a16" }}>
                  {!t.r && !t.err && <span style={{ color: "rgba(0,0,0,0.45)" }}>מחפש/ת בתיק…</span>}
                  {t.err && <span style={{ color: "#b42318" }}>{t.err}</span>}
                  {t.r && (
                    <>
                      {(t.r.status === "unsure" || t.r.unapproved) && (
                        <div style={{ fontSize: 12.5, fontWeight: 800, color: "#8a5a00", background: "#fff6d6", borderRadius: 8,
                          padding: "4px 10px", marginBottom: 8, display: "inline-block" }}>
                          {/* למנהלת/בעלים "כדאי לשאול את מאיה" הוא הפניה של מאיה למאיה (10.12) — במקום זה: להוסיף כעדכון */}
                          {t.r.status === "unsure"
                            ? (canLog ? "⏳ אין תשובה ודאית — לא בתיק ולא בקטלוג" : `⏳ אין תשובה ודאית — לא בתיק ולא בקטלוג. כדאי לשאול את ${WHO(t.r.ask_who)}`)
                            : (canLog ? "⏳ חלק מהתשובה עוד לא מאומת" : `⏳ חלק מהתשובה עוד לא מאומת — כדאי לוודא עם ${WHO(t.r.ask_who)}`)}
                          {canLog && t.r.status === "unsure" && (
                            <button type="button" onClick={() => { setDraft({ title: t.q, body: "", section: "", fromQuestionId: t.r!.id ?? undefined }); setTab("updates"); }}
                              style={{ marginInlineStart: 10, border: "1px solid rgba(138,90,0,0.35)", background: "#fff", color: "#8a5a00", borderRadius: 999,
                                padding: "2px 10px", fontSize: 12, fontWeight: 800, cursor: "pointer", ...HEEBO }}>לענות ולהוסיף לבוט</button>
                          )}
                        </div>
                      )}
                      {/* הקשבה משקפת (נתי 15.12): איך הבוט הבין את השאלה — לפני התשובה, כדי שהרכז/ת תראה שראו אותה */}
                      {t.r.reflection && (
                        <div style={{ fontSize: 13, color: "rgba(0,0,0,0.5)", marginBottom: 6, fontStyle: "italic" }}>{t.r.reflection}</div>
                      )}
                      <div style={{ whiteSpace: "pre-line" }}>{t.r.answer}</div>
                      {/* שאלת דיוק — רק כששני פירושים מובילים לתשובות שונות. לחיצה שולחת את הבחירה כשאלה הבאה */}
                      {t.r.status === "clarify" && t.r.clarify && (
                        <div style={{ marginTop: 10 }}>
                          <div style={{ fontSize: 14, fontWeight: 800, color: NAVY, marginBottom: 6 }}>{t.r.clarify.question}</div>
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                            {t.r.clarify.options.map(o => (
                              <button key={o} type="button" disabled={busy || i !== turns.length - 1} onClick={() => ask(o)}
                                style={{ border: "1px solid rgba(2,62,138,0.25)", background: "#fff", color: NAVY, borderRadius: 999,
                                  padding: "6px 12px", fontSize: 13.5, fontWeight: 700, cursor: "pointer", ...HEEBO }}>{o}</button>
                            ))}
                          </div>
                        </div>
                      )}
                      {(t.r.updates ?? []).length > 0 && (
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 10 }}>
                          {t.r.updates!.map(u => (
                            <span key={u.id} style={{ fontSize: 12.5, fontWeight: 700, color: "#0f7a52", background: "rgba(15,122,82,0.08)",
                              borderRadius: 999, padding: "2px 10px" }}>📝 עדכון של {u.author ?? "ההנהלה"} · {dateHe(u.date)}: {u.title}</span>
                          ))}
                        </div>
                      )}
                      {(t.r.catalog ?? []).length > 0 && (
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 10, alignItems: "center" }}>
                          <span style={{ fontSize: 12, color: "rgba(0,0,0,0.45)", fontWeight: 700 }}>מהקטלוג של האפליקציה:</span>
                          {t.r.catalog!.map(c => {
                            /* תאריך האימות על כל צ'יפ, תמיד (נתי 10.12) — לא תלוי במה שהמודל כתב. צבע לפי גיל, כמו על הכרטיסים */
                            const f = freshness(c.checked);
                            return (
                              <span key={c.id} title={`איפה באפליקציה: ${c.screen}`} style={{ fontSize: 12.5, fontWeight: 700, color: "#5b3fa0",
                                background: "rgba(91,63,160,0.08)", borderRadius: 999, padding: "2px 10px" }}>
                                {c.unverified ? "⏳ " : ""}{c.title}
                                <span style={{ color: f.color, fontWeight: 600, marginInlineStart: 6 }}>· {f.label}</span>
                                {c.url ? <a href={c.url} target="_blank" rel="noopener noreferrer" style={{ color: "#5b3fa0", marginInlineStart: 4 }}>↗</a> : null}
                              </span>
                            );
                          })}
                        </div>
                      )}
                      {t.r.sources.length > 0 && (
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 10 }}>
                          <span style={{ fontSize: 12, color: "rgba(0,0,0,0.45)", fontWeight: 700 }}>מתוך התיק:</span>
                          {t.r.sources.map(s => (
                            <a key={s.id} href={s.url} target="_blank" rel="noopener noreferrer" style={{ fontSize: 12.5, fontWeight: 700,
                              color: NAVY, background: "rgba(2,62,138,0.07)", borderRadius: 999, padding: "2px 10px", textDecoration: "none" }}>{s.title} ←</a>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            ))}
            <div ref={endRef} />
          </div>

          <form onSubmit={e => { e.preventDefault(); ask(q); }} style={{ display: "flex", gap: 8, marginTop: 18, position: "sticky", bottom: 12 }}>
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="מה רצית לשאול?" maxLength={1000} disabled={busy}
              style={{ flex: 1, minWidth: 0, border: "1.5px solid rgba(2,62,138,0.25)", borderRadius: 12, padding: "12px 14px",
                fontSize: 15, background: "#fff", ...HEEBO }} />
            <button type="submit" disabled={busy || !q.trim()} style={{ border: "none", borderRadius: 12, padding: "0 20px", fontSize: 15,
              fontWeight: 900, color: "#fff", background: busy || !q.trim() ? "rgba(0,0,0,0.2)" : ORANGE, cursor: "pointer", ...HEEBO }}>שאלה</button>
          </form>
        </>
      )}

      {tab === "log" && log && <QuestionsLog log={log} onAnswer={x => { setDraft({ title: x.question, body: "", section: "", fromQuestionId: x.id }); setTab("updates"); }} />}
      {tab === "updates" && canLog && <UpdatesPanel draft={draft} setDraft={setDraft} onSaved={async () => {
        const r = await fetch("/api/handbook-bot", { headers: await coordinatorAuthHeaders() });
        if (r.ok) setLog((await r.json()).questions);
      }} />}
    </div>
  );
}

/* השאלות לפי נושא — הנושא עם הכי הרבה שאלות בלי תשובה ודאית ראשון */
function QuestionsLog({ log, onAnswer }: { log: Logged[]; onAnswer: (x: Logged) => void }) {
  if (!log.length) return <div style={{ color: "rgba(0,0,0,0.5)", fontSize: 14 }}>עוד לא נשאלו שאלות.</div>;
  const groups = new Map<string, Logged[]>();
  for (const x of log) groups.set(x.topic ?? "אחר", [...(groups.get(x.topic ?? "אחר") ?? []), x]);
  const open = (xs: Logged[]) => xs.filter(x => x.status !== "answered" && !x.answered_update_id).length;
  const sorted = [...groups.entries()].sort((a, b) => open(b[1]) - open(a[1]) || b[1].length - a[1].length);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {sorted.map(([topic, xs]) => (
        <details key={topic} open={open(xs) > 0} style={{ background: "#fff", border: "1px solid rgba(0,0,0,0.08)", borderRadius: 12, padding: "10px 14px" }}>
          <summary style={{ cursor: "pointer", fontWeight: 900, color: NAVY, fontSize: 15 }}>
            {topic} · {xs.length} שאלות{open(xs) ? ` · ${open(xs)} בלי תשובה ודאית` : ""}
          </summary>
          <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 10 }}>
            {xs.map(x => (
              <div key={x.id} style={{ borderTop: "1px solid rgba(0,0,0,0.06)", paddingTop: 8 }}>
                <div style={{ fontSize: 14.5, fontWeight: 700 }}>
                  {x.status !== "answered" && !x.answered_update_id && <span style={{ color: "#b45309" }}>⏳ </span>}{x.question}
                </div>
                <div style={{ fontSize: 12, color: "rgba(0,0,0,0.45)" }}>
                  {x.coordinator_name ?? "רכז/ת"} · {new Date(x.asked_at).toLocaleDateString("he-IL")}
                  {x.status === "unsure" ? ` · הופנה ל${WHO(x.ask_who ?? "maya")}` : ""}{x.unapproved ? " · נשען על שורה לא מאושרת" : ""}
                </div>
                {x.answer && <div style={{ fontSize: 13.5, color: "rgba(0,0,0,0.65)", marginTop: 4, whiteSpace: "pre-line" }}>{x.answer}</div>}
                {x.answered_update_id
                  ? <div style={{ fontSize: 12.5, fontWeight: 700, color: "#0f7a52", marginTop: 4 }}>✓ נענתה בעדכון לבוט</div>
                  : x.status === "unsure" && (
                    <button onClick={() => onAnswer(x)} style={{ marginTop: 6, border: "none", cursor: "pointer", borderRadius: 999,
                      padding: "4px 12px", fontSize: 12.5, fontWeight: 800, color: "#fff", background: ORANGE, ...HEEBO }}>לענות ולהוסיף לבוט ←</button>
                  )}
              </div>
            ))}
          </div>
        </details>
      ))}
    </div>
  );
}
