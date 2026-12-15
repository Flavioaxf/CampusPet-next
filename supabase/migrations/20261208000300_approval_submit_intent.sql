-- E6 (B-18, revisão do Codex, ciclo 2): envio de proposta que informa, na mesma transação, se a chave
-- de idempotência criou uma proposta nova ou devolveu uma já registrada, e a situação dela nesse momento.
--
-- Motivo: depois de uma confirmação perdida, a proposta original pode ter sido encerrada (cancelada,
-- rejeitada ou aprovada). Um novo envio explícito do mesmo conteúdo, na mesma aba, deve então ser uma
-- intenção nova. Consultar a situação numa segunda chamada abria uma janela: uma decisão do gestor
-- entre as duas chamadas faria uma proposta recém-criada parecer reenvio de uma encerrada. Aqui a
-- resposta é atômica: a situação devolvida é lida sob trava, que nenhuma decisão concorrente altera
-- nesta transação, e `replayed` é verdadeiro sempre que a proposta devolvida não foi criada agora.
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
  v_status text;
begin
  if p_request_key is null then
    raise exception 'invalid_request_key' using errcode = '22023';
  end if;
  select ap.* into v_existing from app_private.approvals ap
  where ap.submitted_by = v_actor.id and ap.request_key = p_request_key;
  -- Mesmo caminho da RPC original nos dois casos: conteúdo diferente com a mesma chave é recusado lá.
  v_id := public.approval_submit(p_operation_type, p_animal_id, p_payload, p_request_key, p_expected_version);
  -- Situação lida sob trava compartilhada, depois de approval_submit (ordem animal → proposta, a mesma
  -- de approval_decide e approval_cancel): nenhuma decisão concorrente a altera até o fim desta transação.
  select ap.status::text into v_status from app_private.approvals ap where ap.id = v_id for share of ap;
  -- Uma proposta criada nesta chamada está sempre pendente. Encerrada, ela já existia, mesmo que a
  -- leitura inicial não a tenha visto (criação concorrente com a mesma chave, confirmada e encerrada
  -- antes de approval_submit reencontrá-la). Pendente e não vista antes: criada agora ou por um envio
  -- concorrente da mesma chave; nos dois casos o cliente trata como a proposta da intenção atual.
  return query select v_id, (v_existing.id is not null or v_status <> 'pending'), v_status;
end;
$$;

alter function public.approval_submit_intent(text, uuid, jsonb, uuid, bigint) owner to app_api_owner;
revoke all on function public.approval_submit_intent(text, uuid, jsonb, uuid, bigint)
  from public, anon, authenticated, service_role;
grant execute on function public.approval_submit_intent(text, uuid, jsonb, uuid, bigint) to authenticated;
