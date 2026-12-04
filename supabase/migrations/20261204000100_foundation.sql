-- CampusPet-next — E1 / fundação
-- Privilégios padrão negados, schema privado, dono dedicado das funções SECURITY DEFINER
-- e auditoria append-only. Ver docs/04 §3/§7 e docs/05 §4.

-- 1. Nenhum privilégio implícito para PUBLIC/anon/authenticated/service_role em objetos novos.
alter default privileges for role postgres revoke execute on functions from public;
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated, service_role;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated, service_role;
alter default privileges for role postgres in schema public revoke execute on functions from anon, authenticated, service_role;

-- 2. Schema privado, não exposto pela Data API (config: api.schemas = ["public"]).
create schema app_private;
revoke all on schema app_private from public;

-- 3. Dono dedicado e de menor privilégio para as funções da API.
create role app_api_owner nologin noinherit;
grant app_api_owner to postgres;
grant usage, create on schema app_private to app_api_owner;
grant usage, create on schema public to app_api_owner;

-- Leitura mínima de contas Auth: view privada (executa com os privilégios do dono `postgres`,
-- que tem USAGE em `auth`), exposta apenas ao dono das funções. Nenhum outro papel a acessa.
create view app_private.auth_accounts as
  select u.id, u.email::text as email, u.last_sign_in_at
  from auth.users u;
revoke all on app_private.auth_accounts from public, anon, authenticated, service_role;
grant select on app_private.auth_accounts to app_api_owner;

-- Sessões Auth (só identificador, titular e criação), para o corte de sessões no hook de token.
create view app_private.auth_sessions as
  select s.id, s.user_id, s.created_at
  from auth.sessions s;
revoke all on app_private.auth_sessions from public, anon, authenticated, service_role;
grant select on app_private.auth_sessions to app_api_owner;

-- 4. Identidade da requisição (equivalente a auth.uid(), sem depender de grants do schema auth).
create function app_private.request_claims() returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb)
$$;

create function app_private.request_user_id() returns uuid
language sql stable set search_path = '' as $$
  select nullif(app_private.request_claims() ->> 'sub', '')::uuid
$$;

create function app_private.request_role() returns text
language sql stable set search_path = '' as $$
  select coalesce(app_private.request_claims() ->> 'role', '')
$$;

-- 5. Auditoria append-only.
create table app_private.audit_events (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid,
  action text not null check (action ~ '^[a-z_]+(\.[a-z_]+)*$'),
  entity_type text not null check (entity_type ~ '^[a-z_]+$'),
  entity_id uuid,
  occurred_at timestamptz not null default now(),
  outcome text not null default 'success' check (outcome in ('success', 'denied', 'failure')),
  changes jsonb not null default '{}'::jsonb check (jsonb_typeof(changes) = 'object'),
  reason text check (reason is null or char_length(reason) <= 500),
  correlation_id uuid
);

create index audit_events_occurred_at_idx on app_private.audit_events (occurred_at desc);
create index audit_events_entity_idx on app_private.audit_events (entity_type, entity_id);
create index audit_events_actor_idx on app_private.audit_events (actor_id);

alter table app_private.audit_events enable row level security;
create policy audit_events_api_insert on app_private.audit_events
  for insert to app_api_owner with check (true);
create policy audit_events_api_select on app_private.audit_events
  for select to app_api_owner using (true);
grant select, insert on app_private.audit_events to app_api_owner;

create function app_private.reject_mutation() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'append_only' using errcode = '42501';
end;
$$;

create trigger audit_events_no_update_delete
  before update or delete on app_private.audit_events
  for each row execute function app_private.reject_mutation();
create trigger audit_events_no_truncate
  before truncate on app_private.audit_events
  for each statement execute function app_private.reject_mutation();

create function app_private.write_audit(
  p_actor_id uuid,
  p_action text,
  p_entity_type text,
  p_entity_id uuid,
  p_changes jsonb default '{}'::jsonb,
  p_reason text default null
) returns void
language sql volatile set search_path = '' as $$
  insert into app_private.audit_events (actor_id, action, entity_type, entity_id, changes, reason)
  values (p_actor_id, p_action, p_entity_type, p_entity_id, coalesce(p_changes, '{}'::jsonb), p_reason);
$$;

alter function app_private.request_claims() owner to app_api_owner;
alter function app_private.request_user_id() owner to app_api_owner;
alter function app_private.request_role() owner to app_api_owner;
alter function app_private.write_audit(uuid, text, text, uuid, jsonb, text) owner to app_api_owner;
revoke all on function app_private.request_claims() from public;
revoke all on function app_private.request_user_id() from public;
revoke all on function app_private.request_role() from public;
revoke all on function app_private.write_audit(uuid, text, text, uuid, jsonb, text) from public;
revoke all on function app_private.reject_mutation() from public;
