-- pgTAP: retirada auditada de foto (B-36). Papel e justificativa, recusa com publicação vigente,
-- remoção da publicação retirada e da capa, foto retirada fora da listagem, do acesso, do envio de
-- publicação e da URL pública, repetição sem efeito, registro preservado e limpeza do Storage.
-- A remoção do arquivo pela função `animal-photos` fica em tests/integration/animals.test.ts.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(33);

create function pg_temp.act_as(p_role text, p_sub uuid default null) returns void language plpgsql as $$
begin
  execute format('set local role %I', p_role);
  perform set_config('request.jwt.claims',
    jsonb_strip_nulls(jsonb_build_object('role', p_role, 'sub', p_sub))::text, true);
end;
$$;
grant execute on function pg_temp.act_as(text, uuid) to anon, authenticated, service_role;

insert into auth.users (id, instance_id, aud, role, email, created_at, updated_at, last_sign_in_at) values
  ('00000000-0000-4000-8000-0000000012a1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b36m@exemplo.test', now(), now(), now()),
  ('00000000-0000-4000-8000-0000000012a2', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b36x@exemplo.test', now(), now(), now()),
  ('00000000-0000-4000-8000-0000000012b1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b36v@exemplo.test', now(), now(), now());
insert into app_private.profiles (id, display_name, role, active) values
  ('00000000-0000-4000-8000-0000000012a1', 'Gestor B36', 'manager', true),
  ('00000000-0000-4000-8000-0000000012a2', 'Gestor B36 inativo', 'manager', false),
  ('00000000-0000-4000-8000-0000000012b1', 'Voluntário B36', 'volunteer', true);

-- Animal publicado com duas fotos (f1 na publicação; f2 fora); f3 só no Storage com registro antigo.
insert into app_private.animals (id, name, species, sex, adoption_available, created_by, updated_by) values
  ('00000000-0000-4000-8000-0000000012c1', 'Interno B36', 'dog', 'female', true,
   '00000000-0000-4000-8000-0000000012a1', '00000000-0000-4000-8000-0000000012a1');
insert into storage.objects (bucket_id, name, created_at, metadata) values
  ('animal-photos', '00000000-0000-4000-8000-0000000012c1/00000000-0000-4000-8000-0000000012f1.png', now() - interval '10 days', '{"size": 10, "mimetype": "image/png"}'),
  ('animal-photos', '00000000-0000-4000-8000-0000000012c1/00000000-0000-4000-8000-0000000012f2.png', now() - interval '10 days', '{"size": 10, "mimetype": "image/png"}');
insert into app_private.animal_photos (id, animal_id, object_path, mime_type, size_bytes, width, height, created_by) values
  ('00000000-0000-4000-8000-0000000012e1', '00000000-0000-4000-8000-0000000012c1',
   '00000000-0000-4000-8000-0000000012c1/00000000-0000-4000-8000-0000000012f1.png', 'image/png', 10, 1, 1,
   '00000000-0000-4000-8000-0000000012b1'),
  ('00000000-0000-4000-8000-0000000012e2', '00000000-0000-4000-8000-0000000012c1',
   '00000000-0000-4000-8000-0000000012c1/00000000-0000-4000-8000-0000000012f2.png', 'image/png', 10, 1, 1,
   '00000000-0000-4000-8000-0000000012b1');
insert into app_private.animal_publications (id, animal_id, public_name, species, sex, age_group, description,
                                             published, approved_at, approved_by) values
  ('00000000-0000-4000-8000-0000000012d1', '00000000-0000-4000-8000-0000000012c1', 'Pública B36', 'dog', 'female',
   'adult', 'Descrição aprovada', true, now(), '00000000-0000-4000-8000-0000000012a1');
insert into app_private.publication_photos (publication_id, photo_id, sort_order) values
  ('00000000-0000-4000-8000-0000000012d1', '00000000-0000-4000-8000-0000000012e1', 0);

-- 1. Superfície ----------------------------------------------------------------------------------
select ok(
  has_function_privilege('authenticated', 'public.animal_photo_retire(uuid, text)', 'execute')
  and not has_function_privilege('anon', 'public.animal_photo_retire(uuid, text)', 'execute')
  and not has_function_privilege('service_role', 'public.animal_photo_retire(uuid, text)', 'execute'),
  'retirada executável só por authenticated');
select is_empty(
  $$ select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
     where p.oid = 'public.animal_photo_retire(uuid, text)'::regprocedure and a.grantee = 0 $$,
  'PUBLIC não executa a retirada');
select ok(not has_table_privilege('authenticated', 'app_private.animal_photos', 'update')
          and not has_table_privilege('service_role', 'app_private.animal_photos', 'update'),
  'sem alteração direta da tabela de fotos pelos papéis da API');

-- 2. Papel, conta ativa e justificativa -----------------------------------------------------------
select pg_temp.act_as('authenticated', '00000000-0000-4000-8000-0000000012b1');
select throws_ok($$ select * from public.animal_photo_retire('00000000-0000-4000-8000-0000000012e2', 'Enviada por engano') $$,
  '42501', null, 'voluntário não retira foto');
select pg_temp.act_as('authenticated', '00000000-0000-4000-8000-0000000012a2');
select throws_ok($$ select * from public.animal_photo_retire('00000000-0000-4000-8000-0000000012e2', 'Enviada por engano') $$,
  '42501', null, 'gestor inativo não retira foto');
select pg_temp.act_as('anon');
select throws_ok($$ select * from public.animal_photo_retire('00000000-0000-4000-8000-0000000012e2', 'Enviada por engano') $$,
  '42501', null, 'anônimo não retira foto');

select pg_temp.act_as('authenticated', '00000000-0000-4000-8000-0000000012a1');
select throws_ok($$ select * from public.animal_photo_retire('00000000-0000-4000-8000-0000000012e2', null) $$,
  '22023', 'invalid_retire_reason', 'justificativa obrigatória');
select throws_ok($$ select * from public.animal_photo_retire('00000000-0000-4000-8000-0000000012e2', '   ') $$,
  '22023', 'invalid_retire_reason', 'justificativa em branco recusada');
select throws_ok($$ select * from public.animal_photo_retire('00000000-0000-4000-8000-0000000012e2', 'ab') $$,
  '22023', 'invalid_retire_reason', 'justificativa curta demais recusada');
select throws_ok($$ select * from public.animal_photo_retire('00000000-0000-4000-8000-0000000012e2', repeat('x', 501)) $$,
  '22023', 'invalid_retire_reason', 'justificativa longa demais recusada');
select throws_ok($$ select * from public.animal_photo_retire(gen_random_uuid(), 'Enviada por engano') $$,
  'PT404', 'photo_not_found', 'foto inexistente');

-- 3. Publicação vigente impede a retirada --------------------------------------------------------
select throws_ok($$ select * from public.animal_photo_retire('00000000-0000-4000-8000-0000000012e1', 'Enviada por engano') $$,
  'PT409', 'photo_in_published_publication', 'foto em publicação vigente não é retirada');
reset role;
select ok((select retired_at is null from app_private.animal_photos where id = '00000000-0000-4000-8000-0000000012e1')
          and exists (select 1 from app_private.publication_photos where photo_id = '00000000-0000-4000-8000-0000000012e1'),
  'a recusa não muda nada');

-- 4. Retirada de foto fora da publicação --------------------------------------------------------
select pg_temp.act_as('authenticated', '00000000-0000-4000-8000-0000000012a1');
select results_eq(
  $$ select object_path, already_retired from public.animal_photo_retire('00000000-0000-4000-8000-0000000012e2', '  Enviada por engano  ') $$,
  $$ values ('00000000-0000-4000-8000-0000000012c1/00000000-0000-4000-8000-0000000012f2.png'::text, false) $$,
  'gestor retira a foto e recebe o caminho para remover o arquivo');
reset role;
select results_eq(
  $$ select retired_by, retire_reason from app_private.animal_photos where id = '00000000-0000-4000-8000-0000000012e2' $$,
  $$ values ('00000000-0000-4000-8000-0000000012a1'::uuid, 'Enviada por engano'::text) $$,
  'marca de retirada com autor e justificativa sem espaços extras');
select is((select count(*)::int from app_private.audit_events
           where action = 'animal_photo.retired' and entity_id = '00000000-0000-4000-8000-0000000012e2'), 1,
  'retirada auditada');
select ok((select reason = 'Enviada por engano' and changes ->> 'removed_from_publication' = 'false'
           from app_private.audit_events
           where action = 'animal_photo.retired' and entity_id = '00000000-0000-4000-8000-0000000012e2'),
  'auditoria guarda a justificativa e o que foi alterado, sem a imagem');

select pg_temp.act_as('authenticated', '00000000-0000-4000-8000-0000000012a1');
select results_eq(
  $$ select object_path, already_retired from public.animal_photo_retire('00000000-0000-4000-8000-0000000012e2', 'Outra justificativa') $$,
  $$ values ('00000000-0000-4000-8000-0000000012c1/00000000-0000-4000-8000-0000000012f2.png'::text, true) $$,
  'repetir não muda nada e devolve o caminho de novo');
reset role;
select is((select count(*)::int from app_private.audit_events
           where action = 'animal_photo.retired' and entity_id = '00000000-0000-4000-8000-0000000012e2'), 1,
  'repetição não grava nova auditoria');
select is((select retire_reason from app_private.animal_photos where id = '00000000-0000-4000-8000-0000000012e2'),
  'Enviada por engano', 'repetição não troca a justificativa');

-- 5. Foto retirada some da equipe e do envio de publicação -------------------------------------
select pg_temp.act_as('authenticated', '00000000-0000-4000-8000-0000000012b1');
select is((select count(*)::int from public.animal_photo_list('00000000-0000-4000-8000-0000000012c1')), 1,
  'listagem não mostra a foto retirada');
select throws_ok($$ select * from public.animal_photo_access('00000000-0000-4000-8000-0000000012e2') $$,
  'PT404', 'photo_not_found', 'acesso à foto retirada recusado');
reset role;
select throws_ok(
  $$ select app_private.check_operation_preconditions('publication',
       (select a from app_private.animals a where a.id = '00000000-0000-4000-8000-0000000012c1'),
       '{"photo_ids": ["00000000-0000-4000-8000-0000000012e2"]}'::jsonb) $$,
  'PT409', 'photo_retired', 'envio ou decisão de publicação com foto retirada é recusado');

-- 6. Registro preservado ----------------------------------------------------------------------
select throws_ok($$ delete from app_private.animal_photos where id = '00000000-0000-4000-8000-0000000012e2' $$,
  '42501', 'append_only', 'registro da foto retirada não é apagado');
select throws_ok($$ update app_private.animal_photos set retire_reason = 'Troca' where id = '00000000-0000-4000-8000-0000000012e2' $$,
  '42501', 'append_only', 'retirada não é alterada depois');
select throws_ok($$ update app_private.animal_photos set width = 2 where id = '00000000-0000-4000-8000-0000000012e1' $$,
  '42501', 'append_only', 'foto ativa continua sem alteração de dados');

-- 7. Publicação retirada da vitrine e capa --------------------------------------------------------
update app_private.animal_publications set published = false where id = '00000000-0000-4000-8000-0000000012d1';
update app_private.portal_appearance set cover_mode = 'photo',
  cover_publication_id = '00000000-0000-4000-8000-0000000012d1',
  cover_publication_version = (select version from app_private.animal_publications where id = '00000000-0000-4000-8000-0000000012d1'),
  cover_photo_id = '00000000-0000-4000-8000-0000000012e1'
where id = 1;
create temp table v_look as select version from app_private.portal_appearance where id = 1;
select pg_temp.act_as('authenticated', '00000000-0000-4000-8000-0000000012a1');
select results_eq(
  $$ select already_retired from public.animal_photo_retire('00000000-0000-4000-8000-0000000012e1', 'Imagem errada') $$,
  $$ values (false) $$,
  'com a publicação fora da vitrine, a foto é retirada');
reset role;
select ok(not exists (select 1 from app_private.publication_photos where photo_id = '00000000-0000-4000-8000-0000000012e1'),
  'a foto sai da publicação retirada e não volta numa republicação');
select results_eq(
  $$ select cover_mode, cover_photo_id, version from app_private.portal_appearance where id = 1 $$,
  $$ select 'default'::text, null::uuid, version + 1 from v_look $$,
  'capa com a foto volta à padrão, com nova versão');
select ok((select changes ->> 'removed_from_publication' = 'true' and changes ->> 'cover_cleared' = 'true'
           from app_private.audit_events
           where action = 'animal_photo.retired' and entity_id = '00000000-0000-4000-8000-0000000012e1'),
  'auditoria registra a saída da publicação e da capa');

-- 8. Limpeza do Storage --------------------------------------------------------------------------
select ok(not app_private.storage_path_referenced('animal-photos',
            '00000000-0000-4000-8000-0000000012c1/00000000-0000-4000-8000-0000000012f2.png'),
  'arquivo de foto retirada não conta como referenciado');
select is(app_private.storage_orphan_reason('animal-photos',
            '00000000-0000-4000-8000-0000000012c1/00000000-0000-4000-8000-0000000012f2.png', now() - interval '7 days'),
  'retired_photo', 'arquivo que ficou no bucket é removível pela limpeza');
select pg_temp.act_as('service_role');
create temp table plan_b36 on commit drop as select public.admin_storage_cleanup_plan(168) as r;
reset role;
select is((select count(*)::int from app_private.storage_cleanup_items i
           where i.run_id = ((select r from plan_b36) ->> 'run_id')::uuid
             and i.object_path like '00000000-0000-4000-8000-0000000012c1/%' and i.reason = 'retired_photo'), 2,
  'plano de limpeza inclui os arquivos das fotos retiradas');

select * from finish();
rollback;
