-- 025: עדכונים לבוט של תיק החפיפה (2.12.2026)
-- מאיה (ומנהלים) מוסיפים תוכן עדכני בלי לחכות לעדכון התיק. הבוט קורא את
-- העדכונים הפעילים בכל שאלה, ועדכון גובר על התיק כשהם סותרים.
-- העדכונים אינם מקור שני לתמיד: מדי פעם הם נכנסים לתיק עצמו (merged_at),
-- ואז הבוט מפסיק לקרוא אותם — כדי שלא תהיה רשימה מקבילה שמתרחקת מהתיק.
-- RLS דולק בלי מדיניות: רק השרת (המפתח הסודי) קורא וכותב.
create table if not exists handbook_updates (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  author_id text,
  author_name text,
  title text not null,
  body text not null,
  section text,              -- פרק בתיק שהעדכון משלים או מחליף (רשות)
  from_question_id bigint references handbook_questions(id) on delete set null,
  deleted_at timestamptz,    -- נמחק — הבוט לא קורא
  merged_at timestamptz      -- נכנס לתיק — הבוט קורא מהתיק, לא מכאן
);
create index if not exists handbook_updates_active on handbook_updates (created_at desc)
  where deleted_at is null and merged_at is null;
alter table handbook_updates enable row level security;

-- איזה עדכון שימש בתשובה, ואיזו שאלה נענתה בעדכון
alter table handbook_questions add column if not exists updates_used jsonb not null default '[]'::jsonb;
alter table handbook_questions add column if not exists answered_update_id bigint;
