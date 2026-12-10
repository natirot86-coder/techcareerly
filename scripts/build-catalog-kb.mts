/**
 * מה הבוט מקבל מהקטלוג של האפליקציה (10.12.2026) — דוח בלבד, לא build.
 * הקטלוג עצמו נבנה בזמן ריצה ב-src/lib/catalogKb.ts מקבצי הנתונים; כאן מדפיסים
 * ספירה, גודל, כמה ⏳, ופריט לדוגמה — כדי לראות שהטקסט שהמודל קורא הגיוני.
 *
 * הרצה: npx tsx scripts/build-catalog-kb.mts [item-id]
 */
import { CATALOG_ITEMS } from "../src/lib/catalogKb";

const bytes = CATALOG_ITEMS.reduce((n, i) => n + i.title.length + i.text.length + i.screen.length, 0);
const byKind = CATALOG_ITEMS.reduce<Record<string, number>>((m, i) => ({ ...m, [i.kind]: (m[i.kind] ?? 0) + 1 }), {});
console.log(`${CATALOG_ITEMS.length} items · ${CATALOG_ITEMS.filter(i => i.unverified).length} ⏳ · ~${Math.round(bytes / 1024)} KB`);
console.log(byKind);
const want = process.argv[2];
const sample = want ? CATALOG_ITEMS.find(i => i.id === want) : CATALOG_ITEMS.find(i => i.id === "funding:rothschild-ambassadors");
if (sample) console.log(`\n[item=${sample.id}] ${sample.title}${sample.unverified ? " ⏳" : ""}\nאיפה באפליקציה: ${sample.screen}\n${sample.text}`);
else console.log(`no item ${want}`);
