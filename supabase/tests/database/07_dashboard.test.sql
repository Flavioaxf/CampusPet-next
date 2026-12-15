-- pgTAP: painel (E6, RF-14, RN-16). Superfície, acesso por perfil, contagens por definição
-- (situação atual sem arquivados; período pelas datas de efeito, com arquivados) e escopo do
-- voluntário (só as próprias propostas, sem revisão de suspensão nem totais financeiros).
-- As contagens são comparadas como diferença em relação ao estado anterior aos dados fictícios.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(32);

create function pg_temp.act_as(p_role text, p_sub uuid default null) returns void language plpgsql as $$
begin
  execute format('set local role %I', p_role);
  perform set_config('request.jwt.claims',
    jsonb_strip_nulls(jsonb_build_object('role', p_role, 'sub', p_sub))::text, true);
end;
$$;
grant execute on function pg_temp.act_as(text, uuid) to anon, authenticated, service_role;

insert into auth.users (id, instance_id, aud, role, email, created_at, updated_at, last_sign_in_at) values
  ('00000000-0000-4000-8000-0000000007a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'e6m@exemplo.test', now(), now(), now()),
  ('00000000-0000-4000-8000-0000000007a2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'e6v@exemplo.test', now(), now(), now()),
  ('00000000-0000-4000-8000-0000000007a3', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'e6w@exemplo.test', now(), now(), now()),
  ('00000000-0000-4000-8000-0000000007a4', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'e6x@exemplo.test', now(), now(), now());
insert into app_private.profiles (id, display_name, role, active) values
  ('00000000-0000-4000-8000-0000000007a1', 'Gestor E6', 'manager', true),
  ('00000000-0000-4000-8000-0000000007a2', 'Voluntário E6', 'volunteer', true),
  ('00000000-0000-4000-8000-0000000007a3', 'Outra Voluntária E6', 'volunteer', true),
  ('00000000-0000-4000-8000-0000000007a4', 'Gestor Inativo E6', 'manager', false);

-- 1. Superfície ---------------------------------------------------------------------------------
select ok(
  has_function_privilege('authenticated', 'public.dashboard_overview(date, date)', 'execute')
  and has_function_privilege('authenticated', 'public.dashboard_attention_animals(integer, text, uuid)', 'execute')
  and not has_function_privilege('anon', 'public.dashboard_overview(date, date)', 'execute')
  and not has_function_privilege('anon', 'public.dashboard_attention_animals(integer, text, uuid)', 'execute')
  and not has_function_privilege('service_role', 'public.dashboard_overview(date, date)', 'execute'),
  'painel executável só por authenticated');
select is_empty(
  $$ select p.proname from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
     where p.pronamespace = 'public'::regnamespace and a.grantee = 0 and p.proname like 'dashboard\_%' $$,
  'PUBLIC não executa as funções do painel');
select is(
  (select count(*)::integer from pg_proc p where p.pronamespace = 'public'::regnamespace
     and p.proname like 'dashboard\_%' and p.proowner <> 'app_api_owner'::regrole and p.prosecdef),
  0, 'funções do painel pertencem a app_api_owner');

-- 2. Acesso ---------------------------------------------------------------------------------------
select pg_temp.act_as('anon');
select throws_ok($$ select * from public.dashboard_overview('2026-03-01', '2026-03-31') $$,
  '42501', null, 'anônimo não acessa o painel');
reset role;
select pg_temp.act_as('authenticated', '00000000-0000-4000-8000-0000000007a4');
select throws_ok($$ select * from public.dashboard_overview('2026-03-01', '2026-03-31') $$,
  '42501', 'not_authorized', 'conta desativada não acessa o painel');
select throws_ok($$ select * from public.dashboard_attention_animals() $$,
  '42501', 'not_authorized', 'conta desativada não vê animais em atenção');
reset role;
select pg_temp.act_as('authenticated', '00000000-0000-4000-8000-0000000007a1');
select throws_ok($$ select * from public.dashboard_overview('2026-03-31', '2026-03-01') $$,
  '22023', 'invalid_period', 'período invertido recusado');
select throws_ok($$ select * from public.dashboard_overview(null, '2026-03-01') $$,
  '22023', 'invalid_period', 'período sem início recusado');
select throws_ok($$ select * from public.dashboard_attention_animals(0) $$,
  '22023', 'invalid_pagination', 'limite inválido recusado');

-- Estado anterior aos dados fictícios, por perfil.
create temp table base_m as select * from public.dashboard_overview('2026-03-01', '2026-03-31');
reset role;
select pg_temp.act_as('authenticated', '00000000-0000-4000-8000-0000000007a2');
create temp table base_v as select * from public.dashboard_overview('2026-03-01', '2026-03-31');
reset role;
grant select on base_m, base_v to authenticated;

-- 3. Dados fictícios ------------------------------------------------------------------------------
-- b1 cão disponível, entrada no período; b2 gato em condição grave; b3 cão com exposição suspensa;
-- b4 gato suspenso com óbito pendente; b5 cão arquivado com entrada no período; b6 adotado;
-- b7 outra espécie com adoção devolvida no período.
insert into app_private.animals (id, name, species, intake_date, care_status, health_condition,
                                 adoption_available, publication_suspended, archived_at, archived_by,
                                 created_by, updated_by) values
  ('00000000-0000-4000-8000-0000000007b1', 'Painel Um', 'dog', '2026-03-05', 'in_care', 'stable', true, false, null, null,
   '00000000-0000-4000-8000-0000000007a1', '00000000-0000-4000-8000-0000000007a1'),
  ('00000000-0000-4000-8000-0000000007b2', 'Painel Dois', 'cat', '2026-02-20', 'in_care', 'critical', false, false, null, null,
   '00000000-0000-4000-8000-0000000007a1', '00000000-0000-4000-8000-0000000007a1'),
  ('00000000-0000-4000-8000-0000000007b3', 'Painel Três', 'dog', null, 'in_care', 'treatment', false, true, null, null,
   '00000000-0000-4000-8000-0000000007a1', '00000000-0000-4000-8000-0000000007a1'),
  ('00000000-0000-4000-8000-0000000007b4', 'Painel Quatro', 'cat', null, 'in_care', 'stable', false, true, null, null,
   '00000000-0000-4000-8000-0000000007a1', '00000000-0000-4000-8000-0000000007a1'),
  ('00000000-0000-4000-8000-0000000007b5', 'Painel Cinco', 'dog', '2026-03-10', 'in_care', 'stable', false, false,
   now(), '00000000-0000-4000-8000-0000000007a1',
   '00000000-0000-4000-8000-0000000007a1', '00000000-0000-4000-8000-0000000007a1'),
  ('00000000-0000-4000-8000-0000000007b6', 'Painel Seis', 'dog', null, 'adopted', 'stable', false, false, null, null,
   '00000000-0000-4000-8000-0000000007a1', '00000000-0000-4000-8000-0000000007a1'),
  ('00000000-0000-4000-8000-0000000007b7', 'Painel Sete', 'other', null, 'in_care', 'stable', false, false, null, null,
   '00000000-0000-4000-8000-0000000007a1', '00000000-0000-4000-8000-0000000007a1');

insert into app_private.adoptions (animal_id, effective_on, status, closed_on, closure_reason, created_by, confirmed_by) values
  ('00000000-0000-4000-8000-0000000007b6', '2026-03-15', 'active', null, null,
   '00000000-0000-4000-8000-0000000007a1', '00000000-0000-4000-8000-0000000007a1'),
  ('00000000-0000-4000-8000-0000000007b7', '2026-03-20', 'returned', '2026-03-25', 'Devolução fictícia',
   '00000000-0000-4000-8000-0000000007a1', '00000000-0000-4000-8000-0000000007a1'),
  -- Fora do período.
  ('00000000-0000-4000-8000-0000000007b7', '2026-04-02', 'corrected', '2026-04-03', 'Correção fictícia',
   '00000000-0000-4000-8000-0000000007a1', '00000000-0000-4000-8000-0000000007a1');

insert into app_private.approvals (operation_type, animal_id, payload, submitted_by, request_key, request_fingerprint) values
  ('death', '00000000-0000-4000-8000-0000000007b4', '{}', '00000000-0000-4000-8000-0000000007a2',
   gen_random_uuid(), repeat('a', 64)),
  ('financial_entry', null, '{}', '00000000-0000-4000-8000-0000000007a2', gen_random_uuid(), repeat('b', 64)),
  ('publication', '00000000-0000-4000-8000-0000000007b1', '{}', '00000000-0000-4000-8000-0000000007a3',
   gen_random_uuid(), repeat('c', 64));

insert into app_private.adoption_requests (animal_id, contact_name, email, status, decision_reason,
                                           privacy_notice_version, created_at) values
  ('00000000-0000-4000-8000-0000000007b1', 'Contato Um', 'um@exemplo.test', 'received', null, 'v1', '2026-03-10 15:00+00'),
  ('00000000-0000-4000-8000-0000000007b1', 'Contato Dois', 'dois@exemplo.test', 'in_review', null, 'v1', '2026-03-11 15:00+00'),
  ('00000000-0000-4000-8000-0000000007b1', 'Contato Três', 'tres@exemplo.test', 'approved', null, 'v1', '2026-03-12 15:00+00'),
  -- 01/04 00:30 UTC ainda é 31/03 no fuso institucional (America/Fortaleza): conta no período.
  ('00000000-0000-4000-8000-0000000007b1', 'Contato Quatro', 'quatro@exemplo.test', 'rejected', 'Motivo fictício', 'v1',
   '2026-04-01 00:30+00'),
  -- 01/03 02:00 UTC ainda é 28/02 no fuso institucional: fora do período.
  ('00000000-0000-4000-8000-0000000007b1', 'Contato Cinco', 'cinco@exemplo.test', 'rejected', 'Motivo fictício', 'v1',
   '2026-03-01 02:00+00');

-- 4. Gestor ---------------------------------------------------------------------------------------
select pg_temp.act_as('authenticated', '00000000-0000-4000-8000-0000000007a1');
create temp table now_m as select * from public.dashboard_overview('2026-03-01', '2026-03-31');

select results_eq(
  $$ select n.approvals_death - b.approvals_death, n.approvals_adoption - b.approvals_adoption,
            n.approvals_publication - b.approvals_publication, n.approvals_financial - b.approvals_financial
     from now_m n, base_m b $$,
  $$ values (1, 0, 1, 1) $$,
  'gestor vê todas as propostas pendentes, por tipo');
select results_eq(
  $$ select n.requests_received - b.requests_received, n.requests_in_review - b.requests_in_review,
            n.requests_approved - b.requests_approved, n.requests_in_period - b.requests_in_period
     from now_m n, base_m b $$,
  $$ values (1, 1, 1, 4) $$,
  'pedidos por situação e recebidos no período pelo fuso institucional');
select results_eq(
  $$ select n.animals_suspended - b.animals_suspended, n.animals_critical - b.animals_critical
     from now_m n, base_m b $$,
  $$ values (1, 1) $$,
  'suspensão a revisar exclui óbito pendente; condição grave contada à parte');
select results_eq(
  $$ select n.animals_in_care - b.animals_in_care, n.animals_in_care_dogs - b.animals_in_care_dogs,
            n.animals_in_care_cats - b.animals_in_care_cats, n.animals_available - b.animals_available
     from now_m n, base_m b $$,
  $$ values (5, 2, 2, 1) $$,
  'situação atual sem arquivados, adotados ou falecidos');
select results_eq(
  $$ select n.intakes_in_period - b.intakes_in_period, n.adoptions_in_period - b.adoptions_in_period,
            n.adoptions_closed_in_period - b.adoptions_closed_in_period
     from now_m n, base_m b $$,
  $$ values (2, 2, 1) $$,
  'período inclui arquivados e identifica adoções encerradas');
select results_eq(
  $$ select period_from, period_to from now_m $$,
  $$ values ('2026-03-01'::date, '2026-03-31'::date) $$,
  'período devolvido como informado');
select results_eq(
  $$ select animal_id, reason from public.dashboard_attention_animals(50)
     where name like 'Painel %' order by reason $$,
  $$ values ('00000000-0000-4000-8000-0000000007b2'::uuid, 'critical'),
            ('00000000-0000-4000-8000-0000000007b3'::uuid, 'suspended') $$,
  'gestor recebe condição grave e suspensão a revisar, sem o animal com óbito pendente');
select is(
  (select reason from public.dashboard_attention_animals(50) limit 1), 'critical',
  'condição grave vem primeiro');

-- 5. Voluntário -----------------------------------------------------------------------------------
reset role;
select pg_temp.act_as('authenticated', '00000000-0000-4000-8000-0000000007a2');
create temp table now_v as select * from public.dashboard_overview('2026-03-01', '2026-03-31');

select results_eq(
  $$ select n.approvals_death - b.approvals_death, n.approvals_publication - b.approvals_publication,
            n.approvals_financial - b.approvals_financial
     from now_v n, base_v b $$,
  $$ values (1, 0, 1) $$,
  'voluntário vê só as próprias propostas');
select results_eq(
  $$ select n.animals_suspended, n.animals_critical - b.animals_critical, n.animals_in_care - b.animals_in_care
     from now_v n, base_v b $$,
  $$ values (0, 1, 5) $$,
  'voluntário vê indicadores operacionais, sem suspensões a revisar');
select results_eq(
  $$ select animal_id, reason from public.dashboard_attention_animals(50) where name like 'Painel %' $$,
  $$ values ('00000000-0000-4000-8000-0000000007b2'::uuid, 'critical') $$,
  'voluntário recebe só condição grave');
select throws_ok($$ select * from public.finance_summary('2026-03-01', '2026-03-31') $$,
  '42501', 'not_authorized', 'voluntário não recebe totais financeiros');

-- 6. Visíveis no portal só com portal e vitrine ligados -------------------------------------------
reset role;
insert into app_private.animal_publications (animal_id, public_name, species, description, published, approved_at, approved_by)
values ('00000000-0000-4000-8000-0000000007b1', 'Painel Público', 'dog', 'Descrição fictícia', true, now(),
        '00000000-0000-4000-8000-0000000007a1');
create temp table showcase_now as select count(*)::integer as n from app_private.public_showcase();
grant select on showcase_now to authenticated;
create function pg_temp.visible() returns table (n integer, enabled boolean) language sql as $$
  select animals_published, showcase_enabled from public.dashboard_overview('2026-03-01', '2026-03-31')
$$;
grant execute on function pg_temp.visible() to authenticated;

update app_private.institution_settings set portal_enabled = false, showcase_enabled = true where id = 1;
select pg_temp.act_as('authenticated', '00000000-0000-4000-8000-0000000007a1');
select results_eq($$ select * from pg_temp.visible() $$, $$ values (0, false) $$,
  'portal desligado: nenhum animal visível');
reset role;
update app_private.institution_settings set portal_enabled = true, showcase_enabled = false where id = 1;
select pg_temp.act_as('authenticated', '00000000-0000-4000-8000-0000000007a1');
select results_eq($$ select * from pg_temp.visible() $$, $$ values (0, false) $$,
  'vitrine desligada: nenhum animal visível');
reset role;
update app_private.institution_settings set portal_enabled = true, showcase_enabled = true where id = 1;
select pg_temp.act_as('authenticated', '00000000-0000-4000-8000-0000000007a1');
select results_eq($$ select * from pg_temp.visible() $$, $$ select n, true from showcase_now $$,
  'portal e vitrine ligados: conta os publicados elegíveis');
select ok((select n from showcase_now) >= 1, 'o animal publicado e elegível está entre os visíveis');

-- 7. Limite por motivo: casos graves não escondem suspensões a revisar ----------------------------
reset role;
insert into app_private.animals (name, species, health_condition, created_by, updated_by)
select 'Painel Grave ' || g, 'cat', 'critical', '00000000-0000-4000-8000-0000000007a1', '00000000-0000-4000-8000-0000000007a1'
from generate_series(1, 3) g;
select pg_temp.act_as('authenticated', '00000000-0000-4000-8000-0000000007a1');
select results_eq(
  $$ select reason, count(*)::integer from public.dashboard_attention_animals(1) group by reason order by reason $$,
  $$ values ('critical', 1), ('suspended', 1) $$,
  'com limite 1, cada motivo traz o seu primeiro animal');
select ok(
  (select total_count from public.dashboard_attention_animals(1) where reason = 'critical') >= 4,
  'total do motivo informa quantos há além dos exibidos');
create temp table page1 as select animal_id, name from public.dashboard_attention_animals(2, 'critical');
create temp table all_critical as select animal_id from public.dashboard_attention_animals(50, 'critical');
select ok(
  (select array_agg(animal_id order by animal_id) from (
     select animal_id from page1
     union all
     select animal_id from public.dashboard_attention_animals(
       50, 'critical', (select animal_id from page1 order by lower(name) desc, animal_id desc limit 1))) p)
  = (select array_agg(animal_id order by animal_id) from all_critical),
  'páginas por cursor percorrem todos os casos, sem repetir nem pular');

-- Outro gestor resolve um caso da primeira página antes da página seguinte: ninguém é pulado.
reset role;
update app_private.animals set health_condition = 'stable'
where id = (select animal_id from page1 order by lower(name), animal_id limit 1);
select pg_temp.act_as('authenticated', '00000000-0000-4000-8000-0000000007a1');
select ok(
  (select array_agg(animal_id order by animal_id) from public.dashboard_attention_animals(
     50, 'critical', (select animal_id from page1 order by lower(name) desc, animal_id desc limit 1)))
  = (select array_agg(animal_id order by animal_id) from all_critical where animal_id not in (select animal_id from page1)),
  'caso resolvido entre páginas não desloca os seguintes');
select is_empty(
  $$ select 1 from public.dashboard_attention_animals(50, 'suspended') where reason <> 'suspended' $$,
  'filtro por motivo traz só aquele motivo');
select throws_ok($$ select * from public.dashboard_attention_animals(5, 'other') $$,
  '22023', 'invalid_reason', 'motivo desconhecido recusado');
select throws_ok(
  $$ select * from public.dashboard_attention_animals(5, null, '00000000-0000-4000-8000-0000000007b2') $$,
  '22023', 'invalid_pagination', 'cursor sem motivo recusado');

select * from finish();
rollback;
