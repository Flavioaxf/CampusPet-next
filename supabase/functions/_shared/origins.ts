// Allowlist de origens CORS das Edge Functions da aplicação (05 §7).
// Variável `APP_ALLOWED_ORIGINS`. O nome da E1, `TEAM_ADMIN_ALLOWED_ORIGINS`, deixou de ser aceito
// na E7 (B-12): sem a variável, valem só as origens locais de desenvolvimento.
export const DEFAULT_ALLOWED_ORIGINS = 'http://127.0.0.1:5173,http://localhost:5173';

export function parseAllowedOrigins(get: (name: string) => string | undefined): string[] {
  const raw = get('APP_ALLOWED_ORIGINS') ?? DEFAULT_ALLOWED_ORIGINS;
  return raw
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
}
