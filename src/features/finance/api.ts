import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { AppError, toAppError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import type { Database, Json } from '@/types/database';
import type { CategoryKind, EntryKind } from './labels';

type Fn = Database['public']['Functions'];
export type EntryRow = Fn['finance_entry_list']['Returns'][number];
export type CategoryRow = Fn['finance_category_list']['Returns'][number];
export type Summary = Fn['finance_summary']['Returns'][number];
export type AttachmentRow = Fn['finance_attachment_list']['Returns'][number];

export const FINANCE_PAGE_SIZE = 20;

const keys = {
  categories: (f: object) => ['finance', 'categories', f] as const,
  entries: (f: object) => ['finance', 'entries', f] as const,
  summary: (f: object) => ['finance', 'summary', f] as const,
  animalCosts: (id: string) => ['finance', 'animal-costs', id] as const,
  attachments: (f: object) => ['finance', 'attachments', f] as const,
};

/** Um lançamento, estorno ou decisão muda listas, totais e a central de pendências. */
function invalidateFinance(queryClient: ReturnType<typeof useQueryClient>) {
  return Promise.all(['finance', 'approvals'].map((k) => queryClient.invalidateQueries({ queryKey: [k] })));
}

/** `kind` nulo: lançamento sem categoria (doação em dinheiro, B-34); nada é buscado. */
export function useCategories(kind?: CategoryKind | null, includeInactive = false) {
  return useQuery({
    enabled: kind !== null,
    queryKey: keys.categories({ kind: kind ?? undefined, includeInactive }),
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .rpc('finance_category_list', { p_kind: kind ?? undefined, p_include_inactive: includeInactive })
        .abortSignal(signal);
      if (error) throw toAppError(error);
      return data ?? [];
    },
  });
}

export function useCreateCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (v: { kind: CategoryKind; name: string }) => {
      const { data, error } = await supabase.rpc('finance_category_create', { p_kind: v.kind, p_name: v.name });
      if (error) throw toAppError(error);
      return data;
    },
    onSettled: () => invalidateFinance(queryClient),
  });
}

export function useUpdateCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (v: { id: string; name: string; active: boolean; version: number }) => {
      const { data, error } = await supabase.rpc('finance_category_update', {
        p_category_id: v.id,
        p_name: v.name,
        p_active: v.active,
        p_expected_version: v.version,
      });
      if (error) throw toAppError(error);
      return data;
    },
    onSettled: () => invalidateFinance(queryClient),
  });
}

export type EntryFilters = { from?: string; to?: string; kind?: EntryKind | ''; animalId?: string; page: number };

export function useEntries(filters: EntryFilters, enabled = true) {
  return useQuery({
    queryKey: keys.entries(filters),
    enabled,
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .rpc('finance_entry_list', {
          p_from: filters.from || undefined,
          p_to: filters.to || undefined,
          p_kind: filters.kind || undefined,
          p_animal_id: filters.animalId,
          p_limit: FINANCE_PAGE_SIZE,
          p_offset: filters.page * FINANCE_PAGE_SIZE,
        })
        .abortSignal(signal);
      if (error) throw toAppError(error);
      return { rows: data ?? [], total: Number(data?.[0]?.total_count ?? 0) };
    },
  });
}

export function useSummary(from: string, to: string, enabled: boolean) {
  return useQuery({
    queryKey: keys.summary({ from, to }),
    enabled: enabled && Boolean(from && to),
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase.rpc('finance_summary', { p_from: from, p_to: to }).abortSignal(signal);
      if (error) throw toAppError(error);
      const row = data?.[0];
      if (!row) throw new AppError('unexpected');
      return row;
    },
  });
}

export function useAnimalCosts(animalId: string) {
  return useQuery({
    queryKey: keys.animalCosts(animalId),
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase.rpc('finance_animal_costs', { p_animal_id: animalId }).abortSignal(signal);
      if (error) throw toAppError(error);
      const row = data?.[0];
      if (!row) throw new AppError('unexpected');
      return row;
    },
  });
}

/**
 * Resultado do envio de um lançamento: `confirmed` (gestor, efetivado), `pending` (proposta na
 * central) ou `approved` (a chave de um envio incerto reencontrou a proposta já aprovada).
 */
export type CreateEntryOutcome = 'confirmed' | 'pending' | 'approved';

/**
 * Lançamento: o gestor confirma direto; o voluntário envia proposta à central (mesma efetivação
 * no backend). A chave de intenção torna o reenvio idempotente.
 */
/** Sessão que iniciou um envio: as chamadas dele usam sempre esta credencial. */
export type OriginSession = { userId: string; bearer: string };

/** Captura a sessão no início do envio, antes de qualquer espera (comprovantes, RPC). */
export async function originSession(): Promise<OriginSession> {
  const { data } = await supabase.auth.getSession();
  const session = data.session;
  if (!session) throw new AppError('not_authenticated');
  return { userId: session.user.id, bearer: `Bearer ${session.access_token}` };
}

/** A conta da aba ainda é a que iniciou o envio; se mudou, nenhuma etapa seguinte é executada. */
async function assertSameAccount(origin: OriginSession) {
  const { data } = await supabase.auth.getSession();
  if (data.session?.user.id !== origin.userId) throw new AppError('not_authenticated');
}

export function useCreateEntry(isManager: boolean) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (v: {
      payload: Record<string, unknown>;
      key: string;
      /** Sessão capturada no início do envio, antes dos comprovantes. */
      origin: OriginSession;
      /** Chave nova para o mesmo conteúdo depois que `closed` reencontrou a proposta encerrada. */
      renewKey: (closed: string) => string;
    }): Promise<{ outcome: CreateEntryOutcome; key: string }> => {
      // Troca de conta durante a preparação ou o envio dos comprovantes: nada é enviado.
      await assertSameAccount(v.origin);
      if (isManager) {
        const { error } = await supabase
          .rpc('finance_entry_create', { p_payload: v.payload as Json, p_request_key: v.key })
          .setHeader('Authorization', v.origin.bearer);
        if (error) throw toAppError(error);
        return { outcome: 'confirmed', key: v.key };
      }
      // Mesmo padrão das propostas de óbito, adoção e publicação (B-18, B-24): as chamadas usam a
      // credencial da sessão que iniciou o envio, e a RPC informa na mesma transação se a chave
      // criou a proposta ou a reencontrou, com a situação lida sob trava.
      const send = async (key: string) => {
        const { data, error } = await supabase
          .rpc('approval_submit_intent', {
            p_operation_type: 'financial_entry',
            // Lançamento financeiro não ocupa a vaga de pendência do animal (o animal vai no conteúdo).
            p_animal_id: null as unknown as string,
            p_payload: v.payload as Json,
            p_request_key: key,
          })
          .setHeader('Authorization', v.origin.bearer);
        if (error) throw toAppError(error);
        const row = data?.[0];
        if (!row) throw toAppError({ message: 'approval_submit_intent sem resposta' });
        return row;
      };
      let key = v.key;
      let row = await send(key);
      // A sucessora de uma chave encerrada pode já ter sido usada por outra retomada e também estar
      // encerrada; a cadeia é seguida por poucos passos, e cada resposta é avaliada.
      for (let renewals = 0; ; renewals++) {
        if (!row.replayed || row.status === 'pending') return { outcome: 'pending', key };
        // Proposta reencontrada já aprovada: o lançamento existe. Um novo envio do mesmo conteúdo
        // criaria outra proposta e, se aprovada, um lançamento em dobro; nada é reenviado.
        if (row.status === 'approved') return { outcome: 'approved', key };
        if (renewals === 3) throw new AppError('unexpected');
        // Cancelada ou rejeitada antes do reenvio: este envio explícito é uma intenção nova, com
        // chave nova. Conta trocada durante a resposta: nenhum envio novo.
        await assertSameAccount(v.origin);
        key = v.renewKey(key);
        row = await send(key);
      }
    },
    onSettled: () => invalidateFinance(queryClient),
  });
}

export function useReverseEntry() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (v: { entryId: string; effectiveOn: string; reason: string; key: string }) => {
      const { data, error } = await supabase.rpc('finance_entry_reverse', {
        p_entry_id: v.entryId,
        p_effective_on: v.effectiveOn,
        p_reason: v.reason,
        p_request_key: v.key,
      });
      if (error) throw toAppError(error);
      return data;
    },
    onSettled: () => invalidateFinance(queryClient),
  });
}

export function useAttachments(target: { entryId?: string; approvalId?: string }, enabled = true) {
  return useQuery({
    queryKey: keys.attachments(target),
    enabled,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .rpc('finance_attachment_list', { p_entry_id: target.entryId, p_approval_id: target.approvalId })
        .abortSignal(signal);
      if (error) throw toAppError(error);
      return data ?? [];
    },
  });
}

/** Envia um comprovante pelo proxy autenticado; o servidor valida tipo real e limites. */
export async function uploadAttachment(file: Blob, origin?: OriginSession): Promise<string> {
  const form = new FormData();
  form.set('file', file, 'comprovante');
  const { data, error } = await supabase.functions.invoke<{ attachment_id: string }>('financial-attachments', {
    body: form,
    // Envio de lançamento: o comprovante fica com a conta que iniciou o envio (B-24).
    ...(origin ? { headers: { Authorization: origin.bearer } } : {}),
  });
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const payload = (await error.context.json().catch(() => null)) as { error?: string } | null;
      throw new AppError(payload?.error ?? 'unexpected');
    }
    throw new AppError('unexpected');
  }
  if (!data?.attachment_id) throw new AppError('unexpected');
  return data.attachment_id;
}

/**
 * Baixa o comprovante pelo proxy (revalida conta e sessão; resposta como anexo, no-store) e
 * entrega ao navegador como download. O arquivo nunca é exibido dentro da aplicação.
 */
export async function downloadAttachment(attachmentId: string, mimeType: string) {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new AppError('not_authenticated');
  const res = await fetch(
    `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/financial-attachments?attachment_id=${encodeURIComponent(attachmentId)}`,
    {
      headers: { Authorization: `Bearer ${token}`, apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY },
      cache: 'no-store',
    },
  );
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new AppError(body.error ?? 'unexpected');
  }
  // Tipo genérico no blob: o navegador baixa em vez de abrir.
  const blob = new Blob([await res.arrayBuffer()], { type: 'application/octet-stream' });
  const ext = mimeType === 'application/pdf' ? 'pdf' : mimeType === 'image/png' ? 'png' : 'jpg';
  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement('a');
    a.href = url;
    a.download = `comprovante-${attachmentId.slice(0, 8)}.${ext}`;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
