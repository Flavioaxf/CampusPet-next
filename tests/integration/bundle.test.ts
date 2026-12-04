// RNF-02/T13: o bundle do cliente não contém chaves administrativas. Requer `npm run build` antes.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { execSync } from 'node:child_process';
import { describe, expect, inject, it } from 'vitest';

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

describe('bundle de produção', () => {
  it('não contém chave service_role/secret nem segredo JWT', () => {
    expect(existsSync('dist'), 'execute `npm run build` antes da suíte de integração').toBe(true);
    const env = inject('localEnv');
    const status = execSync('npx supabase status -o env', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    const jwtSecret = status.match(/^JWT_SECRET="?(.*?)"?$/m)?.[1];
    const secrets = [env.serviceKey, jwtSecret].filter((s): s is string => Boolean(s && s.length > 16));
    expect(secrets.length).toBeGreaterThan(0);
    const leaked = files('dist').filter((file) => {
      const content = readFileSync(file, 'utf8');
      return secrets.some((secret) => content.includes(secret));
    });
    expect(leaked).toEqual([]);
  });
});
