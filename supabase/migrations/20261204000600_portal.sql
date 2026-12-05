-- CampusPet-next — E5 / portal e personalização (RF-06/07/16/17/18; RN-07/08/17/18; docs/04 §3, §4.1;
-- docs/05 §4, §6, §7).
--
-- Escopo E5:
--   * configuração institucional (singleton) com identidade, contatos, cores com contraste validado,
--     fuso institucional configurável e habilitação independente das seções públicas (todas
--     desligadas por padrão, RN-17);
--   * fuso institucional: `institution_today()` passa a ler a configuração (substitui o fuso fixo
--     provisório da E2);
--   * projeções públicas mínimas (portal, vitrine, perfil, transparência) avaliadas na origem a
--     cada consulta, com flags e elegibilidade atuais;
--   * funções dedicadas, exclusivas da chave de servidor das Edge Functions, para o formulário
--     público (rate limit persistente + idempotência pública de 24 h), para os caminhos de fotos
--     elegíveis (URLs assinadas de 300 s emitidas na função) e para o logotipo.
--
-- Erros adicionais: PT404 portal_unavailable | logo_not_found; PT409 idempotency_key_reused;
--   22023 invalid_<campo>, invalid_color_contrast, whatsapp_number_required, donation_info_required,
--   invalid_timezone, invalid_settings.

-- 1. Configuração institucional (singleton) -------------------------------------------------
create table app_private.institution_settings (
  id smallint primary key default 1 check (id = 1),
  name text not null default 'CampusPet' check (char_length(name) between 1 and 120 and name = btrim(name)),
  description text check (description is null or char_length(description) between 1 and 2000),
  logo_path text check (logo_path is null or logo_path ~ '^logo/[0-9a-f-]{36}\.(jpg|png)$'),
  logo_mime text check (logo_mime is null or logo_mime in ('image/jpeg', 'image/png')),
  logo_updated_at timestamptz,
  primary_color text not null default '#185a42' check (primary_color ~ '^#[0-9a-f]{6}$'),
  secondary_color text not null default '#134734' check (secondary_color ~ '^#[0-9a-f]{6}$'),
  general_contacts jsonb not null default '{}'::jsonb check (jsonb_typeof(general_contacts) = 'object'),
  whatsapp_number text check (whatsapp_number is null or whatsapp_number ~ '^[0-9]{10,15}$'),
  social_links jsonb not null default '[]'::jsonb check (jsonb_typeof(social_links) = 'array'),
  donation_info text check (donation_info is null or char_length(donation_info) between 1 and 2000),
  -- Proposta da documentação (03 RN-12): configuração inicial America/Fortaleza.
  timezone text not null default 'America/Fortaleza',
  -- Seções públicas desligadas por padrão até configuração deliberada (RN-17).
  portal_enabled boolean not null default false,
  institution_enabled boolean not null default false,
  donations_enabled boolean not null default false,
  showcase_enabled boolean not null default false,
  form_enabled boolean not null default false,
  whatsapp_enabled boolean not null default false,
  transparency_enabled boolean not null default false,
  public_indicators_enabled boolean not null default false,
  version bigint not null default 1 check (version > 0),
  updated_at timestamptz not null default now(),
  updated_by uuid references app_private.profiles (id) on delete restrict,
  constraint institution_settings_logo_pair check ((logo_path is null) = (logo_mime is null)),
  -- Dependências de dados: canal ligado exige o dado que ele publica.
  constraint institution_settings_whatsapp_dep check (not whatsapp_enabled or whatsapp_number is not null),
  constraint institution_settings_donations_dep check (not donations_enabled or donation_info is not null)
);
insert into app_private.institution_settings (id) values (1);

create trigger institution_settings_no_delete
  before delete on app_private.institution_settings
  for each row execute function app_private.reject_mutation();
create trigger institution_settings_no_truncate
  before truncate on app_private.institution_settings
  for each statement execute function app_private.reject_mutation();

-- 2. Fuso institucional: substitui o fuso fixo provisório (A-04) -------------------------------
-- Mantém dono e chamadores da E2; agora lê o singleton (fallback seguro se ausente).
create or replace function app_private.institution_today() returns date
language sql stable set search_path = '' as $$
  select (now() at time zone coalesce(
    (select s.timezone from app_private.institution_settings s where s.id = 1), 'America/Fortaleza'))::date
$$;

-- 3. Rate limit público persistente (04 §4.1; 05 §7) -----------------------------------------
-- Limiares configuráveis pelo operador da instalação (SQL administrativo documentado em 08).
create table app_private.public_rate_limit_rules (
  scope text primary key check (scope in ('origin', 'installation')),
  max_hits integer not null check (max_hits between 1 and 100000),
  window_seconds integer not null check (window_seconds between 60 and 86400)
);
insert into app_private.public_rate_limit_rules (scope, max_hits, window_seconds)
values ('origin', 10, 600), ('installation', 300, 600);

create table app_private.public_rate_limits (
  scope_key text not null check (scope_key ~ '^(installation|origin:[0-9a-f]{64})$'),
  window_start timestamptz not null,
  hits integer not null check (hits > 0),
  primary key (scope_key, window_start)
);

-- Origem pseudonimizada com segredo do servidor; o endereço bruto não é armazenado.
insert into app_private.installation_secrets (name, value)
values ('rate_limit_hmac', extensions.gen_random_bytes(32));

create function app_private.origin_hash(p_origin text) returns text
language sql stable security definer set search_path = '' as $$
  select encode(extensions.hmac(convert_to('origin:' || coalesce(p_origin, ''), 'UTF8'), s.value, 'sha256'), 'hex')
  from app_private.installation_secrets s where s.name = 'rate_limit_hmac'
$$;
revoke all on function app_private.origin_hash(text) from public, anon, authenticated, service_role;
grant execute on function app_private.origin_hash(text) to app_api_owner;

-- 4. Logotipo: bucket privado próprio (05 §6) -------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('institution-brand', 'institution-brand', false, 5242880, array['image/jpeg', 'image/png'])
on conflict (id) do nothing;

create view app_private.institution_brand_objects as
  select o.name, o.metadata
  from storage.objects o
  where o.bucket_id = 'institution-brand';
revoke all on app_private.institution_brand_objects from public, anon, authenticated, service_role;
grant select on app_private.institution_brand_objects to app_api_owner;

-- 5. RLS e privilégios ------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['institution_settings', 'public_rate_limit_rules', 'public_rate_limits'] loop
    execute format('alter table app_private.%I enable row level security', t);
    execute format('create policy %I on app_private.%I for select to app_api_owner using (true)', t || '_api_select', t);
    execute format('revoke all on app_private.%I from public, anon, authenticated, service_role', t);
  end loop;
end;
$$;
create policy institution_settings_api_update on app_private.institution_settings
  for update to app_api_owner using (true) with check (true);
create policy public_rate_limits_api_insert on app_private.public_rate_limits
  for insert to app_api_owner with check (true);
create policy public_rate_limits_api_update on app_private.public_rate_limits
  for update to app_api_owner using (true) with check (true);
create policy public_rate_limits_api_delete on app_private.public_rate_limits
  for delete to app_api_owner using (true);
create policy idempotency_keys_api_delete on app_private.idempotency_keys
  for delete to app_api_owner using (true);
grant select, update on app_private.institution_settings to app_api_owner;
grant select on app_private.public_rate_limit_rules to app_api_owner;
grant select, insert, update, delete on app_private.public_rate_limits to app_api_owner;
grant delete on app_private.idempotency_keys to app_api_owner;

-- 6. Validação da configuração ------------------------------------------------------------------

-- Razão de contraste WCAG entre a cor e o branco (texto branco sobre a cor e a cor sobre fundo
-- claro). Exige-se >= 4,5:1 para as duas cores (06 §2; RF-16).
create function app_private.contrast_with_white(p_hex text) returns numeric
language plpgsql immutable set search_path = '' as $$
declare
  c numeric[];
  i integer;
  v numeric;
  l numeric;
begin
  if p_hex is null or p_hex !~ '^#[0-9a-f]{6}$' then
    return 0;
  end if;
  c := array[
    ('x' || substr(p_hex, 2, 2))::bit(8)::integer / 255.0,
    ('x' || substr(p_hex, 4, 2))::bit(8)::integer / 255.0,
    ('x' || substr(p_hex, 6, 2))::bit(8)::integer / 255.0];
  for i in 1..3 loop
    v := c[i];
    c[i] := case when v <= 0.04045 then v / 12.92 else power((v + 0.055) / 1.055, 2.4) end;
  end loop;
  l := 0.2126 * c[1] + 0.7152 * c[2] + 0.0722 * c[3];
  return round(1.05 / (l + 0.05), 2);
end;
$$;

create function app_private.settings_color(p jsonb, p_key text) returns text
language plpgsql immutable set search_path = '' as $$
declare
  v text := lower(app_private.json_text(p, p_key));
begin
  if v is null or v !~ '^#[0-9a-f]{6}$' then
    raise exception 'invalid_%', p_key using errcode = '22023';
  end if;
  if app_private.contrast_with_white(v) < 4.5 then
    raise exception 'invalid_color_contrast' using errcode = '22023';
  end if;
  return v;
end;
$$;

create function app_private.settings_bool(p jsonb, p_key text) returns boolean
language plpgsql immutable set search_path = '' as $$
begin
  if jsonb_typeof(p -> p_key) is distinct from 'boolean' then
    raise exception 'invalid_settings' using errcode = '22023';
  end if;
  return (p ->> p_key)::boolean;
end;
$$;

-- Link externo: somente https, sem espaços nem credenciais embutidas.
create function app_private.valid_https_url(p_url text) returns boolean
language sql immutable set search_path = '' as $$
  select p_url is not null and char_length(p_url) <= 300
     and p_url ~ '^https://[A-Za-z0-9.-]+\.[A-Za-z]{2,}(:[0-9]{1,5})?(/[^\s<>"''`]*)?$'
     and p_url !~ '@'
$$;

create function app_private.validate_general_contacts(p jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  v_email text;
  v_phone text;
  v_address text;
  v_out jsonb := '{}'::jsonb;
begin
  if p is null or p = 'null'::jsonb then
    return v_out;
  end if;
  perform app_private.reject_unknown_keys(p, array['email', 'phone', 'address']);
  v_email := lower(app_private.opt_text(app_private.json_text(p, 'email'), 254, 'invalid_contact_email'));
  v_phone := app_private.opt_text(regexp_replace(coalesce(app_private.json_text(p, 'phone'), ''), '[\s().+-]', '', 'g'),
                                  15, 'invalid_contact_phone');
  v_address := app_private.opt_text(app_private.json_text(p, 'address'), 200, 'invalid_contact_address');
  if v_email is not null then
    if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
      raise exception 'invalid_contact_email' using errcode = '22023';
    end if;
    v_out := v_out || jsonb_build_object('email', v_email);
  end if;
  if v_phone is not null then
    if v_phone !~ '^[0-9]{8,15}$' then
      raise exception 'invalid_contact_phone' using errcode = '22023';
    end if;
    v_out := v_out || jsonb_build_object('phone', v_phone);
  end if;
  if v_address is not null then
    v_out := v_out || jsonb_build_object('address', v_address);
  end if;
  return v_out;
end;
$$;

create function app_private.validate_social_links(p jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  v_item jsonb;
  v_label text;
  v_url text;
  v_out jsonb := '[]'::jsonb;
begin
  if p is null or p = 'null'::jsonb then
    return v_out;
  end if;
  if jsonb_typeof(p) <> 'array' or jsonb_array_length(p) > 6 then
    raise exception 'invalid_social_links' using errcode = '22023';
  end if;
  for v_item in select value from jsonb_array_elements(p) loop
    if jsonb_typeof(v_item) <> 'object' then
      raise exception 'invalid_social_links' using errcode = '22023';
    end if;
    perform app_private.reject_unknown_keys(v_item, array['label', 'url']);
    v_label := app_private.opt_text(app_private.json_text(v_item, 'label'), 40, 'invalid_social_links');
    v_url := btrim(coalesce(app_private.json_text(v_item, 'url'), ''));
    if v_label is null or not app_private.valid_https_url(v_url) then
      raise exception 'invalid_social_links' using errcode = '22023';
    end if;
    v_out := v_out || jsonb_build_array(jsonb_build_object('label', v_label, 'url', v_url));
  end loop;
  return v_out;
end;
$$;

create function app_private.validate_timezone(p_tz text) returns text
language plpgsql stable set search_path = '' as $$
begin
  if p_tz is null or p_tz !~ '^[A-Za-z_]+(/[A-Za-z0-9_+-]+){1,2}$'
     or not exists (select 1 from pg_catalog.pg_timezone_names z where z.name = p_tz) then
    raise exception 'invalid_timezone' using errcode = '22023';
  end if;
  return p_tz;
end;
$$;

-- 7. RPCs da equipe -----------------------------------------------------------------------------

-- Identidade necessária ao painel (05 §4: "Identidade necessária ao painel" para voluntário).
create function public.institution_identity()
returns table (name text, primary_color text, secondary_color text, timezone text, has_logo boolean,
               logo_updated_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_actor app_private.profiles := app_private.require_actor(array['manager', 'volunteer']);
begin
  return query
    select s.name, s.primary_color, s.secondary_color, s.timezone, s.logo_path is not null, s.logo_updated_at
    from app_private.institution_settings s where s.id = 1;
end;
$$;

create function public.institution_settings_get()
returns table (
  name text, description text, has_logo boolean, logo_updated_at timestamptz,
  primary_color text, secondary_color text, general_contacts jsonb, whatsapp_number text,
  social_links jsonb, donation_info text, timezone text,
  portal_enabled boolean, institution_enabled boolean, donations_enabled boolean, showcase_enabled boolean,
  form_enabled boolean, whatsapp_enabled boolean, transparency_enabled boolean, public_indicators_enabled boolean,
  version bigint, updated_at timestamptz, updated_by_name text
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_actor app_private.profiles := app_private.require_actor(array['manager']);
begin
  return query
    select s.name, s.description, s.logo_path is not null, s.logo_updated_at, s.primary_color, s.secondary_color,
           s.general_contacts, s.whatsapp_number, s.social_links, s.donation_info, s.timezone,
           s.portal_enabled, s.institution_enabled, s.donations_enabled, s.showcase_enabled, s.form_enabled,
           s.whatsapp_enabled, s.transparency_enabled, s.public_indicators_enabled,
           s.version, s.updated_at, p.display_name
    from app_private.institution_settings s
    left join app_private.profiles p on p.id = s.updated_by
    where s.id = 1;
end;
$$;

-- Substituição integral dos campos editáveis (o logotipo tem fluxo próprio). Controle otimista
-- por versão; auditoria registra nomes de campos alterados e valores das flags, não o conteúdo.
create function public.institution_settings_update(p_expected_version bigint, p_settings jsonb)
returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_actor app_private.profiles := app_private.require_actor(array['manager']);
  v_old app_private.institution_settings;
  v_new app_private.institution_settings;
  v_changed text[] := array[]::text[];
  v_flags constant text[] := array['portal_enabled', 'institution_enabled', 'donations_enabled',
    'showcase_enabled', 'form_enabled', 'whatsapp_enabled', 'transparency_enabled', 'public_indicators_enabled'];
  k text;
begin
  perform app_private.reject_unknown_keys(p_settings, array['name', 'description', 'primary_color',
    'secondary_color', 'general_contacts', 'whatsapp_number', 'social_links', 'donation_info', 'timezone',
    'portal_enabled', 'institution_enabled', 'donations_enabled', 'showcase_enabled', 'form_enabled',
    'whatsapp_enabled', 'transparency_enabled', 'public_indicators_enabled']);

  select s.* into v_old from app_private.institution_settings s where s.id = 1 for update;
  if p_expected_version is null or v_old.version <> p_expected_version then
    raise exception 'version_conflict' using errcode = 'PT409';
  end if;

  v_new := v_old;
  v_new.name := app_private.opt_text(app_private.json_text(p_settings, 'name'), 120, 'invalid_institution_name');
  if v_new.name is null then
    raise exception 'invalid_institution_name' using errcode = '22023';
  end if;
  v_new.description := app_private.opt_text(app_private.json_text(p_settings, 'description'), 2000, 'invalid_description');
  v_new.primary_color := app_private.settings_color(p_settings, 'primary_color');
  v_new.secondary_color := app_private.settings_color(p_settings, 'secondary_color');
  v_new.general_contacts := app_private.validate_general_contacts(p_settings -> 'general_contacts');
  v_new.whatsapp_number := app_private.opt_text(
    regexp_replace(coalesce(app_private.json_text(p_settings, 'whatsapp_number'), ''), '[\s().+-]', '', 'g'),
    15, 'invalid_whatsapp_number');
  if v_new.whatsapp_number is not null and v_new.whatsapp_number !~ '^[0-9]{10,15}$' then
    raise exception 'invalid_whatsapp_number' using errcode = '22023';
  end if;
  v_new.social_links := app_private.validate_social_links(p_settings -> 'social_links');
  v_new.donation_info := app_private.opt_text(app_private.json_text(p_settings, 'donation_info'), 2000, 'invalid_donation_info');
  v_new.timezone := app_private.validate_timezone(app_private.json_text(p_settings, 'timezone'));
  v_new.portal_enabled := app_private.settings_bool(p_settings, 'portal_enabled');
  v_new.institution_enabled := app_private.settings_bool(p_settings, 'institution_enabled');
  v_new.donations_enabled := app_private.settings_bool(p_settings, 'donations_enabled');
  v_new.showcase_enabled := app_private.settings_bool(p_settings, 'showcase_enabled');
  v_new.form_enabled := app_private.settings_bool(p_settings, 'form_enabled');
  v_new.whatsapp_enabled := app_private.settings_bool(p_settings, 'whatsapp_enabled');
  v_new.transparency_enabled := app_private.settings_bool(p_settings, 'transparency_enabled');
  v_new.public_indicators_enabled := app_private.settings_bool(p_settings, 'public_indicators_enabled');

  if v_new.whatsapp_enabled and v_new.whatsapp_number is null then
    raise exception 'whatsapp_number_required' using errcode = '22023';
  end if;
  if v_new.donations_enabled and v_new.donation_info is null then
    raise exception 'donation_info_required' using errcode = '22023';
  end if;

  foreach k in array array['name', 'description', 'primary_color', 'secondary_color', 'general_contacts',
                           'whatsapp_number', 'social_links', 'donation_info', 'timezone'] || v_flags loop
    if to_jsonb(v_new) -> k is distinct from to_jsonb(v_old) -> k then
      v_changed := v_changed || k;
    end if;
  end loop;
  if cardinality(v_changed) = 0 then
    return v_old.version;
  end if;

  update app_private.institution_settings s set
    name = v_new.name, description = v_new.description, primary_color = v_new.primary_color,
    secondary_color = v_new.secondary_color, general_contacts = v_new.general_contacts,
    whatsapp_number = v_new.whatsapp_number, social_links = v_new.social_links,
    donation_info = v_new.donation_info, timezone = v_new.timezone,
    portal_enabled = v_new.portal_enabled, institution_enabled = v_new.institution_enabled,
    donations_enabled = v_new.donations_enabled, showcase_enabled = v_new.showcase_enabled,
    form_enabled = v_new.form_enabled, whatsapp_enabled = v_new.whatsapp_enabled,
    transparency_enabled = v_new.transparency_enabled, public_indicators_enabled = v_new.public_indicators_enabled,
    version = v_old.version + 1, updated_at = now(), updated_by = v_actor.id
  where s.id = 1;

  perform app_private.write_audit(v_actor.id, 'institution_settings.updated', 'institution_settings', null,
    jsonb_build_object(
      'fields', to_jsonb(v_changed),
      'flags', (select jsonb_object_agg(f, to_jsonb(v_new) -> f) from unnest(v_flags) f),
      'timezone', case when 'timezone' = any (v_changed) then to_jsonb(v_new.timezone) end));
  return v_old.version + 1;
end;
$$;

create function public.institution_logo_check() returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  v_actor app_private.profiles := app_private.require_actor(array['manager']);
begin
  return true;
end;
$$;

-- Vincula o logotipo depois que a função `institution-brand` validou e gravou o objeto. O arquivo
-- precisa existir no bucket privado e coincidir com tipo e tamanho informados.
create function public.institution_logo_set(p_object_path text, p_mime_type text, p_size_bytes integer)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_actor app_private.profiles := app_private.require_actor(array['manager']);
  v_meta jsonb;
begin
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

create function public.institution_logo_remove() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_actor app_private.profiles := app_private.require_actor(array['manager']);
begin
  perform 1 from app_private.institution_settings s where s.id = 1 for update;
  update app_private.institution_settings s
  set logo_path = null, logo_mime = null, logo_updated_at = now(), updated_by = v_actor.id
  where s.id = 1 and s.logo_path is not null;
  if found then
    perform app_private.write_audit(v_actor.id, 'institution_settings.logo_removed', 'institution_settings', null, '{}'::jsonb);
  end if;
end;
$$;

-- Leitura autenticada do logotipo para o painel (não depende do portal; 05 §6).
create function public.institution_logo_staff()
returns table (object_path text, mime_type text)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_actor app_private.profiles := app_private.require_actor(array['manager', 'volunteer']);
begin
  return query
    select s.logo_path, s.logo_mime from app_private.institution_settings s
    where s.id = 1 and s.logo_path is not null;
end;
$$;

-- 8. Totais financeiros compartilhados (RN-12; transparência usa o mesmo cálculo do resumo) -----
create function app_private.finance_period_totals(p_from date, p_to date)
returns table (income numeric, expenses numeric, balance numeric, material_in_period integer,
               material_active integer, material_estimated numeric)
language sql stable set search_path = '' as $$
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
  select t.inc, t.exp, t.bal, m.in_period, m.active, m.est from totals t, materials m
$$;

create or replace function public.finance_summary(p_from date, p_to date)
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
    select app_private.money_text(t.income), app_private.money_text(t.expenses),
           app_private.money_text(t.income - t.expenses), app_private.money_text(t.balance),
           t.material_in_period, t.material_active, app_private.money_text(t.material_estimated),
           (select count(*)::integer from app_private.approvals ap
            where ap.operation_type = 'financial_entry' and ap.status = 'pending')
    from app_private.finance_period_totals(p_from, p_to) t;
end;
$$;

-- 9. Projeções públicas (anônimo e autenticado) ------------------------------------------------
-- Cada chamada relê o singleton e a elegibilidade na origem. Seções desligadas e registros
-- inelegíveis produzem o mesmo erro genérico (`portal_unavailable`), sem distinguir os casos.

create function app_private.portal_settings() returns app_private.institution_settings
language sql stable set search_path = '' as $$
  select s.* from app_private.institution_settings s where s.id = 1
$$;

create function public.portal_config() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  s app_private.institution_settings := app_private.portal_settings();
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
  return v;
end;
$$;

create function public.portal_showcase(
  p_species text default null, p_sex text default null, p_age_group text default null,
  p_limit integer default 24, p_offset integer default 0
) returns table (
  publication_id uuid, public_name text, species text, sex text, age_group text, coat text,
  photo_count integer, total_count bigint
)
language plpgsql stable security definer set search_path = '' as $$
declare
  s app_private.institution_settings := app_private.portal_settings();
begin
  if not (s.portal_enabled and s.showcase_enabled) then
    raise exception 'portal_unavailable' using errcode = 'PT404';
  end if;
  if p_species is not null then
    perform app_private.check_domain(p_species, array['dog', 'cat', 'other', 'unknown'], 'invalid_species');
  end if;
  if p_sex is not null then
    perform app_private.check_domain(p_sex, array['male', 'female', 'unknown'], 'invalid_sex');
  end if;
  if p_age_group is not null then
    perform app_private.check_domain(p_age_group, array['juvenile', 'young', 'adult', 'senior', 'unknown'],
                                     'invalid_age_group');
  end if;
  if p_limit is null or p_limit not between 1 and 48 or p_offset is null or p_offset not between 0 and 100000 then
    raise exception 'invalid_pagination' using errcode = '22023';
  end if;
  return query
    select v.publication_id, v.public_name, v.species, v.sex, v.age_group, v.coat,
           cardinality(v.photo_ids), count(*) over ()
    from app_private.public_showcase() v
    join app_private.animal_publications pu on pu.id = v.publication_id
    where (p_species is null or v.species = p_species)
      and (p_sex is null or v.sex = p_sex)
      and (p_age_group is null or v.age_group = p_age_group)
    order by pu.approved_at desc, v.publication_id
    limit p_limit offset p_offset;
end;
$$;

-- Perfil público: somente campos autorizados (RN-07) e canais efetivos. O número de WhatsApp só
-- sai com portal, vitrine e WhatsApp ativos e animal elegível (RN-17).
create function public.portal_animal_get(p_publication_id uuid)
returns table (
  publication_id uuid, public_name text, species text, sex text, age_group text, coat text,
  description text, photo_count integer, form_available boolean, whatsapp_number text
)
language plpgsql stable security definer set search_path = '' as $$
declare
  s app_private.institution_settings := app_private.portal_settings();
begin
  if not (s.portal_enabled and s.showcase_enabled) then
    raise exception 'portal_unavailable' using errcode = 'PT404';
  end if;
  return query
    select v.publication_id, v.public_name, v.species, v.sex, v.age_group, v.coat, v.description,
           cardinality(v.photo_ids), s.form_enabled,
           case when s.whatsapp_enabled then s.whatsapp_number end
    from app_private.public_showcase() v
    where v.publication_id = p_publication_id;
  if not found then
    raise exception 'portal_unavailable' using errcode = 'PT404';
  end if;
end;
$$;

-- Transparência (RF-18): agregados oficiais do período e indicadores institucionais, cada bloco
-- condicionado à sua flag. Sem linhas, IDs pessoais, comprovantes, pendências ou estimativas.
create function public.portal_transparency(p_from date default null, p_to date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  s app_private.institution_settings := app_private.portal_settings();
  v_today date := app_private.institution_today();
  v jsonb;
begin
  if not (s.portal_enabled and (s.transparency_enabled or s.public_indicators_enabled)) then
    raise exception 'portal_unavailable' using errcode = 'PT404';
  end if;
  -- O visitante não conhece o fuso institucional: sem datas, o período padrão é do início do ano
  -- institucional até hoje; o fim é sempre limitado à data de hoje da instituição, e o período
  -- efetivo é devolvido na resposta (período identificado, RF-18).
  if p_from is null and p_to is null then
    p_from := date_trunc('year', v_today)::date;
    p_to := v_today;
  end if;
  p_to := least(p_to, v_today);
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 1830 then
    raise exception 'invalid_period' using errcode = '22023';
  end if;
  v := jsonb_build_object('from', p_from, 'to', p_to, 'today', v_today);
  if s.transparency_enabled then
    v := v || (
      select jsonb_build_object('financial', jsonb_build_object(
        'income', app_private.money_text(t.income),
        'expenses', app_private.money_text(t.expenses),
        'result', app_private.money_text(t.income - t.expenses),
        'balance_until_to', app_private.money_text(t.balance),
        'material_in_period', t.material_in_period))
      from app_private.finance_period_totals(p_from, p_to) t);
  end if;
  if s.public_indicators_enabled then
    v := v || jsonb_build_object('indicators', jsonb_build_object(
      'animals_in_care', (select count(*) from app_private.animals a
                          where a.care_status = 'in_care' and a.archived_at is null),
      'animals_published', (select count(*) from app_private.public_showcase()),
      'adoptions_in_period', (select count(*) from app_private.adoptions ad
                              where ad.effective_on between p_from and p_to)));
  end if;
  return v;
end;
$$;

-- 10. Funções exclusivas da chave de servidor (Edge Functions públicas) ------------------------
-- Escopo mínimo: nenhuma aceita caminho, tabela ou operação arbitrária (05 §7).

create function app_private.require_service_role() returns void
language plpgsql stable set search_path = '' as $$
begin
  if app_private.request_role() <> 'service_role' then
    raise exception 'not_authorized' using errcode = '42501';
  end if;
end;
$$;

-- Contagem atômica antes de qualquer validação, em transação própria (cada chamada RPC é uma
-- transação): tentativas inválidas, honeypot e recusas também contam. Retorna se está no limite.
create function public.portal_rate_hit(p_origin text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_key text;
  v_start timestamptz;
  v_hits integer;
  v_allowed boolean := true;
begin
  perform app_private.require_service_role();
  for r in select * from app_private.public_rate_limit_rules order by scope loop
    v_key := case r.scope when 'installation' then 'installation'
                          else 'origin:' || app_private.origin_hash(left(coalesce(p_origin, ''), 100)) end;
    v_start := to_timestamp(floor(extract(epoch from now()) / r.window_seconds) * r.window_seconds);
    insert into app_private.public_rate_limits as l (scope_key, window_start, hits)
    values (v_key, v_start, 1)
    on conflict (scope_key, window_start) do update set hits = l.hits + 1
    returning l.hits into v_hits;
    if v_hits > r.max_hits then
      v_allowed := false;
    end if;
  end loop;
  -- Retenção curta: janelas encerradas há mais de um dia.
  delete from app_private.public_rate_limits l where l.window_start < now() - interval '1 day';
  return v_allowed;
end;
$$;

create function app_private.privacy_notice_version() returns text
language sql immutable set search_path = '' as $$
  select '2026-12-v1'::text
$$;

-- Chave do lock consultivo de uma chave pública de idempotência.
create function app_private.public_key_lock(p_key uuid) returns bigint
language sql immutable set search_path = '' as $$
  select hashtextextended('public:adoption_interest:' || p_key::text, 0)
$$;

-- Recepção pública: flags sob bloqueio compartilhado do singleton (desligar a seção espera ou
-- vence), idempotência pública de 24 h independente de rede (escopo fixo da instalação),
-- fingerprint HMAC do payload com PII, resposta genérica sem PII nem identificador.
create function public.portal_interest_receive(
  p_publication_id uuid, p_request_key uuid, p_contact_name text, p_email text, p_phone text,
  p_message text, p_notice_version text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  s app_private.institution_settings;
  v_animal_id uuid;
  v_scope constant text := 'public:adoption_interest';
  v_previous jsonb;
  v_response constant jsonb := jsonb_build_object('status', 'received');
begin
  perform app_private.require_service_role();
  if p_request_key is null then
    raise exception 'invalid_request_key' using errcode = '22023';
  end if;
  select st.* into s from app_private.institution_settings st where st.id = 1 for share;
  if not (s.portal_enabled and s.showcase_enabled and s.form_enabled) then
    raise exception 'portal_unavailable' using errcode = 'PT404';
  end if;
  select pu.animal_id into v_animal_id from app_private.animal_publications pu
  where pu.id = p_publication_id and pu.published;
  if not found then
    raise exception 'portal_unavailable' using errcode = 'PT404';
  end if;
  if p_notice_version is distinct from app_private.privacy_notice_version() then
    raise exception 'invalid_notice_version' using errcode = '22023';
  end if;

  -- Exclusão mútua por chave (lock consultivo de transação): reenvios da mesma chave se
  -- serializam, e nenhuma outra recepção apaga esta chave entre a reserva e a leitura do resultado
  -- (a limpeza abaixo só remove chaves cujo lock ela mesma obtém).
  perform pg_advisory_xact_lock(app_private.public_key_lock(p_request_key));

  -- Expiração da janela pública (04 §4.1: 24 h a partir do commit). No escopo público,
  -- `created_at` é regravado com o relógio real no fim da recepção (logo antes do commit, depois
  -- de eventuais esperas por lock); a margem de 5 min cobre a latência do próprio commit. Assim,
  -- a chave dedupica por pelo menos 24 h depois da confirmação. Chaves de outras recepções em
  -- andamento (lock ocupado) ficam para a próxima limpeza.
  delete from app_private.idempotency_keys k
  where k.actor_scope = v_scope and k.created_at < now() - interval '24 hours 5 minutes'
    and (k.request_key = p_request_key or pg_try_advisory_xact_lock(app_private.public_key_lock(k.request_key)));

  v_previous := app_private.idempotency_begin(v_scope, p_request_key, 'portal.adoption_interest',
    app_private.payload_fingerprint('portal.adoption_interest', jsonb_build_object(
      'publication_id', p_publication_id, 'contact_name', p_contact_name, 'email', p_email,
      'phone', p_phone, 'message', p_message, 'notice_version', p_notice_version)));
  if v_previous is not null then
    return v_response;
  end if;

  perform app_private.adoption_request_receive(v_animal_id, p_contact_name, p_email, p_phone, p_message,
                                               p_notice_version);
  perform app_private.idempotency_finish(v_scope, p_request_key, v_response);
  update app_private.idempotency_keys k set created_at = clock_timestamp()
  where k.actor_scope = v_scope and k.request_key = p_request_key;
  return v_response;
end;
$$;

-- Caminhos das fotos aprovadas de publicações elegíveis (capa ou todas, na ordem aprovada). A
-- função `portal-photos` assina por 300 s e consulta de novo antes de responder. `revision`
-- combina as versões da publicação, do animal e da configuração: qualquer retirada, suspensão ou
-- mudança de seção entre as duas consultas a altera (inclusive retirada seguida de republicação),
-- e a URL emitida nesse intervalo é descartada.
create function public.portal_photo_paths(p_publication_ids uuid[], p_all boolean)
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
    join app_private.animal_photos ph on ph.id = pp.photo_id
    where v.publication_id = any (p_publication_ids)
      and (p_all or pp.sort_order = (select min(p2.sort_order) from app_private.publication_photos p2
                                     where p2.publication_id = pp.publication_id))
    order by pp.publication_id, pp.sort_order;
end;
$$;

-- Logotipo público: somente com o portal ativo (RN-17), independentemente da seção institucional.
create function public.portal_logo()
returns table (object_path text, mime_type text)
language plpgsql stable security definer set search_path = '' as $$
declare
  s app_private.institution_settings := app_private.portal_settings();
begin
  perform app_private.require_service_role();
  if s.portal_enabled and s.logo_path is not null then
    return query select s.logo_path, s.logo_mime;
  end if;
end;
$$;

-- 11. Donos, revogações e grants -----------------------------------------------------------------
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
        'contrast_with_white', 'settings_color', 'settings_bool', 'valid_https_url',
        'validate_general_contacts', 'validate_social_links', 'validate_timezone',
        'institution_identity', 'institution_settings_get', 'institution_settings_update',
        'institution_logo_check', 'institution_logo_set', 'institution_logo_remove', 'institution_logo_staff',
        'finance_period_totals', 'finance_summary', 'portal_settings', 'portal_config', 'portal_showcase',
        'portal_animal_get', 'portal_transparency', 'require_service_role', 'portal_rate_hit',
        'privacy_notice_version', 'portal_interest_receive', 'portal_photo_paths', 'portal_logo',
        'institution_today', 'public_key_lock'
      )
  loop
    execute format('alter function %s owner to app_api_owner', f);
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
  end loop;
end;
$$;

grant execute on function
  public.institution_identity(),
  public.institution_settings_get(),
  public.institution_settings_update(bigint, jsonb),
  public.institution_logo_check(),
  public.institution_logo_set(text, text, integer),
  public.institution_logo_remove(),
  public.institution_logo_staff(),
  public.finance_summary(date, date)
to authenticated;

grant execute on function
  public.portal_config(),
  public.portal_showcase(text, text, text, integer, integer),
  public.portal_animal_get(uuid),
  public.portal_transparency(date, date)
to anon, authenticated;

grant execute on function
  public.portal_rate_hit(text),
  public.portal_interest_receive(uuid, uuid, text, text, text, text, text),
  public.portal_photo_paths(uuid[], boolean),
  public.portal_logo()
to service_role;
