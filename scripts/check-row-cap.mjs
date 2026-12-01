/**
 * תקרת 1,000 השורות של Supabase — בדיקה סטטית. הרצה: node scripts/check-row-cap.mjs
 *
 * Supabase מחזיר עד 1,000 שורות לבקשה (max_rows) ומתעלם מ-.limit() גבוה יותר
 * **בלי שגיאה**. ב-1.12 זה הסתיר את כל ההיסטוריה של משתתף בשלב 5 ממסך הרכזים,
 * וחתך את האנליטיקות לשלושה שבועות. התיקון: src/lib/fetchAll.ts.
 *
 * נכשל (exit 1) על:
 *   1. `.limit(N)` עם N > 1000 — מבטיח משהו שלא יקרה.
 *   2. קריאה של טבלה שגדלה עם הזמן בלי fetchAll ובלי סינון לפי אדם/מזהה.
 * קריאה מסוננת מכוונת (למשל רק מאומתים) שאינה צפויה לעבור 1,000 — מסמנים
 * בהערה `row-cap-ok: <סיבה>` בשורה שמעל ה-.from.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const GROWING = ["funnel_events", "candidates", "candidate_state", "plan_tasks", "cal_bookings",
  "intech_status_log", "sms_send_log", "handbook_questions", "participant_edits"];
/* סינון שמצמצם לאדם אחד או לרשימת מזהים — לא יגיע לתקרה */
const NARROW = /\.(eq|in)\("(id|candidate_id|phone|item_id|uid)"|\.(single|maybeSingle)\(|\.limit\((\d{1,3}|[A-Z_]+)\)|\.in\("props->>ref"|head: true|\.range\(/;
const WRITE = /\.(insert|upsert|update|delete)\(/;

const problems = [];
function walk(d) {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(ts|tsx)$/.test(f)) scan(p);
  }
}
function scan(p) {
  const raw = readFileSync(p, "utf8");
  /* הערות מוחלפות ברווחים (שורות נשמרות) — אחרת הסבר על הבאג נתפס כבאג */
  const blank = t => t.replace(/[^\n]/g, " ");
  const s = raw.replace(/\/\*[\s\S]*?\*\//g, blank).replace(/(^|[^:"'`])\/\/[^\n]*/g, (m, pre) => pre + blank(m.slice(pre.length)));
  const lineOf = i => s.slice(0, i).split("\n").length;
  for (const m of s.matchAll(/\.limit\((\d[\d_]*)\)/g)) {
    if (Number(m[1].replace(/_/g, "")) > 1000) problems.push(`${p}:${lineOf(m.index)}  .limit(${m[1]}) — התקרה היא 1,000. fetchAll`);
  }
  for (const m of s.matchAll(/\.from\("([a-z_]+)"\)/g)) {
    if (!GROWING.includes(m[1])) continue;
    const before = s.slice(Math.max(0, m.index - 200), m.index);
    let chain = s.slice(m.index, m.index + 600);
    const end = chain.search(/;|\n\s*\n/);
    chain = chain.slice(0, end > 0 ? end : 600);
    if (WRITE.test(chain) || NARROW.test(chain)) continue;
    if (/fetchAll\([^)]*$/.test(before.slice(-60)) || /fetchAll\(\(\) =>\s*db\s*$/.test(before)) continue;
    /* הסימון יושב בהערה — לכן נבדק בטקסט המקורי, לפני ניקוי ההערות */
    if (/row-cap-ok:/.test(raw.slice(Math.max(0, m.index - 200), m.index).split("\n").slice(-3).join("\n"))) continue;
    problems.push(`${p}:${lineOf(m.index)}  ${m[1]} נקראת בלי fetchAll — ${chain.replace(/\s+/g, " ").slice(0, 110)}`);
  }
}

walk("src");
if (problems.length) {
  console.log(`✗ ${problems.length} קריאות שעלולות להיחתך ב-1,000 שורות:\n` + problems.join("\n"));
  process.exit(1);
}
console.log("✓ אין קריאות שנחתכות בתקרת 1,000 השורות");
