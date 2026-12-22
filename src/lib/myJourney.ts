/**
 * "המסע של המשתתפים שלי" (נתי, 22.12.2026) — איפה כל אדם בלוח נעצר/ה.
 *
 * ⚠️ **נבנה ממה שקרה, לא מהסטטוס בלוח.** הכרטיסים "תקועים בנשלח קישור"
 * (31.10) נשענו על הסטטוס, ולכן ראו רק מי שבמקרה עדיין בו: ב-21.12 הם
 * הציגו 1 מתוך 6 שנרשמו ולא קבעו, ו-37 מתוך 49 שקיבלו קישור ולא נרשמו.
 * הסטטוס הוא מה שמישהו זכר לעדכן; לחיצה, הרשמה, הזמנה ב-Cal ואירוע
 * באפליקציה הם עובדות.
 *
 * הכלל: מוצאים את אבן הדרך **הרחוקה ביותר** שיש לה עדות, וכל מה שלפניה
 * נחשב עבר (מי שבחר/ה תחום נפגש/ה בפגישה 1 גם אם איש לא סימן אותה).
 * הקבוצה של אדם = מה שחסר לו/ה אחרי אבן הדרך הזאת, ובתוכה צעד מדויק.
 *
 * פונקציה טהורה: מקבלת את מה שה-API כבר קרא, ולכן אפשר לבדוק אותה בלי רשת
 * (`npx tsx scripts/test-my-journey.mts`).
 */
import { clusterPeople, meetingKind, phoneKey } from "@/lib/personIdentity";
import { PROGRAM_START } from "@/data/meetings";

export type JourneyGroup =
  | "call" | "link" | "reg" | "m1" | "taste" | "m2" | "domain" | "m3" | "inst" | "doc" | "done" | "closed";

/** אבני הדרך, לפי הסדר. `group` = לאן נופל/ת מי שזו אבן הדרך האחרונה שלו/ה */
export const MILESTONES = [
  { id: "board", label: "בלוח אינטק", kind: "pre", group: "call" },
  { id: "talked", label: "ענו בטלפון", kind: "pre", group: "link" },
  { id: "link", label: "קיבלו קישור", kind: "pre", group: "reg" },
  { id: "reg", label: "נכנסו לאפליקציה", kind: "app", group: "m1" },
  { id: "m1", label: "פגישה 1", kind: "meeting", group: "taste" },
  { id: "taste", label: "שתי טעימות", kind: "gate", group: "m2" },
  { id: "m2", label: "פגישה 2", kind: "meeting", group: "domain" },
  { id: "domain", label: "בחירת תחום", kind: "gate", group: "m3" },
  { id: "m3", label: "פגישה 3", kind: "meeting", group: "inst" },
  { id: "inst", label: "בחירת מוסד", kind: "gate", group: "doc" },
  { id: "doc", label: "אישור לימודים", kind: "doc", group: "done" },
] as const;
export type MilestoneId = (typeof MILESTONES)[number]["id"];

/** כותרת כל קבוצה במילים של מה שחסר — זה מה שהרכז/ת קורא/ת */
export const GROUP_LABEL: Record<JourneyGroup, { title: string; hint: string }> = {
  call: { title: "עוד לא דיברנו", hint: "לפני שיחה ראשונה, או שלא ענו" },
  link: { title: "דיברנו — לא נשלח קישור", hint: "ענו בטלפון ואין עדות שקיבלו קישור" },
  reg: { title: "קיבלו קישור — לא נכנסו לאפליקציה", hint: "לפי מה שקרה עם הקישור" },
  m1: { title: "נכנסו לאפליקציה — פגישה 1 לא התקיימה", hint: "לא קבעו, קבעו לעתיד, לא הגיעו, או שלא סומנה" },
  taste: { title: "אחרי פגישה 1 — עוד אין שתי טעימות", hint: "טעימה = הגיעו לשאלון החוויה" },
  m2: { title: "שתי טעימות — פגישה 2 לא התקיימה", hint: "" },
  domain: { title: "אחרי פגישה 2 — לא בחרו תחום", hint: "איפה בשלב המסלולים" },
  m3: { title: "בחרו תחום — פגישה 3 לא התקיימה", hint: "" },
  inst: { title: "אחרי פגישה 3 — לא בחרו מוסד", hint: "" },
  doc: { title: "בחרו מוסד — אין עדיין אישור לימודים", hint: "" },
  done: { title: "נרשמו ללימודים", hint: "העלו אישור, או מסומנים בלוח" },
  closed: { title: "יצאו מהתהליך", hint: "לא רלוונטי · לא מעוניין/ת · הופנה · נעלם" },
};

export const CLOSED_STATUS = ["לא מעוניין", "לא רלוונטי", "הופנה לגורם חיצוני", "נעלם"];
const NOT_TALKED = (s: string) => !s || s.startsWith("אין מענה") || s.startsWith("לפני שיחה") || s === "נעלם";
const LINK_STATUSES = ["נשלח קישור", "בתהליך פעיל", "סיימ/ה תהליך", "נרשמ/ה ללימודים"];

export type JRow = {
  id: string; name: string; phone: string; email: string; status: string; coordinator: string;
  clickedAt: string; mailedAt: string; mailFail: string; firstCall: string; inApp?: boolean;
};
export type JCand = {
  id: string; phone: string | null; cohort: string | null; fast_track_domain: string | null;
  chosen_domain: string | null; created_at: string | null; last_active_at: string | null;
  phone_verified?: boolean | null; first_name?: string | null;
};
export type JEvent = { candidate_id: string; name: string; props: unknown; created_at: string };
export type JBooking = {
  id: number; title: string | null; start_time: string; created_at?: string | null;
  attendee_phone: string | null; attendee_email: string | null; trigger: string | null; outcome: string | null;
  uid?: string | null; puid?: string | null; movedFrom?: string | null;
};
export type JStatusLog = { item_id: string | number; to_value: string | null; changed_at: string };

export type JourneyPerson = {
  itemId: string;
  name: string;
  phone: string;
  status: string;
  coordinator: string;
  candidateId: string | null;
  cohort: string;
  /** אבן הדרך הרחוקה ביותר שיש לה עדות */
  reached: MilestoneId;
  group: JourneyGroup;
  /** הצעד בתוך הקבוצה, במילים */
  step: string;
  /** מאז מתי עומד/ת כאן (העדות של אבן הדרך האחרונה), ISO או null */
  since: string | null;
  days: number | null;
  /** פגישה עתידית קבועה (כל סוג) — "לא תקוע/ה, מחכה" */
  nextMeeting: string | null;
  /** כניסה אחרונה לאפליקציה */
  lastActive: string | null;
  /** טעימות שלמות (הגיעו לשאלון החוויה) */
  tastes: number;
  /** כמה פגישות ביומן קרו (0–3, במספור של Cal) — לעמודה "מספר פגישה" */
  meetingsDone: 0 | 1 | 2 | 3;
};

const DAY = 864e5;
const p = (e: JEvent) => (e.props ?? {}) as Record<string, unknown>;
const toMs = (v: unknown) => { const t = v ? Date.parse(String(v)) : NaN; return Number.isFinite(t) ? t : 0; };

type Meet = { booked: boolean; future: string | null; held: string | null; noShow: string | null; unmarked: string | null; bookedAt: string | null };

/*
  היומן הישן של סיון — "פגישת תוכנית חשיפה (In-Tech) בין…" — שימש גם באוקטובר לפגישה 1 (22.12: 4 הזמנות,
  3 התקיימו). meetingKind מחזיר לו null בכוונה, כי לפני 1.9 זה סבב אוגוסט שלא נספר. כאן כל ההזמנות
  כבר אחרי PROGRAM_START, ולכן הוא פגישה 1.
*/
const OLD_M1 = /^פגישת תוכנית חשיפה/;
const kindOf = (b: JBooking) => meetingKind(b.title) ?? (OLD_M1.test(b.title ?? "") ? 1 : null);

function meetings(bks: JBooking[], k: 1 | 2 | 3, now: number): Meet {
  const all = bks.filter(b => kindOf(b) === k).sort((a, b) => a.start_time.localeCompare(b.start_time));
  const past = all.filter(b => toMs(b.start_time) <= now);
  const future = all.find(b => toMs(b.start_time) > now)?.start_time ?? null;
  /* "עברה" רק שעה אחרי תחילתה — כמו בפגישות שלי (29.10) */
  const ended = past.filter(b => toMs(b.start_time) + 3600e3 <= now);
  return {
    booked: all.length > 0,
    future: future ?? past.find(b => toMs(b.start_time) + 3600e3 > now)?.start_time ?? null,
    held: ended.find(b => b.outcome === "happened")?.start_time ?? null,
    noShow: ended.filter(b => b.outcome === "no_show").at(-1)?.start_time ?? null,
    unmarked: ended.filter(b => !b.outcome).at(-1)?.start_time ?? null,
    bookedAt: all.map(b => b.created_at ?? b.start_time).filter(Boolean).sort()[0] ?? null,
  };
}

/** אותו כלל כמו reconcile-main ומסך הטעימות: הגיע/ה לשאלון החוויה */
export function completedTastes(evs: JEvent[]): Set<string> {
  const out = new Set<string>();
  for (const e of evs) {
    const pr = p(e);
    if ((e.name === "scct_done" || (e.name === "taste_done" && (pr.step === "experience" || !pr.step))) && pr.domain) {
      out.add(String(pr.domain));
    }
  }
  return out;
}

export function buildJourney(input: {
  rows: JRow[];
  candidates: JCand[];
  events: JEvent[];
  bookings: JBooking[];
  statusLog: JStatusLog[];
  /** איפה בהרשמה עצר/ה, לפי מזהה שורה (registrationStops) */
  regStops: Map<string, string>;
  now?: number;
}): JourneyPerson[] {
  const now = input.now ?? Date.now();

  /* הזמנות תקפות: בלי ביטולים, בלי מועד ישן של פגישה שהוזזה, בלי מה שקדם לתוכנית */
  const uidOf = (b: JBooking) => b.puid ?? b.uid ?? null;
  const cancelled = new Set(input.bookings.filter(b => b.trigger === "BOOKING_CANCELLED").map(uidOf).filter(Boolean));
  const moved = new Set(input.bookings.map(b => b.movedFrom).filter(Boolean));
  const valid = input.bookings.filter(b =>
    b.trigger !== "BOOKING_CANCELLED" && !cancelled.has(uidOf(b) ?? "") && !moved.has(uidOf(b) ?? "")
    && b.start_time >= PROGRAM_START && (b.attendee_phone || b.attendee_email));

  /* אדם = טלפון או מייל, גם בשרשרת (personIdentity) — הזמנה עם מייל בלבד עדיין מתחברת לשורה */
  const ids = clusterPeople([
    ...valid.map(b => ({ phone: b.attendee_phone, email: b.attendee_email })),
    ...input.rows.map(r => ({ phone: r.phone, email: r.email })),
  ]);
  const bookingsOf = new Map<string, JBooking[]>();
  valid.forEach((b, i) => bookingsOf.set(ids[i], [...(bookingsOf.get(ids[i]) ?? []), b]));

  /* מועמד/ת לפי טלפון. כמה שורות לאותו טלפון (דפדפנים ישנים) — המאומת/ת, ואחריו/ה מי שיש לו/ה הכי הרבה אירועים */
  const evBy = new Map<string, JEvent[]>();
  for (const e of input.events) evBy.set(e.candidate_id, [...(evBy.get(e.candidate_id) ?? []), e]);
  const candBy = new Map<string, JCand[]>();
  for (const c of input.candidates) {
    const k = phoneKey(c.phone);
    if (k) candBy.set(k, [...(candBy.get(k) ?? []), c]);
  }
  const logBy = new Map<string, JStatusLog[]>();
  for (const l of input.statusLog) {
    const k = String(l.item_id);
    logBy.set(k, [...(logBy.get(k) ?? []), l]);
  }

  return input.rows.map((r, j) => {
    const bks = bookingsOf.get(ids[valid.length + j]) ?? [];
    const cands = (candBy.get(phoneKey(r.phone)) ?? [])
      .sort((a, b) => Number(!!b.phone_verified) - Number(!!a.phone_verified)
        || (evBy.get(b.id)?.length ?? 0) - (evBy.get(a.id)?.length ?? 0));
    const cand = cands[0] ?? null;
    const evs = cands.flatMap(c => evBy.get(c.id) ?? []);
    const has = (n: string, f?: (x: Record<string, unknown>) => boolean) => evs.some(e => e.name === n && (!f || f(p(e))));
    const firstAt = (n: string, f?: (x: Record<string, unknown>) => boolean) =>
      evs.filter(e => e.name === n && (!f || f(p(e)))).map(e => e.created_at).sort()[0] ?? null;
    const cohort = String(cand?.cohort ?? "main");
    const alumni = cohort === "alumni";
    const fast = !!cand?.fast_track_domain;
    const log = (logBy.get(r.id) ?? []).sort((a, b) => a.changed_at.localeCompare(b.changed_at));
    const status = r.status ?? "";

    const m1 = meetings(bks, 1, now);
    /* בוגרים: פגישה 2 שלהם היא נעילת המסלול — כלומר התחנה של פגישה 3 (31.8) */
    const m2 = alumni ? meetings([], 2, now) : meetings(bks, 2, now);
    const m3 = alumni ? meetings(bks, 2, now) : meetings(bks, 3, now);
    const tastes = completedTastes(evs);

    const talkedLog = log.find(l => !NOT_TALKED(l.to_value ?? ""));
    const linkLog = log.find(l => LINK_STATUSES.includes(l.to_value ?? ""));
    const enrolledLog = log.find(l => (l.to_value ?? "").startsWith("נרשמ"));

    /*
      העדות לכל אבן דרך: { ok, at } — at הוא התאריך כשידוע. ⚠️ לא `??` על מחרוזות:
      בלוח שדה ריק הוא "" ולא null, ו-`"" ?? x` מחזיר "" — כלומר "יש עדות".
    */
    type Ev = { ok: boolean; at: string | null };
    const yes = (...ats: (string | null | undefined)[]): Ev => ({ ok: true, at: ats.find(a => !!a) ?? null });
    const no: Ev = { ok: false, at: null };
    const pick = (...evs: Ev[]): Ev => evs.find(e => e.ok) ?? no;
    const at = (v: string | null) => (v ? yes(v) : no);

    const m1Ev = pick(at(m1.held), at(firstAt("meeting1_checkin", x => x.result === "yes")));
    /* בוגרים: אין טעימות, פגישה 2 ובחירת תחום. מסלול מקוצר: ישר לשלב 4. שניהם — רק אחרי פגישה 1 */
    const skipToPaths = alumni || fast;
    const evidence: Record<MilestoneId, Ev> = {
      board: yes(),
      talked: pick(at(talkedLog?.changed_at ?? null), !NOT_TALKED(status) ? yes(r.firstCall) : no),
      link: pick(at(linkLog?.changed_at ?? null), at(r.mailedAt || null),
        LINK_STATUSES.includes(status) || r.clickedAt ? yes(r.clickedAt) : no),
      reg: pick(cand ? yes(cand.created_at) : no, m1.booked ? yes(m1.bookedAt) : no),
      m1: m1Ev,
      taste: tastes.size >= 2 ? yes(lastTasteAt(evs)) : skipToPaths ? m1Ev : no,
      m2: alumni || fast ? m1Ev : pick(at(m2.held), at(firstAt("meeting2_checkin", x => x.result === "yes"))),
      domain: alumni ? m1Ev : pick(at(firstAt("domain_committed")), cand?.chosen_domain ? yes() : no),
      m3: pick(at(m3.held), at(firstAt("meeting3_checkin", x => x.result === "yes"))),
      inst: at(firstAt("institution_committed")),
      doc: pick(at(firstAt("enrollment_doc_uploaded")), status.startsWith("נרשמ") ? yes(enrolledLog?.changed_at) : no),
    };
    let far = 0;
    MILESTONES.forEach((m, i) => { if (evidence[m.id].ok) far = i; });
    const reached = MILESTONES[far].id;
    const closed = CLOSED_STATUS.some(c => status.startsWith(c));
    const group: JourneyGroup = closed && reached !== "doc" ? "closed" : MILESTONES[far].group;

    /*
      "מספר פגישה" (22.12) — כמה מהפגישות ביומן באמת קרו, במספור של Cal ולא של אבני הדרך: לבוגרים
      פגישה 2 היא נעילת המסלול, ולמסלול המקוצר אין פגישה 2 — אז אחרי פגישה 1 הבאה היא 3.
      קרתה = **רק** סימון של רכז/ת "התקיימה" (נתי, 22.12 — לא "היה טוב" של המשתתף/ת). פגישה מאוחרת
      שסומנה מעידה על הקודמות.
    */
    const held2 = alumni ? !!m3.held : !!m2.held;
    const held3 = !alumni && !!m3.held;
    const meetingsDone = held3 ? 3 : held2 ? 2 : m1.held ? 1 : 0;

    const since = evidence[reached].at;
    const nextMeeting = [m1.future, m2.future, m3.future].filter(Boolean).sort()[0] ?? null;
    const lastEv = evs.map(e => e.created_at).sort().at(-1) ?? null;
    const lastActive = [cand?.last_active_at, lastEv].filter(Boolean).sort().at(-1) ?? null;

    return {
      itemId: r.id, name: r.name, phone: r.phone, status, coordinator: r.coordinator,
      candidateId: cand?.id ?? null, cohort, reached, group,
      step: stepOf(group, { r, status, m1, m2, m3, has, tastes, regStop: input.regStops.get(r.id) ?? null, alumni }),
      since, days: since ? Math.floor((now - toMs(since)) / DAY) : null,
      nextMeeting, lastActive, tastes: tastes.size, meetingsDone,
    };
  });
}

function lastTasteAt(evs: JEvent[]): string | null {
  const done = evs.filter(e => e.name === "scct_done" || (e.name === "taste_done" && (p(e).step === "experience" || !p(e).step)));
  /* השנייה, לא האחרונה: מאז היא כבר יכלה לקבוע פגישה 2 */
  const byDomain = new Map<string, string>();
  for (const e of done.sort((a, b) => a.created_at.localeCompare(b.created_at))) {
    const d = String(p(e).domain ?? ""); if (d && !byDomain.has(d)) byDomain.set(d, e.created_at);
  }
  return [...byDomain.values()].sort()[1] ?? null;
}

function meetingStep(m: Meet, n: number): string {
  if (m.future) return `קבעו פגישה ${n} — מחכים לה`;
  if (m.unmarked && !m.noShow) return `פגישה ${n} עברה ולא סומנה ב-Cal`;
  if (m.noShow) return `לא הגיעו לפגישה ${n}`;
  if (m.unmarked) return `פגישה ${n} עברה ולא סומנה ב-Cal`;
  return `לא קבעו פגישה ${n}`;
}

function stepOf(g: JourneyGroup, x: {
  r: JRow; status: string; m1: Meet; m2: Meet; m3: Meet; tastes: Set<string>; alumni: boolean; regStop: string | null;
  has: (n: string, f?: (x: Record<string, unknown>) => boolean) => boolean;
}): string {
  switch (g) {
    case "call": return x.status.startsWith("אין מענה") ? x.status : x.status || "לפני שיחה ראשונה";
    case "link": return x.status || "בלי סטטוס";
    case "reg":
      if (x.regStop) return x.regStop;
      if (x.r.clickedAt) return "לחצו על הקישור — אין עדות שהגיעו להרשמה";
      if (x.r.mailFail) return `לא לחצו · מייל הפתיחה: ${x.r.mailFail}`;
      return x.r.mailedAt ? "לא לחצו על הקישור" : "לא לחצו · מייל הפתיחה לא יצא";
    case "m1":
      if (!x.m1.booked) return x.has("meeting_open") ? "פתחו את היומן ולא קבעו" : "לא פתחו את היומן";
      return meetingStep(x.m1, 1);
    case "taste": {
      if (x.tastes.size === 1) return "טעימה אחת שלמה";
      if (x.has("sim_start")) return "התחילו טעימה ולא הגיעו לשאלון החוויה";
      return "לא התחילו טעימה";
    }
    case "m2": return meetingStep(x.m2, 2);
    case "domain":
      if (x.has("paths_domain_gate")) return "הגיעו לבחירת התחום ולא בחרו";
      if (x.has("track_choice")) return "בחרו מסלול — לא הגיעו לבחירת התחום";
      if (x.has("paths_quiz_done")) return "סיימו את שאלון המסלולים";
      if (x.has("paths_question")) return "התחילו את שאלון המסלולים";
      return "לא פתחו את שלב המסלולים";
    case "m3": return meetingStep(x.m3, x.alumni ? 2 : 3);
    case "inst": return x.has("plan_inst_gate") ? "הגיעו לבחירת המוסד ולא בחרו" : "לא הגיעו לבחירת המוסד";
    case "doc": return "לא העלו אישור לימודים";
    case "done": return x.has("enrollment_doc_uploaded") ? "העלו אישור לימודים" : "מסומנים בלוח כנרשמים";
    case "closed": return x.status;
  }
}
