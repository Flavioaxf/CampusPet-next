-- E7 (B-27, T12): `adoption_list` ordenava só por data de efeito e instante de registro, sem desempate
-- único. Com empate exato nas duas chaves, a ordem dos empates podia mudar entre chamadas, e a página
-- seguinte repetia uma adoção e omitia outra (docs/16, P11.5). Correção autorizada pelo responsável em
-- 11/12/2026: o id entra como última chave, como nas demais listas paginadas. Assinatura, retorno,
-- autorização, campos ocultos ao voluntário, filtro e total permanecem os mesmos; grants preservados
-- (create or replace).

create or replace function public.adoption_list(p_animal_id uuid DEFAULT NULL::uuid, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
 RETURNS TABLE(id uuid, animal_id uuid, animal_name text, request_id uuid, from_request boolean, adopter_name text, adopter_contact text, effective_on date, status text, created_by_name text, confirmed_by_name text, source_approval_id uuid, created_at timestamp with time zone, total_count bigint)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  v_actor app_private.profiles := app_private.require_actor(array['manager', 'volunteer']);
  v_full boolean;
begin
  if p_limit is null or p_limit not between 1 and 200 or p_offset is null or p_offset < 0 then
    raise exception 'invalid_pagination' using errcode = '22023';
  end if;
  v_full := v_actor.role = 'manager';
  return query
    -- Voluntário: sem dados do adotante, sem o vínculo com a solicitação e sem a origem, que
    -- permitiriam correlacionar a adoção ao interessado e seus contatos (RN-15).
    select d.id, d.animal_id, a.name, case when v_full then d.request_id end,
           case when v_full then d.request_id is not null end,
           case when v_full then d.adopter_name end,
           case when v_full then d.adopter_contact end,
           d.effective_on, d.status, c.display_name, f.display_name, d.source_approval_id, d.created_at,
           count(*) over ()
    from app_private.adoptions d
    join app_private.animals a on a.id = d.animal_id
    join app_private.profiles c on c.id = d.created_by
    join app_private.profiles f on f.id = d.confirmed_by
    where p_animal_id is null or d.animal_id = p_animal_id
    -- B-27: desempate único pelo id, como nas demais listas paginadas.
    order by d.effective_on desc, d.created_at desc, d.id
    limit p_limit offset p_offset;
end;
$$;
