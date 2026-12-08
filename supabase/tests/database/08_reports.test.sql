-- pgTAP: relatórios internos (E6, RF-15, RN-12, RN-16). Superfície, acesso exclusivo do gestor,
-- validação de filtros, ausência de dados pessoais e coincidência com `finance_summary` e com o
-- painel no mesmo recorte. Os dados fictícios ficam em 2021, fora das sementes de demonstração; as
-- contagens de animais (situação atual) são comparadas como diferença em relação ao estado anterior.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(47);

create function pg_temp.act_as(p_role text, p_sub uuid default null) returns void language plpgsql as $$
begin
  execute format('set local role %I', p_role);
  perform set_config('request.jwt.claims',
    jsonb_strip_nulls(jsonb_build_object('role', p_role, 'sub', p_sub))::text, true);
end;
$$;
grant execute on function pg_temp.act_as(text, uuid) to anon, authenticated, service_role;

insert into auth.users (id, instance_id, aud, role, email, created_at, updated_at, last_sign_in_at) values
  ('00000000-0000-4000-8000-0000000008a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'r6m@exemplo.test', now(), now(), now()),
  ('00000000-0000-4000-8000-0000000008a2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'r6v@exemplo.test', now(), now(), now()),
  ('00000000-0000-4000-8000-0000000008a3', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'r6x@exemplo.test', now(), now(), now());
insert into app_private.profiles (id, display_name, role, active) values
  ('00000000-0000-4000-8000-0000000008a1', 'Gestora Relatórios', 'manager', true),
  ('00000000-0000-4000-8000-0000000008a2', 'Voluntário Relatórios', 'volunteer', true),
  ('00000000-0000-4000-8000-0000000008a3', 'Gestor Inativo Relatórios', 'manager', false);

-- 1. Superfície ---------------------------------------------------------------------------------
select ok(
  has_function_privilege('authenticated', 'public.report_animals(text, boolean)', 'execute')
  and has_function_privilege('authenticated', 'public.report_adoptions(date, date, text, text)', 'execute')
  and has_function_privilege('authenticated', 'public.report_finance_categories(date, date, text)', 'execute')
  and has_function_privilege('authenticated', 'public.report_animal_expenses(date, date, text)', 'execute')
  and has_function_privilege('authenticated', 'public.report_material_donations(date, date)', 'execute'),
  'relatórios executáveis por authenticated (a autorização do gestor é interna)');
select is_empty(
  $$ select p.proname from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
     where p.pronamespace = 'public'::regnamespace and p.proname like 'report\_%'
       and (a.grantee = 0 or a.grantee in ('anon'::regrole, 'service_role'::regrole)) $$,
  'PUBLIC, anon e service_role não executam os relatórios');
select is(
  (select count(*)::integer from pg_proc p where p.pronamespace = 'public'::regnamespace
     and p.proname like 'report\_%' and (p.proowner <> 'app_api_owner'::regrole or not p.prosecdef)),
  0, 'relatórios são security definer de app_api_owner');
select ok(
  not has_function_privilege('authenticated', 'app_private.report_money_facts(date, date)', 'execute')
  and not has_function_privilege('authenticated', 'app_private.report_period(date, date)', 'execute')
  and not has_function_privilege('authenticated', 'app_private.report_check_rows(bigint)', 'execute'),
  'auxiliares privados não são executáveis pela API');

-- 2. Acesso ---------------------------------------------------------------------------------------
select pg_temp.act_as('anon');
select throws_ok($$ select * from public.report_animals() $$, '42501', null, 'anônimo não acessa relatórios');
reset role;
select pg_temp.act_as('authenticated', '00000000-0000-4000-8000-0000000008a2');
select throws_ok($$ select * from public.report_animals() $$,
  '42501', 'not_authorized', 'voluntário não lê animais por situação');
select throws_ok($$ select * from public.report_adoptions('2021-11-01', '2021-11-30') $$,
  '42501', 'not_authorized', 'voluntário não lê adoções');
select throws_ok($$ select * from public.report_finance_categories('2021-11-01', '2021-11-30') $$,
  '42501', 'not_authorized', 'voluntário não lê receitas e despesas');
select throws_ok($$ select * from public.report_animal_expenses('2021-11-01', '2021-11-30') $$,
  '42501', 'not_authorized', 'voluntário não lê despesas por animal');
select throws_ok($$ select * from public.report_material_donations('2021-11-01', '2021-11-30') $$,
  '42501', 'not_authorized', 'voluntário não lê doações materiais');
reset role;
select pg_temp.act_as('authenticated', '00000000-0000-4000-8000-0000000008a3');
select throws_ok($$ select * from public.report_finance_categories('2021-11-01', '2021-11-30') $$,
  '42501', 'not_authorized', 'gestor desativado não lê relatórios');
reset role;

-- 3. Validação dos filtros --------------------------------------------------------------------------
select pg_temp.act_as('authenticated', '00000000-0000-4000-8000-0000000008a1');
select throws_ok($$ select * from public.report_adoptions('2021-12-01', '2021-11-01') $$,
  '22023', 'invalid_period', 'período invertido recusado');
select throws_ok($$ select * from public.report_finance_categories(null, '2021-11-01') $$,
  '22023', 'invalid_period', 'período sem início recusado');
select throws_ok($$ select * from public.report_animal_expenses('2015-01-01', '2021-01-01') $$,
  '22023', 'invalid_period', 'período acima de cinco anos recusado');
select throws_ok($$ select * from public.report_animals('fish') $$,
  '22023', 'invalid_species', 'espécie desconhecida recusada');
select throws_ok($$ select * from public.report_adoptions('2021-11-01', '2021-11-30', null, 'pending') $$,
  '22023', 'invalid_status', 'situação de adoção desconhecida recusada');
select throws_ok($$ select * from public.report_finance_categories('2021-11-01', '2021-11-30', 'material_donation') $$,
  '22023', 'invalid_kind', 'materiais não entram em receitas e despesas');

-- Estado anterior dos animais (situação atual), para comparar diferenças.
create temp table base_animals as select * from public.report_animals(null, true);
reset role;
grant select on base_animals to authenticated;

-- 4. Dados fictícios (2021) -----------------------------------------------------------------------
-- r1 cão disponível; r2 gato; r3 cão adotado (adoção direta em dez.); r4 gato com adoção devolvida
-- (efetivada em nov., encerrada em dez.); r5 cão arquivado.
insert into app_private.animals (id, name, species, care_status, adoption_available, archived_at, archived_by,
                                 created_by, updated_by) values
  ('00000000-0000-4000-8000-0000000008b1', 'Relatório Um', 'dog', 'in_care', true, null, null,
   '00000000-0000-4000-8000-0000000008a1', '00000000-0000-4000-8000-0000000008a1'),
  ('00000000-0000-4000-8000-0000000008b2', 'Relatório Dois', 'cat', 'in_care', false, null, null,
   '00000000-0000-4000-8000-0000000008a1', '00000000-0000-4000-8000-0000000008a1'),
  ('00000000-0000-4000-8000-0000000008b3', 'Relatório Três', 'dog', 'adopted', false, null, null,
   '00000000-0000-4000-8000-0000000008a1', '00000000-0000-4000-8000-0000000008a1'),
  ('00000000-0000-4000-8000-0000000008b4', 'Relatório Quatro', 'cat', 'in_care', false, null, null,
   '00000000-0000-4000-8000-0000000008a1', '00000000-0000-4000-8000-0000000008a1'),
  ('00000000-0000-4000-8000-0000000008b5', 'Relatório Cinco', 'dog', 'in_care', false, now(),
   '00000000-0000-4000-8000-0000000008a1',
   '00000000-0000-4000-8000-0000000008a1', '00000000-0000-4000-8000-0000000008a1');

insert into app_private.adoptions (animal_id, adopter_name, adopter_contact, effective_on, status, closed_on,
                                   closure_reason, created_by, confirmed_by) values
  ('00000000-0000-4000-8000-0000000008b3', 'Adotante Sigilosa', 'adotante@exemplo.test', '2021-12-10', 'active',
   null, null, '00000000-0000-4000-8000-0000000008a1', '00000000-0000-4000-8000-0000000008a1'),
  ('00000000-0000-4000-8000-0000000008b4', 'Outra Adotante', null, '2021-11-20', 'returned', '2021-12-01',
   'Devolução fictícia', '00000000-0000-4000-8000-0000000008a1', '00000000-0000-4000-8000-0000000008a1');

insert into app_private.financial_categories (id, kind, name, created_by, updated_by) values
  ('00000000-0000-4000-8000-0000000008c1', 'donation', 'Relatório Doações', '00000000-0000-4000-8000-0000000008a1', '00000000-0000-4000-8000-0000000008a1'),
  ('00000000-0000-4000-8000-0000000008c2', 'expense', 'Relatório Ração', '00000000-0000-4000-8000-0000000008a1', '00000000-0000-4000-8000-0000000008a1'),
  ('00000000-0000-4000-8000-0000000008c3', 'expense', 'Relatório Veterinário', '00000000-0000-4000-8000-0000000008a1', '00000000-0000-4000-8000-0000000008a1'),
  ('00000000-0000-4000-8000-0000000008c4', 'donation', 'Relatório Materiais', '00000000-0000-4000-8000-0000000008a1', '00000000-0000-4000-8000-0000000008a1');

-- Exemplo RN-12: 350 em novembro, 150 em dezembro. Despesas: 100 (nov., r1), 30 (nov., r1, estornada
-- em dez.), 80 (dez., r2), 40 (dez., geral).
insert into app_private.financial_entries (id, kind, category_id, animal_id, effective_on, description, amount,
                                           method, donor_name, material_quantity, material_unit, estimated_value,
                                           created_by, confirmed_by) values
  ('00000000-0000-4000-8000-0000000008d1', 'monetary_donation', '00000000-0000-4000-8000-0000000008c1', null, '2021-11-10',
   'Doação de novembro', 350.00, 'pix', 'Doadora Sigilosa', null, null, null,
   '00000000-0000-4000-8000-0000000008a1', '00000000-0000-4000-8000-0000000008a1'),
  ('00000000-0000-4000-8000-0000000008d2', 'monetary_donation', '00000000-0000-4000-8000-0000000008c1', null, '2021-12-05',
   'Doação de dezembro', 150.00, 'cash', null, null, null, null,
   '00000000-0000-4000-8000-0000000008a1', '00000000-0000-4000-8000-0000000008a1'),
  ('00000000-0000-4000-8000-0000000008d3', 'expense', '00000000-0000-4000-8000-0000000008c2', '00000000-0000-4000-8000-0000000008b1',
   '2021-11-15', 'Ração de novembro', 100.00, 'pix', null, null, null, null,
   '00000000-0000-4000-8000-0000000008a1', '00000000-0000-4000-8000-0000000008a1'),
  ('00000000-0000-4000-8000-0000000008d4', 'expense', '00000000-0000-4000-8000-0000000008c3', '00000000-0000-4000-8000-0000000008b1',
   '2021-11-20', 'Consulta estornada', 30.00, 'card', null, null, null, null,
   '00000000-0000-4000-8000-0000000008a1', '00000000-0000-4000-8000-0000000008a1'),
  ('00000000-0000-4000-8000-0000000008d5', 'expense', '00000000-0000-4000-8000-0000000008c3', '00000000-0000-4000-8000-0000000008b2',
   '2021-12-03', 'Vacina de dezembro', 80.00, 'pix', null, null, null, null,
   '00000000-0000-4000-8000-0000000008a1', '00000000-0000-4000-8000-0000000008a1'),
  ('00000000-0000-4000-8000-0000000008d6', 'expense', '00000000-0000-4000-8000-0000000008c2', null,
   '2021-12-04', 'Ração geral', 40.00, 'cash', null, null, null, null,
   '00000000-0000-4000-8000-0000000008a1', '00000000-0000-4000-8000-0000000008a1'),
  ('00000000-0000-4000-8000-0000000008d7', 'material_donation', '00000000-0000-4000-8000-0000000008c4', null,
   '2021-12-06', '=HIPERLINK("x";"y")', null, null, 'Doador Material Sigiloso', 10.500, 'kg', 120.00,
   '00000000-0000-4000-8000-0000000008a1', '00000000-0000-4000-8000-0000000008a1'),
  ('00000000-0000-4000-8000-0000000008d8', 'material_donation', '00000000-0000-4000-8000-0000000008c4', null,
   '2021-12-07', 'Cobertores', null, null, null, 3, 'un', null,
   '00000000-0000-4000-8000-0000000008a1', '00000000-0000-4000-8000-0000000008a1');
insert into app_private.financial_reversals (entry_id, effective_on, reason, created_by) values
  ('00000000-0000-4000-8000-0000000008d4', '2021-12-02', 'Estorno fictício', '00000000-0000-4000-8000-0000000008a1'),
  ('00000000-0000-4000-8000-0000000008d8', '2021-12-08', 'Estorno fictício', '00000000-0000-4000-8000-0000000008a1');

select pg_temp.act_as('authenticated', '00000000-0000-4000-8000-0000000008a1');

-- 5. Receitas e despesas por categoria ------------------------------------------------------------
select results_eq(
  $$ select kind, category_name, entries, gross, reversed, net
     from public.report_finance_categories('2021-12-01', '2021-12-31') $$,
  $$ values ('monetary_donation', 'Relatório Doações', 1, '150.00', '0.00', '150.00'),
            ('expense', 'Relatório Ração', 1, '40.00', '0.00', '40.00'),
            ('expense', 'Relatório Veterinário', 1, '80.00', '30.00', '50.00') $$,
  'dezembro por categoria: o estorno entra pela própria data, mesmo de lançamento de novembro');
select results_eq(
  $$ select kind, category_name, net from public.report_finance_categories('2021-11-01', '2021-11-30') $$,
  $$ values ('monetary_donation', 'Relatório Doações', '350.00'),
            ('expense', 'Relatório Ração', '100.00'),
            ('expense', 'Relatório Veterinário', '30.00') $$,
  'novembro por categoria (exemplo RN-12: 350 de entrada)');
select is(
  (select array_agg(distinct kind) from public.report_finance_categories('2021-12-01', '2021-12-31', 'expense')),
  array['expense'], 'filtro de tipo devolve só despesas');
select is(
  (select (sum(net::numeric) filter (where kind = 'monetary_donation'))::text || '|' ||
          (sum(net::numeric) filter (where kind = 'expense'))::text
   from public.report_finance_categories('2021-12-01', '2021-12-31')),
  (select income || '|' || expenses from public.finance_summary('2021-12-01', '2021-12-31')),
  'totais por categoria coincidem com finance_summary em dezembro');
select is(
  (select (sum(net::numeric) filter (where kind = 'monetary_donation'))::text || '|' ||
          (sum(net::numeric) filter (where kind = 'expense'))::text
   from public.report_finance_categories('2021-11-01', '2021-12-31')),
  (select income || '|' || expenses from public.finance_summary('2021-11-01', '2021-12-31')),
  'totais por categoria coincidem com finance_summary em novembro e dezembro');
select is_empty(
  $$ select * from public.report_finance_categories('2021-01-01', '2021-01-31') $$,
  'período sem movimentos devolve resultado vazio');

-- 6. Despesas por animal --------------------------------------------------------------------------
select results_eq(
  $$ select animal_name, species, entries, gross, reversed, net
     from public.report_animal_expenses('2021-12-01', '2021-12-31') $$,
  $$ values ('Relatório Dois'::text, 'cat'::text, 1, '80.00', '0.00', '80.00'),
            ('Relatório Um', 'dog', 0, '0.00', '30.00', '-30.00'),
            (null, null, 1, '40.00', '0.00', '40.00') $$,
  'dezembro por animal: estorno no mês, despesa geral em linha própria e sem rateio');
select is(
  (select sum(net::numeric)::text from public.report_animal_expenses('2021-11-01', '2021-12-31')),
  (select expenses from public.finance_summary('2021-11-01', '2021-12-31')),
  'soma das despesas por animal (com as gerais) coincide com finance_summary');
select results_eq(
  $$ select animal_name, net from public.report_animal_expenses('2021-11-01', '2021-12-31', 'dog') $$,
  $$ values ('Relatório Um'::text, '100.00'::text) $$,
  'filtro de espécie: só animais da espécie, sem despesas gerais');
select is(
  (select net from public.report_animal_expenses('2021-11-01', '2021-12-31')
   where animal_id = '00000000-0000-4000-8000-0000000008b1'),
  (select net from public.finance_animal_costs('00000000-0000-4000-8000-0000000008b1')),
  'custo líquido do animal no período completo coincide com a ficha');

-- 7. Doações materiais ----------------------------------------------------------------------------
select results_eq(
  $$ select effective_on, category_name, description, quantity, unit, estimated_value, reversed_on
     from public.report_material_donations('2021-12-01', '2021-12-31') $$,
  $$ values ('2021-12-06'::date, 'Relatório Materiais'::text, '=HIPERLINK("x";"y")'::text, '10.5'::text, 'kg'::text,
             '120.00'::text, null::date),
            ('2021-12-07', 'Relatório Materiais', 'Cobertores', '3', 'un', null, '2021-12-08') $$,
  'materiais do período, com estorno identificado e texto devolvido sem alteração');
select is(
  (select count(*)::integer from public.report_material_donations('2021-12-01', '2021-12-31')),
  (select material_in_period from public.finance_summary('2021-12-01', '2021-12-31')),
  'contagem de materiais coincide com finance_summary');
select is_empty(
  $$ select 1 from public.report_material_donations('2021-12-01', '2021-12-31') r
     where row_to_json(r)::text like '%Sigilos%' $$,
  'materiais não devolvem o doador');

-- 8. Adoções --------------------------------------------------------------------------------------
select results_eq(
  $$ select effective_on, animal_name, species, status, closed_on, origin
     from public.report_adoptions('2021-11-01', '2021-12-31') $$,
  $$ values ('2021-11-20'::date, 'Relatório Quatro'::text, 'cat'::text, 'returned'::text, '2021-12-01'::date, 'direct'::text),
            ('2021-12-10', 'Relatório Três', 'dog', 'active', null, 'direct') $$,
  'adoções pela data de efetivação, com encerramento identificado');
select results_eq(
  $$ select animal_name from public.report_adoptions('2021-11-01', '2021-12-31', 'cat', 'returned') $$,
  $$ values ('Relatório Quatro'::text) $$,
  'filtros de espécie e situação');
select is(
  (select count(*)::integer || '|' || count(*) filter (where status <> 'active')::integer
   from public.report_adoptions('2021-11-01', '2021-11-30')),
  (select adoptions_in_period || '|' || adoptions_closed_in_period
   from public.dashboard_overview('2021-11-01', '2021-11-30')),
  'adoções de novembro coincidem com o painel no mesmo recorte');
select is_empty(
  $$ select 1 from public.report_adoptions('2021-11-01', '2021-12-31') r
     where row_to_json(r)::text like '%Adotante%' or row_to_json(r)::text like '%@exemplo%' $$,
  'adoções não devolvem nome nem contato de adotantes');
select is_empty(
  $$ select * from public.report_adoptions('2021-01-01', '2021-01-31') $$,
  'período sem adoções devolve resultado vazio');

-- 9. Animais por situação e espécie (situação atual) ----------------------------------------------
select results_eq(
  $$ select n.in_care - coalesce(b.in_care, 0), n.available - coalesce(b.available, 0),
            n.adopted - coalesce(b.adopted, 0), n.archived - coalesce(b.archived, 0),
            n.total - coalesce(b.total, 0)
     from public.report_animals('dog', true) n
     left join base_animals b on b.species = n.species $$,
  $$ values (1, 1, 1, 1, 3) $$,
  'cães: um em acompanhamento e disponível, um adotado, um arquivado');
select is(
  (select archived from public.report_animals('dog', false)),
  0, 'sem o filtro, arquivados ficam fora');
select results_eq(
  $$ select n.in_care - coalesce(b.in_care, 0), n.total - coalesce(b.total, 0)
     from public.report_animals('cat') n left join base_animals b on b.species = n.species $$,
  $$ values (2, 2) $$,
  'gatos: dois em acompanhamento (a adoção devolvida volta ao acompanhamento)');
select is(
  (select sum(in_care)::integer || '|' || sum(available)::integer from public.report_animals()),
  (select animals_in_care || '|' || animals_available
   from public.dashboard_overview('2021-12-01', '2021-12-01')),
  'em acompanhamento e disponíveis coincidem com o painel');
select is(
  (select count(*)::integer from public.report_animals('cat')), 1, 'filtro de espécie devolve uma linha');
select ok(
  (select bool_and(total = in_care + adopted + deceased + archived) from public.report_animals(null, true)),
  'total por espécie soma as situações');

-- 10. Limite de linhas (igual ao max_rows da API: acima dele a resposta seria cortada) -----------
reset role;
select is(app_private.report_row_limit(), 1000, 'limite igual ao max_rows da API (supabase/config.jsonc)');
insert into app_private.financial_entries (kind, category_id, effective_on, description, material_quantity,
                                           created_by, confirmed_by)
select 'material_donation', '00000000-0000-4000-8000-0000000008c4', '2020-06-01', 'Item ' || g, 1,
       '00000000-0000-4000-8000-0000000008a1', '00000000-0000-4000-8000-0000000008a1'
from generate_series(1, 1000) g;
select pg_temp.act_as('authenticated', '00000000-0000-4000-8000-0000000008a1');
select is(
  (select count(*)::integer from public.report_material_donations('2020-06-01', '2020-06-01')),
  1000, 'exatamente no limite: todas as linhas');
reset role;
insert into app_private.financial_entries (kind, category_id, effective_on, description, material_quantity,
                                           created_by, confirmed_by)
values ('material_donation', '00000000-0000-4000-8000-0000000008c4', '2020-06-01', 'Item 1001', 1,
        '00000000-0000-4000-8000-0000000008a1', '00000000-0000-4000-8000-0000000008a1');
select pg_temp.act_as('authenticated', '00000000-0000-4000-8000-0000000008a1');
select throws_ok($$ select * from public.report_material_donations('2020-06-01', '2020-06-01') $$,
  '22023', 'report_too_large', 'lista acima do limite pede recorte menor');
select is(
  (select count(*)::integer from public.report_material_donations('2020-05-01', '2020-05-31')),
  0, 'recorte menor continua disponível');

-- Relatório agrupado também respeita o limite: 1001 animais com despesa no mesmo período.
reset role;
insert into app_private.animals (id, name, species, care_status, adoption_available, created_by, updated_by)
select ('00000000-0000-4000-9000-' || lpad(g::text, 12, '0'))::uuid, 'Limite ' || g, 'other', 'in_care', false,
       '00000000-0000-4000-8000-0000000008a1', '00000000-0000-4000-8000-0000000008a1'
from generate_series(1, 1001) g;
insert into app_private.financial_entries (kind, category_id, animal_id, effective_on, description, amount, method,
                                           created_by, confirmed_by)
select 'expense', '00000000-0000-4000-8000-0000000008c2', ('00000000-0000-4000-9000-' || lpad(g::text, 12, '0'))::uuid,
       '2020-07-01', 'Despesa ' || g, 1.00, 'pix',
       '00000000-0000-4000-8000-0000000008a1', '00000000-0000-4000-8000-0000000008a1'
from generate_series(1, 1001) g;
select pg_temp.act_as('authenticated', '00000000-0000-4000-8000-0000000008a1');
select throws_ok($$ select * from public.report_animal_expenses('2020-07-01', '2020-07-01') $$,
  '22023', 'report_too_large', 'agrupado acima do limite também é recusado, sem total parcial');
select is(
  (select count(*)::integer from public.report_animal_expenses('2020-07-01', '2020-07-01', 'dog')),
  0, 'com filtro de espécie o mesmo período volta a caber');
reset role;

select * from finish();
rollback;
