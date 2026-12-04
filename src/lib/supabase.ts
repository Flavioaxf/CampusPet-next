import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database';
// Deve ser importado antes de createClient: captura o retorno de convite/recuperação da URL.
import { confirmAuthCallback } from './auth-callback';

const url = import.meta.env.VITE_SUPABASE_URL;
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

if (!url || !publishableKey) {
  throw new Error('Configuração ausente: defina VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY (ver .env.example).');
}

/**
 * Cliente do navegador: usa apenas a URL e a chave publicável.
 * Chaves administrativas nunca são carregadas no frontend (RNF-02).
 */
export const supabase = createClient<Database>(url, publishableKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

// Registrado de forma síncrona após createClient, antes de o SDK emitir o evento do retorno da URL.
supabase.auth.onAuthStateChange((event, session) => confirmAuthCallback(event, session?.access_token));
