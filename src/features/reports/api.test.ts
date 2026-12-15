import { createElement, type ReactNode } from 'react';
import { onlineManager, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { createQueryClient } from '@/lib/query-client';
import { useFinanceReport } from './api';

// Banco simulado: cada consulta devolve o valor líquido vigente naquele momento.
const db = vi.hoisted(() => ({ net: '120.00', calls: 0 }));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: () => ({
      abortSignal: async () => {
        db.calls += 1;
        return { data: [{ kind: 'expense', category_id: 'c1', category_name: 'Ração', net: db.net }], error: null };
      },
    }),
  },
}));

describe('relatórios network-only', () => {
  it('reaberto dentro dos 30 s do cliente: consulta de novo e não reaproveita o resultado anterior', async () => {
    // Mesmo cliente do aplicativo (staleTime padrão de 30 s), para provar que o relatório não o herda.
    const client = createQueryClient(() => {});
    const wrapper = ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client }, children);
    const open = () => renderHook(() => useFinanceReport('2026-12-01', '2026-12-07', null, true), { wrapper });

    const first = open();
    await waitFor(() => expect(first.result.current.data?.[0]?.net).toBe('120.00'));
    first.unmount();

    // Estorno confirmado enquanto o gestor estava em outra tela (o descarte do cache ocorre logo
    // após a saída; aqui, um ciclo do relógio).
    db.net = '0.00';
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(client.getQueryCache().findAll({ queryKey: ['reports'] })).toHaveLength(0);

    const second = open();
    // Ao voltar não há dado antigo em cache: a tela fica em carregamento, sem tabela nem CSV.
    expect(second.result.current.data).toBeUndefined();
    expect(second.result.current.isPending).toBe(true);
    await waitFor(() => expect(second.result.current.data?.[0]?.net).toBe('0.00'));
    expect(db.calls).toBe(2);
    second.unmount();
  });

  it('sem conexão: a consulta fica pausada (estado tratado na tela) e não chega ao banco', async () => {
    const client = createQueryClient(() => {});
    const wrapper = ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client }, children);
    const calls = db.calls;
    onlineManager.setOnline(false);
    try {
      const view = renderHook(() => useFinanceReport('2026-11-01', '2026-11-30', null, true), { wrapper });
      await waitFor(() => expect(view.result.current.fetchStatus).toBe('paused'));
      expect(view.result.current.data).toBeUndefined();
      expect(view.result.current.isFetching).toBe(false);
      expect(db.calls).toBe(calls);
      view.unmount();
    } finally {
      onlineManager.setOnline(true);
    }
  });
});
