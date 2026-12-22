/**
 * בדיקות ל-buildJourney (src/lib/myJourney.ts). הרצה: npx tsx scripts/test-my-journey.mts
 * כל מקרה כאן הוא מלכודת שהסטטוס בלוח נפל בה, או שהגרסה הראשונה של הקוד נפלה בה.
 */
import { buildJourney, type JRow, type JCand, type JEvent, type JBooking } from "../src/lib/myJourney";

const NOW = Date.parse("2026-12-22T12:00:00Z");
const d = (days: number) => new Date(NOW - days * 864e5).toISOString();
const row = (o: Partial<JRow> = {}): JRow => ({
  id: "1", name: "בדיקה", phone: "972501111111", email: "", status: "נשלח קישור", coordinator: "סיון",
  clickedAt: "", mailedAt: "", mailFail: "", firstCall: "", ...o,
});
const cand = (o: Partial<JCand> = {}): JCand => ({
  id: "c1", phone: "972501111111", cohort: "main", fast_track_domain: null, chosen_domain: null,
  created_at: d(5), last_active_at: d(1), phone_verified: true, ...o,
});
const bk = (o: Partial<JBooking>): JBooking => ({
  id: Math.floor(Math.random() * 1e9), title: "פגישה ראשונה", start_time: d(3), created_at: d(6),
  attendee_phone: "972501111111", attendee_email: null, trigger: "BOOKING_CREATED", outcome: null, ...o,
});
const ev = (name: string, props: Record<string, unknown> = {}, days = 2): JEvent => ({ candidate_id: "c1", name, props, created_at: d(days) });

let fail = 0;
function check(label: string, input: { rows?: JRow[]; candidates?: JCand[]; events?: JEvent[]; bookings?: JBooking[]; log?: { item_id: string; to_value: string; changed_at: string }[]; stops?: [string, string][] }, want: { group: string; step?: RegExp }) {
  const [j] = buildJourney({
    rows: input.rows ?? [row()], candidates: input.candidates ?? [], events: input.events ?? [],
    bookings: input.bookings ?? [], statusLog: input.log ?? [], regStops: new Map(input.stops ?? []), now: NOW,
  });
  const ok = j.group === want.group && (!want.step || want.step.test(j.step));
  if (!ok) fail++;
  console.log(`${ok ? "✓" : "✗"} ${label} — ${j.group} · ${j.step}${j.days !== null ? ` · ${j.days} ימים` : ""}`);
}

check("לא ענו", { rows: [row({ status: "אין מענה 1 - נשלח ווטסאפ" })] }, { group: "call", step: /אין מענה/ });
check("ענו ולא נשלח קישור", { rows: [row({ status: "בתהליך/מעקב" })] }, { group: "link" });
check("נשלח קישור, מייל יצא, לא לחצו", { rows: [row({ mailedAt: d(4) })] }, { group: "reg", step: /^לא לחצו על הקישור$/ });
check("נשלח קישור, המייל לא יצא", { rows: [row()] }, { group: "reg", step: /לא יצא/ });
check("לחצו ועצרו בהרשמה", { rows: [row({ clickedAt: d(3) })], stops: [["1", "קיבל/ה קוד ולא הזין/ה"]] }, { group: "reg", step: /קוד/ });
/* הסטטוס זז ל"בתהליך פעיל" ביד — הכרטיסים הישנים לא ראו אותו */
check("סטטוס זז ביד, נרשם ולא קבע", { rows: [row({ status: "בתהליך פעיל" })], candidates: [cand()] }, { group: "m1", step: /לא פתחו את היומן/ });
check("נרשם, פתח יומן ולא קבע", { candidates: [cand()], events: [ev("meeting_open")] }, { group: "m1", step: /פתחו את היומן/ });
check("קבע פגישה 1 לעתיד", { candidates: [cand()], bookings: [bk({ start_time: new Date(NOW + 2 * 864e5).toISOString() })] }, { group: "m1", step: /מחכים/ });
check("פגישה 1 עברה ולא סומנה", { candidates: [cand()], bookings: [bk({})] }, { group: "m1", step: /לא סומנה/ });
check("לא הגיע לפגישה 1", { candidates: [cand()], bookings: [bk({ outcome: "no_show" })] }, { group: "m1", step: /לא הגיעו/ });
check("פגישה 1 בוטלה = לא קבע", { candidates: [cand()], bookings: [bk({ uid: "u1" }), bk({ uid: "u1", trigger: "BOOKING_CANCELLED" })] }, { group: "m1", step: /לא פתחו/ });
check("קבע ב-Cal בלי להירשם — נחשב באפליקציה", { bookings: [bk({ start_time: new Date(NOW + 864e5).toISOString() })] }, { group: "m1", step: /מחכים/ });
check("הזמנה עם מייל בלבד מתחברת לשורה", { rows: [row({ email: "a@b.co" })], candidates: [cand()], bookings: [bk({ attendee_phone: null, attendee_email: "A@b.co", outcome: "happened" })] }, { group: "taste", step: /לא התחילו/ });
check("פגישה 1 התקיימה, טעימה אחת", { candidates: [cand()], bookings: [bk({ outcome: "happened" })], events: [ev("taste_done", { domain: "qa", step: "experience" })] }, { group: "taste", step: /אחת/ });
check("סימולציה בלי שאלון חוויה = לא טעימה", { candidates: [cand()], bookings: [bk({ outcome: "happened" })], events: [ev("sim_start", { domain: "qa" }), ev("taste_done", { domain: "qa", step: "sim" })] }, { group: "taste", step: /התחילו טעימה/ });
check("שתי טעימות, לא קבע פגישה 2", { candidates: [cand()], bookings: [bk({ outcome: "happened" })], events: [ev("scct_done", { domain: "qa" }), ev("scct_done", { domain: "data" })] }, { group: "m2", step: /לא קבעו פגישה 2/ });
/* עדות מאוחרת גוררת את מה שלפניה: מי שבחר/ה תחום נפגש/ה, גם בלי סימון */
check("בחר תחום בלי פגישות מסומנות", { candidates: [cand()], events: [ev("domain_committed")] }, { group: "m3", step: /לא קבעו פגישה 3/ });
check("מסלול מקוצר: אחרי פגישה 1 ישר למסלולים", { candidates: [cand({ fast_track_domain: "qa" })], bookings: [bk({ outcome: "happened" })], events: [ev("paths_question")] }, { group: "domain", step: /התחילו את שאלון/ });
check("מסלול מקוצר לפני פגישה 1 — לא מדלג", { candidates: [cand({ fast_track_domain: "qa" })] }, { group: "m1" });
check("בוגר/ת: אחרי פגישה 1 — פגישה 2 שלהם = נעילת מסלול", { candidates: [cand({ cohort: "alumni" })], bookings: [bk({ outcome: "happened" })] }, { group: "m3", step: /פגישה 2/ });
check("בחר מוסד, אין אישור", { candidates: [cand()], events: [ev("institution_committed")] }, { group: "doc" });
check("העלה אישור", { candidates: [cand()], events: [ev("enrollment_doc_uploaded")] }, { group: "done" });
check("מסומן בלוח כנרשם", { rows: [row({ status: "נרשמ/ה ללימודים" })] }, { group: "done" });
check("לא רלוונטי", { rows: [row({ status: "לא רלוונטי" })] }, { group: "closed" });
check("ענה פעם — עכשיו אין מענה (מההיסטוריה)", { rows: [row({ status: "אין מענה 1" })], log: [{ item_id: "1", to_value: "בתהליך/מעקב", changed_at: d(10) }] }, { group: "link" });

console.log(fail ? `\n${fail} נכשלו` : "\nהכל עבר");
process.exit(fail ? 1 : 0);
