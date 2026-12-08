import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = { approval_id: string; replayed: boolean; status: string };

const getSession = vi.fn();
const calls: { key: string; authorization: string | undefined }[] = [];
let responses: (() => Promise<Row>)[] = [];

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { getSession: () => getSession() },
    rpc: (_name: string, args: { p_request_key: string }) => {
      const call = { key: args.p_request_key, authorization: undefined as string | undefined };
      calls.push(call);
      const next = responses.shift()!;
      const builder = {
        setHeader(name: string, value: string) {
          if (name === 'Authorization') call.authorization = value;
          return builder;
        },
        then(resolve: (r: { data: Row[]; error: null }) => unknown, reject: (e: unknown) => unknown) {
          return next().then((row) => resolve({ data: [row], error: null }), reject);
        },
      };
      return builder;
    },
  },
}));
const { useSubmitApproval } = await import('./api');

const session = (userId: string, token: string) => ({
  data: { session: { user: { id: userId }, access_token: token } },
});

function render() {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook(() => useSubmitApproval(), { wrapper }).result.current;
}

const input = (renewKey: () => string) => ({
  type: 'adoption' as const,
  animalId: 'animal-1',
  payload: { adopter_name: 'Pessoa Fictícia' },
  key: 'key-original',
  renewKey,
});

describe('useSubmitApproval: envio vinculado à sessão que o iniciou (B-18)', () => {
  beforeEach(() => {
    calls.length = 0;
    responses = [];
    getSession.mockReset();
  });

  it('proposta criada agora: um único envio, com a credencial da sessão de origem', async () => {
    getSession.mockResolvedValue(session('user-a', 'token-a'));
    responses = [async () => ({ approval_id: 'p1', replayed: false, status: 'pending' })];
    const renewKey = vi.fn(() => 'key-nova');
    await expect(render().mutateAsync(input(renewKey))).resolves.toBe('p1');
    expect(calls).toEqual([{ key: 'key-original', authorization: 'Bearer token-a' }]);
    expect(renewKey).not.toHaveBeenCalled();
  });

  it('reenvio de proposta pendente não renova a chave', async () => {
    getSession.mockResolvedValue(session('user-a', 'token-a'));
    responses = [async () => ({ approval_id: 'p1', replayed: true, status: 'pending' })];
    const renewKey = vi.fn(() => 'key-nova');
    await expect(render().mutateAsync(input(renewKey))).resolves.toBe('p1');
    expect(calls).toHaveLength(1);
    expect(renewKey).not.toHaveBeenCalled();
  });

  it('proposta encerrada na mesma sessão: chave nova, ainda com a credencial de origem', async () => {
    getSession.mockResolvedValue(session('user-a', 'token-a'));
    responses = [
      async () => ({ approval_id: 'p1', replayed: true, status: 'cancelled' }),
      async () => ({ approval_id: 'p2', replayed: false, status: 'pending' }),
    ];
    await expect(render().mutateAsync(input(() => 'key-nova'))).resolves.toBe('p2');
    expect(calls).toEqual([
      { key: 'key-original', authorization: 'Bearer token-a' },
      { key: 'key-nova', authorization: 'Bearer token-a' },
    ]);
  });

  it('conta trocada com a primeira resposta retida: nenhum envio novo nem chave nova', async () => {
    getSession.mockResolvedValueOnce(session('user-a', 'token-a'));
    let release!: () => void;
    responses = [
      () =>
        new Promise<Row>((resolve) => {
          release = () => resolve({ approval_id: 'p1', replayed: true, status: 'cancelled' });
        }),
    ];
    const renewKey = vi.fn(() => 'key-nova');
    const pending = render().mutateAsync(input(renewKey));
    await vi.waitFor(() => expect(calls).toHaveLength(1));
    // Saída da conta A e entrada da conta B enquanto a resposta está em trânsito.
    getSession.mockResolvedValue(session('user-b', 'token-b'));
    release();
    await expect(pending).rejects.toMatchObject({ code: 'not_authenticated' });
    expect(calls).toEqual([{ key: 'key-original', authorization: 'Bearer token-a' }]);
    expect(renewKey).not.toHaveBeenCalled();
  });

  it('sem sessão: nada é enviado', async () => {
    getSession.mockResolvedValue({ data: { session: null } });
    await expect(render().mutateAsync(input(() => 'key-nova'))).rejects.toMatchObject({ code: 'not_authenticated' });
    expect(calls).toHaveLength(0);
  });
});
