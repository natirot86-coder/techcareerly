-- 031 — אירועי הרשמה לפני אימות הטלפון, בלי זהות (12.12.2026, נתי: "סגור את הצנרת").
--
-- עד היום צעדי ההרשמה ("איפה נעצרים בהרשמה", 31.10) נרשמו ל-funnel_events דרך סשן אנונימי —
-- וזו הייתה הסיבה היחידה שכניסה אנונימית נשארה דלוקה. מהיום: לפני ה-OTP אין זהות בכלל.
-- הדפדפן מחזיק מזהה אקראי (pre-reg-id) והשרת רושם כאן עם מפתח השירות. "אדם" = pre_id;
-- board_ref מחבר לשורה בלוח (הקישור האישי). אחרי האימות האירועים האלה **לא** מועתקים
-- ל-funnel_events — מקור אחד, והקוראים (מסך הרכזים, האנליטיקות) קוראים משני המקומות.
-- RLS בלי מדיניות: רק מפתח השירות כותב וקורא.

create table if not exists onboarding_events (
  id bigserial primary key,
  pre_id uuid not null,
  board_ref text,
  name text not null,
  props jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists onboarding_events_pre_id on onboarding_events (pre_id);
create index if not exists onboarding_events_board_ref on onboarding_events (board_ref) where board_ref is not null;
create index if not exists onboarding_events_created_at on onboarding_events (created_at);
alter table onboarding_events enable row level security;
