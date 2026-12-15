-- E7 (B-13): a desativação e a reativação de membros passam a seguir o padrão da E2. O motivo livre
-- fica só num histórico próprio, append-only, e a auditoria referencia a entrada (`history_id`) sem
-- copiá-lo (RN-15, 05 §7). Assim o motivo, que pode conter dado pessoal, existe num único lugar.
--
-- A tela de Auditoria continua mostrando o motivo: `audit_list` o lê do histórico referenciado no
-- momento da consulta, para as mesmas pessoas (gestor) que já o viam. Eventos anteriores a esta
-- migração conservam o motivo gravado na própria auditoria, que é append-only.
--
-- As funções são substituídas com a mesma assinatura; dono e permissões são reafirmados.

-- 1. Histórico de ativação de membros (append-only) -------------------------------------------
create table app_private.profile_status_history (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references app_private.profiles (id) on delete restrict,
  active boolean not null,
  reason text check (reason is null or char_length(reason) between 1 and 500),
  created_at timestamptz not null default now(),
  created_by uuid not null references app_private.profiles (id) on delete restrict
);

create index profile_status_history_profile_idx on app_private.profile_status_history (profile_id, created_at);

create trigger profile_status_history_append_only
  before update or delete on app_private.profile_status_history
  for each row execute function app_private.reject_mutation();

-- RLS: somente o dono das funções lê e insere; nenhum papel da API acessa diretamente.
alter table app_private.profile_status_history enable row level security;
create policy profile_status_history_api_select on app_private.profile_status_history
  for select to app_api_owner using (true);
create policy profile_status_history_api_insert on app_private.profile_status_history
  for insert to app_api_owner with check (true);
revoke all on app_private.profile_status_history from public, anon, authenticated, service_role;
grant select, insert on app_private.profile_status_history to app_api_owner;

-- 2. team_set_active: motivo no histórico, referência na auditoria ----------------------------
create or replace function public.team_set_active(
  p_user_id uuid,
  p_active boolean,
  p_expected_version bigint,
  p_reason text default null
) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_actor app_private.profiles;
  v_target app_private.profiles;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_version bigint;
  v_history_id uuid;
begin
  if p_active is null then
    raise exception 'invalid_active' using errcode = '22023';
  end if;
  if v_reason is not null and char_length(v_reason) > 500 then
    raise exception 'invalid_reason' using errcode = '22023';
  end if;

  perform app_private.lock_admin_control();
  v_actor := app_private.require_actor(array['manager']);
  v_target := app_private.lock_member(p_user_id);

  if v_target.active = p_active then
    return v_target.version;
  end if;
  perform app_private.check_version(v_target, p_expected_version);

  if not p_active and v_target.role = 'manager'
     and not app_private.other_usable_manager_exists(p_user_id) then
    raise exception 'last_active_manager' using errcode = 'PT409';
  end if;

  update app_private.profiles p
  set active = p_active,
      -- clock_timestamp(): instante real sob o lock, não o início da transação (now()).
      sessions_valid_after = case when p_active then p.sessions_valid_after else clock_timestamp() end
  where p.id = p_user_id
  returning p.version into v_version;

  insert into app_private.profile_status_history (profile_id, active, reason, created_by)
  values (p_user_id, p_active, v_reason, v_actor.id)
  returning id into v_history_id;

  -- A justificativa livre fica só no histórico; a auditoria referencia a entrada (RN-15, 05 §7).
  perform app_private.write_audit(v_actor.id,
    case when p_active then 'team.member_reactivated' else 'team.member_deactivated' end,
    'profile', p_user_id, jsonb_build_object('active', p_active, 'history_id', v_history_id));
  return v_version;
end;
$$;

alter function public.team_set_active(uuid, boolean, bigint, text) owner to app_api_owner;
revoke all on function public.team_set_active(uuid, boolean, bigint, text)
  from public, anon, authenticated, service_role;
grant execute on function public.team_set_active(uuid, boolean, bigint, text) to authenticated;

-- 3. audit_list: motivo lido do histórico referenciado, sem cópia gravada ----------------------
create or replace function public.audit_list(
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_actor_id uuid default null,
  p_entity_type text default null,
  p_entity_id uuid default null,
  p_limit integer default 50,
  p_offset integer default 0
) returns table (
  id uuid,
  occurred_at timestamptz,
  actor_id uuid,
  actor_name text,
  action text,
  entity_type text,
  entity_id uuid,
  outcome text,
  changes jsonb,
  reason text,
  total_count bigint
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app_private.require_actor(array['manager']);
  if p_limit is null or p_limit not between 1 and 200 or p_offset is null or p_offset < 0 then
    raise exception 'invalid_pagination' using errcode = '22023';
  end if;
  if p_from is not null and p_to is not null and p_to < p_from then
    raise exception 'invalid_period' using errcode = '22023';
  end if;
  if p_entity_type is not null and p_entity_type !~ '^[a-z_]+$' then
    raise exception 'invalid_entity_type' using errcode = '22023';
  end if;
  return query
    select e.id, e.occurred_at, e.actor_id, p.display_name, e.action, e.entity_type, e.entity_id,
           e.outcome, e.changes, coalesce(e.reason, h.reason), count(*) over ()
    from app_private.audit_events e
    left join app_private.profiles p on p.id = e.actor_id
    -- Só eventos de ativação de membro referenciam este histórico, e só a entrada do mesmo membro.
    left join app_private.profile_status_history h
      on e.entity_type = 'profile'
     and e.action in ('team.member_deactivated', 'team.member_reactivated')
     and jsonb_typeof(e.changes -> 'history_id') = 'string'
     and h.id::text = e.changes ->> 'history_id'
     and h.profile_id = e.entity_id
    where (p_from is null or e.occurred_at >= p_from)
      and (p_to is null or e.occurred_at < p_to)
      and (p_actor_id is null or e.actor_id = p_actor_id)
      and (p_entity_type is null or e.entity_type = p_entity_type)
      and (p_entity_id is null or e.entity_id = p_entity_id)
    order by e.occurred_at desc, e.id
    limit p_limit offset p_offset;
end;
$$;

alter function public.audit_list(timestamptz, timestamptz, uuid, text, uuid, integer, integer) owner to app_api_owner;
revoke all on function public.audit_list(timestamptz, timestamptz, uuid, text, uuid, integer, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.audit_list(timestamptz, timestamptz, uuid, text, uuid, integer, integer)
  to authenticated;
