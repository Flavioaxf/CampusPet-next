-- E6 — Relatórios internos (RF-15; RN-12, RN-16; 04 §6; 06 §2).
-- Consultas exclusivas do gestor, calculadas na origem. A exportação CSV é montada no navegador
-- com as mesmas linhas devolvidas aqui, de modo que tela e arquivo usam os mesmos filtros.
--   * Animais: situação atual por espécie; arquivados só quando pedidos, em coluna própria.
--   * Adoções: efetivadas no período (data de efeito), com a situação atual de cada uma.
--   * Financeiro: mesmas definições de `finance_summary` — lançamentos e estornos entram pela
--     própria data de efeito; só valores monetários confirmados; materiais à parte.
--   * Sem dados pessoais: nomes e contatos de adotantes e doadores não são devolvidos.

-- Período comum aos relatórios: obrigatório, ordenado e de no máximo cinco anos.
create function app_private.report_period(p_from date, p_to date) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 1830 then
    raise exception 'invalid_period' using errcode = '22023';
  end if;
end;
$$;

-- Limite de linhas de cada relatório: acima dele, o gestor precisa reduzir o período ou filtrar.
-- Igual ao `max_rows` da API (supabase/config.jsonc): a API corta respostas maiores sem avisar, o
-- que daria tabela, totais e CSV incompletos. Por isso cada relatório confere a quantidade de
-- linhas que gerou e recusa a consulta inteira quando passa do limite.
create function app_private.report_row_limit() returns integer
language sql immutable set search_path = '' as $$ select 1000 $$;

-- Chamada logo após `return query`: a exceção descarta todo o resultado da função.
create function app_private.report_check_rows(p_rows bigint) returns void
language plpgsql immutable set search_path = '' as $$
begin
  if p_rows > app_private.report_row_limit() then
    raise exception 'report_too_large' using errcode = '22023';
  end if;
end;
$$;

-- 1. Animais por situação e espécie (situação atual) ---------------------------------------------
create function public.report_animals(p_species text default null, p_include_archived boolean default false)
returns table (
  species text,
  in_care integer,
  available integer,
  adopted integer,
  deceased integer,
  archived integer,
  total integer
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_actor app_private.profiles := app_private.require_actor(array['manager']);
  v_rows bigint;
  v_archived boolean := coalesce(p_include_archived, false);
begin
  if p_species is not null then
    perform app_private.check_domain(p_species, array['dog', 'cat', 'other', 'unknown'], 'invalid_species');
  end if;
  return query
    with base as (
      select a.species as sp, a.care_status, a.adoption_available, a.archived_at is not null as is_archived
      from app_private.animals a
      where (p_species is null or a.species = p_species) and (v_archived or a.archived_at is null)
    )
    select b.sp,
           count(*) filter (where not b.is_archived and b.care_status = 'in_care')::integer,
           count(*) filter (where not b.is_archived and b.adoption_available)::integer,
           count(*) filter (where not b.is_archived and b.care_status = 'adopted')::integer,
           count(*) filter (where not b.is_archived and b.care_status = 'deceased')::integer,
           count(*) filter (where b.is_archived)::integer,
           count(*)::integer
    from base b
    group by b.sp
    order by array_position(array['dog', 'cat', 'other', 'unknown'], b.sp);
  get diagnostics v_rows = row_count;
  perform app_private.report_check_rows(v_rows);
end;
$$;

-- 2. Adoções efetivadas no período --------------------------------------------------------------
create function public.report_adoptions(
  p_from date,
  p_to date,
  p_species text default null,
  p_status text default null
)
returns table (
  adoption_id uuid,
  effective_on date,
  animal_id uuid,
  animal_name text,
  species text,
  status text,
  closed_on date,
  origin text
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_actor app_private.profiles := app_private.require_actor(array['manager']);
  v_rows bigint;
begin
  perform app_private.report_period(p_from, p_to);
  if p_species is not null then
    perform app_private.check_domain(p_species, array['dog', 'cat', 'other', 'unknown'], 'invalid_species');
  end if;
  if p_status is not null then
    perform app_private.check_domain(p_status, array['active', 'returned', 'corrected'], 'invalid_status');
  end if;
  return query
    select d.id, d.effective_on, a.id, a.name, a.species, d.status, d.closed_on,
           case when d.request_id is null then 'direct' else 'request' end
    from app_private.adoptions d
    join app_private.animals a on a.id = d.animal_id
    where d.effective_on between p_from and p_to
      and (p_species is null or a.species = p_species)
      and (p_status is null or d.status = p_status)
    order by d.effective_on, lower(a.name), d.id;
  get diagnostics v_rows = row_count;
  perform app_private.report_check_rows(v_rows);
end;
$$;

-- Fatos monetários com data de efeito: lançamento (+) e estorno (−), como em `finance_summary`.
create function app_private.report_money_facts(p_from date, p_to date)
returns table (entry_id uuid, kind text, category_id uuid, animal_id uuid, gross numeric, reversed numeric)
language sql stable set search_path = '' as $$
  select e.id, e.kind, e.category_id, e.animal_id, e.amount, 0::numeric
  from app_private.financial_entries e
  where e.kind in ('monetary_donation', 'expense') and e.effective_on between p_from and p_to
  union all
  select e.id, e.kind, e.category_id, e.animal_id, 0::numeric, e.amount
  from app_private.financial_reversals r
  join app_private.financial_entries e on e.id = r.entry_id
  where e.kind in ('monetary_donation', 'expense') and r.effective_on between p_from and p_to
$$;

-- 3. Receitas e despesas por categoria no período ------------------------------------------------
create function public.report_finance_categories(p_from date, p_to date, p_kind text default null)
returns table (
  kind text,
  category_id uuid,
  category_name text,
  entries integer,
  gross text,
  reversed text,
  net text
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_actor app_private.profiles := app_private.require_actor(array['manager']);
  v_rows bigint;
begin
  perform app_private.report_period(p_from, p_to);
  if p_kind is not null then
    perform app_private.check_domain(p_kind, array['monetary_donation', 'expense'], 'invalid_kind');
  end if;
  return query
    select f.kind, c.id, c.name,
           count(*) filter (where f.gross > 0)::integer,
           app_private.money_text(sum(f.gross)),
           app_private.money_text(sum(f.reversed)),
           app_private.money_text(sum(f.gross) - sum(f.reversed))
    from app_private.report_money_facts(p_from, p_to) f
    join app_private.financial_categories c on c.id = f.category_id
    where p_kind is null or f.kind = p_kind
    group by f.kind, c.id, c.name
    order by case f.kind when 'monetary_donation' then 0 else 1 end, lower(c.name), c.id;
  get diagnostics v_rows = row_count;
  perform app_private.report_check_rows(v_rows);
end;
$$;

-- 4. Despesas por animal no período (despesas gerais em linha própria, sem rateio — RN-12) -------
create function public.report_animal_expenses(p_from date, p_to date, p_species text default null)
returns table (
  animal_id uuid,
  animal_name text,
  species text,
  entries integer,
  gross text,
  reversed text,
  net text
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_actor app_private.profiles := app_private.require_actor(array['manager']);
  v_rows bigint;
begin
  perform app_private.report_period(p_from, p_to);
  if p_species is not null then
    perform app_private.check_domain(p_species, array['dog', 'cat', 'other', 'unknown'], 'invalid_species');
  end if;
  return query
    select a.id, a.name, a.species,
           count(*) filter (where f.gross > 0)::integer,
           app_private.money_text(sum(f.gross)),
           app_private.money_text(sum(f.reversed)),
           app_private.money_text(sum(f.gross) - sum(f.reversed))
    from app_private.report_money_facts(p_from, p_to) f
    left join app_private.animals a on a.id = f.animal_id
    where f.kind = 'expense'
      -- Com filtro de espécie, só despesas vinculadas a animais dessa espécie.
      and (p_species is null or a.species = p_species)
    group by a.id, a.name, a.species
    -- Despesas gerais (sem animal) por último.
    order by a.id is null, lower(a.name), a.id;
  get diagnostics v_rows = row_count;
  perform app_private.report_check_rows(v_rows);
end;
$$;

-- 5. Doações materiais recebidas no período (fora do saldo) ---------------------------------------
create function public.report_material_donations(p_from date, p_to date)
returns table (
  entry_id uuid,
  effective_on date,
  category_name text,
  description text,
  quantity text,
  unit text,
  estimated_value text,
  reversed_on date
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_actor app_private.profiles := app_private.require_actor(array['manager']);
  v_rows bigint;
begin
  perform app_private.report_period(p_from, p_to);
  return query
    select e.id, e.effective_on, c.name, e.description,
           case when e.material_quantity is null then null else trim_scale(e.material_quantity)::text end,
           e.material_unit,
           case when e.estimated_value is null then null else app_private.money_text(e.estimated_value) end,
           r.effective_on
    from app_private.financial_entries e
    join app_private.financial_categories c on c.id = e.category_id
    left join app_private.financial_reversals r on r.entry_id = e.id
    where e.kind = 'material_donation' and e.effective_on between p_from and p_to
    order by e.effective_on, e.id;
  get diagnostics v_rows = row_count;
  perform app_private.report_check_rows(v_rows);
end;
$$;

-- Dono e privilégios ------------------------------------------------------------------------------
do $$
declare
  f regprocedure;
begin
  for f in
    select p.oid::regprocedure
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname = 'public' and p.proname in ('report_animals', 'report_adoptions',
             'report_finance_categories', 'report_animal_expenses', 'report_material_donations'))
       or (n.nspname = 'app_private' and p.proname in ('report_period', 'report_row_limit', 'report_check_rows',
             'report_money_facts'))
  loop
    execute format('alter function %s owner to app_api_owner', f);
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
  end loop;
end;
$$;

grant execute on function
  public.report_animals(text, boolean),
  public.report_adoptions(date, date, text, text),
  public.report_finance_categories(date, date, text),
  public.report_animal_expenses(date, date, text),
  public.report_material_donations(date, date)
to authenticated;
