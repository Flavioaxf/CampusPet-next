-- pgTAP: B-34, doação monetária sem categoria (decisão do responsável em 13/12/2026; 02 RF-10; 03 RN-10).
-- Estrutura (restrições e histórico preservado), validação, efetivação direta e por aprovação,
-- pendência antiga com categoria, lista de lançamentos sem perda de linhas e totais coerentes entre
-- relatório por categoria e resumo financeiro. Dados fictícios em 2020, fora das sementes.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(30);

create function pg_temp.act_as(p_role text, p_sub uuid default null) returns void language plpgsql as $$
begin
  execute format('set local role %I', p_role);
  perform set_config('request.jwt.claims',
    jsonb_strip_nulls(jsonb_build_object('role', p_role, 'sub', p_sub))::text, true);
end;
$$;
grant execute on function pg_temp.act_as(text, uuid) to anon, authenticated, service_role;

insert into auth.users (id, instance_id, aud, role, email, created_at, updated_at, last_sign_in_at) values
  ('00000000-0000-4000-8000-000000034a01', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b34m@exemplo.test', now(), now(), now()),
  ('00000000-0000-4000-8000-000000034a02', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b34v@exemplo.test', now(), now(), now());
insert into app_private.profiles (id, display_name, role, active) values
  ('00000000-0000-4000-8000-000000034a01', 'Gestora B34', 'manager', true),
  ('00000000-0000-4000-8000-000000034a02', 'Voluntário B34', 'volunteer', true);
insert into app_private.financial_categories (id, kind, name, created_by, updated_by) values
  ('00000000-0000-4000-8000-000000034c01', 'donation', 'Ração B34', '00000000-0000-4000-8000-000000034a01', '00000000-0000-4000-8000-000000034a01'),
  ('00000000-0000-4000-8000-000000034c02', 'expense', 'Veterinário B34', '00000000-0000-4000-8000-000000034a01', '00000000-0000-4000-8000-000000034a01'),
  ('00000000-0000-4000-8000-000000034c03', 'donation', 'Campanha legada B34', '00000000-0000-4000-8000-000000034a01', '00000000-0000-4000-8000-000000034a01');

-- 1. Estrutura -----------------------------------------------------------------------------------
select col_is_null('app_private', 'financial_entries', 'category_id', 'categoria do lançamento pode ser nula');
select is(
  (select convalidated from pg_constraint where conname = 'financial_entries_category_required'),
  true, 'categoria obrigatória em doação material e despesa, validada em todas as linhas');
select is(
  (select convalidated from pg_constraint where conname = 'financial_entries_monetary_without_category'),
  false, 'proibição de categoria em doação monetária vale para linhas novas (NOT VALID preserva o histórico)');

-- 2. Validação do payload ---------------------------------------------------------------------------
select is(
  app_private.validate_financial_payload(
    '{"kind":"monetary_donation","effective_on":"2020-05-04","description":"Doação fictícia",
      "amount":"10","method":"pix"}'::jsonb) -> 'category_id',
  'null'::jsonb, 'doação monetária sem categoria é aceita e normalizada com categoria nula');
select is(
  app_private.validate_financial_payload(
    '{"kind":"monetary_donation","category_id":null,"effective_on":"2020-05-04","description":"Doação fictícia",
      "amount":"10","method":"pix"}'::jsonb) -> 'category_id',
  'null'::jsonb, 'categoria nula explícita também é aceita na doação monetária');
select throws_ok(
  $$ select app_private.validate_financial_payload(
       '{"kind":"monetary_donation","category_id":"00000000-0000-4000-8000-000000034c01","effective_on":"2020-05-04",
         "description":"Doação fictícia","amount":"10","method":"pix"}'::jsonb) $$,
  '22023', 'invalid_category', 'doação monetária com categoria é recusada');
select throws_ok(
  $$ select app_private.validate_financial_payload(
       '{"kind":"expense","effective_on":"2020-05-04","description":"Consulta","amount":"10","method":"pix"}'::jsonb) $$,
  '22023', 'invalid_category', 'despesa sem categoria é recusada');
select throws_ok(
  $$ select app_private.validate_financial_payload(
       '{"kind":"material_donation","effective_on":"2020-05-04","description":"Ração"}'::jsonb) $$,
  '22023', 'invalid_category', 'doação material sem categoria é recusada');

-- 3. Integridade da tabela (inclusive DML administrativo) ---------------------------------------------
select throws_ok(
  $$ insert into app_private.financial_entries (kind, category_id, effective_on, description, amount, method, created_by, confirmed_by)
     values ('monetary_donation', '00000000-0000-4000-8000-000000034c01', '2020-05-04', 'X', 1, 'pix',
             '00000000-0000-4000-8000-000000034a01', '00000000-0000-4000-8000-000000034a01') $$,
  '23514', null, 'tabela recusa nova doação monetária com categoria');
select throws_ok(
  $$ insert into app_private.financial_entries (kind, effective_on, description, created_by, confirmed_by)
     values ('material_donation', '2020-05-04', 'X',
             '00000000-0000-4000-8000-000000034a01', '00000000-0000-4000-8000-000000034a01') $$,
  '23514', null, 'tabela recusa doação material sem categoria');
select throws_ok(
  $$ insert into app_private.financial_entries (kind, effective_on, description, amount, method, created_by, confirmed_by)
     values ('expense', '2020-05-04', 'X', 1, 'pix',
             '00000000-0000-4000-8000-000000034a01', '00000000-0000-4000-8000-000000034a01') $$,
  '23514', null, 'tabela recusa despesa sem categoria');
select throws_ok(
  $$ insert into app_private.financial_entries (kind, category_id, effective_on, description, created_by, confirmed_by)
     values ('material_donation', '00000000-0000-4000-8000-000000034c02', '2020-05-04', 'X',
             '00000000-0000-4000-8000-000000034a01', '00000000-0000-4000-8000-000000034a01') $$,
  '23514', 'invalid_category', 'doação material com categoria de despesa é recusada');

-- Lançamento antigo: doação monetária confirmada com categoria antes da B-34 (simulado retirando a
-- restrição NOT VALID e desligando o gatilho de compatibilidade só nesta inserção, como estava o
-- banco antes da migração; os dois voltam em seguida).
alter table app_private.financial_entries drop constraint financial_entries_monetary_without_category;
alter table app_private.financial_entries disable trigger financial_entries_check_category;
insert into app_private.financial_entries (id, kind, category_id, effective_on, description, amount, method, created_by, confirmed_by)
values ('00000000-0000-4000-8000-000000034e01', 'monetary_donation', '00000000-0000-4000-8000-000000034c03',
        '2020-05-02', 'Doação antiga fictícia', 30.10, 'cash',
        '00000000-0000-4000-8000-000000034a01', '00000000-0000-4000-8000-000000034a01');
alter table app_private.financial_entries enable trigger financial_entries_check_category;
alter table app_private.financial_entries
  add constraint financial_entries_monetary_without_category
  check (kind <> 'monetary_donation' or category_id is null) not valid;
select is(
  (select category_id from app_private.financial_entries where id = '00000000-0000-4000-8000-000000034e01'),
  '00000000-0000-4000-8000-000000034c03'::uuid, 'doação monetária antiga conserva a categoria registrada');

-- Pendência antiga: doação monetária enviada com categoria antes da B-34 (payload já normalizado).
insert into app_private.approvals (id, operation_type, payload, submitted_by, request_key, request_fingerprint)
values ('00000000-0000-4000-8000-000000034b01', 'financial_entry',
  '{"kind":"monetary_donation","category_id":"00000000-0000-4000-8000-000000034c03","effective_on":"2020-05-03",
    "description":"Pendência antiga fictícia","amount":"7.00","method":"pix","material_quantity":null,
    "material_unit":null,"estimated_value":null,"donor_name":null,"animal_id":null,"attachment_ids":[]}',
  '00000000-0000-4000-8000-000000034a02', gen_random_uuid(), repeat('b', 64));

-- 4. Gestor registra diretamente --------------------------------------------------------------------
select pg_temp.act_as('authenticated', '00000000-0000-4000-8000-000000034a01');
select throws_ok(
  $$ select public.finance_entry_create(
       '{"kind":"monetary_donation","category_id":"00000000-0000-4000-8000-000000034c01","effective_on":"2020-05-04",
         "description":"Doação fictícia","amount":"5.00","method":"pix"}'::jsonb, gen_random_uuid()) $$,
  '22023', 'invalid_category', 'gestor não registra doação monetária com categoria');
select lives_ok(
  $$ select public.finance_entry_create(
       '{"kind":"monetary_donation","effective_on":"2020-05-04","description":"Doação direta fictícia",
         "amount":"100.00","method":"pix"}'::jsonb, '00000000-0000-4000-8000-000000034d01') $$,
  'gestor registra doação monetária sem categoria');
select lives_ok(
  $$ select public.finance_entry_create(
       '{"kind":"expense","category_id":"00000000-0000-4000-8000-000000034c02","effective_on":"2020-05-05",
         "description":"Consulta fictícia","amount":"40.00","method":"pix"}'::jsonb, gen_random_uuid()) $$,
  'despesa continua com categoria');
select lives_ok(
  $$ select public.finance_entry_create(
       '{"kind":"material_donation","category_id":"00000000-0000-4000-8000-000000034c01","effective_on":"2020-05-05",
         "description":"Ração fictícia","material_quantity":"2","material_unit":"sacos"}'::jsonb, gen_random_uuid()) $$,
  'doação material continua com categoria');
reset role;
select is(
  (select count(*)::integer from app_private.financial_entries
   where kind = 'monetary_donation' and description = 'Doação direta fictícia' and category_id is null),
  1, 'doação direta gravada sem categoria');

-- 5. Voluntário propõe; gestor aprova -----------------------------------------------------------------
select pg_temp.act_as('authenticated', '00000000-0000-4000-8000-000000034a02');
select throws_ok(
  $$ select public.approval_submit('financial_entry', null,
       '{"kind":"monetary_donation","category_id":"00000000-0000-4000-8000-000000034c01","effective_on":"2020-05-06",
         "description":"Proposta fictícia","amount":"50.25","method":"cash"}'::jsonb, gen_random_uuid()) $$,
  '22023', 'invalid_category', 'voluntário não propõe doação monetária com categoria');
create temporary table b34_ids (name text primary key, id uuid) on commit drop;
grant all on b34_ids to authenticated;
insert into b34_ids select 'proposta', public.approval_submit('financial_entry', null,
  '{"kind":"monetary_donation","effective_on":"2020-05-06","description":"Proposta fictícia",
    "amount":"50.25","method":"cash"}'::jsonb, gen_random_uuid());
reset role;
select is(
  (select payload -> 'category_id' from app_private.approvals where id = (select id from b34_ids where name = 'proposta')),
  'null'::jsonb, 'pendência nova guardada sem categoria');
select pg_temp.act_as('authenticated', '00000000-0000-4000-8000-000000034a01');
select lives_ok(
  $$ select public.approval_decide((select id from b34_ids where name = 'proposta'), true) $$,
  'gestor aprova a doação monetária proposta sem categoria');

-- 6. Pendência antiga com categoria: recusada na decisão, rejeitada sem ser apagada --------------------
select throws_ok(
  $$ select public.approval_decide('00000000-0000-4000-8000-000000034b01', true) $$,
  '22023', 'invalid_category', 'pendência antiga de doação monetária com categoria não é aprovada');
select lives_ok(
  $$ select public.approval_decide('00000000-0000-4000-8000-000000034b01', false, 'Reenviar sem categoria (B-34).') $$,
  'gestor rejeita a pendência antiga com justificativa');
reset role;
select results_eq(
  $$ select status, (select count(*)::integer from app_private.financial_entries where source_approval_id = a.id)
     from app_private.approvals a where id = '00000000-0000-4000-8000-000000034b01' $$,
  $$ values ('rejected'::text, 0) $$,
  'pendência antiga encerrada como rejeitada, preservada e sem lançamento');
select results_eq(
  $$ select e.category_id, e.created_by, e.confirmed_by from app_private.financial_entries e
     join app_private.approvals a on a.id = e.source_approval_id
     where a.id = (select id from b34_ids where name = 'proposta') $$,
  $$ values (null::uuid, '00000000-0000-4000-8000-000000034a02'::uuid, '00000000-0000-4000-8000-000000034a01'::uuid) $$,
  'lançamento aprovado sem categoria, com autor original e gestor confirmador');

-- 7. Consultas: nenhuma linha some e os totais coincidem ----------------------------------------------
select pg_temp.act_as('authenticated', '00000000-0000-4000-8000-000000034a01');
select results_eq(
  $$ select kind, category_name, amount from public.finance_entry_list('2020-05-01', '2020-05-31', 'monetary_donation')
     order by effective_on $$,
  $$ values ('monetary_donation'::text, 'Campanha legada B34'::text, '30.10'::text),
            ('monetary_donation', null, '100.00'),
            ('monetary_donation', null, '50.25') $$,
  'lista mostra as doações monetárias sem categoria e a antiga com a sua');
select is(
  (select total_count from public.finance_entry_list('2020-05-01', '2020-05-31') limit 1),
  5::bigint, 'lista conta todos os lançamentos do período');
select results_eq(
  $$ select kind, category_name, entries, gross, net from public.report_finance_categories('2020-05-01', '2020-05-31') $$,
  $$ values ('monetary_donation'::text, null::text, 3, '180.35'::text, '180.35'::text),
            ('expense', 'Veterinário B34', 1, '40.00', '40.00') $$,
  'relatório por categoria: doações monetárias numa linha única, inclusive a antiga');
select is(
  (select income from public.finance_summary('2020-05-01', '2020-05-31')),
  '180.35', 'entradas do resumo iguais à linha de doações monetárias do relatório');
reset role;
select pg_temp.act_as('authenticated', '00000000-0000-4000-8000-000000034a02');
select results_eq(
  $$ select kind, category_name, amount from public.finance_entry_list('2020-05-01', '2020-05-31') $$,
  $$ values ('monetary_donation'::text, null::text, '50.25'::text) $$,
  'voluntário vê o próprio lançamento sem categoria');
reset role;

select * from finish();
rollback;
