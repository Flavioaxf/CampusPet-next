// Allowlist de origens CORS das Edge Functions da aplicação (05 §7).
// Nome padronizado na E3: `APP_ALLOWED_ORIGINS`. `TEAM_ADMIN_ALLOWED_ORIGINS` (nome da E1) segue
// aceito como alternativa de compatibilidade, usada só quando o nome novo não está definido.
export const DEFAULT_ALLOWED_ORIGINS = 'http://127.0.0.1:5173,http://localhost:5173';

export function parseAllowedOrigins(get: (name: string) => string | undefined): string[] {
  const raw = get('APP_ALLOWED_ORIGINS') ?? get('TEAM_ADMIN_ALLOWED_ORIGINS') ?? DEFAULT_ALLOWED_ORIGINS;
  return raw
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
}
