import { FunctionsHttpError } from '@supabase/supabase-js';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AppError, toAppError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import type { Database } from '@/types/database';
import type { AnimalFormOutput } from './schemas';

type Fn = Database['public']['Functions'];
export type AnimalRow = Fn['animal_list']['Returns'][number];
export type AnimalDetail = Fn['animal_get']['Returns'][number];
export type HistoryRow = Fn['animal_history_list']['Returns'][number];
export type HealthEventRow = Fn['health_event_list']['Returns'][number];
export type PhotoRow = Fn['animal_photo_list']['Returns'][number];

export type AnimalFilters = {
  search: string;
  species: string;
  careStatus: string;
  archived: 'active' | 'archived' | 'all';
  page: number;
};

export const PAGE_SIZE = 20;

const keys = {
  all: ['animals'] as const,
  list: (f: AnimalFilters) => ['animals', 'list', f] as const,
  detail: (id: string) => ['animals', 'detail', id] as const,
  history: (id: string) => ['animals', 'history', id] as const,
  health: (id: string) => ['animals', 'health', id] as const,
  photos: (id: string) => ['animals', 'photos', id] as const,
};

export function useAnimals(filters: AnimalFilters) {
  return useQuery({
    queryKey: keys.list(filters),
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .rpc('animal_list', {
          p_search: filters.search.trim() || undefined,
          p_species: filters.species || undefined,
          p_care_status: filters.careStatus || undefined,
          p_archived: filters.archived,
          p_limit: PAGE_SIZE,
          p_offset: filters.page * PAGE_SIZE,
        })
        .abortSignal(signal);
      if (error) throw toAppError(error);
      return { rows: data ?? [], total: Number(data?.[0]?.total_count ?? 0) };
    },
  });
}

export function useAnimal(id: string) {
  return useQuery({
    queryKey: keys.detail(id),
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase.rpc('animal_get', { p_animal_id: id }).abortSignal(signal);
      if (error) throw toAppError(error);
      const row = data?.[0];
      if (!row) throw new AppError('animal_not_found');
      return row;
    },
  });
}

export function useAnimalHistory(id: string) {
  return useQuery({
    queryKey: keys.history(id),
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase.rpc('animal_history_list', { p_animal_id: id }).abortSignal(signal);
      if (error) throw toAppError(error);
      return data ?? [];
    },
  });
}

export function useHealthEvents(id: string) {
  return useQuery({
    queryKey: keys.health(id),
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase.rpc('health_event_list', { p_animal_id: id }).abortSignal(signal);
      if (error) throw toAppError(error);
      return data ?? [];
    },
  });
}

export function useAnimalPhotos(id: string) {
  return useQuery({
    queryKey: keys.photos(id),
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase.rpc('animal_photo_list', { p_animal_id: id }).abortSignal(signal);
      if (error) throw toAppError(error);
      return data ?? [];
    },
  });
}

function animalParams(v: AnimalFormOutput) {
  return {
    p_name: v.name,
    p_species: v.species,
    p_sex: v.sex,
    p_coat: v.coat ?? undefined,
    p_estimated_birth_date: v.estimatedBirthDate ?? undefined,
    p_age_precision: v.estimatedBirthDate && v.agePrecision ? v.agePrecision : undefined,
    p_intake_date: v.intakeDate ?? undefined,
    p_care_mode: v.careMode,
    p_health_condition: v.healthCondition,
    p_location_notes: v.locationNotes ?? undefined,
    p_internal_notes: v.internalNotes ?? undefined,
  };
}

export function useCreateAnimal() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (v: AnimalFormOutput) => {
      const { data, error } = await supabase.rpc('animal_create', animalParams(v));
      if (error) throw toAppError(error);
      return data;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: keys.all }),
  });
}

export function useUpdateAnimal(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ values, version }: { values: AnimalFormOutput; version: number }) => {
      // Campos opcionais vazios são enviados como null explícito para limpar o valor.
      const p = animalParams(values);
      const { data, error } = await supabase.rpc('animal_update', {
        p_animal_id: id,
        p_expected_version: version,
        p_name: p.p_name,
        p_species: p.p_species,
        p_sex: p.p_sex,
        p_coat: values.coat as string,
        p_estimated_birth_date: values.estimatedBirthDate as string,
        p_age_precision: (values.estimatedBirthDate ? values.agePrecision : null) as string,
        p_intake_date: values.intakeDate as string,
        p_care_mode: p.p_care_mode,
        p_health_condition: p.p_health_condition,
        p_location_notes: values.locationNotes as string,
        p_internal_notes: values.internalNotes as string,
        p_reason: values.reason ?? undefined,
      });
      if (error) throw toAppError(error);
      return data;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: keys.all }),
  });
}

export function useSetArchived(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { archived: boolean; version: number; reason: string }) => {
      const { data, error } = await supabase.rpc('animal_set_archived', {
        p_animal_id: id,
        p_archived: input.archived,
        p_expected_version: input.version,
        p_reason: input.reason,
      });
      if (error) throw toAppError(error);
      return data;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: keys.all }),
  });
}

type HealthInput = {
  eventType: string;
  occurredOn: string | null;
  description: string | null;
  details: Record<string, unknown>;
};

export function useCreateHealthEvent(animalId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (v: HealthInput) => {
      const { data, error } = await supabase.rpc('health_event_create', {
        p_animal_id: animalId,
        p_event_type: v.eventType,
        p_occurred_on: v.occurredOn as string,
        p_description: v.description ?? undefined,
        p_details: v.details as never,
      });
      if (error) throw toAppError(error);
      return data;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: keys.health(animalId) }),
  });
}

export function useReviseHealthEvent(animalId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (v: HealthInput & { eventId: string; reason: string }) => {
      const { data, error } = await supabase.rpc('health_event_revise', {
        p_event_id: v.eventId,
        p_occurred_on: v.occurredOn as string,
        p_description: v.description as string,
        p_details: v.details as never,
        p_reason: v.reason,
      });
      if (error) throw toAppError(error);
      return data;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: keys.health(animalId) }),
  });
}

export function useUploadPhoto(animalId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (file: Blob) => {
      const form = new FormData();
      form.set('animal_id', animalId);
      form.set('file', file, 'foto');
      const { data, error } = await supabase.functions.invoke<{ photo_id: string }>('animal-photos', { body: form });
      if (error) {
        if (error instanceof FunctionsHttpError) {
          const payload = (await error.context.json().catch(() => null)) as { error?: string } | null;
          throw new AppError(payload?.error ?? 'unexpected');
        }
        throw new AppError('unexpected');
      }
      return data;
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: keys.photos(animalId) }),
  });
}

export type RetirePhotoResult = { retired: boolean; already_retired: boolean; file_removed: boolean };

/**
 * Retirada de foto pelo gestor (B-36), pela função `animal-photos`: a retirada e a auditoria são
 * efetivadas no banco e o arquivo é removido do Storage no servidor.
 */
export function useRetirePhoto(animalId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ photoId, reason }: { photoId: string; reason: string }) => {
      const { data, error } = await supabase.functions.invoke<RetirePhotoResult>('animal-photos', {
        body: { photo_id: photoId, reason },
      });
      if (error) {
        if (error instanceof FunctionsHttpError) {
          const payload = (await error.context.json().catch(() => null)) as { error?: string } | null;
          throw new AppError(payload?.error ?? 'unexpected');
        }
        throw new AppError('unexpected');
      }
      return data!;
    },
    // A retirada também tira a foto da publicação fora da vitrine e da capa do portal.
    onSettled: () =>
      Promise.all(
        [keys.photos(animalId), ['publication', animalId], ['institution']].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
}

/**
 * Baixa a foto privada pelo proxy autenticado `animal-photos` (revalida conta e sessão a cada
 * leitura, resposta no-store). Não existe URL assinada nem leitura direta do bucket.
 */
export async function downloadPhoto(photoId: string, signal: AbortSignal) {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new AppError('not_authenticated');
  const res = await fetch(
    `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/animal-photos?photo_id=${encodeURIComponent(photoId)}`,
    {
      headers: { Authorization: `Bearer ${token}`, apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY },
      cache: 'no-store',
      signal,
    },
  );
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new AppError(body.error ?? 'unexpected');
  }
  return res.blob();
}
