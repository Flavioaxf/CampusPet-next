-- E7 (T12): listas do Financeiro e da Auditoria em volume.
-- Medição no isolado (docs/16, Partes 10 e 11): o total por `count(*) over ()` obrigava a montar todas as
-- linhas do filtro, com junções e colunas calculadas, antes do `limit`/`offset`. A contagem sozinha
-- e a página sozinha custam uma fração disso. Assinatura, retorno, autorização, filtros, total e
-- ordem permanecem os mesmos; muda só a forma de montar a página. Grants preservados (create or replace).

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
  -- da página. As junções internas não mudam o total: categoria, autor e confirmador são chaves
  -- estrangeiras obrigatórias, e há no máximo um estorno por lançamento (unique entry_id).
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
    join app_private.financial_categories c on c.id = e.category_id
    join app_private.profiles au on au.id = e.created_by
    join app_private.profiles cf on cf.id = e.confirmed_by
    left join app_private.animals a on a.id = e.animal_id
    left join app_private.financial_reversals r on r.entry_id = e.id
    left join app_private.profiles rb on rb.id = r.created_by
    order by e.effective_on desc, e.confirmed_at desc, e.id;
end;
$$;

create or replace function public.audit_list(p_from timestamp with time zone DEFAULT NULL::timestamp with time zone, p_to timestamp with time zone DEFAULT NULL::timestamp with time zone, p_actor_id uuid DEFAULT NULL::uuid, p_entity_type text DEFAULT NULL::text, p_entity_id uuid DEFAULT NULL::uuid, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
 RETURNS TABLE(id uuid, occurred_at timestamp with time zone, actor_id uuid, actor_name text, action text, entity_type text, entity_id uuid, outcome text, changes jsonb, reason text, total_count bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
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
  -- T12: a página é escolhida só na tabela base (mesmo filtro e mesma ordem de antes) e o total é
  -- contado à parte, com o mesmo filtro. As junções externas não mudam o total: perfil e histórico
  -- são buscados pela chave primária, no máximo uma linha cada.
  return query
    with page as (
      select e.id
      from app_private.audit_events e
      where (p_from is null or e.occurred_at >= p_from)
        and (p_to is null or e.occurred_at < p_to)
        and (p_actor_id is null or e.actor_id = p_actor_id)
        and (p_entity_type is null or e.entity_type = p_entity_type)
        and (p_entity_id is null or e.entity_id = p_entity_id)
      order by e.occurred_at desc, e.id
      limit p_limit offset p_offset
    )
    select e.id, e.occurred_at, e.actor_id, p.display_name, e.action, e.entity_type, e.entity_id,
           e.outcome, e.changes, coalesce(e.reason, h.reason),
           (select count(*) from app_private.audit_events t
             where (p_from is null or t.occurred_at >= p_from)
               and (p_to is null or t.occurred_at < p_to)
               and (p_actor_id is null or t.actor_id = p_actor_id)
               and (p_entity_type is null or t.entity_type = p_entity_type)
               and (p_entity_id is null or t.entity_id = p_entity_id))
    from page pg
    join app_private.audit_events e on e.id = pg.id
    left join app_private.profiles p on p.id = e.actor_id
    -- Só eventos de ativação de membro referenciam este histórico, e só a entrada do mesmo membro.
    left join app_private.profile_status_history h
      on e.entity_type = 'profile'
     and e.action in ('team.member_deactivated', 'team.member_reactivated')
     and jsonb_typeof(e.changes -> 'history_id') = 'string'
     and h.id::text = e.changes ->> 'history_id'
     and h.profile_id = e.entity_id
    order by e.occurred_at desc, e.id;
end;
$$;
