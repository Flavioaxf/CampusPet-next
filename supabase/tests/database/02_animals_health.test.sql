-- pgTAP: invariantes e superfície da E2 (animais, saúde, fotos, Storage). Fluxos por papel com
-- token real ficam em tests/integration/animals.test.ts (sem duplicação).
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(24);

insert into auth.users (id, instance_id, aud, role, email, created_at, updated_at, last_sign_in_at) values
  ('00000000-0000-4000-8000-0000000000e1', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'e2m@exemplo.test', now(), now(), now());
insert into app_private.profiles (id, display_name, role, active)
values ('00000000-0000-4000-8000-0000000000e1', 'Gestor E2', 'manager', true);

-- 1. Superfície ---------------------------------------------------------------------------
select ok(
  (select bool_and(relrowsecurity) from pg_class
   where oid in ('app_private.animals'::regclass, 'app_private.animal_history'::regclass,
                 'app_private.health_events'::regclass, 'app_private.animal_photos'::regclass)),
  'RLS em todas as tabelas da E2');
select ok(not exists (select 1 from pg_namespace where nspname = 'app_policy'),
  'sem schema de políticas do Storage: clientes não têm política no bucket');
select ok(
  has_function_privilege('authenticated', 'public.animal_photo_access(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.animal_photo_access(uuid)', 'execute'),
  'autorização de leitura de foto (proxy) executável só por authenticated');
select is_empty(
  $$ select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
     where p.oid = 'public.animal_photo_access(uuid)'::regprocedure and a.grantee = 0 $$,
  'PUBLIC não executa a autorização de leitura de foto');
select ok(
  not has_table_privilege('authenticated', 'app_private.animal_photo_objects', 'select')
  and not has_table_privilege('anon', 'app_private.animal_photo_objects', 'select'),
  'view de objetos do Storage inacessível aos papéis da API');

-- 2. Storage ------------------------------------------------------------------------------
select results_eq(
  $$ select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'animal-photos' $$,
  $$ values (false, 5242880::bigint, array['image/jpeg', 'image/png']) $$,
  'bucket de fotos privado, 5 MB, JPEG/PNG');
select is_empty(
  $$ select 1 from pg_policies
     where schemaname = 'storage' and tablename = 'objects'
       and (coalesce(qual, '') like '%animal-photos%' or coalesce(with_check, '') like '%animal-photos%') $$,
  'bucket de fotos sem política para clientes (sem leitura direta, URL assinada ou escrita)');

-- 3. Invariante de disponibilidade (RN-04, 04 §4.1), inclusive em DML administrativo ----------
insert into app_private.animals (id, name, species, care_status, adoption_available, created_by, updated_by)
values ('00000000-0000-4000-8000-00000000a001', 'Final', 'dog', 'adopted', true,
        '00000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-0000000000e1');
select is((select adoption_available from app_private.animals where id = '00000000-0000-4000-8000-00000000a001'),
  false, 'INSERT de animal adotado nunca grava disponibilidade verdadeira');

insert into app_private.animals (id, name, species, adoption_available, created_by, updated_by)
values ('00000000-0000-4000-8000-00000000a002', 'Ativo', 'cat', true,
        '00000000-0000-4000-8000-0000000000e1', '00000000-0000-4000-8000-0000000000e1');
select is((select adoption_available from app_private.animals where id = '00000000-0000-4000-8000-00000000a002'),
  true, 'animal em acompanhamento pode estar disponível');
update app_private.animals set care_status = 'deceased' where id = '00000000-0000-4000-8000-00000000a002';
select is((select adoption_available from app_private.animals where id = '00000000-0000-4000-8000-00000000a002'),
  false, 'UPDATE para falecido força indisponibilidade');
update app_private.animals set care_status = 'in_care', adoption_available = true
where id = '00000000-0000-4000-8000-00000000a002';
update app_private.animals set archived_at = now(), archived_by = '00000000-0000-4000-8000-0000000000e1',
  adoption_available = true where id = '00000000-0000-4000-8000-00000000a002';
select is((select adoption_available from app_private.animals where id = '00000000-0000-4000-8000-00000000a002'),
  false, 'arquivado nunca fica disponível, mesmo pedindo explicitamente');
select ok(exists (select 1 from pg_constraint where conname = 'animals_available_only_active'),
  'CHECK defensivo de disponibilidade presente');
select is((select version from app_private.animals where id = '00000000-0000-4000-8000-00000000a002'),
  4::bigint, 'versão incrementada pelo banco a cada atualização');
select throws_ok($$ delete from app_private.animals where id = '00000000-0000-4000-8000-00000000a001' $$,
  '42501', 'append_only', 'animais não são removidos fisicamente');
select throws_ok(
  $$ update app_private.animals set created_by = null where id = '00000000-0000-4000-8000-00000000a001' $$,
  '42501', 'immutable_field', 'autoria de cadastro é imutável');
select throws_ok(
  $$ insert into app_private.animals (name, species, estimated_birth_date, created_by, updated_by)
     values ('Sem precisão', 'cat', '2020-01-01', '00000000-0000-4000-8000-0000000000e1',
             '00000000-0000-4000-8000-0000000000e1') $$,
  '23514', null, 'data estimada exige precisão (sem dado inventado)');

-- 4. Histórico e saúde append-only, revisão sem bifurcação ---------------------------------------
insert into app_private.health_events (id, animal_id, root_id, event_type, occurred_on, details, created_by)
values ('00000000-0000-4000-8000-00000000b001', '00000000-0000-4000-8000-00000000a002',
        '00000000-0000-4000-8000-00000000b001', 'weight', '2026-11-01', '{"weight_kg": 4}',
        '00000000-0000-4000-8000-0000000000e1');
select throws_ok(
  $$ insert into app_private.health_events (animal_id, root_id, event_type, occurred_on, details, supersedes_id, created_by)
     values ('00000000-0000-4000-8000-00000000a002', '00000000-0000-4000-8000-00000000b001', 'weight', '2026-11-01',
             '{"weight_kg": 5}', '00000000-0000-4000-8000-00000000b001', '00000000-0000-4000-8000-0000000000e1') $$,
  '23514', null, 'revisão sem motivo (NULL) recusada pelo banco');
select throws_ok(
  $$ insert into app_private.health_events (animal_id, root_id, event_type, occurred_on, details, supersedes_id, reason, created_by)
     values ('00000000-0000-4000-8000-00000000a002', '00000000-0000-4000-8000-00000000b001', 'weight', '2026-11-01',
             '{"weight_kg": 5}', '00000000-0000-4000-8000-00000000b001', '   ', '00000000-0000-4000-8000-0000000000e1') $$,
  '23514', null, 'revisão com motivo em branco recusada');
insert into app_private.health_events (animal_id, root_id, event_type, occurred_on, details, supersedes_id, reason, created_by)
values ('00000000-0000-4000-8000-00000000a002', '00000000-0000-4000-8000-00000000b001', 'weight', '2026-11-01',
        '{"weight_kg": 5}', '00000000-0000-4000-8000-00000000b001', 'Aferição', '00000000-0000-4000-8000-0000000000e1');
select throws_ok(
  $$ insert into app_private.health_events (animal_id, root_id, event_type, occurred_on, details, supersedes_id, reason, created_by)
     values ('00000000-0000-4000-8000-00000000a002', '00000000-0000-4000-8000-00000000b001', 'weight', '2026-11-01',
             '{"weight_kg": 6}', '00000000-0000-4000-8000-00000000b001', 'Outra', '00000000-0000-4000-8000-0000000000e1') $$,
  '23505', null, 'segundo sucessor do mesmo evento recusado (sem bifurcação)');
select throws_ok(
  $$ insert into app_private.health_events (id, animal_id, root_id, event_type, occurred_on, details, created_by)
     values (gen_random_uuid(), '00000000-0000-4000-8000-00000000a002', gen_random_uuid(), 'treatment', null, '{}',
             '00000000-0000-4000-8000-0000000000e1') $$,
  '23514', null, 'tratamento exige data de início');
select throws_ok($$ update app_private.health_events set reason = 'x' $$, '42501', 'append_only',
  'eventos de saúde não aceitam UPDATE');
select throws_ok($$ delete from app_private.health_events $$, '42501', 'append_only',
  'eventos de saúde não aceitam DELETE');
select throws_ok(
  $$ insert into app_private.animal_history (animal_id, event_type, effective_on, created_by)
     values ('00000000-0000-4000-8000-00000000a002', 'archived', current_date, '00000000-0000-4000-8000-0000000000e1') $$,
  '23514', null, 'arquivamento no histórico exige motivo');
select throws_ok(
  $$ insert into app_private.animal_photos (animal_id, object_path, mime_type, size_bytes, width, height, created_by)
     values ('00000000-0000-4000-8000-00000000a002', '00000000-0000-4000-8000-00000000a001/00000000-0000-4000-8000-000000000001.png',
             'image/png', 10, 1, 1, '00000000-0000-4000-8000-0000000000e1') $$,
  '23514', null, 'foto só pode apontar para a pasta do próprio animal');

select * from finish();
rollback;
