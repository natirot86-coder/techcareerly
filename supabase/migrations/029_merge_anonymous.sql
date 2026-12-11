-- 029 — איחוד זהות אנונימית לתוך זהות מאומתת (11.12.2026, אחרי המקרה של אברהם).
--
-- claim_candidate (016) מאחד לפי טלפון, ולזהות אנונימית אין טלפון — אז היא מעולם לא התאחדה.
-- כאן המפתח הוא **המכשיר** (הדפדפן זוכר את הזהות האנונימית שהייתה לו לפני ההתחברות) או
-- **הרכז/ת** (מסך הרכזים ⇐ "לחבר לטלפון X"). שני התנאים שאסור לוותר עליהם: היעד מאומת
-- בטלפון, והמקור לא. איחוד הוא **איחוד** (שתי ההיסטוריות נשמרות), לא דריסה:
--   · אירועים, הודעות, nudges, הזמנות Cal — עוברים כולם.
--   · טבלאות אחד-לאדם/לתחום — מהאנונימי רק מה שחסר אצל המאומת.
--   · candidate_state — מפתח חסר עובר; **meeting-* לעולם לא** (פגישות הן עובדה מ-Cal
--     ומהרכז/ת, לא מצב מכשיר — אצל אברהם זה מה שייצר פגישות רפאים).
-- security definer, בלי הרשאה לאף תפקיד חוץ מ-service_role — נקרא רק מצד השרת.

create or replace function merge_anonymous(p_new uuid, p_anon uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_events int;
  v_new_user auth.users%rowtype;
  v_anon_user auth.users%rowtype;
begin
  if p_new = p_anon then return jsonb_build_object('merged', false, 'why', 'same'); end if;
  select * into v_new_user from auth.users where id = p_new;
  if not found or v_new_user.is_anonymous then return jsonb_build_object('merged', false, 'why', 'target not verified'); end if;
  if not exists (select 1 from candidates where id = p_anon) then return jsonb_build_object('merged', false, 'why', 'nothing to merge'); end if;
  select * into v_anon_user from auth.users where id = p_anon;
  if found and v_anon_user.phone_confirmed_at is not null then return jsonb_build_object('merged', false, 'why', 'source is verified'); end if;
  if exists (select 1 from candidates where id = p_anon and coalesce(phone_verified, false)) then return jsonb_build_object('merged', false, 'why', 'source is verified'); end if;
  if not exists (select 1 from candidates where id = p_new) then insert into candidates (id) values (p_new); end if;

  update funnel_events set candidate_id = p_new where candidate_id = p_anon;
  get diagnostics v_events = row_count;
  update chat_messages set candidate_id = p_new where candidate_id = p_anon;
  update nudges        set candidate_id = p_new where candidate_id = p_anon;
  update cal_bookings  set candidate_id = p_new::text where candidate_id = p_anon::text;

  update paths_answers set candidate_id = p_new where candidate_id = p_anon
    and not exists (select 1 from paths_answers where candidate_id = p_new);
  delete from paths_answers where candidate_id = p_anon;
  update domain_rankings d set candidate_id = p_new where d.candidate_id = p_anon
    and not exists (select 1 from domain_rankings x where x.candidate_id = p_new and x.domain_id = d.domain_id);
  delete from domain_rankings where candidate_id = p_anon;
  update scct_scores d set candidate_id = p_new where d.candidate_id = p_anon
    and not exists (select 1 from scct_scores x where x.candidate_id = p_new and x.domain_id = d.domain_id);
  delete from scct_scores where candidate_id = p_anon;
  update simulation_progress d set candidate_id = p_new where d.candidate_id = p_anon
    and not exists (select 1 from simulation_progress x where x.candidate_id = p_new and x.domain_id = d.domain_id);
  delete from simulation_progress where candidate_id = p_anon;
  update plan_applications d set candidate_id = p_new where d.candidate_id = p_anon
    and not exists (select 1 from plan_applications x where x.candidate_id = p_new and x.funding_id = d.funding_id);
  delete from plan_applications where candidate_id = p_anon;
  update plan_tasks d set candidate_id = p_new where d.candidate_id = p_anon
    and not exists (select 1 from plan_tasks x where x.candidate_id = p_new and x.id = d.id);
  delete from plan_tasks where candidate_id = p_anon;
  update plan_documents d set candidate_id = p_new where d.candidate_id = p_anon
    and not exists (select 1 from plan_documents x where x.candidate_id = p_new and x.id = d.id);
  delete from plan_documents where candidate_id = p_anon;
  update tasks d set candidate_id = p_new where d.candidate_id = p_anon
    and not exists (select 1 from tasks x where x.candidate_id = p_new and x.task_key = d.task_key);
  delete from tasks where candidate_id = p_anon;

  insert into candidate_state (candidate_id, key, value, updated_at)
    select p_new, key, value, updated_at from candidate_state
    where candidate_id = p_anon and key not like 'meeting-%' and key <> 'at-risk'
  on conflict (candidate_id, key) do nothing;
  delete from candidate_state where candidate_id = p_anon;

  update candidates n set current_stage = greatest(coalesce(n.current_stage, 1), coalesce(a.current_stage, 1))
    from candidates a where n.id = p_new and a.id = p_anon;
  insert into funnel_events (candidate_id, name, props)
    values (p_new, 'identity_merged', jsonb_build_object('from', p_anon, 'events', v_events));
  delete from candidates where id = p_anon;
  return jsonb_build_object('merged', true, 'events', v_events);
end
$$;
revoke all on function merge_anonymous(uuid, uuid) from public, anon, authenticated;

-- זהויות אנונימיות עם התקדמות אמיתית — למסך הרכזים ("מי עובד בלי שם").
-- בלי שם, לא מאומת, לא בדיקה, ולפחות שני אירועי תוכן. מה שהרכז/ת צריכ/ה כדי לזהות:
-- מתי נוצר, מתי פעל לאחרונה, אילו טעימות, ומה עוד עשה.
create or replace function anonymous_progress()
returns table (id uuid, created_at timestamptz, last_active_at timestamptz, current_stage int, events bigint, tastes text, flags text, last_event timestamptz)
language sql
security definer
set search_path = public
as $$
  select c.id, c.created_at, c.last_active_at, c.current_stage, count(f.*) as events,
    string_agg(distinct case when f.name in ('taste_done', 'scct_done') then f.props->>'domain' end, ', ') as tastes,
    string_agg(distinct case when f.name in ('paths_quiz_done', 'domain_committed', 'meeting_self_declared', 'meeting_booked', 'plan_task_open') then f.name end, ', ') as flags,
    max(f.created_at) as last_event
  from candidates c
  join funnel_events f on f.candidate_id = c.id
  where coalesce(c.phone_verified, false) = false and coalesce(c.is_test, false) = false and c.first_name is null
    and f.name in ('taste_done', 'scct_done', 'paths_quiz_done', 'domain_committed', 'meeting_self_declared', 'meeting_booked', 'plan_task_open', 'sim_start')
  group by c.id
  having count(f.*) >= 2
  order by max(f.created_at) desc
$$;
revoke all on function anonymous_progress() from public, anon, authenticated;
