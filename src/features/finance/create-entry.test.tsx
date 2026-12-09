import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = { approval_id: string; replayed: boolean; status: string };

const getSession = vi.fn();
const invoke = vi.fn();
const calls: { name: string; key: string; authorization: string | undefined }[] = [];
let responses: (() => Promise<Row>)[] = [];

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { getSession: () => getSession() },
    functions: { invoke: (...args: unknown[]) => invoke(...args) },
    rpc: (name: string, args: { p_request_key: string }) => {
      const call = { name, key: args.p_request_key, authorization: undefined as string | undefined };
      calls.push(call);
      const next = responses.shift();
      const builder = {
        setHeader(header: string, value: string) {
          if (header === 'Authorization') call.authorization = value;
          return builder;
        },
        then(resolve: (r: { data: unknown; error: null }) => unknown, reject: (e: unknown) => unknown) {
          if (!next) return Promise.resolve({ data: 'entry-1', error: null }).then(resolve, reject);
          return next().then((row) => resolve({ data: [row], error: null }), reject);
        },
      };
      return builder;
    },
  },
}));
const { originSession, uploadAttachment, useCreateEntry } = await import('./api');

const session = (userId: string, token: string) => ({
  data: { session: { user: { id: userId }, access_token: token } },
});
const ORIGIN = { userId: 'user-a', bearer: 'Bearer token-a' };

function render(isManager = false) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return renderHook(() => useCreateEntry(isManager), { wrapper }).result.current;
}

const input = (renewKey: (closed: string) => string) => ({
  payload: { kind: 'expense', amount: '10.00', attachment_ids: ['arquivo-1'] },
  key: 'key-original',
  origin: ORIGIN,
  renewKey,
});
const intent = (key: string) => ({ name: 'approval_submit_intent', key, authorization: 'Bearer token-a' });

describe('useCreateEntry: proposta do voluntário com o padrão da B-18 (B-24)', () => {
  beforeEach(() => {
    calls.length = 0;
    responses = [];
    getSession.mockReset();
    invoke.mockReset();
  });

  it('proposta criada agora: um único envio com intenção, com a credencial da sessão de origem', async () => {
    getSession.mockResolvedValue(session('user-a', 'token-a-renovado'));
    responses = [async () => ({ approval_id: 'p1', replayed: false, status: 'pending' })];
    const renewKey = vi.fn(() => 'key-nova');
    await expect(render().mutateAsync(input(renewKey))).resolves.toMatchObject({ outcome: 'pending' });
    expect(calls).toEqual([intent('key-original')]);
    expect(renewKey).not.toHaveBeenCalled();
  });

  it('reenvio de proposta pendente não renova a chave', async () => {
    getSession.mockResolvedValue(session('user-a', 'token-a'));
    responses = [async () => ({ approval_id: 'p1', replayed: true, status: 'pending' })];
    const renewKey = vi.fn(() => 'key-nova');
    await expect(render().mutateAsync(input(renewKey))).resolves.toMatchObject({ outcome: 'pending' });
    expect(calls).toHaveLength(1);
    expect(renewKey).not.toHaveBeenCalled();
  });

  it.each(['rejected', 'cancelled'])(
    'proposta %s antes do reenvio: chave nova, com a credencial de origem',
    async (status) => {
      getSession.mockResolvedValue(session('user-a', 'token-a'));
      responses = [
        async () => ({ approval_id: 'p1', replayed: true, status }),
        async () => ({ approval_id: 'p2', replayed: false, status: 'pending' }),
      ];
      const renewKey = vi.fn(() => 'key-nova');
      await expect(render().mutateAsync(input(renewKey))).resolves.toMatchObject({ outcome: 'pending' });
      expect(renewKey).toHaveBeenCalledWith('key-original');
      expect(calls).toEqual([intent('key-original'), intent('key-nova')]);
    },
  );

  it('sucessora já usada por outra retomada e também encerrada: segue a cadeia sem repetir chave', async () => {
    getSession.mockResolvedValue(session('user-a', 'token-a'));
    responses = [
      async () => ({ approval_id: 'p1', replayed: true, status: 'rejected' }),
      async () => ({ approval_id: 'p2', replayed: true, status: 'cancelled' }),
      async () => ({ approval_id: 'p3', replayed: false, status: 'pending' }),
    ];
    const chain: Record<string, string> = { 'key-original': 'key-2', 'key-2': 'key-3' };
    await expect(render().mutateAsync(input((closed) => chain[closed]!))).resolves.toMatchObject({
      outcome: 'pending',
    });
    expect(calls).toEqual([intent('key-original'), intent('key-2'), intent('key-3')]);
  });

  it.each([
    ['pending', 'pending'],
    ['approved', 'approved'],
  ])('resposta da última renovação permitida é avaliada (%s)', async (status, outcome) => {
    getSession.mockResolvedValue(session('user-a', 'token-a'));
    responses = [
      async () => ({ approval_id: 'p1', replayed: true, status: 'rejected' }),
      async () => ({ approval_id: 'p2', replayed: true, status: 'rejected' }),
      async () => ({ approval_id: 'p3', replayed: true, status: 'cancelled' }),
      async () => ({ approval_id: 'p4', replayed: true, status }),
    ];
    let n = 1;
    await expect(render().mutateAsync(input(() => `key-${++n}`))).resolves.toEqual({ outcome, key: 'key-4' });
    expect(calls).toHaveLength(4);
  });

  it('cadeia além do limite: falha sem novo envio', async () => {
    getSession.mockResolvedValue(session('user-a', 'token-a'));
    responses = Array.from({ length: 4 }, (_, i) => async () => ({
      approval_id: `p${i}`,
      replayed: true,
      status: 'rejected',
    }));
    let n = 1;
    await expect(render().mutateAsync(input(() => `key-${++n}`))).rejects.toMatchObject({ code: 'unexpected' });
    expect(calls).toHaveLength(4);
  });

  it('chave efetivamente usada vem na resposta, para encerrar só a tentativa confirmada', async () => {
    getSession.mockResolvedValue(session('user-a', 'token-a'));
    responses = [
      async () => ({ approval_id: 'p1', replayed: true, status: 'rejected' }),
      async () => ({ approval_id: 'p2', replayed: false, status: 'pending' }),
    ];
    await expect(render().mutateAsync(input(() => 'key-2'))).resolves.toEqual({ outcome: 'pending', key: 'key-2' });
  });

  it('sucessora reencontrada pendente (outra retomada já a criou): nenhuma proposta nova', async () => {
    getSession.mockResolvedValue(session('user-a', 'token-a'));
    responses = [
      async () => ({ approval_id: 'p1', replayed: true, status: 'rejected' }),
      async () => ({ approval_id: 'p2', replayed: true, status: 'pending' }),
    ];
    await expect(render().mutateAsync(input(() => 'key-2'))).resolves.toMatchObject({ outcome: 'pending' });
    expect(calls).toHaveLength(2);
  });

  it('proposta já aprovada: nada é reenviado, para não duplicar o lançamento', async () => {
    getSession.mockResolvedValue(session('user-a', 'token-a'));
    responses = [async () => ({ approval_id: 'p1', replayed: true, status: 'approved' })];
    const renewKey = vi.fn(() => 'key-nova');
    await expect(render().mutateAsync(input(renewKey))).resolves.toMatchObject({ outcome: 'approved' });
    expect(calls).toHaveLength(1);
    expect(renewKey).not.toHaveBeenCalled();
  });

  it('conta trocada durante a preparação dos comprovantes: nada é enviado', async () => {
    getSession.mockResolvedValue(session('user-b', 'token-b'));
    await expect(render().mutateAsync(input(() => 'key-nova'))).rejects.toMatchObject({ code: 'not_authenticated' });
    expect(calls).toHaveLength(0);
  });

  it('conta trocada com a primeira resposta retida: nenhum envio novo nem chave nova', async () => {
    getSession.mockResolvedValueOnce(session('user-a', 'token-a'));
    let release!: () => void;
    responses = [
      () =>
        new Promise<Row>((resolve) => {
          release = () => resolve({ approval_id: 'p1', replayed: true, status: 'rejected' });
        }),
    ];
    const renewKey = vi.fn(() => 'key-nova');
    const pending = render().mutateAsync(input(renewKey));
    await vi.waitFor(() => expect(calls).toHaveLength(1));
    getSession.mockResolvedValue(session('user-b', 'token-b'));
    release();
    await expect(pending).rejects.toMatchObject({ code: 'not_authenticated' });
    expect(calls).toHaveLength(1);
    expect(renewKey).not.toHaveBeenCalled();
  });

  it('gestor continua confirmando direto, com a credencial de origem e sem passar pela central', async () => {
    getSession.mockResolvedValue(session('user-a', 'token-a'));
    await expect(render(true).mutateAsync(input(() => 'key-nova'))).resolves.toMatchObject({
      outcome: 'confirmed',
      key: 'key-original',
    });
    expect(calls).toEqual([{ name: 'finance_entry_create', key: 'key-original', authorization: 'Bearer token-a' }]);
  });
});

describe('sessão de origem do envio de lançamento (B-24)', () => {
  beforeEach(() => {
    getSession.mockReset();
    invoke.mockReset();
  });

  it('sem sessão no início: o envio não começa', async () => {
    getSession.mockResolvedValue({ data: { session: null } });
    await expect(originSession()).rejects.toMatchObject({ code: 'not_authenticated' });
  });

  it('comprovante enviado com a credencial capturada no início, não com a da aba no momento', async () => {
    invoke.mockResolvedValue({ data: { attachment_id: 'arquivo-1' }, error: null });
    await expect(uploadAttachment(new Blob(['%PDF-fictício']), ORIGIN)).resolves.toBe('arquivo-1');
    expect(invoke.mock.calls[0]![1]).toMatchObject({ headers: { Authorization: 'Bearer token-a' } });
  });
});
