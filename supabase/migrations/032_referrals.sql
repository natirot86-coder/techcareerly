-- 032: הפניה לגורם חיצוני (15.12.2026, נתי: "תבנה את זה")
-- מי שרוצה משהו שאינו הייטק מופנה להישגים / עולים ביחד / מרכז הזדמנות. הרכז/ת ממלא/ת טופס
-- קצר במסך הרכזים; השרת כותב ללוח (סטטוס "הופנה לגורם חיצוני", עמודת "לאן הפנינו?", בועית)
-- ושומר כאן שורה — כדי שמאיה תראה רשימה ותוכל "לנקות שולחן", ולסגור לולאת משוב מול הגוף.
-- RLS דולק בלי מדיניות: רק השרת (המפתח הסודי) קורא וכותב.
create table if not exists referrals (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  item_id text,                       -- שורת לוח אינטק
  candidate_id uuid references candidates(id) on delete set null,
  coordinator_id text,
  coordinator_name text,
  target text not null,               -- הישגים / עולים ביחד / מרכז הזדמנות — בדיוק כמו התווית בלוח
  target_city text,                   -- למרכז הזדמנות: איזה מרכז (רמלה, רחובות…)
  need text not null,                 -- מה האדם רוצה, במילים של הרכז/ת
  consent boolean not null default false, -- המשתתף/ת הסכים/ה שנעביר את פרטיו/ה לגוף
  board_ok boolean,                   -- הכתיבה ללוח הצליחה (null = לא נוסתה)
  outcome text,                       -- משוב מהגוף: contacted / started / not_relevant / unknown
  outcome_at timestamptz,
  outcome_by text,
  outcome_note text
);
create index if not exists referrals_created_idx on referrals (created_at desc);
alter table referrals enable row level security;
