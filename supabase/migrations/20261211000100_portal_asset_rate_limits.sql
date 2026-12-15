-- E7 (B-19): limite de pedidos nas fotos do portal (`portal-photos`) e no logotipo público
-- (`institution-brand?audience=public`). Decisão do responsável (11/12/2026):
-- - 120 chamadas de fotos e 60 de logotipo por endereço a cada 10 minutos, valores iniciais;
-- - contagens independentes entre si e do formulário de interesse;
-- - sem limite global nessas duas funções (um único robô não pode tirar fotos e logotipo de todos);
-- - valores ajustáveis por SQL administrativo, como as regras do formulário (docs/08).
-- O endereço continua pseudonimizado pelo mesmo HMAC do servidor; nada bruto é armazenado.

alter table app_private.public_rate_limit_rules drop constraint public_rate_limit_rules_scope_check;
alter table app_private.public_rate_limit_rules add constraint public_rate_limit_rules_scope_check
  check (scope in ('origin', 'installation', 'photos_origin', 'logo_origin'));

alter table app_private.public_rate_limits drop constraint public_rate_limits_scope_key_check;
alter table app_private.public_rate_limits add constraint public_rate_limits_scope_key_check
  check (scope_key ~ '^(installation|(origin|photos|logo):[0-9a-f]{64})$');

insert into app_private.public_rate_limit_rules (scope, max_hits, window_seconds)
values ('photos_origin', 120, 600), ('logo_origin', 60, 600);

-- Retenção curta (janelas encerradas há mais de um dia) sem acoplar os fluxos: lote limitado, por
-- índice, e pulando linhas que outra sessão esteja removendo. Nenhum pedido espera pela limpeza de
-- outro escopo; o que sobrar sai na chamada seguinte.
create index public_rate_limits_window_start_idx on app_private.public_rate_limits (window_start);

create function app_private.public_rate_limits_expire() returns void
language sql set search_path = '' as $$
  delete from app_private.public_rate_limits l
  where l.ctid in (
    select x.ctid from app_private.public_rate_limits x
    where x.window_start < now() - interval '1 day'
    order by x.window_start
    limit 100
    for update skip locked
  );
$$;
alter function app_private.public_rate_limits_expire() owner to app_api_owner;
revoke all on function app_private.public_rate_limits_expire() from public, anon, authenticated, service_role;

-- O formulário passa a ler só as próprias regras: as novas não entram na contagem dele.
create or replace function public.portal_rate_hit(p_origin text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_key text;
  v_start timestamptz;
  v_hits integer;
  v_allowed boolean := true;
begin
  perform app_private.require_service_role();
  for r in select * from app_private.public_rate_limit_rules
           where scope in ('origin', 'installation') order by scope loop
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
  perform app_private.public_rate_limits_expire();
  return v_allowed;
end;
$$;

-- Cota por endereço de um recurso público ('photos' ou 'logo'); sem regra, o pedido é recusado.
create function public.portal_asset_rate_hit(p_kind text, p_origin text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  r app_private.public_rate_limit_rules;
  v_start timestamptz;
  v_hits integer;
begin
  perform app_private.require_service_role();
  if p_kind is null or p_kind not in ('photos', 'logo') then
    raise exception 'invalid_request' using errcode = '22023';
  end if;
  select * into r from app_private.public_rate_limit_rules where scope = p_kind || '_origin';
  if not found then
    return false;
  end if;
  v_start := to_timestamp(floor(extract(epoch from now()) / r.window_seconds) * r.window_seconds);
  insert into app_private.public_rate_limits as l (scope_key, window_start, hits)
  values (p_kind || ':' || app_private.origin_hash(left(coalesce(p_origin, ''), 100)), v_start, 1)
  on conflict (scope_key, window_start) do update set hits = l.hits + 1
  returning l.hits into v_hits;
  perform app_private.public_rate_limits_expire();
  return v_hits <= r.max_hits;
end;
$$;

alter function public.portal_rate_hit(text) owner to app_api_owner;
alter function public.portal_asset_rate_hit(text, text) owner to app_api_owner;
revoke all on function public.portal_rate_hit(text) from public, anon, authenticated, service_role;
revoke all on function public.portal_asset_rate_hit(text, text) from public, anon, authenticated, service_role;
grant execute on function public.portal_rate_hit(text), public.portal_asset_rate_hit(text, text) to service_role;
