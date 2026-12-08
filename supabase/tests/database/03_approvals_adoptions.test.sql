-- pgTAP: invariantes e superfície da E3 (pendências, publicação, interesses, adoções). Fluxos
-- por papel com token real ficam em tests/integration/approvals.test.ts (sem duplicação).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(27);

insert into auth.users (id, instance_id, aud, role, email, created_at, updated_at, last_sign_in_at) values
  ('00000000-0000-4000-8000-0000000000f1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'e3m@exemplo.test', now(), now(), now());
insert into app_private.profiles (id, display_name, role, active)
values ('00000000-0000-4000-8000-0000000000f1', 'Gestor E3', 'manager', true);

-- 1. Superfície ---------------------------------------------------------------------------
select ok(
  (select bool_and(relrowsecurity) from pg_class
   where oid in ('app_private.approvals'::regclass, 'app_private.adoptions'::regclass,
                 'app_private.adoption_requests'::regclass, 'app_private.animal_publications'::regclass,
                 'app_private.publication_photos'::regclass, 'app_private.idempotency_keys'::regclass,
                 'app_private.installation_secrets'::regclass)),
  'RLS em todas as tabelas da E3');
select ok(
  not has_table_privilege('authenticated', 'app_private.approvals', 'select,insert,update,delete')
  and not has_table_privilege('anon', 'app_private.adoption_requests', 'select,insert')
  and not has_table_privilege('authenticated', 'app_private.adoptions', 'select,insert,update,delete'),
  'papéis da API sem DML direto nas tabelas da E3');
select ok(
  not has_table_privilege('app_api_owner', 'app_private.installation_secrets', 'select')
  and not has_table_privilege('service_role', 'app_private.installation_secrets', 'select')
  and not has_table_privilege('authenticated', 'app_private.installation_secrets', 'select'),
  'segredo da instalação ilegível pelos papéis da API e pelo dono das RPCs');
select ok(
  not has_function_privilege('authenticated', 'app_private.payload_fingerprint(text, jsonb)', 'execute')
  and not has_function_privilege('anon', 'app_private.payload_fingerprint(text, jsonb)', 'execute'),
  'impressão digital HMAC não executável pelos clientes');
select ok(
  not has_function_privilege('anon', 'app_private.public_showcase()', 'execute')
  and not has_function_privilege('authenticated', 'app_private.public_showcase()', 'execute')
  and not has_function_privilege('anon', 'app_private.adoption_request_receive(uuid, text, text, text, text, text)', 'execute')
  and not has_function_privilege('authenticated', 'app_private.adoption_request_receive(uuid, text, text, text, text, text)', 'execute'),
  'projeção pública e recepção de interesse internas (expostas só na E5)');
select ok(
  has_function_privilege('authenticated', 'public.approval_submit(text, uuid, jsonb, uuid, bigint)', 'execute')
  and not has_function_privilege('anon', 'public.approval_submit(text, uuid, jsonb, uuid, bigint)', 'execute')
  and not has_function_privilege('anon', 'public.adoption_list(uuid, integer, integer)', 'execute'),
  'RPCs da E3 executáveis só por authenticated');
select ok(
  has_function_privilege('authenticated', 'public.approval_submit_intent(text, uuid, jsonb, uuid, bigint)', 'execute')
  and not has_function_privilege('anon', 'public.approval_submit_intent(text, uuid, jsonb, uuid, bigint)', 'execute')
  and not has_function_privilege('service_role', 'public.approval_submit_intent(text, uuid, jsonb, uuid, bigint)', 'execute')
  and (select proowner::regrole::text from pg_proc where oid = 'public.approval_submit_intent(text, uuid, jsonb, uuid, bigint)'::regprocedure) = 'app_api_owner',
  'envio com intenção (E6, B-18) executável só por authenticated, sem privilégio de superusuário');
select is_empty(
  $$ select p.proname from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
     where p.pronamespace = 'public'::regnamespace and a.grantee = 0
       and p.proname in ('approval_submit', 'approval_submit_intent', 'approval_decide', 'approval_cancel', 'approval_list', 'approval_get',
                         'animal_confirm_death', 'adoption_confirm', 'publication_set', 'publication_get',
                         'animal_lift_suspension', 'adoption_request_transition', 'adoption_request_list', 'adoption_list') $$,
  'PUBLIC não executa nenhuma RPC da E3');
select is(
  (select length(app_private.payload_fingerprint('x', '{"a":1}'))), 64,
  'impressão digital HMAC-SHA256 em hexadecimal');

-- Fixtures: animal publicado e elegível com uma foto.
insert into app_private.animals (id, name, species, adoption_available, created_by, updated_by)
values ('00000000-0000-4000-8000-00000000b001', 'Vitrine', 'dog', true,
        '00000000-0000-4000-8000-0000000000f1', '00000000-0000-4000-8000-0000000000f1');
insert into app_private.animal_photos (id, animal_id, object_path, mime_type, size_bytes, width, height, created_by)
values ('00000000-0000-4000-8000-00000000c001', '00000000-0000-4000-8000-00000000b001',
        '00000000-0000-4000-8000-00000000b001/00000000-0000-4000-8000-00000000c001.png', 'image/png', 10, 1, 1,
        '00000000-0000-4000-8000-0000000000f1');
insert into app_private.animal_publications (id, animal_id, public_name, species, description, published, approved_at, approved_by)
values ('00000000-0000-4000-8000-00000000d001', '00000000-0000-4000-8000-00000000b001', 'Nome Público', 'dog',
        'Descrição pública', true, now(), '00000000-0000-4000-8000-0000000000f1');
insert into app_private.publication_photos (publication_id, photo_id, sort_order)
values ('00000000-0000-4000-8000-00000000d001', '00000000-0000-4000-8000-00000000c001', 0);

-- 2. Projeção pública interna (RN-07) -------------------------------------------------------
select results_eq(
  $$ select public_name, photo_ids from app_private.public_showcase() $$,
  $$ values ('Nome Público', array['00000000-0000-4000-8000-00000000c001'::uuid]) $$,
  'vitrine interna traz só o snapshot aprovado e as fotos selecionadas');
select is_empty(
  $$ select p.parameter_name from information_schema.routines r
     join information_schema.parameters p on p.specific_name = r.specific_name
     where r.routine_schema = 'app_private' and r.routine_name = 'public_showcase'
       and p.parameter_name in ('name', 'internal_notes', 'location_notes', 'health_condition', 'animal_id') $$,
  'vitrine sem campos internos ou identificador do animal');

-- 3. Despublicação na origem, inclusive por DML administrativo (04 §4.1) ---------------------
update app_private.animals set health_condition = 'critical' where id = '00000000-0000-4000-8000-00000000b001';
select is((select published from app_private.animal_publications where id = '00000000-0000-4000-8000-00000000d001'),
  false, 'condição grave despublica o snapshot');
select is_empty($$ select 1 from app_private.public_showcase() $$, 'animal inelegível some da vitrine');
update app_private.animals set health_condition = 'stable' where id = '00000000-0000-4000-8000-00000000b001';
select is((select published from app_private.animal_publications where id = '00000000-0000-4000-8000-00000000d001'),
  false, 'recuperar a elegibilidade nunca republica automaticamente');
update app_private.animal_publications set published = true where id = '00000000-0000-4000-8000-00000000d001';
update app_private.animals set publication_suspended = true where id = '00000000-0000-4000-8000-00000000b001';
select is((select published from app_private.animal_publications where id = '00000000-0000-4000-8000-00000000d001'),
  false, 'suspensão preventiva despublica o snapshot');
update app_private.animals set publication_suspended = false where id = '00000000-0000-4000-8000-00000000b001';
update app_private.animal_publications set published = true where id = '00000000-0000-4000-8000-00000000d001';
select throws_ok(
  $$ delete from app_private.animal_publications where id = '00000000-0000-4000-8000-00000000d001' $$,
  '42501', 'append_only', 'snapshot de publicação não é removido');

-- 4. Recepção de interesse (RN-08) -----------------------------------------------------------
select isnt(
  app_private.adoption_request_receive('00000000-0000-4000-8000-00000000b001', 'Pessoa', 'p@exemplo.test', null, null, 'v1'),
  null, 'animal publicado e elegível recebe interesse');
select is(
  (select count(*)::int from app_private.audit_events where action = 'adoption_request.received'
     and changes::text like '%p@exemplo.test%'),
  0, 'auditoria da recepção sem contato');
update app_private.animals set archived_at = now(), archived_by = '00000000-0000-4000-8000-0000000000f1'
where id = '00000000-0000-4000-8000-00000000b001';
select throws_ok(
  $$ select app_private.adoption_request_receive('00000000-0000-4000-8000-00000000b001', 'Pessoa', 'p@exemplo.test', null, null, 'v1') $$,
  'PT409', 'animal_not_eligible', 'arquivado não recebe interesse');
update app_private.animals set archived_at = null, archived_by = null where id = '00000000-0000-4000-8000-00000000b001';
select throws_ok(
  $$ update app_private.adoption_requests set status = 'rejected' where animal_id = '00000000-0000-4000-8000-00000000b001' $$,
  '23514', null, 'rejeição de interesse exige motivo');

-- 5. Central de pendências --------------------------------------------------------------------
insert into app_private.approvals (id, operation_type, animal_id, payload, submitted_by, request_key, request_fingerprint)
values ('00000000-0000-4000-8000-00000000e001', 'death', '00000000-0000-4000-8000-00000000b001', '{}',
        '00000000-0000-4000-8000-0000000000f1', gen_random_uuid(), repeat('a', 64));
select throws_ok(
  $$ insert into app_private.approvals (operation_type, animal_id, payload, submitted_by, request_key, request_fingerprint)
     values ('death', '00000000-0000-4000-8000-00000000b001', '{}', '00000000-0000-4000-8000-0000000000f1',
             gen_random_uuid(), repeat('b', 64)) $$,
  '23505', null, 'barreira final: uma pendência do mesmo tipo por animal');
select throws_ok(
  $$ update app_private.approvals set payload = '{"cause":"x"}' where id = '00000000-0000-4000-8000-00000000e001' $$,
  '42501', 'immutable_field', 'proposta pendente é imutável');
update app_private.approvals set status = 'cancelled', decided_at = now(),
  decided_by = '00000000-0000-4000-8000-0000000000f1', decision_reason = 'teste'
where id = '00000000-0000-4000-8000-00000000e001';
select throws_ok(
  $$ update app_private.approvals set decision_reason = 'outro' where id = '00000000-0000-4000-8000-00000000e001' $$,
  'PT409', 'approval_not_pending', 'decisão terminal não é alterada');
select throws_ok(
  $$ delete from app_private.approvals where id = '00000000-0000-4000-8000-00000000e001' $$,
  '42501', 'append_only', 'pendência registrada nunca é apagada');

-- 6. Adoções (RN-09) ---------------------------------------------------------------------------
insert into app_private.adoptions (id, animal_id, adopter_name, effective_on, created_by, confirmed_by)
values ('00000000-0000-4000-8000-00000000f101', '00000000-0000-4000-8000-00000000b001', 'Adotante', current_date,
        '00000000-0000-4000-8000-0000000000f1', '00000000-0000-4000-8000-0000000000f1');
select throws_ok(
  $$ insert into app_private.adoptions (animal_id, effective_on, created_by, confirmed_by)
     values ('00000000-0000-4000-8000-00000000b001', current_date,
             '00000000-0000-4000-8000-0000000000f1', '00000000-0000-4000-8000-0000000000f1') $$,
  '23505', null, 'uma única adoção ativa por animal');
select throws_ok(
  $$ update app_private.adoptions set adopter_name = 'Outro' where id = '00000000-0000-4000-8000-00000000f101' $$,
  '42501', 'append_only', 'adoção efetivada sem alteração ordinária (retorno/correção adiados)');

-- 7. Histórico ---------------------------------------------------------------------------------
select throws_ok(
  $$ insert into app_private.animal_history (animal_id, event_type, effective_on, created_by)
     values ('00000000-0000-4000-8000-00000000b001', 'suspension_lifted', current_date, '00000000-0000-4000-8000-0000000000f1') $$,
  '23514', null, 'remoção de suspensão exige motivo no histórico');

select * from finish();
rollback;
