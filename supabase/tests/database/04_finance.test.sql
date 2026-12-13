-- pgTAP: invariantes e superfície da E4 (gestão financeira). Fluxos por papel com token real,
-- concorrência, totais e comprovantes ficam em tests/integration/finance.test.ts (sem duplicação).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(30);

insert into auth.users (id, instance_id, aud, role, email, created_at, updated_at, last_sign_in_at) values
  ('00000000-0000-4000-8000-0000000004f1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'e4m@exemplo.test', now(), now(), now());
insert into app_private.profiles (id, display_name, role, active)
values ('00000000-0000-4000-8000-0000000004f1', 'Gestor E4', 'manager', true);

-- 1. Superfície ---------------------------------------------------------------------------------
select ok(
  (select bool_and(relrowsecurity) from pg_class
   where oid in ('app_private.financial_categories'::regclass, 'app_private.financial_entries'::regclass,
                 'app_private.financial_reversals'::regclass, 'app_private.financial_attachments'::regclass)),
  'RLS em todas as tabelas financeiras');
select ok(
  not has_table_privilege('authenticated', 'app_private.financial_entries', 'select,insert,update,delete')
  and not has_table_privilege('anon', 'app_private.financial_entries', 'select,insert,update,delete')
  and not has_table_privilege('authenticated', 'app_private.financial_reversals', 'select,insert,update,delete')
  and not has_table_privilege('authenticated', 'app_private.financial_categories', 'select,insert,update,delete')
  and not has_table_privilege('authenticated', 'app_private.financial_attachments', 'select,insert,update,delete')
  and not has_table_privilege('service_role', 'app_private.financial_entries', 'select,insert,update,delete'),
  'papéis da API sem DML direto nas tabelas financeiras');
select ok(
  not has_table_privilege('app_api_owner', 'app_private.financial_entries', 'update,delete')
  and not has_table_privilege('app_api_owner', 'app_private.financial_reversals', 'update,delete')
  and not has_table_privilege('app_api_owner', 'app_private.financial_categories', 'delete')
  and not has_table_privilege('app_api_owner', 'app_private.financial_attachments', 'delete'),
  'nem o dono das RPCs altera ou exclui fatos financeiros');
select ok(
  not has_table_privilege('authenticated', 'app_private.financial_attachment_objects', 'select')
  and not has_table_privilege('anon', 'app_private.financial_attachment_objects', 'select'),
  'visão de objetos do bucket financeiro inacessível aos clientes');
select ok(
  has_function_privilege('authenticated', 'public.finance_entry_create(jsonb, uuid)', 'execute')
  and has_function_privilege('authenticated', 'public.finance_entry_reverse(uuid, date, text, uuid)', 'execute')
  and has_function_privilege('authenticated', 'public.finance_summary(date, date)', 'execute')
  and not has_function_privilege('anon', 'public.finance_entry_create(jsonb, uuid)', 'execute')
  and not has_function_privilege('anon', 'public.finance_entry_list(date, date, text, uuid, integer, integer)', 'execute')
  and not has_function_privilege('anon', 'public.finance_attachment_access(uuid)', 'execute'),
  'RPCs financeiras executáveis só por authenticated');
select is_empty(
  $$ select p.proname from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
     where p.pronamespace = 'public'::regnamespace and a.grantee = 0 and p.proname like 'finance\_%' $$,
  'PUBLIC não executa nenhuma RPC financeira');
select ok(
  not has_function_privilege('authenticated', 'app_private.apply_financial_entry(jsonb, uuid, uuid, uuid)', 'execute')
  and not has_function_privilege('authenticated', 'app_private.validate_financial_payload(jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'app_private.check_financial_preconditions(jsonb, uuid, uuid, boolean)', 'execute')
  and not has_function_privilege('anon', 'app_private.apply_financial_entry(jsonb, uuid, uuid, uuid)', 'execute'),
  'efetivação e validação internas não executáveis pelos clientes');
select is(
  (select count(*)::integer from pg_proc p where p.pronamespace in ('public'::regnamespace, 'app_private'::regnamespace)
     and (p.proname like 'finance\_%' or p.proname like '%financial%')
     and p.proowner <> 'app_api_owner'::regrole),
  0, 'funções financeiras pertencem a app_api_owner');
select results_eq(
  $$ select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'financial-attachments' $$,
  $$ values (false, 10485760::bigint, array['image/jpeg', 'image/png', 'application/pdf']) $$,
  'bucket de comprovantes privado, 10 MB, JPEG/PNG/PDF');
select is_empty(
  $$ select policyname from pg_policies where schemaname = 'storage' and tablename = 'objects'
       and (qual ilike '%financial-attachments%' or with_check ilike '%financial-attachments%') $$,
  'nenhuma política de Storage para clientes no bucket de comprovantes');
select ok(
  (select pg_get_indexdef('app_private.approvals_one_pending_per_type'::regclass) like '%death%'
      and pg_get_indexdef('app_private.approvals_one_pending_per_type'::regclass) not like '%financial%'),
  'vaga única de pendência restrita às operações de estado do animal');

-- 2. Validação de conteúdo -------------------------------------------------------------------
select is(
  app_private.validate_financial_payload(
    '{"kind":"expense","category_id":"00000000-0000-4000-8000-0000000004c1","effective_on":"2026-01-10",
      "description":"Ração","amount":"10.5","method":"pix"}'::jsonb) ->> 'amount',
  '10.50', 'valor canônico com duas casas');
select throws_ok(
  $$ select app_private.validate_financial_payload(
       '{"kind":"expense","category_id":"00000000-0000-4000-8000-0000000004c1","effective_on":"2026-01-10",
         "description":"Ração","amount":10.5,"method":"pix"}'::jsonb) $$,
  '22023', 'invalid_amount', 'valor como número JSON é recusado (sem ponto flutuante)');
select throws_ok(
  $$ select app_private.validate_financial_payload(
       '{"kind":"expense","category_id":"00000000-0000-4000-8000-0000000004c1","effective_on":"2026-01-10",
         "description":"Ração","amount":"10.505","method":"pix"}'::jsonb) $$,
  '22023', 'invalid_amount', 'mais de duas casas decimais é recusado');
select throws_ok(
  $$ select app_private.validate_financial_payload(
       '{"kind":"expense","category_id":"00000000-0000-4000-8000-0000000004c1","effective_on":"2999-01-01",
         "description":"Ração","amount":"1.00","method":"pix"}'::jsonb) $$,
  '22023', 'invalid_effective_on', 'data futura recusada');
select throws_ok(
  $$ select app_private.validate_financial_payload(
       '{"kind":"expense","category_id":"00000000-0000-4000-8000-0000000004c1","effective_on":"2026-01-10",
         "description":"Ração","amount":"1.00","method":"pix","attachment_ids":["00000000-0000-4000-8000-0000000004a1","00000000-0000-4000-8000-0000000004a1"]}'::jsonb) $$,
  '22023', 'invalid_attachment_ids', 'comprovante repetido recusado');

-- Fixtures: categorias, lançamento e estorno inseridos como superusuário (sem RPC).
insert into app_private.financial_categories (id, kind, name, created_by, updated_by) values
  ('00000000-0000-4000-8000-0000000004c1', 'expense', 'Veterinário', '00000000-0000-4000-8000-0000000004f1', '00000000-0000-4000-8000-0000000004f1'),
  ('00000000-0000-4000-8000-0000000004c2', 'donation', 'Campanhas', '00000000-0000-4000-8000-0000000004f1', '00000000-0000-4000-8000-0000000004f1');
insert into app_private.financial_entries (id, kind, category_id, effective_on, description, amount, method, created_by, confirmed_by)
values ('00000000-0000-4000-8000-0000000004e1', 'expense', '00000000-0000-4000-8000-0000000004c1', '2026-03-10',
        'Consulta fictícia', 150.00, 'pix', '00000000-0000-4000-8000-0000000004f1', '00000000-0000-4000-8000-0000000004f1');

insert into app_private.animals (id, name, species, created_by, updated_by)
values ('00000000-0000-4000-8000-0000000004b1', 'Animal E4', 'cat', '00000000-0000-4000-8000-0000000004f1', '00000000-0000-4000-8000-0000000004f1');

-- 3. Integridade das tabelas -----------------------------------------------------------------
select throws_ok(
  $$ insert into app_private.financial_categories (kind, name, created_by, updated_by)
     values ('expense', 'veterinário', '00000000-0000-4000-8000-0000000004f1', '00000000-0000-4000-8000-0000000004f1') $$,
  '23505', null, 'nome de categoria único por tipo, sem diferenciar caixa');
select throws_ok(
  $$ update app_private.financial_categories set kind = 'donation' where id = '00000000-0000-4000-8000-0000000004c1' $$,
  '42501', null, 'tipo da categoria imutável');
select throws_ok(
  $$ delete from app_private.financial_categories where id = '00000000-0000-4000-8000-0000000004c2' $$,
  '42501', null, 'categoria nunca é excluída');
select throws_ok(
  $$ insert into app_private.financial_entries (kind, category_id, effective_on, description, amount, method, created_by, confirmed_by)
     values ('monetary_donation', '00000000-0000-4000-8000-0000000004c1', '2026-03-10', 'X', 1, 'pix',
             '00000000-0000-4000-8000-0000000004f1', '00000000-0000-4000-8000-0000000004f1') $$,
  '23514', null, 'doação em dinheiro não aceita categoria (B-34), nem de despesa');
select throws_ok(
  $$ insert into app_private.financial_entries (kind, category_id, effective_on, description, amount, method, created_by, confirmed_by)
     values ('expense', '00000000-0000-4000-8000-0000000004c1', '2026-03-10', 'X', 0, 'pix',
             '00000000-0000-4000-8000-0000000004f1', '00000000-0000-4000-8000-0000000004f1') $$,
  '23514', null, 'valor monetário positivo obrigatório');
select throws_ok(
  $$ insert into app_private.financial_entries (kind, category_id, effective_on, description, amount, method, estimated_value, created_by, confirmed_by)
     values ('expense', '00000000-0000-4000-8000-0000000004c1', '2026-03-10', 'X', 1, 'pix', 5,
             '00000000-0000-4000-8000-0000000004f1', '00000000-0000-4000-8000-0000000004f1') $$,
  '23514', null, 'valor estimado só em doação material (fora do caixa)');
select throws_ok(
  $$ update app_private.financial_entries set amount = 1 where id = '00000000-0000-4000-8000-0000000004e1' $$,
  '42501', null, 'lançamento confirmado imutável');
select throws_ok(
  $$ delete from app_private.financial_entries where id = '00000000-0000-4000-8000-0000000004e1' $$,
  '42501', null, 'lançamento confirmado nunca é excluído');
select throws_ok(
  $$ insert into app_private.financial_reversals (entry_id, effective_on, reason, created_by)
     values ('00000000-0000-4000-8000-0000000004e1', '2026-03-09', 'Antes', '00000000-0000-4000-8000-0000000004f1') $$,
  '23514', null, 'estorno não antecede o lançamento');
insert into app_private.financial_reversals (entry_id, effective_on, reason, created_by)
values ('00000000-0000-4000-8000-0000000004e1', '2026-03-12', 'Duplicidade', '00000000-0000-4000-8000-0000000004f1');
select throws_ok(
  $$ insert into app_private.financial_reversals (entry_id, effective_on, reason, created_by)
     values ('00000000-0000-4000-8000-0000000004e1', '2026-03-13', 'De novo', '00000000-0000-4000-8000-0000000004f1') $$,
  '23505', null, 'um único estorno por lançamento');
select throws_ok(
  $$ update app_private.financial_reversals set reason = 'Outro' where entry_id = '00000000-0000-4000-8000-0000000004e1' $$,
  '42501', null, 'estorno imutável');

insert into app_private.financial_attachments (id, object_path, mime_type, size_bytes, uploaded_by, entry_id, linked_at)
values ('00000000-0000-4000-8000-0000000004a1', '00000000-0000-4000-8000-0000000004a1.pdf', 'application/pdf', 100,
        '00000000-0000-4000-8000-0000000004f1', '00000000-0000-4000-8000-0000000004e1', now());
select throws_ok(
  $$ update app_private.financial_attachments set entry_id = null, linked_at = null
     where id = '00000000-0000-4000-8000-0000000004a1' $$,
  '42501', null, 'comprovante vinculado não é desvinculado nem trocado');
select throws_ok(
  $$ insert into app_private.financial_attachments (object_path, mime_type, size_bytes, uploaded_by)
     values ('../outro.pdf', 'application/pdf', 100, '00000000-0000-4000-8000-0000000004f1') $$,
  '23514', null, 'caminho do objeto restrito a <uuid>.<ext>');
select throws_ok(
  $$ insert into app_private.approvals (operation_type, animal_id, payload, submitted_by, request_key, request_fingerprint)
     values ('financial_entry', '00000000-0000-4000-8000-0000000004b1', '{}', '00000000-0000-4000-8000-0000000004f1',
             gen_random_uuid(), repeat('a', 64)) $$,
  '23514', null, 'pendência financeira não ocupa a coluna de animal');

select * from finish();
rollback;
