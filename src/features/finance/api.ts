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

export function useCategories(kind?: CategoryKind, includeInactive = false) {
  return useQuery({
    queryKey: keys.categories({ kind, includeInactive }),
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .rpc('finance_category_list', { p_kind: kind, p_include_inactive: includeInactive })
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
 * Lançamento: o gestor confirma direto; o voluntário envia proposta à central (mesma efetivação
 * no backend). A chave de intenção torna o reenvio idempotente.
 */
export function useCreateEntry(isManager: boolean) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (v: { payload: Record<string, unknown>; key: string }) => {
      const { data, error } = isManager
        ? await supabase.rpc('finance_entry_create', { p_payload: v.payload as Json, p_request_key: v.key })
        : await supabase.rpc('approval_submit', {
            p_operation_type: 'financial_entry',
            // Lançamento financeiro não ocupa a vaga de pendência do animal (o animal vai no conteúdo).
            p_animal_id: null as unknown as string,
            p_payload: v.payload as Json,
            p_request_key: v.key,
          });
      if (error) throw toAppError(error);
      return data;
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
export async function uploadAttachment(file: Blob): Promise<string> {
  const form = new FormData();
  form.set('file', file, 'comprovante');
  const { data, error } = await supabase.functions.invoke<{ attachment_id: string }>('financial-attachments', {
    body: form,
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
