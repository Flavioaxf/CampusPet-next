import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryClient } from '@/lib/query-client';

type Listener = (event: string, session: { user: { id: string } } | null) => void;
let listener: Listener | null = null;
const signOut = vi.fn(async () => {
  listener?.('SIGNED_OUT', null);
  return { error: null };
});

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: vi.fn(async () => ({ data: { session: { user: { id: 'user-a' } } } })),
      onAuthStateChange: vi.fn((cb: Listener) => {
        listener = cb;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      }),
      signOut,
    },
  },
}));

const { AuthProvider, useAuth } = await import('./AuthProvider');

let currentUser: string | null | undefined;

function Probe({ onReady }: { onReady: (signOut: () => Promise<void>, userId: string | null) => void }) {
  const auth = useAuth();
  onReady(auth.signOut, auth.session?.user.id ?? null);
  return null;
}

describe('AuthProvider', () => {
  beforeEach(() => {
    listener = null;
    signOut.mockClear();
    currentUser = undefined;
    window.localStorage.clear();
  });

  it('limpa o cache quando o usuário da sessão muda', async () => {
    const client = createQueryClient(() => {});
    render(
      <QueryClientProvider client={client}>
        <AuthProvider>
          <Probe onReady={() => {}} />
        </AuthProvider>
      </QueryClientProvider>,
    );
    await waitFor(() => expect(listener).not.toBeNull());
    await act(async () => listener?.('SIGNED_IN', { user: { id: 'user-a' } }));

    client.setQueryData(['team'], ['dado do usuário A']);
    await act(async () => listener?.('SIGNED_IN', { user: { id: 'user-b' } }));
    await waitFor(() => expect(client.getQueryData(['team'])).toBeUndefined());
  });

  it('logout encerra a sessão local e não deixa dados em cache', async () => {
    const client = createQueryClient(() => {});
    let doSignOut: (() => Promise<void>) | null = null;
    render(
      <QueryClientProvider client={client}>
        <AuthProvider>
          <Probe onReady={(fn) => (doSignOut = fn)} />
        </AuthProvider>
      </QueryClientProvider>,
    );
    await waitFor(() => expect(doSignOut).not.toBeNull());
    client.setQueryData(['profile', 'user-a'], { id: 'user-a' });
    await act(async () => doSignOut?.());
    expect(signOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(client.getQueryCache().getAll()).toHaveLength(0);
  });

  it('falha do Auth no logout ainda encerra a sessão local, o cache e as credenciais persistidas', async () => {
    signOut.mockImplementationOnce(async () => {
      throw new Error('rede indisponível');
    });
    window.localStorage.setItem('sb-127-auth-token', '{}');
    window.localStorage.setItem('sb-127-auth-token-code-verifier', 'x');
    window.localStorage.setItem('outra-chave', 'mantida');
    const client = createQueryClient(() => {});
    let doSignOut: (() => Promise<void>) | null = null;
    render(
      <QueryClientProvider client={client}>
        <AuthProvider>
          <Probe
            onReady={(fn, userId) => {
              doSignOut = fn;
              currentUser = userId;
            }}
          />
        </AuthProvider>
      </QueryClientProvider>,
    );
    await waitFor(() => expect(currentUser).toBe('user-a'));
    client.setQueryData(['team'], ['dado interno']);
    await act(async () => doSignOut?.());
    expect(currentUser).toBeNull();
    expect(client.getQueryCache().getAll()).toHaveLength(0);
    expect(window.localStorage.getItem('sb-127-auth-token')).toBeNull();
    expect(window.localStorage.getItem('sb-127-auth-token-code-verifier')).toBeNull();
    expect(window.localStorage.getItem('outra-chave')).toBe('mantida');
  });

  it('conclusão tardia do logout não apaga um novo login', async () => {
    const { supabase } = await import('@/lib/supabase');
    const getSession = vi.mocked(supabase.auth.getSession);
    const client = createQueryClient(() => {});
    let doSignOut: (() => Promise<void>) | null = null;
    render(
      <QueryClientProvider client={client}>
        <AuthProvider>
          <Probe
            onReady={(fn, userId) => {
              doSignOut = fn;
              currentUser = userId;
            }}
          />
        </AuthProvider>
      </QueryClientProvider>,
    );
    await waitFor(() => expect(currentUser).toBe('user-a'));

    // Sessão A encerra; durante a revogação remota, o usuário B entra.
    getSession.mockResolvedValueOnce({ data: { session: { access_token: 'a', user: { id: 'user-a' } } } } as never);
    getSession.mockResolvedValueOnce({ data: { session: { access_token: 'b', user: { id: 'user-b' } } } } as never);
    signOut.mockImplementationOnce(async () => {
      listener?.('SIGNED_OUT', null);
      window.localStorage.setItem('sb-127-auth-token', '{"novo":true}');
      listener?.('SIGNED_IN', { user: { id: 'user-b' } });
      return { error: null };
    });
    await act(async () => doSignOut?.());
    expect(currentUser).toBe('user-b');
    expect(window.localStorage.getItem('sb-127-auth-token')).toBe('{"novo":true}');
  });

  it('nova sessão pode sair enquanto a revogação da anterior está pendente', async () => {
    const { supabase } = await import('@/lib/supabase');
    const getSession = vi.mocked(supabase.auth.getSession);
    const client = createQueryClient(() => {});
    let doSignOut: (() => Promise<void>) | null = null;
    render(
      <QueryClientProvider client={client}>
        <AuthProvider>
          <Probe
            onReady={(fn, userId) => {
              doSignOut = fn;
              currentUser = userId;
            }}
          />
        </AuthProvider>
      </QueryClientProvider>,
    );
    await waitFor(() => expect(currentUser).toBe('user-a'));

    let releaseA: () => void = () => {};
    const sessionA = { data: { session: { access_token: 'a', user: { id: 'user-a' } } } } as never;
    const sessionB = { data: { session: { access_token: 'b', user: { id: 'user-b' } } } } as never;
    const none = { data: { session: null } } as never;
    getSession.mockResolvedValueOnce(sessionA); // início do logout de A
    signOut.mockImplementationOnce(async () => {
      listener?.('SIGNED_OUT', null);
      await new Promise<void>((resolve) => (releaseA = resolve));
      return { error: null };
    });
    const logoutA = doSignOut!();
    await waitFor(() => expect(signOut).toHaveBeenCalledTimes(1));

    // B entra e sai antes de a revogação de A terminar.
    await act(async () => listener?.('SIGNED_IN', { user: { id: 'user-b' } }));
    window.localStorage.setItem('sb-127-auth-token', '{"b":true}');
    getSession.mockResolvedValueOnce(sessionB).mockResolvedValueOnce(none);
    signOut.mockImplementationOnce(async () => {
      window.localStorage.removeItem('sb-127-auth-token');
      listener?.('SIGNED_OUT', null);
      return { error: null };
    });
    await act(async () => doSignOut?.());
    expect(signOut).toHaveBeenCalledTimes(2);
    expect(currentUser).toBeNull();
    expect(window.localStorage.getItem('sb-127-auth-token')).toBeNull();

    getSession.mockResolvedValueOnce(none);
    releaseA();
    await act(async () => logoutA);
    expect(currentUser).toBeNull();
  });
});
