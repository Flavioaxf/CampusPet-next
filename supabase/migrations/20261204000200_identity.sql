-- CampusPet-next — E1 / identidade e equipe (RF-01/02; RN-01/02; docs/04 §3, §4.1; docs/05 §3/§4)
--
-- Convenção de erros das RPCs (mensagem = código estável, mapeado na interface):
--   42501 not_authenticated | not_authorized          -> HTTP 401/403
--   22023 invalid_*                                    -> HTTP 400
--   PT404 user_not_found | member_not_found            -> HTTP 404
--   PT409 already_member | version_conflict | last_active_manager | bootstrap_not_allowed -> HTTP 409

-- 1. Controle administrativo singleton: lock dedicado do último gestor ativo (04 §4.1).
create table app_private.admin_control (
  id smallint primary key default 1 check (id = 1),
  bootstrapped_at timestamptz
);
insert into app_private.admin_control (id) values (1);

alter table app_private.admin_control enable row level security;
create policy admin_control_api_select on app_private.admin_control
  for select to app_api_owner using (true);
create policy admin_control_api_update on app_private.admin_control
  for update to app_api_owner using (true) with check (true);
grant select, update on app_private.admin_control to app_api_owner;

create trigger admin_control_no_delete
  before delete on app_private.admin_control
  for each row execute function app_private.reject_mutation();

-- 2. Perfis: fonte única de papel e situação da conta (nunca user_metadata).
create table app_private.profiles (
  id uuid primary key references auth.users (id) on delete restrict,
  display_name text not null check (char_length(display_name) between 1 and 120 and display_name = btrim(display_name)),
  role text not null check (role in ('manager', 'volunteer')),
  active boolean not null default false,
  created_at timestamptz not null default now(),
  created_by uuid references app_private.profiles (id) on delete restrict,
  updated_at timestamptz not null default now(),
  version bigint not null default 1 check (version > 0),
  -- Corte de sessões: definido na desativação; sessões Auth criadas até este instante não
  -- obtêm novo token nem após reativação (revogação efetiva de refresh tokens antigos).
  sessions_valid_after timestamptz
);

create index profiles_active_role_idx on app_private.profiles (role) where active;

alter table app_private.audit_events
  add constraint audit_events_actor_fk foreign key (actor_id)
  references app_private.profiles (id) on delete restrict;

alter table app_private.profiles enable row level security;
create policy profiles_api_select on app_private.profiles
  for select to app_api_owner using (true);
create policy profiles_api_insert on app_private.profiles
  for insert to app_api_owner with check (true);
create policy profiles_api_update on app_private.profiles
  for update to app_api_owner using (true) with check (true);
grant select, insert, update on app_private.profiles to app_api_owner;

-- Campos imutáveis, versão e carimbo de atualização controlados pelo banco.
create function app_private.profiles_before_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.id is distinct from old.id
     or new.created_at is distinct from old.created_at
     or new.created_by is distinct from old.created_by then
    raise exception 'immutable_field' using errcode = '42501';
  end if;
  new.updated_at := now();
  new.version := old.version + 1;
  return new;
end;
$$;

create trigger profiles_before_update
  before update on app_private.profiles
  for each row execute function app_private.profiles_before_update();

-- Perfis nunca são removidos (preservação de autoria histórica).
create trigger profiles_no_delete
  before delete on app_private.profiles
  for each row execute function app_private.reject_mutation();

-- Trigger defensivo: nenhuma atualização pode deixar a instalação sem gestor ativo.
-- A serialização real e a exigência de gestor utilizável (acesso concluído) ficam nas RPCs,
-- sob o lock de admin_control; o trigger é a última barreira, mais fraca de propósito.
create function app_private.ensure_active_manager() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from app_private.profiles p where p.role = 'manager' and p.active) then
    raise exception 'last_active_manager' using errcode = 'PT409';
  end if;
  return null;
end;
$$;

create trigger profiles_keep_active_manager
  after update on app_private.profiles
  for each statement execute function app_private.ensure_active_manager();

-- 3. Autorização centralizada.
create function app_private.lock_admin_control() returns void
language plpgsql set search_path = '' as $$
begin
  perform 1 from app_private.admin_control c where c.id = 1 for update;
end;
$$;

-- Corte de sessões (revogação): após uma desativação, só sessões Auth criadas depois do corte
-- são aceitas — tanto na emissão de token (hook) quanto nas RPCs com JWT ainda não expirado.
create function app_private.session_allowed(p_profile app_private.profiles, p_session_id uuid)
returns boolean
language sql stable set search_path = '' as $$
  select p_profile.sessions_valid_after is null
      or exists (
        select 1 from app_private.auth_sessions s
        where s.id = p_session_id and s.user_id = p_profile.id
          and s.created_at > p_profile.sessions_valid_after
      );
$$;

create function app_private.require_actor(p_roles text[] default null)
returns app_private.profiles
language plpgsql stable set search_path = '' as $$
declare
  v_uid uuid := app_private.request_user_id();
  v_actor app_private.profiles;
begin
  if v_uid is null or app_private.request_role() <> 'authenticated' then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  select p.* into v_actor from app_private.profiles p where p.id = v_uid and p.active;

  if not found
     or (p_roles is not null and not (v_actor.role = any (p_roles)))
     or not app_private.session_allowed(v_actor,
          nullif(app_private.request_claims() ->> 'session_id', '')::uuid) then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  return v_actor;
end;
$$;

create function app_private.validate_display_name(p_name text) returns text
language plpgsql immutable set search_path = '' as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
begin
  if char_length(v_name) not between 1 and 120 then
    raise exception 'invalid_display_name' using errcode = '22023';
  end if;
  return v_name;
end;
$$;

create function app_private.validate_role(p_role text) returns text
language plpgsql immutable set search_path = '' as $$
begin
  if p_role is null or p_role not in ('manager', 'volunteer') then
    raise exception 'invalid_role' using errcode = '22023';
  end if;
  return p_role;
end;
$$;

-- Bloqueia o perfil-alvo. A versão esperada é conferida depois de verificar se a
-- operação já está no estado pedido, para que reenvios de uma operação efetivada
-- sejam idempotentes (retornam a versão atual sem novo efeito nem auditoria).
create function app_private.lock_member(p_user_id uuid)
returns app_private.profiles
language plpgsql set search_path = '' as $$
declare
  v_target app_private.profiles;
begin
  select p.* into v_target from app_private.profiles p where p.id = p_user_id for update;
  if not found then
    raise exception 'member_not_found' using errcode = 'PT404';
  end if;
  return v_target;
end;
$$;

create function app_private.check_version(p_target app_private.profiles, p_expected_version bigint)
returns void
language plpgsql immutable set search_path = '' as $$
begin
  if p_expected_version is null or p_target.version <> p_expected_version then
    raise exception 'version_conflict' using errcode = 'PT409';
  end if;
end;
$$;

-- Gestor utilizável: perfil ativo de gestor cuja conta já concluiu o acesso (convite aceito,
-- ao menos um login). Convite pendente não substitui o último gestor (RN-02). Chamar sempre
-- após lock_admin_control().
create function app_private.other_usable_manager_exists(p_exclude uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1
    from app_private.profiles p
    join app_private.auth_accounts u on u.id = p.id
    where p.role = 'manager' and p.active and p.id <> p_exclude and u.last_sign_in_at is not null
  );
$$;

-- 4. RPCs autenticadas (schema exposto `public`).

-- Perfil efetivo do usuário da sessão; falha se a conta não tiver perfil ativo.
create function public.get_my_profile()
returns table (id uuid, display_name text, role text)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_actor app_private.profiles := app_private.require_actor();
begin
  return query select v_actor.id, v_actor.display_name, v_actor.role;
end;
$$;

create function public.team_list()
returns table (
  id uuid,
  display_name text,
  email text,
  role text,
  active boolean,
  invite_pending boolean,
  version bigint,
  created_at timestamptz
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app_private.require_actor(array['manager']);
  return query
    select p.id, p.display_name, u.email, p.role, p.active,
           (u.last_sign_in_at is null), p.version, p.created_at
    from app_private.profiles p
    join app_private.auth_accounts u on u.id = p.id
    order by p.active desc, p.display_name, p.id;
end;
$$;

-- Vincula perfil ativo a uma conta Auth recém-convidada (chamada pela função team-admin com o JWT do gestor).
create function public.team_register_member(p_user_id uuid, p_display_name text, p_role text)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_actor app_private.profiles;
  v_name text := app_private.validate_display_name(p_display_name);
  v_role text := app_private.validate_role(p_role);
begin
  perform app_private.lock_admin_control();
  v_actor := app_private.require_actor(array['manager']);

  if p_user_id is null or not exists (select 1 from app_private.auth_accounts u where u.id = p_user_id) then
    raise exception 'user_not_found' using errcode = 'PT404';
  end if;
  if exists (select 1 from app_private.profiles p where p.id = p_user_id) then
    raise exception 'already_member' using errcode = 'PT409';
  end if;

  insert into app_private.profiles (id, display_name, role, active, created_by)
  values (p_user_id, v_name, v_role, true, v_actor.id);

  perform app_private.write_audit(v_actor.id, 'team.member_registered', 'profile', p_user_id,
    jsonb_build_object('role', v_role, 'active', true));
  return p_user_id;
end;
$$;

-- Edição de integrante: nome e papel numa única transação, com uma checagem de versão,
-- proteção do último gestor e auditoria (sem efeitos parciais, 07 §6).
create function public.team_update_member(
  p_user_id uuid,
  p_display_name text,
  p_role text,
  p_expected_version bigint
) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_actor app_private.profiles;
  v_target app_private.profiles;
  v_name text := app_private.validate_display_name(p_display_name);
  v_role text := app_private.validate_role(p_role);
  v_fields jsonb := '[]'::jsonb;
  v_version bigint;
begin
  -- Ordem global: controle administrativo -> perfis.
  perform app_private.lock_admin_control();
  v_actor := app_private.require_actor(array['manager']);
  v_target := app_private.lock_member(p_user_id);

  if v_target.display_name = v_name and v_target.role = v_role then
    return v_target.version;
  end if;
  perform app_private.check_version(v_target, p_expected_version);

  if v_target.role = 'manager' and v_role <> 'manager' and v_target.active
     and not app_private.other_usable_manager_exists(p_user_id) then
    raise exception 'last_active_manager' using errcode = 'PT409';
  end if;

  if v_target.display_name <> v_name then
    v_fields := v_fields || '["display_name"]'::jsonb;
  end if;
  if v_target.role <> v_role then
    v_fields := v_fields || '["role"]'::jsonb;
  end if;

  update app_private.profiles p set display_name = v_name, role = v_role where p.id = p_user_id
  returning p.version into v_version;

  perform app_private.write_audit(v_actor.id, 'team.member_updated', 'profile', p_user_id,
    jsonb_build_object('fields', v_fields)
      || case when v_target.role <> v_role
              then jsonb_build_object('role_from', v_target.role, 'role_to', v_role)
              else '{}'::jsonb end);
  return v_version;
end;
$$;

create function public.team_set_active(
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

  perform app_private.write_audit(v_actor.id,
    case when p_active then 'team.member_reactivated' else 'team.member_deactivated' end,
    'profile', p_user_id, jsonb_build_object('active', p_active), v_reason);
  return v_version;
end;
$$;

-- 5. RPCs administrativas (somente service_role: rotina de bootstrap e função team-admin).

-- Primeiro gestor: idempotente, apenas em instalação nova sem gestor ativo (08 §4).
create function public.admin_bootstrap_first_manager(p_user_id uuid, p_display_name text)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_name text := app_private.validate_display_name(p_display_name);
  v_existing app_private.profiles;
  v_bootstrapped_at timestamptz;
begin
  if app_private.request_role() <> 'service_role' then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  perform app_private.lock_admin_control();
  select c.bootstrapped_at into v_bootstrapped_at from app_private.admin_control c where c.id = 1;
  select p.* into v_existing from app_private.profiles p where p.id = p_user_id;

  if v_existing.id is not null and v_existing.role = 'manager' and v_existing.active
     and v_bootstrapped_at is not null then
    return 'already_bootstrapped';
  end if;

  if v_bootstrapped_at is not null
     or exists (select 1 from app_private.profiles p where p.role = 'manager' and p.active) then
    raise exception 'bootstrap_not_allowed' using errcode = 'PT409';
  end if;

  if p_user_id is null or not exists (select 1 from app_private.auth_accounts u where u.id = p_user_id) then
    raise exception 'user_not_found' using errcode = 'PT404';
  end if;

  if v_existing.id is null then
    insert into app_private.profiles (id, display_name, role, active, created_by)
    values (p_user_id, v_name, 'manager', true, null);
  else
    update app_private.profiles p
    set display_name = v_name, role = 'manager', active = true
    where p.id = p_user_id;
  end if;

  update app_private.admin_control c set bootstrapped_at = now() where c.id = 1;

  perform app_private.write_audit(null, 'team.bootstrap_manager', 'profile', p_user_id,
    jsonb_build_object('role', 'manager', 'active', true));
  return 'bootstrapped';
end;
$$;

-- Reconciliação de convite: localiza conta Auth já existente pelo e-mail.
create function public.admin_find_user_by_email(p_email text)
returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if app_private.request_role() <> 'service_role' then
    raise exception 'not_authorized' using errcode = '42501';
  end if;
  select u.id into v_id from app_private.auth_accounts u where lower(u.email) = lower(btrim(p_email));
  return v_id;
end;
$$;

-- Pré-verificação do bootstrap, antes de criar qualquer conta Auth.
create function public.admin_bootstrap_status()
returns text
language plpgsql stable security definer set search_path = '' as $$
begin
  if app_private.request_role() <> 'service_role' then
    raise exception 'not_authorized' using errcode = '42501';
  end if;
  if exists (select 1 from app_private.admin_control c where c.id = 1 and c.bootstrapped_at is not null)
     or exists (select 1 from app_private.profiles p where p.role = 'manager' and p.active) then
    return 'closed';
  end if;
  return 'open';
end;
$$;

-- 5b. Hook de emissão de token do Supabase Auth (custom_access_token, supabase/config.jsonc).
-- Executado pelo Auth a cada login, verificação de convite/recuperação e renovação de sessão.
-- Sem perfil ativo, nenhum token é emitido: a desativação no banco impede novo login e
-- renovação imediatamente, na mesma transação da RPC, sem sincronização separada com o Auth.
create function app_private.auth_access_token_hook(event jsonb) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_denied constant jsonb := jsonb_build_object('error',
    jsonb_build_object('http_code', 403, 'message', 'access_denied'));
  v_uid uuid;
  v_session_id uuid;
  v_profile app_private.profiles;
begin
  begin
    v_uid := (event ->> 'user_id')::uuid;
    v_session_id := nullif(event -> 'claims' ->> 'session_id', '')::uuid;
  exception when others then
    return v_denied;
  end;

  -- FOR SHARE: se uma desativação do mesmo perfil estiver em curso, aguarda o commit e lê o
  -- estado final; nenhuma sessão nasce no intervalo entre o corte e o commit sem ser recusada.
  select p.* into v_profile from app_private.profiles p where p.id = v_uid and p.active for share;
  if not found or not app_private.session_allowed(v_profile, v_session_id) then
    return v_denied;
  end if;

  return event;
end;
$$;

-- 6. Dono e privilégios: nada executável por padrão; concessões explícitas.
do $$
declare
  f regprocedure;
begin
  for f in
    select p.oid::regprocedure
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('app_private', 'public')
      and p.proname in (
        'lock_admin_control', 'require_actor', 'validate_display_name', 'validate_role', 'lock_member',
        'check_version', 'other_usable_manager_exists', 'auth_access_token_hook', 'session_allowed',
        'profiles_before_update', 'ensure_active_manager',
        'get_my_profile', 'team_list', 'team_register_member', 'team_update_member',
        'team_set_active', 'admin_bootstrap_first_manager', 'admin_find_user_by_email',
        'admin_bootstrap_status'
      )
  loop
    execute format('alter function %s owner to app_api_owner', f);
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
  end loop;
end;
$$;

grant execute on function public.get_my_profile() to authenticated;
grant execute on function public.team_list() to authenticated;
grant execute on function public.team_register_member(uuid, text, text) to authenticated;
grant execute on function public.team_update_member(uuid, text, text, bigint) to authenticated;
grant execute on function public.team_set_active(uuid, boolean, bigint, text) to authenticated;
grant execute on function public.admin_bootstrap_first_manager(uuid, text) to service_role;
grant execute on function public.admin_find_user_by_email(text) to service_role;
grant execute on function public.admin_bootstrap_status() to service_role;

-- Somente o Auth executa o hook; nenhum papel da API o enxerga.
grant usage on schema app_private to supabase_auth_admin;
grant execute on function app_private.auth_access_token_hook(jsonb) to supabase_auth_admin;
