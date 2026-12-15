import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef } from 'react';
import { AppError, toAppError } from '@/lib/errors';
import { intentKeyFor, settleIntentKey } from '@/lib/intent-keys';
import { supabase } from '@/lib/supabase';
import type { Database, Json } from '@/types/database';

type Fn = Database['public']['Functions'];
export type ApprovalRow = Fn['approval_list']['Returns'][number];
export type ApprovalDetail = Fn['approval_get']['Returns'][number];
export type PublicationState = Fn['publication_get']['Returns'][number];
export type AdoptionRequestRow = Fn['adoption_request_list']['Returns'][number];
export type AdoptionRow = Fn['adoption_list']['Returns'][number];

export type OperationType = 'death' | 'adoption' | 'publication' | 'financial_entry';

export const PAGE_SIZE = 20;

const keys = {
  approvals: ['approvals'] as const,
  approvalList: (f: object) => ['approvals', 'list', f] as const,
  approval: (id: string) => ['approvals', 'detail', id] as const,
  publication: (animalId: string) => ['publication', animalId] as const,
  requests: (f: object) => ['adoption-requests', f] as const,
  adoptions: (f: object) => ['adoptions', f] as const,
};

/**
 * Chave de idempotência por intenção (04 §4.1): a mesma chave é reutilizada enquanto o conteúdo
 * enviado não muda (reenvio após falha de rede não duplica); conteúdo diferente gera nova chave.
 * A chave fica no repositório comum da aba (src/lib/intent-keys.ts), não no componente: fechar o
 * diálogo e voltar com o mesmo conteúdo reutiliza a chave do envio incerto (B-18).
 * `reset` após a resposta para que uma nova intenção idêntica não seja confundida com reenvio.
 * `scope` separa operações e alvos (ex.: `death:direct:<animal>`).
 */
export function useIntentKey(scope: string) {
  const last = useRef<unknown>(undefined);
  const keyFor = useCallback(
    (payload: unknown) => {
      last.current = payload;
      return intentKeyFor(scope, payload);
    },
    [scope],
  );
  const reset = useCallback(() => {
    settleIntentKey(scope, last.current);
    last.current = undefined;
  }, [scope]);
  /** A intenção anterior já tem resultado conhecido (encerrado): o mesmo conteúdo ganha chave nova. */
  const renew = useCallback(() => {
    settleIntentKey(scope, last.current);
    return intentKeyFor(scope, last.current);
  }, [scope]);
  return { keyFor, reset, renew };
}

/** Tudo o que uma decisão pode mudar: animais, publicação, interesses, adoções e pendências. */
function invalidateDomain(queryClient: ReturnType<typeof useQueryClient>) {
  return Promise.all(
    ['approvals', 'animals', 'publication', 'adoption-requests', 'adoptions', 'finance'].map((k) =>
      queryClient.invalidateQueries({ queryKey: [k] }),
    ),
  );
}

/**
 * Volta para a página anterior quando a página atual fica vazia depois de uma atualização (por
 * exemplo, ao encerrar o último item dela), mantendo a navegação disponível.
 */
export function useClampPage(
  page: number,
  setPage: (page: number) => void,
  result: { data?: { rows: unknown[] }; isPlaceholderData: boolean },
) {
  const empty = result.data !== undefined && !result.isPlaceholderData && result.data.rows.length === 0;
  useEffect(() => {
    if (empty && page > 0) setPage(page - 1);
  }, [empty, page, setPage]);
}

// ---- Central de pendências -------------------------------------------------------------------

export type ApprovalFilters = { status: string; operationType: string; animalId?: string; page: number };

export function useApprovals(filters: ApprovalFilters) {
  return useQuery({
    queryKey: keys.approvalList(filters),
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .rpc('approval_list', {
          p_status: filters.status || undefined,
          p_operation_type: filters.operationType || undefined,
          p_animal_id: filters.animalId,
          p_limit: PAGE_SIZE,
          p_offset: filters.page * PAGE_SIZE,
        })
        .abortSignal(signal);
      if (error) throw toAppError(error);
      return { rows: data ?? [], total: Number(data?.[0]?.total_count ?? 0) };
    },
  });
}

export function useApproval(id: string | null) {
  return useQuery({
    queryKey: keys.approval(id ?? ''),
    enabled: id !== null,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase.rpc('approval_get', { p_approval_id: id! }).abortSignal(signal);
      if (error) throw toAppError(error);
      const row = data?.[0];
      if (!row) throw new AppError('approval_not_found');
      return row;
    },
  });
}

export function useSubmitApproval() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (v: {
      type: OperationType;
      animalId: string;
      payload: Record<string, unknown>;
      key: string;
      /** Versão observada ao preencher: snapshot de publicação ou solicitação vinculada. */
      expectedVersion?: number | null;
      /** Encerra a intenção atual e devolve uma chave nova para o mesmo conteúdo (`useIntentKey().renew`). */
      renewKey: () => string;
    }) => {
      // As chamadas deste envio usam a credencial da sessão que o iniciou: se a conta mudar enquanto
      // uma resposta está em trânsito, o conteúdo não é gravado sob a autoria de outra pessoa.
      const { data: started } = await supabase.auth.getSession();
      const origin = started.session;
      if (!origin) throw new AppError('not_authenticated');
      const bearer = `Bearer ${origin.access_token}`;
      const send = async (key: string) => {
        const { data, error } = await supabase
          .rpc('approval_submit_intent', {
            p_operation_type: v.type,
            p_animal_id: v.animalId,
            p_payload: v.payload as Json,
            p_request_key: key,
            p_expected_version: (v.expectedVersion ?? undefined) as number,
          })
          .setHeader('Authorization', bearer);
        if (error) throw toAppError(error);
        const row = data?.[0];
        if (!row) throw toAppError({ message: 'approval_submit_intent sem resposta' });
        return row;
      };
      const first = await send(v.key);
      // Uma chave de envio incerto devolve a proposta original. Se a RPC a encontrou já encerrada
      // (cancelada, rejeitada ou aprovada), este envio explícito é uma intenção nova: chave nova (B-18).
      // A distinção vem atômica do servidor; uma proposta criada agora nunca é reenviada.
      if (!first.replayed || first.status === 'pending') return first.approval_id;
      // Conta trocada durante a primeira resposta: nenhum envio novo; a troca já descartou as chaves.
      const { data: now } = await supabase.auth.getSession();
      if (now.session?.user.id !== origin.user.id) throw new AppError('not_authenticated');
      return (await send(v.renewKey())).approval_id;
    },
    onSettled: () => invalidateDomain(queryClient),
  });
}

export function useDecideApproval() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (v: { id: string; approve: boolean; reason?: string }) => {
      const { data, error } = await supabase.rpc('approval_decide', {
        p_approval_id: v.id,
        p_approve: v.approve,
        p_reason: v.reason || undefined,
      });
      if (error) throw toAppError(error);
      return data;
    },
    onSettled: () => invalidateDomain(queryClient),
  });
}

export function useCancelApproval() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (v: { id: string; reason: string }) => {
      const { error } = await supabase.rpc('approval_cancel', { p_approval_id: v.id, p_reason: v.reason });
      if (error) throw toAppError(error);
    },
    onSettled: () => invalidateDomain(queryClient),
  });
}

// ---- Comandos diretos do gestor ---------------------------------------------------------------

export function useConfirmDeath(animalId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (v: { payload: Record<string, unknown>; key: string }) => {
      const { data, error } = await supabase.rpc('animal_confirm_death', {
        p_animal_id: animalId,
        p_payload: v.payload as Json,
        p_request_key: v.key,
      });
      if (error) throw toAppError(error);
      return data;
    },
    onSettled: () => invalidateDomain(queryClient),
  });
}

export function useConfirmAdoption(animalId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (v: { payload: Record<string, unknown>; requestVersion: number | null; key: string }) => {
      const { data, error } = await supabase.rpc('adoption_confirm', {
        p_animal_id: animalId,
        p_payload: v.payload as Json,
        p_request_version: v.requestVersion as number,
        p_request_key: v.key,
      });
      if (error) throw toAppError(error);
      return data;
    },
    onSettled: () => invalidateDomain(queryClient),
  });
}

export function useSetPublication(animalId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (v: { payload: Record<string, unknown>; version: number; key: string }) => {
      const { data, error } = await supabase.rpc('publication_set', {
        p_animal_id: animalId,
        p_payload: v.payload as Json,
        p_expected_version: v.version,
        p_request_key: v.key,
      });
      if (error) throw toAppError(error);
      return data;
    },
    onSettled: () => invalidateDomain(queryClient),
  });
}

export function useLiftSuspension(animalId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (v: { version: number; reason: string }) => {
      const { data, error } = await supabase.rpc('animal_lift_suspension', {
        p_animal_id: animalId,
        p_expected_version: v.version,
        p_reason: v.reason,
      });
      if (error) throw toAppError(error);
      return data;
    },
    onSettled: () => invalidateDomain(queryClient),
  });
}

// ---- Publicação, interesses e adoções ---------------------------------------------------------

export function usePublication(animalId: string) {
  return useQuery({
    queryKey: keys.publication(animalId),
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase.rpc('publication_get', { p_animal_id: animalId }).abortSignal(signal);
      if (error) throw toAppError(error);
      const row = data?.[0];
      if (!row) throw new AppError('animal_not_found');
      return row;
    },
  });
}

export type RequestFilters = { status: string; animalId?: string; page: number };

export function useAdoptionRequests(filters: RequestFilters) {
  return useQuery({
    queryKey: keys.requests(filters),
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .rpc('adoption_request_list', {
          p_status: filters.status || undefined,
          p_animal_id: filters.animalId,
          p_limit: PAGE_SIZE,
          p_offset: filters.page * PAGE_SIZE,
        })
        .abortSignal(signal);
      if (error) throw toAppError(error);
      return { rows: data ?? [], total: Number(data?.[0]?.total_count ?? 0) };
    },
  });
}

/**
 * Localiza um pedido aprovado do animal pelo id, percorrendo todas as páginas (não só a primeira).
 * Devolve `null` se o pedido não estiver (mais) aprovado. Usado quando a ficha é aberta a partir de
 * "Registrar adoção com esta pessoa" em outra tela, que só leva o id (sem dados pessoais no histórico).
 */
export function useApprovedRequest(animalId: string, requestId: string | undefined) {
  return useQuery({
    queryKey: ['adoption-requests', 'approved-one', animalId, requestId],
    enabled: Boolean(requestId),
    // Resolvido uma vez ao abrir o formulário; o servidor confere a versão do pedido ao gravar.
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => {
      for (let page = 0; ; page++) {
        const { data, error } = await supabase
          .rpc('adoption_request_list', {
            p_status: 'approved',
            p_animal_id: animalId,
            p_limit: PAGE_SIZE,
            p_offset: page * PAGE_SIZE,
          })
          .abortSignal(signal);
        if (error) throw toAppError(error);
        const rows = data ?? [];
        const found = rows.find((r) => r.id === requestId);
        if (found) return found;
        const total = Number(rows[0]?.total_count ?? 0);
        if (rows.length === 0 || (page + 1) * PAGE_SIZE >= total) return null;
      }
    },
  });
}

export function useTransitionRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (v: { id: string; version: number; status: string; reason?: string }) => {
      const { data, error } = await supabase.rpc('adoption_request_transition', {
        p_request_id: v.id,
        p_expected_version: v.version,
        p_status: v.status,
        p_reason: v.reason || undefined,
      });
      if (error) throw toAppError(error);
      return data;
    },
    onSettled: () => invalidateDomain(queryClient),
  });
}

export function useAdoptions(filters: { animalId?: string; page: number }) {
  return useQuery({
    queryKey: keys.adoptions(filters),
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .rpc('adoption_list', {
          p_animal_id: filters.animalId,
          p_limit: PAGE_SIZE,
          p_offset: filters.page * PAGE_SIZE,
        })
        .abortSignal(signal);
      if (error) throw toAppError(error);
      return { rows: data ?? [], total: Number(data?.[0]?.total_count ?? 0) };
    },
  });
}
