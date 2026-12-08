-- E6 (B-18, revisão do Codex, ciclo 2): envio de proposta que informa, na mesma transação, se a chave
-- de idempotência criou uma proposta nova ou devolveu uma já registrada, e a situação dela nesse momento.
--
-- Motivo: depois de uma confirmação perdida, a proposta original pode ter sido encerrada (cancelada,
-- rejeitada ou aprovada). Um novo envio explícito do mesmo conteúdo, na mesma aba, deve então ser uma
-- intenção nova. Consultar a situação numa segunda chamada abria uma janela: uma decisão do gestor
-- entre as duas chamadas faria uma proposta recém-criada parecer reenvio de uma encerrada. Aqui a
-- resposta é atômica: `replayed` só é verdadeiro quando a chave já existia antes desta chamada, e a
-- situação devolvida é a lida sob trava, que nenhuma decisão concorrente altera nesta transação.
--
-- A regra de negócio continua em `public.approval_submit` (validação, versão, compatibilidade de
-- pendências, suspensão e auditoria): esta função só lê a chave antes e chama a mesma RPC.

create function public.approval_submit_intent(
  p_operation_type text,
  p_animal_id uuid,
  p_payload jsonb,
  p_request_key uuid,
  p_expected_version bigint default null
) returns table (approval_id uuid, replayed boolean, status text)
language plpgsql security definer set search_path = '' as $$
declare
  v_actor app_private.profiles := app_private.require_actor(array['volunteer']);
  v_existing app_private.approvals;
  v_id uuid;
begin
  if p_request_key is null then
    raise exception 'invalid_request_key' using errcode = '22023';
  end if;
  -- A trava compartilhada impede que uma decisão concorrente mude a situação da proposta já
  -- registrada até o fim desta transação: a situação devolvida é a que vale para esta resposta.
  select ap.* into v_existing from app_private.approvals ap
  where ap.submitted_by = v_actor.id and ap.request_key = p_request_key
  for share of ap;
  -- Mesmo caminho da RPC original nos dois casos: conteúdo diferente com a mesma chave é recusado lá.
  v_id := public.approval_submit(p_operation_type, p_animal_id, p_payload, p_request_key, p_expected_version);
  if v_existing.id is not null then
    return query select v_id, true, v_existing.status::text;
  else
    return query select v_id, false, ap.status::text from app_private.approvals ap where ap.id = v_id;
  end if;
end;
$$;

alter function public.approval_submit_intent(text, uuid, jsonb, uuid, bigint) owner to app_api_owner;
revoke all on function public.approval_submit_intent(text, uuid, jsonb, uuid, bigint)
  from public, anon, authenticated, service_role;
grant execute on function public.approval_submit_intent(text, uuid, jsonb, uuid, bigint) to authenticated;
