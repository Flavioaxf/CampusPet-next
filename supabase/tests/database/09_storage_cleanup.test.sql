-- pgTAP: limpeza de objetos órfãos do Storage (E7, A-07 e C-08; 08 §5, T12). A remoção real pela API
-- do Storage, com a chave de servidor, fica em tests/integration/storage-cleanup.test.ts.
-- Aqui os objetos são linhas sintéticas de storage.objects (sem arquivo), criadas só para o teste.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(54);

create function pg_temp.act_as(p_role text, p_sub uuid default null) returns void language plpgsql as $$
begin
  execute format('set local role %I', p_role);
  perform set_config('request.jwt.claims',
    jsonb_strip_nulls(jsonb_build_object('role', p_role, 'sub', p_sub))::text, true);
end;
$$;
grant execute on function pg_temp.act_as(text, uuid) to anon, authenticated, service_role;

insert into auth.users (id, instance_id, aud, role, email, created_at, updated_at, last_sign_in_at) values
  ('00000000-0000-4000-8000-0000000009a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'e7m@exemplo.test', now(), now(), now()),
  ('00000000-0000-4000-8000-0000000009b1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'e7v@exemplo.test', now(), now(), now());
insert into app_private.profiles (id, display_name, role, active) values
  ('00000000-0000-4000-8000-0000000009a1', 'Gestor E7', 'manager', true),
  ('00000000-0000-4000-8000-0000000009b1', 'Voluntário E7', 'volunteer', true);
insert into app_private.animals (id, name, species, created_by, updated_by)
values ('00000000-0000-4000-8000-00000000e701', 'Limpeza', 'dog',
        '00000000-0000-4000-8000-0000000009a1', '00000000-0000-4000-8000-0000000009a1');
insert into app_private.financial_categories (id, kind, name, created_by, updated_by)
values ('00000000-0000-4000-8000-00000000e7c1', 'expense', 'Limpeza E7',
        '00000000-0000-4000-8000-0000000009a1', '00000000-0000-4000-8000-0000000009a1');

-- Objetos: antigos (10 dias) e recentes. Caminhos aleatórios fixos, sem dado pessoal.
insert into storage.objects (bucket_id, name, created_at, metadata) values
  ('animal-photos', '00000000-0000-4000-8000-00000000e701/00000000-0000-4000-8000-00000000e7a1.jpg', now() - interval '10 days', '{"size": 100, "mimetype": "image/jpeg"}'),
  ('animal-photos', '00000000-0000-4000-8000-00000000e701/00000000-0000-4000-8000-00000000e7a2.jpg', now() - interval '10 days', '{"size": 200, "mimetype": "image/jpeg"}'),
  ('animal-photos', '00000000-0000-4000-8000-00000000e701/00000000-0000-4000-8000-00000000e7a3.jpg', now(), '{"size": 300, "mimetype": "image/jpeg"}'),
  ('animal-photos', '00000000-0000-4000-8000-00000000e701/00000000-0000-4000-8000-00000000e7a4.jpg', now() - interval '10 days', '{"size": 400, "mimetype": "image/jpeg"}'),
  ('financial-attachments', '00000000-0000-4000-8000-00000000e7f1.pdf', now() - interval '10 days', '{"size": 10, "mimetype": "application/pdf"}'),
  ('financial-attachments', '00000000-0000-4000-8000-00000000e7f2.pdf', now() - interval '10 days', '{"size": 20, "mimetype": "application/pdf"}'),
  ('financial-attachments', '00000000-0000-4000-8000-00000000e7f3.pdf', now() - interval '10 days', '{"size": 30, "mimetype": "application/pdf"}'),
  ('financial-attachments', '00000000-0000-4000-8000-00000000e7f4.pdf', now() - interval '10 days', '{"size": 40, "mimetype": "application/pdf"}'),
  ('institution-brand', 'logo/00000000-0000-4000-8000-00000000e7b1.png', now() - interval '10 days', '{"size": 50, "mimetype": "image/png"}'),
  ('institution-brand', 'logo/00000000-0000-4000-8000-00000000e7b2.png', now() - interval '10 days', '{"size": 60, "mimetype": "image/png"}');

-- Referências: foto a1 registrada; comprovantes f2 (sem vínculo), f3 (citado por pendência) e f4
-- (sem vínculo, citado depois do plano); logotipo atual b1.
insert into app_private.animal_photos (animal_id, object_path, mime_type, size_bytes, width, height, created_by)
values ('00000000-0000-4000-8000-00000000e701', '00000000-0000-4000-8000-00000000e701/00000000-0000-4000-8000-00000000e7a1.jpg',
        'image/jpeg', 100, 10, 10, '00000000-0000-4000-8000-0000000009a1');
insert into app_private.financial_attachments (id, object_path, mime_type, size_bytes, uploaded_by, created_at) values
  ('00000000-0000-4000-8000-00000000e7d2', '00000000-0000-4000-8000-00000000e7f2.pdf', 'application/pdf', 20, '00000000-0000-4000-8000-0000000009b1', now() - interval '10 days'),
  ('00000000-0000-4000-8000-00000000e7d3', '00000000-0000-4000-8000-00000000e7f3.pdf', 'application/pdf', 30, '00000000-0000-4000-8000-0000000009b1', now() - interval '10 days'),
  ('00000000-0000-4000-8000-00000000e7d4', '00000000-0000-4000-8000-00000000e7f4.pdf', 'application/pdf', 40, '00000000-0000-4000-8000-0000000009b1', now() - interval '10 days');
insert into app_private.approvals (operation_type, payload, status, submitted_by, decided_by, decided_at, decision_reason,
                                   request_key, request_fingerprint)
values ('financial_entry', '{"attachment_ids": ["00000000-0000-4000-8000-00000000e7d3"]}', 'rejected',
        '00000000-0000-4000-8000-0000000009b1', '00000000-0000-4000-8000-0000000009a1', now(), 'Recusado no teste',
        gen_random_uuid(), repeat('a', 64));
update app_private.institution_settings set logo_path = 'logo/00000000-0000-4000-8000-00000000e7b1.png', logo_mime = 'image/png'
where id = 1;

-- 1. Superfície -----------------------------------------------------------------------------------
select ok(
  (select bool_and(relrowsecurity) from pg_class
   where oid in ('app_private.storage_cleanup_runs'::regclass, 'app_private.storage_cleanup_items'::regclass)),
  'RLS nas tabelas da limpeza');
select ok(
  not has_table_privilege('authenticated', 'app_private.storage_cleanup_items', 'select,insert,update,delete')
  and not has_table_privilege('anon', 'app_private.storage_cleanup_runs', 'select,insert,update,delete')
  and not has_table_privilege('service_role', 'app_private.storage_cleanup_items', 'select,insert,update,delete')
  and not has_table_privilege('authenticated', 'app_private.storage_cleanup_objects', 'select')
  and not has_table_privilege('service_role', 'app_private.storage_cleanup_objects', 'select'),
  'tabelas e visão da limpeza inacessíveis aos papéis da API');
select ok(
  has_function_privilege('service_role', 'public.admin_storage_cleanup_plan(integer)', 'execute')
  and has_function_privilege('service_role', 'public.admin_storage_cleanup_claim(uuid, integer)', 'execute')
  and not has_function_privilege('authenticated', 'public.admin_storage_cleanup_plan(integer)', 'execute')
  and not has_function_privilege('authenticated', 'public.admin_storage_cleanup_claim(uuid, integer)', 'execute')
  and not has_function_privilege('authenticated', 'public.admin_storage_cleanup_report(uuid, text, text[], text)', 'execute')
  and not has_function_privilege('authenticated', 'public.admin_storage_cleanup_retry(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.admin_storage_cleanup_finish(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.admin_storage_cleanup_items(uuid, integer, integer)', 'execute'),
  'funções da limpeza executáveis só pela chave de servidor');
select is(
  (select count(*)::integer from pg_proc p
   where p.pronamespace in ('public'::regnamespace, 'app_private'::regnamespace)
     and (p.proname like 'admin\_storage\_cleanup\_%' or p.proname in ('lock_storage_path', 'storage_path_claimed', 'storage_orphan_reason'))
     and p.proowner <> 'app_api_owner'::regrole),
  0, 'funções da limpeza pertencem a app_api_owner');

-- 2. Simulação --------------------------------------------------------------------------------------
select pg_temp.act_as('service_role');
select throws_ok($$ select public.admin_storage_cleanup_plan(23) $$, '22023', 'invalid_grace_hours',
  'carência abaixo de 24 h recusada');
create temp table plan1 on commit drop as select public.admin_storage_cleanup_plan(168) as r;
select is(
  (select jsonb_agg(g order by g ->> 'bucket_id', g ->> 'reason') from plan1, jsonb_array_elements(r -> 'groups') g),
  '[{"bucket_id": "animal-photos", "reason": "no_reference", "items": 2, "bytes": 600},
    {"bucket_id": "financial-attachments", "reason": "no_reference", "items": 1, "bytes": 10},
    {"bucket_id": "financial-attachments", "reason": "unlinked_attachment", "items": 2, "bytes": 60},
    {"bucket_id": "institution-brand", "reason": "no_reference", "items": 1, "bytes": 60}]'::jsonb,
  'plano: contagens por bucket e motivo, sem objetos referenciados nem recentes');
select results_eq(
  $$ select object_path, status from public.admin_storage_cleanup_items((select (r ->> 'run_id')::uuid from plan1))
     order by object_path $$,
  $$ values
     ('00000000-0000-4000-8000-00000000e701/00000000-0000-4000-8000-00000000e7a2.jpg', 'planned'),
     ('00000000-0000-4000-8000-00000000e701/00000000-0000-4000-8000-00000000e7a4.jpg', 'planned'),
     ('00000000-0000-4000-8000-00000000e7f1.pdf', 'planned'),
     ('00000000-0000-4000-8000-00000000e7f2.pdf', 'planned'),
     ('00000000-0000-4000-8000-00000000e7f4.pdf', 'planned'),
     ('logo/00000000-0000-4000-8000-00000000e7b2.png', 'planned') $$,
  'itens do plano: só identificadores técnicos, todos planejados');
select is((select (r ->> 'total_items')::integer from plan1), 6, 'plano informa o total de itens');
select results_eq(
  $$ select object_path from public.admin_storage_cleanup_items((select (r ->> 'run_id')::uuid from plan1), 2, 4) $$,
  $$ values ('00000000-0000-4000-8000-00000000e7f4.pdf'), ('logo/00000000-0000-4000-8000-00000000e7b2.png') $$,
  'itens em páginas, na mesma ordem');
select throws_ok($$ select * from public.admin_storage_cleanup_items(gen_random_uuid(), 1001, 0) $$,
  '22023', 'invalid_pagination', 'página acima de 1000 linhas recusada');
reset role;
select is(
  (select count(*)::integer from app_private.audit_events
   where action = 'storage_cleanup.planned' and actor_id is null and reason is null
     and entity_id = (select (r ->> 'run_id')::uuid from plan1)),
  1, 'simulação auditada, sem ator');
select is(
  (select count(*)::integer from storage.objects where bucket_id in ('animal-photos', 'financial-attachments', 'institution-brand')
     and name like '%e7%'),
  10, 'a simulação não remove nada');
select ok(
  exists (select 1 from app_private.financial_attachment_objects where name = '00000000-0000-4000-8000-00000000e7f1.pdf'),
  'a simulação não reserva nada: o objeto segue visível para o registro');
select ok(
  app_private.storage_orphan_reason('financial-attachments', '00000000-0000-4000-8000-00000000e7f2.pdf',
    now() - interval '7 days', gen_random_uuid()) is null
  and app_private.storage_orphan_reason('financial-attachments', '00000000-0000-4000-8000-00000000e7f2.pdf',
    now() - interval '7 days', null) is null,
  'comprovante cujo registro mudou desde a ordenação fica para outro plano, sem travar a linha');
select is(
  app_private.storage_orphan_reason('financial-attachments', '00000000-0000-4000-8000-00000000e7f2.pdf',
    now() - interval '7 days', '00000000-0000-4000-8000-00000000e7d2'),
  'unlinked_attachment', 'mesmo registro da ordenação: avaliado normalmente');

-- 3. Mudanças entre a simulação e a execução: a reserva revalida cada item --------------------------
-- a4 passa a ser registrada; f4 passa a ser citado por uma pendência aberta.
insert into app_private.animal_photos (animal_id, object_path, mime_type, size_bytes, width, height, created_by)
values ('00000000-0000-4000-8000-00000000e701', '00000000-0000-4000-8000-00000000e701/00000000-0000-4000-8000-00000000e7a4.jpg',
        'image/jpeg', 400, 10, 10, '00000000-0000-4000-8000-0000000009a1');
insert into app_private.approvals (operation_type, payload, submitted_by, request_key, request_fingerprint)
values ('financial_entry', '{"attachment_ids": ["00000000-0000-4000-8000-00000000e7d4"]}',
        '00000000-0000-4000-8000-0000000009b1', gen_random_uuid(), repeat('b', 64));

select pg_temp.act_as('authenticated', '00000000-0000-4000-8000-0000000009a1');
select throws_ok($$ select * from public.admin_storage_cleanup_claim((select (r ->> 'run_id')::uuid from plan1)) $$,
  '42501', null, 'gestor autenticado não executa a limpeza');
reset role;

select pg_temp.act_as('service_role');
select results_eq(
  $$ select x ->> 'object_path' from jsonb_array_elements(
       public.admin_storage_cleanup_claim((select (r ->> 'run_id')::uuid from plan1)) -> 'items') x order by 1 $$,
  $$ values ('00000000-0000-4000-8000-00000000e701/00000000-0000-4000-8000-00000000e7a2.jpg'),
            ('00000000-0000-4000-8000-00000000e7f1.pdf'),
            ('00000000-0000-4000-8000-00000000e7f2.pdf'),
            ('logo/00000000-0000-4000-8000-00000000e7b2.png') $$,
  'execução reserva só o que continua órfão');
select results_eq(
  $$ select object_path, status from public.admin_storage_cleanup_items((select (r ->> 'run_id')::uuid from plan1))
     where status = 'skipped' order by 1 $$,
  $$ values ('00000000-0000-4000-8000-00000000e701/00000000-0000-4000-8000-00000000e7a4.jpg', 'skipped'),
            ('00000000-0000-4000-8000-00000000e7f4.pdf', 'skipped') $$,
  'foto registrada e comprovante citado depois da simulação ficam fora');
reset role;
select is(
  (select changes from app_private.audit_events
   where action = 'storage_cleanup.claimed' and actor_id is null
     and entity_id = (select (r ->> 'run_id')::uuid from plan1)),
  '{"claimed": 4, "skipped": 2}'::jsonb, 'reserva auditada na mesma transação, com as contagens');

-- 4. Caminho reservado não pode mais ser registrado nem vinculado ---------------------------------
select ok(
  not exists (select 1 from app_private.financial_attachment_objects where name = '00000000-0000-4000-8000-00000000e7f1.pdf')
  and not exists (select 1 from app_private.institution_brand_objects where name = 'logo/00000000-0000-4000-8000-00000000e7b2.png')
  and not exists (select 1 from app_private.animal_photo_objects
                  where name = '00000000-0000-4000-8000-00000000e701/00000000-0000-4000-8000-00000000e7a2.jpg'),
  'objetos reservados somem das views de conferência do envio');
select pg_temp.act_as('authenticated', '00000000-0000-4000-8000-0000000009b1');
select throws_ok(
  $$ select public.finance_attachment_register('00000000-0000-4000-8000-00000000e7f1.pdf', 'application/pdf', 10) $$,
  '22023', 'invalid_attachment', 'comprovante reservado não é registrado');
select throws_ok(
  $$ select public.animal_photo_register('00000000-0000-4000-8000-00000000e701',
       '00000000-0000-4000-8000-00000000e701/00000000-0000-4000-8000-00000000e7a2.jpg', 'image/jpeg', 200, 10, 10) $$,
  '22023', 'invalid_photo', 'foto reservada não é registrada');
reset role;
select pg_temp.act_as('authenticated', '00000000-0000-4000-8000-0000000009a1');
select throws_ok(
  $$ select public.institution_logo_set('logo/00000000-0000-4000-8000-00000000e7b2.png', 'image/png', 60) $$,
  '22023', 'invalid_logo', 'logotipo reservado não volta a ser o atual');
reset role;
select throws_ok(
  $$ select app_private.check_financial_preconditions(
       '{"kind": "expense", "effective_on": "2026-01-02", "category_id": "00000000-0000-4000-8000-00000000e7c1",
         "attachment_ids": ["00000000-0000-4000-8000-00000000e7d2"]}'::jsonb,
       '00000000-0000-4000-8000-0000000009b1', null, false) $$,
  '22023', 'invalid_attachment_ids', 'comprovante sem vínculo reservado não é vinculado nem citado (C-08)');
select lives_ok(
  $$ select app_private.check_financial_preconditions(
       '{"kind": "expense", "effective_on": "2026-01-02", "category_id": "00000000-0000-4000-8000-00000000e7c1",
         "attachment_ids": []}'::jsonb,
       '00000000-0000-4000-8000-0000000009b1', null, false) $$,
  'a validação continua aceitando lançamentos sem comprovante reservado');

-- 5. Resultado da remoção: só conta o que saiu do Storage ------------------------------------------
select pg_temp.act_as('service_role');
select is(
  (select status from public.admin_storage_cleanup_report((select (r ->> 'run_id')::uuid from plan1), 'financial-attachments',
    array['00000000-0000-4000-8000-00000000e7f1.pdf'], 'Falha simulada')),
  'failed', 'objeto ainda presente: falha registrada');
select is_empty(
  $$ select 1 from jsonb_array_elements(public.admin_storage_cleanup_claim((select (r ->> 'run_id')::uuid from plan1)) -> 'items') x
     where x ->> 'object_path' = '00000000-0000-4000-8000-00000000e7f1.pdf' $$,
  'item com falha não volta no lote da mesma execução');
select is(public.admin_storage_cleanup_retry((select (r ->> 'run_id')::uuid from plan1)), 1,
  'nova tentativa devolve a falha à reserva');
reset role;
select is(
  (select attempts || ':' || last_error from app_private.storage_cleanup_items
   where object_path = '00000000-0000-4000-8000-00000000e7f1.pdf'),
  '1:Falha simulada', 'tentativa e erro técnico registrados');
-- Simula a remoção que a API do Storage faria (só neste teste, sem arquivo, com a liberação que a
-- própria API usa, restrita à transação).
select set_config('storage.allow_delete_query', 'true', true);
delete from storage.objects where bucket_id = 'financial-attachments' and name = '00000000-0000-4000-8000-00000000e7f1.pdf';
select set_config('storage.allow_delete_query', 'false', true);
select pg_temp.act_as('service_role');
select is(
  (select status from public.admin_storage_cleanup_report((select (r ->> 'run_id')::uuid from plan1), 'financial-attachments',
    array['00000000-0000-4000-8000-00000000e7f1.pdf'])),
  'removed', 'objeto ausente: removido');
select is(
  (select status from public.admin_storage_cleanup_report((select (r ->> 'run_id')::uuid from plan1), 'financial-attachments',
    array['00000000-0000-4000-8000-00000000e7f1.pdf'])),
  'removed', 'novo relato do mesmo item é idempotente');
select throws_ok(
  $$ select * from public.admin_storage_cleanup_report((select (r ->> 'run_id')::uuid from plan1), 'animal-photos',
       array['00000000-0000-4000-8000-00000000e701/00000000-0000-4000-8000-00000000e7a4.jpg']) $$,
  'PT404', 'not_found', 'item fora da reserva não é relatado');

-- 6. Nova tentativa e encerramento --------------------------------------------------------------
select results_eq(
  $$ select x ->> 'object_path' from jsonb_array_elements(
       public.admin_storage_cleanup_claim((select (r ->> 'run_id')::uuid from plan1)) -> 'items') x order by 1 $$,
  $$ values ('00000000-0000-4000-8000-00000000e701/00000000-0000-4000-8000-00000000e7a2.jpg'),
            ('00000000-0000-4000-8000-00000000e7f2.pdf'),
            ('logo/00000000-0000-4000-8000-00000000e7b2.png') $$,
  'repetir a execução devolve só o que falta remover');
select is(
  public.admin_storage_cleanup_finish((select (r ->> 'run_id')::uuid from plan1)) -> 'counts',
  '{"claimed": 3, "removed": 1, "skipped": 2}'::jsonb, 'encerramento com contagens por situação');
select is(
  (public.admin_storage_cleanup_finish((select (r ->> 'run_id')::uuid from plan1)) ->> 'complete')::boolean,
  false, 'plano com itens a remover não é dado como completo');
reset role;
select is(
  (select count(*)::integer from app_private.audit_events
   where action = 'storage_cleanup.executed' and actor_id is null
     and entity_id = (select (r ->> 'run_id')::uuid from plan1)),
  2, 'cada encerramento é auditado');

-- 7. Novo plano não repete o que outro plano reservou nem remove o que já foi removido ---------------
select pg_temp.act_as('service_role');
create temp table plan2 on commit drop as select public.admin_storage_cleanup_plan(168) as r;
select is((select r -> 'groups' from plan2), '[]'::jsonb, 'segundo plano vazio: nada repetido');
-- Plano antigo (mais de 24 h) não reserva itens novos.
reset role;
insert into storage.objects (bucket_id, name, created_at, metadata) values
  ('financial-attachments', '00000000-0000-4000-8000-00000000e7f5.pdf', now() - interval '10 days', '{"size": 5, "mimetype": "application/pdf"}');
select pg_temp.act_as('service_role');
create temp table plan3 on commit drop as select public.admin_storage_cleanup_plan(24) as r;
reset role;
update app_private.storage_cleanup_runs set planned_at = now() - interval '25 hours'
where id = (select (r ->> 'run_id')::uuid from plan3);
select pg_temp.act_as('service_role');
select is_empty(
  $$ select 1 from jsonb_array_elements(public.admin_storage_cleanup_claim((select (r ->> 'run_id')::uuid from plan3)) -> 'items') $$,
  'plano com mais de 24 h não reserva itens');
reset role;
select is(
  (select changes from app_private.audit_events
   where action = 'storage_cleanup.claimed' and entity_id = (select (r ->> 'run_id')::uuid from plan3)),
  '{"claimed": 0, "skipped": 1}'::jsonb, 'descarte do plano vencido também é auditado');
select pg_temp.act_as('service_role');
select is(
  (select status from public.admin_storage_cleanup_items((select (r ->> 'run_id')::uuid from plan3))),
  'skipped', 'item do plano vencido fica de fora');
select throws_ok($$ select * from public.admin_storage_cleanup_claim(gen_random_uuid()) $$, 'PT404', 'not_found',
  'plano inexistente recusado');
reset role;

-- 7b. Plano vencido com reservas: nada novo é reservado; o já reservado segue bloqueado e removível.
reset role;
update app_private.storage_cleanup_runs set planned_at = now() - interval '25 hours'
where id = (select (r ->> 'run_id')::uuid from plan1);
select set_config('storage.allow_delete_query', 'true', true);
delete from storage.objects where bucket_id = 'animal-photos'
  and name = '00000000-0000-4000-8000-00000000e701/00000000-0000-4000-8000-00000000e7a2.jpg';
select set_config('storage.allow_delete_query', 'false', true);
select pg_temp.act_as('service_role');
select results_eq(
  $$ select x ->> 'object_path' from jsonb_array_elements(
       public.admin_storage_cleanup_claim((select (r ->> 'run_id')::uuid from plan1)) -> 'items') x order by 1 $$,
  $$ values ('00000000-0000-4000-8000-00000000e701/00000000-0000-4000-8000-00000000e7a2.jpg'),
            ('00000000-0000-4000-8000-00000000e7f2.pdf'),
            ('logo/00000000-0000-4000-8000-00000000e7b2.png') $$,
  'plano vencido: reservas anteriores continuam na lista, nunca liberadas');
select is(
  (select status from public.admin_storage_cleanup_report((select (r ->> 'run_id')::uuid from plan1), 'animal-photos',
    array['00000000-0000-4000-8000-00000000e701/00000000-0000-4000-8000-00000000e7a2.jpg'])),
  'removed', 'plano vencido: remoção de item já reservado é confirmada');
create temp table plan4 on commit drop as select public.admin_storage_cleanup_plan(168) as r;
select results_eq(
  $$ select object_path from public.admin_storage_cleanup_items((select (r ->> 'run_id')::uuid from plan4)) order by 1 $$,
  $$ values ('00000000-0000-4000-8000-00000000e7f5.pdf') $$,
  'novo plano traz o item que o plano vencido deixou de fora, e não os ainda reservados');
reset role;
select ok(
  not exists (select 1 from app_private.financial_attachment_objects where name = '00000000-0000-4000-8000-00000000e7f2.pdf'),
  'reserva de plano vencido continua bloqueada para o registro');
-- Reserva com referência (o que a reserva deveria impedir; aqui inserida diretamente): o arquivo é
-- preservado, não vai à remoção nem volta pela nova tentativa, e continua bloqueado.
insert into app_private.approvals (operation_type, payload, submitted_by, request_key, request_fingerprint)
values ('financial_entry', '{"attachment_ids": ["00000000-0000-4000-8000-00000000e7d2"]}',
        '00000000-0000-4000-8000-0000000009b1', gen_random_uuid(), repeat('c', 64));
select pg_temp.act_as('service_role');
select results_eq(
  $$ select x ->> 'object_path' from jsonb_array_elements(
       public.admin_storage_cleanup_claim((select (r ->> 'run_id')::uuid from plan1)) -> 'items') x order by 1 $$,
  $$ values ('logo/00000000-0000-4000-8000-00000000e7b2.png') $$,
  'plano vencido: reserva sem vínculo segue para remoção; com vínculo encontrado, não');
select is(public.admin_storage_cleanup_retry((select (r ->> 'run_id')::uuid from plan1)), 1,
  'nova tentativa devolve o item preservado à reserva...');
select is_empty(
  $$ select 1 from jsonb_array_elements(public.admin_storage_cleanup_claim((select (r ->> 'run_id')::uuid from plan1)) -> 'items') x
     where x ->> 'object_path' = '00000000-0000-4000-8000-00000000e7f2.pdf' $$,
  '...mas a conferência o preserva de novo');
reset role;
select is(
  (select status || ':' || last_error from app_private.storage_cleanup_items
   where run_id = (select (r ->> 'run_id')::uuid from plan1) and object_path = '00000000-0000-4000-8000-00000000e7f2.pdf'),
  'failed:reference_found', 'item preservado registrado como falha por referência');
select ok(
  exists (select 1 from storage.objects where bucket_id = 'financial-attachments'
            and name = '00000000-0000-4000-8000-00000000e7f2.pdf')
  and app_private.storage_path_claimed('financial-attachments', '00000000-0000-4000-8000-00000000e7f2.pdf'),
  'arquivo preservado e ainda bloqueado');
select ok(
  exists (select 1 from app_private.audit_events
          where action = 'storage_cleanup.claimed' and entity_id = (select (r ->> 'run_id')::uuid from plan1)
            and changes ->> 'preserved' = '1'),
  'preservação auditada');

-- 8. Registro preservado ---------------------------------------------------------------------------
select throws_ok($$ delete from app_private.storage_cleanup_items $$, '42501', 'append_only',
  'itens da limpeza não são apagados');
select throws_ok($$ delete from app_private.storage_cleanup_runs $$, '42501', 'append_only',
  'planos da limpeza não são apagados');
select throws_ok(
  $$ insert into app_private.storage_cleanup_items (run_id, bucket_id, object_path, reason, object_created_at, status)
     values ((select (r ->> 'run_id')::uuid from plan2), 'financial-attachments', '00000000-0000-4000-8000-00000000e7f1.pdf',
             'no_reference', now(), 'claimed') $$,
  '23505', null, 'um caminho removido por um plano não pode ser reservado por outro');

select * from finish();
rollback;
