/**
 * meetingStatus — מקור אחד ל"האם הפגישה התקיימה" (28.12).
 * הרצה: npx tsx scripts/test-meeting-status.mts
 */
import { meetingStatus, type MeetingState } from "../src/data/meetings";

const NOW = Date.parse("2026-12-28T12:00:00Z");
const ls = (o: Record<string, string>) => ({ getItem: (k: string) => (k in o ? o[k] : null) });
const cases: [string, Record<string, string>, MeetingState][] = [
  ["לא נקבעה", {}, "none"],
  ["נקבעה ביומן, המועד מחר", { "meeting-2-booked": "true", "meeting-2-at": "2026-12-29T08:00:00Z" }, "upcoming"],
  /* המקרה של 28.12: נקבעה, המועד לא נשמר — אסור לשאול "הפגישה כבר הייתה?" */
  ["נקבעה בלי מועד ⇐ מחכים ליומן", { "meeting-2-booked": "true", "meeting-2-booked-at": "2026-12-28T09:21:00Z" }, "booked"],
  /* נתי 28.12: "כבר קבעתי" בלי יומן לא נחשב, ואין רשת ביטחון */
  ["'כבר קבעתי' לפני חודש בלי יומן ⇐ עדיין לא", { "meeting-2-booked": "true", "meeting-2-booked-at": "2026-11-20T09:00:00Z" }, "booked"],
  ["בתוך השעה של הפגישה ⇐ עוד לפנינו", { "meeting-2-at": "2026-12-28T11:30:00Z" }, "upcoming"],
  ["המועד עבר לפני שעתיים ⇐ מחכים לסימון", { "meeting-2-at": "2026-12-28T10:00:00Z" }, "awaiting"],
  ["המועד עבר לפני חודש, איש לא סימן ⇐ עדיין מחכים (אין רשת ביטחון)", { "meeting-2-at": "2026-11-20T10:00:00Z" }, "awaiting"],
  ["אמר/ה 'היה טוב' אחרי הכלל ⇐ מחכים לסימון", { "meeting-2-at": "2026-12-27T08:00:00Z", "meeting-2-attended": "said-yes" }, "awaiting"],
  ["הרכז/ת סימן/ה 'התקיימה'", { "meeting-2-at": "2026-12-29T08:00:00Z", "meeting-2-outcome": "happened" }, "happened"],
  ["הרכז/ת סימן/ה 'לא הגיע/ה' — גובר על 'היה טוב'", { "meeting-2-at": "2026-12-27T08:00:00Z", "meeting-2-outcome": "no_show", "meeting-2-attended": "yes" }, "missed"],
  ["'היה טוב' מלפני הכלל נשאר בתוקף", { "meeting-2-at": "2026-12-27T08:00:00Z", "meeting-2-attended": "yes" }, "happened"],
  ["'לא הצלחתי להגיע' והמועד עבר", { "meeting-2-at": "2026-12-27T08:00:00Z", "meeting-2-attended": "missed" }, "missed"],
  /* סריקה #2: "לא הגעתי" נשאר לתמיד גם אחרי קביעה מחדש */
  ["'לא הצלחתי להגיע' ואז נקבע מועד חדש ⇐ לפנינו", { "meeting-2-at": "2026-12-30T08:00:00Z", "meeting-2-attended": "missed" }, "upcoming"],
  ["ערך 'true' ישן בצ'ק-אין נספר (11.10)", { "meeting-1-attended": "true" }, "happened"],
  ["ערך ריק (דריסה של איפוס) ⇐ כאילו אין", { "meeting-2-at": "", "meeting-2-attended": "", "meeting-2-outcome": "" }, "none"],
];
let pass = 0;
for (const [name, store, want] of cases) {
  const n = Object.keys(store).some(k => k.startsWith("meeting-1")) ? 1 : 2;
  const got = meetingStatus(n, ls(store), NOW);
  const ok = got === want; if (ok) pass++;
  console.log(`${ok ? "✓" : "✗"} ${name}${ok ? "" : `  ⇐ got ${got}, want ${want}`}`);
}
console.log(`\n${pass}/${cases.length} passed`);
if (pass !== cases.length) process.exit(1);
