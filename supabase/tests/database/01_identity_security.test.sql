-- pgTAP: invariantes e superfície de segurança da E1 (T01/T10 no nível do banco).
-- Executar: npx supabase test db  (banco local descartável; tudo em transação com rollback)
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(55);

-- Usuários Auth sintéticos -----------------------------------------------------------
-- m1 já concluiu o acesso (last_sign_in_at); m2 é convite pendente até a seção 5.
insert into auth.users (id, instance_id, aud, role, email, created_at, updated_at, last_sign_in_at) values
  ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'm1@exemplo.test', now(), now(), now()),
  ('00000000-0000-4000-8000-0000000000a2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'm2@exemplo.test', now(), now(), null),
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'v1@exemplo.test', now(), now(), null),
  ('00000000-0000-4000-8000-0000000000c1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'x1@exemplo.test', now(), now(), null);

create function pg_temp.act_as(p_role text, p_sub uuid default null) returns void language plpgsql as $$
begin
  execute format('set local role %I', p_role);
  perform set_config('request.jwt.claims',
    jsonb_strip_nulls(jsonb_build_object('role', p_role, 'sub', p_sub))::text, true);
end;
$$;
grant execute on function pg_temp.act_as(text, uuid) to anon, authenticated, service_role;

-- 1. Superfície exposta ----------------------------------------------------------------
select has_schema('app_private', 'schema privado existe');
select ok((select relrowsecurity from pg_class where oid = 'app_private.profiles'::regclass), 'RLS em profiles');
select ok((select relrowsecurity from pg_class where oid = 'app_private.audit_events'::regclass), 'RLS em audit_events');
select ok((select relrowsecurity from pg_class where oid = 'app_private.admin_control'::regclass), 'RLS em admin_control');
select is_empty(
  $$ select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind in ('r', 'v', 'm', 'p', 'f') $$,
  'nenhuma tabela/view no schema exposto public');
select ok(
  not has_schema_privilege('anon', 'app_private', 'usage')
  and not has_schema_privilege('authenticated', 'app_private', 'usage')
  and not has_schema_privilege('service_role', 'app_private', 'usage'),
  'papéis da API sem USAGE no schema privado');
select is_empty(
  $$ select table_name, grantee, privilege_type from information_schema.role_table_grants
     where table_schema = 'app_private' and grantee in ('anon', 'authenticated', 'service_role', 'PUBLIC') $$,
  'nenhum grant de tabela privada para anon/authenticated/service_role/PUBLIC');
select is_empty(
  $$ select p.proname from pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and (not p.prosecdef or not coalesce('search_path=""' = any (p.proconfig), false)) $$,
  'RPCs públicas são SECURITY DEFINER com search_path vazio');
-- E5: o portal público expõe ao anônimo exatamente as quatro projeções mínimas (RF-17/18).
select set_eq(
  $$ select p.proname::text from pg_proc p where p.pronamespace = 'public'::regnamespace
     and has_function_privilege('anon', p.oid, 'execute') $$,
  array['portal_config', 'portal_showcase', 'portal_animal_get', 'portal_transparency'],
  'anon executa somente as projeções públicas do portal');
select is_empty(
  $$ select p.proname from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
     where p.pronamespace in ('public'::regnamespace, 'app_private'::regnamespace) and a.grantee = 0 $$,
  'PUBLIC não executa funções do projeto');
select ok(
  not has_function_privilege('authenticated', 'public.admin_bootstrap_first_manager(uuid,text)', 'execute')
  and not has_function_privilege('authenticated', 'public.admin_find_user_by_email(text)', 'execute')
  and not has_function_privilege('authenticated', 'public.admin_bootstrap_status()', 'execute'),
  'RPCs administrativas inacessíveis a authenticated');
select is_empty(
  $$ select tablename from pg_publication_tables where schemaname in ('public', 'app_private') $$,
  'nenhuma tabela do projeto em publicação Realtime');
select ok(
  has_function_privilege('supabase_auth_admin', 'app_private.auth_access_token_hook(jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'app_private.auth_access_token_hook(jsonb)', 'execute')
  and not has_function_privilege('anon', 'app_private.auth_access_token_hook(jsonb)', 'execute')
  and not has_function_privilege('service_role', 'app_private.auth_access_token_hook(jsonb)', 'execute'),
  'hook de emissão de token executável só pelo Auth');

-- 2. Bootstrap -------------------------------------------------------------------------
select pg_temp.act_as('service_role');
select is(public.admin_bootstrap_status(), 'open', 'instalação nova aberta para bootstrap');
select is(public.admin_bootstrap_first_manager('00000000-0000-4000-8000-0000000000a1', 'Gestor Um'),
  'bootstrapped', 'primeiro gestor criado');
select is(public.admin_bootstrap_first_manager('00000000-0000-4000-8000-0000000000a1', 'Gestor Um'),
  'already_bootstrapped', 'bootstrap idempotente para o mesmo usuário');
select throws_ok(
  $$ select public.admin_bootstrap_first_manager('00000000-0000-4000-8000-0000000000a2', 'Outro') $$,
  'PT409', 'bootstrap_not_allowed', 'segundo bootstrap recusado');
reset role;

-- 3. Acesso negado por padrão ------------------------------------------------------------
select pg_temp.act_as('anon');
select throws_ok($$ select * from public.get_my_profile() $$, '42501', null, 'anon não executa get_my_profile');
reset role;

select pg_temp.act_as('authenticated', '00000000-0000-4000-8000-0000000000c1');
select throws_ok($$ select * from public.get_my_profile() $$, '42501', 'not_authorized',
  'conta Auth sem perfil não tem acesso');
select throws_ok($$ select public.admin_bootstrap_status() $$, '42501', null,
  'authenticated não executa RPC administrativa');
reset role;

-- 4. Gestão de equipe ---------------------------------------------------------------------
select pg_temp.act_as('authenticated', '00000000-0000-4000-8000-0000000000a1');
select is(public.team_register_member('00000000-0000-4000-8000-0000000000b1', 'Voluntário Um', 'volunteer'),
  '00000000-0000-4000-8000-0000000000b1'::uuid, 'gestor registra voluntário');
select lives_ok($$ select public.team_register_member('00000000-0000-4000-8000-0000000000a2', 'Gestor Dois', 'manager') $$,
  'gestor registra outro gestor');
select throws_ok(
  $$ select public.team_register_member('00000000-0000-4000-8000-0000000000b1', 'Duplicado', 'volunteer') $$,
  'PT409', 'already_member', 'perfil duplicado recusado');
reset role;

select pg_temp.act_as('authenticated', '00000000-0000-4000-8000-0000000000b1');
select throws_ok($$ select * from public.team_list() $$, '42501', 'not_authorized', 'voluntário não lista equipe');
select throws_ok($$ select public.team_update_member('00000000-0000-4000-8000-0000000000b1', 'Voluntário Um', 'manager', 1) $$,
  '42501', 'not_authorized', 'voluntário não se promove a gestor');
reset role;

select pg_temp.act_as('authenticated', '00000000-0000-4000-8000-0000000000a1');
select is(public.team_set_active('00000000-0000-4000-8000-0000000000b1', false, 1, 'teste'), 2::bigint,
  'gestor desativa voluntário');
select is(public.team_set_active('00000000-0000-4000-8000-0000000000b1', false, 1, 'teste'), 2::bigint,
  'reenvio da desativação é idempotente');
select throws_ok($$ select public.team_update_member('00000000-0000-4000-8000-0000000000b1', 'Novo nome', 'volunteer', 1) $$,
  'PT409', 'version_conflict', 'versão desatualizada recusada');
reset role;

select pg_temp.act_as('authenticated', '00000000-0000-4000-8000-0000000000b1');
select throws_ok($$ select * from public.get_my_profile() $$, '42501', 'not_authorized',
  'conta desativada perde acesso mesmo com JWT válido');
reset role;

-- 5. Último gestor ativo --------------------------------------------------------------------
select pg_temp.act_as('authenticated', '00000000-0000-4000-8000-0000000000a1');
select throws_ok($$ select public.team_set_active('00000000-0000-4000-8000-0000000000a1', false, 1) $$,
  'PT409', 'last_active_manager', 'convite de gestor pendente não substitui o último gestor (desativação)');
select throws_ok($$ select public.team_update_member('00000000-0000-4000-8000-0000000000a1', 'Nome Novo', 'volunteer', 1) $$,
  'PT409', 'last_active_manager', 'convite de gestor pendente não substitui o último gestor (papel)');
reset role;
select is((select display_name from app_private.profiles where id = '00000000-0000-4000-8000-0000000000a1'),
  'Gestor Um', 'edição recusada não grava o nome parcialmente');
update auth.users set last_sign_in_at = now() where id = '00000000-0000-4000-8000-0000000000a2';
select pg_temp.act_as('authenticated', '00000000-0000-4000-8000-0000000000a1');
select lives_ok($$ select public.team_set_active('00000000-0000-4000-8000-0000000000a2', false, 1) $$,
  'gestor desativa outro gestor quando resta um ativo');
select throws_ok($$ select public.team_set_active('00000000-0000-4000-8000-0000000000a1', false, 1) $$,
  'PT409', 'last_active_manager', 'último gestor não pode se desativar');
select throws_ok($$ select public.team_update_member('00000000-0000-4000-8000-0000000000a1', 'Gestor Um', 'volunteer', 1) $$,
  'PT409', 'last_active_manager', 'último gestor não pode perder o papel');
reset role;

select throws_ok(
  $$ update app_private.profiles set active = false where id = '00000000-0000-4000-8000-0000000000a1' $$,
  'PT409', 'last_active_manager', 'trigger defensivo impede zerar gestores mesmo fora das RPCs');

-- 6. Hook de emissão de token -----------------------------------------------------------------
-- Executado como dono do teste; o privilégio do Auth está verificado na seção 1.
select is(
  app_private.auth_access_token_hook('{"user_id":"00000000-0000-4000-8000-0000000000a1","claims":{"sub":"x"}}'),
  '{"user_id":"00000000-0000-4000-8000-0000000000a1","claims":{"sub":"x"}}'::jsonb,
  'hook emite token para perfil ativo sem alterar claims');
select is(
  app_private.auth_access_token_hook('{"user_id":"00000000-0000-4000-8000-0000000000b1","claims":{}}') -> 'error' ->> 'http_code',
  '403', 'hook recusa token para conta desativada (login e renovação)');
select is(
  app_private.auth_access_token_hook('{"user_id":"00000000-0000-4000-8000-0000000000c1","claims":{}}') -> 'error' ->> 'http_code',
  '403', 'hook recusa token para conta Auth sem perfil');
select is(
  app_private.auth_access_token_hook('{"user_id":"invalido","claims":{}}') -> 'error' ->> 'http_code',
  '403', 'hook recusa evento malformado');

-- 7. Histórico preservado --------------------------------------------------------------------
select throws_ok($$ delete from app_private.profiles where id = '00000000-0000-4000-8000-0000000000b1' $$,
  '42501', 'append_only', 'perfis não podem ser removidos');
select throws_ok(
  $$ update app_private.profiles set created_by = '00000000-0000-4000-8000-0000000000a2'
     where id = '00000000-0000-4000-8000-0000000000b1' $$,
  '42501', 'immutable_field', 'autoria de criação é imutável');
select is(
  (select count(*)::int from app_private.audit_events
   where action = 'team.member_deactivated' and entity_id = '00000000-0000-4000-8000-0000000000b1'
     and actor_id = '00000000-0000-4000-8000-0000000000a1'),
  1, 'desativação auditada uma única vez com ator');
-- B-13: o motivo fica só no histórico; a auditoria referencia a entrada sem copiá-lo.
select is(
  (select count(*)::int from app_private.audit_events e
   join app_private.profile_status_history h on h.id::text = e.changes ->> 'history_id'
   where e.action = 'team.member_deactivated' and e.entity_id = '00000000-0000-4000-8000-0000000000b1'
     and e.reason is null and h.profile_id = e.entity_id and h.active = false and h.reason = 'teste'
     and h.created_by = '00000000-0000-4000-8000-0000000000a1'),
  1, 'motivo da desativação só no histórico, referenciado pela auditoria');
select is(
  (select count(*)::int from app_private.profile_status_history
   where profile_id = '00000000-0000-4000-8000-0000000000b1'),
  1, 'repetir a mesma situação não cria nova entrada de histórico');
select throws_ok($$ update app_private.profile_status_history set reason = 'x' $$, '42501', 'append_only',
  'histórico de ativação não aceita UPDATE');
select throws_ok($$ delete from app_private.profile_status_history $$, '42501', 'append_only',
  'histórico de ativação não aceita DELETE');
select ok(
  not has_table_privilege('authenticated', 'app_private.profile_status_history', 'select')
  and not has_table_privilege('anon', 'app_private.profile_status_history', 'select')
  and not has_table_privilege('authenticated', 'app_private.profile_status_history', 'insert'),
  'histórico de ativação inacessível aos papéis da API');
select is(
  (select l.reason from public.audit_list(p_entity_id => '00000000-0000-4000-8000-0000000000b1') l
   where l.action = 'team.member_deactivated'),
  'teste', 'a lista da auditoria mostra o motivo lido do histórico');
-- B-13: evento no formato anterior à migração (motivo gravado na auditoria, sem history_id).
reset role;
insert into app_private.audit_events (actor_id, action, entity_type, entity_id, changes, reason)
values ('00000000-0000-4000-8000-0000000000a1', 'team.member_deactivated', 'profile',
  '00000000-0000-4000-8000-0000000000b1', '{"active": false}'::jsonb, 'motivo legado');
-- B-13: reativação com motivo distinto.
select pg_temp.act_as('authenticated', '00000000-0000-4000-8000-0000000000a1');
select is(public.team_set_active('00000000-0000-4000-8000-0000000000b1', true, 2, 'reativação teste'), 3::bigint,
  'gestor reativa voluntário com motivo');
reset role;
select is(
  (select count(*)::int from app_private.audit_events e
   join app_private.profile_status_history h on h.id::text = e.changes ->> 'history_id'
   where e.action = 'team.member_reactivated' and e.entity_id = '00000000-0000-4000-8000-0000000000b1'
     and e.reason is null and h.profile_id = e.entity_id and h.active and h.reason = 'reativação teste'),
  1, 'motivo da reativação só no histórico, referenciado pela auditoria');
create temp table b13_expected on commit drop as
  select count(*)::int as n from app_private.audit_events where entity_id = '00000000-0000-4000-8000-0000000000b1';
grant select on b13_expected to authenticated;
select pg_temp.act_as('authenticated', '00000000-0000-4000-8000-0000000000a1');
select is(
  (select array_agg(l.action || ':' || coalesce(l.reason, '-') order by l.action, l.reason)
   from public.audit_list(p_entity_id => '00000000-0000-4000-8000-0000000000b1') l
   where l.action in ('team.member_deactivated', 'team.member_reactivated')),
  array['team.member_deactivated:motivo legado', 'team.member_deactivated:teste',
        'team.member_reactivated:reativação teste'],
  'a lista mostra o motivo legado, o da desativação e o da reativação, cada um no seu evento');
select is(
  (select count(*)::int from public.audit_list(p_entity_id => '00000000-0000-4000-8000-0000000000b1', p_limit => 200)),
  (select n from b13_expected),
  'o histórico não duplica linhas na lista da auditoria');
reset role;
select ok(exists (select 1 from app_private.audit_events where action = 'team.bootstrap_manager' and actor_id is null),
  'bootstrap auditado');
select throws_ok($$ update app_private.audit_events set reason = 'x' $$, '42501', 'append_only',
  'auditoria não aceita UPDATE');

select * from finish();
rollback;
