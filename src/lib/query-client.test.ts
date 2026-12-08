import { describe, expect, it, vi } from 'vitest';
import { AppError } from './errors';
import { createQueryClient, resetQueryCache } from './query-client';

describe('query client', () => {
  it('cancela consultas pendentes e limpa todo o cache no reset', async () => {
    const client = createQueryClient(() => {});
    client.setQueryData(['team'], [{ id: '1' }]);
    let aborted = false;
    const pending = client.fetchQuery({
      queryKey: ['profile', 'u1'],
      queryFn: ({ signal }) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => {
            aborted = true;
            reject(new Error('aborted'));
          });
        }),
    });
    await resetQueryCache(client);
    await expect(pending).rejects.toBeDefined();
    expect(aborted).toBe(true);
    expect(client.getQueryCache().getAll()).toHaveLength(0);
    expect(client.getQueryData(['team'])).toBeUndefined();
  });

  it('consulta iniciada durante o reset não é apagada (tela seguinte não fica carregando)', async () => {
    const client = createQueryClient(() => {});
    void client
      .fetchQuery({
        queryKey: ['antiga'],
        queryFn: ({ signal }) => new Promise((_r, reject) => signal.addEventListener('abort', reject)),
      })
      .catch(() => {});
    const reset = resetQueryCache(client);
    // A tela seguinte começa a consultar antes de o cancelamento terminar.
    const next = client.fetchQuery({ queryKey: ['painel'], queryFn: async () => 'dados do novo usuário' });
    await reset;
    await expect(next).resolves.toBe('dados do novo usuário');
    expect(client.getQueryData(['painel'])).toBe('dados do novo usuário');
    expect(client.getQueryData(['antiga'])).toBeUndefined();
  });

  it('invalida a sessão em erro de autorização e não repete a consulta', async () => {
    const onInvalid = vi.fn();
    const client = createQueryClient(onInvalid);
    const queryFn = vi.fn().mockRejectedValue(new AppError('not_authorized'));
    await expect(client.fetchQuery({ queryKey: ['x'], queryFn })).rejects.toBeInstanceOf(AppError);
    expect(onInvalid).toHaveBeenCalledTimes(1);
    expect(queryFn).toHaveBeenCalledTimes(1);
  });

  it('não invalida a sessão em erros comuns', async () => {
    const onInvalid = vi.fn();
    const client = createQueryClient(onInvalid);
    await expect(
      client.fetchQuery({
        queryKey: ['y'],
        queryFn: () => Promise.reject(new AppError('version_conflict')),
        retry: false,
      }),
    ).rejects.toBeDefined();
    expect(onInvalid).not.toHaveBeenCalled();
  });
});
