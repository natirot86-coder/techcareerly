-- 027: מסלול מקוצר למי שעוד לא נרשם/ה (10.12.2026)
-- נתי: רק דרך האפליקציה, לא דרך מאנדיי. הרכז/ת מסמן/ת בפגישה 1 — לפני שיש שורת candidates —
-- ולכן נשמר כאן לפי טלפון, ו-sync-cohort מעביר ל-candidates אחרי אימות הטלפון ומוחק.
-- RLS דולק בלי מדיניות: רק השרת (המפתח הסודי) קורא וכותב.
create table if not exists fast_track_pending (
  phone text primary key,            -- מנורמל (972…), כמו בכל המערכת
  domain text not null,
  by_coordinator text,
  created_at timestamptz not null default now()
);
alter table fast_track_pending enable row level security;
