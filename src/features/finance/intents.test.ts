import { beforeEach, describe, expect, it } from 'vitest';
import {
  contentHash,
  intentGeneration,
  intentKeyFor,
  renewIntentKey,
  resetIntentsForTests,
  settleIntent,
  uploadOnce,
} from './intents';

beforeEach(() => resetIntentsForTests());

describe('intenções de lançamento', () => {
  it('retomar A depois de enviar B reutiliza a chave original de A', () => {
    const a = { kind: 'expense', amount: '10.00' };
    const b = { kind: 'expense', amount: '20.00' };
    const keyA = intentKeyFor(a);
    const keyB = intentKeyFor(b);
    expect(keyB).not.toBe(keyA);
    // Resposta de A perdida; usuário reabre e reenvia o mesmo conteúdo.
    expect(intentKeyFor({ kind: 'expense', amount: '10.00' })).toBe(keyA);
  });

  it('após o resultado, o mesmo conteúdo é uma nova intenção', () => {
    const a = { kind: 'expense', amount: '10.00' };
    const key = intentKeyFor(a);
    settleIntent(a, []);
    expect(intentKeyFor(a)).not.toBe(key);
  });

  it('renovar dá chave nova ao mesmo conteúdo e a mantém para a retomada seguinte (B-24)', () => {
    const a = { kind: 'expense', amount: '10.00' };
    const old = intentKeyFor(a);
    const renewed = renewIntentKey(a, old);
    expect(renewed).not.toBe(old);
    expect(intentKeyFor({ kind: 'expense', amount: '10.00' })).toBe(renewed);
  });

  it('retomadas simultâneas da mesma chave encerrada recebem a mesma sucessora, mesmo depois da conclusão de uma delas', () => {
    const a = { kind: 'expense', amount: '10.00' };
    const old = intentKeyFor(a);
    const first = renewIntentKey(a, old);
    expect(renewIntentKey(a, old)).toBe(first);
    // Uma retomada concluiu (resultado recebido); a outra, atrasada, renova a mesma chave antiga.
    settleIntent(a, []);
    expect(renewIntentKey(a, old)).toBe(first);
    // A sucessora encerrada também tem uma única sucessora.
    const second = renewIntentKey(a, first);
    expect(second).not.toBe(first);
    expect(renewIntentKey(a, first)).toBe(second);
  });

  it('resposta atrasada de uma tentativa anterior não encerra a tentativa mais recente', async () => {
    const a = { kind: 'expense', amount: '10.00' };
    const k1 = intentKeyFor(a);
    const k2 = renewIntentKey(a, k1);
    const k3 = renewIntentKey(a, k2);
    let uploads = 0;
    await uploadOnce('hash-1', async () => `arquivo-${++uploads}`);
    // Chega a confirmação de K2 depois de K3 registrada (e com a confirmação de K3 perdida).
    settleIntent(a, ['hash-1'], k2);
    expect(intentKeyFor(a)).toBe(k3);
    // O comprovante continua o mesmo para a retomada de K3.
    await expect(uploadOnce('hash-1', async () => `arquivo-${++uploads}`)).resolves.toBe('arquivo-1');
    // A confirmação de K3 encerra a intenção.
    settleIntent(a, ['hash-1'], k3);
    expect(intentKeyFor(a)).not.toBe(k3);
  });

  it('retomada que renova depois de outra concluir reutiliza o comprovante e a chave sucessora', async () => {
    let uploads = 0;
    const upload = async () => `arquivo-${++uploads}`;
    const a1 = await uploadOnce('hash-1', upload);
    const payload = { kind: 'expense', amount: '10.00', attachment_ids: [a1] };
    const k1 = intentKeyFor(payload);
    // Retomada 1 recebe `pending` de K1 e conclui: chave e comprovante liberados.
    settleIntent(payload, ['hash-1'], k1);
    // O gestor rejeita K1; a retomada 2 reencontra K1 encerrada e renova, criando K2 no servidor,
    // mas a confirmação de K2 se perde.
    const k2 = renewIntentKey(payload, k1, [{ hash: 'hash-1', id: a1 }]);
    // Novo envio do mesmo arquivo: mesmo comprovante, mesmo conteúdo e, logo, K2.
    const again = await uploadOnce('hash-1', upload);
    expect(again).toBe(a1);
    expect(uploads).toBe(1);
    expect(intentKeyFor({ kind: 'expense', amount: '10.00', attachment_ids: [again] })).toBe(k2);
  });

  it('envio iniciado antes da troca de usuário não usa nem repovoa os comprovantes da conta atual', async () => {
    const before = intentGeneration();
    resetIntentsForTests();
    let uploads = 0;
    await expect(uploadOnce('hash-1', async () => `arquivo-${++uploads}`, before)).rejects.toMatchObject({
      code: 'not_authenticated',
    });
    expect(uploads).toBe(0);
    // A nova conta envia o mesmo arquivo como um comprovante seu.
    await expect(uploadOnce('hash-1', async () => `arquivo-${++uploads}`, intentGeneration())).resolves.toBe(
      'arquivo-1',
    );
  });

  it('troca de usuário descarta as sucessoras', () => {
    const a = { kind: 'expense', amount: '10.00' };
    const old = intentKeyFor(a);
    const first = renewIntentKey(a, old);
    resetIntentsForTests();
    expect(renewIntentKey(a, old)).not.toBe(first);
  });

  it('comprovante é reconhecido pelo conteúdo, não pelos metadados', async () => {
    const one = new File(['conteúdo A'], 'recibo.pdf', { type: 'application/pdf', lastModified: 1 });
    const other = new File(['conteúdo B'], 'recibo.pdf', { type: 'application/pdf', lastModified: 1 });
    const h1 = await contentHash(one);
    const h2 = await contentHash(other);
    expect(h1).not.toBe(h2);
    expect(await uploadOnce(h1, async () => 'id-1')).toBe('id-1');
    expect(await uploadOnce(h1, async () => 'id-x')).toBe('id-1');
    expect(await uploadOnce(h2, async () => 'id-2')).toBe('id-2');
    settleIntent({}, [h1]);
    expect(await uploadOnce(h1, async () => 'id-3')).toBe('id-3');
  });

  it('retomada durante um envio em andamento aguarda o mesmo envio (um único comprovante)', async () => {
    let calls = 0;
    let finish: (id: string) => void = () => undefined;
    const upload = () => {
      calls += 1;
      return new Promise<string>((resolve) => {
        finish = resolve;
      });
    };
    const first = uploadOnce('h', upload);
    const second = uploadOnce('h', upload);
    finish('id-unico');
    expect(await first).toBe('id-unico');
    expect(await second).toBe('id-unico');
    expect(calls).toBe(1);
  });

  it('falha no envio libera o conteúdo para nova tentativa', async () => {
    await expect(uploadOnce('h', () => Promise.reject(new Error('rede')))).rejects.toThrow('rede');
    expect(await uploadOnce('h', async () => 'id-novo')).toBe('id-novo');
  });
});
