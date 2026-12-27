/**
 * בחירת השורה בלוח כשלאדם יש כמה שורות (27.12).
 * נתונים בדויים בלבד. npx tsx scripts/test-rank-rows.mts
 */
import { rankRows, normPhone, type Item } from "../src/lib/monday";

const row = (id: string, phone: string, email: string, status: string): Item => ({
  id, name: id, column_values: [
    { id: "text_mm7tmnqc", text: phone }, { id: "text_mm7tase7", text: email }, { id: "color_mm7t1s7a", text: status },
  ],
});
const linkSent = (s: string) => s === "נשלח קישור";
let fail = 0;
const check = (name: string, got: string | undefined, want: string | undefined) => {
  const ok = got === want; if (!ok) fail++;
  console.log(`${ok ? "✓" : "✗"} ${name}${ok ? "" : ` — קיבלתי ${got}, ציפיתי ${want}`}`);
};
const P = normPhone("0500000001");

// שתי שורות, אותו טלפון, מיילים שונים; ההזמנה ב-Cal עם המייל של השנייה
const dup = [row("A", "0500000001", "first@example.com", "מעוניין/ת בוובינר"), row("B", "0500000001", "second@example.com", "נשלח קישור")];
check("כפילות — טלפון+מייל גובר על טלפון בלבד", rankRows(dup, P, "second@example.com", linkSent)[0]?.id, "B");
check("כפילות — גם בלי העדפה", rankRows(dup, P, "second@example.com")[0]?.id, "B");
// תיקו (רק טלפון בשתיהן) — השורה שמחכה לקביעה
const tie = [row("A", "0500000001", "", "לפני שיחה ראשונה"), row("B", "+972500000001", "", "נשלח קישור")];
check("תיקו — 'נשלח קישור' לפני סדר הלוח", rankRows(tie, P, "", linkSent)[0]?.id, "B");
check("תיקו בלי העדפה — סדר הלוח (כמו קודם)", rankRows(tie, P, "")[0]?.id, "A");
// טלפון משותף (אח/הורה) — המייל מכריע
const shared = [row("BRO", "0500000001", "bro@example.com", "נשלח קישור"), row("SIS", "0500000002", "sis@example.com", "לפני שיחה ראשונה")];
check("טלפון משותף — המייל מכריע", rankRows(shared, P, "sis@example.com", linkSent)[0]?.id, "SIS");
check("שורה אחת", rankRows([row("ONE", "0500000001", "", "x")], P, "")[0]?.id, "ONE");
check("אין התאמה", rankRows([row("X", "0500000002", "a@example.com", "x")], P, "z@example.com")[0]?.id, undefined);
check("מייל ריק לא נחשב התאמה", rankRows([row("E", "0500000002", "", "x")], P, "")[0]?.id, undefined);

console.log(fail ? `\n${fail} נכשלו` : "\nהכל עבר");
process.exit(fail ? 1 : 0);
