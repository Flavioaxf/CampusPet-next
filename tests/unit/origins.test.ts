// Allowlist de origens das Edge Functions (supabase/functions/_shared/origins.ts), testada sem Deno.
import { describe, expect, it } from 'vitest';
import { DEFAULT_ALLOWED_ORIGINS, parseAllowedOrigins } from '../../supabase/functions/_shared/origins';

const env = (vars: Record<string, string>) => (name: string) => vars[name];

describe('parseAllowedOrigins', () => {
  it('usa APP_ALLOWED_ORIGINS, com espaços e vazios removidos', () => {
    expect(parseAllowedOrigins(env({ APP_ALLOWED_ORIGINS: ' https://a.test , ,https://b.test' }))).toEqual([
      'https://a.test',
      'https://b.test',
    ]);
  });

  it('prefere o nome novo ao nome da E1', () => {
    expect(
      parseAllowedOrigins(
        env({ APP_ALLOWED_ORIGINS: 'https://novo.test', TEAM_ADMIN_ALLOWED_ORIGINS: 'https://antigo.test' }),
      ),
    ).toEqual(['https://novo.test']);
  });

  it('aceita o nome da E1 como compatibilidade e cai nas origens locais sem configuração', () => {
    expect(parseAllowedOrigins(env({ TEAM_ADMIN_ALLOWED_ORIGINS: 'https://antigo.test' }))).toEqual([
      'https://antigo.test',
    ]);
    expect(parseAllowedOrigins(env({}))).toEqual(DEFAULT_ALLOWED_ORIGINS.split(','));
  });
});
