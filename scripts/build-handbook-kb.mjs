/**
 * בסיס הידע של הצ'טבוט, נבנה מתיק החפיפה (30.11).
 *
 * המקור היחיד הוא docs/handbook/handbook.html — אותו קובץ שממנו נבנה הדף
 * למאיה ולרכזים. כאן הוא מפורק לפרקים (לפי ה-id שבתוכן העניינים), כדי
 * שכל תשובה תוכל להפנות לפרק ולקישור שלו. **לא עורכים את ה-JSON** — עורכים
 * את התיק ומריצים: node scripts/build-handbook-kb.mjs
 *
 * שורות עם ⏳ נשמרות עם הסימון: הבוט מציג אותן כ"עוד לא מאושר" ולא כעובדה.
 */
import { readFileSync, writeFileSync } from "node:fs";

const src = readFileSync("docs/handbook/handbook.html", "utf8");
const body = src.slice(src.indexOf('<div class="wrap"'));

const decode = s => s.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"');

/** HTML ⇒ טקסט שהמודל קורא טוב: שורות לטבלה, "-" לרשימות, בלי תמונות וסקריפטים */
function toText(html) {
  return decode(html
    .replace(/<script[\s\S]*?<\/script>/g, "")
    .replace(/<style[\s\S]*?<\/style>/g, "")
    .replace(/<img[^>]*alt="([^"]*)"[^>]*>/g, "[צילום: $1]")
    .replace(/<i style="[^"]*">([^<]*)<\/i>/g, "")
    .replace(/<\/(td|th)>/g, " | ")
    .replace(/<(tr|li|p|h[1-4]|div|figcaption)[^>]*>/g, "\n")
    .replace(/<li[^>]*>/g, "\n- ")
    .replace(/<br\s*\/?>/g, "\n")
    .replace(/<[^>]+>/g, ""))
    .split("\n").map(l => l.replace(/\s+/g, " ").replace(/\s*\|\s*$/, "").trim()).filter(Boolean).join("\n");
}

/* פרקים: כל div.part עם id, ובתוך "הקמה טכנית" גם מדריך ה-Cal כפרק נפרד */
const sections = [];
const partRe = /<div class="part" id="([^"]+)">/g;
const starts = [...body.matchAll(partRe)].map(m => ({ id: m[1], at: m.index }));
const intro = body.slice(0, starts[0]?.at ?? 0);
sections.push({ id: "intro", title: "על התיק", text: toText(intro.replace(/<nav class="toc"[\s\S]*?<\/nav>/, "")) });
starts.forEach((s, i) => {
  let html = body.slice(s.at, starts[i + 1]?.at ?? body.indexOf("<footer"));
  const calAt = html.indexOf('<div class="calguide" id="cal">');
  if (calAt >= 0) {
    sections.push({ id: "cal", title: "מדריך Cal", text: toText(html.slice(calAt)) });
    html = html.slice(0, calAt);
  }
  const title = toText((html.match(/<h[12][^>]*>([\s\S]*?)<\/h[12]>/) || [, s.id])[1]).split("\n")[0];
  sections.push({ id: s.id, title, text: toText(html) });
});

writeFileSync("src/data/handbookKb.json", JSON.stringify({ builtAt: new Date().toISOString(), sections }, null, 1));
console.log(`built src/data/handbookKb.json — ${sections.length} sections, ${sections.reduce((n, s) => n + s.text.length, 0)} chars`);
