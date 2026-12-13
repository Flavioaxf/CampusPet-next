-- E7 (B-34): doação monetária sem categoria. Decisão do responsável em 13/12/2026 (registro de
-- continuidade, B-34; 02 RF-10; 03 RN-10; 04). Dinheiro doado é recurso geral da instituição; a
-- finalidade ou a origem, quando houver, fica na descrição. Categorias ficam em dois grupos:
-- 'donation' (doação material) e 'expense' (despesa); os valores do domínio não mudam.
--
-- Lançamentos oficiais são imutáveis (RN-11): doações monetárias confirmadas antes desta migração
-- conservam a categoria. Por isso a proibição de categoria em doação monetária é uma restrição
-- NOT VALID: vale para toda linha nova, sem reescrever o histórico. A obrigatoriedade nos demais
-- tipos é validada em todas as linhas.
--
-- Funções recriadas com CREATE OR REPLACE (mantêm assinatura, retorno, dono e grants; reaplicados
-- no fim por segurança): validação do payload, precondições, lista de lançamentos e relatório por
-- categoria. A efetivação (apply_financial_entry) já grava a categoria do payload, que agora pode
-- ser nula, e não muda.

-- 1. Estrutura ----------------------------------------------------------------------------------
alter table app_private.financial_entries alter column category_id drop not null;

-- Doação material e despesa continuam com categoria obrigatória (validada em todas as linhas).
alter table app_private.financial_entries
  add constraint financial_entries_category_required
  check (kind = 'monetary_donation' or category_id is not null);

-- Nova doação monetária não aceita categoria; as anteriores à B-34 ficam como foram confirmadas.
alter table app_private.financial_entries
  add constraint financial_entries_monetary_without_category
  check (kind <> 'monetary_donation' or category_id is null) not valid;

-- Tipo da categoria compatível com o lançamento, inclusive em DML administrativo: doação material
-- usa o grupo 'donation'; despesa, o grupo 'expense'; doação monetária, nenhum.
create or replace function app_private.financial_entries_check_category() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_kind text;
begin
  if new.category_id is null then
    return new;
  end if;
  select c.kind into v_kind from app_private.financial_categories c where c.id = new.category_id;
  if v_kind is distinct from (case new.kind when 'expense' then 'expense'
                                              when 'material_donation' then 'donation' end) then
    raise exception 'invalid_category' using errcode = '23514';
  end if;
  return new;
end;
$$;

-- 2. Payload de lançamento (RN-10) ----------------------------------------------------------------
create or replace function app_private.validate_financial_payload(p jsonb) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_kind text;
  v_category uuid;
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
  -- B-34: doação monetária não tem categoria; doação material e despesa exigem categoria.
  v_category := app_private.json_uuid(p, 'category_id', 'invalid_category');
  if (v_kind = 'monetary_donation') <> (v_category is null) then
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
    'category_id', v_category::text,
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

-- 3. Precondições atuais (na submissão e de novo na decisão, RN-11) ------------------------------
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
  -- B-34: doação monetária sem categoria. Uma pendência enviada antes da B-34 com categoria é
  -- recusada aqui, na decisão (RN-11 revalida a categoria); o gestor a rejeita e o autor reenvia.
  if p_payload ->> 'kind' = 'monetary_donation' then
    if p_payload ->> 'category_id' is not null then
      raise exception 'invalid_category' using errcode = '22023';
    end if;
  else
    if p_lock then
      select c.* into v_category from app_private.financial_categories c
      where c.id = (p_payload ->> 'category_id')::uuid for share;
    else
      select c.* into v_category from app_private.financial_categories c
      where c.id = (p_payload ->> 'category_id')::uuid;
    end if;
    -- Doação material usa categoria do grupo 'donation' (doação material); despesa, do grupo 'expense'.
    if not found or v_category.kind <> (case when p_payload ->> 'kind' = 'expense' then 'expense' else 'donation' end) then
      raise exception 'invalid_category' using errcode = '22023';
    end if;
    if not v_category.active then
      raise exception 'category_inactive' using errcode = 'PT409';
    end if;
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

-- 4. Lista de lançamentos ---------------------------------------------------------------------------
create or replace function public.finance_entry_list(p_from date DEFAULT NULL::date, p_to date DEFAULT NULL::date, p_kind text DEFAULT NULL::text, p_animal_id uuid DEFAULT NULL::uuid, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
 RETURNS TABLE(id uuid, kind text, category_name text, animal_id uuid, animal_name text, effective_on date, description text, amount text, method text, material_quantity text, material_unit text, estimated_value text, donor_name text, confirmed_at timestamp with time zone, created_by_name text, confirmed_by_name text, from_approval boolean, attachment_count integer, reversal_id uuid, reversed_on date, reversal_reason text, reversed_by_name text, total_count bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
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
  -- T12: a página é escolhida só na tabela base (mesmo filtro e mesma ordem de antes) e o total é
  -- contado à parte, com o mesmo filtro. Junções e colunas calculadas são montadas só para as linhas
  -- da página. As junções internas não mudam o total: autor e confirmador são chaves estrangeiras
  -- obrigatórias, e há no máximo um estorno por lançamento (unique entry_id). B-34: a categoria é
  -- junção externa, porque a doação monetária não tem categoria; com junção interna ela sumiria.
  return query
    with page as (
      select e.id
      from app_private.financial_entries e
      where (v_full or e.created_by = v_actor.id)
        and (p_from is null or e.effective_on >= p_from)
        and (p_to is null or e.effective_on <= p_to)
        and (p_kind is null or e.kind = p_kind)
        and (p_animal_id is null or e.animal_id = p_animal_id)
      order by e.effective_on desc, e.confirmed_at desc, e.id
      limit p_limit offset p_offset
    )
    select e.id, e.kind, c.name, e.animal_id, a.name, e.effective_on, e.description,
           app_private.money_text(e.amount), e.method, e.material_quantity::text, e.material_unit,
           app_private.money_text(e.estimated_value),
           case when v_full then e.donor_name end,
           e.confirmed_at, au.display_name, cf.display_name, e.source_approval_id is not null,
           (select count(*)::integer from app_private.financial_attachments f where f.entry_id = e.id),
           r.id, r.effective_on, r.reason, rb.display_name,
           (select count(*) from app_private.financial_entries t
             where (v_full or t.created_by = v_actor.id)
               and (p_from is null or t.effective_on >= p_from)
               and (p_to is null or t.effective_on <= p_to)
               and (p_kind is null or t.kind = p_kind)
               and (p_animal_id is null or t.animal_id = p_animal_id))
    from page pg
    join app_private.financial_entries e on e.id = pg.id
    left join app_private.financial_categories c on c.id = e.category_id
    join app_private.profiles au on au.id = e.created_by
    join app_private.profiles cf on cf.id = e.confirmed_by
    left join app_private.animals a on a.id = e.animal_id
    left join app_private.financial_reversals r on r.entry_id = e.id
    left join app_private.profiles rb on rb.id = r.created_by
    order by e.effective_on desc, e.confirmed_at desc, e.id;
end;
$$;

-- 5. Receitas e despesas por categoria no período ---------------------------------------------------
create or replace function public.report_finance_categories(p_from date, p_to date, p_kind text default null)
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
    -- B-34: todas as doações monetárias, inclusive as confirmadas antes da B-34 com categoria, formam
    -- uma única linha (categoria nula), para que os períodos sejam comparáveis.
    select f.kind, c.id, c.name,
           count(*) filter (where f.gross > 0)::integer,
           app_private.money_text(sum(f.gross)),
           app_private.money_text(sum(f.reversed)),
           app_private.money_text(sum(f.gross) - sum(f.reversed))
    from app_private.report_money_facts(p_from, p_to) f
    left join app_private.financial_categories c
      on f.kind <> 'monetary_donation' and c.id = f.category_id
    where p_kind is null or f.kind = p_kind
    group by f.kind, c.id, c.name
    order by case f.kind when 'monetary_donation' then 0 else 1 end, lower(c.name), c.id;
  get diagnostics v_rows = row_count;
  perform app_private.report_check_rows(v_rows);
end;
$$;

-- 6. Dono e privilégios (reaplicados; CREATE OR REPLACE já os preserva) -------------------------
do $$
declare
  f text;
begin
  foreach f in array array[
    'app_private.financial_entries_check_category()',
    'app_private.validate_financial_payload(jsonb)',
    'app_private.check_financial_preconditions(jsonb, uuid, uuid, boolean)',
    'public.finance_entry_list(date, date, text, uuid, integer, integer)',
    'public.report_finance_categories(date, date, text)'
  ] loop
    execute format('alter function %s owner to app_api_owner', f);
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f);
  end loop;
end;
$$;
grant execute on function public.finance_entry_list(date, date, text, uuid, integer, integer) to authenticated;
grant execute on function public.report_finance_categories(date, date, text) to authenticated;
