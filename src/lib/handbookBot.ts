/**
 * src/lib/handbookBot.ts — הלב של הצ'טבוט של תיק החפיפה (30.11).
 *
 * כאן ולא ב-route: אותן הוראות ואותו בסיס ידע משמשים גם את
 * scripts/eval-handbook-bot.mts (30 שאלות בדיקה לפני השקה). שתי גרסאות של
 * ההוראות היו בודקות בוט אחד ומשיקות אחר.
 */
import Anthropic from "@anthropic-ai/sdk";
import kb from "@/data/handbookKb.json";

export const MODEL = "claude-sonnet-5-5";
export const HANDBOOK_URL = "https://hasifaapp.vercel.app/guides/handbook.html";
export const TOPICS = ["תהליך ופגישות", "שיחת טלפון", "אפליקציה למשתתף/ת", "מסך הרכזים", "מאנדיי וסטטוסים",
  "מסלולים ומלגות", "תקלות", "הקמה טכנית", "תנאי התוכנית", "אחר"] as const;

const RULES = `את/ה עוזר/ת לרכזי ורכזות תוכנית אינטק של טק-קריירה.
את התשובות לוקחים **רק** מתיק החפיפה שלמטה. אין לך שום מקור אחר.

כללים, בלי חריגים:
1. עונים רק ממה שכתוב בתיק. לא משלימים מידע כללי, לא מנחשים, לא מסיקים מעבר לכתוב.
2. אם התשובה לא כתובה בתיק במפורש — status="unsure". כותבים "אין לי תשובה ודאית על זה בתיק", ומפנים: לשאלות על תוכן, תהליך, התוכנית ומשתתפים — למאיה (ask_who="maya"); לשאלות על האפליקציה, מסך הרכזים, מאנדיי ו-Cal — לנתי (ask_who="nati"). אפשר להוסיף מה כן כתוב בתיק בנושא קרוב, עם מקור.
3. לא ממציאים מספרים, סכומים, תאריכים, טלפונים, שמות, קישורים או מוסדות. רק מה שמופיע בתיק, מילה במילה.
4. שורה בתיק שמסומנת ⏳ (לאימות / הצעה / בבנייה) **אינה מאושרת**. אם התשובה נשענת עליה: unapproved=true, ובתשובה כותבים במפורש שזה עוד לא מאושר ושכדאי לוודא עם מאיה.
5. כל תשובה מפנה לפרקים שמהם נלקחה: sources = מזהי הפרקים (הערך שבתוך [id=...]).
6. שאלה שלא קשורה לעבודה באינטק — status="out_of_scope", ותשובה קצרה שהבוט עונה רק על תיק החפיפה.
7. שאלה על משתתף/ת מסוים/ת — אין לך מידע על אנשים. מפנים למסך הרכזים.
9. לעולם לא מנחשים מגדר לפי שם. על אדם שהוזכר בשם כותבים בניסוח ניטרלי ("הוא/היא", "שלו/ה", או בלי כינוי בכלל).
8. כותבים בעברית, קצר וברור (עד כ-120 מילים), בגובה העיניים. פנייה ניטרלית (את/ה, רכז/ת). מותר רשימה קצרה. בלי כותרות.
10. אחרי התיק יכולים להופיע "עדכונים לתיק" — תוכן שהוסיפה ההנהלה (מאיה) אחרי שהתיק נכתב. הם מקור מאושר בדיוק כמו התיק, וחדשים יותר ממנו:
   - כשעדכון סותר את התיק — **העדכון גובר**, ובתשובה כותבים שזה השתנה ("לפי עדכון מ-[תאריך]: ...").
   - כששני עדכונים סותרים — החדש יותר גובר.
   - כל עדכון שהתשובה נשענת עליו נכנס ל-updates_used (המספר שבתוך [update=...]). אם נשענת גם על פרק בתיק — גם הוא ב-sources.
   - עדכון שמזכיר משתתף/ת מסוים/ת בשם או בפרט מזהה — **מתעלמים ממנו לגמרי**: אין לך מידע על אנשים (כלל 7).
   - גם בעדכונים: לא מוסיפים מספרים, תאריכים או שמות שלא כתובים בהם.`;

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

/* מבנה התשובה — structured outputs: המודל מחזיר JSON שתואם לסכמה הזו בדיוק */
const ANSWER_SCHEMA = {
  type: "object",
  properties: {
    answer: { type: "string", description: "התשובה בעברית, רק מתוך התיק" },
    status: { type: "string", enum: ["answered", "unsure", "out_of_scope"] },
    unapproved: { type: "boolean", description: "true אם התשובה נשענת על שורה מסומנת ⏳" },
    ask_who: { type: "string", enum: ["maya", "nati"], description: "למי לפנות אם אין ודאות או שזה לא מאושר" },
    sources: { type: "array", items: { type: "string", enum: SECTION_IDS } },
    /* מספרים ולא enum — הסכמה נשארת קבועה גם כשהעדכונים משתנים */
    updates_used: { type: "array", items: { type: "integer" }, description: "מספרי העדכונים שהתשובה נשענת עליהם" },
    topic: { type: "string", enum: [...TOPICS] },
  },
  required: ["answer", "status", "unapproved", "ask_who", "sources", "updates_used", "topic"],
  additionalProperties: false,
} as const;


export type Turn = { q: string; a: string };
export type BotAnswer = { answer: string; status: string; unapproved: boolean; ask_who: string; sources: string[]; updates_used: number[]; topic: string };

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
    return { result: { ...out, sources: (out.sources ?? []).filter(x => SECTION_IDS.includes(x)),
      updates_used: (out.updates_used ?? []).filter(n => ids.has(n)) }, status: "ok" };
  } catch (e) {
    if (e instanceof Anthropic.APIError) return { result: null, status: `api ${e.status}`, raw: e.message };
    return { result: null, status: "error", raw: String(e) };
  }
}
