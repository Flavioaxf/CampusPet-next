import { beforeEach, describe, expect, it } from 'vitest';
import { contentHash, intentKeyFor, resetIntentsForTests, settleIntent, uploadOnce } from './intents';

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
