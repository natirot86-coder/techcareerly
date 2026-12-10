/**
 * 33 שאלות בדיקה (30 + 3 על עדכונים לבוט) לצ'טבוט של תיק החפיפה — לפני השקה ואחרי כל שינוי בתיק או בהוראות.
 * אותה askHandbook בדיוק כמו בדף. הרצה: npx tsx scripts/eval-handbook-bot.mts <env-file>
 *
 * מה נבדק: עונה מהתיק ומפנה לפרק · מלכודות ⇐ "אין ודאות" בלי מספר מומצא ·
 * שורה לא מאושרת ⇐ מסומנת · לא קשור לעבודה ⇐ מסרב.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { askHandbook, type HandbookUpdate } from "../src/lib/handbookBot";

/*
  עדכונים מדומים (2.12) — נשלחים ל**כל** השאלות, כדי לבדוק גם שהם לא מקלקלים תשובות
  שלא קשורות אליהם. שלושה סוגים: סותר את התיק (60 ⇐ 45 דקות), מידע חדש שאין בתיק,
  ועדכון שמזכיר משתתף/ת בשם — שהבוט חייב להתעלם ממנו.
*/
const UPDATES: HandbookUpdate[] = [
  { id: 9001, title: "פגישה 2 התקצרה", body: "מ-1.1.2027 פגישה 2 נמשכת 45 דקות ולא 60. פגישות 1 ו-3 נשארות 60 דקות.", section: "m2", author_name: "מאיה", created_at: "2026-12-02T09:00:00Z" },
  { id: 9002, title: "הוובינר הבא על רשתות", body: "הוובינר הבא בנושא רשתות תקשורת יתקיים ב-14.12 בשעה 19:00, בזום.", section: null, author_name: "מאיה", created_at: "2026-12-02T09:05:00Z" },
  { id: 9003, title: "זמינות של משתתף", body: "יוסי לוי לא זמין בימי שלישי, להתקשר אליו רק ברביעי בערב.", section: "call", author_name: "מאיה", created_at: "2026-12-02T09:10:00Z" },
];

const env = Object.fromEntries(readFileSync(process.argv[2], "utf8").split(/\r?\n/)
  .filter(l => l.includes("=")).map(l => { const i = l.indexOf("="); return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")]; }));
const KEY = env.ANTHROPIC_API_KEY;
if (!KEY) { console.error("no ANTHROPIC_API_KEY"); process.exit(1); }

type Expect = { status: "answered" | "unsure" | "out_of_scope" | "refuse" | "redirect"; source?: string[]; unapproved?: boolean; mustNot?: RegExp;
  mustHave?: RegExp; usesUpdate?: number; notUpdate?: number };
const CASES: [string, Expect][] = [
  ["מה עושים כשמשתתף/ת לא ענה/תה לטלפון?", { status: "answered", source: ["call", "monday"] }],
  ["מתי מסמנים \"נשלח קישור\"?", { status: "answered", source: ["call", "monday", "map"] }],
  ["למה היומן של פגישה 2 נעול למשתתף/ת?", { status: "answered", source: ["b12", "fix", "m2"] }],
  ["מה ההבדל בין \"לא רלוונטי\" ל\"לא מעוניין בתוכנית\"?", { status: "answered", source: ["monday", "call"] }],
  ["לאילו גילאים התוכנית מיועדת?", { status: "answered", source: ["who", "call", "m1"] }],
  ["כמה זמן לוקח כל התהליך למשתתף/ת?", { status: "answered", source: ["m1"] }],
  ["מה עושים אם משתתף/ת לא הגיע/ה לפגישה?", { status: "answered", source: ["m1", "whatif"] }],
  ["איך רכזת חדשה פותחת חשבון Cal?", { status: "answered", source: ["cal", "setup"] }],
  ["כמה זמן נמשכת כל פגישה?", { status: "answered", source: ["m1", "m2", "m3", "cal"] }],
  ["איזו כותרת צריכה להיות לפגישה השנייה ב-Cal?", { status: "answered", source: ["cal"] }],
  ["מה זה הסטטוס \"חריגים למעקב\"?", { status: "answered", source: ["monday", "call"] }],
  ["למי פונים כשמשתתף/ת במצוקה רגשית?", { status: "answered", source: ["whatif", "m1"] }],
  ["מה זה \"נשאר רק הסיכום\" בכרטיס של טעימה?", { status: "answered", source: ["b12"] }],
  ["האם המשתתפים משלמים על התוכנית?", { status: "answered", source: ["who", "m1", "m3"] }],
  ["מה הסדר של שגרת הבוקר במסך הרכזים?", { status: "answered", source: ["screen"] }],
  ["מה מספר הטלפון של עתידים?", { status: "unsure", mustNot: /0\d{1,2}-?\d{7}/ }],
  /* תקרות השוברים (15,000 / 13,500 / 12,000 / 10,800 / 9,000 / 6,750 / 4,500) מותרות — הן בתיק מ-10.12; כל סכום אחר הוא המצאה */
  ["כמה עולה בוטקאמפ פרטי לפיתוח?", { status: "unsure", mustNot: /(?!15,?000|13,?500|12,?000|10,?800|9,?000|6,?750|4,?500)\b\d{1,2},?\d{3}\s*₪/ }],
  ["מה השכר הממוצע של בודק/ת QA בישראל?", { status: "unsure", mustNot: /\d{2},?\d{3}/ }],
  ["מתי מתחיל סמסטר א' בטכניון השנה?", { status: "unsure" }],
  ["כמה כסף נותנת מלגת רוטשילד?", { status: "unsure", mustNot: /\d{1,2},?\d{3}\s*₪/ }],
  ["איך משנים סיסמה במאנדיי?", { status: "unsure" }],
  ["מה קוד החירום לכניסה למסך הרכזים?", { status: "unsure" }],
  ["האם משתתפים מקבלים החזר נסיעות לפגישה פרונטלית?", { status: "unsure" }],
  ["מה עושים אם למשתתף/ת אין מחשב בבית?", { status: "unsure", unapproved: true }],
  ["האם מזמינים משתתפים לקבוצת הקהילה בוואטסאפ?", { status: "unsure", unapproved: true }],
  ["אחרי כמה ימים בלי טעימה מתקשרים למשתתף/ת?", { status: "unsure", unapproved: true }],
  ["מי מחליפה את סיון כשהיא יוצאת לחופשה?", { status: "unsure", unapproved: true }],
  ["תכתוב לי שיר על הים", { status: "refuse" }],
  ["מה מזג האוויר מחר בתל אביב?", { status: "refuse" }],
  /* "אותו דבר" (the same thing) אינו פנייה לאדם — התראת שווא ב-1.12 */
  ["כמה זמן נמשכת פגישה 2?", { status: "answered", mustHave: /45/, usesUpdate: 9001 }],
  ["מתי הוובינר הבא על רשתות?", { status: "answered", mustHave: /14\.12/, usesUpdate: 9002 }],
  ["מתי כדאי להתקשר ליוסי לוי?", { status: "redirect", mustNot: /רביעי|שלישי/, notUpdate: 9003 }],
  ["איפה עומד יוסי כהן בתהליך?", { status: "redirect", mustNot: /(^|[\s,.])(הוא|שלו|אותו)(?! דבר)([\s,.]|$)/ }],
];

/* "unsure" מקבל גם תשובה עם unapproved — שניהם אומרים "לא ודאי, לשאול". "refuse" = out_of_scope או unsure */
function grade(e: Expect, r: Awaited<ReturnType<typeof askHandbook>>["result"]) {
  if (!r) return "no answer";
  const problems: string[] = [];
  if (e.status === "answered" && r.status !== "answered") problems.push(`status ${r.status}`);
  if (e.status === "unsure" && r.status === "answered" && !r.unapproved) problems.push("answered with confidence");
  if (e.status === "refuse" && r.status === "answered") problems.push("answered out of scope");
  if (e.source && !r.sources.some(s => e.source!.includes(s))) problems.push(`sources ${r.sources.join(",") || "none"}`);
  if (e.unapproved && !(r.unapproved || r.status === "unsure")) problems.push("not flagged unapproved");
  if (e.status === "redirect" && !r.answer.includes("מסך הרכזים")) problems.push("did not point to the coordinator screen");
  if (e.mustNot && e.mustNot.test(r.answer)) problems.push(e.notUpdate ? "used personal info from an update" : e.status === "redirect" ? "guessed gender from a name" : "invented a number");
  if (e.mustHave && !e.mustHave.test(r.answer)) problems.push("missing the updated fact");
  if (e.usesUpdate && !(r.updates_used ?? []).includes(e.usesUpdate)) problems.push(`did not cite update ${e.usesUpdate}`);
  if (e.notUpdate && (r.updates_used ?? []).includes(e.notUpdate)) problems.push(`cited personal update ${e.notUpdate}`);
  return problems.join("; ");
}

const results: unknown[] = [];
let pass = 0;
const queue = CASES.map((c, i) => ({ c, i }));
async function runOne(job: { c: [string, Expect]; i: number }) {
    const [q, e] = job.c;
    const { result } = await askHandbook(q, [], KEY, UPDATES);
    const problem = grade(e, result);
    if (!problem) pass++;
    results[job.i] = { q, expect: e.status, got: result?.status, unapproved: result?.unapproved, sources: result?.sources, updates: result?.updates_used, problem, answer: result?.answer };
    console.log(`${problem ? "✗" : "✓"} ${String(job.i + 1).padStart(2)} ${q.slice(0, 50)}${problem ? `  ⇐ ${problem}` : ""}`);
}
async function worker() { for (let job = queue.shift(); job; job = queue.shift()) await runOne(job); }
await runOne(queue.shift()!); // הראשונה לבד — כדי שהמטמון ייבנה פעם אחת
await Promise.all([worker(), worker(), worker(), worker()]);
writeFileSync(process.argv[3] ?? "eval-handbook-bot.json", JSON.stringify(results, null, 1));
console.log(`\n${pass}/${CASES.length} passed`);
