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

const PASSWORD_ROUTES: Record<string, string> = { invite: '/convite', recovery: '/redefinir-senha' };

/**
 * O Auth manda para o endereço base quando não reconhece o retorno pedido. Sem isto, o link abriria
 * a página inicial com a sessão instalada e a pessoa entraria sem passar pela página de senha (B-53).
 */
export function passwordRouteFor(callback: AuthCallback | null): string | null {
  if (!callback || callback.error || !callback.accessToken) return null;
  const route = PASSWORD_ROUTES[callback.type ?? ''];
  return route && route !== callback.path ? route : null;
}

function captureCallback(): AuthCallback | null {
  if (typeof window === 'undefined') return null;
  const callback = readAuthCallback(window.location);
  const route = passwordRouteFor(callback);
  if (!callback || !route) return callback;
  // Antes de o roteador e o SDK lerem a URL; o fragmento segue igual, para o SDK instalar a sessão.
  window.history.replaceState(window.history.state, '', route + window.location.search + window.location.hash);
  return { ...callback, path: route };
}

let pending: AuthCallback | null = captureCallback();

const PENDING_INVITE_KEY = 'campuspet:convite-sem-senha';

/**
 * Conta que entrou pelo convite e ainda não criou a senha, neste navegador. Guarda só o
 * identificador. É orientação de uso, não controle de acesso: a sessão do link já é válida, mas sem
 * senha a pessoa não conseguiria entrar de novo.
 */
export function pendingInviteUserId(): string | null {
  try {
    return window.localStorage.getItem(PENDING_INVITE_KEY);
  } catch {
    return null;
  }
}

export function clearPendingInvite() {
  try {
    window.localStorage.removeItem(PENDING_INVITE_KEY);
  } catch {
    // Armazenamento indisponível: nada guardado.
  }
}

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
  if (event !== expected) return;
  confirmed = true;
  if (pending.type === 'invite' && pending.userId) {
    try {
      window.localStorage.setItem(PENDING_INVITE_KEY, pending.userId);
    } catch {
      // Sem armazenamento, a página de senha continua funcionando; só não é lembrada depois.
    }
  }
}

export function isAuthCallbackConfirmed() {
  return confirmed;
}

export function consumeAuthCallback() {
  pending = null;
  confirmed = false;
  clearPendingInvite();
}
