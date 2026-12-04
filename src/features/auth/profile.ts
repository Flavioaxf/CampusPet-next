import { useQuery } from '@tanstack/react-query';
import { toAppError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { useAuth } from './AuthProvider';

export type Role = 'manager' | 'volunteer';

export type Profile = { id: string; displayName: string; role: Role };

export const ROLE_LABEL: Record<Role, string> = { manager: 'Gestor', volunteer: 'Voluntário' };

export const profileQueryKey = (userId: string | undefined) => ['profile', userId] as const;

/** Perfil efetivo validado no backend a cada carregamento; o cliente nunca decide o papel sozinho. */
export function useProfile() {
  const { session } = useAuth();
  const userId = session?.user.id;
  return useQuery({
    queryKey: profileQueryKey(userId),
    enabled: Boolean(userId),
    queryFn: async ({ signal }): Promise<Profile> => {
      const { data, error } = await supabase.rpc('get_my_profile').abortSignal(signal);
      if (error) throw toAppError(error);
      const row = data?.[0];
      if (!row || (row.role !== 'manager' && row.role !== 'volunteer')) throw toAppError({ message: 'not_authorized' });
      return { id: row.id, displayName: row.display_name, role: row.role };
    },
  });
}
