/**
 * מושך מהשרת את מועדי הפגישות ואת הסימון של הרכז/ת, ושומר אותם במפתחות שהמסכים כבר קוראים (28.12).
 *
 * - `meeting-N-at` — המועד מ-Cal. **השרת גובר** על מה שהדפדפן תפס ברגע הקביעה: הזזה ב-Cal,
 *   פגישה שהרכז/ת קבע/ה ביומן, או קביעה שהדפדפן לא הספיק לרשום.
 * - `meeting-N-outcome` — "happened" / "no_show" / "" (לא סומן). ההחלטה מה זה אומר — רק
 *   ב-`meetingStatus` (meetings.ts), לא כאן.
 * - "לא הצלחתי להגיע" שנשאר מפגישה קודמת נמחק כשיש מועד עתידי — קבעו מחדש (סריקה #2: עד היום
 *   "לא הגעתי" נשאר לתמיד ונעל את שלב 4 גם אחרי שהפגישה החדשה התקיימה).
 *
 * הכל עובר ל-candidate_state כרגיל (stateSync). לא רץ בתצוגה מקדימה (?demo) — היא לא כותבת.
 */
import { supabase } from "@/lib/supabase";

type Meeting = { at: string; outcome: "happened" | "no_show" | null };

const THROTTLE_KEY = "__meetings-synced-at";
const THROTTLE_MS = 5 * 60_000;
let inFlight: Promise<boolean> | null = null;

/** מחזיר true אם משהו השתנה (כדי שמסך יחשב מחדש את השער) */
export function syncMyMeetings(opts: { force?: boolean } = {}): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  try {
    if (new URLSearchParams(window.location.search).has("demo")) return Promise.resolve(false);
    const last = Number(sessionStorage.getItem(THROTTLE_KEY) || 0);
    if (!opts.force && Date.now() - last < THROTTLE_MS) return Promise.resolve(false);
  } catch { /* ignore */ }
  if (inFlight) return inFlight;
  inFlight = run().finally(() => { inFlight = null; });
  return inFlight;
}

async function run(): Promise<boolean> {
  try {
    const token = (await supabase?.auth.getSession())?.data.session?.access_token;
    if (!token) return false;
    const r = await fetch("/api/candidate/my-meetings", { headers: { Authorization: `Bearer ${token}` } });
    if (!r.ok) return false;
    const { meetings } = await r.json() as { meetings: Partial<Record<string, Meeting>> };
    try { sessionStorage.setItem(THROTTLE_KEY, String(Date.now())); } catch { /* ignore */ }

    let changed = false;
    const set = (k: string, v: string) => {
      if (localStorage.getItem(k) === v) return;
      /* ערך ריק ולא מחיקה: מחיקה בשרת לא מגיעה למכשיר אחר, ערך ריק כן (13.12) */
      if (v === "" && localStorage.getItem(k) === null) return;
      localStorage.setItem(k, v);
      changed = true;
    };
    for (const n of [1, 2, 3]) {
      const m = meetings?.[String(n)];
      if (!m) continue;
      set(`meeting-${n}-at`, m.at);
      set(`meeting-${n}-booked`, "true");
      set(`meeting-${n}-outcome`, m.outcome ?? "");
      if (localStorage.getItem(`meeting-${n}-attended`) === "missed" && Date.parse(m.at) > Date.now()) {
        set(`meeting-${n}-attended`, "");
      }
    }
    if (changed) window.dispatchEvent(new Event("meetings-synced"));
    return changed;
  } catch {
    return false; // כל מסך עובד גם בלי — עם מה שכבר בדפדפן
  }
}
