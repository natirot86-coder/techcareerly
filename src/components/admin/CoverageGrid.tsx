"use client";
/**
 * מטריצת הכיסוי — תחום × מסלול (נתי, 9.12.2026). **נגזרת מהנתונים, לא מוקלדת** —
 * ולכן לא יכולה להתיישן. הסתירות שנמצאו ב-9.12 (מפה שמבטיחה מה״ט ואין אף מכללה;
 * הערה "אין מה״ט" ליד 12 מכללות) היו מופיעות כאן אדומות מהיום הראשון.
 *
 * שני מצבים (נתי): **רכזים** רואים במילים של משתתף — מה יש, מה אין ולמה — בלי
 * סימונים טכניים. **מנהלת ובעלים** רואים גם סתירות, "בלי סימוכין", קורסים שפגו,
 * ושורת "דורש טיפול". לחיצה על משבצת פותחת את הרשימה (קריאה בלבד).
 */
import { useState } from "react";
import { INSTITUTIONS, DOMAIN_LABEL, type Domain, type Track } from "@/data/institutions";
import { degreesFor } from "@/data/degrees";
import { majorsFor } from "@/data/majors";
import { COURSES, courseState } from "@/data/courses";
import { ROUTES, NO_ROUTE_NOTE } from "@/data/routes";
import { voucherFor } from "@/data/vouchers";

const NAVY = "#023e8a";
type T = Extract<Track, "degree" | "mahat" | "bootcamp">;
const TRACKS: { id: T; label: string }[] = [{ id: "degree", label: "🎓 תואר" }, { id: "mahat", label: "🏗️ מה״ט" }, { id: "bootcamp", label: "⚡ הכשרה" }];
type State = "has" | "none-explained" | "none-silent" | "conflict";

type Cell = {
  state: State; count: number; items: { name: string; sub?: string; href?: string; flag?: string }[];
  note?: string; tech: string[]; /* הערות למנהלים בלבד */
};

function cell(d: Domain, t: T): Cell {
  const promised = (ROUTES[d] ?? []).some(r => r.track === t);
  const note = NO_ROUTE_NOTE[d]?.[t];
  const tech: string[] = [];
  let items: Cell["items"] = [];
  if (t === "degree") {
    items = degreesFor(d).map(deg => {
      const insts = INSTITUTIONS.filter(i => i.track === "degree" && i.status !== "hidden" && (i.degreeIds ?? []).includes(deg.id));
      const sourced = insts.filter(i => i.sources?.[deg.id]).length;
      if (insts.length && sourced < insts.length) tech.push(`${deg.name}: ${insts.length - sourced} מוסדות בלי סימוכין`);
      return { name: deg.name, sub: insts.length ? `${insts.length} מוסדות` : "טרם סומן מוסד", flag: insts.length ? undefined : "⚠️" };
    });
  } else if (t === "mahat") {
    const majors = majorsFor(d);
    if (majors.length) {
      items = majors.map(m => {
        const cols = INSTITUTIONS.filter(i => i.track === "mahat" && i.status !== "hidden" && (i.majorIds ?? []).includes(m.id));
        return { name: m.short, sub: cols.length ? `${cols.length} מכללות` : "לא מצאנו מכללה", flag: m.fit === "near" ? "קרוב" : undefined };
      });
    } else {
      /* אין מגמות ממופות — הסימון הידני של המכללות (עד שגם התחום הזה ייחקר) */
      const cols = INSTITUTIONS.filter(i => i.track === "mahat" && i.status !== "hidden" && i.domains.includes(d));
      items = cols.map(i => ({ name: i.name, sub: "סימון ידני, בלי מגמה" }));
      if (cols.length) tech.push("מכללות מסומנות ביד לתחום — המגמות עוד לא נחקרו");
    }
  } else {
    const cs = COURSES.filter(c => c.status !== "hidden" && c.domains.includes(d));
    const passed = cs.filter(c => courseState(c) === "passed").length;
    if (passed) tech.push(`${passed} קורסים שהמחזור שלהם עבר`);
    const vouch = cs.filter(c => voucherFor(c.id, c.institutionId)).length;
    if (cs.length) tech.push(`🎫 ${vouch} מ-${cs.length} כנראה בתוכנית השוברים`);
    items = cs.map(c => ({ name: c.name, sub: [courseState(c) === "passed" ? "המחזור עבר — הבא לא פורסם" : courseState(c) === "open" ? "מחזור פתוח" : "בלי תאריך", voucherFor(c.id, c.institutionId) ? "🎫 שובר" : null].filter(Boolean).join(" · "), href: c.link }));
  }
  const count = items.length;
  let state: State = count ? "has" : note ? "none-explained" : "none-silent";
  if (count && note) { state = "conflict"; tech.unshift("ההערה אומרת שאין, ויש"); }
  if (!count && promised) { state = "conflict"; tech.unshift("מפת המסלולים מבטיחה מסלול כזה, ואין"); }
  return { state, count, items, note, tech };
}

const STYLE: Record<State, { bg: string; fg: string; icon: string; he: string }> = {
  has:              { bg: "rgba(5,150,105,0.08)",  fg: "#047857", icon: "✅", he: "יש" },
  "none-explained": { bg: "rgba(0,0,0,0.03)",      fg: "#6b6558", icon: "⚪", he: "אין — ומוסבר" },
  "none-silent":    { bg: "rgba(220,38,38,0.07)",  fg: "#b42318", icon: "🔴", he: "אין — ובלי הסבר" },
  conflict:         { bg: "rgba(251,133,0,0.1)",   fg: "#b45309", icon: "⚠️", he: "סתירה" },
};

export default function CoverageGrid({ manager }: { manager: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  const domains = Object.keys(DOMAIN_LABEL) as Domain[];
  const grid = domains.map(d => ({ d, cells: TRACKS.map(t => ({ t: t.id, c: cell(d, t.id) })) }));
  const all = grid.flatMap(r => r.cells.map(x => x.c));
  const conflicts = all.filter(c => c.state === "conflict").length;
  const silent = all.filter(c => c.state === "none-silent").length;
  const passed = COURSES.filter(c => c.status !== "hidden" && courseState(c) === "passed").length;
  const unsourced = INSTITUTIONS.filter(i => i.status !== "hidden" && i.track !== "prep" && !(i.sources && Object.keys(i.sources).length)).length;
  const sel = open ? (() => { const [d, t] = open.split("|") as [Domain, T]; return { d, t, c: cell(d, t) }; })() : null;

  return (
    <div dir="rtl" style={{ fontFamily: "'Heebo', sans-serif" }}>
      {manager ? (
        <div style={{ fontSize: 13.5, fontWeight: 800, color: conflicts || silent ? "#b45309" : "#047857", marginBottom: 10 }}>
          {conflicts || silent || passed || unsourced
            ? `דורש טיפול: ⚠️ ${conflicts} סתירות · 🔴 ${silent} ריקים בלי הסבר · ⏳ ${passed} קורסים שהמחזור עבר · 🔗 ${unsourced} מוסדות בלי סימוכין`
            : "הכל מכוסה ומוסבר ✓"}
        </div>
      ) : (
        <div style={{ fontSize: 13, color: "#5c554c", lineHeight: 1.6, marginBottom: 10 }}>
          מה יש לנו לכל תחום, ומה אין — כדי שתדע/י לפני הפגישה מה אפשר להבטיח. לחיצה על משבצת פותחת את הרשימה.
        </div>
      )}
      <div style={{ overflowX: "auto" }}>
        <table style={{ borderCollapse: "separate", borderSpacing: 6, width: "100%" }}>
          <thead><tr>
            <th style={{ textAlign: "right", fontSize: 12, color: "rgba(0,0,0,0.45)", fontWeight: 700 }}>תחום</th>
            {TRACKS.map(t => <th key={t.id} style={{ fontSize: 12.5, color: NAVY, fontWeight: 900 }}>{t.label}</th>)}
          </tr></thead>
          <tbody>
            {grid.map(r => (
              <tr key={r.d}>
                <td style={{ fontSize: 13, fontWeight: 800, color: NAVY, whiteSpace: "nowrap" }}>{DOMAIN_LABEL[r.d]}</td>
                {r.cells.map(({ t, c }) => {
                  const st = manager || c.state === "has" ? c.state : c.note ? "none-explained" : "none-silent";
                  const s = STYLE[st]; const key = `${r.d}|${t}`;
                  return (
                    <td key={t} style={{ padding: 0 }}>
                      <button onClick={() => setOpen(open === key ? null : key)}
                        style={{ width: "100%", textAlign: "right", border: open === key ? `2px solid ${s.fg}` : "1px solid rgba(0,0,0,0.06)", borderRadius: 10,
                          padding: "8px 10px", background: s.bg, color: s.fg, cursor: "pointer", fontFamily: "'Heebo', sans-serif", minHeight: 52 }}>
                        <div style={{ fontSize: 13, fontWeight: 900 }}>{s.icon} {c.count ? `${c.count}` : s.he}</div>
                        <div style={{ fontSize: 11, color: "rgba(0,0,0,0.5)", lineHeight: 1.35, marginTop: 2 }}>
                          {manager && c.tech.length ? c.tech[0] : c.count ? (c.items.slice(0, 2).map(i => i.name).join(" · ") + (c.count > 2 ? " …" : "")) : (c.note ? c.note.slice(0, 60) + (c.note.length > 60 ? "…" : "") : "")}
                        </div>
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {sel && (
        <div style={{ marginTop: 12, background: "#fff", border: `1px solid ${STYLE[sel.c.state].fg}55`, borderRadius: 14, padding: 14 }}>
          <div style={{ fontSize: 15, fontWeight: 900, color: NAVY }}>
            {DOMAIN_LABEL[sel.d]} · {TRACKS.find(t => t.id === sel.t)?.label}
            <span style={{ fontSize: 12, fontWeight: 700, color: STYLE[sel.c.state].fg, marginInlineStart: 8 }}>{STYLE[sel.c.state].icon} {STYLE[sel.c.state].he}</span>
          </div>
          {sel.c.note && <div style={{ fontSize: 13, color: "#5c554c", lineHeight: 1.6, marginTop: 6 }}><b>מה המשתתף/ת רואה:</b> {sel.c.note}</div>}
          {manager && sel.c.tech.length > 0 && (
            <ul style={{ margin: "8px 0 0", paddingInlineStart: 18, fontSize: 12.5, color: "#b45309", lineHeight: 1.6 }}>
              {sel.c.tech.map((t, i) => <li key={i}>{t}</li>)}
            </ul>
          )}
          {sel.c.items.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 10 }}>
              {sel.c.items.map((it, i) => (
                <div key={i} style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 13, lineHeight: 1.5 }}>
                  <span style={{ color: "#1c1a16" }}>{it.flag ? <span style={{ color: "#b45309", fontWeight: 700 }}>{it.flag} </span> : null}{it.name}{it.sub ? <span style={{ color: "rgba(0,0,0,0.45)" }}> · {it.sub}</span> : null}</span>
                  {it.href && <a href={it.href} target="_blank" rel="noopener noreferrer" style={{ color: NAVY, fontWeight: 700, whiteSpace: "nowrap" }}>↗</a>}
                </div>
              ))}
            </div>
          )}
          {!sel.c.items.length && !sel.c.note && (
            <div style={{ fontSize: 13, color: "#b42318", marginTop: 8 }}>{manager ? "אין כלום, ואין הסבר למשתתף/ת — להוסיף הערה ב-routes.ts או למצוא מסלול." : "עוד לא מצאנו מסלול כזה בתחום הזה — לשאול את מאיה לפני שמבטיחים."}</div>
          )}
        </div>
      )}
    </div>
  );
}
