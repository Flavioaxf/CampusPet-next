-- B-36: retirada auditada de foto interna de animal (aprovada pelo responsável em 12/12/2026).
-- Ação exclusiva do gestor ativo, com justificativa. O registro da foto nunca é apagado: ganha a
-- marca de retirada (quando, por quem e por quê), deixa de ser listado, servido, publicado e usado
-- como capa, e o arquivo é removido do Storage pela função `animal-photos` logo depois da transação.
-- Foto numa publicação vigente não pode ser retirada: o público nunca muda sem nova aprovação.

-- 1. Marca de retirada: tudo ou nada, só na transição de "ativa" para "retirada" ------------------
alter table app_private.animal_photos
  add column retired_at timestamptz,
  add column retired_by uuid references app_private.profiles (id) on delete restrict,
  add column retire_reason text,
  add constraint animal_photos_retirement check (
    (retired_at is null) = (retired_by is null)
    and (retired_at is null) = (retire_reason is null)
    and (retire_reason is null or (char_length(retire_reason) between 3 and 500
                                   and retire_reason = btrim(retire_reason))));

-- Continua sem exclusão. A única alteração aceita é marcar a retirada de uma foto ainda ativa,
-- sem mexer nos demais campos.
create function app_private.animal_photos_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE'
     and old.retired_at is null and new.retired_at is not null
     and (new.id, new.animal_id, new.object_path, new.mime_type, new.size_bytes, new.width, new.height,
          new.created_at, new.created_by)
         is not distinct from
         (old.id, old.animal_id, old.object_path, old.mime_type, old.size_bytes, old.width, old.height,
          old.created_at, old.created_by) then
    return new;
  end if;
  raise exception 'append_only' using errcode = '42501';
end;
$$;
drop trigger animal_photos_append_only on app_private.animal_photos;
create trigger animal_photos_append_only
  before update or delete on app_private.animal_photos
  for each row execute function app_private.animal_photos_guard();

create policy animal_photos_api_update on app_private.animal_photos
  for update to app_api_owner using (true) with check (true);
grant update (retired_at, retired_by, retire_reason) on app_private.animal_photos to app_api_owner;

-- A remoção de linhas de `publication_photos` já é permitida ao dono das funções (usada ao republicar).

-- 2. Retirada ---------------------------------------------------------------------------------
-- Devolve o caminho do objeto para a função `animal-photos` removê-lo do Storage. Repetir com a
-- foto já retirada não muda nada nem grava nova auditoria, e devolve o caminho de novo, para que
-- uma remoção que falhou possa ser refeita.
create function public.animal_photo_retire(p_photo_id uuid, p_reason text)
returns table (object_path text, already_retired boolean)
language plpgsql security definer set search_path = '' as $$
declare
  v_actor app_private.profiles := app_private.require_actor(array['manager']);
  v_animal_id uuid;
  v_photo app_private.animal_photos;
  v_reason text := app_private.opt_text(p_reason, 500, 'invalid_retire_reason');
  v_publication app_private.animal_publications;
  v_removed_from_publication boolean := false;
  v_cover_cleared boolean := false;
begin
  if p_photo_id is null then
    raise exception 'photo_not_found' using errcode = 'PT404';
  end if;
  select ph.animal_id into v_animal_id from app_private.animal_photos ph where ph.id = p_photo_id;
  if v_animal_id is null then
    raise exception 'photo_not_found' using errcode = 'PT404';
  end if;
  -- Mesma trava das decisões de publicação: serializa com aprovação e publicação direta.
  perform app_private.lock_animal(v_animal_id, true);
  select ph.* into v_photo from app_private.animal_photos ph where ph.id = p_photo_id for update;

  if v_photo.retired_at is not null then
    return query select v_photo.object_path, true;
    return;
  end if;
  if v_reason is null or char_length(v_reason) < 3 then
    raise exception 'invalid_retire_reason' using errcode = '22023';
  end if;

  select pu.* into v_publication from app_private.animal_publications pu
  where pu.animal_id = v_animal_id for update;
  if v_publication.id is not null
     and exists (select 1 from app_private.publication_photos pp
                 where pp.publication_id = v_publication.id and pp.photo_id = p_photo_id) then
    if v_publication.published then
      raise exception 'photo_in_published_publication' using errcode = 'PT409';
    end if;
    delete from app_private.publication_photos pp
    where pp.publication_id = v_publication.id and pp.photo_id = p_photo_id;
    v_removed_from_publication := true;
  end if;

  update app_private.portal_appearance ap set
    cover_mode = 'default', cover_publication_id = null, cover_publication_version = null,
    cover_photo_id = null, version = ap.version + 1, updated_at = now(), updated_by = v_actor.id
  where ap.id = 1 and ap.cover_photo_id = p_photo_id;
  v_cover_cleared := found;

  update app_private.animal_photos ph set
    retired_at = now(), retired_by = v_actor.id, retire_reason = v_reason
  where ph.id = p_photo_id;

  perform app_private.write_audit(v_actor.id, 'animal_photo.retired', 'animal_photo', p_photo_id,
    jsonb_build_object('animal_id', v_animal_id,
      'removed_from_publication', v_removed_from_publication, 'cover_cleared', v_cover_cleared), v_reason);
  return query select v_photo.object_path, false;
end;
$$;

-- 3. Fotos retiradas deixam de ser listadas, servidas e aprovadas --------------------------------
create or replace function public.animal_photo_list(p_animal_id uuid)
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
    where ph.animal_id = p_animal_id and ph.retired_at is null
    order by ph.created_at desc, ph.id;
end;
$$;

create or replace function public.animal_photo_access(p_photo_id uuid)
returns table (object_path text, mime_type text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app_private.require_actor(array['manager', 'volunteer']);
  return query
    select ph.object_path, ph.mime_type from app_private.animal_photos ph
    where ph.id = p_photo_id and ph.retired_at is null;
  if not found then
    raise exception 'photo_not_found' using errcode = 'PT404';
  end if;
end;
$$;

-- Envio e decisão de publicação: foto retirada é recusada com código próprio. Como a decisão roda
-- sob a trava do animal, a mesma da retirada, um pedido pendente com a foto é recusado ao decidir.
create or replace function app_private.check_operation_preconditions(
  p_type text, p_animal app_private.animals, p_payload jsonb
) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_request app_private.adoption_requests;
  v_photo uuid;
  v_retired timestamptz;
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
      select ph.retired_at into v_retired from app_private.animal_photos ph
      where ph.id = v_photo and ph.animal_id = p_animal.id;
      if not found then
        raise exception 'invalid_photo_ids' using errcode = '22023';
      end if;
      if v_retired is not null then
        raise exception 'photo_retired' using errcode = 'PT409';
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

-- Defesa adicional na emissão de URL pública: nunca devolve caminho de foto retirada.
create or replace function public.portal_photo_paths(p_publication_ids uuid[], p_all boolean)
returns table (publication_id uuid, sort_order smallint, object_path text, revision text)
language plpgsql stable security definer set search_path = '' as $$
declare
  s app_private.institution_settings := app_private.portal_settings();
begin
  perform app_private.require_service_role();
  if p_publication_ids is null or cardinality(p_publication_ids) not between 1 and 48
     or (p_all and cardinality(p_publication_ids) <> 1) then
    raise exception 'invalid_request' using errcode = '22023';
  end if;
  if not (s.portal_enabled and s.showcase_enabled) then
    return;
  end if;
  return query
    select pp.publication_id, pp.sort_order, ph.object_path,
           pu.version::text || ':' || a.version::text || ':' || s.version::text
    from app_private.public_showcase() v
    join app_private.animal_publications pu on pu.id = v.publication_id
    join app_private.animals a on a.id = pu.animal_id
    join app_private.publication_photos pp on pp.publication_id = v.publication_id
    join app_private.animal_photos ph on ph.id = pp.photo_id and ph.retired_at is null
    where v.publication_id = any (p_publication_ids)
      and (p_all or pp.sort_order = (select min(p2.sort_order) from app_private.publication_photos p2
                                     join app_private.animal_photos ph2 on ph2.id = p2.photo_id
                                     where p2.publication_id = pp.publication_id and ph2.retired_at is null))
    order by pp.publication_id, pp.sort_order;
end;
$$;

-- 4. Limpeza do Storage: arquivo de foto retirada que ficou no bucket é removível ----------------
alter table app_private.storage_cleanup_items drop constraint storage_cleanup_items_reason_check;
alter table app_private.storage_cleanup_items add constraint storage_cleanup_items_reason_check
  check (reason in ('no_reference', 'unlinked_attachment', 'retired_photo'));

create or replace function app_private.storage_orphan_reason(
  p_bucket text, p_path text, p_cutoff timestamptz, p_attachment_id uuid default null
) returns text
language plpgsql volatile set search_path = '' as $$
declare
  v_object app_private.storage_cleanup_objects;
  v_attachment_id uuid;
  v_attachment app_private.financial_attachments;
  v_photo_retired timestamptz;
begin
  select o.* into v_object from app_private.storage_cleanup_objects o
  where o.bucket_id = p_bucket and o.name = p_path;
  if not found or v_object.created_at >= p_cutoff then
    return null;
  end if;
  if p_bucket = 'animal-photos' then
    select ph.retired_at into v_photo_retired from app_private.animal_photos ph where ph.object_path = p_path;
    if not found then
      return 'no_reference';
    end if;
    return case when v_photo_retired is not null then 'retired_photo' end;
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

create or replace function app_private.storage_path_referenced(p_bucket text, p_path text) returns boolean
language sql stable set search_path = '' as $$
  select case p_bucket
    when 'animal-photos' then
      exists (select 1 from app_private.animal_photos ph where ph.object_path = p_path and ph.retired_at is null)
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

create or replace function public.admin_storage_cleanup_plan(p_grace_hours integer default 168)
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
        coalesce((select case when ph.retired_at is not null then 'retired_photo' else 'active' end
                  from app_private.animal_photos ph where ph.object_path = o.name), 'no_reference')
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
    and r.reason is not null and r.reason <> 'active'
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

-- 5. Dono e permissões --------------------------------------------------------------------------
alter function app_private.animal_photos_guard() owner to app_api_owner;
revoke all on function app_private.animal_photos_guard() from public, anon, authenticated, service_role;
alter function public.animal_photo_retire(uuid, text) owner to app_api_owner;
revoke all on function public.animal_photo_retire(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.animal_photo_retire(uuid, text) to authenticated;
