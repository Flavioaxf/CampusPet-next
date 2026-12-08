-- E6 — Painel (RF-14; RN-16; 04 §6; 06 §2).
-- Indicadores calculados na origem, a partir dos registros efetivos, por perfil:
--   * gestor: todas as pendências e os indicadores operacionais; os totais financeiros vêm da
--     mesma `finance_summary` da aba Resumo (nenhum cálculo financeiro novo aqui);
--   * voluntário: indicadores operacionais e somente as próprias propostas, sem valores
--     financeiros (03 §2.1).
-- Situação atual considera registros não arquivados; contagens do período usam as datas de
-- efeito no fuso institucional e incluem registros arquivados (RN-16).

create function public.dashboard_overview(p_from date, p_to date)
returns table (
  period_from date,
  period_to date,
  -- O que precisa de ação
  approvals_death integer,
  approvals_adoption integer,
  approvals_publication integer,
  approvals_financial integer,
  requests_received integer,
  requests_in_review integer,
  requests_approved integer,
  animals_suspended integer,
  animals_critical integer,
  -- Situação atual (não arquivados)
  animals_in_care integer,
  animals_in_care_dogs integer,
  animals_in_care_cats integer,
  animals_available integer,
  -- Visíveis no portal agora: elegíveis e publicados, com portal e vitrine ligados (RN-07/RN-17).
  animals_published integer,
  showcase_enabled boolean,
  -- Período
  intakes_in_period integer,
  adoptions_in_period integer,
  adoptions_closed_in_period integer,
  requests_in_period integer
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_actor app_private.profiles := app_private.require_actor(array['manager', 'volunteer']);
  v_manager boolean := v_actor.role = 'manager';
  v_settings app_private.institution_settings := app_private.portal_settings();
  v_showcase boolean := v_settings.portal_enabled and v_settings.showcase_enabled;
  v_tz text := v_settings.timezone;
begin
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 1830 then
    raise exception 'invalid_period' using errcode = '22023';
  end if;
  return query
    with ap as (
      select a.operation_type from app_private.approvals a
      where a.status = 'pending' and (v_manager or a.submitted_by = v_actor.id)
    ), rq as (
      select r.status, (r.created_at at time zone v_tz)::date as received_on
      from app_private.adoption_requests r
    ), an as (
      select a.* from app_private.animals a
      where a.care_status = 'in_care' and a.archived_at is null
    )
    select p_from, p_to,
      (select count(*) filter (where ap.operation_type = 'death') from ap)::integer,
      (select count(*) filter (where ap.operation_type = 'adoption') from ap)::integer,
      (select count(*) filter (where ap.operation_type = 'publication') from ap)::integer,
      (select count(*) filter (where ap.operation_type = 'financial_entry') from ap)::integer,
      (select count(*) filter (where rq.status = 'received') from rq)::integer,
      (select count(*) filter (where rq.status = 'in_review') from rq)::integer,
      (select count(*) filter (where rq.status = 'approved') from rq)::integer,
      -- Suspensão preventiva que depende de revisão explícita do gestor (RN-06): sem óbito
      -- pendente (já contado nas propostas) e sem condição grave (que impede a revisão).
      case when v_manager then
        (select count(*) from an
         where an.publication_suspended and an.health_condition <> 'critical'
           and not exists (select 1 from app_private.approvals d
                           where d.animal_id = an.id and d.operation_type = 'death' and d.status = 'pending'))::integer
      else 0 end,
      (select count(*) from an where an.health_condition = 'critical')::integer,
      (select count(*) from an)::integer,
      (select count(*) from an where an.species = 'dog')::integer,
      (select count(*) from an where an.species = 'cat')::integer,
      (select count(*) from an where an.adoption_available)::integer,
      case when v_showcase then (select count(*) from app_private.public_showcase())::integer else 0 end,
      v_showcase,
      (select count(*) from app_private.animals a where a.intake_date between p_from and p_to)::integer,
      (select count(*) from app_private.adoptions d where d.effective_on between p_from and p_to)::integer,
      (select count(*) from app_private.adoptions d
       where d.effective_on between p_from and p_to and d.status <> 'active')::integer,
      (select count(*) from rq where rq.received_on between p_from and p_to)::integer;
end;
$$;

-- Animais que pedem atenção agora, para atalhos diretos (sem dados pessoais).
--   critical  — condição de saúde grave (ambos os perfis);
--   suspended — exposição suspensa aguardando revisão do gestor (só gestor).
-- Ordem estável por nome e id dentro de cada motivo; o limite vale para cada motivo, para que um
-- motivo não esconda o outro. As páginas seguintes usam cursor (`p_after`, o último animal
-- recebido, com `p_reason`): uma pendência resolvida entre páginas não desloca as demais.
-- `total_count` é o total atual do motivo.
create function public.dashboard_attention_animals(
  p_limit integer default 6, p_reason text default null, p_after uuid default null
)
returns table (animal_id uuid, name text, reason text, total_count bigint)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_actor app_private.profiles := app_private.require_actor(array['manager', 'volunteer']);
  v_after_name text;
begin
  if p_limit is null or p_limit not between 1 and 50 then
    raise exception 'invalid_pagination' using errcode = '22023';
  end if;
  if p_reason is not null then
    perform app_private.check_domain(p_reason, array['critical', 'suspended'], 'invalid_reason');
  end if;
  if p_after is not null then
    -- O cursor só faz sentido dentro de um motivo.
    if p_reason is null then
      raise exception 'invalid_pagination' using errcode = '22023';
    end if;
    select lower(a.name) into v_after_name from app_private.animals a where a.id = p_after;
    if not found then
      raise exception 'invalid_pagination' using errcode = '22023';
    end if;
  end if;
  return query
    with items as (
      select a.id, a.name, 'critical'::text as reason
      from app_private.animals a
      where a.care_status = 'in_care' and a.archived_at is null and a.health_condition = 'critical'
      union all
      select a.id, a.name, 'suspended'::text
      from app_private.animals a
      where v_actor.role = 'manager'
        and a.care_status = 'in_care' and a.archived_at is null
        and a.publication_suspended and a.health_condition <> 'critical'
        and not exists (select 1 from app_private.approvals d
                        where d.animal_id = a.id and d.operation_type = 'death' and d.status = 'pending')
    ), counted as (
      select i.*, count(*) over (partition by i.reason) as total
      from items i
      where p_reason is null or i.reason = p_reason
    ), ranked as (
      select c.*, row_number() over (partition by c.reason order by lower(c.name), c.id) as pos
      from counted c
      where p_after is null or (lower(c.name), c.id) > (v_after_name, p_after)
    )
    select r.id, r.name, r.reason, r.total
    from ranked r
    where r.pos <= p_limit
    order by case r.reason when 'critical' then 0 else 1 end, r.pos;
end;
$$;

-- Dono e privilégios ------------------------------------------------------------------------------
do $$
declare
  f regprocedure;
begin
  for f in
    select p.oid::regprocedure
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('dashboard_overview', 'dashboard_attention_animals')
  loop
    execute format('alter function %s owner to app_api_owner', f);
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
  end loop;
end;
$$;

grant execute on function
  public.dashboard_overview(date, date),
  public.dashboard_attention_animals(integer, text, uuid)
to authenticated;
