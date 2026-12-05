import { focusManager, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueryClient } from '@/lib/query-client';

// Pedidos aprovados fictícios de um animal, servidos em páginas como `adoption_request_list`.
let rows: Array<{ id: string; total_count: number }> = [];
const rpc = vi.fn((_name: string, args: { p_limit: number; p_offset: number }) => ({
  abortSignal: async () => ({
    data: rows.slice(args.p_offset, args.p_offset + args.p_limit),
    error: null,
  }),
}));
vi.mock('@/lib/supabase', () => ({ supabase: { rpc } }));

const { useApprovedRequest, PAGE_SIZE } = await import('./api');

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={createQueryClient(() => {})}>{children}</QueryClientProvider>
);
const make = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `pedido-${i}`, total_count: n }));

describe('useApprovedRequest', () => {
  beforeEach(() => rpc.mockClear());

  it('encontra o pedido aprovado fora da primeira página', async () => {
    rows = make(PAGE_SIZE + 5);
    const { result } = renderHook(() => useApprovedRequest('animal-1', `pedido-${PAGE_SIZE + 2}`), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.id).toBe(`pedido-${PAGE_SIZE + 2}`);
    expect(rpc).toHaveBeenCalledTimes(2);
  });

  it('devolve null quando o pedido não está mais aprovado, sem buscar além do total', async () => {
    rows = make(PAGE_SIZE + 5);
    const { result } = renderHook(() => useApprovedRequest('animal-1', 'pedido-inexistente'), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toBeNull();
    expect(rpc).toHaveBeenCalledTimes(2);
  });

  it('não reconsulta ao voltar o foco (o formulário aberto não é desmontado)', async () => {
    rows = make(3);
    const { result } = renderHook(() => useApprovedRequest('animal-1', 'pedido-1'), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const calls = rpc.mock.calls.length;
    await act(async () => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    expect(rpc).toHaveBeenCalledTimes(calls);
    expect(result.current.data?.id).toBe('pedido-1');
  });

  it('não consulta sem pedido escolhido', () => {
    rows = make(3);
    renderHook(() => useApprovedRequest('animal-1', undefined), { wrapper });
    expect(rpc).not.toHaveBeenCalled();
  });
});
