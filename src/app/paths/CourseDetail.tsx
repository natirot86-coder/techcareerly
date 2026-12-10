"use client";
/**
 * "להכיר את הקורס" / "להכיר את המגמה" (נתי 9.12) — אותו עומק כמו בפאנל התואר:
 * מה בדיוק, מי עוטף ולמה זו המלצה (הסיבות מ-scoreFunding, לא ציון), מה המחזור,
 * ומה שואלים לפני שנרשמים. ⚠️ רק מה שכתוב בנתונים — מה שלא פורסם: "לא פורסם".
 */
import { useState } from "react";
import { INSTITUTIONS } from "@/data/institutions";
import { FUNDING, scoreFunding } from "@/data/scholarships";
import { cohortNote, type Course } from "@/data/courses";
import type { Major } from "@/data/majors";
import { freshness } from "@/lib/freshness";
import { voucherFor, voucherTag, VOUCHER_ELIGIBILITY, VOUCHER_HOW } from "@/data/vouchers";

const NAVY = "#023e8a";

function Toggle({ open, onClick, label }: { open: boolean; onClick: () => void; label: string }) {
  return (
    <button onClick={onClick} className="text-[12px] font-black" style={{ color: NAVY, background: "none", border: "none", padding: 0, cursor: "pointer" }}>
      {open ? "▴ פחות" : `▾ ${label}`}
    </button>
  );
}
function Row({ k, v }: { k: string; v?: string | null }) {
  return (
    <div className="flex gap-2 text-[12px] leading-[1.6]">
      <span className="shrink-0 font-bold" style={{ color: NAVY, minWidth: 64 }}>{k}</span>
      <span style={{ color: v ? "#1c1a16" : "rgba(0,0,0,0.4)" }}>{v || "לא פורסם — לשאול את הרכז/ת"}</span>
    </div>
  );
}

export function CourseDetail({ c }: { c: Course }) {
  const [open, setOpen] = useState(false);
  const prog = c.programId ? FUNDING.find(f => f.id === c.programId) : undefined;
  const reasons = prog ? scoreFunding(prog).reasons : [];
  const inst = INSTITUTIONS.find(i => i.id === c.institutionId);
  const f = freshness(c.verified);
  const voucher = voucherFor(c.id, c.institutionId);
  return (
    <div className="mt-2.5">
      <Toggle open={open} onClick={() => setOpen(o => !o)} label="להכיר את הקורס" />
      {open && (
        <div className="mt-2 rounded-xl p-3 flex flex-col gap-2" style={{ background: "rgba(2,62,138,0.04)" }}>
          <Row k="מה לומדים" v={c.what} />
          <Row k="למי" v={c.who} />
          <Row k="כמה עולה" v={c.cost} />
          <Row k="מתכונת" v={c.format} />
          <Row k="איפה" v={c.online ? "אונליין" : [c.city, c.address].filter(Boolean).join(", ")} />
          <Row k="מחזור" v={c.startsAt ? new Date(c.startsAt).toLocaleDateString("he-IL") + (cohortNote(c) ? ` — ${cohortNote(c)}` : "") : (cohortNote(c) ?? c.cycleNote)} />
          {c.employerAtEnd && <Row k="מעסיק בקצה" v={c.employerAtEnd} />}
          {prog && (
            <div className="text-[12px] leading-[1.6]">
              <span className="font-bold" style={{ color: NAVY }}>למה זו המלצה: </span>
              <span style={{ color: "#1c1a16" }}>{prog.name.split(" — ")[0]}{reasons.length ? ` · ${reasons.join(" · ")}` : ""}</span>
            </div>
          )}
          {c.catch && <Row k="לדעת לפני" v={c.catch} />}
          {voucher && (
            <div className="text-[12px] leading-[1.6] rounded-lg px-2.5 py-2" style={{ background: "rgba(109,40,217,0.07)", color: "#1c1a16" }}>
              <div className="font-bold" style={{ color: "#6d28d9" }}>{voucherTag(voucher)}</div>
              <div style={{ marginTop: 2 }}>המוסד מוכר במשרד העבודה למגמה ״{voucher.name}״{voucher.pct ? ` — השובר מכסה ${voucher.pct}% משכר הלימוד, עד התקרה` : ""}. אם הקורס נכלל והזכאות מתאימה, זה יכול להוריד את רוב העלות.</div>
              <div style={{ marginTop: 2 }}><b>מי זכאי/ת:</b> {VOUCHER_ELIGIBILITY}</div>
              <div style={{ marginTop: 2 }}><b>איך:</b> {VOUCHER_HOW}</div>
            </div>
          )}
          <div className="text-[12px] leading-[1.6] mt-1">
            <span className="font-bold" style={{ color: NAVY }}>לשאול לפני שנרשמים: </span>
            <span style={{ color: "#1c1a16" }}>יש ליווי להשמה, ומה קורה אם לא עוברים את המיון? · כמה משלמים בפועל אחרי המימון? · מתי המחזור הבא אם זה מתמלא? · מה מקבלים בסיום, ותעודה של מי?</span>
          </div>
          <div className="text-[11px]" style={{ color: "rgba(0,0,0,0.45)" }}>
            המקור: <a href={c.link} target="_blank" rel="noopener noreferrer" style={{ color: NAVY, fontWeight: 700 }}>דף הקורס ↗</a>
            {inst?.link && inst.link !== c.link ? <> · <a href={inst.link} target="_blank" rel="noopener noreferrer" style={{ color: NAVY, fontWeight: 700 }}>המוסד ↗</a></> : null}
            {" · "}<span style={{ color: f.color }}>{f.label}</span>
          </div>
        </div>
      )}
    </div>
  );
}

/** השם הרשמי של מה״ט, משך ומחיר (מהמחקר המאומת), ומה שואלים במכללה */
export function MajorDetail({ m }: { m: Major }) {
  const [open, setOpen] = useState(false);
  const L = ({ k, children }: { k: string; children: React.ReactNode }) => (
    <div><span className="font-bold" style={{ color: NAVY }}>{k}: </span>{children}</div>
  );
  return (
    <div className="mt-2">
      <Toggle open={open} onClick={() => setOpen(o => !o)} label="להכיר את המגמה" />
      {open && (
        <div className="mt-2 rounded-xl p-3 flex flex-col gap-2 text-[12px] leading-[1.6]" style={{ background: "rgba(2,62,138,0.04)", color: "#1c1a16" }}>
          <L k="השם הרשמי במה״ט">{m.name}</L>
          <L k="כמה זמן">בוקר — כשנתיים · משולב (ערב + שישי בבוקר) — כשלוש שנים. אותן ~2,000 שעות בשניהם</L>
          <L k="כמה עולה">9,300–11,100 ₪ לשנה (בראודה, מאומת). למשוחררים — האגף מממן 90% בכל מגמה מוכרת של מה״ט</L>
          <L k="מוביל ל">{m.leadsTo}</L>
          {m.note && <L k="שורת האמת">{m.note}</L>}
          <L k="לשאול במכללה">יש מסלול משולב לעובדים? · המגמה נפתחת השנה (רוב המכללות מתנות במינימום נרשמים)? · מה תנאי הקבלה בלי בגרות מלאה? · יש קשר עם מעסיקים בסיום?</L>
          <L k="ואחרי זה">מהנדסאי אפשר להמשיך לתואר בקיצור — ראה "מהנדסאי לתואר" למטה</L>
        </div>
      )}
    </div>
  );
}
