import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { AppError, toAppError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';

// Painel (RF-14): indicadores calculados no banco por perfil. Sem cache prolongado: ao voltar ao
// painel depois de decidir uma pendência, os números são consultados de novo.
const FRESH = { staleTime: 0, refetchOnMount: 'always' as const };

export function useDashboardOverview(from: string, to: string) {
  return useQuery({
    queryKey: ['dashboard', 'overview', { from, to }],
    ...FRESH,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase.rpc('dashboard_overview', { p_from: from, p_to: to }).abortSignal(signal);
      if (error) throw toAppError(error);
      const row = data?.[0];
      if (!row) throw new AppError('unexpected');
      return row;
    },
  });
}

export const ATTENTION_PAGE = 50;

export type AttentionAnimal = { animal_id: string; name: string; reason: string; total_count: number };

export function useAttentionAnimals() {
  return useQuery({
    queryKey: ['dashboard', 'attention-animals'],
    ...FRESH,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .rpc('dashboard_attention_animals', { p_limit: ATTENTION_PAGE })
        .abortSignal(signal);
      if (error) throw toAppError(error);
      return (data ?? []) as AttentionAnimal[];
    },
  });
}

/**
 * Nomes seguintes de um motivo, por cursor (último animal recebido): uma pendência resolvida entre
 * páginas não desloca as demais. Há mais páginas enquanto a última veio cheia.
 */
export function useAttentionMore(reason: string, after: string | undefined, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: ['dashboard', 'attention-animals', reason, 'after', after],
    ...FRESH,
    enabled: enabled && Boolean(after),
    initialPageParam: after,
    getNextPageParam: (last: AttentionAnimal[]) =>
      last.length === ATTENTION_PAGE ? last[last.length - 1]?.animal_id : undefined,
    queryFn: async ({ pageParam, signal }) => {
      const { data, error } = await supabase
        .rpc('dashboard_attention_animals', { p_limit: ATTENTION_PAGE, p_reason: reason, p_after: pageParam })
        .abortSignal(signal);
      if (error) throw toAppError(error);
      return (data ?? []) as AttentionAnimal[];
    },
  });
}
