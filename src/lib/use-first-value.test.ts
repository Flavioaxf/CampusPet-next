import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useFirstValue } from './use-first-value';

describe('useFirstValue', () => {
  it('fixa o primeiro valor resolvido mesmo que a reconsulta devolva null (pedido saiu de aprovado)', () => {
    const { result, rerender } = renderHook(({ v }: { v: string | null | undefined }) => useFirstValue(v), {
      initialProps: { v: undefined as string | null | undefined },
    });
    expect(result.current).toBeUndefined();
    rerender({ v: 'pedido-1' });
    expect(result.current).toBe('pedido-1');
    rerender({ v: null });
    expect(result.current).toBe('pedido-1');
    rerender({ v: undefined });
    expect(result.current).toBe('pedido-1');
    rerender({ v: 'pedido-2' });
    expect(result.current).toBe('pedido-1');
  });

  it('continua indefinido enquanto nada foi resolvido', () => {
    const { result, rerender } = renderHook(({ v }: { v: string | null | undefined }) => useFirstValue(v), {
      initialProps: { v: null as string | null | undefined },
    });
    expect(result.current).toBeUndefined();
    rerender({ v: undefined });
    expect(result.current).toBeUndefined();
  });
});
