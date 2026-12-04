-- CampusPet-next — E3 / aprovações e adoções (RF-05/06/07/08/12/13; RN-04/06/07/08/09/13/14/15;
-- docs/04 §3–§5, §4.1; docs/05 §5)
--
-- Escopo E3:
-- - central de pendências genérica (`approvals`), reutilizável pelo financeiro da E4;
-- - idempotência por chave de intenção (submissões e comandos diretos críticos), durável;
-- - óbito: proposta do voluntário com suspensão preventiva auditada ou confirmação direta do
--   gestor; cancelamento/rejeição mantêm a suspensão; remoção explícita pelo gestor;
-- - publicação: snapshot aprovado separado do cadastro, disponibilidade e despublicação na
--   origem quando o animal deixa de ser elegível;
-- - solicitações de interesse: gestão interna e transições de RN-08; a recepção é função
--   interna (o endpoint público com honeypot, rate limit e janela de 24 h é da E5);
-- - adoção: direta pelo gestor ou por proposta, atômica, uma ativa por animal, autoria
--   original e gestor confirmador; arquivamento bloqueado com adoção ativa.
-- Fora do escopo (decisão pendente, relatório 12): retificação de óbito e retorno de adoção
-- (exceções adiáveis de RN-06/RN-09) — sem transição alternativa.
--
-- Ordem global de locks (04 §4.1): animal → publicação → solicitações → adoção → pendência.
--
-- Erros adicionais: PT404 approval_not_found | request_not_found;
--   PT409 pending_conflict | approval_stale | approval_not_pending | idempotency_key_reused |
--         active_adoption | animal_not_in_care | animal_suspended | animal_not_eligible |
--         request_not_approved | invalid_transition;
--   22023 invalid_<campo>.

-- 1. Segredo da instalação e impressão digital de payloads ---------------------------------
-- O segredo é gerado no banco de cada instalação (nunca versionado) e só é lido pela função
-- de impressão digital, de dono `postgres`. Fingerprints protegem payloads com dados pessoais
-- (04 §4.1: HMAC com segredo do servidor).
create table app_private.installation_secrets (
  name text primary key,
  value bytea not null check (octet_length(value) >= 32)
);
alter table app_private.installation_secrets enable row level security;
revoke all on app_private.installation_secrets from public, anon, authenticated, service_role, app_api_owner;
insert into app_private.installation_secrets (name, value)
values ('idempotency_hmac', extensions.gen_random_bytes(32));

create function app_private.payload_fingerprint(p_operation text, p_payload jsonb) returns text
language sql stable security definer set search_path = '' as $$
  -- jsonb tem representação textual canônica (chaves ordenadas, sem duplicatas).
  select encode(extensions.hmac(convert_to(p_operation || ':' || p_payload::text, 'UTF8'), s.value, 'sha256'), 'hex')
  from app_private.installation_secrets s where s.name = 'idempotency_hmac'
$$;
revoke all on function app_private.payload_fingerprint(text, jsonb) from public, anon, authenticated, service_role;
grant execute on function app_private.payload_fingerprint(text, jsonb) to app_api_owner;

-- 2. Chaves de idempotência de comandos diretos (durável; sem PII bruta) ---------------------
create table app_private.idempotency_keys (
  actor_scope text not null check (actor_scope ~ '^(user:[0-9a-f-]{36}|public:[a-z_]+)$'),
  request_key uuid not null,
  operation text not null check (operation ~ '^[a-z_.]+$'),
  request_fingerprint text not null check (request_fingerprint ~ '^[0-9a-f]{64}$'),
  response_payload jsonb not null default '{}'::jsonb check (jsonb_typeof(response_payload) = 'object'),
  created_at timestamptz not null default now(),
  primary key (actor_scope, request_key)
);

-- Reserva atômica: devolve NULL quando a chave é nova (prosseguir) ou a resposta mínima já
-- gravada para a mesma operação e payload. Reenvio concorrente espera o commit da primeira
-- transação na PK; reutilização com outro conteúdo é recusada.
create function app_private.idempotency_begin(
  p_scope text, p_key uuid, p_operation text, p_fingerprint text
) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_row app_private.idempotency_keys;
begin
  if p_key is null then
    raise exception 'invalid_request_key' using errcode = '22023';
  end if;
  insert into app_private.idempotency_keys (actor_scope, request_key, operation, request_fingerprint)
  values (p_scope, p_key, p_operation, p_fingerprint)
  on conflict do nothing;
  if found then
    return null;
  end if;
  select k.* into v_row from app_private.idempotency_keys k
  where k.actor_scope = p_scope and k.request_key = p_key;
  if v_row.operation <> p_operation or v_row.request_fingerprint <> p_fingerprint then
    raise exception 'idempotency_key_reused' using errcode = 'PT409';
  end if;
  return v_row.response_payload;
end;
$$;

create function app_private.idempotency_finish(p_scope text, p_key uuid, p_response jsonb) returns void
language sql set search_path = '' as $$
  update app_private.idempotency_keys k set response_payload = p_response
  where k.actor_scope = p_scope and k.request_key = p_key;
$$;

-- 3. Histórico: novos eventos de situação/exposição ------------------------------------------
alter table app_private.animal_history drop constraint animal_history_event_type_check;
alter table app_private.animal_history add constraint animal_history_event_type_check check (event_type in (
  'created', 'care_mode_changed', 'health_condition_changed', 'archived', 'restored',
  'suspended', 'suspension_lifted', 'deceased', 'adopted', 'availability_changed', 'published', 'unpublished'
));
alter table app_private.animal_history add constraint animal_history_lift_reason
  check (event_type <> 'suspension_lifted' or reason is not null);

-- 4. Publicação: snapshot aprovado separado do cadastro interno (RN-07) ----------------------
create table app_private.animal_publications (
  id uuid primary key default gen_random_uuid(),
  animal_id uuid not null unique references app_private.animals (id) on delete restrict,
  public_name text not null check (char_length(public_name) between 1 and 120 and public_name = btrim(public_name)),
  species text not null check (species in ('dog', 'cat', 'other', 'unknown')),
  sex text not null default 'unknown' check (sex in ('male', 'female', 'unknown')),
  age_group text not null default 'unknown' check (age_group in ('juvenile', 'young', 'adult', 'senior', 'unknown')),
  coat text check (coat is null or (char_length(coat) between 1 and 120 and coat = btrim(coat))),
  description text not null check (char_length(description) between 1 and 2000),
  published boolean not null default false,
  approved_at timestamptz not null,
  approved_by uuid not null references app_private.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version bigint not null default 1 check (version > 0)
);

create table app_private.publication_photos (
  publication_id uuid not null references app_private.animal_publications (id) on delete restrict,
  photo_id uuid not null references app_private.animal_photos (id) on delete restrict,
  sort_order smallint not null check (sort_order between 0 and 19),
  primary key (publication_id, photo_id),
  unique (publication_id, sort_order)
);

create function app_private.publications_before_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.id is distinct from old.id or new.animal_id is distinct from old.animal_id
     or new.created_at is distinct from old.created_at then
    raise exception 'immutable_field' using errcode = '42501';
  end if;
  new.updated_at := now();
  new.version := old.version + 1;
  return new;
end;
$$;
create trigger animal_publications_before_update
  before update on app_private.animal_publications
  for each row execute function app_private.publications_before_update();
create trigger animal_publications_no_delete
  before delete on app_private.animal_publications
  for each row execute function app_private.reject_mutation();

-- Elegibilidade de exposição (RN-07), avaliada na origem a cada consulta. Pendência de óbito
-- sempre ativa a suspensão, portanto é coberta por `publication_suspended`.
create function app_private.animal_exposable(p_animal app_private.animals) returns boolean
language sql immutable set search_path = '' as $$
  select p_animal.care_status = 'in_care' and p_animal.archived_at is null and p_animal.adoption_available
     and p_animal.health_condition <> 'critical' and not p_animal.publication_suspended
$$;

-- Despublicação na origem (04 §4.1): ao perder elegibilidade (adotado, falecido, arquivado,
-- crítico, suspenso ou indisponível), inclusive por DML administrativo. Nunca republica.
create function app_private.animals_unpublish_ineligible() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not app_private.animal_exposable(new) then
    update app_private.animal_publications p set published = false
    where p.animal_id = new.id and p.published;
  end if;
  return null;
end;
$$;
create trigger animals_unpublish_ineligible
  after update of care_status, archived_at, health_condition, publication_suspended, adoption_available
  on app_private.animals
  for each row execute function app_private.animals_unpublish_ineligible();

-- 5. Solicitações de interesse (RN-08) ------------------------------------------------------
create table app_private.adoption_requests (
  id uuid primary key default gen_random_uuid(),
  animal_id uuid not null references app_private.animals (id) on delete restrict,
  -- Contatos anuláveis para permitir minimização posterior controlada; a recepção exige nome e
  -- ao menos um contato válido.
  contact_name text check (contact_name is null or char_length(contact_name) between 1 and 120),
  email text check (email is null or (char_length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  phone text check (phone is null or phone ~ '^\+?[0-9]{8,15}$'),
  message text check (message is null or char_length(message) between 1 and 1000),
  status text not null default 'received'
    check (status in ('received', 'in_review', 'approved', 'rejected', 'closed')),
  decision_reason text check (decision_reason is null or char_length(decision_reason) between 1 and 500),
  reviewed_by uuid references app_private.profiles (id) on delete restrict,
  reviewed_at timestamptz,
  privacy_notice_version text not null check (char_length(privacy_notice_version) between 1 and 40),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version bigint not null default 1 check (version > 0),
  constraint adoption_requests_reason check (status not in ('rejected', 'closed') or decision_reason is not null)
);
create index adoption_requests_animal_status_idx on app_private.adoption_requests (animal_id, status);
create index adoption_requests_created_idx on app_private.adoption_requests (created_at);

create function app_private.adoption_requests_before_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.id is distinct from old.id or new.animal_id is distinct from old.animal_id
     or new.created_at is distinct from old.created_at
     or new.privacy_notice_version is distinct from old.privacy_notice_version then
    raise exception 'immutable_field' using errcode = '42501';
  end if;
  new.updated_at := now();
  new.version := old.version + 1;
  return new;
end;
$$;
create trigger adoption_requests_before_update
  before update on app_private.adoption_requests
  for each row execute function app_private.adoption_requests_before_update();
create trigger adoption_requests_no_delete
  before delete on app_private.adoption_requests
  for each row execute function app_private.reject_mutation();

-- 6. Central de pendências (RN-13/14), genérica ---------------------------------------------
-- A E4 amplia `operation_type` (doações e despesas) e torna `animal_id` opcional por tipo.
create table app_private.approvals (
  id uuid primary key default gen_random_uuid(),
  operation_type text not null check (operation_type in ('death', 'adoption', 'publication')),
  animal_id uuid references app_private.animals (id) on delete restrict,
  payload jsonb not null check (jsonb_typeof(payload) = 'object'),
  expected_versions jsonb not null default '{}'::jsonb check (jsonb_typeof(expected_versions) = 'object'),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  submitted_by uuid not null references app_private.profiles (id) on delete restrict,
  submitted_at timestamptz not null default now(),
  decided_by uuid references app_private.profiles (id) on delete restrict,
  decided_at timestamptz,
  decision_reason text check (decision_reason is null or char_length(decision_reason) between 1 and 500),
  result_entity_id uuid,
  request_key uuid not null,
  request_fingerprint text not null check (request_fingerprint ~ '^[0-9a-f]{64}$'),
  unique (submitted_by, request_key),
  constraint approvals_decision_pair check ((status = 'pending') = (decided_at is null) and (decided_at is null) = (decided_by is null)),
  constraint approvals_reason check (status not in ('rejected', 'cancelled') or decision_reason is not null),
  constraint approvals_result check ((status = 'approved') = (result_entity_id is not null)),
  constraint approvals_animal_required check (operation_type not in ('death', 'adoption', 'publication') or animal_id is not null)
);
-- Barreira final para pendências do mesmo tipo; incompatibilidades entre tipos são verificadas
-- sob o lock do animal (submissão e comandos diretos).
create unique index approvals_one_pending_per_type on app_private.approvals (animal_id, operation_type)
  where status = 'pending' and animal_id is not null;
create index approvals_status_idx on app_private.approvals (status, submitted_at);
create index approvals_submitter_idx on app_private.approvals (submitted_by, submitted_at);

create function app_private.approvals_before_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- Decisão terminal; proposta imutável (cancelar e reenviar para mudar, RN-13).
  if old.status <> 'pending' then
    raise exception 'approval_not_pending' using errcode = 'PT409';
  end if;
  if new.id is distinct from old.id or new.operation_type is distinct from old.operation_type
     or new.animal_id is distinct from old.animal_id or new.payload is distinct from old.payload
     or new.expected_versions is distinct from old.expected_versions
     or new.submitted_by is distinct from old.submitted_by or new.submitted_at is distinct from old.submitted_at
     or new.request_key is distinct from old.request_key
     or new.request_fingerprint is distinct from old.request_fingerprint then
    raise exception 'immutable_field' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger approvals_before_update
  before update on app_private.approvals
  for each row execute function app_private.approvals_before_update();
create trigger approvals_no_delete
  before delete on app_private.approvals
  for each row execute function app_private.reject_mutation();

-- 7. Adoções efetivadas (RN-09) -------------------------------------------------------------
create table app_private.adoptions (
  id uuid primary key default gen_random_uuid(),
  animal_id uuid not null references app_private.animals (id) on delete restrict,
  request_id uuid unique references app_private.adoption_requests (id) on delete restrict,
  adopter_name text check (adopter_name is null or char_length(adopter_name) between 1 and 120),
  adopter_contact text check (adopter_contact is null or char_length(adopter_contact) between 1 and 200),
  effective_on date not null,
  status text not null default 'active' check (status in ('active', 'returned', 'corrected')),
  closed_on date,
  closure_reason text check (closure_reason is null or char_length(closure_reason) between 1 and 500),
  created_at timestamptz not null default now(),
  -- Autor original (submissor ou gestor direto) e gestor confirmador (04 §3).
  created_by uuid not null references app_private.profiles (id) on delete restrict,
  confirmed_by uuid not null references app_private.profiles (id) on delete restrict,
  source_approval_id uuid unique references app_private.approvals (id) on delete restrict,
  constraint adoptions_closure check ((status = 'active') = (closed_on is null))
);
create unique index adoptions_one_active on app_private.adoptions (animal_id) where status = 'active';
create index adoptions_effective_idx on app_private.adoptions (effective_on);

-- Retorno/correção (RN-09) não implementados nesta etapa: nenhuma alteração ordinária.
create trigger adoptions_no_update_delete
  before update or delete on app_private.adoptions
  for each row execute function app_private.reject_mutation();

-- 8. RLS e privilégios das tabelas ----------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['idempotency_keys', 'animal_publications', 'publication_photos',
                           'adoption_requests', 'approvals', 'adoptions'] loop
    execute format('alter table app_private.%I enable row level security', t);
    execute format('create policy %I on app_private.%I for select to app_api_owner using (true)', t || '_api_select', t);
    execute format('create policy %I on app_private.%I for insert to app_api_owner with check (true)', t || '_api_insert', t);
    execute format('revoke all on app_private.%I from public, anon, authenticated, service_role', t);
  end loop;
end;
$$;
create policy idempotency_keys_api_update on app_private.idempotency_keys for update to app_api_owner using (true) with check (true);
create policy animal_publications_api_update on app_private.animal_publications for update to app_api_owner using (true) with check (true);
create policy publication_photos_api_delete on app_private.publication_photos for delete to app_api_owner using (true);
create policy adoption_requests_api_update on app_private.adoption_requests for update to app_api_owner using (true) with check (true);
create policy approvals_api_update on app_private.approvals for update to app_api_owner using (true) with check (true);
grant select, insert, update on app_private.idempotency_keys, app_private.animal_publications,
  app_private.adoption_requests, app_private.approvals to app_api_owner;
grant select, insert, delete on app_private.publication_photos to app_api_owner;
grant select, insert on app_private.adoptions to app_api_owner;

-- 9. Validação de payloads (puras: normalizam e recusam campos desconhecidos) ----------------
create function app_private.reject_unknown_keys(p jsonb, p_allowed text[]) returns void
language plpgsql immutable set search_path = '' as $$
declare
  k text;
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'invalid_payload' using errcode = '22023';
  end if;
  for k in select jsonb_object_keys(p) loop
    if not (k = any (p_allowed)) then
      raise exception 'invalid_payload' using errcode = '22023';
    end if;
  end loop;
end;
$$;

create function app_private.json_text(p jsonb, p_key text) returns text
language plpgsql immutable set search_path = '' as $$
begin
  if p -> p_key is null or p -> p_key = 'null'::jsonb then
    return null;
  end if;
  if jsonb_typeof(p -> p_key) <> 'string' then
    raise exception 'invalid_%', p_key using errcode = '22023';
  end if;
  return p ->> p_key;
end;
$$;

create function app_private.json_date(p jsonb, p_key text) returns date
language plpgsql immutable set search_path = '' as $$
declare
  v text := app_private.json_text(p, p_key);
begin
  if v is null then
    return null;
  end if;
  if v !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception 'invalid_%', p_key using errcode = '22023';
  end if;
  return v::date;
exception when datetime_field_overflow or invalid_datetime_format then
  raise exception 'invalid_%', p_key using errcode = '22023';
end;
$$;

-- Óbito: data (NULL = desconhecida), causa (NULL = desconhecida) e observações (RN-06).
create function app_private.validate_death_payload(p jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_on date;
begin
  perform app_private.reject_unknown_keys(p, array['occurred_on', 'cause', 'notes']);
  v_on := app_private.check_past_date(app_private.json_date(p, 'occurred_on'), 'invalid_occurred_on');
  return jsonb_build_object(
    'occurred_on', v_on,
    'cause', app_private.opt_text(app_private.json_text(p, 'cause'), 500, 'invalid_cause'),
    'notes', app_private.opt_text(app_private.json_text(p, 'notes'), 1000, 'invalid_notes'));
end;
$$;

-- Adoção: adotante (nome e contato obrigatórios na confirmação), data e solicitação opcional.
create function app_private.validate_adoption_payload(p jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_name text;
  v_contact text;
  v_on date;
  v_request uuid;
begin
  perform app_private.reject_unknown_keys(p, array['adopter_name', 'adopter_contact', 'effective_on', 'request_id']);
  v_name := app_private.opt_text(app_private.json_text(p, 'adopter_name'), 120, 'invalid_adopter_name');
  v_contact := app_private.opt_text(app_private.json_text(p, 'adopter_contact'), 200, 'invalid_adopter_contact');
  if v_name is null then
    raise exception 'invalid_adopter_name' using errcode = '22023';
  end if;
  if v_contact is null then
    raise exception 'invalid_adopter_contact' using errcode = '22023';
  end if;
  v_on := app_private.check_past_date(app_private.json_date(p, 'effective_on'), 'invalid_effective_on');
  if v_on is null then
    raise exception 'invalid_effective_on' using errcode = '22023';
  end if;
  begin
    v_request := app_private.json_text(p, 'request_id')::uuid;
  exception when invalid_text_representation then
    raise exception 'invalid_request_id' using errcode = '22023';
  end;
  return jsonb_build_object('adopter_name', v_name, 'adopter_contact', v_contact,
    'effective_on', v_on, 'request_id', v_request);
end;
$$;

-- Publicação: disponibilidade, situação publicada e conteúdo público autorizado (RN-07).
create function app_private.validate_publication_payload(p jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_photos jsonb;
  v_ids uuid[] := array[]::uuid[];
  v_item jsonb;
  v_name text;
  v_description text;
begin
  perform app_private.reject_unknown_keys(p, array['adoption_available', 'published', 'public_name', 'species',
    'sex', 'age_group', 'coat', 'description', 'photo_ids']);
  if jsonb_typeof(p -> 'adoption_available') is distinct from 'boolean' then
    raise exception 'invalid_adoption_available' using errcode = '22023';
  end if;
  if jsonb_typeof(p -> 'published') is distinct from 'boolean' then
    raise exception 'invalid_published' using errcode = '22023';
  end if;
  v_name := app_private.opt_text(app_private.json_text(p, 'public_name'), 120, 'invalid_public_name');
  v_description := app_private.opt_text(app_private.json_text(p, 'description'), 2000, 'invalid_description');
  if v_name is null then
    raise exception 'invalid_public_name' using errcode = '22023';
  end if;
  if v_description is null then
    raise exception 'invalid_description' using errcode = '22023';
  end if;
  v_photos := coalesce(p -> 'photo_ids', '[]'::jsonb);
  if jsonb_typeof(v_photos) <> 'array' or jsonb_array_length(v_photos) > 20 then
    raise exception 'invalid_photo_ids' using errcode = '22023';
  end if;
  for v_item in select jsonb_array_elements(v_photos) loop
    begin
      if jsonb_typeof(v_item) <> 'string' or (v_item #>> '{}')::uuid = any (v_ids) then
        raise exception 'invalid_photo_ids' using errcode = '22023';
      end if;
      v_ids := array_append(v_ids, (v_item #>> '{}')::uuid);
    exception when invalid_text_representation then
      raise exception 'invalid_photo_ids' using errcode = '22023';
    end;
  end loop;
  if (p ->> 'published')::boolean and not (p ->> 'adoption_available')::boolean then
    raise exception 'invalid_published' using errcode = '22023';
  end if;
  if (p ->> 'published')::boolean and cardinality(v_ids) = 0 then
    raise exception 'publication_requires_photo' using errcode = '22023';
  end if;
  return jsonb_build_object(
    'adoption_available', (p ->> 'adoption_available')::boolean,
    'published', (p ->> 'published')::boolean,
    'public_name', v_name,
    'species', app_private.check_domain(app_private.json_text(p, 'species'), array['dog', 'cat', 'other', 'unknown'], 'invalid_species'),
    'sex', app_private.check_domain(coalesce(app_private.json_text(p, 'sex'), 'unknown'), array['male', 'female', 'unknown'], 'invalid_sex'),
    'age_group', app_private.check_domain(coalesce(app_private.json_text(p, 'age_group'), 'unknown'),
      array['juvenile', 'young', 'adult', 'senior', 'unknown'], 'invalid_age_group'),
    'coat', app_private.opt_text(app_private.json_text(p, 'coat'), 120, 'invalid_coat'),
    'description', v_description,
    'photo_ids', to_jsonb(v_ids));
end;
$$;

create function app_private.validate_approval_payload(p_type text, p jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
begin
  return case p_type
    when 'death' then app_private.validate_death_payload(p)
    when 'adoption' then app_private.validate_adoption_payload(p)
    when 'publication' then app_private.validate_publication_payload(p)
    else null
  end;
end;
$$;

-- 10. Regras de estado compartilhadas (executadas sob o lock do animal) ---------------------

-- Pendências incompatíveis (RN-14): óbito exclui qualquer outra; adoção exclui adoção e óbito;
-- publicação exclui publicação e óbito. Vale para submissões e comandos diretos do gestor.
create function app_private.check_pending_compatible(p_animal_id uuid, p_type text) returns void
language plpgsql stable set search_path = '' as $$
begin
  if exists (
    select 1 from app_private.approvals ap
    where ap.animal_id = p_animal_id and ap.status = 'pending'
      and (p_type = 'death' or ap.operation_type = 'death' or ap.operation_type = p_type)
  ) then
    raise exception 'pending_conflict' using errcode = 'PT409';
  end if;
end;
$$;

create function app_private.require_in_care(p_animal app_private.animals) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if p_animal.care_status <> 'in_care' then
    raise exception 'animal_not_in_care' using errcode = 'PT409';
  end if;
end;
$$;

-- Precondições por tipo, avaliadas na submissão e de novo na efetivação (RN-14).
create function app_private.check_operation_preconditions(
  p_type text, p_animal app_private.animals, p_payload jsonb
) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_request app_private.adoption_requests;
  v_photo uuid;
begin
  perform app_private.require_in_care(p_animal);
  if p_type = 'adoption' then
    if p_animal.publication_suspended then
      raise exception 'animal_suspended' using errcode = 'PT409';
    end if;
    if exists (select 1 from app_private.adoptions d where d.animal_id = p_animal.id and d.status = 'active') then
      raise exception 'active_adoption' using errcode = 'PT409';
    end if;
    if p_payload ->> 'request_id' is not null then
      select r.* into v_request from app_private.adoption_requests r where r.id = (p_payload ->> 'request_id')::uuid;
      if not found or v_request.animal_id <> p_animal.id then
        raise exception 'request_not_found' using errcode = 'PT404';
      end if;
      if v_request.status <> 'approved' then
        raise exception 'request_not_approved' using errcode = 'PT409';
      end if;
      return jsonb_build_object('request_version', v_request.version);
    end if;
    return '{}'::jsonb;
  elsif p_type = 'publication' then
    for v_photo in select (jsonb_array_elements_text(p_payload -> 'photo_ids'))::uuid loop
      if not exists (select 1 from app_private.animal_photos ph where ph.id = v_photo and ph.animal_id = p_animal.id) then
        raise exception 'invalid_photo_ids' using errcode = '22023';
      end if;
    end loop;
    -- Token de concorrência da publicação: versão do animal. Toda efetivação de publicação toca a
    -- linha do animal, e mudanças externas de disponibilidade/elegibilidade (arquivamento,
    -- restauração, suspensão, saúde) também; proposta preenchida antes de qualquer uma delas é
    -- recusada (RN-14).
    return jsonb_build_object('animal_version', p_animal.version);
  end if;
  return '{}'::jsonb;
end;
$$;

create function app_private.close_open_requests(
  p_animal_id uuid, p_reason text, p_actor uuid, p_except uuid default null
) returns integer
language plpgsql set search_path = '' as $$
declare
  v_count integer;
begin
  update app_private.adoption_requests r set status = 'closed', decision_reason = p_reason,
    reviewed_by = p_actor, reviewed_at = now()
  where r.animal_id = p_animal_id and r.status in ('received', 'in_review', 'approved')
    and (p_except is null or r.id <> p_except);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- 11. Efeitos oficiais (mesma função para comando direto e aprovação; 05 §5) ---------------

create function app_private.apply_death(
  p_animal app_private.animals, p_payload jsonb, p_author uuid, p_confirmer uuid, p_approval_id uuid
) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_history uuid;
  v_closed integer;
begin
  update app_private.animals a set care_status = 'deceased', updated_by = p_confirmer where a.id = p_animal.id;
  v_closed := app_private.close_open_requests(p_animal.id, 'Animal falecido', p_confirmer);
  insert into app_private.animal_history (animal_id, event_type, effective_on, reason, before_state, after_state, created_by)
  values (p_animal.id, 'deceased', coalesce((p_payload ->> 'occurred_on')::date, app_private.institution_today()),
    null, jsonb_build_object('care_status', p_animal.care_status),
    jsonb_build_object('care_status', 'deceased', 'occurred_on', p_payload -> 'occurred_on',
      'date_known', p_payload ->> 'occurred_on' is not null, 'cause', p_payload -> 'cause',
      'notes', p_payload -> 'notes', 'submitted_by', p_author),
    p_confirmer)
  returning id into v_history;
  -- Auditoria sem texto livre (causa/observações ficam no histórico).
  perform app_private.write_audit(p_confirmer, 'animal.death_confirmed', 'animal', p_animal.id,
    jsonb_build_object('history_id', v_history, 'author_id', p_author, 'approval_id', p_approval_id,
      'requests_closed', v_closed));
  return v_history;
end;
$$;

create function app_private.apply_adoption(
  p_animal app_private.animals, p_payload jsonb, p_expected jsonb, p_author uuid, p_confirmer uuid,
  p_approval_id uuid
) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_request_id uuid := (p_payload ->> 'request_id')::uuid;
  v_request app_private.adoption_requests;
  v_id uuid;
  v_closed integer;
begin
  if v_request_id is not null then
    select r.* into v_request from app_private.adoption_requests r where r.id = v_request_id for update;
    if v_request.version <> (p_expected ->> 'request_version')::bigint then
      raise exception 'version_conflict' using errcode = 'PT409';
    end if;
  end if;
  insert into app_private.adoptions (animal_id, request_id, adopter_name, adopter_contact, effective_on,
    created_by, confirmed_by, source_approval_id)
  values (p_animal.id, v_request_id, p_payload ->> 'adopter_name', p_payload ->> 'adopter_contact',
    (p_payload ->> 'effective_on')::date, p_author, p_confirmer, p_approval_id)
  returning id into v_id;
  update app_private.animals a set care_status = 'adopted', updated_by = p_confirmer where a.id = p_animal.id;
  -- A solicitação vinculada é encerrada com o mesmo motivo e no mesmo comando das demais: a
  -- consulta de interesses não distingue qual delas originou a adoção (RN-15).
  v_closed := app_private.close_open_requests(p_animal.id, 'Animal adotado', p_confirmer);
  insert into app_private.animal_history (animal_id, event_type, effective_on, before_state, after_state, created_by)
  values (p_animal.id, 'adopted', (p_payload ->> 'effective_on')::date,
    jsonb_build_object('care_status', p_animal.care_status),
    jsonb_build_object('care_status', 'adopted', 'adoption_id', v_id), p_confirmer);
  -- Sem dados do adotante na auditoria (RN-15).
  perform app_private.write_audit(p_confirmer, 'adoption.confirmed', 'adoption', v_id,
    jsonb_build_object('animal_id', p_animal.id, 'request_id', v_request_id, 'author_id', p_author,
      'approval_id', p_approval_id, 'requests_closed', v_closed));
  return v_id;
end;
$$;

create function app_private.apply_publication(
  p_animal app_private.animals, p_payload jsonb, p_expected jsonb, p_author uuid, p_confirmer uuid,
  p_approval_id uuid
) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_pub app_private.animal_publications;
  v_after app_private.animals;
  v_available boolean := (p_payload ->> 'adoption_available')::boolean;
  v_published boolean := (p_payload ->> 'published')::boolean;
  v_was_published boolean;
  v_photo text;
  v_order integer := 0;
begin
  if p_animal.version <> (p_expected ->> 'animal_version')::bigint then
    raise exception 'version_conflict' using errcode = 'PT409';
  end if;
  select pu.* into v_pub from app_private.animal_publications pu where pu.animal_id = p_animal.id for update;
  v_was_published := coalesce(v_pub.published, false);

  -- Sempre toca a linha do animal: a versão do animal é o token de concorrência da publicação.
  update app_private.animals a set adoption_available = v_available, updated_by = p_confirmer
  where a.id = p_animal.id returning * into v_after;
  if v_available is distinct from p_animal.adoption_available then
    insert into app_private.animal_history (animal_id, event_type, effective_on, before_state, after_state, created_by)
    values (p_animal.id, 'availability_changed', app_private.institution_today(),
      jsonb_build_object('adoption_available', p_animal.adoption_available),
      jsonb_build_object('adoption_available', v_available), p_confirmer);
  end if;
  -- Publicar exige elegibilidade atual (RN-07): disponível, em acompanhamento, não arquivado,
  -- sem condição grave nem suspensão.
  if v_published and not app_private.animal_exposable(v_after) then
    raise exception 'animal_not_eligible' using errcode = 'PT409';
  end if;

  if v_pub.id is null then
    insert into app_private.animal_publications (animal_id, public_name, species, sex, age_group, coat,
      description, published, approved_at, approved_by)
    values (p_animal.id, p_payload ->> 'public_name', p_payload ->> 'species', p_payload ->> 'sex',
      p_payload ->> 'age_group', p_payload ->> 'coat', p_payload ->> 'description', v_published, now(), p_confirmer)
    returning * into v_pub;
  else
    update app_private.animal_publications pu set public_name = p_payload ->> 'public_name',
      species = p_payload ->> 'species', sex = p_payload ->> 'sex', age_group = p_payload ->> 'age_group',
      coat = p_payload ->> 'coat', description = p_payload ->> 'description', published = v_published,
      approved_at = now(), approved_by = p_confirmer
    where pu.id = v_pub.id returning * into v_pub;
    delete from app_private.publication_photos pp where pp.publication_id = v_pub.id;
  end if;
  for v_photo in select jsonb_array_elements_text(p_payload -> 'photo_ids') loop
    insert into app_private.publication_photos (publication_id, photo_id, sort_order)
    values (v_pub.id, v_photo::uuid, v_order);
    v_order := v_order + 1;
  end loop;

  if v_published <> v_was_published then
    insert into app_private.animal_history (animal_id, event_type, effective_on, before_state, after_state, created_by)
    values (p_animal.id, case when v_published then 'published' else 'unpublished' end,
      app_private.institution_today(), jsonb_build_object('published', v_was_published),
      jsonb_build_object('published', v_published), p_confirmer);
  end if;
  perform app_private.write_audit(p_confirmer, 'publication.updated', 'animal', p_animal.id,
    jsonb_build_object('publication_id', v_pub.id, 'published', v_published, 'adoption_available', v_available,
      'photos', v_order, 'author_id', p_author, 'approval_id', p_approval_id));
  return v_pub.id;
end;
$$;

create function app_private.apply_operation(
  p_type text, p_animal app_private.animals, p_payload jsonb, p_expected jsonb, p_author uuid,
  p_confirmer uuid, p_approval_id uuid
) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_current jsonb;
begin
  -- Revalida precondições e versões sob lock; proposta desatualizada não sobrescreve (RN-14).
  v_current := app_private.check_operation_preconditions(p_type, p_animal, p_payload);
  if p_type = 'adoption' and p_payload ->> 'request_id' is not null
     and (v_current ->> 'request_version') is distinct from (p_expected ->> 'request_version') then
    raise exception 'version_conflict' using errcode = 'PT409';
  end if;
  return case p_type
    when 'death' then app_private.apply_death(p_animal, p_payload, p_author, p_confirmer, p_approval_id)
    when 'adoption' then app_private.apply_adoption(p_animal, p_payload, p_expected, p_author, p_confirmer, p_approval_id)
    when 'publication' then app_private.apply_publication(p_animal, p_payload, p_expected, p_author, p_confirmer, p_approval_id)
  end;
end;
$$;

-- 12. RPCs da central de pendências ---------------------------------------------------------

-- Submissão pelo voluntário (o gestor executa diretamente, sem autoaprovação; RN-13).
create function public.approval_submit(
  p_operation_type text,
  p_animal_id uuid,
  p_payload jsonb,
  p_request_key uuid,
  -- Versão observada pelo autor ao preencher a proposta (04 §4.1): do animal, para publicação
  -- (`publication_get.animal_version`), ou da solicitação vinculada à adoção. Obrigatória nesses casos;
  -- deve ser nula nos demais. Conferida sob o lock do animal.
  p_expected_version bigint default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_actor app_private.profiles := app_private.require_actor(array['volunteer']);
  v_type text := app_private.check_domain(p_operation_type, array['death', 'adoption', 'publication'], 'invalid_operation_type');
  v_payload jsonb;
  v_fingerprint text;
  v_existing app_private.approvals;
  v_animal app_private.animals;
  v_expected jsonb;
  v_versioned boolean;
  v_id uuid;
begin
  if p_request_key is null then
    raise exception 'invalid_request_key' using errcode = '22023';
  end if;
  v_payload := app_private.validate_approval_payload(v_type, p_payload);
  v_versioned := v_type = 'publication' or (v_type = 'adoption' and v_payload ->> 'request_id' is not null);
  if (v_versioned and (p_expected_version is null or p_expected_version < 0))
     or (not v_versioned and p_expected_version is not null) then
    raise exception 'invalid_expected_version' using errcode = '22023';
  end if;
  v_fingerprint := app_private.payload_fingerprint('approval.' || v_type || ':' || coalesce(p_animal_id::text, ''),
    v_payload || jsonb_build_object('expected_version', p_expected_version));

  -- Reenvio da mesma intenção: devolve a pendência já registrada (sem novo efeito), mesmo que o
  -- animal tenha sido arquivado depois; a autorização atual já foi revalidada acima.
  select ap.* into v_existing from app_private.approvals ap
  where ap.submitted_by = v_actor.id and ap.request_key = p_request_key;
  if found then
    if v_existing.request_fingerprint <> v_fingerprint then
      raise exception 'idempotency_key_reused' using errcode = 'PT409';
    end if;
    return v_existing.id;
  end if;

  -- Lock aceitando arquivado: o reenvio concorrente da mesma chave (o primeiro gravou enquanto
  -- este esperava) é conferido antes da restrição de arquivamento, que vale só para novas.
  v_animal := app_private.lock_animal(p_animal_id, true);
  select ap.* into v_existing from app_private.approvals ap
  where ap.submitted_by = v_actor.id and ap.request_key = p_request_key;
  if found then
    if v_existing.request_fingerprint <> v_fingerprint then
      raise exception 'idempotency_key_reused' using errcode = 'PT409';
    end if;
    return v_existing.id;
  end if;
  if v_animal.archived_at is not null then
    raise exception 'animal_archived' using errcode = 'PT409';
  end if;

  perform app_private.check_pending_compatible(p_animal_id, v_type);
  v_expected := app_private.check_operation_preconditions(v_type, v_animal, v_payload);
  -- A proposta não pode ter sido preenchida sobre um snapshot/solicitação já alterado.
  if v_versioned and (coalesce(v_expected ->> 'animal_version', v_expected ->> 'request_version'))::bigint
                     <> p_expected_version then
    raise exception 'version_conflict' using errcode = 'PT409';
  end if;

  insert into app_private.approvals (operation_type, animal_id, payload, expected_versions, submitted_by,
    request_key, request_fingerprint)
  values (v_type, p_animal_id, v_payload, v_expected, v_actor.id, p_request_key, v_fingerprint)
  returning id into v_id;

  -- Pendência de óbito: suspensão preventiva auditada, sem confirmar o óbito (RN-06).
  if v_type = 'death' and not v_animal.publication_suspended then
    update app_private.animals a set publication_suspended = true, updated_by = v_actor.id where a.id = p_animal_id;
    insert into app_private.animal_history (animal_id, event_type, effective_on, before_state, after_state, created_by)
    values (p_animal_id, 'suspended', app_private.institution_today(),
      jsonb_build_object('publication_suspended', false),
      jsonb_build_object('publication_suspended', true, 'approval_id', v_id), v_actor.id);
    perform app_private.write_audit(v_actor.id, 'animal.suspended', 'animal', p_animal_id,
      jsonb_build_object('approval_id', v_id, 'cause', 'pending_death'));
  end if;
  perform app_private.write_audit(v_actor.id, 'approval.submitted', 'approval', v_id,
    jsonb_build_object('operation_type', v_type, 'animal_id', p_animal_id));
  return v_id;
end;
$$;

-- Decisão do gestor: aprovar efetiva exatamente uma vez; rejeitar exige motivo (RN-13/14).
create function public.approval_decide(p_approval_id uuid, p_approve boolean, p_reason text default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_actor app_private.profiles := app_private.require_actor(array['manager']);
  v_reason text := app_private.opt_text(p_reason, 500, 'invalid_reason');
  v_approval app_private.approvals;
  v_animal app_private.animals;
  v_result uuid;
begin
  if p_approve is null then
    raise exception 'invalid_decision' using errcode = '22023';
  end if;
  if not p_approve and v_reason is null then
    raise exception 'invalid_reason' using errcode = '22023';
  end if;
  select ap.animal_id into v_approval.animal_id from app_private.approvals ap where ap.id = p_approval_id;
  if not found then
    raise exception 'approval_not_found' using errcode = 'PT404';
  end if;
  -- Ordem de locks: animal, depois pendência.
  if v_approval.animal_id is not null then
    select a.* into v_animal from app_private.animals a where a.id = v_approval.animal_id for update;
  end if;
  select ap.* into v_approval from app_private.approvals ap where ap.id = p_approval_id for update;

  if v_approval.status <> 'pending' then
    -- Reenvio da mesma decisão já efetivada: sem novo efeito.
    if (p_approve and v_approval.status = 'approved') or (not p_approve and v_approval.status = 'rejected') then
      return v_approval.result_entity_id;
    end if;
    raise exception 'approval_not_pending' using errcode = 'PT409';
  end if;
  if v_approval.submitted_by = v_actor.id then
    raise exception 'not_authorized' using errcode = '42501';
  end if;

  if p_approve then
    if v_animal.archived_at is not null then
      raise exception 'approval_stale' using errcode = 'PT409';
    end if;
    begin
      v_result := app_private.apply_operation(v_approval.operation_type, v_animal, v_approval.payload,
        v_approval.expected_versions, v_approval.submitted_by, v_actor.id, v_approval.id);
    exception when sqlstate 'PT409' then
      -- Estado oficial mudou depois da submissão: a pendência continua para reanálise.
      raise exception 'approval_stale' using errcode = 'PT409';
    end;
    update app_private.approvals ap set status = 'approved', decided_by = v_actor.id, decided_at = now(),
      decision_reason = v_reason, result_entity_id = v_result
    where ap.id = p_approval_id;
  else
    update app_private.approvals ap set status = 'rejected', decided_by = v_actor.id, decided_at = now(),
      decision_reason = v_reason
    where ap.id = p_approval_id;
  end if;
  perform app_private.write_audit(v_actor.id, case when p_approve then 'approval.approved' else 'approval.rejected' end,
    'approval', p_approval_id,
    jsonb_build_object('operation_type', v_approval.operation_type, 'animal_id', v_approval.animal_id,
      'submitted_by', v_approval.submitted_by, 'result_entity_id', v_result));
  return v_result;
end;
$$;

-- Cancelamento: autor (voluntário) ou gestor, com motivo; suspensão de óbito permanece (RN-06).
create function public.approval_cancel(p_approval_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_actor app_private.profiles := app_private.require_actor(array['manager', 'volunteer']);
  v_reason text := app_private.opt_text(p_reason, 500, 'invalid_reason');
  v_approval app_private.approvals;
begin
  if v_reason is null then
    raise exception 'invalid_reason' using errcode = '22023';
  end if;
  select ap.animal_id, ap.submitted_by into v_approval.animal_id, v_approval.submitted_by
  from app_private.approvals ap where ap.id = p_approval_id;
  if not found or (v_actor.role <> 'manager' and v_approval.submitted_by <> v_actor.id) then
    raise exception 'approval_not_found' using errcode = 'PT404';
  end if;
  if v_approval.animal_id is not null then
    perform 1 from app_private.animals a where a.id = v_approval.animal_id for update;
  end if;
  select ap.* into v_approval from app_private.approvals ap where ap.id = p_approval_id for update;
  if v_approval.status = 'cancelled' then
    return;
  end if;
  if v_approval.status <> 'pending' then
    raise exception 'approval_not_pending' using errcode = 'PT409';
  end if;
  update app_private.approvals ap set status = 'cancelled', decided_by = v_actor.id, decided_at = now(),
    decision_reason = v_reason
  where ap.id = p_approval_id;
  perform app_private.write_audit(v_actor.id, 'approval.cancelled', 'approval', p_approval_id,
    jsonb_build_object('operation_type', v_approval.operation_type, 'animal_id', v_approval.animal_id));
end;
$$;

-- Lista: gestor vê todas; voluntário vê só as próprias (RN-13).
create function public.approval_list(
  p_status text default null,
  p_operation_type text default null,
  p_animal_id uuid default null,
  p_limit integer default 50,
  p_offset integer default 0
) returns table (
  id uuid,
  operation_type text,
  animal_id uuid,
  animal_name text,
  status text,
  submitted_by uuid,
  submitted_by_name text,
  submitted_at timestamptz,
  decided_by_name text,
  decided_at timestamptz,
  decision_reason text,
  result_entity_id uuid,
  total_count bigint
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_actor app_private.profiles := app_private.require_actor(array['manager', 'volunteer']);
begin
  if p_limit is null or p_limit not between 1 and 200 or p_offset is null or p_offset < 0 then
    raise exception 'invalid_pagination' using errcode = '22023';
  end if;
  if p_status is not null then
    perform app_private.check_domain(p_status, array['pending', 'approved', 'rejected', 'cancelled'], 'invalid_status');
  end if;
  return query
    select ap.id, ap.operation_type, ap.animal_id, a.name, ap.status, ap.submitted_by, s.display_name,
           ap.submitted_at, d.display_name, ap.decided_at, ap.decision_reason, ap.result_entity_id,
           count(*) over ()
    from app_private.approvals ap
    left join app_private.animals a on a.id = ap.animal_id
    join app_private.profiles s on s.id = ap.submitted_by
    left join app_private.profiles d on d.id = ap.decided_by
    where (v_actor.role = 'manager' or ap.submitted_by = v_actor.id)
      and (p_status is null or ap.status = p_status)
      and (p_operation_type is null or ap.operation_type = p_operation_type)
      and (p_animal_id is null or ap.animal_id = p_animal_id)
    order by ap.submitted_at desc, ap.id
    limit p_limit offset p_offset;
end;
$$;

-- Detalhe com proposta e informação vigente (RF-12). Voluntário: só as próprias.
create function public.approval_get(p_approval_id uuid)
returns table (
  id uuid,
  operation_type text,
  animal_id uuid,
  animal_name text,
  status text,
  payload jsonb,
  expected_versions jsonb,
  current_state jsonb,
  submitted_by uuid,
  submitted_by_name text,
  submitted_at timestamptz,
  decided_by_name text,
  decided_at timestamptz,
  decision_reason text,
  result_entity_id uuid
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_actor app_private.profiles := app_private.require_actor(array['manager', 'volunteer']);
  v_ap app_private.approvals;
  v_current jsonb;
begin
  select ap.* into v_ap from app_private.approvals ap where ap.id = p_approval_id;
  if not found or (v_actor.role <> 'manager' and v_ap.submitted_by <> v_actor.id) then
    raise exception 'approval_not_found' using errcode = 'PT404';
  end if;
  select jsonb_build_object(
    'animal', jsonb_build_object('care_status', a.care_status, 'archived', a.archived_at is not null,
      'version', a.version, 'adoption_available', a.adoption_available, 'publication_suspended', a.publication_suspended,
      'health_condition', a.health_condition),
    'publication', (select jsonb_build_object('version', pu.version, 'published', pu.published,
        'public_name', pu.public_name, 'species', pu.species, 'sex', pu.sex, 'age_group', pu.age_group,
        'coat', pu.coat, 'description', pu.description,
        'photo_ids', coalesce((select jsonb_agg(pp.photo_id order by pp.sort_order)
                               from app_private.publication_photos pp where pp.publication_id = pu.id), '[]'::jsonb))
      from app_private.animal_publications pu where pu.animal_id = a.id),
    'request', (select jsonb_build_object('status', r.status, 'version', r.version)
      from app_private.adoption_requests r where r.id = (v_ap.payload ->> 'request_id')::uuid))
  into v_current
  from app_private.animals a where a.id = v_ap.animal_id;
  return query
    select v_ap.id, v_ap.operation_type, v_ap.animal_id, a.name, v_ap.status,
           -- Dados do adotante: o autor voluntário os vê só enquanto a proposta está pendente;
           -- depois da decisão, somente o gestor (RN-15).
           case when v_ap.operation_type = 'adoption' and v_actor.role <> 'manager' and v_ap.status <> 'pending'
                then v_ap.payload - 'adopter_name' - 'adopter_contact'
                else v_ap.payload end,
           v_ap.expected_versions,
           v_current, v_ap.submitted_by, s.display_name, v_ap.submitted_at, d.display_name, v_ap.decided_at,
           v_ap.decision_reason, v_ap.result_entity_id
    from app_private.profiles s
    left join app_private.animals a on a.id = v_ap.animal_id
    left join app_private.profiles d on d.id = v_ap.decided_by
    where s.id = v_ap.submitted_by;
end;
$$;

-- 13. Comandos diretos do gestor (mesmas funções de domínio; idempotência durável) ----------
create function app_private.direct_command(
  p_actor app_private.profiles, p_type text, p_animal_id uuid, p_payload jsonb, p_expected jsonb,
  p_request_key uuid
) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_scope text := 'user:' || p_actor.id::text;
  v_payload jsonb := app_private.validate_approval_payload(p_type, p_payload);
  v_replay jsonb;
  v_animal app_private.animals;
  v_expected jsonb;
  v_result uuid;
begin
  v_replay := app_private.idempotency_begin(v_scope, p_request_key, 'direct.' || p_type,
    app_private.payload_fingerprint('direct.' || p_type || ':' || p_animal_id::text, v_payload || jsonb_build_object('expected', p_expected)));
  if v_replay is not null then
    return (v_replay ->> 'result_id')::uuid;
  end if;
  v_animal := app_private.lock_animal(p_animal_id);
  perform app_private.check_pending_compatible(p_animal_id, p_type);
  -- Versões: adoção usa a versão informada da solicitação; publicação, a do snapshot.
  v_expected := app_private.check_operation_preconditions(p_type, v_animal, v_payload);
  if p_type = 'adoption' and v_payload ->> 'request_id' is not null then
    v_expected := jsonb_build_object('request_version', p_expected -> 'request_version');
  elsif p_type = 'publication' then
    v_expected := jsonb_build_object('animal_version', p_expected -> 'animal_version');
  end if;
  v_result := app_private.apply_operation(p_type, v_animal, v_payload, v_expected, p_actor.id, p_actor.id, null);
  perform app_private.idempotency_finish(v_scope, p_request_key, jsonb_build_object('result_id', v_result));
  return v_result;
end;
$$;

create function public.animal_confirm_death(p_animal_id uuid, p_payload jsonb, p_request_key uuid)
returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  return app_private.direct_command(app_private.require_actor(array['manager']), 'death', p_animal_id,
    p_payload, '{}'::jsonb, p_request_key);
end;
$$;

create function public.adoption_confirm(
  p_animal_id uuid, p_payload jsonb, p_request_version bigint, p_request_key uuid
) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  return app_private.direct_command(app_private.require_actor(array['manager']), 'adoption', p_animal_id,
    p_payload, jsonb_build_object('request_version', p_request_version), p_request_key);
end;
$$;

create function public.publication_set(
  p_animal_id uuid, p_payload jsonb, p_expected_version bigint, p_request_key uuid
) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  if p_expected_version is null or p_expected_version < 0 then
    raise exception 'invalid_expected_version' using errcode = '22023';
  end if;
  return app_private.direct_command(app_private.require_actor(array['manager']), 'publication', p_animal_id,
    p_payload, jsonb_build_object('animal_version', p_expected_version), p_request_key);
end;
$$;

-- Remoção explícita da suspensão preventiva pelo gestor (RN-06): sem pendência de óbito, em
-- acompanhamento, não arquivado e sem condição grave. A disponibilidade não é exigida: é uma
-- autorização separada e a remoção não republica (RN-07 segue valendo para publicar).
create function public.animal_lift_suspension(p_animal_id uuid, p_expected_version bigint, p_reason text)
returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_actor app_private.profiles := app_private.require_actor(array['manager']);
  v_reason text := app_private.opt_text(p_reason, 500, 'invalid_reason');
  v_animal app_private.animals;
  v_history uuid;
  v_version bigint;
begin
  if v_reason is null then
    raise exception 'invalid_reason' using errcode = '22023';
  end if;
  v_animal := app_private.lock_animal(p_animal_id);
  if not v_animal.publication_suspended then
    return v_animal.version;
  end if;
  perform app_private.check_animal_version(v_animal, p_expected_version);
  perform app_private.require_in_care(v_animal);
  -- Elegibilidade atual (RN-06/RN-07): condição grave impede a revisão da suspensão.
  if v_animal.health_condition = 'critical' then
    raise exception 'animal_not_eligible' using errcode = 'PT409';
  end if;
  if exists (select 1 from app_private.approvals ap
             where ap.animal_id = p_animal_id and ap.operation_type = 'death' and ap.status = 'pending') then
    raise exception 'pending_conflict' using errcode = 'PT409';
  end if;
  update app_private.animals a set publication_suspended = false, updated_by = v_actor.id
  where a.id = p_animal_id returning a.version into v_version;
  insert into app_private.animal_history (animal_id, event_type, effective_on, reason, before_state, after_state, created_by)
  values (p_animal_id, 'suspension_lifted', app_private.institution_today(), v_reason,
    jsonb_build_object('publication_suspended', true), jsonb_build_object('publication_suspended', false), v_actor.id)
  returning id into v_history;
  perform app_private.write_audit(v_actor.id, 'animal.suspension_lifted', 'animal', p_animal_id,
    jsonb_build_object('history_id', v_history));
  return v_version;
end;
$$;

-- Arquivamento (substitui a versão da E2): bloqueado com adoção ativa (RN-06); arquivar encerra
-- interesses abertos com motivo (04 §5).
create or replace function public.animal_set_archived(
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
  v_closed integer := 0;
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
  if p_archived and exists (select 1 from app_private.adoptions d where d.animal_id = p_animal_id and d.status = 'active') then
    raise exception 'active_adoption' using errcode = 'PT409';
  end if;

  update app_private.animals a set
    archived_at = case when p_archived then now() else null end,
    archived_by = case when p_archived then v_actor.id else null end,
    updated_by = v_actor.id
  where a.id = p_animal_id
  returning a.version into v_version;
  if p_archived then
    v_closed := app_private.close_open_requests(p_animal_id, 'Registro arquivado', v_actor.id);
  end if;

  insert into app_private.animal_history (animal_id, event_type, effective_on, reason, before_state, after_state, created_by)
  values (p_animal_id, case when p_archived then 'archived' else 'restored' end,
    app_private.institution_today(), v_reason,
    jsonb_build_object('archived', not p_archived), jsonb_build_object('archived', p_archived), v_actor.id)
  returning id into v_history_id;

  perform app_private.write_audit(v_actor.id,
    case when p_archived then 'animal.archived' else 'animal.restored' end,
    'animal', p_animal_id,
    jsonb_build_object('archived', p_archived, 'history_id', v_history_id, 'requests_closed', v_closed));
  return v_version;
end;
$$;

-- 14. Publicação: consulta interna ----------------------------------------------------------
create function public.publication_get(p_animal_id uuid)
returns table (
  publication_id uuid,
  version bigint,
  published boolean,
  public_name text,
  species text,
  sex text,
  age_group text,
  coat text,
  description text,
  photo_ids uuid[],
  approved_at timestamptz,
  approved_by_name text,
  adoption_available boolean,
  publication_suspended boolean,
  exposable boolean,
  pending_approval_id uuid,
  pending_death boolean,
  -- Token de concorrência para publication_set/approval_submit de publicação.
  animal_version bigint
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_actor app_private.profiles := app_private.require_actor(array['manager', 'volunteer']);
begin
  if not exists (select 1 from app_private.animals a where a.id = p_animal_id) then
    raise exception 'animal_not_found' using errcode = 'PT404';
  end if;
  return query
    select pu.id, coalesce(pu.version, 0), coalesce(pu.published, false), pu.public_name, pu.species, pu.sex,
           pu.age_group, pu.coat, pu.description,
           coalesce((select array_agg(pp.photo_id order by pp.sort_order)
                     from app_private.publication_photos pp where pp.publication_id = pu.id), array[]::uuid[]),
           pu.approved_at, ab.display_name, a.adoption_available, a.publication_suspended,
           app_private.animal_exposable(a),
           (select ap.id from app_private.approvals ap
            where ap.animal_id = a.id and ap.operation_type = 'publication' and ap.status = 'pending'
              and (v_actor.role = 'manager' or ap.submitted_by = v_actor.id)),
           exists (select 1 from app_private.approvals ap
                   where ap.animal_id = a.id and ap.operation_type = 'death' and ap.status = 'pending'),
           a.version
    from app_private.animals a
    left join app_private.animal_publications pu on pu.animal_id = a.id
    left join app_private.profiles ab on ab.id = pu.approved_by
    where a.id = p_animal_id;
end;
$$;

-- Projeção pública interna (RN-07): somente campos autorizados de animais publicados e
-- elegíveis no momento da consulta. NÃO exposta à API nesta etapa: a E5 a envolve com as
-- flags do portal/vitrine (institution_settings) e as URLs assinadas de 300 s.
create function app_private.public_showcase()
returns table (
  publication_id uuid,
  public_name text,
  species text,
  sex text,
  age_group text,
  coat text,
  description text,
  photo_ids uuid[]
)
language sql stable set search_path = '' as $$
  select pu.id, pu.public_name, pu.species, pu.sex, pu.age_group, pu.coat, pu.description,
         coalesce((select array_agg(pp.photo_id order by pp.sort_order)
                   from app_private.publication_photos pp where pp.publication_id = pu.id), array[]::uuid[])
  from app_private.animal_publications pu
  join app_private.animals a on a.id = pu.animal_id
  where pu.published and app_private.animal_exposable(a)
$$;

-- 15. Solicitações de interesse -------------------------------------------------------------

-- Recepção (interna): chamada pelo endpoint público da E5, que aplica honeypot, rate limit e
-- idempotência de 24 h. Exige animal publicado e elegível sob lock (bloqueia novos interesses
-- em suspensão, condição grave, adoção, óbito ou arquivamento; RN-08).
create function app_private.adoption_request_receive(
  p_animal_id uuid, p_contact_name text, p_email text, p_phone text, p_message text, p_notice_version text
) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_animal app_private.animals;
  v_name text := app_private.opt_text(p_contact_name, 120, 'invalid_contact_name');
  v_email text := lower(app_private.opt_text(p_email, 254, 'invalid_email'));
  v_phone text := app_private.opt_text(regexp_replace(coalesce(p_phone, ''), '[\s().-]', '', 'g'), 16, 'invalid_phone');
  v_id uuid;
begin
  if v_name is null then
    raise exception 'invalid_contact_name' using errcode = '22023';
  end if;
  if nullif(btrim(coalesce(p_notice_version, '')), '') is null then
    raise exception 'invalid_notice_version' using errcode = '22023';
  end if;
  if v_email is null and v_phone is null then
    raise exception 'invalid_contact' using errcode = '22023';
  end if;
  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'invalid_email' using errcode = '22023';
  end if;
  if v_phone is not null and v_phone !~ '^\+?[0-9]{8,15}$' then
    raise exception 'invalid_phone' using errcode = '22023';
  end if;
  select a.* into v_animal from app_private.animals a where a.id = p_animal_id for update;
  if not found or not app_private.animal_exposable(v_animal)
     or not exists (select 1 from app_private.animal_publications pu where pu.animal_id = p_animal_id and pu.published) then
    raise exception 'animal_not_eligible' using errcode = 'PT409';
  end if;
  insert into app_private.adoption_requests (animal_id, contact_name, email, phone, message, privacy_notice_version)
  values (p_animal_id, v_name, v_email, v_phone,
    app_private.opt_text(p_message, 1000, 'invalid_message'),
    app_private.opt_text(p_notice_version, 40, 'invalid_notice_version'))
  returning id into v_id;
  -- Auditoria sem dados de contato.
  perform app_private.write_audit(null, 'adoption_request.received', 'adoption_request', v_id,
    jsonb_build_object('animal_id', p_animal_id));
  return v_id;
end;
$$;

-- Análise pela equipe (RN-08). Correção de aprovada e reabertura de final: só gestor, com motivo.
create function public.adoption_request_transition(
  p_request_id uuid, p_expected_version bigint, p_status text, p_reason text default null
) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_actor app_private.profiles := app_private.require_actor(array['manager', 'volunteer']);
  v_to text := app_private.check_domain(p_status, array['in_review', 'approved', 'rejected', 'closed'], 'invalid_status');
  v_reason text := app_private.opt_text(p_reason, 500, 'invalid_reason');
  v_request app_private.adoption_requests;
  v_animal app_private.animals;
  v_allowed boolean;
  v_version bigint;
begin
  select r.animal_id into v_request.animal_id from app_private.adoption_requests r where r.id = p_request_id;
  if not found then
    raise exception 'request_not_found' using errcode = 'PT404';
  end if;
  select a.* into v_animal from app_private.animals a where a.id = v_request.animal_id for update;
  select r.* into v_request from app_private.adoption_requests r where r.id = p_request_id for update;
  if p_expected_version is null or v_request.version <> p_expected_version then
    raise exception 'version_conflict' using errcode = 'PT409';
  end if;

  v_allowed := case
    when v_request.status = 'received' then v_to in ('in_review', 'rejected', 'closed')
    when v_request.status = 'in_review' then v_to in ('approved', 'rejected', 'closed')
    when v_request.status = 'approved' then v_to = 'closed' or (v_to = 'in_review' and v_actor.role = 'manager')
    else v_to = 'in_review' and v_actor.role = 'manager'
  end;
  if not v_allowed then
    raise exception 'invalid_transition' using errcode = 'PT409';
  end if;
  if (v_to in ('rejected', 'closed') or v_request.status in ('approved', 'rejected', 'closed')) and v_reason is null then
    raise exception 'invalid_reason' using errcode = '22023';
  end if;
  -- Avançar a análise só faz sentido com o animal em acompanhamento e ativo.
  if v_to in ('in_review', 'approved') and (v_animal.care_status <> 'in_care' or v_animal.archived_at is not null) then
    raise exception 'animal_not_in_care' using errcode = 'PT409';
  end if;

  update app_private.adoption_requests r set status = v_to,
    decision_reason = case when v_to in ('in_review', 'approved') and v_request.status not in ('approved', 'rejected', 'closed')
                           then null else v_reason end,
    reviewed_by = v_actor.id, reviewed_at = now()
  where r.id = p_request_id returning r.version into v_version;
  perform app_private.write_audit(v_actor.id, 'adoption_request.status_changed', 'adoption_request', p_request_id,
    jsonb_build_object('from', v_request.status, 'to', v_to, 'animal_id', v_request.animal_id));
  return v_version;
end;
$$;

-- Lista para a equipe: contatos mínimos necessários à análise (matriz 03 §2.1).
create function public.adoption_request_list(
  p_animal_id uuid default null,
  p_status text default null,
  p_limit integer default 50,
  p_offset integer default 0
) returns table (
  id uuid,
  animal_id uuid,
  animal_name text,
  contact_name text,
  email text,
  phone text,
  message text,
  status text,
  decision_reason text,
  reviewed_by_name text,
  reviewed_at timestamptz,
  created_at timestamptz,
  version bigint,
  total_count bigint
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app_private.require_actor(array['manager', 'volunteer']);
  if p_limit is null or p_limit not between 1 and 200 or p_offset is null or p_offset < 0 then
    raise exception 'invalid_pagination' using errcode = '22023';
  end if;
  if p_status is not null then
    perform app_private.check_domain(p_status, array['received', 'in_review', 'approved', 'rejected', 'closed'], 'invalid_status');
  end if;
  return query
    select r.id, r.animal_id, a.name, r.contact_name, r.email, r.phone, r.message, r.status, r.decision_reason,
           p.display_name, r.reviewed_at, r.created_at, r.version, count(*) over ()
    from app_private.adoption_requests r
    join app_private.animals a on a.id = r.animal_id
    left join app_private.profiles p on p.id = r.reviewed_by
    where (p_animal_id is null or r.animal_id = p_animal_id)
      and (p_status is null or r.status = p_status)
    order by r.created_at desc, r.id
    limit p_limit offset p_offset;
end;
$$;

-- 16. Adoções: consulta (gestor completo; voluntário operacional, sem adotante; 03 §2.1) -----
create function public.adoption_list(
  p_animal_id uuid default null,
  p_limit integer default 50,
  p_offset integer default 0
) returns table (
  id uuid,
  animal_id uuid,
  animal_name text,
  request_id uuid,
  from_request boolean,
  adopter_name text,
  adopter_contact text,
  effective_on date,
  status text,
  created_by_name text,
  confirmed_by_name text,
  source_approval_id uuid,
  created_at timestamptz,
  total_count bigint
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_actor app_private.profiles := app_private.require_actor(array['manager', 'volunteer']);
  v_full boolean;
begin
  if p_limit is null or p_limit not between 1 and 200 or p_offset is null or p_offset < 0 then
    raise exception 'invalid_pagination' using errcode = '22023';
  end if;
  v_full := v_actor.role = 'manager';
  return query
    -- Voluntário: sem dados do adotante, sem o vínculo com a solicitação e sem a origem, que
    -- permitiriam correlacionar a adoção ao interessado e seus contatos (RN-15).
    select d.id, d.animal_id, a.name, case when v_full then d.request_id end,
           case when v_full then d.request_id is not null end,
           case when v_full then d.adopter_name end,
           case when v_full then d.adopter_contact end,
           d.effective_on, d.status, c.display_name, f.display_name, d.source_approval_id, d.created_at,
           count(*) over ()
    from app_private.adoptions d
    join app_private.animals a on a.id = d.animal_id
    join app_private.profiles c on c.id = d.created_by
    join app_private.profiles f on f.id = d.confirmed_by
    where p_animal_id is null or d.animal_id = p_animal_id
    order by d.effective_on desc, d.created_at desc
    limit p_limit offset p_offset;
end;
$$;

-- 17. Dono e privilégios: nada executável por padrão; concessões explícitas -----------------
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
        'idempotency_begin', 'idempotency_finish', 'publications_before_update', 'animal_exposable',
        'animals_unpublish_ineligible', 'adoption_requests_before_update', 'approvals_before_update',
        'reject_unknown_keys', 'json_text', 'json_date', 'validate_death_payload', 'validate_adoption_payload',
        'validate_publication_payload', 'validate_approval_payload', 'check_pending_compatible',
        'require_in_care', 'check_operation_preconditions', 'close_open_requests', 'apply_death',
        'apply_adoption', 'apply_publication', 'apply_operation', 'approval_submit', 'approval_decide',
        'approval_cancel', 'approval_list', 'approval_get', 'direct_command', 'animal_confirm_death',
        'adoption_confirm', 'publication_set', 'animal_lift_suspension', 'animal_set_archived',
        'publication_get', 'public_showcase', 'adoption_request_receive', 'adoption_request_transition',
        'adoption_request_list', 'adoption_list'
      )
  loop
    execute format('alter function %s owner to app_api_owner', f);
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
  end loop;
end;
$$;

grant execute on function
  public.approval_submit(text, uuid, jsonb, uuid, bigint),
  public.approval_decide(uuid, boolean, text),
  public.approval_cancel(uuid, text),
  public.approval_list(text, text, uuid, integer, integer),
  public.approval_get(uuid),
  public.animal_confirm_death(uuid, jsonb, uuid),
  public.adoption_confirm(uuid, jsonb, bigint, uuid),
  public.publication_set(uuid, jsonb, bigint, uuid),
  public.animal_lift_suspension(uuid, bigint, text),
  public.animal_set_archived(uuid, boolean, bigint, text),
  public.publication_get(uuid),
  public.adoption_request_transition(uuid, bigint, text, text),
  public.adoption_request_list(uuid, text, integer, integer),
  public.adoption_list(uuid, integer, integer)
to authenticated;
