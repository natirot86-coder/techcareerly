"use client";
/**
 * "המסע של המשתתפים שלי" (נתי, 22.12.2026) — לשונית במסך הרכזים.
 *
 * מפה אנכית של אבני הדרך, ובין כל שתיים — מי שנעצר/ה שם, מפוצל לצעד המדויק.
 * לחיצה פותחת את הרשימה במקום, עם וואטסאפ וחיוג. החישוב בשרת
 * (src/lib/myJourney.ts) — ממה שקרה, לא מהסטטוס בלוח.
 *
 * ⚠️ אין כאן השוואה בין רכזים ואין ציון — אותו עיקרון כמו כל המסך (14.8).
 * מנהלת שצופה ב"כל הרכזות" רואה את שם הרכז/ת בכל שורה, לא דירוג.
 */
import { useMemo, useState } from "react";
import { MILESTONES, GROUP_LABEL, type JourneyGroup, type JourneyPerson } from "@/lib/myJourney";
import { waPhone } from "@/lib/waLink";

const NAVY = "#023e8a";
const INK = "#3d3a33";
const MUTED = "#8d867a";
const ORANGE = "#b45309";
const FONT = "'Heebo', sans-serif";
const DAY = 864e5;

/*
  מתי שורה הופכת לכתומה. **הנחה, לא החלטה** (22.12): בצעדים שלפני פגישה 1
  4 ימים — הסף שנתי קבע ל"נשלח קישור" ב-31.10; אחרי פגישה 1 הצעדים לוקחים
  זמן מטבעם (טעימה, מחקר מוסדות), ולכן 14.
*/
const EARLY: JourneyGroup[] = ["call", "link", "reg", "m1"];
const orangeAt = (g: JourneyGroup) => (EARLY.includes(g) ? 4 : 14);

const ddmm = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  return `${d.getDate()}.${d.getMonth() + 1}`;
};
const ago = (iso: string | null, now: number) => {
  if (!iso) return null;
  const n = Math.floor((now - Date.parse(iso)) / DAY);
  return n <= 0 ? "היום" : n === 1 ? "אתמול" : `לפני ${n} ימים`;
};

function Shape({ kind, on }: { kind: string; on: boolean }) {
  const c = on ? NAVY : "#c4bfb4";
  const fill = on ? "rgba(2,62,138,0.14)" : "#fff";
  return (
    <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden style={{ flex: "0 0 auto" }}>
      {kind === "meeting" ? <circle cx="11" cy="11" r="8" fill={on ? NAVY : "#fff"} stroke={c} strokeWidth="2" />
        : kind === "gate" ? <rect x="5" y="5" width="12" height="12" transform="rotate(45 11 11)" fill={fill} stroke={c} strokeWidth="2" />
        : kind === "doc" ? <rect x="5" y="3" width="12" height="16" rx="2" fill={fill} stroke={c} strokeWidth="2" />
        : <circle cx="11" cy="11" r="4.5" fill={c} />}
    </svg>
  );
}

export default function MyJourney({ people, title, showCoordinator, openable, onOpen, waText, selected, onSelect }: {
  people: JourneyPerson[];
  title: string;
  /** מנהלת ב"כל הרכזות" — שם הרכז/ת בכל שורה */
  showCoordinator: boolean;
  /** מזהי מועמדים שאפשר לפתוח במסך המשתתף/ת */
  openable: Set<string>;
  onOpen: (candidateId: string) => void;
  waText: (name: string) => string;
  /** הקבוצה הפתוחה — נשמרת בכתובת (?f=j:<group>) כדי ש"חזרה" יעבוד */
  selected: JourneyGroup | null;
  onSelect: (g: JourneyGroup | null) => void;
}) {
  const now = Date.now();
  const [step, setStep] = useState<string | null>(null);
  const [showApp, setShowApp] = useState(false);

  const by = useMemo(() => {
    const m = new Map<JourneyGroup, JourneyPerson[]>();
    for (const p of people) m.set(p.group, [...(m.get(p.group) ?? []), p]);
    return m;
  }, [people]);
  const open = people.filter(p => p.group !== "closed");
  const reachedCount = (i: number) => open.filter(p => MILESTONES.findIndex(m => m.id === p.reached) >= i).length;
  const inApp = open.filter(p => p.candidateId);
  const activeWeek = inApp.filter(p => p.lastActive && now - Date.parse(p.lastActive) < 7 * DAY).length;
  const total = open.length;

  const pick = (g: JourneyGroup) => { setStep(null); onSelect(selected === g ? null : g); };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14, fontFamily: FONT }}>
      <div style={{ background: "#fff", border: "1px solid rgba(2,62,138,0.12)", borderRadius: 14, padding: "15px 17px" }}>
        <div style={{ fontSize: 17, fontWeight: 900, color: NAVY }}>{title}</div>
        <div style={{ fontSize: 12.5, color: "#5b5648", marginTop: 4, lineHeight: 1.65 }}>
          {total} בתהליך · {inApp.length} באפליקציה · {activeWeek} נכנסו השבוע · {by.get("done")?.length ?? 0} נרשמו ללימודים
        </div>
        <div style={{ fontSize: 11.5, color: MUTED, marginTop: 6, lineHeight: 1.6 }}>
          נבנה ממה שקרה — לחיצה על הקישור, הרשמה, הזמנות ב-Cal ופעולות באפליקציה — ולא מהסטטוס בלוח.
          מי שהגיע/ה לתחנה מאוחרת נחשב/ת כמי שעבר/ה את כל מה שלפניה. לחיצה על קבוצה פותחת את הרשימה.
        </div>
      </div>

      {/* המפה: אבן דרך ← מי שנעצר/ה אחריה ← אבן הדרך הבאה */}
      <div style={{ background: "#fff", border: "1px solid rgba(2,62,138,0.12)", borderRadius: 14, padding: "8px 12px 14px" }}>
        {MILESTONES.map((m, i) => {
          const reached = reachedCount(i);
          const g = m.group as JourneyGroup;
          const list = by.get(g) ?? [];
          const isOpen = selected === g;
          const old = list.filter(p => !p.nextMeeting && (p.days ?? 0) >= orangeAt(g)).length;
          const waiting = list.filter(p => p.nextMeeting).length;
          const steps = [...list.reduce((acc, p) => acc.set(p.step, (acc.get(p.step) ?? 0) + 1), new Map<string, number>())]
            .sort((a, b) => b[1] - a[1]);
          return (
            <div key={m.id}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 2px" }}>
                <Shape kind={m.kind} on={reached > 0} />
                <span style={{ fontSize: 13.5, fontWeight: 900, color: reached ? INK : "#b3ada0", flex: "0 0 auto", minWidth: 112 }}>{m.label}</span>
                <span style={{ flex: 1, height: 8, background: "rgba(2,62,138,0.07)", borderRadius: 99, overflow: "hidden", minWidth: 30 }}>
                  <span style={{ display: "block", height: "100%", width: `${total ? Math.round(reached / total * 100) : 0}%`, background: NAVY, borderRadius: 99 }} />
                </span>
                <span style={{ fontSize: 12.5, fontWeight: 800, color: reached ? NAVY : "#c4bfb4", flex: "0 0 auto", minWidth: 58, textAlign: "left" }}>
                  {i === MILESTONES.length - 1 ? `${list.length} נרשמו` : `הגיעו ${reached}`}
                </span>
              </div>

              {g !== "done" && (
                <div style={{ borderInlineStart: "2px dashed rgba(2,62,138,0.18)", marginInlineStart: 10, paddingInlineStart: 18, paddingBottom: 2 }}>
                  <button onClick={() => list.length && pick(g)} disabled={!list.length}
                    style={{
                      all: "unset", boxSizing: "border-box", width: "100%", cursor: list.length ? "pointer" : "default",
                      display: "flex", alignItems: "center", gap: 10, padding: "7px 11px", borderRadius: 11,
                      background: isOpen ? "rgba(2,62,138,0.07)" : old ? "#fff7ec" : "transparent",
                      border: `1px solid ${isOpen ? "rgba(2,62,138,0.25)" : old ? "rgba(180,83,9,0.22)" : "transparent"}`,
                      opacity: list.length ? 1 : 0.5,
                    }}>
                    <span style={{ fontSize: 20, fontWeight: 900, color: old ? ORANGE : list.length ? NAVY : "#c4bfb4", minWidth: 26, textAlign: "center" }}>{list.length}</span>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: "block", fontSize: 12.5, fontWeight: 800, color: INK }}>{GROUP_LABEL[g].title}</span>
                      {!!list.length && (
                        <span style={{ display: "block", fontSize: 11.5, color: MUTED, marginTop: 1 }}>
                          {[old && `${old} כאן ${orangeAt(g)} ימים ומעלה`, waiting && `${waiting} עם פגישה קבועה`].filter(Boolean).join(" · ") || GROUP_LABEL[g].hint}
                        </span>
                      )}
                    </span>
                    {!!list.length && <span style={{ fontSize: 12, fontWeight: 800, color: NAVY }}>{isOpen ? "סגירה ▴" : "רשימה ▾"}</span>}
                  </button>

                  {isOpen && (
                    <div style={{ padding: "8px 0 10px" }}>
                      {steps.length > 1 && (
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 9 }}>
                          {[["", list.length] as [string, number], ...steps].map(([s, n]) => {
                            const on = (step ?? "") === s;
                            return (
                              <button key={s || "all"} onClick={() => setStep(s || null)}
                                style={{ fontSize: 12, fontWeight: 800, padding: "5px 11px", borderRadius: 999, cursor: "pointer", fontFamily: FONT,
                                  background: on ? NAVY : "#fff", color: on ? "#fff" : "#4a463e", border: `1px solid ${on ? NAVY : "rgba(0,0,0,0.12)"}` }}>
                                {s || "הכל"} · {n}
                              </button>
                            );
                          })}
                        </div>
                      )}
                      <PersonList list={list.filter(p => !step || p.step === step)} group={g} now={now}
                        showCoordinator={showCoordinator} openable={openable} onOpen={onOpen} waText={waText} />
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {/* מי שנרשם/ה — הקבוצה של התחנה האחרונה, לפתיחה */}
        {!!by.get("done")?.length && (
          <div style={{ marginInlineStart: 30, marginTop: 4 }}>
            <button onClick={() => pick("done")}
              style={{ fontSize: 12, fontWeight: 800, padding: "5px 12px", borderRadius: 999, cursor: "pointer", fontFamily: FONT,
                background: "#eef8f1", color: "#166534", border: "1px solid rgba(22,101,52,0.2)" }}>
              {selected === "done" ? "סגירה ▴" : `מי נרשמו (${by.get("done")!.length}) ▾`}
            </button>
            {selected === "done" && (
              <div style={{ paddingTop: 8 }}>
                <PersonList list={by.get("done")!} group="done" now={now} showCoordinator={showCoordinator} openable={openable} onOpen={onOpen} waText={waText} />
              </div>
            )}
          </div>
        )}
      </div>

      {/* מי שבאפליקציה — איפה כל אחד/ת ומתי נכנס/ה (נתי: חלק נפרד) */}
      <div style={{ background: "#fff", border: "1px solid rgba(2,62,138,0.12)", borderRadius: 14, padding: "15px 17px" }}>
        <button onClick={() => setShowApp(v => !v)} style={{ all: "unset", cursor: "pointer", display: "block", width: "100%" }}>
          <div style={{ fontSize: 14, fontWeight: 900, color: NAVY }}>
            מי שבאפליקציה ({inApp.length}) <span style={{ fontSize: 12, fontWeight: 800 }}>{showApp ? "▴" : "▾"}</span>
          </div>
          <div style={{ fontSize: 11.5, color: MUTED, marginTop: 2 }}>
            {activeWeek} נכנסו בשבוע האחרון · ממוין לפי הכניסה האחרונה
          </div>
        </button>
        {showApp && (
          <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 7 }}>
            {[...inApp].sort((a, b) => (b.lastActive ?? "").localeCompare(a.lastActive ?? "")).map(p => {
              const quiet = !p.lastActive || now - Date.parse(p.lastActive) >= 14 * DAY;
              return (
                <div key={p.itemId} style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", padding: "8px 10px", borderRadius: 11, background: "#faf9f6" }}>
                  <span style={{ flex: "1 1 150px", minWidth: 0 }}>
                    <span style={{ display: "block", fontSize: 13.5, fontWeight: 800, color: INK }}>{p.name}</span>
                    <span style={{ display: "block", fontSize: 11.5, color: MUTED }}>
                      {GROUP_LABEL[p.group].title.split(" — ")[0]} · {p.step}
                      {showCoordinator && p.coordinator ? ` · ${p.coordinator}` : ""}
                    </span>
                  </span>
                  <span style={{ fontSize: 11.5, fontWeight: 800, color: "#5b5648" }}>{p.tastes === 1 ? "טעימה אחת" : p.tastes ? `${p.tastes} טעימות` : "אין טעימות"}</span>
                  {p.nextMeeting && <span style={{ fontSize: 11.5, fontWeight: 800, color: NAVY }}>פגישה {ddmm(p.nextMeeting)}</span>}
                  <span style={{ fontSize: 11.5, fontWeight: 800, color: quiet ? ORANGE : "#166534" }}>
                    {p.lastActive ? `נכנס/ה ${ago(p.lastActive, now)}` : "לא ידוע מתי נכנס/ה"}
                  </span>
                  {p.candidateId && openable.has(p.candidateId) && (
                    <button onClick={() => onOpen(p.candidateId!)} style={{ fontSize: 12, fontWeight: 800, padding: "4px 10px", borderRadius: 999, cursor: "pointer",
                      fontFamily: FONT, background: "rgba(2,62,138,0.06)", color: NAVY, border: "none" }}>לפרטים ←</button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {!!by.get("closed")?.length && (
        <div style={{ fontSize: 12, color: MUTED, lineHeight: 1.6 }}>
          <button onClick={() => pick("closed")} style={{ all: "unset", cursor: "pointer", color: NAVY, fontWeight: 800 }}>
            {GROUP_LABEL.closed.title} ({by.get("closed")!.length}) {selected === "closed" ? "▴" : "▾"}
          </button>
          {" "}— לא נספרים במפה.
          {selected === "closed" && (
            <div style={{ paddingTop: 8 }}>
              <PersonList list={by.get("closed")!} group="closed" now={now} showCoordinator={showCoordinator} openable={openable} onOpen={onOpen} waText={waText} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function PersonList({ list, group, now, showCoordinator, openable, onOpen, waText }: {
  list: JourneyPerson[]; group: JourneyGroup; now: number; showCoordinator: boolean;
  openable: Set<string>; onOpen: (id: string) => void; waText: (name: string) => string;
}) {
  /* הוותיק/ה ראשון/ה; מי שיש לו/ה פגישה קבועה — בסוף, הוא/היא לא תקוע/ה אלא מחכה */
  const sorted = [...list].sort((a, b) =>
    Number(!!a.nextMeeting) - Number(!!b.nextMeeting) || (b.days ?? -1) - (a.days ?? -1));
  const act: React.CSSProperties = { fontSize: 12, fontWeight: 800, padding: "5px 11px", borderRadius: 999, textDecoration: "none",
    display: "inline-flex", alignItems: "center", gap: 5, fontFamily: FONT, cursor: "pointer", border: "none" };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
      {sorted.map(p => {
        const wa = waPhone(p.phone);
        const old = !p.nextMeeting && (p.days ?? 0) >= orangeAt(group);
        return (
          <div key={p.itemId} style={{ background: old ? "#fffaf2" : "#faf9f6", border: `1px solid ${old ? "rgba(180,83,9,0.18)" : "rgba(0,0,0,0.05)"}`, borderRadius: 12, padding: "9px 11px" }}>
            <div style={{ display: "flex", gap: 8, alignItems: "baseline", flexWrap: "wrap" }}>
              <span style={{ fontSize: 13.5, fontWeight: 900, color: INK }}>{p.name}</span>
              {p.days !== null && !p.nextMeeting && (
                <span style={{ fontSize: 11.5, fontWeight: 800, color: old ? ORANGE : "#6b6558" }}>
                  {p.days === 0 ? "מהיום" : `${p.days} ימים כאן`}
                </span>
              )}
              {p.nextMeeting && <span style={{ fontSize: 11.5, fontWeight: 800, color: NAVY }}>פגישה ב-{ddmm(p.nextMeeting)}</span>}
              {showCoordinator && (
                <span style={{ fontSize: 11.5, fontWeight: 700, color: p.coordinator ? "#6b6558" : ORANGE }}>{p.coordinator || "ללא רכז/ת"}</span>
              )}
            </div>
            <div style={{ fontSize: 12, color: "#5b5648", marginTop: 2, lineHeight: 1.5 }}>
              {p.step}
              {p.candidateId && p.lastActive ? ` · נכנס/ה לאפליקציה ${ago(p.lastActive, now)}` : ""}
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 7 }}>
              {wa ? (
                <>
                  <a href={`https://wa.me/${wa}?text=${encodeURIComponent(waText(p.name))}`} target="_blank" rel="noopener noreferrer"
                    style={{ ...act, background: "#25d366", color: "#fff" }}>וואטסאפ</a>
                  <a href={`tel:0${wa.slice(3)}`} style={{ ...act, background: "#fff", color: NAVY, border: "1px solid rgba(2,62,138,0.18)" }}>📞 חיוג</a>
                </>
              ) : <span style={{ ...act, background: "#fff7ec", color: "#8a4d00", cursor: "default" }}>אין טלפון בלוח</span>}
              {p.candidateId && openable.has(p.candidateId) && (
                <button onClick={() => onOpen(p.candidateId!)} style={{ ...act, background: "rgba(2,62,138,0.06)", color: NAVY, marginInlineStart: "auto" }}>
                  לפרטים ←
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
