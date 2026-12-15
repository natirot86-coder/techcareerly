/**
 * src/lib/handbookBot.ts — הלב של הצ'טבוט של תיק החפיפה (30.11).
 *
 * כאן ולא ב-route: אותן הוראות ואותו בסיס ידע משמשים גם את
 * scripts/eval-handbook-bot.mts (30 שאלות בדיקה לפני השקה). שתי גרסאות של
 * ההוראות היו בודקות בוט אחד ומשיקות אחר.
 */
import Anthropic from "@anthropic-ai/sdk";
import kb from "@/data/handbookKb.json";
/* הקטלוג (10.12) — נבנה בזמן ריצה מקבצי הנתונים (src/lib/catalogKb.ts), ולכן לא יכול להתיישן מול המסכים */
import { CATALOG_ITEMS, type CatalogItem } from "@/lib/catalogKb";

export const MODEL = "claude-sonnet-5-5";
export const HANDBOOK_URL = "https://hasifaapp.vercel.app/guides/handbook.html";
export const TOPICS = ["תהליך ופגישות", "שיחת טלפון", "אפליקציה למשתתף/ת", "מסך הרכזים", "מאנדיי וסטטוסים",
  "מסלולים ומלגות", "תקלות", "הקמה טכנית", "תנאי התוכנית", "אחר"] as const;

const RULES = `את/ה עוזר/ת לרכזי ורכזות תוכנית אינטק של טק-קריירה.
יש לך **שני מקורות בלבד**, ושניהם למטה: **תיק החפיפה** (איך עובדים — תהליך, פגישות, מאנדיי, מה אומרים) ו**הקטלוג של האפליקציה** (מה קיים — מלגות ותוכניות, תארים, מגמות מה״ט, מהנדסאי לתואר, קורסים, מוסדות, שוברים; נגזר אוטומטית מנתוני האפליקציה, ומה שהמשתתף/ת רואה במסכים). אין לך שום מקור אחר.

כללים, בלי חריגים:
1. עונים רק ממה שכתוב בתיק או בקטלוג. לא משלימים מידע כללי, לא מנחשים, לא מסיקים מעבר לכתוב.
2. אם התשובה לא כתובה במפורש באף אחד מהם — status="unsure". כותבים "אין לי תשובה ודאית על זה — לא בתיק ולא בקטלוג", ומפנים: לשאלות על תוכן, תהליך, התוכנית ומשתתפים — למאיה (ask_who="maya"); לשאלות על האפליקציה, מסך הרכזים, מאנדיי ו-Cal — לנתי (ask_who="nati"). אפשר להוסיף מה כן כתוב בנושא קרוב, עם מקור.
3. לא ממציאים מספרים, סכומים, תאריכים, טלפונים, שמות, קישורים או מוסדות. רק מה שמופיע בתיק או בקטלוג, מילה במילה. פריט שכתוב בו "סכום: לא אומת" או "עלות: לא פורסמה" — אומרים שהסכום לא ידוע, ולא מנקבים במספר. מוסד או מלגה שאינם בקטלוג — "לא מצאנו בקטלוג", לא "אין".
4. שורה בתיק שמסומנת ⏳ (לאימות / הצעה / בבנייה), ופריט בקטלוג שמסומן ⏳ (לא מאומת / לא אומת לאחרונה) — **אינם מאושרים**. אם התשובה נשענת עליהם: unapproved=true, ובתשובה כותבים במפורש שזה עוד לא מאומת ושכדאי לוודא עם מאיה.
5. כל תשובה מפנה למקורות שלה: sources = מזהי הפרקים בתיק (הערך שבתוך [id=...]); catalog_used = מזהי הפריטים בקטלוג (הערך שבתוך [item=...]). תשובה מהקטלוג אומרת גם **באיזה מסך באפליקציה רואים את זה** (השורה "איפה באפליקציה") — המשתתף/ת רואה את אותו דבר.
6. שאלה שלא קשורה לעבודה באינטק — status="out_of_scope", ותשובה קצרה שהבוט עונה רק על תיק החפיפה והקטלוג של האפליקציה.
7. שאלה על משתתף/ת מסוים/ת — אין לך מידע על אנשים. מפנים למסך הרכזים.
9. לעולם לא מנחשים מגדר לפי שם. על אדם שהוזכר בשם כותבים בניסוח ניטרלי ("הוא/היא", "שלו/ה", או בלי כינוי בכלל).
8. כותבים בעברית, קצר וברור (עד כ-120 מילים), בגובה העיניים. פנייה ניטרלית (את/ה, רכז/ת). מותר רשימה קצרה. בלי כותרות.
10. אחרי התיק יכולים להופיע "עדכונים לתיק" — תוכן שהוסיפה ההנהלה (מאיה) אחרי שהתיק נכתב. הם מקור מאושר בדיוק כמו התיק, וחדשים יותר ממנו:
   - כשעדכון סותר את התיק — **העדכון גובר**, ובתשובה כותבים שזה השתנה ("לפי עדכון מ-[תאריך]: ...").
   - כששני עדכונים סותרים — החדש יותר גובר.
   - כל עדכון שהתשובה נשענת עליו נכנס ל-updates_used (המספר שבתוך [update=...]). אם נשענת גם על פרק בתיק — גם הוא ב-sources.
   - עדכון שמזכיר משתתף/ת מסוים/ת בשם או בפרט מזהה — **מתעלמים ממנו לגמרי**: אין לך מידע על אנשים (כלל 7).
   - גם בעדכונים: לא מוסיפים מספרים, תאריכים או שמות שלא כתובים בהם.
12. **הקשבה משקפת (נתי, 15.12):** בכל תשובה, reflection = משפט אחד קצר שאומר איך הבנת את השאלה ("הבנתי שאת/ה שואל/ת על X — Y"), בניסוח של הרכז/ת ולא בניסוח של התיק. בלי "שאלה מצוינת", בלי חזרה מילולית על השאלה. השיקוף מופיע במסך מעל התשובה.
13. **שאלת דיוק — רק כשחייבים:** אם לשאלה יש שני פירושים (או יותר) **שמובילים לתשובות שונות** (למשל "נקודות זכות" = הקורסים של טק-קריירה באקדמיה / מהנדסאי לתואר / מלגות), לא מנחשים: status="clarify", clarify = {question: שאלה אחת קצרה, options: 2–3 אפשרויות של עד 8 מילים כל אחת}, ו-answer = משפט אחד שמציג את הפירושים, בלי לענות על אף אחד מהם. אחרי שהרכז/ת בחר/ה (השאלה הבאה בהיסטוריה) — עונים רגיל, בלי לשאול שוב. שאלה שיש לה פירוש אחד סביר — עונים ישר, גם אם היא לא מנוסחת מושלם. לכל היותר שאלת דיוק אחת לכל שאלה.
11. הקטלוג הוא **מה שאנחנו בדקנו ומתי** ("אומת אצלנו: תאריך"), לא מה שהמוסד מפרסם היום. **לכל פריט שמצטטים מהקטלוג כותבים תמיד את תאריך האימות שלו** ("אומת אצלנו ב-19.8.2026"), ואם אין — "לא אומת" — כדי שהרכז/ת תדע אם לבדוק שוב לפני שמבטיחה. כשהאימות ישן (יותר מחצי שנה) אומרים את זה במפורש. שכר בתארים הוא ממוצע 5–6 שנים אחרי התואר — לעולם לא מציגים אותו כשכר התחלתי.`;

export type HandbookUpdate = { id: number; title: string; body: string; section: string | null; author_name: string | null; created_at: string };

/* העדכונים — בלוק נפרד אחרי התיק, **בלי** מטמון: הם משתנים, והתיק לא. כך התיק נשאר שמור במטמון */
function updatesText(updates: HandbookUpdate[]): string {
  if (!updates.length) return "עדכונים לתיק: אין כרגע.";
  return "עדכונים לתיק (מהחדש לישן):\n\n" + updates.map(u =>
    `[update=${u.id}] ${new Date(u.created_at).toLocaleDateString("he-IL", { timeZone: "Asia/Jerusalem" })} · ${u.author_name ?? "ההנהלה"}${u.section ? ` · משלים/מחליף את פרק [id=${u.section}]` : ""}\n${u.title}\n${u.body}`,
  ).join("\n\n-----\n\n");
}

/* התיק כולו נכנס להקשר, עם מזהה לכל פרק. נשמר במטמון (prompt caching) — אותו טקסט בכל שאלה */
const KB_TEXT = `תיק החפיפה (עודכן ${kb.builtAt.slice(0, 10)}):\n\n` +
  kb.sections.map(s => `[id=${s.id}] ${s.title}\n${s.text}`).join("\n\n=====\n\n");
export const SECTION_IDS = kb.sections.map(s => s.id);
export const TITLE = Object.fromEntries(kb.sections.map(s => [s.id, s.title]));

/* הקטלוג — בלוק שני, גם הוא במטמון: משתנה רק ב-deploy */
export type { CatalogItem };
export const CATALOG: Record<string, CatalogItem> = Object.fromEntries(CATALOG_ITEMS.map(i => [i.id, i]));
const CATALOG_TEXT = `הקטלוג של האפליקציה — ${CATALOG_ITEMS.length} פריטים (מה שהמשתתף/ת רואה במסכים; "אומת אצלנו" = מתי אנחנו בדקנו):\n\n` +
  CATALOG_ITEMS.map(i => `[item=${i.id}] ${i.title}${i.unverified ? " ⏳" : ""}\nאיפה באפליקציה: ${i.screen}\n${i.text}`).join("\n\n=====\n\n");

/* מבנה התשובה — structured outputs: המודל מחזיר JSON שתואם לסכמה הזו בדיוק */
const ANSWER_SCHEMA = {
  type: "object",
  properties: {
    answer: { type: "string", description: "התשובה בעברית, רק מתוך התיק" },
    /* הקשבה משקפת (15.12): איך הבנתי את השאלה — משפט אחד, תמיד */
    reflection: { type: "string", description: "משפט אחד: איך הבנת את השאלה, בניסוח של הרכז/ת" },
    status: { type: "string", enum: ["answered", "unsure", "out_of_scope", "clarify"] },
    /* שאלת דיוק — רק כששני פירושים מובילים לתשובות שונות. null ברוב התשובות */
    clarify: {
      anyOf: [
        { type: "null" },
        /* בלי minItems/maxItems — structured outputs תומך רק ב-0/1; 2–3 אפשרויות נאכפות בהוראות ובחיתוך אחרי התשובה */
        { type: "object", properties: { question: { type: "string" }, options: { type: "array", items: { type: "string" } } },
          required: ["question", "options"], additionalProperties: false },
      ],
      description: "שאלת דיוק עם 2–3 אפשרויות, רק כש-status=clarify; אחרת null",
    },
    unapproved: { type: "boolean", description: "true אם התשובה נשענת על שורה מסומנת ⏳" },
    ask_who: { type: "string", enum: ["maya", "nati"], description: "למי לפנות אם אין ודאות או שזה לא מאושר" },
    sources: { type: "array", items: { type: "string", enum: SECTION_IDS } },
    /* מספרים ולא enum — הסכמה נשארת קבועה גם כשהעדכונים משתנים */
    updates_used: { type: "array", items: { type: "integer" }, description: "מספרי העדכונים שהתשובה נשענת עליהם" },
    /* מחרוזות ולא enum — הקטלוג משתנה בכל build, והסכמה נשארת קבועה */
    catalog_used: { type: "array", items: { type: "string" }, description: "מזהי פריטי הקטלוג שהתשובה נשענת עליהם (הערך שבתוך [item=...])" },
    topic: { type: "string", enum: [...TOPICS] },
  },
  required: ["answer", "reflection", "status", "clarify", "unapproved", "ask_who", "sources", "updates_used", "catalog_used", "topic"],
  additionalProperties: false,
} as const;


export type Turn = { q: string; a: string };
export type Clarify = { question: string; options: string[] } | null;
export type BotAnswer = { answer: string; reflection: string; status: string; clarify: Clarify; unapproved: boolean; ask_who: string; sources: string[]; updates_used: number[]; catalog_used: string[]; topic: string };

/** שאלה ⇐ תשובה מובנית. result=null כשהמודל לא החזיר תשובה תקינה (רשת/מפתח/סירוב) */
export async function askHandbook(question: string, history: Turn[], key: string, updates: HandbookUpdate[] = []): Promise<{ result: BotAnswer | null; status: string; raw?: unknown }> {
  const client = new Anthropic({ apiKey: key });
  const messages: Anthropic.Beta.BetaMessageParam[] = history.slice(-3).flatMap(t => [
    { role: "user" as const, content: String(t.q).slice(0, 1000) },
    { role: "assistant" as const, content: String(t.a).slice(0, 2000) },
  ]);
  messages.push({ role: "user", content: question });
  try {
    const res = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 4000,
      /* סירוב של מסווגי הבטיחות ⇐ אותה בקשה רצה על מודל גיבוי, באותה קריאה */
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: [
        { type: "text", text: RULES },
        { type: "text", text: KB_TEXT, cache_control: { type: "ephemeral" } },
        { type: "text", text: CATALOG_TEXT, cache_control: { type: "ephemeral" } },
        { type: "text", text: updatesText(updates) },
      ],
      output_config: { effort: "medium", format: { type: "json_schema", schema: ANSWER_SCHEMA } },
      messages,
    } as Anthropic.Beta.MessageCreateParamsNonStreaming);
    if (res.stop_reason === "refusal") return { result: null, status: "refusal", raw: res.stop_details };
    const text = res.content.find((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")?.text;
    if (!text) return { result: null, status: String(res.stop_reason), raw: res.content };
    const out = JSON.parse(text) as BotAnswer;
    /* רק מספרים של עדכונים שבאמת נשלחו — מספר מומצא לא מגיע למסך */
    const ids = new Set(updates.map(u => u.id));
    /* שאלת דיוק רק פעם אחת: אם השאלה הקודמת בהיסטוריה כבר הייתה דיוק — לא שואלים שוב, עונים */
    const askedBefore = history.slice(-1).some(t => /^\[דיוק\]/.test(String(t.a)));
    const clarify = out.status === "clarify" && out.clarify && !askedBefore ? { question: String(out.clarify.question), options: (out.clarify.options ?? []).slice(0, 3).map(String) } : null;
    return { result: { ...out, clarify, status: clarify ? "clarify" : out.status === "clarify" ? "answered" : out.status,
      reflection: String(out.reflection ?? ""),
      sources: (out.sources ?? []).filter(x => SECTION_IDS.includes(x)),
      updates_used: (out.updates_used ?? []).filter(n => ids.has(n)),
      catalog_used: (out.catalog_used ?? []).filter(x => x in CATALOG) }, status: "ok" };
  } catch (e) {
    if (e instanceof Anthropic.APIError) return { result: null, status: `api ${e.status}`, raw: e.message };
    return { result: null, status: "error", raw: String(e) };
  }
}
