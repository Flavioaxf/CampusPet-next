-- pgTAP: limite de pedidos das fotos do portal e do logotipo público (E7, B-19). Cotas por endereço,
-- independentes entre si e do formulário, sem limite global, ajustáveis por SQL. Os fluxos HTTP
-- ficam em tests/integration/portal-rate-limit.test.ts.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(17);

create function pg_temp.act_as(p_role text) returns void language plpgsql as $$
begin
  execute format('set local role %I', p_role);
  perform set_config('request.jwt.claims', jsonb_build_object('role', p_role)::text, true);
end;
$$;
grant execute on function pg_temp.act_as(text) to anon, authenticated, service_role;

-- 1. Valores iniciais e superfície.
select results_eq(
  $$ select scope, max_hits, window_seconds from app_private.public_rate_limit_rules
     where scope in ('photos_origin', 'logo_origin') order by scope $$,
  $$ values ('logo_origin'::text, 60, 600), ('photos_origin'::text, 120, 600) $$,
  'valores iniciais: 120 fotos e 60 logotipos por endereço a cada 10 minutos');
select ok(
  not exists (select 1 from app_private.public_rate_limit_rules where scope like '%install%' and scope <> 'installation'),
  'nenhuma regra global para fotos ou logotipo');
select ok(
  has_function_privilege('service_role', 'public.portal_asset_rate_hit(text, text)', 'execute')
  and not has_function_privilege('anon', 'public.portal_asset_rate_hit(text, text)', 'execute')
  and not has_function_privilege('authenticated', 'public.portal_asset_rate_hit(text, text)', 'execute')
  and not has_function_privilege('public', 'public.portal_asset_rate_hit(text, text)', 'execute'),
  'só a chave de servidor conta pedidos');
select pg_temp.act_as('anon');
select throws_ok($$ select public.portal_asset_rate_hit('photos', '1.1.1.1') $$, '42501', null,
  'sem a chave de servidor, a chamada é recusada');
reset role;

-- 2. Cotas independentes (limites baixos só nesta transação).
update app_private.public_rate_limit_rules set max_hits = 3 where scope in ('photos_origin', 'logo_origin');
update app_private.public_rate_limit_rules set max_hits = 5 where scope = 'origin';
delete from app_private.public_rate_limits;
select pg_temp.act_as('service_role');
select is(
  (select array_agg(public.portal_asset_rate_hit('photos', '198.51.100.20')) from generate_series(1, 4)),
  array[true, true, true, false],
  'fotos: a 4ª chamada além da cota é recusada');
select ok(public.portal_asset_rate_hit('logo', '198.51.100.20'), 'cota das fotos esgotada não bloqueia o logotipo');
select ok(public.portal_rate_hit('198.51.100.20'), 'nem o formulário de interesse');
select ok(public.portal_asset_rate_hit('photos', '198.51.100.21'), 'outro endereço tem cota própria');
select is(
  (select array_agg(public.portal_asset_rate_hit('logo', '198.51.100.20')) from generate_series(1, 3)),
  array[true, true, false],
  'logotipo: conta só as próprias chamadas');
select throws_ok($$ select public.portal_asset_rate_hit('outro', '1.1.1.1') $$, '22023', null,
  'tipo de recurso desconhecido é recusado');
reset role;

select ok(
  not exists (select 1 from app_private.public_rate_limits where scope_key like '%198.51%')
  and (select count(*) from app_private.public_rate_limits where scope_key like 'photos:%') = 2
  and (select count(*) from app_private.public_rate_limits where scope_key like 'logo:%') = 1
  and (select hits from app_private.public_rate_limits where scope_key = 'installation') = 1,
  'endereço só como HMAC; fotos e logotipo fora da contagem global do formulário');

-- 3. Período seguinte: a contagem recomeça (janela anterior deslocada para trás).
update app_private.public_rate_limits set window_start = window_start - interval '10 minutes'
where scope_key like 'photos:%';
select pg_temp.act_as('service_role');
select ok(public.portal_asset_rate_hit('photos', '198.51.100.20'), 'após o período, as fotos voltam a ser servidas');
reset role;

-- 4. Ajuste por SQL e ausência de regra.
update app_private.public_rate_limit_rules set max_hits = 100000 where scope = 'photos_origin';
select pg_temp.act_as('service_role');
select ok(public.portal_asset_rate_hit('photos', '198.51.100.20'), 'cota ajustada por SQL vale na hora');
reset role;
delete from app_private.public_rate_limit_rules where scope = 'logo_origin';
select pg_temp.act_as('service_role');
select ok(not public.portal_asset_rate_hit('logo', '198.51.100.22'), 'sem regra, o pedido é recusado');
reset role;

-- 5. Retenção em lote: janelas com mais de um dia saem aos poucos, sem apagar as atuais.
insert into app_private.public_rate_limits (scope_key, window_start, hits)
select 'photos:' || encode(sha256(g::text::bytea), 'hex'), now() - interval '2 days' - g * interval '1 minute', 1
from generate_series(1, 150) g;
select pg_temp.act_as('service_role');
select ok(public.portal_asset_rate_hit('photos', '198.51.100.30'), 'contagem segue normal com janelas vencidas na tabela');
reset role;
select is((select count(*)::int from app_private.public_rate_limits where window_start < now() - interval '1 day'), 50,
  'limpeza remove no máximo 100 janelas vencidas por chamada');
select ok(exists (select 1 from app_private.public_rate_limits where scope_key like 'photos:%' and window_start > now() - interval '1 day'),
  'janelas atuais não são removidas');

select * from finish();
rollback;
