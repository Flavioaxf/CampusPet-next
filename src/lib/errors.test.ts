import { describe, expect, it } from 'vitest';
import { isAuthorizationError, toAppError } from './errors';

describe('toAppError', () => {
  it('mapeia códigos estáveis das RPCs para mensagens em português', () => {
    expect(toAppError({ message: 'last_active_manager', code: 'PT409' }).message).toMatch(/gestor ativo/);
    expect(toAppError({ message: 'version_conflict' }).code).toBe('version_conflict');
  });

  it('trata permissão negada do PostgreSQL como falta de autorização', () => {
    const error = toAppError({ code: '42501', message: 'permission denied for function team_list' });
    expect(error.code).toBe('not_authorized');
    expect(isAuthorizationError(error)).toBe(true);
  });

  it('não expõe mensagens internas desconhecidas', () => {
    const error = toAppError({ message: 'duplicate key value violates unique constraint "profiles_pkey"' });
    expect(error.code).toBe('unexpected');
    expect(error.message).not.toContain('profiles_pkey');
  });
});
