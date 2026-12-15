import type { Session } from '@supabase/supabase-js';
import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { clearIntentKeys } from '@/lib/intent-keys';
import { resetQueryCache } from '@/lib/query-client';
import { supabase } from '@/lib/supabase';
import { invalidateSession, onLocalSignOut } from './session';

type AuthContextValue = {
  initialized: boolean;
  session: Session | null;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * Mantém a sessão do Supabase Auth e garante que nenhum dado em cache sobreviva
 * a logout, troca de usuário ou invalidação da sessão (decisão E0, 05 §1).
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [session, setSession] = useState<Session | null>(null);
  const [initialized, setInitialized] = useState(false);
  const currentUserId = useRef<string | null>(null);

  useEffect(() => {
    let mounted = true;

    const apply = (next: Session | null) => {
      const nextUserId = next?.user.id ?? null;
      if (currentUserId.current !== nextUserId) {
        currentUserId.current = nextUserId;
        void resetQueryCache(queryClient);
        // Intenções de envio incertas pertencem à sessão anterior (B-18).
        clearIntentKeys();
      }
      if (mounted) setSession(next);
    };

    const { data } = supabase.auth.onAuthStateChange((_event, next) => apply(next));
    // Encerramento local garantido mesmo sem evento SIGNED_OUT do Auth (falha de rede/servidor).
    const stopLocalSignOut = onLocalSignOut(() => apply(null));
    void supabase.auth.getSession().then(({ data: { session: initial } }) => {
      apply(initial);
      if (mounted) setInitialized(true);
    });

    return () => {
      mounted = false;
      data.subscription.unsubscribe();
      stopLocalSignOut();
    };
  }, [queryClient]);

  const signOut = useCallback(async () => {
    await resetQueryCache(queryClient);
    await invalidateSession('signed_out');
  }, [queryClient]);

  const value = useMemo(() => ({ initialized, session, signOut }), [initialized, session, signOut]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth deve ser usado dentro de AuthProvider');
  return ctx;
}
