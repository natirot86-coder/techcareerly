-- 030 — merge_anonymous: תיקוני סקירת הקוד (11.12.2026, ערב).
--   · המקור חייב להיות **אנונימי** ב-auth (לא רק "בלי טלפון") — משתמש Google בלי טלפון עבר את
--     הבדיקה הישנה, ומי שידע את ה-uuid שלו יכול היה לבלוע את השורה שלו.
--   · נעילת שורת המקור (for update) — שתי קריאות מקבילות היו רושמות identity_merged פעמיים.
--   · הבחירות של האנונימי עוברות כשחסרות אצל המאומת: chosen_domain, domain_selected_at, cohort,
--     blockers, tech_interest_score — אחרת "בחר/ה כיוון" בשער שלב 4 אבד באיחוד.
--   · grant execute ל-service_role במפורש (כמו 016), לא להסתמך על ברירות מחדל.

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
  v_anon_row candidates%rowtype;
begin
  if p_new = p_anon then return jsonb_build_object('merged', false, 'why', 'same'); end if;
  select * into v_new_user from auth.users where id = p_new;
  if not found or v_new_user.is_anonymous then return jsonb_build_object('merged', false, 'why', 'target not verified'); end if;
  select * into v_anon_row from candidates where id = p_anon for update;
  if not found then return jsonb_build_object('merged', false, 'why', 'nothing to merge'); end if;
  select * into v_anon_user from auth.users where id = p_anon;
  if found and (not v_anon_user.is_anonymous or v_anon_user.phone_confirmed_at is not null) then
    return jsonb_build_object('merged', false, 'why', 'source is not anonymous');
  end if;
  if coalesce(v_anon_row.phone_verified, false) then return jsonb_build_object('merged', false, 'why', 'source is verified'); end if;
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

  update candidates n set
    current_stage      = greatest(coalesce(n.current_stage, 1), coalesce(v_anon_row.current_stage, 1)),
    chosen_domain      = coalesce(n.chosen_domain, v_anon_row.chosen_domain),
    domain_selected_at = coalesce(n.domain_selected_at, v_anon_row.domain_selected_at),
    cohort             = coalesce(n.cohort, v_anon_row.cohort),
    blockers           = coalesce(n.blockers, v_anon_row.blockers),
    tech_interest_score = coalesce(n.tech_interest_score, v_anon_row.tech_interest_score)
    where n.id = p_new;
  insert into funnel_events (candidate_id, name, props)
    values (p_new, 'identity_merged', jsonb_build_object('from', p_anon, 'events', v_events));
  delete from candidates where id = p_anon;
  return jsonb_build_object('merged', true, 'events', v_events);
end
$$;
revoke all on function merge_anonymous(uuid, uuid) from public, anon, authenticated;
grant execute on function merge_anonymous(uuid, uuid) to service_role;
grant execute on function anonymous_progress() to service_role;
