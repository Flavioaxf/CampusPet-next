-- E4 — Gestão financeira (RF-09/10/11/12/13; RN-10/11/12/13/14/18; 04 §3, §4.1; 05 §5, §6).
-- Modelo consolidado em BRL, sem saldo inicial, contas múltiplas, transferências ou integração de
-- pagamentos. Valores em numeric(14,2); doações materiais e pendências fora do caixa. Lançamentos
-- oficiais são imutáveis; correção monetária por estorno integral único com data própria.
-- Reutiliza a central de pendências e a idempotência da E3 (operation_type 'financial_entry').
-- Ordem global de locks (04 §4.1): animal → … → pendência → categoria → lançamento → comprovantes.

-- 1. Categorias (RF-09) ----------------------------------------------------------------------
create table app_private.financial_categories (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('donation', 'expense')),
  name text not null check (char_length(name) between 1 and 80 and name = btrim(name)),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid not null references app_private.profiles (id) on delete restrict,
  updated_at timestamptz not null default now(),
  updated_by uuid not null references app_private.profiles (id) on delete restrict,
  version bigint not null default 1 check (version > 0)
);
-- Nome único por tipo, sem diferenciar maiúsculas e espaços internos repetidos.
create unique index financial_categories_name_uq
  on app_private.financial_categories (kind, lower(regexp_replace(name, '\s+', ' ', 'g')));

create function app_private.financial_categories_before_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.id is distinct from old.id or new.kind is distinct from old.kind
     or new.created_at is distinct from old.created_at or new.created_by is distinct from old.created_by then
    raise exception 'immutable_field' using errcode = '42501';
  end if;
  new.updated_at := now();
  new.version := old.version + 1;
  return new;
end;
$$;
create trigger financial_categories_before_update
  before update on app_private.financial_categories
  for each row execute function app_private.financial_categories_before_update();
-- Categoria referenciada nunca é excluída; desativação preserva vínculos (RN-10).
create trigger financial_categories_no_delete
  before delete on app_private.financial_categories
  for each row execute function app_private.reject_mutation();

-- 2. Lançamentos oficiais (RN-10/11) ------------------------------------------------------------
create table app_private.financial_entries (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('monetary_donation', 'material_donation', 'expense')),
  category_id uuid not null references app_private.financial_categories (id) on delete restrict,
  animal_id uuid references app_private.animals (id) on delete restrict,
  effective_on date not null,
  description text not null check (char_length(description) between 1 and 500),
  amount numeric(14, 2),
  method text check (method in ('pix', 'cash', 'bank_transfer', 'card', 'other')),
  material_quantity numeric(12, 3) check (material_quantity is null or material_quantity > 0),
  material_unit text check (material_unit is null or char_length(material_unit) between 1 and 30),
  estimated_value numeric(14, 2) check (estimated_value is null or estimated_value > 0),
  -- Identificação do doador: opcional e privada (RN-10); nunca publicada nem auditada.
  donor_name text check (donor_name is null or char_length(donor_name) between 1 and 120),
  confirmed_at timestamptz not null default now(),
  -- Autor original (submissor ou gestor direto) e gestor confirmador (04 §3).
  created_by uuid not null references app_private.profiles (id) on delete restrict,
  confirmed_by uuid not null references app_private.profiles (id) on delete restrict,
  source_approval_id uuid unique references app_private.approvals (id) on delete restrict,
  constraint financial_entries_cash check (
    (kind in ('monetary_donation', 'expense') and amount is not null and amount > 0 and method is not null
      and material_quantity is null and material_unit is null and estimated_value is null)
    or (kind = 'material_donation' and amount is null and method is null)),
  constraint financial_entries_unit_needs_quantity check (material_unit is null or material_quantity is not null),
  constraint financial_entries_animal_only_expense check (animal_id is null or kind = 'expense'),
  constraint financial_entries_donor_only_donation check (donor_name is null or kind <> 'expense')
);
create index financial_entries_effective_kind_idx on app_private.financial_entries (effective_on, kind);
create index financial_entries_animal_idx on app_private.financial_entries (animal_id, effective_on);
create index financial_entries_author_idx on app_private.financial_entries (created_by, effective_on);

-- Valor, natureza e data nunca mudam silenciosamente (RN-11): sem UPDATE/DELETE.
create trigger financial_entries_no_update_delete
  before update or delete on app_private.financial_entries
  for each row execute function app_private.reject_mutation();

-- Tipo da categoria compatível com o lançamento, inclusive em DML administrativo.
create function app_private.financial_entries_check_category() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_kind text;
begin
  select c.kind into v_kind from app_private.financial_categories c where c.id = new.category_id;
  if v_kind is distinct from (case when new.kind = 'expense' then 'expense' else 'donation' end) then
    raise exception 'invalid_category' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger financial_entries_check_category
  before insert on app_private.financial_entries
  for each row execute function app_private.financial_entries_check_category();

-- 3. Estornos integrais (RN-11): um por lançamento, nunca de pendência --------------------------
create table app_private.financial_reversals (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null unique references app_private.financial_entries (id) on delete restrict,
  effective_on date not null,
  reason text not null check (char_length(reason) between 1 and 500),
  created_at timestamptz not null default now(),
  created_by uuid not null references app_private.profiles (id) on delete restrict
);
create index financial_reversals_effective_idx on app_private.financial_reversals (effective_on);
create trigger financial_reversals_no_update_delete
  before update or delete on app_private.financial_reversals
  for each row execute function app_private.reject_mutation();

-- Estorno não antecede o original (regra entre tabelas: trigger defensivo; a data não futura,
-- dependente do relógio, é validada na RPC — 04 §4.1).
create function app_private.financial_reversals_check_date() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.effective_on < (select e.effective_on from app_private.financial_entries e where e.id = new.entry_id) then
    raise exception 'invalid_reversal_date' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger financial_reversals_check_date
  before insert on app_private.financial_reversals
  for each row execute function app_private.financial_reversals_check_date();

-- 4. Comprovantes privados (RN-18; 05 §6) -------------------------------------------------------
-- Enviados antes da submissão/confirmação (pendentes de vínculo) pelo próprio autor; vinculados ao
-- lançamento na efetivação. Leitura: gestor ativo ou o autor que enviou (= autor original).
create table app_private.financial_attachments (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid references app_private.financial_entries (id) on delete restrict,
  object_path text not null unique
    check (object_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|pdf)$'),
  mime_type text not null check (mime_type in ('image/jpeg', 'image/png', 'application/pdf')),
  size_bytes integer not null check (size_bytes between 1 and 10485760),
  uploaded_by uuid not null references app_private.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  linked_at timestamptz,
  constraint financial_attachments_link check ((entry_id is null) = (linked_at is null))
);
create index financial_attachments_entry_idx on app_private.financial_attachments (entry_id);
create index financial_attachments_uploader_idx on app_private.financial_attachments (uploaded_by, created_at);

-- Único UPDATE permitido: vincular uma vez a um lançamento; nada mais muda.
create function app_private.financial_attachments_before_update() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.entry_id is not null or new.entry_id is null
     or new.id is distinct from old.id or new.object_path is distinct from old.object_path
     or new.mime_type is distinct from old.mime_type or new.size_bytes is distinct from old.size_bytes
     or new.uploaded_by is distinct from old.uploaded_by or new.created_at is distinct from old.created_at then
    raise exception 'immutable_field' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger financial_attachments_before_update
  before update on app_private.financial_attachments
  for each row execute function app_private.financial_attachments_before_update();
create trigger financial_attachments_no_delete
  before delete on app_private.financial_attachments
  for each row execute function app_private.reject_mutation();

-- Bucket privado separado das fotos; sem política em storage.objects para clientes (05 §6).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('financial-attachments', 'financial-attachments', false, 10485760,
        array['image/jpeg', 'image/png', 'application/pdf'])
on conflict (id) do nothing;

create view app_private.financial_attachment_objects as
  select o.name, o.metadata
  from storage.objects o
  where o.bucket_id = 'financial-attachments';
revoke all on app_private.financial_attachment_objects from public, anon, authenticated, service_role;
grant select on app_private.financial_attachment_objects to app_api_owner;

-- 5. RLS e privilégios -------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['financial_categories', 'financial_entries', 'financial_reversals',
                           'financial_attachments'] loop
    execute format('alter table app_private.%I enable row level security', t);
    execute format('create policy %I on app_private.%I for select to app_api_owner using (true)', t || '_api_select', t);
    execute format('create policy %I on app_private.%I for insert to app_api_owner with check (true)', t || '_api_insert', t);
    execute format('revoke all on app_private.%I from public, anon, authenticated, service_role', t);
  end loop;
end;
$$;
create policy financial_categories_api_update on app_private.financial_categories for update to app_api_owner using (true) with check (true);
create policy financial_attachments_api_update on app_private.financial_attachments for update to app_api_owner using (true) with check (true);
grant select, insert, update on app_private.financial_categories, app_private.financial_attachments to app_api_owner;
grant select, insert on app_private.financial_entries, app_private.financial_reversals to app_api_owner;

-- 6. Central de pendências: novo tipo, sem misturar com as regras de estado do animal ----------
alter table app_private.approvals drop constraint approvals_operation_type_check;
alter table app_private.approvals add constraint approvals_operation_type_check
  check (operation_type in ('death', 'adoption', 'publication', 'financial_entry'));
-- Lançamentos não ocupam a vaga por animal: várias despesas do mesmo animal podem estar pendentes.
-- O animal de uma despesa fica no payload; `approvals.animal_id` é nulo para 'financial_entry'.
alter table app_private.approvals add constraint approvals_financial_no_animal
  check (operation_type <> 'financial_entry' or animal_id is null);
drop index app_private.approvals_one_pending_per_type;
create unique index approvals_one_pending_per_type on app_private.approvals (animal_id, operation_type)
  where status = 'pending' and animal_id is not null and operation_type in ('death', 'adoption', 'publication');

-- 7. Validação ---------------------------------------------------------------------------------

-- Valor monetário exato: somente string decimal com até 2 casas (nunca número JSON, que o
-- cliente poderia ter calculado em ponto flutuante). Positivo e até 999.999.999.999,99.
-- Texto decimal exato com duas casas, sinal à esquerda e sem largura fixa (RN-12): serve a
-- valores individuais e a agregados de qualquer magnitude. Nulo permanece nulo.
create function app_private.money_text(v numeric) returns text
language sql immutable set search_path = '' as $$
  select round(v, 2)::text
$$;

create function app_private.json_money(p jsonb, p_key text, p_error text) returns numeric
language plpgsql immutable set search_path = '' as $$
declare
  v text;
begin
  if p -> p_key is null or p -> p_key = 'null'::jsonb then
    return null;
  end if;
  if jsonb_typeof(p -> p_key) <> 'string' then
    raise exception '%', p_error using errcode = '22023';
  end if;
  v := p ->> p_key;
  if v !~ '^[0-9]{1,12}(\.[0-9]{1,2})?$' or v::numeric <= 0 then
    raise exception '%', p_error using errcode = '22023';
  end if;
  return round(v::numeric, 2);
end;
$$;

create function app_private.json_quantity(p jsonb, p_key text) returns numeric
language plpgsql immutable set search_path = '' as $$
declare
  v text;
begin
  if p -> p_key is null or p -> p_key = 'null'::jsonb then
    return null;
  end if;
  if jsonb_typeof(p -> p_key) <> 'string' then
    raise exception 'invalid_material_quantity' using errcode = '22023';
  end if;
  v := p ->> p_key;
  if v !~ '^[0-9]{1,9}(\.[0-9]{1,3})?$' or v::numeric <= 0 then
    raise exception 'invalid_material_quantity' using errcode = '22023';
  end if;
  return v::numeric;
end;
$$;

create function app_private.json_uuid(p jsonb, p_key text, p_error text) returns uuid
language plpgsql immutable set search_path = '' as $$
declare
  v text;
begin
  if p -> p_key is null or p -> p_key = 'null'::jsonb then
    return null;
  end if;
  if jsonb_typeof(p -> p_key) <> 'string' then
    raise exception '%', p_error using errcode = '22023';
  end if;
  v := p ->> p_key;
  return v::uuid;
exception when invalid_text_representation then
  raise exception '%', p_error using errcode = '22023';
end;
$$;

-- Payload de lançamento (RN-10), normalizado e canônico (valores como texto com 2 casas).
create function app_private.validate_financial_payload(p jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_kind text;
  v_amount numeric;
  v_method text;
  v_quantity numeric;
  v_unit text;
  v_estimated numeric;
  v_donor text;
  v_animal uuid;
  v_on date;
  v_description text;
  v_files jsonb;
  v_ids uuid[] := array[]::uuid[];
  v_item jsonb;
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'invalid_payload' using errcode = '22023';
  end if;
  perform app_private.reject_unknown_keys(p, array['kind', 'category_id', 'effective_on', 'description', 'amount',
    'method', 'material_quantity', 'material_unit', 'estimated_value', 'donor_name', 'animal_id', 'attachment_ids']);
  v_kind := app_private.check_domain(app_private.json_text(p, 'kind'),
    array['monetary_donation', 'material_donation', 'expense'], 'invalid_kind');
  if app_private.json_uuid(p, 'category_id', 'invalid_category') is null then
    raise exception 'invalid_category' using errcode = '22023';
  end if;
  v_on := app_private.check_past_date(app_private.json_date(p, 'effective_on'), 'invalid_effective_on');
  if v_on is null then
    raise exception 'invalid_effective_on' using errcode = '22023';
  end if;
  v_description := app_private.opt_text(app_private.json_text(p, 'description'), 500, 'invalid_description');
  if v_description is null then
    raise exception 'invalid_description' using errcode = '22023';
  end if;
  v_amount := app_private.json_money(p, 'amount', 'invalid_amount');
  v_method := app_private.json_text(p, 'method');
  v_quantity := app_private.json_quantity(p, 'material_quantity');
  v_unit := app_private.opt_text(app_private.json_text(p, 'material_unit'), 30, 'invalid_material_unit');
  v_estimated := app_private.json_money(p, 'estimated_value', 'invalid_estimated_value');
  v_donor := app_private.opt_text(app_private.json_text(p, 'donor_name'), 120, 'invalid_donor_name');
  v_animal := app_private.json_uuid(p, 'animal_id', 'invalid_animal');

  if v_kind = 'material_donation' then
    if v_amount is not null or v_method is not null then
      raise exception 'invalid_payload' using errcode = '22023';
    end if;
    if v_unit is not null and v_quantity is null then
      raise exception 'invalid_material_quantity' using errcode = '22023';
    end if;
  else
    if v_amount is null then
      raise exception 'invalid_amount' using errcode = '22023';
    end if;
    v_method := app_private.check_domain(v_method, array['pix', 'cash', 'bank_transfer', 'card', 'other'], 'invalid_method');
    if v_quantity is not null or v_unit is not null or v_estimated is not null then
      raise exception 'invalid_payload' using errcode = '22023';
    end if;
  end if;
  if v_animal is not null and v_kind <> 'expense' then
    raise exception 'invalid_animal' using errcode = '22023';
  end if;
  if v_donor is not null and v_kind = 'expense' then
    raise exception 'invalid_donor_name' using errcode = '22023';
  end if;

  v_files := coalesce(p -> 'attachment_ids', '[]'::jsonb);
  if jsonb_typeof(v_files) <> 'array' or jsonb_array_length(v_files) > 5 then
    raise exception 'invalid_attachment_ids' using errcode = '22023';
  end if;
  for v_item in select jsonb_array_elements(v_files) loop
    begin
      if jsonb_typeof(v_item) <> 'string' or (v_item #>> '{}')::uuid = any (v_ids) then
        raise exception 'invalid_attachment_ids' using errcode = '22023';
      end if;
      v_ids := array_append(v_ids, (v_item #>> '{}')::uuid);
    exception when invalid_text_representation then
      raise exception 'invalid_attachment_ids' using errcode = '22023';
    end;
  end loop;

  return jsonb_build_object(
    'kind', v_kind,
    'category_id', lower(p ->> 'category_id'),
    'effective_on', v_on,
    'description', v_description,
    'amount', app_private.money_text(v_amount),
    'method', v_method,
    'material_quantity', v_quantity::text,
    'material_unit', v_unit,
    'estimated_value', app_private.money_text(v_estimated),
    'donor_name', v_donor,
    'animal_id', v_animal,
    'attachment_ids', to_jsonb(v_ids));
end;
$$;

-- Precondições atuais (na submissão e de novo na efetivação, RN-11): categoria ativa do tipo
-- certo, animal existente (qualquer situação: custos podem ser registrados depois de adoção,
-- óbito ou arquivamento — nenhuma restrição de estado do animal é imposta), comprovantes do
-- próprio autor ainda sem vínculo e não reservados por outra pendência.
create function app_private.check_financial_preconditions(
  p_payload jsonb, p_author uuid, p_ignore_approval uuid, p_lock boolean
) returns void
language plpgsql set search_path = '' as $$
declare
  v_category app_private.financial_categories;
  v_attachment app_private.financial_attachments;
  v_id uuid;
begin
  perform app_private.check_past_date((p_payload ->> 'effective_on')::date, 'invalid_effective_on');
  if p_lock then
    select c.* into v_category from app_private.financial_categories c
    where c.id = (p_payload ->> 'category_id')::uuid for share;
  else
    select c.* into v_category from app_private.financial_categories c
    where c.id = (p_payload ->> 'category_id')::uuid;
  end if;
  if not found or v_category.kind <> (case when p_payload ->> 'kind' = 'expense' then 'expense' else 'donation' end) then
    raise exception 'invalid_category' using errcode = '22023';
  end if;
  if not v_category.active then
    raise exception 'category_inactive' using errcode = 'PT409';
  end if;
  if p_payload ->> 'animal_id' is not null
     and not exists (select 1 from app_private.animals a where a.id = (p_payload ->> 'animal_id')::uuid) then
    raise exception 'animal_not_found' using errcode = 'PT404';
  end if;
  for v_id in select (jsonb_array_elements_text(p_payload -> 'attachment_ids'))::uuid order by 1 loop
    select f.* into v_attachment from app_private.financial_attachments f where f.id = v_id for update;
    if not found or v_attachment.uploaded_by <> p_author then
      raise exception 'invalid_attachment_ids' using errcode = '22023';
    end if;
    if v_attachment.entry_id is not null
       or exists (select 1 from app_private.approvals ap
                  where ap.status = 'pending' and ap.operation_type = 'financial_entry'
                    and ap.id is distinct from p_ignore_approval
                    and ap.payload -> 'attachment_ids' ? v_id::text) then
      raise exception 'attachment_in_use' using errcode = 'PT409';
    end if;
  end loop;
end;
$$;

-- 8. Efetivação (mesma função para comando direto e aprovação; 05 §5) --------------------------
create function app_private.apply_financial_entry(
  p_payload jsonb, p_author uuid, p_confirmer uuid, p_approval_id uuid
) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_id uuid;
  v_files integer;
begin
  perform app_private.check_financial_preconditions(p_payload, p_author, p_approval_id, true);
  insert into app_private.financial_entries (kind, category_id, animal_id, effective_on, description, amount,
    method, material_quantity, material_unit, estimated_value, donor_name, created_by, confirmed_by,
    source_approval_id)
  values (p_payload ->> 'kind', (p_payload ->> 'category_id')::uuid, (p_payload ->> 'animal_id')::uuid,
    (p_payload ->> 'effective_on')::date, p_payload ->> 'description', (p_payload ->> 'amount')::numeric,
    p_payload ->> 'method', (p_payload ->> 'material_quantity')::numeric, p_payload ->> 'material_unit',
    (p_payload ->> 'estimated_value')::numeric, p_payload ->> 'donor_name', p_author, p_confirmer, p_approval_id)
  returning id into v_id;
  update app_private.financial_attachments f set entry_id = v_id, linked_at = now()
  where f.id in (select (jsonb_array_elements_text(p_payload -> 'attachment_ids'))::uuid);
  get diagnostics v_files = row_count;
  -- Sem identificação do doador nem descrição livre na auditoria (RN-15).
  perform app_private.write_audit(p_confirmer, 'financial_entry.confirmed', 'financial_entry', v_id,
    jsonb_build_object('kind', p_payload ->> 'kind', 'category_id', p_payload ->> 'category_id',
      'animal_id', p_payload ->> 'animal_id', 'effective_on', p_payload ->> 'effective_on',
      'amount', p_payload ->> 'amount', 'estimated_value', p_payload ->> 'estimated_value',
      'attachments', v_files, 'author_id', p_author, 'approval_id', p_approval_id));
  return v_id;
end;
$$;

-- 9. Funções da E3 estendidas para o novo tipo ---------------------------------------------------

-- Incompatibilidades (RN-14) só entre operações de estado do animal; lançamentos não participam.
create or replace function app_private.check_pending_compatible(p_animal_id uuid, p_type text) returns void
language plpgsql stable set search_path = '' as $$
begin
  if p_type not in ('death', 'adoption', 'publication') then
    return;
  end if;
  if exists (
    select 1 from app_private.approvals ap
    where ap.animal_id = p_animal_id and ap.status = 'pending'
      and ap.operation_type in ('death', 'adoption', 'publication')
      and (p_type = 'death' or ap.operation_type = 'death' or ap.operation_type = p_type)
  ) then
    raise exception 'pending_conflict' using errcode = 'PT409';
  end if;
end;
$$;

create or replace function app_private.validate_approval_payload(p_type text, p jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
begin
  return case p_type
    when 'death' then app_private.validate_death_payload(p)
    when 'adoption' then app_private.validate_adoption_payload(p)
    when 'publication' then app_private.validate_publication_payload(p)
    when 'financial_entry' then app_private.validate_financial_payload(p)
    else null
  end;
end;
$$;

create or replace function app_private.apply_operation(
  p_type text, p_animal app_private.animals, p_payload jsonb, p_expected jsonb, p_author uuid,
  p_confirmer uuid, p_approval_id uuid
) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_current jsonb;
begin
  if p_type = 'financial_entry' then
    return app_private.apply_financial_entry(p_payload, p_author, p_confirmer, p_approval_id);
  end if;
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

-- Submissão de lançamento pelo voluntário (chamada por approval_submit): sem animal na pendência,
-- idempotência pela chave da pendência (durável), precondições conferidas sob lock.
create function app_private.financial_submit(
  p_actor app_private.profiles, p_payload jsonb, p_request_key uuid
) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_payload jsonb := app_private.validate_financial_payload(p_payload);
  v_fingerprint text := app_private.payload_fingerprint('approval.financial_entry:', v_payload);
  v_existing app_private.approvals;
  v_id uuid;
begin
  -- Serializa as submissões financeiras do mesmo autor (reenvio concorrente da mesma chave), sem
  -- bloquear o perfil; os comprovantes são reservados sob lock de linha.
  perform pg_advisory_xact_lock(hashtextextended('financial_submit:' || p_actor.id::text, 0));
  select ap.* into v_existing from app_private.approvals ap
  where ap.submitted_by = p_actor.id and ap.request_key = p_request_key;
  if found then
    if v_existing.request_fingerprint <> v_fingerprint then
      raise exception 'idempotency_key_reused' using errcode = 'PT409';
    end if;
    return v_existing.id;
  end if;
  perform app_private.check_financial_preconditions(v_payload, p_actor.id, null, true);
  insert into app_private.approvals (operation_type, animal_id, payload, expected_versions, submitted_by,
    request_key, request_fingerprint)
  values ('financial_entry', null, v_payload, '{}'::jsonb, p_actor.id, p_request_key, v_fingerprint)
  returning id into v_id;
  perform app_private.write_audit(p_actor.id, 'approval.submitted', 'approval', v_id,
    jsonb_build_object('operation_type', 'financial_entry', 'kind', v_payload ->> 'kind',
      'animal_id', v_payload ->> 'animal_id'));
  return v_id;
end;
$$;

-- Submissão (E3) estendida: despacha lançamentos para financial_submit.
create or replace function public.approval_submit(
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
  v_type text := app_private.check_domain(p_operation_type, array['death', 'adoption', 'publication', 'financial_entry'], 'invalid_operation_type');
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
  -- Lançamento financeiro (E4): sem animal na pendência nem versão observada (cria entidade nova).
  if v_type = 'financial_entry' then
    if p_animal_id is not null or p_expected_version is not null then
      raise exception 'invalid_payload' using errcode = '22023';
    end if;
    return app_private.financial_submit(v_actor, p_payload, p_request_key);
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

-- Detalhe (E3) estendido: situação vigente de lançamentos e doador oculto após a decisão.
create or replace function public.approval_get(p_approval_id uuid)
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
  -- Lançamento: situação vigente da categoria e do animal vinculado (revalidados na decisão).
  if v_ap.operation_type = 'financial_entry' then
    select jsonb_build_object(
      'category', (select jsonb_build_object('name', c.name, 'active', c.active)
                   from app_private.financial_categories c where c.id = (v_ap.payload ->> 'category_id')::uuid),
      'animal', (select jsonb_build_object('name', a.name, 'care_status', a.care_status,
                   'archived', a.archived_at is not null)
                 from app_private.animals a where a.id = (v_ap.payload ->> 'animal_id')::uuid))
    into v_current;
  end if;
  return query
    select v_ap.id, v_ap.operation_type, v_ap.animal_id, a.name, v_ap.status,
           -- Dados do adotante: o autor voluntário os vê só enquanto a proposta está pendente;
           -- depois da decisão, somente o gestor (RN-15).
           case when v_actor.role = 'manager' or v_ap.status = 'pending' then v_ap.payload
                when v_ap.operation_type = 'adoption' then v_ap.payload - 'adopter_name' - 'adopter_contact'
                -- Identificação do doador é privada (RN-10): o autor a vê só enquanto pendente.
                when v_ap.operation_type = 'financial_entry' then v_ap.payload - 'donor_name'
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

-- 10. Comandos diretos do gestor (mesma efetivação; idempotência durável — 04 §4.1) ------------
create function public.finance_entry_create(p_payload jsonb, p_request_key uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_actor app_private.profiles := app_private.require_actor(array['manager']);
  v_scope text := 'user:' || v_actor.id::text;
  v_payload jsonb := app_private.validate_financial_payload(p_payload);
  v_replay jsonb;
  v_id uuid;
begin
  v_replay := app_private.idempotency_begin(v_scope, p_request_key, 'direct.financial_entry',
    app_private.payload_fingerprint('direct.financial_entry:', v_payload));
  if v_replay is not null then
    return (v_replay ->> 'result_id')::uuid;
  end if;
  v_id := app_private.apply_financial_entry(v_payload, v_actor.id, v_actor.id, null);
  perform app_private.idempotency_finish(v_scope, p_request_key, jsonb_build_object('result_id', v_id));
  return v_id;
end;
$$;

-- Estorno integral (RN-11): exclusivo do gestor, um por lançamento, data própria não futura e não
-- anterior ao original; preserva o lançamento original.
create function public.finance_entry_reverse(
  p_entry_id uuid, p_effective_on date, p_reason text, p_request_key uuid
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_actor app_private.profiles := app_private.require_actor(array['manager']);
  v_scope text := 'user:' || v_actor.id::text;
  v_reason text := app_private.opt_text(p_reason, 500, 'invalid_reason');
  v_replay jsonb;
  v_entry app_private.financial_entries;
  v_id uuid;
begin
  if v_reason is null then
    raise exception 'invalid_reason' using errcode = '22023';
  end if;
  if p_effective_on is null then
    raise exception 'invalid_reversal_date' using errcode = '22023';
  end if;
  v_replay := app_private.idempotency_begin(v_scope, p_request_key, 'direct.financial_reversal',
    app_private.payload_fingerprint('direct.financial_reversal:',
      jsonb_build_object('entry_id', p_entry_id, 'effective_on', p_effective_on, 'reason', v_reason)));
  if v_replay is not null then
    return (v_replay ->> 'result_id')::uuid;
  end if;
  -- Tabela imutável (sem UPDATE para o dono): serializa por lançamento com lock consultivo; o
  -- índice único em financial_reversals(entry_id) é a garantia final.
  perform pg_advisory_xact_lock(hashtextextended('financial_reverse:' || coalesce(p_entry_id::text, ''), 0));
  select e.* into v_entry from app_private.financial_entries e where e.id = p_entry_id;
  if not found then
    raise exception 'entry_not_found' using errcode = 'PT404';
  end if;
  if exists (select 1 from app_private.financial_reversals r where r.entry_id = p_entry_id) then
    raise exception 'already_reversed' using errcode = 'PT409';
  end if;
  perform app_private.check_past_date(p_effective_on, 'invalid_reversal_date');
  if p_effective_on < v_entry.effective_on then
    raise exception 'invalid_reversal_date' using errcode = '22023';
  end if;
  begin
    insert into app_private.financial_reversals (entry_id, effective_on, reason, created_by)
    values (p_entry_id, p_effective_on, v_reason, v_actor.id)
    returning id into v_id;
  exception when unique_violation then
    raise exception 'already_reversed' using errcode = 'PT409';
  end;
  -- Justificativa preservada no estorno; a auditoria o referencia (padrão da E2).
  perform app_private.write_audit(v_actor.id, 'financial_entry.reversed', 'financial_entry', p_entry_id,
    jsonb_build_object('reversal_id', v_id, 'effective_on', p_effective_on, 'kind', v_entry.kind,
      'amount', app_private.money_text(v_entry.amount)));
  perform app_private.idempotency_finish(v_scope, p_request_key, jsonb_build_object('result_id', v_id));
  return v_id;
end;
$$;

-- 11. Categorias (RF-09) -------------------------------------------------------------------------
create function public.finance_category_create(p_kind text, p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_actor app_private.profiles := app_private.require_actor(array['manager']);
  v_kind text := app_private.check_domain(p_kind, array['donation', 'expense'], 'invalid_kind');
  v_name text := app_private.opt_text(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'), 80, 'invalid_category_name');
  v_id uuid;
begin
  if v_name is null then
    raise exception 'invalid_category_name' using errcode = '22023';
  end if;
  begin
    insert into app_private.financial_categories (kind, name, created_by, updated_by)
    values (v_kind, v_name, v_actor.id, v_actor.id)
    returning id into v_id;
  exception when unique_violation then
    raise exception 'category_exists' using errcode = 'PT409';
  end;
  perform app_private.write_audit(v_actor.id, 'financial_category.created', 'financial_category', v_id,
    jsonb_build_object('kind', v_kind, 'name', v_name));
  return v_id;
end;
$$;

create function public.finance_category_update(
  p_category_id uuid, p_name text, p_active boolean, p_expected_version bigint
) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_actor app_private.profiles := app_private.require_actor(array['manager']);
  v_name text := app_private.opt_text(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'), 80, 'invalid_category_name');
  v_old app_private.financial_categories;
  v_version bigint;
begin
  if v_name is null then
    raise exception 'invalid_category_name' using errcode = '22023';
  end if;
  if p_active is null then
    raise exception 'invalid_active' using errcode = '22023';
  end if;
  select c.* into v_old from app_private.financial_categories c where c.id = p_category_id for update;
  if not found then
    raise exception 'category_not_found' using errcode = 'PT404';
  end if;
  if p_expected_version is null or v_old.version <> p_expected_version then
    raise exception 'version_conflict' using errcode = 'PT409';
  end if;
  begin
    update app_private.financial_categories c set name = v_name, active = p_active, updated_by = v_actor.id
    where c.id = p_category_id returning c.version into v_version;
  exception when unique_violation then
    raise exception 'category_exists' using errcode = 'PT409';
  end;
  perform app_private.write_audit(v_actor.id, 'financial_category.updated', 'financial_category', p_category_id,
    jsonb_build_object('name', jsonb_build_object('before', v_old.name, 'after', v_name),
      'active', jsonb_build_object('before', v_old.active, 'after', p_active)));
  return v_version;
end;
$$;

-- Voluntário vê somente categorias ativas (para novos registros); gestor pode incluir inativas.
create function public.finance_category_list(p_kind text default null, p_include_inactive boolean default false)
returns table (id uuid, kind text, name text, active boolean, version bigint, in_use boolean)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_actor app_private.profiles := app_private.require_actor(array['manager', 'volunteer']);
  v_all boolean := v_actor.role = 'manager' and coalesce(p_include_inactive, false);
begin
  if p_kind is not null then
    perform app_private.check_domain(p_kind, array['donation', 'expense'], 'invalid_kind');
  end if;
  return query
    select c.id, c.kind, c.name, c.active, c.version,
           exists (select 1 from app_private.financial_entries e where e.category_id = c.id)
    from app_private.financial_categories c
    where (p_kind is null or c.kind = p_kind) and (v_all or c.active)
    order by c.kind, lower(c.name);
end;
$$;

-- 12. Consultas oficiais (RN-12) -------------------------------------------------------------------

-- Lançamentos confirmados: gestor vê todos; voluntário vê só os de sua autoria, sem doador.
-- Valores como texto decimal exato.
create function public.finance_entry_list(
  p_from date default null,
  p_to date default null,
  p_kind text default null,
  p_animal_id uuid default null,
  p_limit integer default 50,
  p_offset integer default 0
) returns table (
  id uuid,
  kind text,
  category_name text,
  animal_id uuid,
  animal_name text,
  effective_on date,
  description text,
  amount text,
  method text,
  material_quantity text,
  material_unit text,
  estimated_value text,
  donor_name text,
  confirmed_at timestamptz,
  created_by_name text,
  confirmed_by_name text,
  from_approval boolean,
  attachment_count integer,
  reversal_id uuid,
  reversed_on date,
  reversal_reason text,
  reversed_by_name text,
  total_count bigint
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_actor app_private.profiles := app_private.require_actor(array['manager', 'volunteer']);
  v_full boolean := v_actor.role = 'manager';
begin
  if p_limit is null or p_limit not between 1 and 200 or p_offset is null or p_offset < 0 then
    raise exception 'invalid_pagination' using errcode = '22023';
  end if;
  if p_from is not null and p_to is not null and p_to < p_from then
    raise exception 'invalid_period' using errcode = '22023';
  end if;
  if p_kind is not null then
    perform app_private.check_domain(p_kind, array['monetary_donation', 'material_donation', 'expense'], 'invalid_kind');
  end if;
  return query
    select e.id, e.kind, c.name, e.animal_id, a.name, e.effective_on, e.description,
           app_private.money_text(e.amount), e.method, e.material_quantity::text, e.material_unit,
           app_private.money_text(e.estimated_value),
           case when v_full then e.donor_name end,
           e.confirmed_at, au.display_name, cf.display_name, e.source_approval_id is not null,
           (select count(*)::integer from app_private.financial_attachments f where f.entry_id = e.id),
           r.id, r.effective_on, r.reason, rb.display_name,
           count(*) over ()
    from app_private.financial_entries e
    join app_private.financial_categories c on c.id = e.category_id
    join app_private.profiles au on au.id = e.created_by
    join app_private.profiles cf on cf.id = e.confirmed_by
    left join app_private.animals a on a.id = e.animal_id
    left join app_private.financial_reversals r on r.entry_id = e.id
    left join app_private.profiles rb on rb.id = r.created_by
    where (v_full or e.created_by = v_actor.id)
      and (p_from is null or e.effective_on >= p_from)
      and (p_to is null or e.effective_on <= p_to)
      and (p_kind is null or e.kind = p_kind)
      and (p_animal_id is null or e.animal_id = p_animal_id)
    order by e.effective_on desc, e.confirmed_at desc, e.id
    limit p_limit offset p_offset;
end;
$$;

-- Totais do período e saldo das movimentações registradas (RN-12). Somente gestor.
-- Lançamentos entram pela própria data; estornos, com sinal inverso, pela data do estorno.
-- Doações materiais e pendências ficam fora do caixa e são informadas separadamente.
create function public.finance_summary(p_from date, p_to date)
returns table (
  income text,
  expenses text,
  result text,
  balance_until_to text,
  material_in_period integer,
  material_active_until_to integer,
  material_estimated_active text,
  pending_entries integer
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_actor app_private.profiles := app_private.require_actor(array['manager']);
begin
  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'invalid_period' using errcode = '22023';
  end if;
  return query
    with facts as (
      select e.kind, e.amount as value, e.effective_on as on_date
      from app_private.financial_entries e where e.kind in ('monetary_donation', 'expense')
      union all
      select e.kind, -e.amount, r.effective_on
      from app_private.financial_reversals r
      join app_private.financial_entries e on e.id = r.entry_id
      where e.kind in ('monetary_donation', 'expense')
    ), totals as (
      select
        coalesce(sum(f.value) filter (where f.kind = 'monetary_donation' and f.on_date between p_from and p_to), 0) as inc,
        coalesce(sum(f.value) filter (where f.kind = 'expense' and f.on_date between p_from and p_to), 0) as exp,
        coalesce(sum(case when f.kind = 'monetary_donation' then f.value else -f.value end)
                 filter (where f.on_date <= p_to), 0) as bal
      from facts f
    ), materials as (
      select
        count(*) filter (where e.effective_on between p_from and p_to)::integer as in_period,
        count(*) filter (where e.effective_on <= p_to and (r.id is null or r.effective_on > p_to))::integer as active,
        coalesce(sum(e.estimated_value) filter (where e.effective_on <= p_to and (r.id is null or r.effective_on > p_to)), 0) as est
      from app_private.financial_entries e
      left join app_private.financial_reversals r on r.entry_id = e.id
      where e.kind = 'material_donation'
    )
    select app_private.money_text(t.inc), app_private.money_text(t.exp),
           app_private.money_text(t.inc - t.exp), app_private.money_text(t.bal),
           m.in_period, m.active, app_private.money_text(m.est),
           (select count(*)::integer from app_private.approvals ap
            where ap.operation_type = 'financial_entry' and ap.status = 'pending')
    from totals t, materials m;
end;
$$;

-- Custo líquido do animal (despesas vinculadas menos estornos), exclusivo do gestor (T10).
create function public.finance_animal_costs(p_animal_id uuid)
returns table (expenses text, reversed text, net text, entries integer)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_actor app_private.profiles := app_private.require_actor(array['manager']);
begin
  if not exists (select 1 from app_private.animals a where a.id = p_animal_id) then
    raise exception 'animal_not_found' using errcode = 'PT404';
  end if;
  return query
    select app_private.money_text(coalesce(sum(e.amount), 0)),
           app_private.money_text(coalesce(sum(e.amount) filter (where r.id is not null), 0)),
           app_private.money_text(coalesce(sum(e.amount) filter (where r.id is null), 0)),
           count(*)::integer
    from app_private.financial_entries e
    left join app_private.financial_reversals r on r.entry_id = e.id
    where e.animal_id = p_animal_id and e.kind = 'expense';
end;
$$;

-- 13. Comprovantes: autorização do proxy `financial-attachments` --------------------------------
create function public.finance_attachment_check() returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app_private.require_actor(array['manager', 'volunteer']);
  return true;
end;
$$;

create function public.finance_attachment_register(p_object_path text, p_mime_type text, p_size_bytes integer)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_actor app_private.profiles := app_private.require_actor(array['manager', 'volunteer']);
  v_object jsonb;
  v_id uuid;
begin
  perform app_private.check_domain(p_mime_type, array['image/jpeg', 'image/png', 'application/pdf'], 'invalid_attachment');
  if p_object_path is null
     or p_object_path !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|pdf)$'
     or p_size_bytes is null or p_size_bytes not between 1 and 10485760 then
    raise exception 'invalid_attachment' using errcode = '22023';
  end if;
  select o.metadata into v_object from app_private.financial_attachment_objects o where o.name = p_object_path;
  if v_object is null
     or (v_object ->> 'size')::bigint is distinct from p_size_bytes::bigint
     or v_object ->> 'mimetype' is distinct from p_mime_type then
    raise exception 'invalid_attachment' using errcode = '22023';
  end if;
  insert into app_private.financial_attachments (object_path, mime_type, size_bytes, uploaded_by)
  values (p_object_path, p_mime_type, p_size_bytes, v_actor.id)
  on conflict (object_path) do nothing
  returning id into v_id;
  if v_id is null then
    select f.id into v_id from app_private.financial_attachments f
    where f.object_path = p_object_path and f.uploaded_by = v_actor.id;
    if v_id is null then
      raise exception 'invalid_attachment' using errcode = '22023';
    end if;
    return v_id;
  end if;
  perform app_private.write_audit(v_actor.id, 'financial_attachment.uploaded', 'financial_attachment', v_id,
    jsonb_build_object('mime_type', p_mime_type, 'size_bytes', p_size_bytes));
  return v_id;
end;
$$;

-- Leitura: gestor ativo ou o autor que enviou (o autor original do lançamento; 04 §3, 05 §2.1).
create function public.finance_attachment_access(p_attachment_id uuid)
returns table (object_path text, mime_type text)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_actor app_private.profiles := app_private.require_actor(array['manager', 'volunteer']);
begin
  return query
    select f.object_path, f.mime_type from app_private.financial_attachments f
    where f.id = p_attachment_id and (v_actor.role = 'manager' or f.uploaded_by = v_actor.id);
  if not found then
    raise exception 'attachment_not_found' using errcode = 'PT404';
  end if;
end;
$$;

-- Comprovantes de um lançamento ou de uma pendência financeira, conforme as mesmas permissões.
create function public.finance_attachment_list(p_entry_id uuid default null, p_approval_id uuid default null)
returns table (id uuid, mime_type text, size_bytes integer, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_actor app_private.profiles := app_private.require_actor(array['manager', 'volunteer']);
  v_owner uuid;
  v_ids uuid[];
begin
  if (p_entry_id is null) = (p_approval_id is null) then
    raise exception 'invalid_request' using errcode = '22023';
  end if;
  if p_entry_id is not null then
    select e.created_by into v_owner from app_private.financial_entries e where e.id = p_entry_id;
    if not found or (v_actor.role <> 'manager' and v_owner <> v_actor.id) then
      raise exception 'entry_not_found' using errcode = 'PT404';
    end if;
    return query
      select f.id, f.mime_type, f.size_bytes, f.created_at from app_private.financial_attachments f
      where f.entry_id = p_entry_id order by f.created_at, f.id;
    return;
  end if;
  select ap.submitted_by, array(select jsonb_array_elements_text(ap.payload -> 'attachment_ids')::uuid)
  into v_owner, v_ids
  from app_private.approvals ap where ap.id = p_approval_id and ap.operation_type = 'financial_entry';
  if not found or (v_actor.role <> 'manager' and v_owner <> v_actor.id) then
    raise exception 'approval_not_found' using errcode = 'PT404';
  end if;
  return query
    select f.id, f.mime_type, f.size_bytes, f.created_at from app_private.financial_attachments f
    where f.id = any (v_ids) and f.uploaded_by = v_owner order by f.created_at, f.id;
end;
$$;

-- 14. Dono e privilégios ---------------------------------------------------------------------------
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
        'financial_categories_before_update', 'financial_entries_check_category', 'financial_reversals_check_date',
        'financial_attachments_before_update', 'money_text', 'json_money', 'json_quantity', 'json_uuid',
        'validate_financial_payload', 'check_financial_preconditions', 'apply_financial_entry',
        'financial_submit', 'finance_entry_create', 'finance_entry_reverse', 'finance_category_create',
        'finance_category_update', 'finance_category_list', 'finance_entry_list', 'finance_summary',
        'finance_animal_costs', 'finance_attachment_check', 'finance_attachment_register',
        'finance_attachment_access', 'finance_attachment_list',
        -- Recriadas com CREATE OR REPLACE (mantêm dono e grants da E3; reaplicado por segurança).
        'check_pending_compatible', 'validate_approval_payload', 'apply_operation', 'approval_submit',
        'approval_get'
      )
  loop
    execute format('alter function %s owner to app_api_owner', f);
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
  end loop;
end;
$$;

grant execute on function
  public.approval_submit(text, uuid, jsonb, uuid, bigint),
  public.approval_get(uuid),
  public.finance_entry_create(jsonb, uuid),
  public.finance_entry_reverse(uuid, date, text, uuid),
  public.finance_category_create(text, text),
  public.finance_category_update(uuid, text, boolean, bigint),
  public.finance_category_list(text, boolean),
  public.finance_entry_list(date, date, text, uuid, integer, integer),
  public.finance_summary(date, date),
  public.finance_animal_costs(uuid),
  public.finance_attachment_check(),
  public.finance_attachment_register(text, text, integer),
  public.finance_attachment_access(uuid),
  public.finance_attachment_list(uuid, uuid)
to authenticated;
