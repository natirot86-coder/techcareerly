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
export function syncMyMeetings(opts: { force?: boolean; minAgeMs?: number } = {}): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  try {
    if (new URLSearchParams(window.location.search).has("demo")) return Promise.resolve(false);
    /* מסכי הרכזים והניהול — הדפדפן שם אינו של משתתף/ת */
    if (/^\/(admin|guides|map)/.test(window.location.pathname)) return Promise.resolve(false);
    const last = Number(sessionStorage.getItem(THROTTLE_KEY) || 0);
    if (!opts.force && Date.now() - last < (opts.minAgeMs ?? THROTTLE_MS)) return Promise.resolve(false);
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

/**
 * הסימון של הרכז/ת מגיע בלי רענון (28.12). שני טריגרים, והכל דרך syncMyMeetings:
 * - **חזרה לאפליקציה** (מזום, מוואטסאפ, מטאב אחר) — הרגע שבו בודקים "נפתח לי?". מרוסן ל-30 שניות.
 * - **כל דקה, כשיש פגישה שמחכה לסימון** (המועד עבר ואין סימון, או שהיא ב-60 הדקות הקרובות)
 *   והאפליקציה גלויה. בלי פגישה כזו — אין שאילתות ברקע.
 * נקרא פעם אחת (ResumeTracker). מחזיר פונקציית ניקוי.
 */
let installed = false;
export function installMeetingRefresh(): () => void {
  if (typeof window === "undefined" || installed) return () => {};
  installed = true;
  const onVisible = () => { if (document.visibilityState === "visible") void syncMyMeetings({ minAgeMs: 30_000 }); };
  const pending = () => {
    try {
      const now = Date.now();
      return [1, 2, 3].some(n => {
        const at = Date.parse(localStorage.getItem(`meeting-${n}-at`) ?? "");
        const outcome = localStorage.getItem(`meeting-${n}-outcome`);
        const answer = localStorage.getItem(`meeting-${n}-attended`);
        if (Number.isNaN(at) || outcome || answer === "yes" || answer === "true" || answer === "missed") return false;
        return at - now < 60 * 60_000 && now - at < 14 * 24 * 3600_000;
      });
    } catch { return false; }
  };
  const timer = setInterval(() => {
    if (document.visibilityState === "visible" && pending()) void syncMyMeetings({ minAgeMs: 55_000 });
  }, 60_000);
  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener("focus", onVisible);
  return () => {
    installed = false;
    clearInterval(timer);
    document.removeEventListener("visibilitychange", onVisible);
    window.removeEventListener("focus", onVisible);
  };
}
