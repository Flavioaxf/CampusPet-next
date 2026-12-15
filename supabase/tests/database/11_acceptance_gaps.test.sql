-- pgTAP: lacunas da matriz de aceite fechadas na E7 (docs/17).
-- T07: a auditoria é gravada na mesma transação da operação (uma falha na gravação desfaz o efeito)
-- e não aceita DELETE nem TRUNCATE, nem pelo dono do banco.
-- T06: a limpeza real da janela pública de 24 h (recepção de interesse do portal) apaga só chaves
-- públicas vencidas; a chave de uma operação financeira antiga continua deduplicando o reenvio.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(14);

create function pg_temp.act_as(p_role text, p_sub uuid default null) returns void language plpgsql as $$
begin
  execute format('set local role %I', p_role);
  perform set_config('request.jwt.claims',
    jsonb_strip_nulls(jsonb_build_object('role', p_role, 'sub', p_sub))::text, true);
end;
$$;
grant execute on function pg_temp.act_as(text, uuid) to anon, authenticated, service_role;

insert into auth.users (id, instance_id, aud, role, email, created_at, updated_at, last_sign_in_at) values
  ('00000000-0000-4000-8000-0000000011a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'e7g@exemplo.test', now(), now(), now());
insert into app_private.profiles (id, display_name, role, active)
values ('00000000-0000-4000-8000-0000000011a1', 'Gestor Lacunas', 'manager', true);

-- 1. Falha na gravação da auditoria desfaz a operação. A falha é provocada só nesta transação,
-- por um gatilho de teste que recusa a ação `animal.created`.
create function pg_temp.fail_audit() returns trigger language plpgsql as $$
begin
  if new.action = 'animal.created' then
    raise exception 'falha simulada na auditoria';
  end if;
  return new;
end;
$$;
create trigger e7_fail_audit before insert on app_private.audit_events
  for each row execute function pg_temp.fail_audit();

select pg_temp.act_as('authenticated', '00000000-0000-4000-8000-0000000011a1');
select throws_ok(
  $$ select public.animal_create('Auditoria Falha E7', 'dog') $$,
  'P0001', 'falha simulada na auditoria',
  'falha ao gravar a auditoria interrompe o cadastro');
reset role;
select is_empty(
  $$ select 1 from app_private.animals where name = 'Auditoria Falha E7'
     union all
     select 1 from app_private.animal_history h join app_private.animals a on a.id = h.animal_id
     where a.name = 'Auditoria Falha E7' $$,
  'nenhum animal nem histórico fica gravado quando a auditoria falha');

-- Controle: sem o gatilho de falha, o mesmo cadastro grava o animal e a auditoria juntos.
drop trigger e7_fail_audit on app_private.audit_events;
select pg_temp.act_as('authenticated', '00000000-0000-4000-8000-0000000011a1');
select lives_ok($$ select public.animal_create('Auditoria Falha E7', 'dog') $$,
  'controle: sem a falha, o cadastro é concluído');
reset role;
select is(
  (select count(*)::int from app_private.audit_events e join app_private.animals a on a.id = e.entity_id
   where a.name = 'Auditoria Falha E7' and e.action = 'animal.created'),
  1, 'controle: o cadastro concluído tem exatamente um evento de auditoria');

-- 2. Auditoria imutável, inclusive para o dono do banco (gatilhos, não só permissões).
select throws_ok(
  $$ delete from app_private.audit_events where action = 'animal.created' $$,
  null, null, 'auditoria não aceita DELETE, nem pelo dono do banco');
select throws_ok(
  $$ truncate app_private.audit_events $$,
  null, null, 'auditoria não aceita TRUNCATE');
select ok(
  not has_table_privilege('authenticated', 'app_private.audit_events', 'delete')
  and not has_table_privilege('service_role', 'app_private.audit_events', 'delete')
  and not has_table_privilege('anon', 'app_private.audit_events', 'delete'),
  'nenhum papel da API tem permissão de DELETE na auditoria');
select is(
  (select count(*)::int from app_private.audit_events e join app_private.animals a on a.id = e.entity_id
   where a.name = 'Auditoria Falha E7'),
  1, 'o evento continua lá depois das tentativas de remoção');

-- 3. T06: a limpeza da janela pública não alcança chaves financeiras --------------------------
select pg_temp.act_as('authenticated', '00000000-0000-4000-8000-0000000011a1');
select set_config('e7.category', public.finance_category_create('expense', 'Categoria Lacunas E7')::text, true);
select set_config('e7.payload', jsonb_build_object(
  'kind', 'expense', 'category_id', current_setting('e7.category'), 'effective_on', (current_date - 2)::text,
  'description', 'Lançamento antigo E7', 'amount', '19.90', 'method', 'pix')::text, true);
select set_config('e7.entry', public.finance_entry_create(current_setting('e7.payload')::jsonb,
  '00000000-0000-4000-8000-0000000011f1')::text, true);
reset role;

-- A chave financeira e uma chave pública ficam com 2 dias.
update app_private.idempotency_keys set created_at = now() - interval '2 days'
where request_key = '00000000-0000-4000-8000-0000000011f1';
insert into app_private.idempotency_keys (actor_scope, request_key, operation, request_fingerprint, created_at)
values ('public:adoption_interest', '00000000-0000-4000-8000-0000000011f2', 'portal.adoption_interest',
        repeat('a', 64), now() - interval '2 days');

-- Portal ativo, com formulário, e um animal publicado para a recepção.
update app_private.institution_settings set portal_enabled = true, showcase_enabled = true, form_enabled = true;
insert into app_private.animals (id, name, species, sex, adoption_available, created_by, updated_by) values
  ('00000000-0000-4000-8000-0000000011c1', 'Publicado E7', 'dog', 'female', true,
   '00000000-0000-4000-8000-0000000011a1', '00000000-0000-4000-8000-0000000011a1');
insert into app_private.animal_publications (id, animal_id, public_name, species, sex, age_group, description,
                                             published, approved_at, approved_by) values
  ('00000000-0000-4000-8000-0000000011d1', '00000000-0000-4000-8000-0000000011c1', 'Pública E7', 'dog', 'female',
   'adult', 'Descrição E7', true, now(), '00000000-0000-4000-8000-0000000011a1');

select pg_temp.act_as('service_role');
select is(
  public.portal_interest_receive('00000000-0000-4000-8000-0000000011d1', '00000000-0000-4000-8000-0000000011f3',
    'Contato E7', 'contato@exemplo.test', null, null, '2026-12-v1'),
  '{"status":"received"}'::jsonb, 'recepção pública concluída (executa a limpeza da janela de 24 h)');
reset role;
select is_empty(
  $$ select 1 from app_private.idempotency_keys where request_key = '00000000-0000-4000-8000-0000000011f2' $$,
  'a limpeza apagou a chave pública vencida');
select is(
  (select count(*)::int from app_private.idempotency_keys
   where request_key = '00000000-0000-4000-8000-0000000011f1' and created_at < now() - interval '24 hours'),
  1, 'a chave financeira de 2 dias continua guardada');

select pg_temp.act_as('authenticated', '00000000-0000-4000-8000-0000000011a1');
select is(
  public.finance_entry_create(current_setting('e7.payload')::jsonb, '00000000-0000-4000-8000-0000000011f1')::text,
  current_setting('e7.entry'), 'reenvio depois da limpeza devolve o mesmo lançamento');
select throws_ok(
  format($$ select public.finance_entry_create(%L::jsonb || '{"amount":"19.91"}', '00000000-0000-4000-8000-0000000011f1') $$,
         current_setting('e7.payload')),
  'PT409', 'idempotency_key_reused', 'mesma chave com outro conteúdo continua recusada');
reset role;
select is(
  (select count(*)::int from app_private.financial_entries where description = 'Lançamento antigo E7'),
  1, 'um único lançamento');

select * from finish();
rollback;
