-- pgTAP: aparência do portal (Fase B, B-23). Superfície, validação, independência das flags do
-- portal, capa presa à versão da publicação (volta à padrão quando perde a validade) e caminho da
-- capa só para a chave de servidor. Emissão HTTP da URL fica em tests/integration/portal.test.ts.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(46);

create function pg_temp.act_as(p_role text, p_sub uuid default null) returns void language plpgsql as $$
begin
  execute format('set local role %I', p_role);
  perform set_config('request.jwt.claims',
    jsonb_strip_nulls(jsonb_build_object('role', p_role, 'sub', p_sub))::text, true);
end;
$$;
grant execute on function pg_temp.act_as(text, uuid) to anon, authenticated, service_role;

insert into auth.users (id, instance_id, aud, role, email, created_at, updated_at, last_sign_in_at) values
  ('00000000-0000-4000-8000-0000000006a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b21m@exemplo.test', now(), now(), now()),
  ('00000000-0000-4000-8000-0000000006b1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b21v@exemplo.test', now(), now(), now());
insert into app_private.profiles (id, display_name, role, active) values
  ('00000000-0000-4000-8000-0000000006a1', 'Gestor B21', 'manager', true),
  ('00000000-0000-4000-8000-0000000006b1', 'Voluntário B21', 'volunteer', true);

-- Fixtures: um animal publicado e elegível com duas fotos; outro publicado mas inelegível.
insert into app_private.animals (id, name, species, sex, adoption_available, created_by, updated_by) values
  ('00000000-0000-4000-8000-0000000006c1', 'Interno Capa', 'dog', 'female', true,
   '00000000-0000-4000-8000-0000000006a1', '00000000-0000-4000-8000-0000000006a1'),
  ('00000000-0000-4000-8000-0000000006c2', 'Interno Outro', 'cat', 'male', true,
   '00000000-0000-4000-8000-0000000006a1', '00000000-0000-4000-8000-0000000006a1');
insert into app_private.animal_photos (id, animal_id, object_path, mime_type, size_bytes, width, height, created_by) values
  ('00000000-0000-4000-8000-0000000006e1', '00000000-0000-4000-8000-0000000006c1',
   '00000000-0000-4000-8000-0000000006c1/00000000-0000-4000-8000-0000000006e1.png', 'image/png', 10, 1, 1,
   '00000000-0000-4000-8000-0000000006a1'),
  ('00000000-0000-4000-8000-0000000006e2', '00000000-0000-4000-8000-0000000006c1',
   '00000000-0000-4000-8000-0000000006c1/00000000-0000-4000-8000-0000000006e2.png', 'image/png', 10, 1, 1,
   '00000000-0000-4000-8000-0000000006a1'),
  ('00000000-0000-4000-8000-0000000006e3', '00000000-0000-4000-8000-0000000006c2',
   '00000000-0000-4000-8000-0000000006c2/00000000-0000-4000-8000-0000000006e3.png', 'image/png', 10, 1, 1,
   '00000000-0000-4000-8000-0000000006a1'),
  -- Foto do animal que não foi aprovada na publicação.
  ('00000000-0000-4000-8000-0000000006e4', '00000000-0000-4000-8000-0000000006c1',
   '00000000-0000-4000-8000-0000000006c1/00000000-0000-4000-8000-0000000006e4.png', 'image/png', 10, 1, 1,
   '00000000-0000-4000-8000-0000000006a1');
insert into app_private.animal_publications (id, animal_id, public_name, species, sex, age_group, description,
                                             published, approved_at, approved_by) values
  ('00000000-0000-4000-8000-0000000006d1', '00000000-0000-4000-8000-0000000006c1', 'Capa Pública', 'dog', 'female',
   'adult', 'Descrição aprovada', true, now(), '00000000-0000-4000-8000-0000000006a1'),
  ('00000000-0000-4000-8000-0000000006d2', '00000000-0000-4000-8000-0000000006c2', 'Outro Público', 'cat', 'male',
   'juvenile', 'Outra descrição', true, now(), '00000000-0000-4000-8000-0000000006a1');
insert into app_private.publication_photos (publication_id, photo_id, sort_order) values
  ('00000000-0000-4000-8000-0000000006d1', '00000000-0000-4000-8000-0000000006e1', 0),
  ('00000000-0000-4000-8000-0000000006d1', '00000000-0000-4000-8000-0000000006e2', 1),
  ('00000000-0000-4000-8000-0000000006d2', '00000000-0000-4000-8000-0000000006e3', 0);
update app_private.animals set health_condition = 'critical' where id = '00000000-0000-4000-8000-0000000006c2';

create temp table v_pub as
  select version from app_private.animal_publications where id = '00000000-0000-4000-8000-0000000006d1';
grant select on v_pub to authenticated, service_role;

-- Aparência válida com a segunda foto (sort_order 1) como capa.
create function pg_temp.look(p_extra jsonb default '{}'::jsonb) returns jsonb language sql as $$
  select jsonb_build_object('model', 'photo', 'headline', 'Todo encontro pode virar lar.', 'focus_y', 30,
    'cover_mode', 'photo', 'cover_publication_id', '00000000-0000-4000-8000-0000000006d1',
    'cover_publication_version', (select version from v_pub),
    'cover_photo_id', '00000000-0000-4000-8000-0000000006e2') || p_extra
$$;
grant execute on function pg_temp.look(jsonb) to authenticated;

-- 1. Superfície ----------------------------------------------------------------------------------
select ok((select relrowsecurity from pg_class where oid = 'app_private.portal_appearance'::regclass),
  'RLS na tabela de aparência');
select ok(
  not has_table_privilege('anon', 'app_private.portal_appearance', 'select,insert,update,delete')
  and not has_table_privilege('authenticated', 'app_private.portal_appearance', 'select,insert,update,delete')
  and not has_table_privilege('service_role', 'app_private.portal_appearance', 'select,insert,update,delete')
  and not has_table_privilege('app_api_owner', 'app_private.portal_appearance', 'insert,delete'),
  'sem acesso direto à aparência; o dono das RPCs não cria nem apaga');
select ok(
  has_function_privilege('authenticated', 'public.portal_appearance_update(bigint, jsonb)', 'execute')
  and has_function_privilege('authenticated', 'public.portal_appearance_get()', 'execute')
  and has_function_privilege('authenticated', 'public.portal_cover_candidates()', 'execute')
  and not has_function_privilege('anon', 'public.portal_appearance_update(bigint, jsonb)', 'execute')
  and not has_function_privilege('anon', 'public.portal_cover_candidates()', 'execute')
  and not has_function_privilege('anon', 'public.portal_appearance_get()', 'execute'),
  'aparência e candidatas só para autenticados');
select ok(
  has_function_privilege('service_role', 'public.portal_cover_path()', 'execute')
  and not has_function_privilege('anon', 'public.portal_cover_path()', 'execute')
  and not has_function_privilege('authenticated', 'public.portal_cover_path()', 'execute'),
  'caminho da capa só para a chave de servidor');
select ok(
  not has_function_privilege('anon', 'app_private.portal_cover_effective()', 'execute')
  and not has_function_privilege('authenticated', 'app_private.portal_cover_effective()', 'execute')
  and not has_function_privilege('service_role', 'app_private.portal_cover_effective()', 'execute'),
  'cálculo interno da capa inacessível aos clientes');
select results_eq(
  $$ select model, headline, cover_mode, focus_y, version from app_private.portal_appearance $$,
  $$ values ('classic', null::text, 'default', 50::smallint, 1::bigint) $$,
  'aparência inicial: Clássico, capa padrão, enquadramento central');
select throws_ok($$ delete from app_private.portal_appearance $$, null, null, 'aparência não pode ser apagada');

-- 2. Permissões por perfil -------------------------------------------------------------------------
select pg_temp.act_as('authenticated', '00000000-0000-4000-8000-0000000006b1');
select throws_ok($$ select public.portal_appearance_update(1, pg_temp.look()) $$, '42501', 'not_authorized',
  'voluntário não altera a aparência');
select throws_ok($$ select * from public.portal_cover_candidates() $$, '42501', 'not_authorized',
  'voluntário não consulta candidatas à capa');
select throws_ok($$ select * from public.portal_appearance_get() $$, '42501', 'not_authorized',
  'voluntário não lê a aparência pelo painel');
reset role;
select pg_temp.act_as('anon');
select throws_ok($$ select * from public.portal_cover_path() $$, '42501', null, 'público não obtém o caminho da capa');
reset role;

-- 3. Validação -------------------------------------------------------------------------------------
select pg_temp.act_as('authenticated', '00000000-0000-4000-8000-0000000006a1');
select results_eq(
  $$ select publication_id, photo_id from public.portal_cover_candidates() $$,
  $$ values ('00000000-0000-4000-8000-0000000006d1'::uuid, '00000000-0000-4000-8000-0000000006e1'::uuid),
            ('00000000-0000-4000-8000-0000000006d1'::uuid, '00000000-0000-4000-8000-0000000006e2'::uuid) $$,
  'candidatas: só fotos aprovadas de publicações elegíveis');
select throws_ok($$ select public.portal_appearance_update(1, pg_temp.look('{"model":"dark"}')) $$,
  '22023', 'invalid_portal_model', 'modelo fora da lista recusado');
select throws_ok($$ select public.portal_appearance_update(1, pg_temp.look(jsonb_build_object('headline', repeat('a', 61)))) $$,
  '22023', 'invalid_headline', 'frase acima de 60 caracteres recusada');
select throws_ok($$ select public.portal_appearance_update(1, pg_temp.look('{"focus_y":101}')) $$,
  '22023', 'invalid_focus', 'enquadramento acima de 100 recusado');
select throws_ok($$ select public.portal_appearance_update(1, pg_temp.look('{"focus_y":"50"}')) $$,
  '22023', 'invalid_focus', 'enquadramento precisa ser número');
select throws_ok($$ select public.portal_appearance_update(1, pg_temp.look('{"focus_y":12.5}')) $$,
  '22023', 'invalid_focus', 'enquadramento precisa ser inteiro');
select throws_ok($$ select public.portal_appearance_update(1, pg_temp.look('{"portal_enabled":true}')) $$,
  '22023', 'invalid_payload', 'aparência não aceita flags do portal');
select throws_ok(
  $$ select public.portal_appearance_update(1, pg_temp.look('{"cover_photo_id":"00000000-0000-4000-8000-0000000006e4"}')) $$,
  'PT409', 'cover_not_eligible', 'foto não aprovada na publicação recusada');
select throws_ok(
  $$ select public.portal_appearance_update(1, pg_temp.look(jsonb_build_object('cover_publication_version', (select version from v_pub) + 1))) $$,
  'PT409', 'cover_not_eligible', 'versão da publicação diferente da atual recusada');
select throws_ok(
  $$ select public.portal_appearance_update(1, pg_temp.look('{"cover_publication_id":"00000000-0000-4000-8000-0000000006d2","cover_photo_id":"00000000-0000-4000-8000-0000000006e3"}')) $$,
  'PT409', 'cover_not_eligible', 'foto de animal inelegível recusada');
select throws_ok(
  $$ select public.portal_appearance_update(1, pg_temp.look('{"cover_mode":"none"}')) $$,
  '22023', 'invalid_cover', 'capa sem foto não aceita foto escolhida');
select throws_ok(
  $$ select public.portal_appearance_update(1, '{"model":"classic","focus_y":50,"cover_mode":"photo"}') $$,
  '22023', 'invalid_cover', 'capa com foto exige publicação, versão e foto');

-- 4. Gravação --------------------------------------------------------------------------------------
select is(public.portal_appearance_update(1, pg_temp.look()), 2::bigint, 'gestor publica a aparência (versão 2)');
select throws_ok($$ select public.portal_appearance_update(1, pg_temp.look()) $$, 'PT409', 'version_conflict',
  'versão desatualizada recusada');
select is(public.portal_appearance_update(2, pg_temp.look()), 2::bigint, 'sem mudança, mesma versão');
select results_eq($$ select cover_valid, model from public.portal_appearance_get() $$,
  $$ values (true, 'photo') $$, 'painel informa capa escolhida válida');
select results_eq($$ select cover_publication_version from public.portal_appearance_get() $$,
  $$ select version from v_pub $$, 'painel recebe a versão gravada da publicação (comparada com as candidatas)');
reset role;
select ok(
  (select changes ->> 'cover_mode' = 'photo' and changes::text not like '%encontro%'
   from app_private.audit_events where action = 'portal_appearance.updated' order by occurred_at desc limit 1),
  'auditoria registra campos, modelo e capa, sem o texto da frase');
select results_eq(
  $$ select portal_enabled, showcase_enabled, version from app_private.institution_settings $$,
  $$ values (false, false, 1::bigint) $$,
  'publicar a aparência não liga o portal nem altera as configurações');

-- 5. Leitura pública -------------------------------------------------------------------------------
select pg_temp.act_as('anon');
select is(public.portal_config(), '{"portal_enabled": false}'::jsonb,
  'portal desligado: só a entrada neutra, sem aparência');
reset role;
update app_private.institution_settings set portal_enabled = true;
select pg_temp.act_as('anon');
select is(public.portal_config() -> 'appearance' -> 'cover', '{"mode": "default"}'::jsonb,
  'vitrine desligada: capa padrão');
reset role;
update app_private.institution_settings set showcase_enabled = true;
select pg_temp.act_as('anon');
select is(public.portal_config() -> 'appearance',
  '{"model": "photo", "headline": "Todo encontro pode virar lar.", "focus_y": 30,
    "cover": {"mode": "photo", "publication_id": "00000000-0000-4000-8000-0000000006d1", "public_name": "Capa Pública",
              "revision": 2}}'::jsonb,
  'portal e vitrine ativos: modelo, frase, enquadramento e capa escolhida, com a revisão da aparência');
reset role;
select pg_temp.act_as('service_role');
select results_eq($$ select object_path, appearance_version from public.portal_cover_path() $$,
  $$ values ('00000000-0000-4000-8000-0000000006c1/00000000-0000-4000-8000-0000000006e2.png', 2::bigint) $$,
  'caminho da capa para a emissão do link de 300 s, com a mesma revisão da configuração pública');
reset role;

-- 6. Perda de validade e regra da E3 ----------------------------------------------------------------
update app_private.animals set publication_suspended = true where id = '00000000-0000-4000-8000-0000000006c1';
select is((select published from app_private.animal_publications where id = '00000000-0000-4000-8000-0000000006d1'),
  false, 'suspensão despublica na origem');
select pg_temp.act_as('anon');
select is(public.portal_config() -> 'appearance' -> 'cover' ->> 'mode', 'default', 'animal suspenso: capa padrão');
reset role;
select pg_temp.act_as('service_role');
select is_empty($$ select * from public.portal_cover_path() $$, 'animal suspenso: nenhum caminho de capa');
reset role;
update app_private.animals set publication_suspended = false where id = '00000000-0000-4000-8000-0000000006c1';
select pg_temp.act_as('anon');
select is(public.portal_config() -> 'appearance' -> 'cover' ->> 'mode', 'default',
  'retirar a suspensão não republica: continua a capa padrão');
reset role;
update app_private.animal_publications set published = true where id = '00000000-0000-4000-8000-0000000006d1';
select pg_temp.act_as('anon');
select is(public.portal_config() -> 'appearance' -> 'cover' ->> 'mode', 'default',
  'nova publicação muda a versão: a capa antiga não volta sozinha');
reset role;
select pg_temp.act_as('authenticated', '00000000-0000-4000-8000-0000000006a1');
select results_eq($$ select cover_valid from public.portal_appearance_get() $$, $$ values (false) $$,
  'painel avisa que a capa escolhida perdeu a validade');
select ok(public.portal_appearance_update(2, pg_temp.look('{"focus_y":40}')) = 3,
  'mantida a escolha antiga, a gravação de outros campos segue (capa continua padrão)');
select throws_ok(
  $$ select public.portal_appearance_update(3, pg_temp.look(jsonb_build_object('cover_publication_version',
       (select pc.publication_version from public.portal_cover_candidates() pc limit 1) + 5))) $$,
  'PT409', 'cover_not_eligible', 'nova escolha exige a versão atual');
reset role;
select pg_temp.act_as('authenticated', '00000000-0000-4000-8000-0000000006a1');
select is(
  public.portal_appearance_update(3, pg_temp.look(jsonb_build_object('cover_publication_version',
    (select pc.publication_version from public.portal_cover_candidates() pc limit 1)))),
  4::bigint, 'gestora escolhe a foto de novo na versão atual');
reset role;
select pg_temp.act_as('anon');
select is(public.portal_config() -> 'appearance' -> 'cover' ->> 'mode', 'photo', 'capa volta após nova escolha');
reset role;
select pg_temp.act_as('authenticated', '00000000-0000-4000-8000-0000000006a1');
select is(public.portal_appearance_update(4, '{"model":"compact","headline":null,"focus_y":50,"cover_mode":"none"}'),
  5::bigint, 'capa sem foto limpa a escolha');
reset role;
select pg_temp.act_as('anon');
select is(public.portal_config() -> 'appearance' -> 'cover', '{"mode": "none"}'::jsonb, 'capa sem foto publicada');
reset role;

select * from finish();
rollback;
