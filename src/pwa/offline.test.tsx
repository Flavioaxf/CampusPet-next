import { createElement, type ReactNode } from 'react';
import { onlineManager, QueryClientProvider, useMutation } from '@tanstack/react-query';
import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createQueryClient } from '@/lib/query-client';
import { PwaNotices } from './PwaNotices';

afterEach(() => onlineManager.setOnline(true));

describe('aviso "Sem conexão"', () => {
  it('aparece sem rede e some quando a conexão volta', () => {
    render(<PwaNotices />);
    expect(screen.queryByText(/Sem conexão\./)).toBeNull();
    act(() => onlineManager.setOnline(false));
    expect(screen.getByRole('status')).toHaveTextContent(
      'Sem conexão. Você pode ler o que já está na tela, mas nada é enviado nem guardado para depois.',
    );
    act(() => onlineManager.setOnline(true));
    expect(screen.queryByText(/Sem conexão\./)).toBeNull();
  });
});

describe('operações sem fila local', () => {
  it('sem rede, a operação falha na hora e não é reenviada sozinha quando a rede volta', async () => {
    const client = createQueryClient(() => {});
    const wrapper = ({ children }: { children: ReactNode }) => createElement(QueryClientProvider, { client }, children);
    const send = vi.fn(async () => {
      throw { message: 'TypeError: Failed to fetch' };
    });
    const { result } = renderHook(() => useMutation({ mutationFn: send }), { wrapper });

    act(() => onlineManager.setOnline(false));
    act(() => result.current.mutate());
    // Não fica pausada esperando a rede: é tentada e termina em erro, nunca em sucesso.
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.isPaused).toBe(false);
    expect(result.current.isSuccess).toBe(false);

    act(() => onlineManager.setOnline(true));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(send).toHaveBeenCalledTimes(1);
    expect(
      client
        .getMutationCache()
        .getAll()
        .filter((m) => m.state.isPaused),
    ).toHaveLength(0);
  });
});
