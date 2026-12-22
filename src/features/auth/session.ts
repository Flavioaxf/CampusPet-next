import { clearPendingInvite } from '@/lib/auth-callback';
import { supabase } from '@/lib/supabase';

export type SessionNotice = 'access_revoked' | 'signed_out';

let pendingNotice: SessionNotice | null = null;
/** Sessões (por access token) com encerramento em curso; outra sessão pode encerrar em paralelo. */
const endingSessions = new Set<string>();
const localSignOutListeners = new Set<() => void>();

/** Avisado sempre que a sessão local é encerrada, mesmo que o Auth não emita SIGNED_OUT. */
export function onLocalSignOut(listener: () => void) {
  localSignOutListeners.add(listener);
  return () => {
    localSignOutListeners.delete(listener);
  };
}

/** Remove credenciais persistidas do Supabase Auth neste navegador (token e code verifier). */
export function purgeStoredSession() {
  try {
    const keys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key && /^sb-.+-auth-token/.test(key)) keys.push(key);
    }
    keys.forEach((key) => window.localStorage.removeItem(key));
  } catch {
    // Armazenamento indisponível: nada persistido a remover.
  }
}

/**
 * Encerra a sessão local (logout ou negativa do backend). O acesso local é removido mesmo
 * que a revogação no Auth falhe (rede indisponível, erro do servidor): as credenciais
 * persistidas são apagadas e os ouvintes zeram a sessão e o cache.
 */
async function currentAccessToken(): Promise<string | null> {
  try {
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token ?? null;
  } catch {
    return null;
  }
}

export async function invalidateSession(notice: SessionNotice = 'access_revoked') {
  const endingToken = await currentAccessToken();
  // Deduplica só chamadas da MESMA sessão (ex.: várias consultas negadas ao mesmo tempo).
  if (endingToken !== null && endingSessions.has(endingToken)) return;
  if (endingToken !== null) endingSessions.add(endingToken);
  pendingNotice = notice;
  try {
    await supabase.auth.signOut({ scope: 'local' });
  } catch {
    // Falha remota não impede o encerramento local abaixo.
  } finally {
    // Contingência só para a sessão que iniciou o logout: se outra sessão foi instalada
    // enquanto a revogação remota estava pendente (novo login), ela é preservada.
    const remaining = await currentAccessToken();
    if (remaining === null || remaining === endingToken) {
      purgeStoredSession();
      clearPendingInvite();
      localSignOutListeners.forEach((listener) => listener());
    }
    if (endingToken !== null) endingSessions.delete(endingToken);
  }
}

export function consumeSessionNotice(): SessionNotice | null {
  const notice = pendingNotice;
  pendingNotice = null;
  return notice;
}
