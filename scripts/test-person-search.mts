/**
 * בדיקה לחיפוש האנשים במסכי הניהול — npx tsx scripts/test-person-search.mts
 * נכתב אחרי הבאג של 1.12: חיפוש שם החזיר את כל הרשימה (`includes("")`).
 */
import { matchesPerson } from "../src/lib/personSearch";

const rows = [
  { name: "רחמים טדלה", phone: "+972542473758", email: "a@x.com" },
  { name: "אבי מקונן", phone: "+972536288252", email: null },
  { name: "יהב כהן", phone: "0501234567", email: "yahav@gmail.com" },
];
const find = (q: string) => rows.filter(r => matchesPerson(q, r)).map(r => r.name);

const cases: [string, string[]][] = [
  ["יהב", ["יהב כהן"]],              // הבאג: החזיר את שלושתם
  ["מקונן", ["אבי מקונן"]],
  ["0542473758", ["רחמים טדלה"]],     // 0 מוביל מול +972
  ["054-247", ["רחמים טדלה"]],
  ["+972 50 123", ["יהב כהן"]],
  ["YAHAV@", ["יהב כהן"]],
  ["12", []],                          // שתי ספרות — קצר מכדי לחפש טלפון
  ["כהן 050", []],                     // שם+ספרות — לא טלפון, ואין שם כזה
  ["", rows.map(r => r.name)],
  ["   ", rows.map(r => r.name)],
  ["זאב", []],
  ["0", []],                          // "0" מנורמל ל-972 — אסור שיתאים לכולם
  ["05", []],
];

let fail = 0;
for (const [q, want] of cases) {
  const got = find(q);
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) fail++;
  console.log(`${ok ? "✓" : "✗"} "${q}" ⇒ ${got.join(", ") || "—"}${ok ? "" : `  (צפוי: ${want.join(", ") || "—"})`}`);
}
console.log(fail ? `\n${fail} נכשלו` : `\nכל ${cases.length} עברו`);
process.exit(fail ? 1 : 0);
