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

  it('o nome da E1 não é mais aceito (B-12): sem APP_ALLOWED_ORIGINS, só as origens locais', () => {
    expect(parseAllowedOrigins(env({ TEAM_ADMIN_ALLOWED_ORIGINS: 'https://antigo.test' }))).toEqual(
      DEFAULT_ALLOWED_ORIGINS.split(','),
    );
    expect(
      parseAllowedOrigins(
        env({ APP_ALLOWED_ORIGINS: 'https://novo.test', TEAM_ADMIN_ALLOWED_ORIGINS: 'https://antigo.test' }),
      ),
    ).toEqual(['https://novo.test']);
    expect(parseAllowedOrigins(env({}))).toEqual(DEFAULT_ALLOWED_ORIGINS.split(','));
  });
});
