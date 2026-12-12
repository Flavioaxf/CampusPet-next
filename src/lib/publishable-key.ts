/**
 * Formato da chave publicável do Supabase (`sb_publishable_…`). O build recusa uma chave fora dele
 * (B-38): no piloto, uma chave com `<`, `>` e um ponto copiados da instrução foi para o bundle e o app
 * só falhou em uso, com 401. Só o formato é conferido; a conferência da chave exata contra a API
 * continua no roteiro do piloto (docs/18, 5.1a).
 */
export const PUBLISHABLE_KEY_PATTERN = /^sb_publishable_[A-Za-z0-9_-]+$/;

/** Devolve o motivo da recusa, sem repetir o valor da chave, ou `null` se o formato é válido. */
export function publishableKeyProblem(key: string | undefined): string | null {
  if (!key) return 'VITE_SUPABASE_PUBLISHABLE_KEY não definida (ver .env.example).';
  if (!PUBLISHABLE_KEY_PATTERN.test(key))
    return 'VITE_SUPABASE_PUBLISHABLE_KEY fora do formato sb_publishable_… (só letras, números, "_" e "-"). Copie a chave exata, sem <, >, aspas, espaços ou pontos.';
  return null;
}
