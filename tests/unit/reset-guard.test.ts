import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { resetLocalDatabase } from '../support/local-supabase';
import { decideReset, readResetTarget, type ResetTarget } from '../support/reset-guard';
import { toTestIdentity } from '../support/test-identity';

// Nenhum caso executa reset de verdade: o comando é substituído por um espião.
const isolated: ResetTarget = {
  projectId: 'campuspet-next-iso',
  apiUrl: 'http://127.0.0.1:55321',
  dbUrl: 'postgresql://postgres:x@127.0.0.1:55322/postgres',
  isolatedContainerPort: '55322',
};
const demo: ResetTarget = {
  projectId: 'campuspet-next',
  apiUrl: 'http://127.0.0.1:54321',
  dbUrl: 'postgresql://postgres:x@127.0.0.1:54322/postgres',
  isolatedContainerPort: '55322',
};

describe('proteção do reset dos testes', () => {
  it('libera o reset no isolado', () => {
    const run = vi.fn();
    resetLocalDatabase(isolated, run);
    expect(run).toHaveBeenCalledExactlyOnceWith('npx supabase db reset --local');
  });

  it('recusa a demonstração antes de executar qualquer comando', () => {
    const run = vi.fn();
    expect(() => resetLocalDatabase(demo, run)).toThrow(/RECUSADO: projeto "campuspet-next" não é o isolado/);
    expect(run).not.toHaveBeenCalled();
  });

  it('mudar só a pasta não basta: projeto isolado apontando para o banco da demonstração é recusado', () => {
    const run = vi.fn();
    const mixed = { ...demo, projectId: 'campuspet-next-iso' };
    expect(() => resetLocalDatabase(mixed, run)).toThrow(/API em 127\.0\.0\.1:54321/);
    expect(run).not.toHaveBeenCalled();
  });

  it('recusa quando a porta do banco não pertence ao contêiner isolado', () => {
    expect(decideReset({ ...isolated, isolatedContainerPort: null })).toMatchObject({ allowed: false });
  });

  it('recusa destino não identificado (sem configuração, sem status ou endereço remoto)', () => {
    expect(decideReset({ ...isolated, projectId: null })).toMatchObject({ allowed: false });
    expect(decideReset({ ...isolated, apiUrl: null, dbUrl: null })).toMatchObject({ allowed: false });
    expect(decideReset({ ...isolated, dbUrl: 'postgresql://u:p@db.exemplo.test:55322/postgres' })).toMatchObject({
      allowed: false,
    });
  });

  it('indicadores de CI não liberam o reset: demonstração e destino desconhecido seguem recusados', () => {
    const ci = { ...process.env, CI: 'true', GITHUB_ACTIONS: 'true' };
    const dir = mkdtempSync(join(tmpdir(), 'reset-guard-'));
    try {
      // Pasta sem configuração do Supabase: nada identifica o destino, mesmo com CI=true.
      const unknown = readResetTarget(ci, dir);
      expect(unknown.projectId).toBeNull();
      expect(decideReset(unknown)).toMatchObject({ allowed: false });
      // Pasta com a configuração da demonstração: recusada pelo projeto, mesmo com CI=true.
      mkdirSync(join(dir, 'supabase'));
      writeFileSync(join(dir, 'supabase', 'config.jsonc'), '{\n  "project_id": "campuspet-next",\n}\n');
      const demoTarget = readResetTarget(ci, dir);
      expect(demoTarget.projectId).toBe('campuspet-next');
      const run = vi.fn();
      expect(() => resetLocalDatabase(demoTarget, run)).toThrow(/RECUSADO/);
      expect(run).not.toHaveBeenCalled();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);
});

describe('identidade do Supabase de testes no CI', () => {
  it('troca projeto e portas da configuração versionada pela identidade aceita pela proteção', () => {
    const config = readFileSync(join(process.cwd(), 'supabase', 'config.jsonc'), 'utf8');
    const test = toTestIdentity(config);
    expect(test).toContain('"project_id": "campuspet-next-iso"');
    expect(test).not.toMatch(/\b543\d\d\b/);
    expect(test).toMatch(/"port": 55321/);
    expect(test).toMatch(/"port": 55322/);
    expect(test).toContain('"APP_PUBLIC_API_URL": "http://127.0.0.1:55321"');
  });

  it('falha em vez de seguir com uma configuração que não reconhece', () => {
    expect(() => toTestIdentity('{ "project_id": "outro" }')).toThrow(/não aplicada/);
  });
});
