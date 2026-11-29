-- 024: שאלות לצ'טבוט של תיק החפיפה (30.11.2026)
-- כל שאלה נרשמת — "מה הכי לא מובן" נמדד מהשאלות, לא מניחוש.
-- RLS דולק בלי מדיניות: רק השרת (המפתח הסודי) קורא וכותב.
create table if not exists handbook_questions (
  id bigint generated always as identity primary key,
  asked_at timestamptz not null default now(),
  coordinator_id text,
  coordinator_name text,
  question text not null,
  answer text,
  status text,            -- answered | unsure | out_of_scope | error
  unapproved boolean not null default false,
  ask_who text,           -- maya | nati
  topic text,
  sources jsonb not null default '[]'::jsonb,
  model text,
  notified_at timestamptz
);
create index if not exists handbook_questions_asked_at on handbook_questions (asked_at desc);
alter table handbook_questions enable row level security;
