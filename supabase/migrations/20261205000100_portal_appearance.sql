-- CampusPet-next — Pré-E6 / aparência do portal (Fase B; registro B-23, 07 §7; RF-16/17; RN-07/17/18).
--
-- Escopo:
--   * aparência do portal público em singleton próprio, com versão própria: modelo (Clássico,
--     Foto em destaque, Compacto), frase de abertura, capa (padrão, sem foto ou foto pública de uma
--     publicação) e enquadramento vertical. Função de gravação separada das configurações: publicar
--     a aparência nunca liga, desliga nem altera seções do portal;
--   * a capa escolhida fica presa à versão da publicação. Na leitura pública, ela só vale com
--     portal e vitrine ativos, publicação publicada na MESMA versão, animal elegível e foto ainda
--     aprovada na publicação; senão volta a capa padrão. Retirar uma suspensão não republica (E3);
--     uma nova publicação muda a versão e exige nova escolha;
--   * candidatas à capa somente para o gestor; caminho da capa somente para a chave de servidor
--     (Edge Function `portal-photos`, URL assinada de 300 s).
--
-- Erros adicionais: 22023 invalid_portal_model | invalid_headline | invalid_cover | invalid_focus;
--   PT409 version_conflict | cover_not_eligible.

-- 1. Aparência (singleton) --------------------------------------------------------------------
create table app_private.portal_appearance (
  id smallint primary key default 1 check (id = 1),
  model text not null default 'classic' check (model in ('classic', 'photo', 'compact')),
  headline text check (headline is null or (char_length(headline) between 1 and 60 and headline = btrim(headline))),
  cover_mode text not null default 'default' check (cover_mode in ('default', 'none', 'photo')),
  cover_publication_id uuid references app_private.animal_publications (id) on delete restrict,
  cover_publication_version bigint check (cover_publication_version is null or cover_publication_version > 0),
  cover_photo_id uuid references app_private.animal_photos (id) on delete restrict,
  focus_y smallint not null default 50 check (focus_y between 0 and 100),
  version bigint not null default 1 check (version > 0),
  updated_at timestamptz not null default now(),
  updated_by uuid references app_private.profiles (id) on delete restrict,
  -- Foto escolhida só com a capa "foto", e sempre completa (publicação, versão e foto).
  constraint portal_appearance_cover_photo check (
    (cover_mode = 'photo') = (cover_publication_id is not null)
    and (cover_publication_id is null) = (cover_publication_version is null)
    and (cover_publication_id is null) = (cover_photo_id is null))
);
insert into app_private.portal_appearance (id) values (1);

create trigger portal_appearance_no_delete
  before delete on app_private.portal_appearance
  for each row execute function app_private.reject_mutation();
create trigger portal_appearance_no_truncate
  before truncate on app_private.portal_appearance
  for each statement execute function app_private.reject_mutation();

alter table app_private.portal_appearance enable row level security;
create policy portal_appearance_api_select on app_private.portal_appearance
  for select to app_api_owner using (true);
create policy portal_appearance_api_update on app_private.portal_appearance
  for update to app_api_owner using (true) with check (true);
revoke all on app_private.portal_appearance from public, anon, authenticated, service_role;
grant select, update on app_private.portal_appearance to app_api_owner;

-- 2. Capa efetiva -------------------------------------------------------------------------------
-- Escolha ainda válida na origem: publicação na mesma versão, publicada e elegível agora, e a foto
-- ainda aprovada nela (independe das chaves do portal; é o que o painel informa ao gestor).
create function app_private.portal_cover_chosen()
returns table (publication_id uuid, public_name text, object_path text, revision text)
language sql stable set search_path = '' as $$
  select pu.id, pu.public_name, ph.object_path,
         pu.version::text || ':' || a.version::text || ':' || ap.version::text
  from app_private.portal_appearance ap
  join app_private.animal_publications pu on pu.id = ap.cover_publication_id
  join app_private.animals a on a.id = pu.animal_id
  join app_private.publication_photos pp on pp.publication_id = pu.id and pp.photo_id = ap.cover_photo_id
  join app_private.animal_photos ph on ph.id = pp.photo_id
  where ap.id = 1
    and ap.cover_mode = 'photo'
    and pu.version = ap.cover_publication_version
    and pu.published and app_private.animal_exposable(a)
$$;

-- Capa efetiva no portal: a escolha válida com portal e vitrine ativos. Sem isso, nenhuma linha
-- (capa padrão). A revisão inclui a versão da configuração para a conferência pós-assinatura.
-- `appearance_version` é o vínculo público entre a configuração lida pelo visitante e o link da
-- capa: só um contador de edições da aparência, sem identificador interno.
create function app_private.portal_cover_effective()
returns table (publication_id uuid, public_name text, object_path text, revision text, appearance_version bigint)
language sql stable set search_path = '' as $$
  select c.publication_id, c.public_name, c.object_path, c.revision || ':' || s.version::text, ap.version
  from app_private.portal_cover_chosen() c
  cross join app_private.institution_settings s
  cross join app_private.portal_appearance ap
  where s.id = 1 and s.portal_enabled and s.showcase_enabled and ap.id = 1
$$;

-- 3. RPCs do gestor -----------------------------------------------------------------------------
create function public.portal_appearance_get()
returns table (
  model text, headline text, cover_mode text, cover_publication_id uuid, cover_publication_version bigint,
  cover_photo_id uuid, focus_y smallint, cover_valid boolean, version bigint, updated_at timestamptz, updated_by_name text
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_actor app_private.profiles := app_private.require_actor(array['manager']);
begin
  return query
    select ap.model, ap.headline, ap.cover_mode, ap.cover_publication_id, ap.cover_publication_version,
           ap.cover_photo_id, ap.focus_y,
           ap.cover_mode <> 'photo' or exists (select 1 from app_private.portal_cover_chosen()),
           ap.version, ap.updated_at, p.display_name
    from app_private.portal_appearance ap
    left join app_private.profiles p on p.id = ap.updated_by
    where ap.id = 1;
end;
$$;

-- Candidatas à capa: fotos aprovadas de publicações publicadas e elegíveis agora (as mesmas que a
-- vitrine mostraria com o portal ativo). A versão devolvida é a que a gravação vai exigir.
create function public.portal_cover_candidates()
returns table (publication_id uuid, publication_version bigint, public_name text, photo_id uuid, sort_order smallint)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_actor app_private.profiles := app_private.require_actor(array['manager']);
begin
  return query
    select pu.id, pu.version, pu.public_name, pp.photo_id, pp.sort_order
    from app_private.animal_publications pu
    join app_private.animals a on a.id = pu.animal_id
    join app_private.publication_photos pp on pp.publication_id = pu.id
    where pu.published and app_private.animal_exposable(a)
    order by pu.approved_at desc, pu.id, pp.sort_order;
end;
$$;

-- Substituição integral da aparência. Controle otimista pela versão própria; não lê nem altera
-- as flags do portal. Auditoria com nomes de campos, modelo e tipo de capa (sem o texto da frase).
create function public.portal_appearance_update(p_expected_version bigint, p_appearance jsonb)
returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_actor app_private.profiles := app_private.require_actor(array['manager']);
  v_old app_private.portal_appearance;
  v_new app_private.portal_appearance;
  v_changed text[] := array[]::text[];
  v_focus integer;
  v_pub app_private.animal_publications;
  k text;
begin
  if p_appearance is null or jsonb_typeof(p_appearance) <> 'object' then
    raise exception 'invalid_appearance' using errcode = '22023';
  end if;
  perform app_private.reject_unknown_keys(p_appearance, array['model', 'headline', 'cover_mode',
    'cover_publication_id', 'cover_publication_version', 'cover_photo_id', 'focus_y']);

  select ap.* into v_old from app_private.portal_appearance ap where ap.id = 1 for update;
  if p_expected_version is null or v_old.version <> p_expected_version then
    raise exception 'version_conflict' using errcode = 'PT409';
  end if;

  v_new := v_old;
  v_new.model := app_private.json_text(p_appearance, 'model');
  perform app_private.check_domain(v_new.model, array['classic', 'photo', 'compact'], 'invalid_portal_model');
  v_new.headline := app_private.opt_text(app_private.json_text(p_appearance, 'headline'), 60, 'invalid_headline');

  begin
    v_focus := (p_appearance ->> 'focus_y')::integer;
  exception when others then
    raise exception 'invalid_focus' using errcode = '22023';
  end;
  if jsonb_typeof(p_appearance -> 'focus_y') is distinct from 'number' or v_focus is null
     or v_focus not between 0 and 100 or (p_appearance ->> 'focus_y')::numeric <> v_focus then
    raise exception 'invalid_focus' using errcode = '22023';
  end if;
  v_new.focus_y := v_focus;

  v_new.cover_mode := app_private.json_text(p_appearance, 'cover_mode');
  perform app_private.check_domain(v_new.cover_mode, array['default', 'none', 'photo'], 'invalid_cover');
  if v_new.cover_mode = 'photo' then
    begin
      v_new.cover_publication_id := (p_appearance ->> 'cover_publication_id')::uuid;
      v_new.cover_publication_version := (p_appearance ->> 'cover_publication_version')::bigint;
      v_new.cover_photo_id := (p_appearance ->> 'cover_photo_id')::uuid;
    exception when others then
      raise exception 'invalid_cover' using errcode = '22023';
    end;
    if v_new.cover_publication_id is null or v_new.cover_publication_version is null or v_new.cover_photo_id is null then
      raise exception 'invalid_cover' using errcode = '22023';
    end if;
    -- Mantida a mesma escolha, ela segue a regra da leitura (pode ter perdido a validade, e então
    -- o portal já usa a capa padrão). Uma escolha nova exige a foto pública agora, na versão vista.
    if v_new.cover_publication_id is distinct from v_old.cover_publication_id
       or v_new.cover_publication_version is distinct from v_old.cover_publication_version
       or v_new.cover_photo_id is distinct from v_old.cover_photo_id then
      select pu.* into v_pub from app_private.animal_publications pu
      where pu.id = v_new.cover_publication_id for share;
      if not found or v_pub.version <> v_new.cover_publication_version or not v_pub.published
         or not exists (select 1 from app_private.animals a
                        where a.id = v_pub.animal_id and app_private.animal_exposable(a))
         or not exists (select 1 from app_private.publication_photos pp
                        where pp.publication_id = v_pub.id and pp.photo_id = v_new.cover_photo_id) then
        raise exception 'cover_not_eligible' using errcode = 'PT409';
      end if;
    end if;
  else
    if coalesce(p_appearance ->> 'cover_publication_id', p_appearance ->> 'cover_publication_version',
                p_appearance ->> 'cover_photo_id') is not null then
      raise exception 'invalid_cover' using errcode = '22023';
    end if;
    v_new.cover_publication_id := null;
    v_new.cover_publication_version := null;
    v_new.cover_photo_id := null;
  end if;

  foreach k in array array['model', 'headline', 'cover_mode', 'cover_publication_id', 'cover_publication_version',
                           'cover_photo_id', 'focus_y'] loop
    if to_jsonb(v_new) -> k is distinct from to_jsonb(v_old) -> k then
      v_changed := v_changed || k;
    end if;
  end loop;
  if cardinality(v_changed) = 0 then
    return v_old.version;
  end if;

  update app_private.portal_appearance ap set
    model = v_new.model, headline = v_new.headline, cover_mode = v_new.cover_mode,
    cover_publication_id = v_new.cover_publication_id, cover_publication_version = v_new.cover_publication_version,
    cover_photo_id = v_new.cover_photo_id, focus_y = v_new.focus_y,
    version = v_old.version + 1, updated_at = now(), updated_by = v_actor.id
  where ap.id = 1;

  perform app_private.write_audit(v_actor.id, 'portal_appearance.updated', 'portal_appearance',
    v_new.cover_publication_id,
    jsonb_build_object('fields', to_jsonb(v_changed), 'model', v_new.model, 'cover_mode', v_new.cover_mode));
  return v_old.version + 1;
end;
$$;

-- 4. Leitura pública ------------------------------------------------------------------------------
-- O portal desligado continua devolvendo só `portal_enabled: false` (entrada neutra): a aparência
-- só entra na resposta do portal ativo. A capa sai como "photo" apenas se ainda for pública agora.
create or replace function public.portal_config() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  s app_private.institution_settings := app_private.portal_settings();
  ap app_private.portal_appearance;
  c record;
  v_cover jsonb;
  v jsonb;
begin
  if not s.portal_enabled then
    return jsonb_build_object('portal_enabled', false);
  end if;
  v := jsonb_build_object(
    'portal_enabled', true,
    'name', s.name,
    'primary_color', s.primary_color,
    'secondary_color', s.secondary_color,
    'has_logo', s.logo_path is not null,
    'logo_updated_at', s.logo_updated_at,
    'sections', jsonb_build_object(
      'institution', s.institution_enabled,
      'donations', s.donations_enabled,
      'showcase', s.showcase_enabled,
      'form', s.showcase_enabled and s.form_enabled,
      'whatsapp', s.showcase_enabled and s.whatsapp_enabled,
      'transparency', s.transparency_enabled,
      'indicators', s.public_indicators_enabled));
  if s.institution_enabled then
    v := v || jsonb_build_object('description', s.description, 'contacts', s.general_contacts,
                                 'social_links', s.social_links);
  end if;
  if s.donations_enabled then
    v := v || jsonb_build_object('donation_info', s.donation_info);
  end if;

  select a.* into ap from app_private.portal_appearance a where a.id = 1;
  if ap.cover_mode = 'none' then
    v_cover := jsonb_build_object('mode', 'none');
  else
    select e.publication_id, e.public_name, e.appearance_version into c
    from app_private.portal_cover_effective() e limit 1;
    if found then
      v_cover := jsonb_build_object('mode', 'photo', 'publication_id', c.publication_id, 'public_name', c.public_name,
                                    'revision', c.appearance_version);
    else
      v_cover := jsonb_build_object('mode', 'default');
    end if;
  end if;
  return v || jsonb_build_object('appearance', jsonb_build_object(
    'model', ap.model, 'headline', ap.headline, 'focus_y', ap.focus_y, 'cover', v_cover));
end;
$$;

-- Caminho da capa para a Edge Function `portal-photos` (chave de servidor), com revisão para a
-- conferência após a assinatura (publicação, animal, configuração e aparência).
create function public.portal_cover_path()
returns table (publication_id uuid, object_path text, revision text, appearance_version bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app_private.require_service_role();
  return query
    select e.publication_id, e.object_path, e.revision, e.appearance_version from app_private.portal_cover_effective() e;
end;
$$;

-- 5. Dono e privilégios -------------------------------------------------------------------------
do $$
declare
  f regprocedure;
begin
  for f in
    select p.oid::regprocedure
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname in ('app_private', 'public')
      and p.proname in ('portal_cover_chosen', 'portal_cover_effective', 'portal_appearance_get', 'portal_cover_candidates',
                        'portal_appearance_update', 'portal_config', 'portal_cover_path')
  loop
    execute format('alter function %s owner to app_api_owner', f);
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
  end loop;
end;
$$;

grant execute on function
  public.portal_appearance_get(),
  public.portal_cover_candidates(),
  public.portal_appearance_update(bigint, jsonb)
to authenticated;

grant execute on function public.portal_config() to anon, authenticated;
grant execute on function public.portal_cover_path() to service_role;
