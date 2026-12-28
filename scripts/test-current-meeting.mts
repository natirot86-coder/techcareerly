/**
 * currentMeeting — פגישה N+1 רק אחרי ש-N התקיימה (11.12, אחרי המקרה של אברהם).
 * הרצה: npx tsx scripts/test-current-meeting.mts
 */
import { currentMeeting } from "../src/data/meetings";
import { TASTE_DOMAINS } from "../src/lib/tastes";

const NOW = Date.parse("2026-12-11T12:00:00Z");
const ls = (o: Record<string, string>) => ({ getItem: (k: string) => (k in o ? o[k] : null) });
const cases: [string, Record<string, string>, number][] = [
  ["חדש — פגישה 1", {}, 1],
  ["טעם, אבל פגישה 1 לא הייתה ⇐ עדיין 1 (אברהם, 22.11)", { "cyber-experience": "{}" }, 1],
  ["טעם + פגישה 1 התקיימה (צ'ק-אין) ⇐ 2", { "cyber-experience": "{}", "meeting-1-attended": "yes" }, 2],
  ["טעם + מועד פגישה 1 מהיומן עבר ⇐ 2", { "cyber-experience": "{}", "meeting-1-at": "2026-12-10T13:00:00Z" }, 2],
  ["טעם + מועד פגישה 1 עוד לא הגיע ⇐ 1", { "cyber-experience": "{}", "meeting-1-at": "2026-12-12T13:00:00Z" }, 1],
  ["שאלון מסלולים, אבל רק פגישה 1 הייתה ⇐ 2 (לא 3)", { "paths-journey": "{}", "meeting-1-attended": "yes" }, 2],
  ["שאלון + 'הרכז/ת כבר קבע/ה' לפגישה 2 בלי מועד, אתמול ⇐ עדיין 2", { "paths-journey": "{}", "meeting-1-attended": "yes", "meeting-2-booked": "true", "meeting-2-booked-at": "2026-12-10T15:00:00Z" }, 2],
  /* 28.12: "כבר קבעתי" בלי יומן לא נחשב */
  ["שאלון + 'כבר קבעתי' לפגישה 2 לפני 19 ימים, בלי יומן ⇐ עדיין 2 (נתי 28.12: אין רשת ביטחון)", { "paths-journey": "{}", "meeting-1-attended": "yes", "meeting-2-booked": "true", "meeting-2-booked-at": "2026-11-22T15:13:47Z" }, 2],
  ["שאלון + הרכז/ת סימן/ה שפגישה 2 התקיימה ⇐ 3", { "paths-journey": "{}", "meeting-1-attended": "yes", "meeting-2-outcome": "happened" }, 3],
  ["שאלון + הרכז/ת סימן/ה 'לא הגיע/ה' בפגישה 2 ⇐ 2", { "paths-journey": "{}", "meeting-1-attended": "yes", "meeting-2-at": "2026-12-09T10:00:00Z", "meeting-2-outcome": "no_show" }, 2],
  ["שאלון + פגישות 1 ו-2 התקיימו ⇐ 3", { "paths-journey": "{}", "meeting-1-attended": "yes", "meeting-2-attended": "yes" }, 3],
  ["ערך 'true' ישן בצ'ק-אין נספר (11.10)", { "cyber-experience": "{}", "meeting-1-attended": "true" }, 2],
  /* בוגרים ומסלול מקוצר — אין פגישה 2 במסע שלהם (סקירת קוד 11.12) */
  ["בוגר/ת: שאלון + פגישה 1 התקיימה ⇐ 3 (אין 2)", { "cohort": "alumni", "paths-journey": "{}", "meeting-1-attended": "yes" }, 3],
  /* 28.12 סבב 2: בוגר/ת באמצע השאלון נשלח/ה ליומן של פגישה 2 — שאין במסע שלו/ה */
  ["בוגר/ת: רק שאלון (בלי מסלול) + פגישה 1 ⇐ 3, לא 2", { "cohort": "alumni", "paths-quiz": "{}", "meeting-1-attended": "yes" }, 3],
  ["מסלול מקוצר: טעימה + פגישה 1 ⇐ 3, לא 2", { "fast-track": "cyber", "cyber-experience": "{}", "meeting-1-attended": "yes" }, 3],
  ["בוגר/ת: שאלון בלי פגישה 1 ⇐ 1", { "cohort": "alumni", "paths-journey": "{}" }, 1],
  ["מסלול מקוצר: שאלון + פגישה 1 התקיימה ⇐ 3", { "fast-track": "cyber", "paths-journey": "{}", "meeting-1-at": "2026-12-01T10:00:00Z" }, 3],
  ["שאלון + פגישה 2 מהיומן עברה אבל 1 לא — ⇐ 1 (לא מדלגים על 1)", { "paths-journey": "{}", "meeting-2-at": "2026-12-01T13:00:00Z" }, 1],
  /* 27.12: רק data/cyber/networks נספרו כטעימה — מי שטעם בששת האחרים קיבל שוב פגישה 1 */
  ["טעימת חומרה + UX שלמות + פגישה 1 התקיימה ⇐ 2", { "hardware-journey": '{"sim":true,"day":true,"experience":true,"mystery":true}', "ux-journey": '{"sim":true,"experience":true}', "meeting-1-attended": "yes" }, 2],
  ["שאלון חוויה ב-QA + פגישה 1 התקיימה ⇐ 2", { "qa-experience": "{}", "meeting-1-attended": "yes" }, 2],
  ["שיווק — רק סימולציה (בלי שאלון חוויה) ⇐ עדיין 1", { "marketing-journey": '{"sim":true}', "meeting-1-attended": "yes" }, 1],
];
/*
 * כל תחום ב-TASTE_DOMAINS, אוטומטית: טעימה שלמה + פגישה 1 התקיימה ⇐ פגישה 2.
 * כך תחום עשירי שיתווסף מחר ייבדק מעצמו — הבאג של 27.12 היה רשימה ידנית של 3.
 */
for (const d of TASTE_DOMAINS) {
  cases.push([`כל תחום: טעימת ${d} שלמה + פגישה 1 ⇐ 2`, { [`${d}-journey`]: '{"experience":true}', "meeting-1-attended": "yes" }, 2]);
}
let pass = 0;
for (const [name, store, want] of cases) {
  const got = currentMeeting(ls(store), NOW);
  const ok = got === want; if (ok) pass++;
  console.log(`${ok ? "✓" : "✗"} ${name}${ok ? "" : `  ⇐ got ${got}, want ${want}`}`);
}
console.log(`\n${pass}/${cases.length} passed`);
if (pass !== cases.length) process.exit(1);
