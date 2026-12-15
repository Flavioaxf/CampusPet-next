import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { AppError, toAppError } from '@/lib/errors';
import { applyBrandTheme, setInstitutionTimezone } from '@/lib/institution';
import { supabase } from '@/lib/supabase';
import type { Database, Json } from '@/types/database';

type Fn = Database['public']['Functions'];
export type Identity = Fn['institution_identity']['Returns'][number];
export type SettingsRow = Fn['institution_settings_get']['Returns'][number];

export type SettingsInput = {
  name: string;
  description: string | null;
  primary_color: string;
  secondary_color: string;
  general_contacts: { email?: string; phone?: string; address?: string };
  whatsapp_number: string | null;
  social_links: Array<{ label: string; url: string }>;
  donation_info: string | null;
  timezone: string;
  portal_enabled: boolean;
  institution_enabled: boolean;
  donations_enabled: boolean;
  showcase_enabled: boolean;
  form_enabled: boolean;
  whatsapp_enabled: boolean;
  transparency_enabled: boolean;
  public_indicators_enabled: boolean;
};

const keys = {
  identity: ['institution', 'identity'] as const,
  settings: ['institution', 'settings'] as const,
};

/** Identidade do painel (gestor e voluntário): nome, cores, fuso e logotipo. */
export function useInstitutionIdentity() {
  const query = useQuery({
    queryKey: keys.identity,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase.rpc('institution_identity').abortSignal(signal);
      if (error) throw toAppError(error);
      const row = data?.[0] ?? null;
      // Aplicado aqui, antes de os dados chegarem aos componentes: o painel só renderiza as telas
      // depois desta consulta (AppLayout), e nenhuma data é inicializada com o fuso provisório.
      if (row) setInstitutionTimezone(row.timezone);
      return row;
    },
    staleTime: 60_000,
  });
  const identity = query.data;
  useEffect(() => {
    if (!identity) return;
    applyBrandTheme({ primary: identity.primary_color, secondary: identity.secondary_color });
  }, [identity]);
  return query;
}

export function useSettings() {
  return useQuery({
    queryKey: keys.settings,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase.rpc('institution_settings_get').abortSignal(signal);
      if (error) throw toAppError(error);
      const row = data?.[0];
      if (!row) throw new AppError('unexpected');
      return row;
    },
  });
}

function invalidateInstitution(queryClient: ReturnType<typeof useQueryClient>) {
  return Promise.all(['institution', 'portal'].map((k) => queryClient.invalidateQueries({ queryKey: [k] })));
}

export function useUpdateSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (v: { version: number; settings: SettingsInput }) => {
      const { data, error } = await supabase.rpc('institution_settings_update', {
        p_expected_version: v.version,
        p_settings: v.settings as unknown as Json,
      });
      if (error) throw toAppError(error);
      return data;
    },
    onSettled: () => invalidateInstitution(queryClient),
  });
}

async function functionError(error: unknown): Promise<AppError> {
  if (error instanceof FunctionsHttpError) {
    const payload = (await error.context.json().catch(() => null)) as { error?: string } | null;
    return new AppError(payload?.error ?? 'unexpected');
  }
  return new AppError('unexpected');
}

export function useUploadLogo() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (file: Blob) => {
      const form = new FormData();
      form.set('file', file, 'logotipo');
      const { error } = await supabase.functions.invoke('institution-brand', { body: form });
      if (error) throw await functionError(error);
    },
    onSettled: () => invalidateInstitution(queryClient),
  });
}

export function useRemoveLogo() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('institution_logo_remove');
      if (error) throw toAppError(error);
    },
    onSettled: () => invalidateInstitution(queryClient),
  });
}

async function fetchLogo(audience: 'staff' | 'public', signal: AbortSignal): Promise<Blob> {
  const headers: Record<string, string> = { apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY };
  if (audience === 'staff') {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) throw new AppError('not_authenticated');
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/institution-brand?audience=${audience}`, {
    headers,
    cache: 'no-store',
    signal,
  });
  if (!res.ok) throw new AppError('logo_not_found');
  return res.blob();
}

/**
 * Logotipo pelo proxy: `staff` (painel, revalida o JWT; independe do portal) ou `public` (só com
 * portal ativo). Mantido só em memória como blob URL, liberado ao trocar ou desmontar; nada vai
 * para cache persistente. `stamp` (data da última troca) força nova leitura.
 */
export function useLogoUrl(audience: 'staff' | 'public', enabled: boolean, stamp: string | null | undefined) {
  const key = `${audience}:${stamp ?? ''}`;
  const [loaded, setLoaded] = useState<{ key: string; url: string } | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    let url: string | null = null;
    fetchLogo(audience, controller.signal)
      .then((blob) => {
        url = URL.createObjectURL(blob);
        setLoaded({ key, url });
      })
      .catch(() => undefined);
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [audience, enabled, key]);
  return enabled && loaded?.key === key ? loaded.url : null;
}

// Aparência do portal (B-23) ----------------------------------------------------------------------

export type AppearanceRow = Fn['portal_appearance_get']['Returns'][number];
export type CoverCandidate = Fn['portal_cover_candidates']['Returns'][number];

/** Escolha enviada ao servidor; a foto leva a versão da publicação vista na lista de candidatas. */
export type AppearanceInput = {
  model: 'classic' | 'photo' | 'compact';
  headline: string | null;
  focus_y: number;
  cover_mode: 'default' | 'none' | 'photo';
  cover_publication_id?: string;
  cover_publication_version?: number;
  cover_photo_id?: string;
};

const appearanceKeys = {
  appearance: ['institution', 'appearance'] as const,
  candidates: ['institution', 'cover-candidates'] as const,
};

export function useAppearance() {
  return useQuery({
    queryKey: appearanceKeys.appearance,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase.rpc('portal_appearance_get').abortSignal(signal);
      if (error) throw toAppError(error);
      const row = data?.[0];
      if (!row) throw new AppError('unexpected');
      return row;
    },
  });
}

/** Fotos aprovadas de animais publicados e elegíveis agora (só o gestor consulta). */
export function useCoverCandidates() {
  return useQuery({
    queryKey: appearanceKeys.candidates,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase.rpc('portal_cover_candidates').abortSignal(signal);
      if (error) throw toAppError(error);
      return data ?? [];
    },
  });
}

/** Publica a aparência. Não altera as seções do portal: um portal desligado continua desligado. */
export function useUpdateAppearance() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (v: { version: number; appearance: AppearanceInput }) => {
      const { data, error } = await supabase.rpc('portal_appearance_update', {
        p_expected_version: v.version,
        p_appearance: v.appearance as unknown as Json,
      });
      if (error) throw toAppError(error);
      return data;
    },
    onSettled: () => invalidateInstitution(queryClient),
  });
}
