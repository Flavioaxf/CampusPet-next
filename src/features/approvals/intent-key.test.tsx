import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clearIntentKeys } from '@/lib/intent-keys';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));
const { useIntentKey } = await import('./api');

const payload = { occurred_on: null, cause: 'Causa fictícia', notes: null };

describe('useIntentKey: a chave pertence à intenção, não ao diálogo (B-18)', () => {
  beforeEach(() => clearIntentKeys());

  it('fechar o diálogo e voltar com o mesmo conteúdo reutiliza a chave do envio incerto', () => {
    const first = renderHook(() => useIntentKey('death:proposal:animal-1'));
    const key = first.result.current.keyFor(payload);
    first.unmount();
    const again = renderHook(() => useIntentKey('death:proposal:animal-1'));
    expect(again.result.current.keyFor({ ...payload })).toBe(key);
  });

  it('resposta recebida encerra a intenção: o mesmo conteúdo depois é uma intenção nova', () => {
    const { result } = renderHook(() => useIntentKey('death:proposal:animal-1'));
    const key = result.current.keyFor(payload);
    result.current.reset();
    const other = renderHook(() => useIntentKey('death:proposal:animal-1'));
    expect(other.result.current.keyFor(payload)).not.toBe(key);
  });

  it('conteúdo, operação ou animal diferentes não reutilizam a chave', () => {
    const { result } = renderHook(() => useIntentKey('death:proposal:animal-1'));
    const key = result.current.keyFor(payload);
    expect(result.current.keyFor({ ...payload, cause: 'Outra causa' })).not.toBe(key);
    expect(renderHook(() => useIntentKey('death:proposal:animal-2')).result.current.keyFor(payload)).not.toBe(key);
    expect(renderHook(() => useIntentKey('death:direct:animal-1')).result.current.keyFor(payload)).not.toBe(key);
    expect(renderHook(() => useIntentKey('adoption:proposal:animal-1')).result.current.keyFor(payload)).not.toBe(key);
  });

  it('troca de usuário descarta as intenções incertas da sessão anterior', () => {
    const { result } = renderHook(() => useIntentKey('publication:proposal:animal-1'));
    const key = result.current.keyFor(payload);
    clearIntentKeys();
    expect(result.current.keyFor(payload)).not.toBe(key);
  });
});
