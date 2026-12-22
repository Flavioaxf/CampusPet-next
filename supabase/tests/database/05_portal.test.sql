-- pgTAP: invariantes e superfície da E5 (configuração institucional, fuso, projeções públicas,
-- rate limit e idempotência pública). Fluxos HTTP (Edge Functions, honeypot, URLs assinadas,
-- logotipo) ficam em tests/integration/portal.test.ts.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(67);

create function pg_temp.act_as(p_role text, p_sub uuid default null) returns void language plpgsql as $$
begin
  execute format('set local role %I', p_role);
  perform set_config('request.jwt.claims',
    jsonb_strip_nulls(jsonb_build_object('role', p_role, 'sub', p_sub))::text, true);
end;
$$;
grant execute on function pg_temp.act_as(text, uuid) to anon, authenticated, service_role;

insert into auth.users (id, instance_id, aud, role, email, created_at, updated_at, last_sign_in_at) values
  ('00000000-0000-4000-8000-0000000005a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'e5m@exemplo.test', now(), now(), now()),
  ('00000000-0000-4000-8000-0000000005b1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'e5v@exemplo.test', now(), now(), now());
insert into app_private.profiles (id, display_name, role, active) values
  ('00000000-0000-4000-8000-0000000005a1', 'Gestor E5', 'manager', true),
  ('00000000-0000-4000-8000-0000000005b1', 'Voluntário E5', 'volunteer', true);

-- Fixtures: um animal publicado e elegível (com foto) e um publicado mas em estado crítico.
insert into app_private.animals (id, name, species, sex, adoption_available, internal_notes, location_notes,
                                 created_by, updated_by) values
  ('00000000-0000-4000-8000-0000000005c1', 'Interno Um', 'dog', 'female', true, 'nota interna sigilosa', 'rua sigilosa',
   '00000000-0000-4000-8000-0000000005a1', '00000000-0000-4000-8000-0000000005a1'),
  ('00000000-0000-4000-8000-0000000005c2', 'Interno Dois', 'cat', 'male', true, null, null,
   '00000000-0000-4000-8000-0000000005a1', '00000000-0000-4000-8000-0000000005a1');
insert into app_private.animal_photos (id, animal_id, object_path, mime_type, size_bytes, width, height, created_by) values
  ('00000000-0000-4000-8000-0000000005e1', '00000000-0000-4000-8000-0000000005c1',
   '00000000-0000-4000-8000-0000000005c1/00000000-0000-4000-8000-0000000005e1.png', 'image/png', 10, 1, 1,
   '00000000-0000-4000-8000-0000000005a1'),
  ('00000000-0000-4000-8000-0000000005e2', '00000000-0000-4000-8000-0000000005c1',
   '00000000-0000-4000-8000-0000000005c1/00000000-0000-4000-8000-0000000005e2.png', 'image/png', 10, 1, 1,
   '00000000-0000-4000-8000-0000000005a1'),
  ('00000000-0000-4000-8000-0000000005e3', '00000000-0000-4000-8000-0000000005c2',
   '00000000-0000-4000-8000-0000000005c2/00000000-0000-4000-8000-0000000005e3.png', 'image/png', 10, 1, 1,
   '00000000-0000-4000-8000-0000000005a1');
insert into app_private.animal_publications (id, animal_id, public_name, species, sex, age_group, description,
                                             published, approved_at, approved_by) values
  ('00000000-0000-4000-8000-0000000005d1', '00000000-0000-4000-8000-0000000005c1', 'Pública Um', 'dog', 'female',
   'adult', 'Descrição aprovada', true, now(), '00000000-0000-4000-8000-0000000005a1'),
  ('00000000-0000-4000-8000-0000000005d2', '00000000-0000-4000-8000-0000000005c2', 'Público Dois', 'cat', 'male',
   'juvenile', 'Outra descrição', true, now(), '00000000-0000-4000-8000-0000000005a1');
insert into app_private.publication_photos (publication_id, photo_id, sort_order) values
  ('00000000-0000-4000-8000-0000000005d1', '00000000-0000-4000-8000-0000000005e2', 1),
  ('00000000-0000-4000-8000-0000000005d1', '00000000-0000-4000-8000-0000000005e1', 0),
  ('00000000-0000-4000-8000-0000000005d2', '00000000-0000-4000-8000-0000000005e3', 0);
-- O segundo fica clinicamente inelegível (o gatilho despublica na origem).
update app_private.animals set health_condition = 'critical' where id = '00000000-0000-4000-8000-0000000005c2';

-- 1. Superfície -----------------------------------------------------------------------------
select ok(
  (select bool_and(relrowsecurity) from pg_class
   where oid in ('app_private.institution_settings'::regclass, 'app_private.public_rate_limit_rules'::regclass,
                 'app_private.public_rate_limits'::regclass)),
  'RLS nas tabelas de configuração e rate limit');
select ok(
  not has_table_privilege('anon', 'app_private.institution_settings', 'select,insert,update,delete')
  and not has_table_privilege('authenticated', 'app_private.institution_settings', 'select,insert,update,delete')
  and not has_table_privilege('service_role', 'app_private.institution_settings', 'select,insert,update,delete')
  and not has_table_privilege('anon', 'app_private.public_rate_limits', 'select,insert,update,delete')
  and not has_table_privilege('service_role', 'app_private.public_rate_limits', 'select,insert,update,delete')
  and not has_table_privilege('authenticated', 'app_private.public_rate_limit_rules', 'select,update'),
  'clientes e chave de servidor sem acesso direto às tabelas da E5');
select ok(
  not has_table_privilege('app_api_owner', 'app_private.institution_settings', 'insert,delete'),
  'o dono das RPCs não cria nem apaga a configuração');
select results_eq(
  $$ select count(*)::integer, bool_or(portal_enabled or institution_enabled or donations_enabled or showcase_enabled
            or form_enabled or whatsapp_enabled or transparency_enabled or public_indicators_enabled), min(timezone)
     from app_private.institution_settings $$,
  $$ values (1, false, 'America/Fortaleza') $$,
  'singleton com todas as seções públicas desligadas e fuso inicial America/Fortaleza');
select throws_ok(
  $$ insert into app_private.institution_settings (id) values (2) $$,
  '23514', null, 'segunda linha de configuração recusada');
select throws_ok(
  $$ delete from app_private.institution_settings $$,
  '42501', 'append_only', 'configuração não pode ser apagada');
select ok(
  has_function_privilege('anon', 'public.portal_config()', 'execute')
  and has_function_privilege('anon', 'public.portal_showcase(text, text, text, integer, integer)', 'execute')
  and has_function_privilege('anon', 'public.portal_animal_get(uuid)', 'execute')
  and has_function_privilege('anon', 'public.portal_transparency(date, date)', 'execute')
  and has_function_privilege('authenticated', 'public.portal_config()', 'execute'),
  'projeções públicas executáveis por anônimo e autenticado');
select ok(
  not has_function_privilege('anon', 'public.portal_interest_receive(uuid, uuid, text, text, text, text, text)', 'execute')
  and not has_function_privilege('authenticated', 'public.portal_interest_receive(uuid, uuid, text, text, text, text, text)', 'execute')
  and not has_function_privilege('anon', 'public.portal_rate_hit(text)', 'execute')
  and not has_function_privilege('authenticated', 'public.portal_rate_hit(text)', 'execute')
  and not has_function_privilege('anon', 'public.portal_photo_paths(uuid[], boolean)', 'execute')
  and not has_function_privilege('authenticated', 'public.portal_photo_paths(uuid[], boolean)', 'execute')
  and not has_function_privilege('anon', 'public.portal_logo()', 'execute'),
  'recepção, rate limit, caminhos de fotos e logotipo: inacessíveis diretamente pelos clientes');
select ok(
  has_function_privilege('service_role', 'public.portal_interest_receive(uuid, uuid, text, text, text, text, text)', 'execute')
  and has_function_privilege('service_role', 'public.portal_rate_hit(text)', 'execute')
  and has_function_privilege('service_role', 'public.portal_photo_paths(uuid[], boolean)', 'execute')
  and has_function_privilege('service_role', 'public.portal_logo()', 'execute')
  and not has_function_privilege('service_role', 'public.institution_settings_update(bigint, jsonb)', 'execute'),
  'funções dedicadas somente para a chave de servidor das Edge Functions');
select ok(
  not has_function_privilege('anon', 'public.institution_settings_update(bigint, jsonb)', 'execute')
  and not has_function_privilege('anon', 'public.institution_identity()', 'execute')
  and has_function_privilege('authenticated', 'public.institution_settings_update(bigint, jsonb)', 'execute'),
  'configuração e identidade do painel só para autenticados');
select is_empty(
  $$ select p.proname from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
     where p.pronamespace = 'public'::regnamespace and a.grantee = 0
       and (p.proname like 'portal\_%' or p.proname like 'institution\_%') $$,
  'PUBLIC não executa nenhuma função do portal ou da configuração');
select is(
  (select count(*)::integer from pg_proc p where p.pronamespace in ('public'::regnamespace, 'app_private'::regnamespace)
     and (p.proname like 'portal\_%' or p.proname like 'institution\_%') and p.proowner <> 'app_api_owner'::regrole),
  0, 'funções da E5 pertencem a app_api_owner');
select results_eq(
  $$ select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'institution-brand' $$,
  $$ values (false, 5242880::bigint, array['image/jpeg', 'image/png']) $$,
  'bucket do logotipo privado, 5 MB, JPEG/PNG');
select is_empty(
  $$ select policyname from pg_policies where schemaname = 'storage' and tablename = 'objects'
       and (qual ilike '%institution-brand%' or with_check ilike '%institution-brand%') $$,
  'nenhuma política de Storage para clientes no bucket do logotipo');

-- 2. Validações e fuso -------------------------------------------------------------------------
select results_eq(
  $$ select app_private.contrast_with_white('#185a42'), app_private.contrast_with_white('#767676'),
            app_private.contrast_with_white('#ffff00') $$,
  $$ values (8.14::numeric, 4.54::numeric, 1.07::numeric) $$,
  'razão de contraste WCAG com o branco');
update app_private.institution_settings set timezone = 'Pacific/Kiritimati';
select is(app_private.institution_today(), (now() at time zone 'Pacific/Kiritimati')::date,
  'institution_today segue o fuso configurado (UTC+14)');
update app_private.institution_settings set timezone = 'Pacific/Pago_Pago';
select is(app_private.institution_today(), (now() at time zone 'Pacific/Pago_Pago')::date,
  'institution_today segue o fuso configurado (UTC-11)');
update app_private.institution_settings set timezone = 'America/Fortaleza';
select throws_ok($$ select app_private.validate_timezone('Marte/Olimpo') $$, '22023', 'invalid_timezone',
  'fuso inexistente recusado');
select throws_ok(
  $$ select app_private.validate_social_links('[{"label":"X","url":"javascript:alert(1)"}]') $$,
  '22023', 'invalid_social_links', 'link de rede social sem https recusado');
select throws_ok(
  $$ select app_private.validate_social_links('[{"label":"X","url":"https://user:pw@exemplo.test/a"}]') $$,
  '22023', 'invalid_social_links', 'link com credenciais embutidas recusado');
select is(
  app_private.validate_general_contacts('{"email":"Contato@Exemplo.test","phone":"(84) 3333-0000"}'),
  '{"email":"contato@exemplo.test","phone":"8433330000"}'::jsonb, 'contatos gerais normalizados');
select is(
  app_private.validate_general_contacts('{"phone":"+351 912-345-678"}'),
  '{"phone":"+351912345678"}'::jsonb, 'telefone geral conserva o + do código do país (B-53)');
select throws_ok(
  $$select app_private.validate_general_contacts('{"phone":"55+84999990000"}')$$,
  '22023', 'invalid_contact_phone', 'telefone geral recusa + fora do começo (B-53)');
select throws_ok($$ select app_private.validate_general_contacts('{"cpf":"1"}') $$, '22023', 'invalid_payload',
  'campo de contato não previsto recusado');

-- 3. Atualização pelo gestor ---------------------------------------------------------------------
create temp table v_settings as select
  '{"name":"Instituição Fictícia","description":"Descrição fictícia","primary_color":"#185a42",
    "secondary_color":"#134734","general_contacts":{"email":"contato@exemplo.test"},
    "whatsapp_number":"5584999990000","social_links":[{"label":"Site","url":"https://exemplo.test"}],
    "donation_info":"Doações pelo e-mail.","timezone":"America/Fortaleza","portal_enabled":true,
    "institution_enabled":false,"donations_enabled":false,"showcase_enabled":false,"form_enabled":false,
    "whatsapp_enabled":false,"transparency_enabled":false,"public_indicators_enabled":false}'::jsonb as v;
grant select on v_settings to authenticated, anon;

select pg_temp.act_as('authenticated', '00000000-0000-4000-8000-0000000005b1');
select throws_ok($$ select public.institution_settings_update(1, (select v from v_settings)) $$,
  '42501', 'not_authorized', 'voluntário não altera configurações');
reset role;
select pg_temp.act_as('anon');
select throws_ok($$ select public.institution_settings_update(1, (select v from v_settings)) $$,
  '42501', null, 'público não altera configurações');
reset role;
select pg_temp.act_as('authenticated', '00000000-0000-4000-8000-0000000005a1');
select throws_ok(
  $$ select public.institution_settings_update(1, (select v || '{"primary_color":"#ffff00"}' from v_settings)) $$,
  '22023', 'invalid_color_contrast', 'cor sem contraste recusada');
select throws_ok(
  $$ select public.institution_settings_update(1, (select v || '{"whatsapp_enabled":true,"whatsapp_number":null}' from v_settings)) $$,
  '22023', 'whatsapp_number_required', 'WhatsApp ativo exige número');
select throws_ok(
  $$ select public.institution_settings_update(1, (select v || '{"donations_enabled":true,"donation_info":null}' from v_settings)) $$,
  '22023', 'donation_info_required', 'Como ajudar ativo exige informações');
select throws_ok(
  $$ select public.institution_settings_update(1, (select v || '{"logo_path":"x"}' from v_settings)) $$,
  '22023', 'invalid_payload', 'campo não editável recusado');
select is(public.institution_settings_update(1, (select v from v_settings)), 2::bigint, 'gestor atualiza (versão 2)');
select throws_ok($$ select public.institution_settings_update(1, (select v from v_settings)) $$,
  'PT409', 'version_conflict', 'versão desatualizada recusada');
reset role;
select ok(
  (select changes ? 'fields' and changes::text not like '%contato@exemplo.test%' and changes::text not like '%5584999990000%'
   from app_private.audit_events where action = 'institution_settings.updated' order by occurred_at desc limit 1),
  'auditoria registra campos alterados sem copiar contatos');

-- 4. Projeções públicas ----------------------------------------------------------------------------
update app_private.institution_settings set portal_enabled = false;
select pg_temp.act_as('anon');
select is(public.portal_config(), '{"portal_enabled": false}'::jsonb, 'portal desligado: nenhuma informação da organização');
select throws_ok($$ select * from public.portal_showcase() $$, 'PT404', 'portal_unavailable',
  'vitrine recusada com portal desligado');
reset role;
update app_private.institution_settings set portal_enabled = true;
select pg_temp.act_as('anon');
select ok(
  (select c ->> 'name' = 'Instituição Fictícia' and not c ? 'contacts' and not c ? 'description'
          and not c ? 'donation_info' and not c::text like '%5584999990000%'
   from public.portal_config() c),
  'portal ativo com seção institucional desligada: só identidade de cabeçalho');
select throws_ok($$ select * from public.portal_showcase() $$, 'PT404', 'portal_unavailable',
  'vitrine desligada recusada na origem');
reset role;
update app_private.institution_settings set institution_enabled = true, showcase_enabled = true;
select pg_temp.act_as('anon');
select ok(
  (select (c -> 'contacts' ->> 'email') = 'contato@exemplo.test' and not c::text like '%5584999990000%'
   from public.portal_config() c),
  'seção institucional ativa expõe contatos gerais, nunca o WhatsApp de adoção');
select results_eq(
  $$ select publication_id, public_name, photo_count, total_count from public.portal_showcase() $$,
  $$ values ('00000000-0000-4000-8000-0000000005d1'::uuid, 'Pública Um', 2, 1::bigint) $$,
  'vitrine traz só a publicação elegível (crítico excluído)');
select is_empty($$ select * from public.portal_showcase('cat') $$, 'filtro de espécie aplicado');
select throws_ok($$ select * from public.portal_showcase(null, null, 'bebe') $$, '22023', 'invalid_age_group',
  'faixa etária fora do domínio recusada');
select results_eq(
  $$ select public_name, description, form_available, whatsapp_number
     from public.portal_animal_get('00000000-0000-4000-8000-0000000005d1') $$,
  $$ values ('Pública Um', 'Descrição aprovada', false, null::text) $$,
  'perfil público com canais desligados');
select throws_ok($$ select * from public.portal_animal_get('00000000-0000-4000-8000-0000000005d2') $$,
  'PT404', 'portal_unavailable', 'perfil de animal inelegível recusado por identificador direto');
reset role;
select is_empty(
  $$ select r.data_type from information_schema.routines r
     join information_schema.parameters p on p.specific_name = r.specific_name
     where r.routine_schema = 'public' and r.routine_name = 'portal_animal_get' and p.parameter_mode = 'OUT'
       and p.parameter_name in ('animal_id', 'name', 'internal_notes', 'location_notes', 'health_condition',
                                'created_by', 'approved_by') $$,
  'perfil público sem campos internos');
update app_private.institution_settings set whatsapp_enabled = true;
select pg_temp.act_as('anon');
select is((select whatsapp_number from public.portal_animal_get('00000000-0000-4000-8000-0000000005d1')),
  '5584999990000', 'WhatsApp de adoção só no perfil elegível com o canal ativo');
select throws_ok($$ select public.portal_transparency('2026-01-01', '2026-12-01') $$, 'PT404', 'portal_unavailable',
  'transparência desligada recusada na origem');
reset role;
update app_private.institution_settings set transparency_enabled = true;
create temp table v_today as select app_private.institution_today() as d;
grant select on v_today to anon;
select pg_temp.act_as('anon');
select ok(
  (select t ? 'financial' and not t ? 'indicators' and not (t -> 'financial') ? 'pending_entries'
          and not (t -> 'financial') ? 'material_estimated_active'
   from public.portal_transparency('2026-01-01', '2026-12-01') t),
  'transparência: só agregados financeiros autorizados, sem pendências nem estimativas');
select is((public.portal_transparency('2026-01-01', '2999-01-01') ->> 'to')::date, (select d from v_today),
  'fim do período limitado à data institucional');
select is(
  (select array[(t ->> 'from')::date, (t ->> 'to')::date] from public.portal_transparency() t),
  (select array[date_trunc('year', d)::date, d] from v_today),
  'sem período: padrão do início do ano institucional até hoje, calculado no servidor');

-- 5. Funções da chave de servidor ---------------------------------------------------------------------
reset role;
select pg_temp.act_as('service_role');
select is(
  (select array_agg(public.portal_rate_hit('198.51.100.7')) from generate_series(1, 11)),
  array[true, true, true, true, true, true, true, true, true, true, false],
  'rate limit por origem: a 11ª tentativa na janela é recusada');
select ok(public.portal_rate_hit('198.51.100.8'), 'outra origem tem contagem própria');
reset role;
select ok(
  not exists (select 1 from app_private.public_rate_limits where scope_key like '%198.51%')
  and exists (select 1 from app_private.public_rate_limits where scope_key = 'installation' and hits = 12),
  'origem guardada apenas como HMAC; contagem por instalação inclui todas as tentativas');
select pg_temp.act_as('service_role');
select throws_ok(
  $$ select public.portal_interest_receive('00000000-0000-4000-8000-0000000005d1', gen_random_uuid(),
       'Pessoa', 'p@exemplo.test', null, null, '2026-12-v1') $$,
  'PT404', 'portal_unavailable', 'formulário desligado recusa a recepção');
reset role;
update app_private.institution_settings set form_enabled = true;
select pg_temp.act_as('service_role');
select is(
  public.portal_interest_receive('00000000-0000-4000-8000-0000000005d1', '00000000-0000-4000-8000-00000000f501',
    'Pessoa Fictícia', 'p@exemplo.test', null, 'Olá', '2026-12-v1'),
  '{"status": "received"}'::jsonb, 'recepção responde de forma genérica, sem PII nem identificador');
select is(
  public.portal_interest_receive('00000000-0000-4000-8000-0000000005d1', '00000000-0000-4000-8000-00000000f501',
    'Pessoa Fictícia', 'p@exemplo.test', null, 'Olá', '2026-12-v1'),
  '{"status": "received"}'::jsonb, 'reenvio com a mesma chave e conteúdo: mesma resposta');
select throws_ok(
  $$ select public.portal_interest_receive('00000000-0000-4000-8000-0000000005d1', '00000000-0000-4000-8000-00000000f501',
       'Outra Pessoa', 'p@exemplo.test', null, 'Olá', '2026-12-v1') $$,
  'PT409', 'idempotency_key_reused', 'mesma chave com outro conteúdo recusada');
reset role;
select is((select count(*)::integer from app_private.adoption_requests
           where animal_id = '00000000-0000-4000-8000-0000000005c1'), 1, 'sem duplicidade de solicitação');
-- Idempotência independente da rede: a recepção não recebe origem, e a chave fica num escopo fixo.
select ok(
  (select not exists (select 1 from unnest(p.proargnames) n where n ~ '(origin|ip|forward)')
   from pg_proc p where p.oid = 'public.portal_interest_receive(uuid, uuid, text, text, text, text, text)'::regprocedure)
  and (select array_agg(distinct k.actor_scope) from app_private.idempotency_keys k
       where k.request_key = '00000000-0000-4000-8000-00000000f501') = array['public:adoption_interest'],
  'idempotência pública não depende da origem: sem parâmetro de rede e escopo fixo da instalação');
-- Janela contada da confirmação: `created_at` regravado com o relógio real no fim da recepção.
select ok(
  (select k.created_at > now() from app_private.idempotency_keys k
   where k.actor_scope = 'public:adoption_interest' and k.request_key = '00000000-0000-4000-8000-00000000f501'),
  'janela pública começa na confirmação, não no início da transação');
update app_private.idempotency_keys set created_at = now() - interval '24 hours 1 minute'
where actor_scope = 'public:adoption_interest' and request_key = '00000000-0000-4000-8000-00000000f501';
select pg_temp.act_as('service_role');
select is(
  public.portal_interest_receive('00000000-0000-4000-8000-0000000005d1', '00000000-0000-4000-8000-00000000f501',
    'Pessoa Fictícia', 'p@exemplo.test', null, 'Olá', '2026-12-v1'),
  '{"status": "received"}'::jsonb, 'no limite das 24 h (margem de commit) a chave ainda deduplica');
reset role;
select is((select count(*)::integer from app_private.adoption_requests
           where animal_id = '00000000-0000-4000-8000-0000000005c1'), 1, 'ainda sem duplicidade no limite da janela');
update app_private.idempotency_keys set created_at = now() - interval '25 hours'
where actor_scope = 'public:adoption_interest' and request_key = '00000000-0000-4000-8000-00000000f501';
select pg_temp.act_as('service_role');
select public.portal_interest_receive('00000000-0000-4000-8000-0000000005d1', '00000000-0000-4000-8000-00000000f501',
  'Pessoa Fictícia', 'p@exemplo.test', null, 'Olá', '2026-12-v1');
reset role;
select is((select count(*)::integer from app_private.adoption_requests
           where animal_id = '00000000-0000-4000-8000-0000000005c1'), 2,
  'após 24 h a chave pública expira e deixa de deduplicar');
select pg_temp.act_as('service_role');
select throws_ok(
  $$ select public.portal_interest_receive('00000000-0000-4000-8000-0000000005d2', gen_random_uuid(),
       'Pessoa', 'p@exemplo.test', null, null, '2026-12-v1') $$,
  'PT404', 'portal_unavailable', 'animal inelegível não recebe interesse');
select results_eq(
  $$ select sort_order, object_path from public.portal_photo_paths(
       array['00000000-0000-4000-8000-0000000005d1', '00000000-0000-4000-8000-0000000005d2']::uuid[], false) $$,
  $$ values (0::smallint, '00000000-0000-4000-8000-0000000005c1/00000000-0000-4000-8000-0000000005e1.png') $$,
  'caminhos só da capa de publicações elegíveis');
create temp table v_rev as
  select revision from public.portal_photo_paths(array['00000000-0000-4000-8000-0000000005d1']::uuid[], false);
reset role;
grant select on v_rev to service_role;
update app_private.animals set location_notes = 'Mudança interna qualquer' where id = '00000000-0000-4000-8000-0000000005c1';
select pg_temp.act_as('service_role');
select isnt(
  (select revision from public.portal_photo_paths(array['00000000-0000-4000-8000-0000000005d1']::uuid[], false)),
  (select revision from v_rev),
  'revisão da emissão muda com o estado do animal: URL assinada no intervalo é descartada');
reset role;
update app_private.institution_settings set showcase_enabled = false;
select pg_temp.act_as('service_role');
select is_empty(
  $$ select * from public.portal_photo_paths(array['00000000-0000-4000-8000-0000000005d1']::uuid[], true) $$,
  'vitrine desligada: nenhum caminho para nova URL');
select is_empty($$ select * from public.portal_logo() $$, 'sem logotipo cadastrado, nada a servir');

select * from finish();
rollback;
