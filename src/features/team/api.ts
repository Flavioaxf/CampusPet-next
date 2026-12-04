import { FunctionsHttpError } from '@supabase/supabase-js';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AppError, toAppError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import type { Role } from '@/features/auth/profile';

export type TeamMember = {
  id: string;
  displayName: string;
  email: string;
  role: Role;
  active: boolean;
  invitePending: boolean;
  version: number;
};

const teamKey = ['team'] as const;

export function useTeam() {
  return useQuery({
    queryKey: teamKey,
    queryFn: async ({ signal }): Promise<TeamMember[]> => {
      const { data, error } = await supabase.rpc('team_list').abortSignal(signal);
      if (error) throw toAppError(error);
      return (data ?? []).map((m) => ({
        id: m.id,
        displayName: m.display_name,
        email: m.email,
        role: m.role as Role,
        active: m.active,
        invitePending: m.invite_pending,
        version: m.version,
      }));
    },
  });
}

/** Chama a função administrativa `team-admin` e converte o erro em código estável. */
async function invokeTeamAdmin<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke<T>('team-admin', { body });
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const payload = (await error.context.json().catch(() => null)) as { error?: string } | null;
      throw new AppError(payload?.error ?? 'unexpected');
    }
    throw new AppError('unexpected');
  }
  return data as T;
}

function useInvalidateTeam() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: teamKey });
}

export function useInviteMember() {
  const invalidate = useInvalidateTeam();
  return useMutation({
    mutationFn: (input: { email: string; displayName: string; role: Role }) =>
      invokeTeamAdmin<{ user_id: string; reconciled: boolean }>({
        action: 'invite',
        email: input.email,
        display_name: input.displayName,
        role: input.role,
      }),
    onSettled: invalidate,
  });
}

/** Ativação/desativação por RPC transacional; o hook de token aplica o estado a novos logins/renovações. */
export function useSetMemberActive() {
  const invalidate = useInvalidateTeam();
  return useMutation({
    mutationFn: async (input: { member: TeamMember; active: boolean; reason?: string }) => {
      const { data, error } = await supabase.rpc('team_set_active', {
        p_user_id: input.member.id,
        p_active: input.active,
        p_expected_version: input.member.version,
        p_reason: input.reason ?? undefined,
      });
      if (error) throw toAppError(error);
      return data;
    },
    onSettled: invalidate,
  });
}

/** Nome e papel salvos numa única RPC: falha não deixa alteração parcial. */
export function useUpdateMember() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { member: TeamMember; displayName: string; role: Role }) => {
      const { data, error } = await supabase.rpc('team_update_member', {
        p_user_id: input.member.id,
        p_display_name: input.displayName,
        p_role: input.role,
        p_expected_version: input.member.version,
      });
      if (error) throw toAppError(error);
      return data;
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: teamKey }),
        queryClient.invalidateQueries({ queryKey: ['profile'] }),
      ]),
  });
}
