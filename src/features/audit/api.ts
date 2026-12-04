import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { toAppError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import type { Database } from '@/types/database';

export type AuditRow = Database['public']['Functions']['audit_list']['Returns'][number];

export type AuditFilters = {
  from: string; // AAAA-MM-DD (inclusivo), fuso do navegador
  to: string; // AAAA-MM-DD (inclusivo)
  actorId: string;
  entityType: string;
  page: number;
};

export const AUDIT_PAGE_SIZE = 50;

function startOfDay(d: string) {
  return new Date(`${d}T00:00:00`).toISOString();
}

function startOfNextDay(d: string) {
  const date = new Date(`${d}T00:00:00`);
  date.setDate(date.getDate() + 1);
  return date.toISOString();
}

export function useAudit(filters: AuditFilters) {
  return useQuery({
    queryKey: ['audit', filters],
    placeholderData: keepPreviousData,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .rpc('audit_list', {
          p_from: filters.from ? startOfDay(filters.from) : undefined,
          p_to: filters.to ? startOfNextDay(filters.to) : undefined,
          p_actor_id: filters.actorId || undefined,
          p_entity_type: filters.entityType || undefined,
          p_limit: AUDIT_PAGE_SIZE,
          p_offset: filters.page * AUDIT_PAGE_SIZE,
        })
        .abortSignal(signal);
      if (error) throw toAppError(error);
      return { rows: data ?? [], total: Number(data?.[0]?.total_count ?? 0) };
    },
  });
}
