import { useCallback } from 'react';
import { keepPreviousData, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { AppError, toAppError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import type { Database } from '@/types/database';

// Consultas públicas: sempre à origem (projeções com flags e elegibilidade atuais), em memória e
// com validade curta. Nada é persistido no navegador.

type Fn = Database['public']['Functions'];
export type ShowcaseRow = Fn['portal_showcase']['Returns'][number];
export type PublicAnimal = Fn['portal_animal_get']['Returns'][number];

export type PortalConfig =
  | { portal_enabled: false }
  | {
      portal_enabled: true;
      name: string;
      primary_color: string;
      secondary_color: string;
      has_logo: boolean;
      logo_updated_at: string | null;
      sections: {
        institution: boolean;
        donations: boolean;
        showcase: boolean;
        form: boolean;
        whatsapp: boolean;
        transparency: boolean;
        indicators: boolean;
      };
      description?: string | null;
      contacts?: { email?: string; phone?: string; address?: string };
      social_links?: Array<{ label: string; url: string }>;
      donation_info?: string | null;
      appearance?: Appearance;
    };

export type PortalModel = 'classic' | 'photo' | 'compact';

/**
 * Aparência pública (B-23). A capa "photo" só vem quando a foto escolhida ainda é pública agora
 * (mesma versão da publicação, animal elegível, portal e vitrine ativos); senão vem "default".
 */
export type Appearance = {
  model: PortalModel;
  headline: string | null;
  focus_y: number;
  /** `revision`: versão da aparência; o link da capa só vale se vier com a mesma. */
  cover:
    { mode: 'default' | 'none' } | { mode: 'photo'; publication_id: string; public_name: string; revision: number };
};

export const DEFAULT_APPEARANCE: Appearance = {
  model: 'classic',
  headline: null,
  focus_y: 50,
  cover: { mode: 'default' },
};

export type Transparency = {
  from: string;
  to: string;
  today: string;
  financial?: {
    income: string;
    expenses: string;
    result: string;
    balance_until_to: string;
    material_in_period: number;
  };
  indicators?: { animals_in_care: number; animals_published: number; adoptions_in_period: number };
};

export const SHOWCASE_PAGE_SIZE = 12;
export const PRIVACY_NOTICE_VERSION = '2026-12-v1';
const FUNCTIONS_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1`;
const publicHeaders = { apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY };

const keys = {
  config: ['portal', 'config'] as const,
  showcase: (f: object) => ['portal', 'showcase', f] as const,
  animal: (id: string) => ['portal', 'animal', id] as const,
  photos: (ids: string[], all: boolean) => ['portal', 'photos', ids, all] as const,
  transparency: (f: object) => ['portal', 'transparency', f] as const,
  cover: (revision: number | null) => ['portal', 'cover', revision] as const,
};

/** Indisponibilidade pública não é erro de sessão; não repete tentativas. */
const publicQuery = { retry: false, staleTime: 15_000, gcTime: 60_000 } as const;

export function usePortalConfig() {
  return useQuery({
    ...publicQuery,
    queryKey: keys.config,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase.rpc('portal_config').abortSignal(signal);
      if (error) throw toAppError(error);
      return data as unknown as PortalConfig;
    },
  });
}

/** Pede nova leitura da configuração pública (ex.: o link da capa veio de uma aparência mais nova). */
export function useRefreshPortalConfig() {
  const queryClient = useQueryClient();
  return useCallback(() => queryClient.invalidateQueries({ queryKey: keys.config }), [queryClient]);
}

export type ShowcaseFilters = { species: string; sex: string; ageGroup: string; page: number };

export function useShowcase(filters: ShowcaseFilters, enabled: boolean) {
  return useQuery({
    ...publicQuery,
    enabled,
    placeholderData: keepPreviousData,
    queryKey: keys.showcase(filters),
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .rpc('portal_showcase', {
          p_species: filters.species || undefined,
          p_sex: filters.sex || undefined,
          p_age_group: filters.ageGroup || undefined,
          p_limit: SHOWCASE_PAGE_SIZE,
          p_offset: filters.page * SHOWCASE_PAGE_SIZE,
        })
        .abortSignal(signal);
      if (error) throw toAppError(error);
      return data ?? [];
    },
  });
}

async function fetchPortalAnimal(publicationId: string, signal: AbortSignal) {
  const { data, error } = await supabase
    .rpc('portal_animal_get', { p_publication_id: publicationId })
    .abortSignal(signal);
  if (error) throw toAppError(error);
  const row = data?.[0];
  if (!row) throw new AppError('portal_unavailable');
  return row;
}

export function usePortalAnimal(publicationId: string, enabled: boolean) {
  return useQuery({
    ...publicQuery,
    enabled,
    queryKey: keys.animal(publicationId),
    queryFn: ({ signal }) => fetchPortalAnimal(publicationId, signal),
  });
}

/**
 * Descrição pública de cada animal listado (a projeção da vitrine não a inclui). Usa a mesma
 * consulta e o mesmo cache do perfil; um animal retirado da vitrine simplesmente não devolve texto.
 */
export function usePublicDescriptions(publicationIds: string[], enabled: boolean) {
  return useQueries({
    queries: publicationIds.map((id) => ({
      ...publicQuery,
      enabled,
      queryKey: keys.animal(id),
      queryFn: ({ signal }: { signal: AbortSignal }) => fetchPortalAnimal(id, signal),
    })),
    combine: (results) =>
      Object.fromEntries(publicationIds.map((id, i) => [id, results[i]?.data?.description ?? null])) as Record<
        string,
        string | null
      >,
  });
}

export type SignedPhoto = { url: string; expires_at: string };

/**
 * URLs assinadas (300 s) emitidas pela função `portal-photos` só para fotos elegíveis. Renovadas
 * antes de expirar consultando a elegibilidade de novo; mantidas só em memória.
 */
export function usePhotoUrls(publicationIds: string[], all: boolean) {
  const ids = [...publicationIds].sort();
  return useQuery({
    queryKey: keys.photos(ids, all),
    enabled: ids.length > 0,
    retry: false,
    staleTime: 200_000,
    gcTime: 0,
    refetchInterval: 240_000,
    queryFn: async ({ signal }) => {
      const res = await fetch(`${FUNCTIONS_URL}/portal-photos`, {
        method: 'POST',
        headers: { ...publicHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({ publication_ids: ids, all }),
        cache: 'no-store',
        signal,
      });
      if (!res.ok) throw new AppError('unavailable');
      const body = (await res.json()) as { photos: Record<string, SignedPhoto[]> };
      return body.photos;
    },
  });
}

/**
 * Link de 300 s da capa escolhida pelo gestor, pela mesma função das fotos da vitrine. `null`
 * quando a escolha deixou de ser pública no intervalo: o portal usa a capa padrão.
 */
/**
 * Link da capa escolhida. A chave leva a revisão da aparência que a configuração pública indica:
 * qualquer troca (foto, publicação, enquadramento) não reaproveita o link anterior. Quem usa confere
 * `revision` e `publication_id` da resposta.
 */
export function useCoverPhoto(revision: number | null) {
  return useQuery({
    queryKey: keys.cover(revision),
    enabled: revision !== null,
    retry: false,
    staleTime: 200_000,
    gcTime: 0,
    refetchInterval: 240_000,
    queryFn: async ({ signal }) => {
      const res = await fetch(`${FUNCTIONS_URL}/portal-photos`, {
        method: 'POST',
        headers: { ...publicHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({ cover: true }),
        cache: 'no-store',
        signal,
      });
      if (!res.ok) throw new AppError('unavailable');
      const body = (await res.json()) as {
        cover: (SignedPhoto & { publication_id: string; revision: number }) | null;
      };
      return body.cover;
    },
  });
}

/** Fotos (primeira de cada) e descrições dos animais listados, nas consultas públicas existentes. */
export function useShowcaseCards(rows: ShowcaseRow[], enabled: boolean) {
  const photos = usePhotoUrls(
    rows.filter((r) => r.photo_count > 0).map((r) => r.publication_id),
    false,
  );
  const descriptions = usePublicDescriptions(
    rows.map((r) => r.publication_id),
    enabled,
  );
  return { photos: photos.data ?? {}, descriptions };
}

/** Sem período (`null`), o servidor usa o padrão no fuso institucional e devolve o período efetivo. */
export function useTransparency(period: { from: string; to: string } | null, enabled: boolean) {
  return useQuery({
    ...publicQuery,
    enabled,
    placeholderData: keepPreviousData,
    queryKey: keys.transparency(period ?? { from: '', to: '' }),
    queryFn: async ({ signal }) => {
      const args = period ? { p_from: period.from, p_to: period.to } : {};
      const { data, error } = await supabase.rpc('portal_transparency', args).abortSignal(signal);
      if (error) throw toAppError(error);
      return data as unknown as Transparency;
    },
  });
}

export type InterestPayload = {
  publication_id: string;
  contact_name: string;
  email: string | null;
  phone: string | null;
  message: string | null;
  website: string;
};

/**
 * Envia o interesse com a chave da intenção (mesmo conteúdo => mesma chave em reenvios, mesmo
 * após troca de rede). A resposta é genérica e não contém dados pessoais.
 */
export async function submitInterest(payload: InterestPayload, requestKey: string) {
  let res: Response;
  try {
    res = await fetch(`${FUNCTIONS_URL}/portal-interest`, {
      method: 'POST',
      headers: { ...publicHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, request_key: requestKey, notice_version: PRIVACY_NOTICE_VERSION }),
      cache: 'no-store',
    });
  } catch {
    throw new AppError('unavailable', 'Sem conexão. Verifique a internet e envie novamente; não haverá duplicidade.');
  }
  if (res.ok) return;
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  throw new AppError(body.error ?? 'unexpected');
}
