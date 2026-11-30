"use client";
/**
 * הרצאות מוקלטות — רכיב אחד לדף התחום, מרחב ההמתנה והקהילה (נתי, 30.11).
 * הנתונים ב-src/data/recordings.ts. הנגן של דרייב נטען רק בלחיצה — חמישה
 * נגנים שנטענים מראש היו מאטים את הדף בנייד בשביל משהו שרובם לא יפתחו.
 * ההרצאות ארוכות ולא ערוכות (נתי: "מי שרוצה שייכנס"), ולכן התווית אומרת את זה.
 */
import { useState } from "react";
import { logEvent } from "@/lib/candidate";
import { type Recording, driveEmbed, driveView } from "@/data/recordings";

const NAVY = "#023e8a";
const HEEBO = { fontFamily: "'Heebo', sans-serif" } as const;

export default function RecordedTalks({ items, from, title = "הרצאות מוקלטות", intro, color = NAVY, track = true }: {
  items: Recording[];
  /** איפה במסך — נשלח עם אירוע הצפייה */
  from: string;
  title?: string;
  intro?: string;
  color?: string;
  /** false בתצוגה מקדימה (?demo) — היא לא כותבת דבר */
  track?: boolean;
}) {
  if (!items.length) return null;
  return (
    <section dir="rtl" style={{ margin: "28px 0" }}>
      <div style={{ fontSize: 17, fontWeight: 900, color: NAVY, ...HEEBO }}>🎥 {title}</div>
      <div style={{ fontSize: 13, color: "rgba(0,0,0,0.55)", lineHeight: 1.6, margin: "4px 0 12px" }}>
        {intro ?? "וובינרים שהתקיימו בתוכנית, מוקלטים במלואם. הם ארוכים — אפשר לצפות רק בחלק, ולחזור אחר כך."}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {items.map(r => <Talk key={r.id} r={r} from={from} color={color} track={track} />)}
      </div>
    </section>
  );
}

function Talk({ r, from, color, track }: { r: Recording; from: string; color: string; track: boolean }) {
  const [open, setOpen] = useState(false);
  const play = () => {
    if (!open && track) logEvent("recording_open", { id: r.id, domain: r.domain, from });
    setOpen(o => !o);
  };
  return (
    <div style={{ background: "#fff", border: `1px solid ${color}26`, borderRadius: 16, padding: "14px 14px 12px" }}>
      <div style={{ fontSize: 15, fontWeight: 800, color: NAVY, lineHeight: 1.45, ...HEEBO }}>{r.title}</div>
      <div style={{ fontSize: 12, color: "rgba(0,0,0,0.45)", marginTop: 2 }}>
        {r.by ? `${r.by} · ` : ""}{r.date}
      </div>
      <div style={{ fontSize: 13.5, color: "rgba(0,0,0,0.68)", lineHeight: 1.6, marginTop: 6 }}>{r.why}</div>
      <div style={{ display: "inline-block", fontSize: 11.5, fontWeight: 700, color: "#8a5a00", background: "#fff6d6",
        borderRadius: 999, padding: "2px 10px", marginTop: 8 }}>
        הרצאה מלאה וארוכה · אפשר לצפות בחלק
      </div>

      {open && (
        <div style={{ position: "relative", width: "100%", aspectRatio: "16 / 9", marginTop: 12, borderRadius: 12,
          overflow: "hidden", background: "#000" }}>
          <iframe src={driveEmbed(r.driveId)} title={r.title} allow="autoplay; fullscreen" allowFullScreen
            style={{ position: "absolute", inset: 0, width: "100%", height: "100%", border: 0 }} />
        </div>
      )}

      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 12, alignItems: "center" }}>
        <button onClick={play} style={{ border: "none", cursor: "pointer", borderRadius: 10, padding: "8px 16px",
          fontSize: 14, fontWeight: 800, color: "#fff", background: open ? "rgba(0,0,0,0.45)" : color, ...HEEBO }}>
          {open ? "סגירת הנגן" : "▶ לצפייה"}
        </button>
        {r.slidesId && (
          <a href={driveView(r.slidesId)} target="_blank" rel="noopener noreferrer"
            onClick={() => { if (track) logEvent("recording_slides", { id: r.id, from }); }}
            style={{ fontSize: 13.5, fontWeight: 700, color: NAVY }}>המצגת ←</a>
        )}
        {open && (
          <a href={driveView(r.driveId)} target="_blank" rel="noopener noreferrer"
            style={{ fontSize: 12.5, color: "rgba(0,0,0,0.5)" }}>הנגן לא עולה? לפתוח בדרייב</a>
        )}
      </div>
    </div>
  );
}
