-- E7 (A-07, C-08): limpeza de objetos órfãos do Storage (08 §5, T12).
--
-- Órfão é um objeto antigo (criado antes do período de carência) sem referência:
--   - animal-photos: sem linha em animal_photos (envio cujo registro falhou);
--   - financial-attachments: sem linha em financial_attachments, ou com linha nunca vinculada a
--     lançamento e não citada por nenhuma pendência, em qualquer situação (C-08);
--   - institution-brand: qualquer objeto que não seja o logotipo atual (substituídos ou nunca usados).
--
-- Fluxo, executado pelo operador fora do navegador (scripts/admin/storage-cleanup.mjs, chave de
-- servidor): 1) simulação, que grava o plano e devolve contagens e identificadores técnicos (caminhos
-- aleatórios, sem dado pessoal), listados em páginas; 2) execução aprovada pelo operador, em lotes,
-- que sob trava revalida e reserva cada item, com auditoria na mesma transação; 3) remoção pela API
-- do Storage (nunca DELETE em storage.objects); 4) conferência de que o objeto sumiu, com falhas
-- registradas, nova tentativa idempotente e retomada de execuções interrompidas.
--
-- Corrida com o envio: a reserva e as funções de registro usam a mesma trava por caminho. Caminho
-- reservado sai das views de conferência (o registro passa a recusá-lo) e o comprovante reservado
-- não pode mais ser vinculado nem citado por pendência.

-- 1. Planos e itens (registro técnico, sem dado pessoal) --------------------------------------
create table app_private.storage_cleanup_runs (
  id uuid primary key default gen_random_uuid(),
  grace_hours integer not null check (grace_hours between 24 and 8760),
  cutoff timestamptz not null,
  planned_at timestamptz not null default now(),
  executed_at timestamptz,
  finished_at timestamptz
);

create table app_private.storage_cleanup_items (
  run_id uuid not null references app_private.storage_cleanup_runs (id) on delete restrict,
  bucket_id text not null check (bucket_id in ('animal-photos', 'financial-attachments', 'institution-brand')),
  object_path text not null check (char_length(object_path) between 1 and 300),
  reason text not null check (reason in ('no_reference', 'unlinked_attachment')),
  size_bytes bigint,
  object_created_at timestamptz not null,
  status text not null default 'planned'
    check (status in ('planned', 'skipped', 'claimed', 'removed', 'failed')),
  attempts integer not null default 0 check (attempts >= 0),
  last_error text check (last_error is null or char_length(last_error) <= 200),
  updated_at timestamptz not null default now(),
  primary key (run_id, bucket_id, object_path)
);
-- Um caminho só pode estar reservado (ou removido) por um plano.
create unique index storage_cleanup_items_claim_idx on app_private.storage_cleanup_items (bucket_id, object_path)
  where status in ('claimed', 'removed', 'failed');

-- Itens mudam de situação pelo fluxo; nada é apagado.
create trigger storage_cleanup_runs_no_delete
  before delete on app_private.storage_cleanup_runs
  for each row execute function app_private.reject_mutation();
create trigger storage_cleanup_items_no_delete
  before delete on app_private.storage_cleanup_items
  for each row execute function app_private.reject_mutation();

do $$
declare
  t text;
begin
  foreach t in array array['storage_cleanup_runs', 'storage_cleanup_items'] loop
    execute format('alter table app_private.%I enable row level security', t);
    execute format('create policy %I on app_private.%I for select to app_api_owner using (true)', t || '_api_select', t);
    execute format('create policy %I on app_private.%I for insert to app_api_owner with check (true)', t || '_api_insert', t);
    execute format('create policy %I on app_private.%I for update to app_api_owner using (true) with check (true)', t || '_api_update', t);
    execute format('revoke all on app_private.%I from public, anon, authenticated, service_role', t);
    execute format('grant select, insert, update on app_private.%I to app_api_owner', t);
  end loop;
end;
$$;

-- 2. Objetos dos três buckets, para a limpeza (dono postgres, como as demais views de Storage) ---
create view app_private.storage_cleanup_objects as
  select o.bucket_id, o.name, o.created_at, (o.metadata ->> 'size')::bigint as size_bytes
  from storage.objects o
  where o.bucket_id in ('animal-photos', 'financial-attachments', 'institution-brand');
revoke all on app_private.storage_cleanup_objects from public, anon, authenticated, service_role;
grant select on app_private.storage_cleanup_objects to app_api_owner;

-- 3. Trava por caminho e reserva -----------------------------------------------------------------
create function app_private.lock_storage_path(p_bucket text, p_path text) returns void
language sql volatile set search_path = '' as $$
  select pg_advisory_xact_lock(hashtextextended('storage:' || p_bucket || ':' || coalesce(p_path, ''), 0));
$$;

create function app_private.storage_path_claimed(p_bucket text, p_path text) returns boolean
language sql stable set search_path = '' as $$
  select exists (select 1 from app_private.storage_cleanup_items i
                 where i.bucket_id = p_bucket and i.object_path = p_path
                   and i.status in ('claimed', 'removed', 'failed'));
$$;

-- 4. Views de conferência do envio: caminho reservado pela limpeza deixa de existir para o registro.
create or replace view app_private.animal_photo_objects as
  select o.name, o.metadata
  from storage.objects o
  where o.bucket_id = 'animal-photos'
    and not app_private.storage_path_claimed('animal-photos', o.name);
create or replace view app_private.financial_attachment_objects as
  select o.name, o.metadata
  from storage.objects o
  where o.bucket_id = 'financial-attachments'
    and not app_private.storage_path_claimed('financial-attachments', o.name);
create or replace view app_private.institution_brand_objects as
  select o.name, o.metadata
  from storage.objects o
  where o.bucket_id = 'institution-brand'
    and not app_private.storage_path_claimed('institution-brand', o.name);

-- 5. Registro de arquivos e vínculo de comprovantes com a mesma trava (corpos inalterados, salvo
-- a trava inicial e a recusa de comprovante reservado). -----------------------------------------
create or replace function public.animal_photo_register(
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
  -- A-07: mesma trava da limpeza; caminho reservado por ela some da view e é recusado.
  perform app_private.lock_storage_path('animal-photos', p_object_path);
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

create or replace function public.finance_attachment_register(p_object_path text, p_mime_type text, p_size_bytes integer)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_actor app_private.profiles := app_private.require_actor(array['manager', 'volunteer']);
  v_object jsonb;
  v_id uuid;
begin
  -- A-07: mesma trava da limpeza; caminho reservado por ela some da view e é recusado.
  perform app_private.lock_storage_path('financial-attachments', p_object_path);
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

create or replace function public.institution_logo_set(p_object_path text, p_mime_type text, p_size_bytes integer)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_actor app_private.profiles := app_private.require_actor(array['manager']);
  v_meta jsonb;
begin
  -- A-07: mesma trava da limpeza; caminho reservado por ela some da view e é recusado.
  perform app_private.lock_storage_path('institution-brand', p_object_path);
  if p_object_path is null or p_object_path !~ '^logo/[0-9a-f-]{36}\.(jpg|png)$'
     or p_mime_type not in ('image/jpeg', 'image/png')
     or (p_mime_type = 'image/png') <> (p_object_path like '%.png') then
    raise exception 'invalid_logo' using errcode = '22023';
  end if;
  select o.metadata into v_meta from app_private.institution_brand_objects o where o.name = p_object_path;
  if not found or (v_meta ->> 'size')::bigint is distinct from p_size_bytes::bigint
     or v_meta ->> 'mimetype' is distinct from p_mime_type then
    raise exception 'invalid_logo' using errcode = '22023';
  end if;
  perform 1 from app_private.institution_settings s where s.id = 1 for update;
  update app_private.institution_settings s
  set logo_path = p_object_path, logo_mime = p_mime_type, logo_updated_at = now(), updated_by = v_actor.id
  where s.id = 1;
  perform app_private.write_audit(v_actor.id, 'institution_settings.logo_set', 'institution_settings', null, '{}'::jsonb);
end;
$$;

create or replace function app_private.check_financial_preconditions(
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
    -- A-07/C-08: comprovante reservado ou removido pela limpeza de órfãos não pode mais ser usado.
    if app_private.storage_path_claimed('financial-attachments', v_attachment.object_path) then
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

-- 6. Situação de um item, avaliada sob a trava do caminho (nulo: não é mais órfão, ou mudou e fica
-- para outro plano). p_attachment_id é o registro de comprovante visto ao ordenar a reserva: a linha só
-- é travada se continuar a mesma, para manter a ordem crescente de ids das travas (sem espera circular).
-- Sem registro, a ausência é estável: o registro de comprovante usa a mesma trava por caminho.
create function app_private.storage_orphan_reason(
  p_bucket text, p_path text, p_cutoff timestamptz, p_attachment_id uuid default null
) returns text
language plpgsql volatile set search_path = '' as $$
declare
  v_object app_private.storage_cleanup_objects;
  v_attachment_id uuid;
  v_attachment app_private.financial_attachments;
begin
  select o.* into v_object from app_private.storage_cleanup_objects o
  where o.bucket_id = p_bucket and o.name = p_path;
  if not found or v_object.created_at >= p_cutoff then
    return null;
  end if;
  if p_bucket = 'animal-photos' then
    if exists (select 1 from app_private.animal_photos ph where ph.object_path = p_path) then
      return null;
    end if;
    return 'no_reference';
  elsif p_bucket = 'financial-attachments' then
    select f.id into v_attachment_id from app_private.financial_attachments f where f.object_path = p_path;
    if v_attachment_id is distinct from p_attachment_id then
      return null;
    end if;
    if v_attachment_id is null then
      return 'no_reference';
    end if;
    select f.* into v_attachment from app_private.financial_attachments f where f.id = v_attachment_id for update;
    if v_attachment.entry_id is not null or v_attachment.created_at >= p_cutoff
       or exists (select 1 from app_private.approvals ap
                  where ap.operation_type = 'financial_entry'
                    and ap.payload -> 'attachment_ids' ? v_attachment.id::text) then
      return null;
    end if;
    return 'unlinked_attachment';
  elsif p_bucket = 'institution-brand' then
    if exists (select 1 from app_private.institution_settings s where s.id = 1 and s.logo_path = p_path) then
      return null;
    end if;
    return 'no_reference';
  end if;
  return null;
end;
$$;

-- Referência atual de um caminho, sem idade nem trava: conferida em todo item reservado antes de ir
-- à remoção. Com referência (o que a reserva deveria ter impedido), o arquivo é preservado.
create function app_private.storage_path_referenced(p_bucket text, p_path text) returns boolean
language sql stable set search_path = '' as $$
  select case p_bucket
    when 'animal-photos' then
      exists (select 1 from app_private.animal_photos ph where ph.object_path = p_path)
    when 'financial-attachments' then
      exists (select 1 from app_private.financial_attachments f
              where f.object_path = p_path
                and (f.entry_id is not null
                     or exists (select 1 from app_private.approvals ap
                                where ap.operation_type = 'financial_entry'
                                  and ap.payload -> 'attachment_ids' ? f.id::text)))
    when 'institution-brand' then
      exists (select 1 from app_private.institution_settings s where s.id = 1 and s.logo_path = p_path)
    else true
  end;
$$;

-- 7. Simulação: grava o plano, não reserva nem remove nada ---------------------------------------
create function public.admin_storage_cleanup_plan(p_grace_hours integer default 168)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_run app_private.storage_cleanup_runs;
  v_summary jsonb;
begin
  perform app_private.require_service_role();
  if p_grace_hours is null or p_grace_hours not between 24 and 8760 then
    raise exception 'invalid_grace_hours' using errcode = '22023';
  end if;
  insert into app_private.storage_cleanup_runs (grace_hours, cutoff)
  values (p_grace_hours, now() - make_interval(hours => p_grace_hours))
  returning * into v_run;

  insert into app_private.storage_cleanup_items (run_id, bucket_id, object_path, reason, size_bytes, object_created_at)
  select v_run.id, o.bucket_id, o.name, r.reason, o.size_bytes, o.created_at
  from app_private.storage_cleanup_objects o
  cross join lateral (
    select case
      when o.bucket_id = 'animal-photos' then
        case when exists (select 1 from app_private.animal_photos ph where ph.object_path = o.name)
             then null else 'no_reference' end
      when o.bucket_id = 'financial-attachments' then (
        select case
          when f.id is null then 'no_reference'
          when f.entry_id is null and f.created_at < v_run.cutoff
               and not exists (select 1 from app_private.approvals ap
                               where ap.operation_type = 'financial_entry'
                                 and ap.payload -> 'attachment_ids' ? f.id::text)
            then 'unlinked_attachment'
          end
        from (select 1) one
        left join app_private.financial_attachments f on f.object_path = o.name)
      when o.bucket_id = 'institution-brand' then
        case when exists (select 1 from app_private.institution_settings s where s.id = 1 and s.logo_path = o.name)
             then null else 'no_reference' end
    end as reason
  ) r
  where o.created_at < v_run.cutoff
    and r.reason is not null
    and not app_private.storage_path_claimed(o.bucket_id, o.name);

  select coalesce(jsonb_agg(jsonb_build_object('bucket_id', g.bucket_id, 'reason', g.reason,
           'items', g.items, 'bytes', g.bytes) order by g.bucket_id, g.reason), '[]'::jsonb)
  into v_summary
  from (select i.bucket_id, i.reason, count(*) as items, coalesce(sum(i.size_bytes), 0) as bytes
        from app_private.storage_cleanup_items i where i.run_id = v_run.id
        group by i.bucket_id, i.reason) g;

  perform app_private.write_audit(null, 'storage_cleanup.planned', 'storage_cleanup', v_run.id,
    jsonb_build_object('grace_hours', p_grace_hours, 'groups', v_summary));
  return jsonb_build_object('run_id', v_run.id, 'cutoff', v_run.cutoff, 'grace_hours', p_grace_hours,
    'groups', v_summary,
    'total_items', (select count(*) from app_private.storage_cleanup_items i where i.run_id = v_run.id));
end;
$$;

-- Itens de um plano em páginas (a API limita o número de linhas por resposta), em ordem estável.
create function public.admin_storage_cleanup_items(p_run_id uuid, p_limit integer default 500, p_offset integer default 0)
returns table (bucket_id text, object_path text, reason text, size_bytes bigint,
               object_created_at timestamptz, status text, attempts integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app_private.require_service_role();
  if p_limit is null or p_limit not between 1 and 1000 or p_offset is null or p_offset < 0 then
    raise exception 'invalid_pagination' using errcode = '22023';
  end if;
  return query
    select i.bucket_id, i.object_path, i.reason, i.size_bytes, i.object_created_at, i.status, i.attempts
    from app_private.storage_cleanup_items i
    where i.run_id = p_run_id
    order by i.bucket_id, i.object_path
    limit p_limit offset p_offset;
end;
$$;

-- 8. Execução em lotes: reserva sob trava até p_limit itens planejados ainda órfãos e devolve até
-- p_limit itens reservados, que o operador remove pela API do Storage e relata, e quantos itens
-- planejados faltam avaliar. Repetir até não haver itens nem planejados. Cada reserva é auditada na
-- mesma transação. Reservas de uma execução interrompida voltam na lista (reconciliação).
-- Ordem das travas de comprovantes: crescente pelo id do registro, a mesma de
-- check_financial_preconditions, para não haver espera circular com envios e vínculos.
-- Plano com mais de 24 h não reserva itens novos: os planejados ficam de fora (simule de novo). Itens
-- já reservados continuam bloqueados para registro e vínculo e seguem para remoção: foram reservados
-- dentro do prazo, depois de revalidados, e nenhuma referência nova pôde surgir desde então. Nunca se
-- libera uma reserva, porque um executor anterior pode ainda estar removendo o objeto.
-- Uma reserva por vez em toda a instalação (trava global), para planos sobrepostos não travarem
-- os mesmos caminhos em ordens diferentes.
create function public.admin_storage_cleanup_claim(p_run_id uuid, p_limit integer default 200)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_run app_private.storage_cleanup_runs;
  v_item record;
  v_claimed integer := 0;
  v_skipped integer := 0;
  v_preserved integer := 0;
  v_items jsonb;
begin
  perform app_private.require_service_role();
  if p_limit is null or p_limit not between 1 and 1000 then
    raise exception 'invalid_pagination' using errcode = '22023';
  end if;
  select r.* into v_run from app_private.storage_cleanup_runs r where r.id = p_run_id for update;
  if not found then
    raise exception 'not_found' using errcode = 'PT404';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('storage_cleanup:claim', 0));
  if v_run.planned_at < now() - interval '24 hours' then
    update app_private.storage_cleanup_items i set status = 'skipped', updated_at = now()
    where i.run_id = p_run_id and i.status = 'planned';
    get diagnostics v_skipped = row_count;
  else
    for v_item in
      select i.bucket_id, i.object_path, f.id as attachment_id
      from app_private.storage_cleanup_items i
      left join app_private.financial_attachments f
        on i.bucket_id = 'financial-attachments' and f.object_path = i.object_path
      where i.run_id = p_run_id and i.status = 'planned'
      order by f.id nulls first, i.bucket_id, i.object_path
      limit p_limit
    loop
      perform app_private.lock_storage_path(v_item.bucket_id, v_item.object_path);
      if app_private.storage_path_claimed(v_item.bucket_id, v_item.object_path)
         or app_private.storage_orphan_reason(v_item.bucket_id, v_item.object_path, v_run.cutoff,
                                              v_item.attachment_id) is null then
        update app_private.storage_cleanup_items i set status = 'skipped', updated_at = now()
        where i.run_id = p_run_id and i.bucket_id = v_item.bucket_id and i.object_path = v_item.object_path;
        v_skipped := v_skipped + 1;
      else
        update app_private.storage_cleanup_items i set status = 'claimed', updated_at = now()
        where i.run_id = p_run_id and i.bucket_id = v_item.bucket_id and i.object_path = v_item.object_path;
        v_claimed := v_claimed + 1;
      end if;
    end loop;
  end if;

  -- Antes de entregar à remoção, todo item reservado (de plano válido ou vencido) é conferido de novo:
  -- com referência, fica preservado e continua bloqueado (falha 'reference_found', nunca removido).
  update app_private.storage_cleanup_items i
  set status = 'failed', last_error = 'reference_found', updated_at = now()
  where i.run_id = p_run_id and i.status = 'claimed'
    and app_private.storage_path_referenced(i.bucket_id, i.object_path);
  get diagnostics v_preserved = row_count;

  if v_claimed + v_skipped + v_preserved > 0 then
    update app_private.storage_cleanup_runs r set executed_at = coalesce(r.executed_at, now()) where r.id = p_run_id;
    perform app_private.write_audit(null, 'storage_cleanup.claimed', 'storage_cleanup', p_run_id,
      jsonb_build_object('claimed', v_claimed, 'skipped', v_skipped)
        || case when v_preserved > 0 then jsonb_build_object('preserved', v_preserved) else '{}'::jsonb end);
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('bucket_id', c.bucket_id, 'object_path', c.object_path)
                            order by c.bucket_id, c.object_path), '[]'::jsonb)
  into v_items
  from (select i.bucket_id, i.object_path from app_private.storage_cleanup_items i
        where i.run_id = p_run_id and i.status = 'claimed'
        order by i.bucket_id, i.object_path
        limit p_limit) c;
  return jsonb_build_object('items', v_items,
    'planned_remaining', (select count(*) from app_private.storage_cleanup_items i
                          where i.run_id = p_run_id and i.status = 'planned'),
    'expired', v_run.planned_at < now() - interval '24 hours');
end;
$$;

-- Nova tentativa: itens com falha voltam a reservados (continuam bloqueados para o registro), também
-- em plano vencido, pois já estavam reservados.
create function public.admin_storage_cleanup_retry(p_run_id uuid)
returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_run app_private.storage_cleanup_runs;
  v_count integer;
begin
  perform app_private.require_service_role();
  select r.* into v_run from app_private.storage_cleanup_runs r where r.id = p_run_id for update;
  if not found then
    raise exception 'not_found' using errcode = 'PT404';
  end if;
  update app_private.storage_cleanup_items i set status = 'claimed', updated_at = now()
  where i.run_id = p_run_id and i.status = 'failed';
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- 9. Resultado da remoção de um lote: só conta como removido o que de fato saiu do Storage ------
create function public.admin_storage_cleanup_report(
  p_run_id uuid, p_bucket_id text, p_object_paths text[], p_error text default null
) returns table (object_path text, status text)
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_path text;
  v_status text;
begin
  perform app_private.require_service_role();
  if p_object_paths is null or cardinality(p_object_paths) not between 1 and 1000 then
    raise exception 'invalid_pagination' using errcode = '22023';
  end if;
  foreach v_path in array p_object_paths loop
    select i.status into v_status from app_private.storage_cleanup_items i
    where i.run_id = p_run_id and i.bucket_id = p_bucket_id and i.object_path = v_path for update;
    if not found or v_status not in ('claimed', 'failed', 'removed') then
      raise exception 'not_found' using errcode = 'PT404';
    end if;
    if v_status <> 'removed' then
      v_status := case when exists (select 1 from app_private.storage_cleanup_objects o
                                    where o.bucket_id = p_bucket_id and o.name = v_path)
                       then 'failed' else 'removed' end;
      update app_private.storage_cleanup_items i
      set status = v_status, attempts = i.attempts + 1, updated_at = now(),
          last_error = case when v_status = 'failed'
                            then left(coalesce(nullif(btrim(p_error), ''), 'object_still_present'), 200) end
      where i.run_id = p_run_id and i.bucket_id = p_bucket_id and i.object_path = v_path;
    end if;
    object_path := v_path;
    status := v_status;
    return next;
  end loop;
end;
$$;

-- 10. Encerramento: contagens por situação e auditoria (ator nulo: operação do operador) ----------
create function public.admin_storage_cleanup_finish(p_run_id uuid)
returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_counts jsonb;
  v_open boolean;
begin
  perform app_private.require_service_role();
  perform 1 from app_private.storage_cleanup_runs r where r.id = p_run_id for update;
  if not found then
    raise exception 'not_found' using errcode = 'PT404';
  end if;
  select coalesce(jsonb_object_agg(s.status, s.n), '{}'::jsonb) into v_counts
  from (select i.status, count(*) as n from app_private.storage_cleanup_items i
        where i.run_id = p_run_id group by i.status) s;
  v_open := exists (select 1 from app_private.storage_cleanup_items i
                    where i.run_id = p_run_id and i.status in ('planned', 'claimed', 'failed'));
  update app_private.storage_cleanup_runs r
  set finished_at = case when v_open then null else coalesce(r.finished_at, now()) end
  where r.id = p_run_id;
  perform app_private.write_audit(null, 'storage_cleanup.executed', 'storage_cleanup', p_run_id,
    jsonb_build_object('counts', v_counts, 'complete', not v_open));
  return jsonb_build_object('run_id', p_run_id, 'counts', v_counts, 'complete', not v_open);
end;
$$;

-- 11. Dono e permissões: só a chave de servidor executa as funções administrativas --------------
do $$
declare
  f text;
begin
  foreach f in array array[
    'app_private.lock_storage_path(text, text)',
    'app_private.storage_path_claimed(text, text)',
    'app_private.storage_orphan_reason(text, text, timestamptz, uuid)',
    'app_private.storage_path_referenced(text, text)',
    'public.admin_storage_cleanup_plan(integer)',
    'public.admin_storage_cleanup_items(uuid, integer, integer)',
    'public.admin_storage_cleanup_claim(uuid, integer)',
    'public.admin_storage_cleanup_retry(uuid)',
    'public.admin_storage_cleanup_report(uuid, text, text[], text)',
    'public.admin_storage_cleanup_finish(uuid)'
  ] loop
    execute format('alter function %s owner to app_api_owner', f);
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
  end loop;
end;
$$;
grant execute on function public.admin_storage_cleanup_plan(integer) to service_role;
grant execute on function public.admin_storage_cleanup_items(uuid, integer, integer) to service_role;
grant execute on function public.admin_storage_cleanup_claim(uuid, integer) to service_role;
grant execute on function public.admin_storage_cleanup_retry(uuid) to service_role;
grant execute on function public.admin_storage_cleanup_report(uuid, text, text[], text) to service_role;
grant execute on function public.admin_storage_cleanup_finish(uuid) to service_role;
