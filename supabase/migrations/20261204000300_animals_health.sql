-- CampusPet-next — E2 / domínio animal e saúde (RF-03/04/05/13; RN-03/04/05/06/15/18; docs/04 §3–§5)
--
-- Escopo E2: cadastro, lista/filtros, estados ordinários (modalidade e condição de saúde),
-- arquivamento/restauração pelo gestor, histórico de situação, eventos de saúde com revisão
-- rastreável, fotos internas privadas e consulta de auditoria.
-- Fora do escopo (E3): óbito (direto ou por aprovação), disponibilidade, publicação, suspensão
-- preventiva, adoções e central de pendências. As colunas `adoption_available` e
-- `publication_suspended` já existem para que os invariantes de RN-04 valham desde agora, mas
-- nenhuma RPC desta etapa as altera.
--
-- Erros adicionais: PT404 animal_not_found | health_event_not_found;
--   PT409 animal_archived | revision_conflict; 22023 invalid_<campo>.

-- 0. Data institucional provisória: o fuso configurável (institution_settings.timezone) chega
-- na E5; até lá usa-se America/Sao_Paulo. Datas de domínio não podem ser futuras nesse fuso.
create function app_private.institution_today() returns date
language sql stable set search_path = '' as $$
  select (now() at time zone 'America/Sao_Paulo')::date
$$;

-- 1. Animais ------------------------------------------------------------------------------
create table app_private.animals (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 120 and name = btrim(name)),
  species text not null check (species in ('dog', 'cat', 'other', 'unknown')),
  sex text not null default 'unknown' check (sex in ('male', 'female', 'unknown')),
  coat text check (coat is null or (char_length(coat) between 1 and 120 and coat = btrim(coat))),
  estimated_birth_date date,
  age_precision text check (age_precision in ('exact', 'estimated')),
  intake_date date,
  care_status text not null default 'in_care' check (care_status in ('in_care', 'adopted', 'deceased')),
  care_mode text not null default 'unknown'
    check (care_mode in ('community', 'shelter', 'foster', 'other', 'unknown')),
  health_condition text not null default 'unknown'
    check (health_condition in ('unknown', 'stable', 'treatment', 'critical')),
  adoption_available boolean not null default false,
  publication_suspended boolean not null default false,
  archived_at timestamptz,
  archived_by uuid references app_private.profiles (id) on delete restrict,
  location_notes text check (location_notes is null or char_length(location_notes) between 1 and 500),
  internal_notes text check (internal_notes is null or char_length(internal_notes) between 1 and 2000),
  created_at timestamptz not null default now(),
  created_by uuid not null references app_private.profiles (id) on delete restrict,
  updated_at timestamptz not null default now(),
  updated_by uuid not null references app_private.profiles (id) on delete restrict,
  version bigint not null default 1 check (version > 0),
  -- Idade: data e precisão andam juntas; ausência não é preenchida com dado fictício (RN-03).
  constraint animals_age_pair check ((estimated_birth_date is null) = (age_precision is null)),
  constraint animals_archive_pair check ((archived_at is null) = (archived_by is null)),
  -- Invariante RN-04 (04 §4.1): adotado, falecido ou arquivado nunca fica disponível.
  constraint animals_available_only_active
    check (not adoption_available or (care_status = 'in_care' and archived_at is null))
);

create index animals_care_status_archived_idx on app_private.animals (care_status, archived_at);
create index animals_species_idx on app_private.animals (species);
create index animals_name_idx on app_private.animals (lower(name));

-- Trigger defensivo: força indisponibilidade em estado final/arquivado em INSERT e UPDATE,
-- inclusive em DML administrativo fora das RPCs (o CHECK acima é a última barreira).
create function app_private.animals_force_unavailable() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.care_status in ('adopted', 'deceased') or new.archived_at is not null then
    new.adoption_available := false;
  end if;
  return new;
end;
$$;

create trigger animals_force_unavailable
  before insert or update on app_private.animals
  for each row execute function app_private.animals_force_unavailable();

create function app_private.animals_before_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.id is distinct from old.id
     or new.created_at is distinct from old.created_at
     or new.created_by is distinct from old.created_by then
    raise exception 'immutable_field' using errcode = '42501';
  end if;
  new.updated_at := now();
  new.version := old.version + 1;
  return new;
end;
$$;

create trigger animals_before_update
  before update on app_private.animals
  for each row execute function app_private.animals_before_update();

create trigger animals_no_delete
  before delete on app_private.animals
  for each row execute function app_private.reject_mutation();

-- 2. Histórico de situação (append-only) ----------------------------------------------------
create table app_private.animal_history (
  id uuid primary key default gen_random_uuid(),
  animal_id uuid not null references app_private.animals (id) on delete restrict,
  event_type text not null
    check (event_type in ('created', 'care_mode_changed', 'health_condition_changed', 'archived', 'restored')),
  effective_on date not null,
  reason text check (reason is null or char_length(reason) between 1 and 500),
  before_state jsonb not null default '{}'::jsonb check (jsonb_typeof(before_state) = 'object'),
  after_state jsonb not null default '{}'::jsonb check (jsonb_typeof(after_state) = 'object'),
  created_at timestamptz not null default now(),
  created_by uuid not null references app_private.profiles (id) on delete restrict,
  -- Arquivamento e restauração exigem motivo (RN-06/RN-15).
  constraint animal_history_reason_required
    check (event_type not in ('archived', 'restored') or reason is not null)
);

create index animal_history_animal_idx on app_private.animal_history (animal_id, created_at);

create trigger animal_history_append_only
  before update or delete on app_private.animal_history
  for each row execute function app_private.reject_mutation();

-- 3. Eventos de saúde com revisão rastreável (append-only) ----------------------------------
create table app_private.health_events (
  id uuid primary key default gen_random_uuid(),
  animal_id uuid not null references app_private.animals (id) on delete restrict,
  -- Raiz da cadeia de revisões; o autor da raiz é o autor do registro (RN-05).
  root_id uuid not null references app_private.health_events (id) on delete restrict,
  event_type text not null
    check (event_type in ('vaccination', 'deworming', 'weight', 'neutering', 'consultation', 'treatment')),
  occurred_on date,
  description text check (description is null or char_length(description) between 1 and 2000),
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  supersedes_id uuid references app_private.health_events (id) on delete restrict,
  reason text check (reason is null or char_length(reason) <= 500),
  created_at timestamptz not null default now(),
  created_by uuid not null references app_private.profiles (id) on delete restrict,
  -- Revisão exige justificativa não vazia (04 §4.1); NULL não é aceito.
  constraint health_events_revision_reason
    check (supersedes_id is null or (reason is not null and char_length(btrim(reason)) > 0)),
  constraint health_events_original_no_reason check (supersedes_id is not null or reason is null),
  constraint health_events_root check ((supersedes_id is null) = (root_id = id)),
  -- Data obrigatória, exceto castração (RN-05: "data quando conhecida"); tratamento = início.
  constraint health_events_date_required check (event_type = 'neutering' or occurred_on is not null)
);

-- Sem bifurcação: no máximo um sucessor imediato por evento.
create unique index health_events_single_successor on app_private.health_events (supersedes_id)
  where supersedes_id is not null;
create index health_events_animal_idx on app_private.health_events (animal_id, occurred_on);
create index health_events_root_idx on app_private.health_events (root_id);

create trigger health_events_append_only
  before update or delete on app_private.health_events
  for each row execute function app_private.reject_mutation();

-- 4. Fotos internas (metadados; arquivo no bucket privado `animal-photos`) -------------------
create table app_private.animal_photos (
  id uuid primary key default gen_random_uuid(),
  animal_id uuid not null references app_private.animals (id) on delete restrict,
  object_path text not null unique,
  mime_type text not null check (mime_type in ('image/jpeg', 'image/png')),
  size_bytes integer not null check (size_bytes between 1 and 5242880),
  width integer not null check (width between 1 and 8000),
  height integer not null check (height between 1 and 8000),
  created_at timestamptz not null default now(),
  created_by uuid not null references app_private.profiles (id) on delete restrict,
  -- Caminho aleatório, sem dado pessoal, sempre sob a pasta do próprio animal.
  constraint animal_photos_path check (
    object_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png)$'
    and split_part(object_path, '/', 1) = animal_id::text
  )
);

create index animal_photos_animal_idx on app_private.animal_photos (animal_id, created_at);

create trigger animal_photos_append_only
  before update or delete on app_private.animal_photos
  for each row execute function app_private.reject_mutation();

-- 5. RLS: somente o dono das funções acessa; nenhum papel da API lê ou escreve diretamente.
do $$
declare
  t text;
begin
  foreach t in array array['animals', 'animal_history', 'health_events', 'animal_photos'] loop
    execute format('alter table app_private.%I enable row level security', t);
    execute format('create policy %I on app_private.%I for select to app_api_owner using (true)', t || '_api_select', t);
    execute format('create policy %I on app_private.%I for insert to app_api_owner with check (true)', t || '_api_insert', t);
    execute format('revoke all on app_private.%I from public, anon, authenticated, service_role', t);
  end loop;
end;
$$;
create policy animals_api_update on app_private.animals
  for update to app_api_owner using (true) with check (true);
grant select, insert, update on app_private.animals to app_api_owner;
grant select, insert on app_private.animal_history, app_private.health_events, app_private.animal_photos
  to app_api_owner;

-- Objetos do bucket privado, lidos pelo dono das funções para conferir uploads (dono postgres).
create view app_private.animal_photo_objects as
  select o.name, o.metadata
  from storage.objects o
  where o.bucket_id = 'animal-photos';
revoke all on app_private.animal_photo_objects from public, anon, authenticated, service_role;
grant select on app_private.animal_photo_objects to app_api_owner;

-- 6. Validação e helpers ------------------------------------------------------------------------
create function app_private.opt_text(p_value text, p_max integer, p_error text) returns text
language plpgsql immutable set search_path = '' as $$
declare
  v text := nullif(btrim(coalesce(p_value, '')), '');
begin
  if v is not null and char_length(v) > p_max then
    raise exception '%', p_error using errcode = '22023';
  end if;
  return v;
end;
$$;

create function app_private.check_domain(p_value text, p_allowed text[], p_error text) returns text
language plpgsql immutable set search_path = '' as $$
begin
  if p_value is null or not (p_value = any (p_allowed)) then
    raise exception '%', p_error using errcode = '22023';
  end if;
  return p_value;
end;
$$;

create function app_private.check_past_date(p_value date, p_error text) returns date
language plpgsql stable set search_path = '' as $$
begin
  if p_value is not null and p_value > app_private.institution_today() then
    raise exception '%', p_error using errcode = '22023';
  end if;
  return p_value;
end;
$$;

-- Lock da linha do animal: primeiro lock de toda mutação do animal (ordem global 04 §4.1:
-- controle administrativo -> animal -> registros dependentes).
create function app_private.lock_animal(p_animal_id uuid, p_allow_archived boolean default false)
returns app_private.animals
language plpgsql set search_path = '' as $$
declare
  v_animal app_private.animals;
begin
  select a.* into v_animal from app_private.animals a where a.id = p_animal_id for update;
  if not found then
    raise exception 'animal_not_found' using errcode = 'PT404';
  end if;
  if v_animal.archived_at is not null and not p_allow_archived then
    raise exception 'animal_archived' using errcode = 'PT409';
  end if;
  return v_animal;
end;
$$;

-- Campos específicos por tipo de evento (04 §3.1); chaves desconhecidas são recusadas.
create function app_private.validate_health_details(
  p_event_type text,
  p_occurred_on date,
  p_description text,
  p_details jsonb
) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  d jsonb := coalesce(p_details, '{}'::jsonb);
  v_allowed text[];
  v_key text;
  v_out jsonb := '{}'::jsonb;
  v_text text;
  v_date date;
  v_num numeric;
begin
  if jsonb_typeof(d) <> 'object' then
    raise exception 'invalid_details' using errcode = '22023';
  end if;

  v_allowed := case p_event_type
    when 'vaccination' then array['vaccine_name', 'next_dose_on']
    when 'deworming' then array['product_or_procedure', 'next_application_on']
    when 'weight' then array['weight_kg']
    when 'neutering' then array['performed', 'notes']
    when 'consultation' then array['reason', 'professional']
    when 'treatment' then array['end_on']
    else null end;
  if v_allowed is null then
    raise exception 'invalid_event_type' using errcode = '22023';
  end if;
  for v_key in select jsonb_object_keys(d) loop
    if not (v_key = any (v_allowed)) then
      raise exception 'invalid_details' using errcode = '22023';
    end if;
  end loop;

  if p_event_type <> 'neutering' and p_occurred_on is null then
    raise exception 'invalid_occurred_on' using errcode = '22023';
  end if;
  perform app_private.check_past_date(p_occurred_on, 'invalid_occurred_on');

  -- Texto obrigatório (1..n) ou opcional, sempre como string JSON.
  if p_event_type = 'vaccination' then
    v_text := app_private.opt_text(d ->> 'vaccine_name', 120, 'invalid_vaccine_name');
    if v_text is null or jsonb_typeof(d -> 'vaccine_name') <> 'string' then
      raise exception 'invalid_vaccine_name' using errcode = '22023';
    end if;
    v_out := jsonb_build_object('vaccine_name', v_text);
    if d ? 'next_dose_on' and d -> 'next_dose_on' <> 'null'::jsonb then
      begin
        v_date := (d ->> 'next_dose_on')::date;
      exception when others then
        raise exception 'invalid_next_dose_on' using errcode = '22023';
      end;
      if v_date < p_occurred_on then
        raise exception 'invalid_next_dose_on' using errcode = '22023';
      end if;
      v_out := v_out || jsonb_build_object('next_dose_on', v_date);
    end if;

  elsif p_event_type = 'deworming' then
    v_text := app_private.opt_text(d ->> 'product_or_procedure', 120, 'invalid_product_or_procedure');
    if v_text is null or jsonb_typeof(d -> 'product_or_procedure') <> 'string' then
      raise exception 'invalid_product_or_procedure' using errcode = '22023';
    end if;
    v_out := jsonb_build_object('product_or_procedure', v_text);
    if d ? 'next_application_on' and d -> 'next_application_on' <> 'null'::jsonb then
      begin
        v_date := (d ->> 'next_application_on')::date;
      exception when others then
        raise exception 'invalid_next_application_on' using errcode = '22023';
      end;
      if v_date < p_occurred_on then
        raise exception 'invalid_next_application_on' using errcode = '22023';
      end if;
      v_out := v_out || jsonb_build_object('next_application_on', v_date);
    end if;

  elsif p_event_type = 'weight' then
    if jsonb_typeof(d -> 'weight_kg') <> 'number' then
      raise exception 'invalid_weight_kg' using errcode = '22023';
    end if;
    v_num := (d ->> 'weight_kg')::numeric;
    if v_num <= 0 or v_num > 999.999 then
      raise exception 'invalid_weight_kg' using errcode = '22023';
    end if;
    v_out := jsonb_build_object('weight_kg', round(v_num, 3));

  elsif p_event_type = 'neutering' then
    if jsonb_typeof(d -> 'performed') <> 'boolean' then
      raise exception 'invalid_performed' using errcode = '22023';
    end if;
    v_out := jsonb_build_object('performed', (d ->> 'performed')::boolean);
    if d ? 'notes' and d -> 'notes' <> 'null'::jsonb then
      if jsonb_typeof(d -> 'notes') <> 'string' then
        raise exception 'invalid_notes' using errcode = '22023';
      end if;
      v_text := app_private.opt_text(d ->> 'notes', 500, 'invalid_notes');
      if v_text is not null then
        v_out := v_out || jsonb_build_object('notes', v_text);
      end if;
    end if;

  elsif p_event_type = 'consultation' then
    v_text := app_private.opt_text(d ->> 'reason', 500, 'invalid_consultation_reason');
    if v_text is null or jsonb_typeof(d -> 'reason') <> 'string' then
      raise exception 'invalid_consultation_reason' using errcode = '22023';
    end if;
    v_out := jsonb_build_object('reason', v_text);
    if d ? 'professional' and d -> 'professional' <> 'null'::jsonb then
      if jsonb_typeof(d -> 'professional') <> 'string' then
        raise exception 'invalid_professional' using errcode = '22023';
      end if;
      v_text := app_private.opt_text(d ->> 'professional', 120, 'invalid_professional');
      if v_text is not null then
        v_out := v_out || jsonb_build_object('professional', v_text);
      end if;
    end if;

  elsif p_event_type = 'treatment' then
    -- Tratamento: descrição obrigatória; occurred_on é a data de início; término opcional.
    if p_description is null then
      raise exception 'invalid_description' using errcode = '22023';
    end if;
    if d ? 'end_on' and d -> 'end_on' <> 'null'::jsonb then
      begin
        v_date := (d ->> 'end_on')::date;
      exception when others then
        raise exception 'invalid_end_on' using errcode = '22023';
      end;
      if v_date < p_occurred_on then
        raise exception 'invalid_end_on' using errcode = '22023';
      end if;
      perform app_private.check_past_date(v_date, 'invalid_end_on');
      v_out := jsonb_build_object('end_on', v_date);
    end if;
  end if;

  return v_out;
end;
$$;

-- 7. Bucket privado de fotos internas. Nenhuma política em storage.objects para clientes: sem
-- SELECT não há download direto nem emissão de URL assinada reutilizável (05 §6). Envio e leitura
-- passam pela Edge Function `animal-photos`, que revalida conta ativa e corte de sessão a cada
-- requisição pelas RPCs abaixo (com o JWT do chamador) antes de usar a chave de servidor.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('animal-photos', 'animal-photos', false, 5242880, array['image/jpeg', 'image/png'])
on conflict (id) do nothing;

-- 8. RPCs ---------------------------------------------------------------------------------------

create function public.animal_create(
  p_name text,
  p_species text,
  p_sex text default 'unknown',
  p_coat text default null,
  p_estimated_birth_date date default null,
  p_age_precision text default null,
  p_intake_date date default null,
  p_care_mode text default 'unknown',
  p_health_condition text default 'unknown',
  p_location_notes text default null,
  p_internal_notes text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_actor app_private.profiles := app_private.require_actor(array['manager', 'volunteer']);
  v_animal app_private.animals;
begin
  insert into app_private.animals (
    name, species, sex, coat, estimated_birth_date, age_precision, intake_date,
    care_mode, health_condition, location_notes, internal_notes, created_by, updated_by
  ) values (
    app_private.validate_display_name(p_name),
    app_private.check_domain(p_species, array['dog', 'cat', 'other', 'unknown'], 'invalid_species'),
    app_private.check_domain(coalesce(p_sex, 'unknown'), array['male', 'female', 'unknown'], 'invalid_sex'),
    app_private.opt_text(p_coat, 120, 'invalid_coat'),
    app_private.check_past_date(p_estimated_birth_date, 'invalid_estimated_birth_date'),
    case when p_estimated_birth_date is null then null
         else app_private.check_domain(p_age_precision, array['exact', 'estimated'], 'invalid_age_precision') end,
    app_private.check_past_date(p_intake_date, 'invalid_intake_date'),
    app_private.check_domain(coalesce(p_care_mode, 'unknown'),
      array['community', 'shelter', 'foster', 'other', 'unknown'], 'invalid_care_mode'),
    app_private.check_domain(coalesce(p_health_condition, 'unknown'),
      array['unknown', 'stable', 'treatment', 'critical'], 'invalid_health_condition'),
    app_private.opt_text(p_location_notes, 500, 'invalid_location_notes'),
    app_private.opt_text(p_internal_notes, 2000, 'invalid_internal_notes'),
    v_actor.id, v_actor.id
  ) returning * into v_animal;

  insert into app_private.animal_history (animal_id, event_type, effective_on, after_state, created_by)
  values (v_animal.id, 'created', app_private.institution_today(),
    jsonb_build_object('care_status', v_animal.care_status, 'care_mode', v_animal.care_mode,
                       'health_condition', v_animal.health_condition),
    v_actor.id);

  -- Auditoria sem valores de texto livre (localização/observações podem ser sensíveis).
  perform app_private.write_audit(v_actor.id, 'animal.created', 'animal', v_animal.id,
    jsonb_build_object('species', v_animal.species, 'care_mode', v_animal.care_mode,
                       'health_condition', v_animal.health_condition));
  return v_animal.id;
end;
$$;

create function public.animal_update(
  p_animal_id uuid,
  p_expected_version bigint,
  p_name text,
  p_species text,
  p_sex text,
  p_coat text,
  p_estimated_birth_date date,
  p_age_precision text,
  p_intake_date date,
  p_care_mode text,
  p_health_condition text,
  p_location_notes text,
  p_internal_notes text,
  p_reason text default null
) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_actor app_private.profiles := app_private.require_actor(array['manager', 'volunteer']);
  v_old app_private.animals;
  v_new app_private.animals;
  v_reason text := app_private.opt_text(p_reason, 500, 'invalid_reason');
  v_fields text[] := array[]::text[];
  v_changes jsonb := '{}'::jsonb;
  v_today date := app_private.institution_today();
  v_history uuid[] := array[]::uuid[];
  v_history_id uuid;
begin
  v_old := app_private.lock_animal(p_animal_id);
  v_new := v_old;
  v_new.name := app_private.validate_display_name(p_name);
  v_new.species := app_private.check_domain(p_species, array['dog', 'cat', 'other', 'unknown'], 'invalid_species');
  v_new.sex := app_private.check_domain(coalesce(p_sex, 'unknown'), array['male', 'female', 'unknown'], 'invalid_sex');
  v_new.coat := app_private.opt_text(p_coat, 120, 'invalid_coat');
  v_new.estimated_birth_date := app_private.check_past_date(p_estimated_birth_date, 'invalid_estimated_birth_date');
  v_new.age_precision := case when p_estimated_birth_date is null then null
    else app_private.check_domain(p_age_precision, array['exact', 'estimated'], 'invalid_age_precision') end;
  v_new.intake_date := app_private.check_past_date(p_intake_date, 'invalid_intake_date');
  v_new.care_mode := app_private.check_domain(coalesce(p_care_mode, 'unknown'),
    array['community', 'shelter', 'foster', 'other', 'unknown'], 'invalid_care_mode');
  v_new.health_condition := app_private.check_domain(coalesce(p_health_condition, 'unknown'),
    array['unknown', 'stable', 'treatment', 'critical'], 'invalid_health_condition');
  v_new.location_notes := app_private.opt_text(p_location_notes, 500, 'invalid_location_notes');
  v_new.internal_notes := app_private.opt_text(p_internal_notes, 2000, 'invalid_internal_notes');

  if v_new.name is distinct from v_old.name then v_fields := array_append(v_fields, 'name'); end if;
  if v_new.species is distinct from v_old.species then v_fields := array_append(v_fields, 'species'); end if;
  if v_new.sex is distinct from v_old.sex then v_fields := array_append(v_fields, 'sex'); end if;
  if v_new.coat is distinct from v_old.coat then v_fields := array_append(v_fields, 'coat'); end if;
  if v_new.estimated_birth_date is distinct from v_old.estimated_birth_date
     or v_new.age_precision is distinct from v_old.age_precision then
    v_fields := array_append(v_fields, 'estimated_birth_date');
  end if;
  if v_new.intake_date is distinct from v_old.intake_date then v_fields := array_append(v_fields, 'intake_date'); end if;
  if v_new.care_mode is distinct from v_old.care_mode then v_fields := array_append(v_fields, 'care_mode'); end if;
  if v_new.health_condition is distinct from v_old.health_condition then
    v_fields := array_append(v_fields, 'health_condition');
  end if;
  if v_new.location_notes is distinct from v_old.location_notes then v_fields := array_append(v_fields, 'location_notes'); end if;
  if v_new.internal_notes is distinct from v_old.internal_notes then v_fields := array_append(v_fields, 'internal_notes'); end if;

  -- Reenvio da mesma edição já aplicada: sem novo efeito nem auditoria.
  if cardinality(v_fields) = 0 then
    return v_old.version;
  end if;
  perform app_private.check_animal_version(v_old, p_expected_version);

  update app_private.animals a set
    name = v_new.name, species = v_new.species, sex = v_new.sex, coat = v_new.coat,
    estimated_birth_date = v_new.estimated_birth_date, age_precision = v_new.age_precision,
    intake_date = v_new.intake_date, care_mode = v_new.care_mode,
    health_condition = v_new.health_condition, location_notes = v_new.location_notes,
    internal_notes = v_new.internal_notes, updated_by = v_actor.id
  where a.id = p_animal_id
  returning * into v_new;

  -- Mudanças de situação (dimensões de estado) entram no histórico com motivo opcional.
  if v_new.care_mode is distinct from v_old.care_mode then
    insert into app_private.animal_history (animal_id, event_type, effective_on, reason, before_state, after_state, created_by)
    values (p_animal_id, 'care_mode_changed', v_today, v_reason,
      jsonb_build_object('care_mode', v_old.care_mode), jsonb_build_object('care_mode', v_new.care_mode), v_actor.id)
    returning id into v_history_id;
    v_history := array_append(v_history, v_history_id);
    v_changes := v_changes || jsonb_build_object('care_mode', jsonb_build_object('from', v_old.care_mode, 'to', v_new.care_mode));
  end if;
  if v_new.health_condition is distinct from v_old.health_condition then
    insert into app_private.animal_history (animal_id, event_type, effective_on, reason, before_state, after_state, created_by)
    values (p_animal_id, 'health_condition_changed', v_today, v_reason,
      jsonb_build_object('health_condition', v_old.health_condition),
      jsonb_build_object('health_condition', v_new.health_condition), v_actor.id)
    returning id into v_history_id;
    v_history := array_append(v_history, v_history_id);
    v_changes := v_changes || jsonb_build_object('health_condition',
      jsonb_build_object('from', v_old.health_condition, 'to', v_new.health_condition));
  end if;

  -- A justificativa livre fica só no histórico; a auditoria referencia as entradas (RN-15, 05 §7).
  perform app_private.write_audit(v_actor.id, 'animal.updated', 'animal', p_animal_id,
    v_changes || jsonb_build_object('fields', to_jsonb(v_fields), 'history_ids', to_jsonb(v_history)));
  return v_new.version;
end;
$$;

create function app_private.check_animal_version(p_animal app_private.animals, p_expected_version bigint)
returns void
language plpgsql immutable set search_path = '' as $$
begin
  if p_expected_version is null or p_animal.version <> p_expected_version then
    raise exception 'version_conflict' using errcode = 'PT409';
  end if;
end;
$$;

-- Arquivar/restaurar: exclusivo do gestor, com motivo (RN-06). O bloqueio de arquivamento com
-- adoção ativa entra na E3, junto com a tabela de adoções.
create function public.animal_set_archived(
  p_animal_id uuid,
  p_archived boolean,
  p_expected_version bigint,
  p_reason text
) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_actor app_private.profiles := app_private.require_actor(array['manager']);
  v_animal app_private.animals;
  v_reason text := app_private.opt_text(p_reason, 500, 'invalid_reason');
  v_version bigint;
  v_history_id uuid;
begin
  if p_archived is null then
    raise exception 'invalid_archived' using errcode = '22023';
  end if;
  if v_reason is null then
    raise exception 'invalid_reason' using errcode = '22023';
  end if;

  v_animal := app_private.lock_animal(p_animal_id, true);
  if (v_animal.archived_at is not null) = p_archived then
    return v_animal.version;
  end if;
  perform app_private.check_animal_version(v_animal, p_expected_version);

  update app_private.animals a set
    archived_at = case when p_archived then now() else null end,
    archived_by = case when p_archived then v_actor.id else null end,
    updated_by = v_actor.id
  where a.id = p_animal_id
  returning a.version into v_version;

  insert into app_private.animal_history (animal_id, event_type, effective_on, reason, before_state, after_state, created_by)
  values (p_animal_id, case when p_archived then 'archived' else 'restored' end,
    app_private.institution_today(), v_reason,
    jsonb_build_object('archived', not p_archived), jsonb_build_object('archived', p_archived), v_actor.id)
  returning id into v_history_id;

  perform app_private.write_audit(v_actor.id,
    case when p_archived then 'animal.archived' else 'animal.restored' end,
    'animal', p_animal_id, jsonb_build_object('archived', p_archived, 'history_id', v_history_id));
  return v_version;
end;
$$;

create function public.animal_list(
  p_search text default null,
  p_species text default null,
  p_care_status text default null,
  p_archived text default 'active',
  p_limit integer default 20,
  p_offset integer default 0
) returns table (
  id uuid,
  name text,
  species text,
  sex text,
  care_status text,
  care_mode text,
  health_condition text,
  adoption_available boolean,
  publication_suspended boolean,
  archived boolean,
  intake_date date,
  updated_at timestamptz,
  total_count bigint
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_search text := app_private.opt_text(p_search, 120, 'invalid_search');
  v_archived text := coalesce(p_archived, 'active');
  v_pattern text;
begin
  perform app_private.require_actor(array['manager', 'volunteer']);
  if p_species is not null then
    perform app_private.check_domain(p_species, array['dog', 'cat', 'other', 'unknown'], 'invalid_species');
  end if;
  if p_care_status is not null then
    perform app_private.check_domain(p_care_status, array['in_care', 'adopted', 'deceased'], 'invalid_care_status');
  end if;
  perform app_private.check_domain(v_archived, array['active', 'archived', 'all'], 'invalid_archived');
  if p_limit is null or p_limit not between 1 and 100 or p_offset is null or p_offset < 0 then
    raise exception 'invalid_pagination' using errcode = '22023';
  end if;
  v_pattern := '%' || replace(replace(replace(v_search, '\', '\\'), '%', '\%'), '_', '\_') || '%';

  return query
    select a.id, a.name, a.species, a.sex, a.care_status, a.care_mode, a.health_condition,
           a.adoption_available, a.publication_suspended, a.archived_at is not null,
           a.intake_date, a.updated_at, count(*) over ()
    from app_private.animals a
    where (v_search is null or a.name ilike v_pattern
           or (v_search ~* '^[0-9a-f-]{4,36}$' and a.id::text like lower(v_search) || '%'))
      and (p_species is null or a.species = p_species)
      and (p_care_status is null or a.care_status = p_care_status)
      and (v_archived = 'all' or (v_archived = 'archived') = (a.archived_at is not null))
    order by a.archived_at is not null, lower(a.name), a.id
    limit p_limit offset p_offset;
end;
$$;

create function public.animal_get(p_animal_id uuid)
returns table (
  id uuid,
  name text,
  species text,
  sex text,
  coat text,
  estimated_birth_date date,
  age_precision text,
  intake_date date,
  care_status text,
  care_mode text,
  health_condition text,
  adoption_available boolean,
  publication_suspended boolean,
  archived_at timestamptz,
  location_notes text,
  internal_notes text,
  created_at timestamptz,
  created_by_name text,
  updated_at timestamptz,
  updated_by_name text,
  version bigint
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app_private.require_actor(array['manager', 'volunteer']);
  return query
    select a.id, a.name, a.species, a.sex, a.coat, a.estimated_birth_date, a.age_precision,
           a.intake_date, a.care_status, a.care_mode, a.health_condition, a.adoption_available,
           a.publication_suspended, a.archived_at, a.location_notes, a.internal_notes,
           a.created_at, c.display_name, a.updated_at, u.display_name, a.version
    from app_private.animals a
    join app_private.profiles c on c.id = a.created_by
    join app_private.profiles u on u.id = a.updated_by
    where a.id = p_animal_id;
  if not found then
    raise exception 'animal_not_found' using errcode = 'PT404';
  end if;
end;
$$;

create function public.animal_history_list(p_animal_id uuid)
returns table (
  id uuid,
  event_type text,
  effective_on date,
  reason text,
  before_state jsonb,
  after_state jsonb,
  created_at timestamptz,
  author_name text
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app_private.require_actor(array['manager', 'volunteer']);
  if not exists (select 1 from app_private.animals a where a.id = p_animal_id) then
    raise exception 'animal_not_found' using errcode = 'PT404';
  end if;
  return query
    select h.id, h.event_type, h.effective_on, h.reason, h.before_state, h.after_state,
           h.created_at, p.display_name
    from app_private.animal_history h
    join app_private.profiles p on p.id = h.created_by
    where h.animal_id = p_animal_id
    order by h.created_at desc, h.id;
end;
$$;

create function public.health_event_create(
  p_animal_id uuid,
  p_event_type text,
  p_occurred_on date,
  p_description text default null,
  p_details jsonb default '{}'::jsonb
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_actor app_private.profiles := app_private.require_actor(array['manager', 'volunteer']);
  v_type text := app_private.check_domain(p_event_type,
    array['vaccination', 'deworming', 'weight', 'neutering', 'consultation', 'treatment'], 'invalid_event_type');
  v_description text := app_private.opt_text(p_description, 2000, 'invalid_description');
  v_details jsonb;
  v_id uuid := gen_random_uuid();
begin
  perform app_private.lock_animal(p_animal_id);
  v_details := app_private.validate_health_details(v_type, p_occurred_on, v_description, p_details);

  insert into app_private.health_events (id, animal_id, root_id, event_type, occurred_on, description, details, created_by)
  values (v_id, p_animal_id, v_id, v_type, p_occurred_on, v_description, v_details, v_actor.id);

  perform app_private.write_audit(v_actor.id, 'health_event.created', 'health_event', v_id,
    jsonb_build_object('animal_id', p_animal_id, 'event_type', v_type));
  return v_id;
end;
$$;

-- Correção: cria sucessor da versão vigente, mesma cadeia/animal/tipo, com motivo (RN-05).
create function public.health_event_revise(
  p_event_id uuid,
  p_occurred_on date,
  p_description text,
  p_details jsonb,
  p_reason text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_actor app_private.profiles := app_private.require_actor(array['manager', 'volunteer']);
  v_reason text := app_private.opt_text(p_reason, 500, 'invalid_reason');
  v_description text := app_private.opt_text(p_description, 2000, 'invalid_description');
  v_animal_id uuid;
  v_current app_private.health_events;
  v_root_author uuid;
  v_details jsonb;
  v_id uuid := gen_random_uuid();
begin
  if v_reason is null then
    raise exception 'invalid_reason' using errcode = '22023';
  end if;

  select e.animal_id into v_animal_id from app_private.health_events e where e.id = p_event_id;
  if not found then
    raise exception 'health_event_not_found' using errcode = 'PT404';
  end if;
  -- O lock da linha do animal serializa todas as revisões do animal; a leitura do evento e a
  -- checagem de sucessor ocorrem depois dele (o índice único é a barreira final).
  perform app_private.lock_animal(v_animal_id);
  select e.* into v_current from app_private.health_events e where e.id = p_event_id;

  -- Só a versão vigente pode ser revisada (sem bifurcação; o índice único é a barreira final).
  if exists (select 1 from app_private.health_events s where s.supersedes_id = p_event_id) then
    raise exception 'revision_conflict' using errcode = 'PT409';
  end if;

  select r.created_by into v_root_author from app_private.health_events r where r.id = v_current.root_id;
  if v_actor.role <> 'manager' and v_root_author <> v_actor.id then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  v_details := app_private.validate_health_details(v_current.event_type, p_occurred_on, v_description, p_details);

  insert into app_private.health_events (
    id, animal_id, root_id, event_type, occurred_on, description, details, supersedes_id, reason, created_by
  ) values (
    v_id, v_current.animal_id, v_current.root_id, v_current.event_type, p_occurred_on, v_description,
    v_details, p_event_id, v_reason, v_actor.id
  );

  perform app_private.write_audit(v_actor.id, 'health_event.revised', 'health_event', v_id,
    jsonb_build_object('animal_id', v_current.animal_id, 'event_type', v_current.event_type,
                       'supersedes_id', p_event_id, 'root_id', v_current.root_id));
  return v_id;
end;
$$;

create function public.health_event_list(p_animal_id uuid)
returns table (
  id uuid,
  root_id uuid,
  event_type text,
  occurred_on date,
  description text,
  details jsonb,
  supersedes_id uuid,
  reason text,
  created_at timestamptz,
  author_name text,
  is_current boolean,
  can_revise boolean
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_actor app_private.profiles := app_private.require_actor(array['manager', 'volunteer']);
  v_archived boolean;
begin
  select a.archived_at is not null into v_archived from app_private.animals a where a.id = p_animal_id;
  if not found then
    raise exception 'animal_not_found' using errcode = 'PT404';
  end if;
  return query
    select e.id, e.root_id, e.event_type, e.occurred_on, e.description, e.details, e.supersedes_id,
           e.reason, e.created_at, p.display_name,
           not exists (select 1 from app_private.health_events s where s.supersedes_id = e.id),
           not v_archived
             and not exists (select 1 from app_private.health_events s where s.supersedes_id = e.id)
             and (v_actor.role = 'manager' or r.created_by = v_actor.id)
    from app_private.health_events e
    join app_private.health_events r on r.id = e.root_id
    join app_private.profiles p on p.id = e.created_by
    where e.animal_id = p_animal_id
    order by e.occurred_on desc nulls last, e.created_at desc, e.id;
end;
$$;

-- Pré-checagem da Edge Function antes de receber/armazenar o arquivo.
create function public.animal_photo_check(p_animal_id uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  v_archived timestamptz;
begin
  perform app_private.require_actor(array['manager', 'volunteer']);
  select a.archived_at into v_archived from app_private.animals a where a.id = p_animal_id;
  if not found then
    raise exception 'animal_not_found' using errcode = 'PT404';
  end if;
  if v_archived is not null then
    raise exception 'animal_archived' using errcode = 'PT409';
  end if;
  return true;
end;
$$;

-- Registro dos metadados após o upload validado; o objeto precisa existir no bucket privado e
-- conferir com tipo e tamanho armazenados (clientes não têm política de escrita no bucket).
create function public.animal_photo_register(
  p_animal_id uuid,
  p_object_path text,
  p_mime_type text,
  p_size_bytes integer,
  p_width integer,
  p_height integer
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_actor app_private.profiles := app_private.require_actor(array['manager', 'volunteer']);
  v_object jsonb;
  v_id uuid;
begin
  perform app_private.lock_animal(p_animal_id);
  perform app_private.check_domain(p_mime_type, array['image/jpeg', 'image/png'], 'invalid_photo');
  if p_object_path is null
     or split_part(p_object_path, '/', 1) <> p_animal_id::text
     or p_size_bytes is null or p_size_bytes not between 1 and 5242880
     or p_width is null or p_width not between 1 and 8000
     or p_height is null or p_height not between 1 and 8000 then
    raise exception 'invalid_photo' using errcode = '22023';
  end if;

  select o.metadata into v_object from app_private.animal_photo_objects o where o.name = p_object_path;
  if v_object is null
     or (v_object ->> 'size')::bigint is distinct from p_size_bytes::bigint
     or v_object ->> 'mimetype' is distinct from p_mime_type then
    raise exception 'invalid_photo' using errcode = '22023';
  end if;

  insert into app_private.animal_photos (animal_id, object_path, mime_type, size_bytes, width, height, created_by)
  values (p_animal_id, p_object_path, p_mime_type, p_size_bytes, p_width, p_height, v_actor.id)
  on conflict (object_path) do nothing
  returning id into v_id;
  if v_id is null then
    -- Reenvio do mesmo registro: devolve o existente (idempotente).
    select ph.id into v_id from app_private.animal_photos ph
    where ph.object_path = p_object_path and ph.animal_id = p_animal_id;
    if v_id is null then
      raise exception 'invalid_photo' using errcode = '22023';
    end if;
    return v_id;
  end if;

  perform app_private.write_audit(v_actor.id, 'animal_photo.added', 'animal_photo', v_id,
    jsonb_build_object('animal_id', p_animal_id, 'mime_type', p_mime_type, 'size_bytes', p_size_bytes));
  return v_id;
end;
$$;

create function public.animal_photo_list(p_animal_id uuid)
returns table (
  id uuid,
  object_path text,
  mime_type text,
  size_bytes integer,
  width integer,
  height integer,
  created_at timestamptz,
  author_name text
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app_private.require_actor(array['manager', 'volunteer']);
  if not exists (select 1 from app_private.animals a where a.id = p_animal_id) then
    raise exception 'animal_not_found' using errcode = 'PT404';
  end if;
  return query
    select ph.id, ph.object_path, ph.mime_type, ph.size_bytes, ph.width, ph.height, ph.created_at, p.display_name
    from app_private.animal_photos ph
    join app_private.profiles p on p.id = ph.created_by
    where ph.animal_id = p_animal_id
    order by ph.created_at desc, ph.id;
end;
$$;

-- Autoriza a leitura de uma foto registrada pelo proxy `animal-photos`: integrante ativo com sessão
-- válida; o cliente informa o id da foto, nunca um caminho arbitrário.
create function public.animal_photo_access(p_photo_id uuid)
returns table (object_path text, mime_type text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app_private.require_actor(array['manager', 'volunteer']);
  return query
    select ph.object_path, ph.mime_type from app_private.animal_photos ph where ph.id = p_photo_id;
  if not found then
    raise exception 'photo_not_found' using errcode = 'PT404';
  end if;
end;
$$;

-- Consulta de auditoria (RF-13): gestor, filtros por período, responsável e entidade.
create function public.audit_list(
  p_from timestamptz default null,
  p_to timestamptz default null,
  p_actor_id uuid default null,
  p_entity_type text default null,
  p_entity_id uuid default null,
  p_limit integer default 50,
  p_offset integer default 0
) returns table (
  id uuid,
  occurred_at timestamptz,
  actor_id uuid,
  actor_name text,
  action text,
  entity_type text,
  entity_id uuid,
  outcome text,
  changes jsonb,
  reason text,
  total_count bigint
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app_private.require_actor(array['manager']);
  if p_limit is null or p_limit not between 1 and 200 or p_offset is null or p_offset < 0 then
    raise exception 'invalid_pagination' using errcode = '22023';
  end if;
  if p_from is not null and p_to is not null and p_to < p_from then
    raise exception 'invalid_period' using errcode = '22023';
  end if;
  if p_entity_type is not null and p_entity_type !~ '^[a-z_]+$' then
    raise exception 'invalid_entity_type' using errcode = '22023';
  end if;
  return query
    select e.id, e.occurred_at, e.actor_id, p.display_name, e.action, e.entity_type, e.entity_id,
           e.outcome, e.changes, e.reason, count(*) over ()
    from app_private.audit_events e
    left join app_private.profiles p on p.id = e.actor_id
    where (p_from is null or e.occurred_at >= p_from)
      and (p_to is null or e.occurred_at < p_to)
      and (p_actor_id is null or e.actor_id = p_actor_id)
      and (p_entity_type is null or e.entity_type = p_entity_type)
      and (p_entity_id is null or e.entity_id = p_entity_id)
    order by e.occurred_at desc, e.id
    limit p_limit offset p_offset;
end;
$$;

-- 9. Dono e privilégios: nada executável por padrão; concessões explícitas.
do $$
declare
  f regprocedure;
begin
  for f in
    select p.oid::regprocedure
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('app_private', 'public')
      and p.proname in (
        'institution_today', 'animals_force_unavailable', 'animals_before_update', 'opt_text',
        'check_domain', 'check_past_date', 'lock_animal', 'validate_health_details',
        'check_animal_version', 'animal_photo_access',
        'animal_create', 'animal_update', 'animal_set_archived', 'animal_list', 'animal_get',
        'animal_history_list', 'health_event_create', 'health_event_revise', 'health_event_list',
        'animal_photo_check', 'animal_photo_register', 'animal_photo_list', 'audit_list'
      )
  loop
    execute format('alter function %s owner to app_api_owner', f);
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
  end loop;
end;
$$;

grant execute on function
  public.animal_create(text, text, text, text, date, text, date, text, text, text, text),
  public.animal_update(uuid, bigint, text, text, text, text, date, text, date, text, text, text, text, text),
  public.animal_set_archived(uuid, boolean, bigint, text),
  public.animal_list(text, text, text, text, integer, integer),
  public.animal_get(uuid),
  public.animal_photo_access(uuid),
  public.animal_history_list(uuid),
  public.health_event_create(uuid, text, date, text, jsonb),
  public.health_event_revise(uuid, date, text, jsonb, text),
  public.health_event_list(uuid),
  public.animal_photo_check(uuid),
  public.animal_photo_register(uuid, text, text, integer, integer, integer),
  public.animal_photo_list(uuid),
  public.audit_list(timestamptz, timestamptz, uuid, text, uuid, integer, integer)
to authenticated;
