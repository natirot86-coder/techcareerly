/**
 * src/lib/intechDashboard.ts — היעדים של In-Tech, מחושבים כאן ומוצגים במאנדיי (נתי, 29.10).
 *
 * האפליקציה מחשבת ומאנדיי מציג: לוח ניהול פרטי ("ניהול In-Tech — יעדים"),
 * שורה לכל (צוות | רכז/ת) × חודש, ודשבורד רגיל של מאנדיי מעליו. כל הנוסחאות
 * כאן — כדי שלא יהיו שני דשבורדים עם שני מספרים לאותו דבר.
 *
 * ─── ההגדרות (סוכמו עם נתי 29.10) ───────────────────────────────────────────
 * • שנה: 1.7.2026–30.6.2027. יעד: 1,600 מתחילים · 800 נרשמים.
 * • **התחיל/ה** = הפגישה הראשונה ב-Cal (תאריך הפגישה, לא הקביעה — את מועד
 *   הקביעה של הוותיקות לא שמרנו). כולל סבב אוגוסט של סיון. בלי ביטולים,
 *   בלי "ראיון קורס" (אינו פגישת תוכנית), ורק פגישות שכבר קרו. נזקף לבעל/ת היומן.
 * • **נרשם/ה** = סטטוס "נרשמ/ה ללימודים" בלוח **או** אישור לימודים באפליקציה —
 *   המוקדם, פעם אחת לאדם (לפי טלפון). **"דיווח בלבד" כן נספר** (נתי, 16.12 —
 *   קורסי רשות החדשנות נספרים ביעד ה-800), בתאריך 15.7.2026. רק בדוח הזה —
 *   לעולם לא במסכי הרכזים ובאנליטיקות.
 * • **כל נרשם/ה הוא/היא גם מתחיל/ה** (נתי, 16.12), לכל המאוחר ביום ההרשמה.
 * • **שיחה ראשונה** = עמודת התאריך שנחתמת בלוח (intechHistory) — נחתמת בניסיון הראשון,
 *   גם כשלא ענו. ההמתנה = מיום הכניסה ללוח אינטק ועד הניסיון. חציון, לא ממוצע.
 *   **מ-17.12 (נתי) "שיחות ראשונות" סופר רק שיחות שקרו** — השורה הגיעה פעם לסטטוס שאינו
 *   "אין מענה"/"נעלם", בחודש שבו הגיעה אליו. מי שלא ענה אף פעם נספר בנפרד (callsNoAnswer).
 *
 * ─── המכסה ───────────────────────────────────────────────────────────────────
 * המכסה היא **של הצוות**, וכל רכז/ת מקבל/ת חלק לפי `quota_weight` — כך שמי
 * שמצטרף/ת או עוזב/ת לא שובר/ת חישוב שהניח צוות קבוע.
 * • מכסת החודש (מתגלגלת) = (יעד − מה שנעשה עד תחילת החודש) ÷ החודשים שנשארו.
 * • פער מצטבר = מה שנעשה − הקצב הבסיסי (יעד ÷ 12 לכל חודש). לא סכום המכסות
 *   המתגלגלות — הוא מתנפח מעצמו ככל שמפגרים, ואז פער של חודש נספר פעמיים.
 * • חודש שנגמר נכתב פעם אחת וננעל.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { normPhone } from "@/lib/monday";
import { clusterPeople } from "@/lib/personIdentity";
import { matchCoordinator, type CoordinatorRow } from "@/lib/coordinatorLookup";
import { BEFORE_FIRST_CALL, COL_FIRST_CALL, COL_STATUS, COL_COORD, ilDate } from "@/lib/intechHistory";
import { liveBookings } from "@/lib/bookings";
import { PROGRAM_START } from "@/data/meetings";
import { fetchAll } from "@/lib/fetchAll";

const INTECH_BOARD = process.env.MONDAY_INTECH_BOARD ?? "18433888639";
const COL_PHONE = "text_mm7tmnqc";
const COL_EMAIL = "text_mm7tase7";
/* סטטוסים שאומרים "התחיל/ה" גם בלי פגישה ב-Cal (31.10) */
const STARTED_STATUSES = ["בתהליך פעיל", "סיימ/ה תהליך", "נרשמ/ה ללימודים"];
/* החשבון שהאפליקציה כותבת דרכו ללוח (הטוקן של נתי) */
const APP_MONDAY_USER = 33064689;
/*
 * שורות בלוח אינטק שסומנו "בתהליך פעיל" בלי שהייתה פגישה 1 — לא נספרות כ"התחיל/ה" דרך הסטטוס
 * (נתי, 17.12). הכלל סופר את הפעם הראשונה שאדם סימן את הסטטוס, ולכן תיקון בלוח לא מוריד מהספירה.
 * לפי מזהה שורה, לעולם לא לפי שם. פגישה ב-Cal או הרשמה עדיין נספרות כרגיל.
 */
const NOT_A_START_ITEMS = new Set<string>([
  "13201546193", // שיחת טלפון בלבד, סוכם שיעקוב לבד אחרי קורסים (מאיה, 17.12)
]);
const REPORT_ONLY = "נרשמו ללימודים — דיווח בלבד";
const ENROLLED = "נרשמ/ה ללימודים";
const NO_ANSWER_PREFIX = "אין מענה";
/* סטטוסים שאינם עדות לשיחה: עוד לא דיברו, או ניסו ולא ענו */
const NOT_TALKED = (s: string) => !s || s.startsWith(NO_ANSWER_PREFIX) || s === "נעלם" || s.startsWith("לפני שיחה");
const CLOSED_NOT_FIT = ["לא רלוונטי", "לא מעוניין בתוכנית"];

const YEAR_START = "2026-07";
const MONTHS = 12;
const TARGET = { starts: 1600, enrolled: 800 };

/*
 * שני לוחות ולא אחד: לווידג'ט "מספר" של מאנדיי אין סינון, ולכן שורות צוות
 * ושורות רכזים באותו לוח היו נספרות פעמיים בכל סכום.
 */
type ColKey = "month" | "coord" | "starts" | "startsQuota" | "startsGap" | "enrolled" | "enrollQuota"
  | "enrollGap" | "firstCalls" | "medianWait" | "waitingNow" | "noAnswerNow" | "oldestWait"
  | "nextStartsQuota" | "nextEnrollQuota" | "locked" | "updated" | "unassignedWaiting"
  /* בלי עמודה בלוח הניהול — לדף הבקרה בלבד */
  | "callsNoAnswer";
const TARGET_BOARD: Record<"team" | "coords", { board: string; group: string; col: Partial<Record<ColKey, string>> }> = {
  team: {
    board: "18437652475", group: "group_mm8kjmxr",
    col: {
      month: "date_mm8knmy8", coord: "color_mm8ktv09",
      starts: "numeric_mm8kccx5", startsQuota: "numeric_mm8k16g0", startsGap: "numeric_mm8kjc5",
      enrolled: "numeric_mm8kh0v", enrollQuota: "numeric_mm8kn0h9", enrollGap: "numeric_mm8knjxm",
      firstCalls: "numeric_mm8k4yb4", medianWait: "numeric_mm8kg898",
      waitingNow: "numeric_mm8km7k7", noAnswerNow: "numeric_mm8kv6c9", oldestWait: "numeric_mm8k7f6r",
      nextStartsQuota: "numeric_mm8k1j5q", nextEnrollQuota: "numeric_mm8k2pss",
      locked: "boolean_mm8kf45a", updated: "text_mm8kn6dj",
      /* ממתינים בלי רכז/ת — מאיה משייכת מתצוגת "ממתינים לשיוך" בלוח אינטק (29.10) */
      unassignedWaiting: "numeric_mm8kh4jg",
    },
  },
  coords: {
    board: "18437653634", group: "group_mm8keq80",
    col: {
      month: "date_mm8kznn8", coord: "color_mm8kx6st",
      starts: "numeric_mm8kcsn6", startsQuota: "numeric_mm8k5h8w", startsGap: "numeric_mm8k21sb",
      enrolled: "numeric_mm8krzmn", enrollQuota: "numeric_mm8kkagr", enrollGap: "numeric_mm8k5tmp",
      firstCalls: "numeric_mm8kfcjf", medianWait: "numeric_mm8kafb",
      waitingNow: "numeric_mm8kzmx9", noAnswerNow: "numeric_mm8kwge0", oldestWait: "numeric_mm8kknkh",
      nextStartsQuota: "numeric_mm8kzayb", nextEnrollQuota: "numeric_mm8knkzq",
      locked: "boolean_mm8k3fwp", updated: "text_mm8k5aqx",
    },
  },
};

async function gql<T>(query: string, variables?: Record<string, unknown>): Promise<T | null> {
  const token = process.env.MONDAY_TOKEN;
  if (!token) return null;
  const r = await fetch("https://api.monday.com/v2", {
    method: "POST",
    headers: { Authorization: token, "Content-Type": "application/json", "API-Version": "2024-10" },
    body: JSON.stringify({ query, variables }),
  });
  const j = await r.json();
  if (j.errors) { console.error("[intechDashboard]", JSON.stringify(j.errors).slice(0, 300)); return null; }
  return j.data as T;
}

/* ── חודשים ─────────────────────────────────────────────────────────────── */

const monthOf = (d: Date | string) => ilDate(typeof d === "string" ? new Date(d) : d).slice(0, 7);
const yearMonths = (() => {
  const [y, m] = YEAR_START.split("-").map(Number);
  return Array.from({ length: MONTHS }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 + i, 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  });
})();
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b), h = Math.floor(s.length / 2);
  return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
};
const round1 = (x: number) => Math.round(x * 10) / 10;

/* ── איסוף ──────────────────────────────────────────────────────────────── */

type Coord = CoordinatorRow & { quota_weight: number; created_at: string };
type Event = { person: string; month: string; coord: string | null };

type BoardItem = { id: string; created_at: string; column_values: { id: string; text: string | null }[] };

async function boardItems(): Promise<BoardItem[] | null> {
  const d = await gql<{ boards: { items_page: { cursor: string | null; items: BoardItem[] } }[] }>(
    `{ boards(ids: ${INTECH_BOARD}) { items_page(limit: 500) { cursor items { id created_at column_values(ids: ["${COL_STATUS}","${COL_COORD}","${COL_PHONE}","${COL_EMAIL}","${COL_FIRST_CALL}"]) { id text } } } } }`);
  const p = d?.boards[0]?.items_page;
  if (!p || p.cursor) return null;   // יותר מ-500 שורות — לא מחשבים חצי לוח בשקט
  return p.items;
}

/*
 * "התחיל/ה" = המוקדם מבין שניים (נתי, 31.10):
 *   1. פגישה ב-Cal שהרכז/ת סימן/ה "התקיימה" (נזקפת לבעל/ת היומן; 28.12 — עד אז: שהמועד שלה עבר);
 *   2. הפעם הראשונה שהסטטוס בלוח הגיע ל"בתהליך פעיל" או הלאה (מההיסטוריה,
 *      נזקפת לרכז/ת בשורה) — 3 פעילים נפגשו מחוץ ל-Cal ולא נספרו לעולם.
 *   3. כל מי שנספר/ת כנרשם/ה (כולל "דיווח בלבד") — ביום ההרשמה, אם אין מוקדם יותר.
 */
async function starts(db: SupabaseClient, now: Date, items: BoardItem[], coords: Coord[], enrolled: Enrolled[]): Promise<{ events: Event[]; undated: number }> {
  const { data } = await fetchAll(() => db.from("cal_bookings")
    .select("trigger, title, start_time, outcome, coordinator_id, attendee_name, attendee_phone, attendee_email, organizer_email, uid:raw->>uid, puid:raw->payload->>uid, movedFrom:raw->payload->>rescheduleUid").order("id"));
  /*
   * (16.12) שלושה סוגי שורות שנספרו בטעות כ"התחיל/ה":
   * • פגישה שבוטלה — שורת הביטול סוננה, אבל שורת הקביעה של אותה פגישה נשארה;
   * • פגישה שהוזזה — המועד הישן נשאר כשורה ונספר כאילו התקיים;
   * • פגישת בדיקה של הצוות — מוזמן/ת = בעל/ת היומן, או מייל של איש/אשת סגל.
   */
  const staffEmails = new Set(coords.map(c => (c as { email?: string }).email?.trim().toLowerCase()).filter(Boolean));
  /* יומן של מי שלא מלווה משתתפים (נתי, ישראל) — אף פגישה בו לא התקיימה (נתי, 16.12).
     הזמנות שנחתו שם היו מתקופת יומן ברירת המחדל (עד 11.10), לא פגישות תוכנית */
  const nonStaffCalendars = new Set(coords.filter(c => c.takes_participants === false)
    .map(c => (c as { email?: string }).email?.trim().toLowerCase()).filter(Boolean));
  /* (17.12) גם מוזמן/ת בשם המלא של איש/אשת סגל — סיון הזמינה את עצמה מהמייל הפרטי (11.8) */
  const squash = (x: string) => x.replace(/\s+/g, " ").trim();
  const staffNames = coords.map(c => squash(c.name ?? "")).filter(nm => nm.includes(" "));
  const isTest = (b: { attendee_email: string | null; organizer_email: string | null; attendee_name?: string | null }) => {
    const a = (b.attendee_email ?? "").trim().toLowerCase();
    const o = (b.organizer_email ?? "").trim().toLowerCase();
    const nm = squash(b.attendee_name ?? "");
    return nonStaffCalendars.has(o) || (!!a && (a === o || staffEmails.has(a))) || staffNames.some(sn => nm.startsWith(sn));
  };
  /*
   * (28.12, נתי) **רק פגישה שהרכז/ת סימן/ה "התקיימה"** היא התחלה — אותו כלל כמו שער שלב 4 באפליקציה.
   * עד היום נספרה כל פגישה שהמועד שלה עבר (ההגדרה מ-31.10, לפני שהיה איפה לסמן), כולל 12 אנשים
   * שסומנו רק "לא הגיע/ה". חריג: סבב אוגוסט של סיון (לפני PROGRAM_START) — נספר בהחלטת נתי, ואיש לא
   * יסמן אותו (הוא מוסתר במכוון מ"ממתינות לסימון"). הזמנה תקפה מ-bookings.ts.
   */
  const valid = liveBookings(data ?? []).filter(b =>
    b.start_time && (b.outcome === "happened" || b.start_time < PROGRAM_START) && !isTest(b) &&
    !(b.title ?? "").includes("ראיון קורס") &&
    Date.parse(b.start_time) <= now.getTime() &&
    (b.attendee_phone || b.attendee_email));

  const v = (it: BoardItem, id: string) => (it.column_values.find(c => c.id === id)?.text ?? "").trim();
  const started = items.filter(it => STARTED_STATUSES.includes(v(it, COL_STATUS)) && !NOT_A_START_ITEMS.has(it.id));
  /* ⚠️ רק שינוי של אדם. "בתהליך פעיל" נכתב אוטומטית ברגע הקביעה ב-Cal (מחשבון
     האפליקציה) — ספירה שלו הייתה מקדימה את ההתחלה מהפגישה לקביעה */
  const { data: log } = await fetchAll(() => db.from("intech_status_log").select("item_id, changed_at")
    .eq("column_id", COL_STATUS).in("to_value", STARTED_STATUSES).neq("user_id", APP_MONDAY_USER).order("changed_at").order("item_id"));
  const firstLog = new Map<string, string>();
  for (const r of log ?? []) if (!firstLog.has(String(r.item_id))) firstLog.set(String(r.item_id), r.changed_at as string);

  /* אדם = טלפון *או* מייל (personIdentity) — פגישות ושורות לוח באותו אשכול */
  const people = clusterPeople([
    ...valid.map(b => ({ phone: b.attendee_phone, email: b.attendee_email })),
    ...started.map(it => ({ phone: v(it, COL_PHONE), email: v(it, COL_EMAIL) })),
    ...enrolled.map(e => ({ phone: e.phone, email: e.email })),
  ]);
  const first = new Map<string, { at: string; coord: string | null }>();
  const put = (p: string, at: string, coord: string | null) => {
    const cur = first.get(p);
    if (!cur || at < cur.at) first.set(p, { at, coord });
  };
  valid.forEach((b, i) => put(people[i], b.start_time, b.coordinator_id));
  let undated = 0;
  started.forEach((it, j) => {
    const p = people[valid.length + j];
    const at = firstLog.get(it.id);
    if (at) put(p, at, matchCoordinator(coords, v(it, COL_COORD))?.id ?? null);
  });
  /* כל מי שמדווח/ת כנרשם/ה מדווח/ת גם כמתחיל/ה (נתי, 16.12) — לכל המאוחר ביום ההרשמה.
     פגישה מוקדמת יותר גוברת, כי put שומר את המוקדם */
  enrolled.forEach((e, k) => put(people[valid.length + started.length + k], e.at, e.coord));
  /* בלי תאריך: הסטטוס נקבע לפני שההיסטוריה נשמרה (4.10), ואין פגישה ב-Cal ואין הרשמה */
  undated = new Set(started.map((_, j) => people[valid.length + j]).filter(p => !first.has(p))).size;
  return { events: [...first].map(([person, x]) => ({ person, month: monthOf(x.at), coord: x.coord })), undated };
}

/* מי שנרשם/ה — עם זהות, כדי שאפשר יהיה לספור אותו/ה גם כמתחיל/ה (נתי, 16.12) */
type Enrolled = { phone: string; email: string; at: string; coord: string | null };

/*
 * "דיווח בלבד" — בוגרי קורסי רשות החדשנות (סייבר ותקשורת ענן), שהועברו מהלוח
 * הראשי ב-4.10 כדי לדווח עליהם למשרד העבודה. **נספרים ביעד ה-800** (נתי, 16.12).
 * לשורות אין תאריך רישום; הקורסים נפתחו בין אמצע יולי לאמצע אוגוסט, והתאריך
 * המדווח שסוכם הוא 15.7.2026. שורה שסומנה ביד מאוחר יותר (יש לה היסטוריה) —
 * לפי תאריך הסימון.
 */
const REPORT_ONLY_DATE = "2026-07-15T09:00:00.000Z";

async function enrollments(db: SupabaseClient, items: BoardItem[], coords: Coord[]): Promise<{ events: Event[]; undated: number; reportOnly: number; people: Enrolled[] }> {
  const byPerson = new Map<string, { at: string; coord: string | null; phone: string; email: string }>();
  const put = (person: string, at: string, coord: string | null, phone = "", email = "") => {
    const cur = byPerson.get(person);
    if (!cur || at < cur.at) byPerson.set(person, { at, coord: coord ?? cur?.coord ?? null, phone: phone || cur?.phone || "", email: email || cur?.email || "" });
  };

  /* דיווח בלבד */
  const { data: roLog } = await fetchAll(() => db.from("intech_status_log").select("item_id, changed_at")
    .eq("column_id", COL_STATUS).eq("to_value", REPORT_ONLY).order("changed_at").order("item_id"));
  const roFirst = new Map<string, string>();
  for (const r of roLog ?? []) if (!roFirst.has(String(r.item_id))) roFirst.set(String(r.item_id), r.changed_at);
  const ro = items.filter(it => (it.column_values.find(c => c.id === COL_STATUS)?.text ?? "").trim() === REPORT_ONLY);
  for (const it of ro) {
    const v = (id: string) => (it.column_values.find(c => c.id === id)?.text ?? "").trim();
    const person = normPhone(v(COL_PHONE)) || `item:${it.id}`;
    put(person, roFirst.get(it.id) ?? REPORT_ONLY_DATE, matchCoordinator(coords, v(COL_COORD))?.id ?? null, v(COL_PHONE), v(COL_EMAIL));
  }
  const reportOnly = new Set(ro.map(it => normPhone((it.column_values.find(c => c.id === COL_PHONE)?.text ?? "").trim()) || `item:${it.id}`)).size;

  /* מהלוח: הפעם הראשונה שהסטטוס הפך ל"נרשמ/ה ללימודים" */
  const { data: log } = await fetchAll(() => db.from("intech_status_log").select("item_id, changed_at")
    .eq("column_id", COL_STATUS).eq("to_value", ENROLLED).order("changed_at").order("item_id"));
  const firstLog = new Map<string, string>();
  for (const r of log ?? []) if (!firstLog.has(String(r.item_id))) firstLog.set(String(r.item_id), r.changed_at);
  let undated = 0;
  for (const it of items) {
    const v = (id: string) => (it.column_values.find(c => c.id === id)?.text ?? "").trim();
    const at = firstLog.get(it.id);
    if (!at) { if (v(COL_STATUS) === ENROLLED) undated++; continue; }
    const person = normPhone(v(COL_PHONE)) || `item:${it.id}`;
    put(person, at, matchCoordinator(coords, v(COL_COORD))?.id ?? null, v(COL_PHONE), v(COL_EMAIL));
  }

  /* מהאפליקציה: אישור לימודים שהועלה (תיקייה לכל מועמד/ת) */
  const { data: folders } = await db.storage.from("enrollment-docs").list("", { limit: 1000 });
  const ids = (folders ?? []).map(f => f.name).filter(Boolean);
  if (ids.length) {
    const { data: cands } = await db.from("candidates").select("id, phone, coordinator_id, is_test").in("id", ids);
    for (const c of cands ?? []) {
      if (c.is_test) continue;
      const { data: files } = await db.storage.from("enrollment-docs").list(c.id, { limit: 100 });
      const at = (files ?? []).map(f => f.created_at).filter(Boolean).sort()[0];
      if (at) put(normPhone(c.phone) || `cand:${c.id}`, at, c.coordinator_id, c.phone ?? "");
    }
  }
  return {
    events: [...byPerson].map(([person, v]) => ({ person, month: monthOf(v.at), coord: v.coord })),
    undated, reportOnly,
    people: [...byPerson].map(([person, v]) => ({ phone: v.phone || (person.includes(":") ? "" : person), email: v.email, at: v.at, coord: v.coord })),
  };
}

/* ── החישוב ──────────────────────────────────────────────────────────────── */

export type DashRow = {
  key: string; group: "team" | "coords"; name: string; month: string; coordLabel: string;
  values: Record<ColKey, number | string | boolean | null>;
};

export async function computeDashboard(now = new Date()) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) return { error: "no db" as const };
  const db = createClient(url, key, { auth: { persistSession: false } });

  const [items, coordRes] = await Promise.all([
    boardItems(),
    db.from("coordinators").select("id, name, email, phone, cal_m1, cal_m2, cal_m3, takes_participants, is_intake, quota_weight, created_at").eq("active", true),
  ]);
  if (!items) return { error: "monday unavailable or board > 500 rows" as const };
  const coords = (coordRes.data ?? []) as Coord[];
  const staff = coords.filter(c => c.takes_participants);

  const live = items.filter(it => (it.column_values.find(c => c.id === COL_STATUS)?.text ?? "") !== REPORT_ONLY);
  const v = (it: BoardItem, id: string) => (it.column_values.find(c => c.id === id)?.text ?? "").trim();
  const coordOf = (it: BoardItem) => matchCoordinator(coords, v(it, COL_COORD))?.id ?? null;

  /* הנרשמים קודם (כולל "דיווח בלבד" — נספרים ביעד), ואז המתחילים: כל נרשם/ה הוא/היא גם מתחיל/ה.
     שאר החישובים (שיחות, המתנה, אין מענה) — רק על השורות החיות */
  const enroll = await enrollments(db, items, coords);
  const enrollEv = enroll.events.filter(e => yearMonths.includes(e.month));
  const startRes = await starts(db, now, live, coords, enroll.people);
  const startEv = startRes.events.filter(e => yearMonths.includes(e.month));

  /* שיחות ראשונות והמתנה. העמודה נחתמת בניסיון הראשון — גם כשלא ענו (17.12).
     שיחה שקרתה = השורה הגיעה לסטטוס שאינו "אין מענה"; התאריך — מתי הגיעה אליו לראשונה
     (מהיסטוריית הסטטוסים), ואם קרה לפני שההיסטוריה נשמרה — תאריך העמודה */
  const { data: statusLog } = await fetchAll(() => db.from("intech_status_log").select("item_id, to_value, changed_at")
    .eq("column_id", COL_STATUS).order("changed_at").order("item_id"));
  const talkedAt = new Map<string, string>();
  for (const r of statusLog ?? []) {
    const id = String(r.item_id);
    if (!talkedAt.has(id) && !NOT_TALKED(String(r.to_value ?? ""))) talkedAt.set(id, ilDate(new Date(r.changed_at as string)));
  }
  const attempts = live.flatMap(it => {
    const d = v(it, COL_FIRST_CALL);
    if (!d) return [];
    const talked = talkedAt.get(it.id) ?? (NOT_TALKED(v(it, COL_STATUS)) ? null : d);
    return [{ month: d.slice(0, 7), coord: coordOf(it), wait: daysBetween(ilDate(new Date(it.created_at)), d), talked }];
  });
  const calls = attempts.filter(a => a.talked).map(a => ({ ...a, month: (a.talked as string).slice(0, 7) }));
  const unanswered = attempts.filter(a => !a.talked);
  const notFit = CLOSED_NOT_FIT.map(st => ({ status: st, count: live.filter(it => v(it, COL_STATUS) === st).length }));
  const today = ilDate(now);
  const waiting = live.filter(it => v(it, COL_STATUS) === BEFORE_FIRST_CALL)
    .map(it => ({ coord: coordOf(it), days: daysBetween(ilDate(new Date(it.created_at)), today) }));
  const noAnswer = live.filter(it => v(it, COL_STATUS).startsWith(NO_ANSWER_PREFIX)).map(it => coordOf(it));

  const current = monthOf(now);
  const curIdx = yearMonths.indexOf(current);
  const upTo = curIdx < 0 ? (current < yearMonths[0] ? -1 : MONTHS - 1) : curIdx;

  /* מתי כל רכז/ת "קיים/ת" — המוקדם מבין הצטרפות לסגל והפגישה הראשונה שלו/ה.
     סיון עבדה באוגוסט ונרשמה לסגל בספטמבר; לפי ההצטרפות בלבד היה נמחק לה חודש */
  const activeFrom = new Map(staff.map(c => {
    const firstOwn = startEv.filter(e => e.coord === c.id).map(e => e.month).sort()[0];
    const joined = monthOf(c.created_at);
    return [c.id, firstOwn && firstOwn < joined ? firstOwn : joined];
  }));
  const shareIn = (cid: string, m: string) => {
    const act = staff.filter(c => (activeFrom.get(c.id) ?? "9999") <= m && Number(c.quota_weight) > 0);
    const total = act.reduce((s, c) => s + Number(c.quota_weight), 0);
    const me = act.find(c => c.id === cid);
    return me && total ? Number(me.quota_weight) / total : 0;
  };

  const count = (ev: Event[], m: string, cid?: string) => ev.filter(e => e.month === m && (cid === undefined || e.coord === cid)).length;
  const stamp = new Intl.DateTimeFormat("he-IL", { timeZone: "Asia/Jerusalem", dateStyle: "short", timeStyle: "short" }).format(now);

  const rows: DashRow[] = [];
  for (let i = 0; i <= upTo; i++) {
    const m = yearMonths[i];
    const isCur = m === current;
    const doneBefore = { s: startEv.filter(e => e.month < m).length, e: enrollEv.filter(e => e.month < m).length };
    const doneThrough = { s: doneBefore.s + count(startEv, m), e: doneBefore.e + count(enrollEv, m) };
    const left = MONTHS - i;
    const teamQuota = { s: Math.max(0, TARGET.starts - doneBefore.s) / left, e: Math.max(0, TARGET.enrolled - doneBefore.e) / left };
    const nextQuota = left > 1
      ? { s: Math.max(0, TARGET.starts - doneThrough.s) / (left - 1), e: Math.max(0, TARGET.enrolled - doneThrough.e) / (left - 1) }
      : { s: 0, e: 0 };
    const pace = { s: TARGET.starts / MONTHS, e: TARGET.enrolled / MONTHS };
    const label = `${m.slice(5)}.${m.slice(0, 4)}`;

    const callsIn = (cid?: string) => calls.filter(c => c.month === m && (cid === undefined || c.coord === cid));
    const waitsIn = (cid?: string) => attempts.filter(c => c.month === m && (cid === undefined || c.coord === cid)).map(c => c.wait);
    const noAnsIn = (cid?: string) => unanswered.filter(c => c.month === m && (cid === undefined || c.coord === cid)).length;
    const snapshot = (cid?: string) => isCur ? {
      waitingNow: waiting.filter(w => cid === undefined || w.coord === cid).length,
      noAnswerNow: noAnswer.filter(c => cid === undefined || c === cid).length,
      oldestWait: Math.max(0, ...waiting.filter(w => cid === undefined || w.coord === cid).map(w => w.days)),
    } : { waitingNow: null, noAnswerNow: null, oldestWait: null };

    rows.push({
      key: `team:${m}`, group: "team", name: `צוות · ${label}`, month: m, coordLabel: "צוות",
      values: {
        month: `${m}-01`, coord: "צוות",
        starts: count(startEv, m), startsQuota: round1(teamQuota.s),
        startsGap: round1(doneThrough.s - pace.s * (i + 1)),
        enrolled: count(enrollEv, m), enrollQuota: round1(teamQuota.e),
        enrollGap: round1(doneThrough.e - pace.e * (i + 1)),
        firstCalls: callsIn().length, callsNoAnswer: noAnsIn(), medianWait: median(waitsIn()),
        ...snapshot(),
        /* מי שלא משויך/ת לאף אחד/ת לא נכנס/ת למכסה של אף אחד/ת — אף אחד לא מרגיש אחראי */
        unassignedWaiting: isCur ? waiting.filter(w => w.coord === null).length : null,
        nextStartsQuota: isCur ? round1(nextQuota.s) : null, nextEnrollQuota: isCur ? round1(nextQuota.e) : null,
        locked: !isCur, updated: stamp,
      },
    });

    for (const c of staff) {
      if ((activeFrom.get(c.id) ?? "9999") > m) continue;
      /* פער אישי מול הקצב הבסיסי × החלק שלו/ה בכל חודש עד עכשיו */
      let gapS = 0, gapE = 0;
      for (let k = 0; k <= i; k++) {
        const mk = yearMonths[k], sh = shareIn(c.id, mk);
        gapS += count(startEv, mk, c.id) - pace.s * sh;
        gapE += count(enrollEv, mk, c.id) - pace.e * sh;
      }
      const sh = shareIn(c.id, m);
      const first = c.name.split(" ")[0];
      rows.push({
        key: `${c.id}:${m}`, group: "coords", name: `${first} · ${label}`, month: m, coordLabel: first,
        values: {
          month: `${m}-01`, coord: first,
          starts: count(startEv, m, c.id), startsQuota: round1(teamQuota.s * sh), startsGap: round1(gapS),
          enrolled: count(enrollEv, m, c.id), enrollQuota: round1(teamQuota.e * sh), enrollGap: round1(gapE),
          firstCalls: callsIn(c.id).length, callsNoAnswer: noAnsIn(c.id), medianWait: median(waitsIn(c.id)),
          ...snapshot(c.id),
          unassignedWaiting: null,
          nextStartsQuota: isCur ? round1(nextQuota.s * sh) : null, nextEnrollQuota: isCur ? round1(nextQuota.e * sh) : null,
          locked: !isCur, updated: stamp,
        },
      });
    }
  }

  return {
    rows,
    notes: {
      startsInYear: startEv.length, startsUndated: startRes.undated, startsUnassigned: startEv.filter(e => !staff.some(c => c.id === e.coord)).length,
      enrolledInYear: enrollEv.length, enrolledUndated: enroll.undated, enrolledReportOnly: enroll.reportOnly,
      firstCalls: calls.length, callsNoAnswer: unanswered.length, callAttempts: attempts.length, notFit, waitingNow: waiting.length,
    },
  };
}

/* ── כתיבה ללוח הניהול ──────────────────────────────────────────────────── */

function columnValues(r: DashRow) {
  const out: Record<string, unknown> = {};
  const col = TARGET_BOARD[r.group].col;
  for (const [k, val] of Object.entries(r.values) as [ColKey, DashRow["values"][ColKey]][]) {
    const id = col[k];
    if (!id) continue;
    if (k === "month") out[id] = { date: val };
    else if (k === "coord") out[id] = { label: val };
    else if (k === "locked") out[id] = val ? { checked: "true" } : null;
    else if (k === "updated") out[id] = val;
    else out[id] = val === null ? "" : String(val);
  }
  return out;
}

/**
 * כותב את השורות. חודש נעול שכבר נכתב — לא נוגעים בו. שורה שנמחקה בלוח
 * ביד נוצרת מחדש (המזהה השמור כבר לא קיים שם).
 */
export async function writeDashboard(opts: { dry: boolean }) {
  const res = await computeDashboard();
  if ("error" in res) return res;
  if (opts.dry) return { dry: true, notes: res.notes, rows: res.rows };

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!, key = process.env.SUPABASE_SECRET_KEY!;
  const db = createClient(url, key, { auth: { persistSession: false } });
  const { data: known } = await db.from("intech_dashboard_rows").select("key, item_id, locked");
  const map = new Map((known ?? []).map(k => [k.key, k]));
  const existing = await gql<{ boards: { items_page: { items: { id: string }[] } }[] }>(
    `{ boards(ids: [${TARGET_BOARD.team.board}, ${TARGET_BOARD.coords.board}]) { items_page(limit: 500) { items { id } } } }`);
  const alive = new Set((existing?.boards ?? []).flatMap(b => b.items_page.items.map(i => i.id)));

  let created = 0, updated = 0, skippedLocked = 0;
  const failed: string[] = [];
  for (const r of res.rows) {
    const k = map.get(r.key);
    const exists = k && alive.has(String(k.item_id));
    if (exists && k.locked) { skippedLocked++; continue; }
    const vals = JSON.stringify(columnValues(r));
    if (exists) {
      const u = await gql<{ change_multiple_column_values: { id: string } }>(
        `mutation ($b: ID!, $i: ID!, $v: JSON!) { change_multiple_column_values(board_id: $b, item_id: $i, column_values: $v, create_labels_if_missing: true) { id } }`,
        { b: TARGET_BOARD[r.group].board, i: String(k.item_id), v: vals });
      if (!u) { failed.push(r.key); continue; }
      updated++;
    } else {
      const c = await gql<{ create_item: { id: string } }>(
        `mutation ($b: ID!, $g: String!, $n: String!, $v: JSON!) { create_item(board_id: $b, group_id: $g, item_name: $n, column_values: $v, create_labels_if_missing: true) { id } }`,
        { b: TARGET_BOARD[r.group].board, g: TARGET_BOARD[r.group].group, n: r.name, v: vals });
      if (!c) { failed.push(r.key); continue; }
      created++;
      await db.from("intech_dashboard_rows").upsert({ key: r.key, item_id: Number(c.create_item.id), locked: false, updated_at: new Date().toISOString() });
    }
    if (r.values.locked) await db.from("intech_dashboard_rows").update({ locked: true }).eq("key", r.key);
  }
  return { notes: res.notes, created, updated, skippedLocked, failed };
}
