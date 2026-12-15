-- E6 (B-16): a lista da central de pendências passa a trazer tipo, valor e categoria dos
-- lançamentos financeiros propostos, para o gestor decidir sem abrir cada detalhe.
--
-- Visibilidade: o filtro de linhas é o mesmo de antes (gestor vê todas; voluntário só as próprias),
-- e esses campos já aparecem no detalhe (approval_get) para as mesmas pessoas, em qualquer situação.
-- Nada além disso é exposto: doador, descrição e animal continuam só no detalhe.
-- Valores em texto decimal, como no restante do financeiro, para não perder precisão no JSON.
-- O tipo de retorno muda, por isso a função é recriada, com o mesmo dono e as mesmas permissões.

drop function public.approval_list(text, text, uuid, integer, integer);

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
  entry_kind text,
  entry_amount text,
  entry_estimated_value text,
  entry_category_name text,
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
           case when fin then ap.payload ->> 'kind' end,
           case when fin then ap.payload ->> 'amount' end,
           case when fin then ap.payload ->> 'estimated_value' end,
           case when fin then c.name end,
           count(*) over ()
    from app_private.approvals ap
    cross join lateral (select ap.operation_type = 'financial_entry' as fin) f
    left join app_private.animals a on a.id = ap.animal_id
    left join app_private.financial_categories c
      on f.fin and c.id = (ap.payload ->> 'category_id')::uuid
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

alter function public.approval_list(text, text, uuid, integer, integer) owner to app_api_owner;
revoke all on function public.approval_list(text, text, uuid, integer, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.approval_list(text, text, uuid, integer, integer) to authenticated;
