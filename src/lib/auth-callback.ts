/**
 * Retorno de link do Supabase Auth (convite ou recuperação), lido da URL ANTES de o cliente
 * Supabase processá-la e limpá-la. A troca de senha só é liberada quando a sessão atual é a
 * produzida por este retorno — nunca uma sessão preexistente de outro integrante.
 */
export type AuthCallback = {
  path: string;
  type: string | null;
  error: boolean;
  userId: string | null;
  /** Mantido só em memória para confirmar que o SDK instalou exatamente esta sessão. */
  accessToken: string | null;
};

function subjectOf(accessToken: string): string | null {
  try {
    const payload = accessToken.split('.')[1] ?? '';
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    const sub = (JSON.parse(json) as { sub?: unknown }).sub;
    return typeof sub === 'string' ? sub : null;
  } catch {
    return null;
  }
}

export function readAuthCallback(location: Pick<Location, 'hash' | 'search' | 'pathname'>): AuthCallback | null {
  const hash = new URLSearchParams(location.hash.replace(/^#/, ''));
  const query = new URLSearchParams(location.search);
  const error = hash.get('error') ?? hash.get('error_code') ?? query.get('error') ?? query.get('error_code');
  const accessToken = hash.get('access_token');
  if (!error && !accessToken) return null;
  return {
    path: location.pathname,
    type: hash.get('type') ?? query.get('type'),
    error: Boolean(error),
    userId: accessToken ? subjectOf(accessToken) : null,
    accessToken,
  };
}

let pending: AuthCallback | null = typeof window === 'undefined' ? null : readAuthCallback(window.location);

/** Callback ainda não usado para esta rota e tipo; `null` se ausente, inválido ou já consumido. */
export function authCallbackFor(path: string, type: 'invite' | 'recovery'): AuthCallback | null {
  if (!pending || pending.path !== path) return null;
  return pending.type === type || pending.error ? pending : null;
}

let confirmed = false;

/**
 * Chamado pelo ouvinte registrado logo após createClient: o SDK só emite SIGNED_IN (convite) ou
 * PASSWORD_RECOVERY (recuperação) com a sessão do link quando aceitou o retorno da URL. Um
 * retorno rejeitado mantém a sessão anterior sem emitir esses eventos.
 */
export function confirmAuthCallback(event: string, accessToken: string | null | undefined) {
  if (!pending || pending.error || !pending.accessToken || accessToken !== pending.accessToken) return;
  const expected = pending.type === 'recovery' ? 'PASSWORD_RECOVERY' : pending.type === 'invite' ? 'SIGNED_IN' : null;
  if (event === expected) confirmed = true;
}

export function isAuthCallbackConfirmed() {
  return confirmed;
}

export function consumeAuthCallback() {
  pending = null;
  confirmed = false;
}
