import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { toAppError } from '@/lib/errors';
import type { Database } from '@/types/database';

// Relatórios internos (RF-15): exclusivos do gestor, calculados no banco. Network-only (05 §8):
// nada é guardado no navegador e cada abertura consulta o banco de novo. Sem isso, um relatório
// reaberto dentro dos 30 s padrão do cliente mostraria (e exportaria) dados anteriores a um estorno
// ou lançamento confirmado no meio do caminho. Ao sair da tela o resultado é descartado (gcTime 0),
// então a volta começa em "Gerando relatório…", sem tabela nem CSV até a resposta nova chegar.
const networkOnly = { staleTime: 0, gcTime: 0, refetchOnMount: 'always' } as const;

type Fn = Database['public']['Functions'];
export type AnimalsRow = Fn['report_animals']['Returns'][number];
export type AdoptionsRow = Fn['report_adoptions']['Returns'][number];
export type FinanceRow = Fn['report_finance_categories']['Returns'][number];
export type AnimalExpensesRow = Fn['report_animal_expenses']['Returns'][number];
export type MaterialsRow = Fn['report_material_donations']['Returns'][number];

const key = (name: string, params: Record<string, unknown>) => ['reports', name, params] as const;

export function useAnimalsReport(species: string | null, includeArchived: boolean) {
  return useQuery({
    ...networkOnly,
    queryKey: key('animals', { species, includeArchived }),
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .rpc('report_animals', { p_species: species ?? undefined, p_include_archived: includeArchived })
        .abortSignal(signal);
      if (error) throw toAppError(error);
      return data ?? [];
    },
  });
}

export function useAdoptionsReport(
  from: string,
  to: string,
  species: string | null,
  status: string | null,
  enabled: boolean,
) {
  return useQuery({
    ...networkOnly,
    queryKey: key('adoptions', { from, to, species, status }),
    enabled,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .rpc('report_adoptions', {
          p_from: from,
          p_to: to,
          p_species: species ?? undefined,
          p_status: status ?? undefined,
        })
        .abortSignal(signal);
      if (error) throw toAppError(error);
      return data ?? [];
    },
  });
}

export function useFinanceReport(from: string, to: string, kind: string | null, enabled: boolean) {
  return useQuery({
    ...networkOnly,
    queryKey: key('finance', { from, to, kind }),
    enabled,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .rpc('report_finance_categories', { p_from: from, p_to: to, p_kind: kind ?? undefined })
        .abortSignal(signal);
      if (error) throw toAppError(error);
      return data ?? [];
    },
  });
}

export function useAnimalExpensesReport(from: string, to: string, species: string | null, enabled: boolean) {
  return useQuery({
    ...networkOnly,
    queryKey: key('animal-expenses', { from, to, species }),
    enabled,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .rpc('report_animal_expenses', { p_from: from, p_to: to, p_species: species ?? undefined })
        .abortSignal(signal);
      if (error) throw toAppError(error);
      return data ?? [];
    },
  });
}

export function useMaterialsReport(from: string, to: string, enabled: boolean) {
  return useQuery({
    ...networkOnly,
    queryKey: key('materials', { from, to }),
    enabled,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .rpc('report_material_donations', { p_from: from, p_to: to })
        .abortSignal(signal);
      if (error) throw toAppError(error);
      return data ?? [];
    },
  });
}
