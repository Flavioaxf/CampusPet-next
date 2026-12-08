import { describe, expect, it, vi } from 'vitest';
import { resetLocalDatabase } from '../support/local-supabase';
import { decideReset, type ResetTarget } from '../support/reset-guard';

// Nenhum caso executa reset de verdade: o comando é substituído por um espião.
const isolated: ResetTarget = {
  projectId: 'campuspet-next-iso',
  apiUrl: 'http://127.0.0.1:55321',
  dbUrl: 'postgresql://postgres:x@127.0.0.1:55322/postgres',
  isolatedContainerPort: '55322',
  ci: false,
};
const demo: ResetTarget = {
  projectId: 'campuspet-next',
  apiUrl: 'http://127.0.0.1:54321',
  dbUrl: 'postgresql://postgres:x@127.0.0.1:54322/postgres',
  isolatedContainerPort: '55322',
  ci: false,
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

  it('o runner descartável do GitHub Actions é a única outra exceção', () => {
    expect(decideReset({ ...demo, ci: true })).toMatchObject({ allowed: true });
  });
});
