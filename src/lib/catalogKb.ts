/**
 * הקטלוג לצ'טבוט (10.12.2026, נתי) — הבלוק השני של הבוט, לצד תיק החפיפה.
 *
 * למה: מאיה שאלה על מלגות ונקודות זכות, והבוט ענה "אין בתיק" — כי התיק מתאר *איך עובדים*,
 * והמלגות, התארים, המגמות והקורסים חיים בקבצי הנתונים של האפליקציה. הפתרון הוא לא להקליד
 * עותק לתיק (מתיישן ברגע שהקטלוג משתנה) אלא **לגזור אותו מאותם קבצים**, בכל build.
 *
 * נבנה **בזמן ריצה, מאותם מודולים שהמסכים קוראים** — אין JSON, אין prebuild, ולכן לא יכול להתיישן
 * מול הקוד. לראות מה הבוט מקבל: npx tsx scripts/build-catalog-kb.mts (מדפיס ספירה, גודל ודוגמה).
 *
 * כל פריט נושא סימון אימות: ⏳ = needs-check או בלי תאריך אימות — הבוט מציג אותו "לא מאומת",
 * בדיוק כמו שורה ⏳ בתיק. הערות פנימיות (`notes`) **לא נכנסות** — הן לא נכתבו לקהל.
 */

import { FUNDING, BUDGETED_TUITION, KIND_LABEL, TRACK_TITLE } from "@/data/scholarships";
import { DEGREES } from "@/data/degrees";
import { MAJORS, TECH_TO_DEGREE } from "@/data/majors";
import { COURSES, courseState, STATE_LABEL } from "@/data/courses";
import { INSTITUTIONS, DOMAIN_LABEL, type Track } from "@/data/institutions";
import { VOUCHER_ELIGIBILITY, VOUCHER_HOW, VOUCHER_MAJORS, voucherFor, voucherTag } from "@/data/vouchers";
import { parseVerified } from "@/lib/freshness";

export type CatalogItem = {
  id: string;
  kind: "scholarship" | "degree" | "major" | "tech-to-degree" | "course" | "institution" | "voucher" | "tuition";
  title: string;
  text: string;
  /** ⏳ — לא מאומת: הבוט חייב לסמן unapproved */
  unverified: boolean;
  /** איפה זה באפליקציה — למשתתף/ת ולניהול */
  screen: string;
  url?: string;
  /**
   * מתי **אנחנו** בדקנו (ISO, יום) — מוצג על הצ'יפ בכל תשובה (נתי 10.12: "שהרכזת תדע אם לבדוק שוב").
   * ריק = אין תאריך אימות — ואז זה מוצג כ"לא אומת", לא מוסתר.
   */
  checked?: string;
};

const TRACK_HE: Record<Track, string> = { degree: "תואר", mahat: "מה״ט (הנדסאים)", bootcamp: "הכשרה מקצועית", prep: "מכינה" };
const instName = (id: string) => INSTITUTIONS.find(i => i.id === id)?.name ?? id;
const degName = (id: string) => DEGREES.find(d => d.id === id)?.name ?? id;
const doms = (ds: readonly string[]) => ds.map(d => DOMAIN_LABEL[d as keyof typeof DOMAIN_LABEL] ?? d).join(", ");
const dm = (x: { d: number; m: number }) => `${x.d}.${x.m}`;
const verifiedLine = (v?: string | null) => { const d = parseVerified(v); return d ? `אומת אצלנו: ${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear()}` : "לא אומת"; };
/* ISO בלי toISOString — חצות מקומי ב-UTC+2 היה חוזר יום אחורה */
const iso = (v?: string | null) => { const d = parseVerified(v); return d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` : undefined; };
const line = (label: string, v?: string | number | null | boolean) => (v === undefined || v === null || v === "" || v === false ? null : `${label}: ${v}`);
const join = (parts: (string | null)[]) => parts.filter(Boolean).join("\n");

const items: CatalogItem[] = [];

/* ── שכר לימוד ── */
items.push({ id: "tuition", kind: "tuition", title: "שכר לימוד מתוקצב לתואר", unverified: false, screen: "שלב 5 — החשבון", checked: "2026-08-15",
  text: `שכר הלימוד השנתי במוסד מתוקצב (אוניברסיטאות ומכללות ציבוריות), תשפ״ז: ${BUDGETED_TUITION.toLocaleString("he-IL")} ₪. מוסד פרטי — יקר יותר, לפי המוסד.` });

/* ── מלגות ותוכניות ── */
for (const f of FUNDING.filter(f => f.status !== "hidden")) {
  const unverified = f.status === "needs-check";
  items.push({
    id: `funding:${f.id}`, kind: "scholarship", title: f.name, unverified, url: f.link, checked: iso(f.verified),
    screen: "שלב 5 — מלגות והרשמה (/plan) · ניהול: /admin/scholarships",
    text: join([
      `${KIND_LABEL[f.kind]}${unverified ? " ⏳ לא מאומת — לבדוק לפני שמבטיחים" : ""}`,
      line("מה זה", f.what),
      line("מי זכאי/ת", f.who),
      f.covers?.length ? `מה מקבלים: ${f.covers.join(" · ")}` : null,
      f.amount ? `סכום: ${f.amount.toLocaleString("he-IL")} ₪${f.amountNote ? ` (${f.amountNote})` : ""}`
        /* בלי מספר אחד אבל עם הערה במלגה מאומתת (מדרגות, אחוז משכ״ל) — ההערה היא התשובה. 21.12, מיל-go! */
        : f.amountNote && !unverified ? `סכום: ${f.amountNote}`
        : "סכום: לא אומת — לא לנקוב במספר",
      f.opensAt || f.closesAt ? `מועדים: ${f.opensAt ? `נפתחת ${dm(f.opensAt)}` : ""}${f.opensAt && f.closesAt ? " · " : ""}${f.closesAt ? `נסגרת ${dm(f.closesAt)}` : ""}` : line("מועדים", f.windowNote),
      f.annualHours ? `התחייבות: ~${f.annualHours} שעות בשנה (כ-${Math.round(f.annualHours / 40)} שבועיות)` : null,
      line("שימו לב", f.catch),
      f.tracks?.length ? `מסלול: ${f.tracks.map(t => TRACK_TITLE[t] ?? t).join(", ")}` : "מסלול: כל המסלולים",
      f.institutions?.length ? `מוסדות: ${f.institutions.map(instName).join(", ")}` : null,
      f.openToAllDegrees ? "תארים: כל תואר במוסד" : f.degreeIds?.length ? `תארים: ${f.degreeIds.map(degName).join(", ")}` : null,
      f.blocks?.length ? `לא ניתן לצבור עם: ${f.blocks.map(b => FUNDING.find(x => x.id === b)?.name ?? b).join(", ")}` : null,
      verifiedLine(f.verified),
    ]),
  });
}

/* ── תארים ── */
for (const d of DEGREES.filter(d => d.status === "active")) {
  const where = INSTITUTIONS.filter(i => i.track === "degree" && i.status !== "hidden" && (i.degreeIds ?? []).includes(d.id));
  items.push({
    id: `degree:${d.id}`, kind: "degree", title: d.name, unverified: false,
    screen: "שלב 4 — מסלולי לימוד, כרטיס התואר · ניהול: /admin/degrees",
    /* לתארים אין שדה אימות — התאריך הוא גיל הנתונים (עבודאטה + סקר מודעות, אוגוסט 2026; כותרת degrees.ts) */
    checked: "2026-08-01",
    text: join([
      line("סוג", d.kind),
      "נתוני שכר ותעסוקה: עבודאטה / משרד העבודה + סקר מודעות, אוגוסט 2026",
      d.salary ? `שכר ממוצע 5–6 שנים אחרי התואר (עבודאטה): ${d.salary.toLocaleString("he-IL")} ₪ לחודש — לא שכר התחלתי` : "שכר: אין נתון",
      d.employment ? `מועסקים: ${d.employment}%${d.inTech ? ` · מהם בענף ההייטק: ${d.inTech}%` : ""}` : null,
      `תחומים: ${doms(d.domains)}`,
      line("לאילו תפקידים", d.leadsTo),
      line("ההסתייגות", d.caveat),
      line("תנאי כניסה", d.entryNote),
      d.challenge ? `האתגר בלימודים: ${d.challenge}${d.challengeHelp ? ` — מה עוזר: ${d.challengeHelp}` : ""}` : null,
      line("ההמלצה שלנו", d.recommended),
      where.length ? `מוסדות שמלמדים (אצלנו בקטלוג): ${where.map(i => i.name + (i.city ? ` (${i.city})` : "")).join(", ")}` : "מוסדות: עוד לא מופו",
    ]),
  });
}

/* ── מגמות מה״ט ── */
for (const m of MAJORS) {
  const cols = INSTITUTIONS.filter(i => i.track === "mahat" && i.status !== "hidden" && (i.majorIds ?? []).includes(m.id));
  items.push({
    id: `major:${m.id}`, kind: "major", title: m.name, unverified: false,
    screen: "שלב 4 — מסלולי לימוד, מה״ט · ניהול: /admin/degrees (תחום × מסלול)",
    text: join([
      `${m.short} · ${m.fit === "core" ? "ליבה" : "קרוב"} לתחום ${doms(m.domains)}`,
      line("לאילו תפקידים", m.leadsTo),
      line("הערה", m.note),
      cols.length ? `מכללות: ${cols.map(c => c.name + (c.city ? ` (${c.city})` : "")).join(", ")}` : "מכללות: לא מצאנו עדיין",
    ]),
  });
}
items.push({
  id: "tech-to-degree", kind: "tech-to-degree", title: "מהנדסאי/ת לתואר — נקודות זכות ופטורים", unverified: false,
  checked: TECH_TO_DEGREE.map(t => t.checked).sort().at(-1),
  screen: "שלב 4 — מסלולי לימוד, מה״ט (״מהנדסאי לתואר״)",
  text: "מוסדות שמכירים בדיפלומת הנדסאי (חשמל/אלקטרוניקה) לקבלה או לפטור מנקודות זכות — רק מה שאומת באתר המוסד; ברוב המקרים דיפלומה מ-6 השנים האחרונות:\n" +
    TECH_TO_DEGREE.map(t => `- ${t.institution}: ${t.what} (${t.url}, אומת ${t.checked})`).join("\n") +
    "\nמוסד שלא ברשימה — לא ידוע, לא ״אין״.",
});

/* ── קורסים ── */
for (const c of COURSES.filter(c => c.status !== "hidden")) {
  const st = courseState(c);
  const v = voucherFor(c.id, c.institutionId);
  const unverified = !parseVerified(c.verified) || st === "stale";
  items.push({
    id: `course:${c.id}`, kind: "course", title: `${c.name} — ${instName(c.institutionId)}`, unverified, url: c.link, checked: iso(c.verified),
    screen: "שלב 4 — מסלולי לימוד, הכשרה · ניהול: /admin/courses",
    text: join([
      `${unverified ? "⏳ לא אומת לאחרונה — " : ""}תחומים: ${doms(c.domains)}`,
      line("מה זה", c.what),
      line("למי", c.who),
      line("עלות", c.cost ?? "לא פורסמה — לא לנקוב במספר"),
      line("מתכונת", c.format),
      line("שימו לב", c.catch),
      `מחזור: ${STATE_LABEL[st]}${c.startsAt ? ` (${c.startsAt})` : ""}${c.cycleNote ? ` — ${c.cycleNote}` : ""}${st === "passed" ? " — הבא עוד לא פורסם; לא ממציאים תאריך" : ""}`,
      c.city ? `איפה: ${c.city}` : c.online ? "איפה: אונליין" : null,
      v ? `${voucherTag(v)} — מגמה מוכרת במשרד העבודה: ${v.name}. הזכאות האישית והסכום נקבעים בהגשה` : null,
      verifiedLine(c.verified),
    ]),
  });
}

/* ── מוסדות ── */
for (const i of INSTITUTIONS.filter(i => i.status !== "hidden")) {
  const unverified = i.status === "needs-check" || !parseVerified(i.verified);
  items.push({
    id: `inst:${i.id}`, kind: "institution", title: i.name, unverified, url: i.link, checked: iso(i.verified),
    screen: "שלב 4 — מסלולי לימוד, כרטיס המוסד · ניהול: /admin/institutions",
    text: join([
      `${TRACK_HE[i.track]}${i.city ? ` · ${i.city}` : ""}${unverified ? " ⏳ לא מאומת" : ""}`,
      line("למה דווקא זה", i.why),
      line("אזהרה", i.warn),
      line("שכר לימוד", i.tuition),
      line("קבלה", i.admission),
      line("בלי פסיכומטרי", i.noPsychometric),
      line("מעטפת ותמיכה", i.support),
      line("מבנה הלימודים", i.schedule),
      i.priority44 ? "ברשימת ייעוד 44 (מלגת שנה א׳ למשוחררים לפי מיקום המוסד)" : null,
      i.degreeIds?.length ? `תארים: ${i.degreeIds.map(degName).join(", ")}` : null,
      i.majorIds?.length ? `מגמות: ${i.majorIds.map(id => MAJORS.find(m => m.id === id)?.short ?? id).join(", ")}` : null,
      i.programIds?.length ? `דלתות כניסה / תוכניות: ${i.programIds.map(p => FUNDING.find(f => f.id === p)?.name ?? p).join(", ")}` : null,
      `תחומים: ${doms(i.domains)}`,
      verifiedLine(i.verified),
    ]),
  });
}

/* ── שוברים ── */
const tiers = new Map<string, string[]>();
for (const m of Object.values(VOUCHER_MAJORS)) {
  if (!m.tier) continue;
  const k = `עד ${Math.round(m.tier.cap * m.tier.pct / 100).toLocaleString("he-IL")} ₪ (${m.tier.pct}% מעד ${m.tier.cap.toLocaleString("he-IL")} ₪)`;
  tiers.set(k, [...(tiers.get(k) ?? []), m.name]);
}
items.push({
  id: "vouchers", kind: "voucher", title: "שוברי הכשרה מקצועית של משרד העבודה", unverified: false, checked: "2026-12-10",
  screen: "שלב 4 — תג 🎫 על כרטיס הקורס · ניהול: /admin/courses · תיק החפיפה, פרק השוברים",
  text: join([
    `תנאי זכאות (מאתר משרד העבודה, 10.12.2026): ${VOUCHER_ELIGIBILITY}`,
    VOUCHER_HOW,
    "תקרות לפי משפחת מקצוע:",
    ...[...tiers.entries()].map(([k, names]) => `- ${k}: ${names.slice(0, 6).join(", ")}${names.length > 6 ? ` ועוד ${names.length - 6}` : ""}`),
    "⏳ נוהל ההפניה בפועל — מאיה עובדת עליו. הסכום האישי נקבע בהגשה; על הכרטיס הנוסח הוא ״כנראה בתוכנית השוברים״.",
    `קורסים בקטלוג עם תג שובר: ${COURSES.filter(c => c.status !== "hidden" && voucherFor(c.id, c.institutionId)).map(c => c.name).join(", ")}`,
  ]),
});


/** כל הפריטים — נבנים פעם אחת בטעינת המודול, מאותם קבצים שהמסכים קוראים */
export const CATALOG_ITEMS: CatalogItem[] = items;
