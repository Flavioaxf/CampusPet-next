import { describe, expect, it, vi } from 'vitest';
import { cleanReceiptImage } from '@/lib/receipt-image';
import {
  addPicked,
  createPicked,
  findEquals,
  formatFileSize,
  prepareUpload,
  removePicked,
  type PickedFile,
} from './attachments';

const file = (name: string, size = 10, lastModified = 1, fill = 0) =>
  new File([new Uint8Array(size).fill(fill)], name, { type: 'application/pdf', lastModified });

async function add(current: PickedFile[], incoming: File[], max = 5) {
  return addPicked(current, incoming.map(createPicked), max, await findEquals(current, incoming));
}

describe('lista de comprovantes escolhidos', () => {
  it('cada escolha acrescenta arquivos e preserva os anteriores', async () => {
    const first = await add([], [file('a.pdf')]);
    const second = await add(first.next, [file('b.pdf'), file('c.pdf')]);
    expect(second.next.map((p) => p.file.name)).toEqual(['a.pdf', 'b.pdf', 'c.pdf']);
    expect(second.next[0]).toBe(first.next[0]);
  });

  it('escolher de novo o mesmo arquivo não duplica', async () => {
    const first = await add([], [file('a.pdf')]);
    const again = await add(first.next, [file('a.pdf')]);
    expect(again.next).toHaveLength(1);
    expect(again.duplicates).toEqual(['a.pdf']);
    // Repetido dentro da mesma escolha também conta uma vez só.
    expect((await add([], [file('x.pdf'), file('x.pdf')])).next).toHaveLength(1);
  });

  it('mesmos nome, tamanho e data com conteúdo diferente são comprovantes distintos', async () => {
    const first = await add([], [file('nota.pdf', 10, 1, 1)]);
    const other = await add(first.next, [file('nota.pdf', 10, 1, 2)]);
    expect(other.next).toHaveLength(2);
    expect(other.duplicates).toEqual([]);
  });

  it('repetido só enquanto o arquivo idêntico continuar na lista', async () => {
    const first = await add([], [file('a.pdf')]);
    const again = file('a.pdf');
    const equals = await findEquals(first.next, [again]);
    // O arquivo idêntico foi removido durante a comparação: o novo entra na vaga.
    const afterRemoval = addPicked(removePicked(first.next, first.next[0]!.id), [createPicked(again)], 5, equals);
    expect(afterRemoval.next.map((p) => p.file)).toEqual([again]);
    expect(afterRemoval.duplicates).toEqual([]);
  });

  it('arquivo que não pode ser lido não é descartado como repetido', async () => {
    const first = await add([], [file('a.pdf')]);
    const unreadable = file('a.pdf');
    unreadable.arrayBuffer = () => Promise.reject(new Error('removido do disco'));
    expect((await add(first.next, [unreadable])).next).toHaveLength(2);
  });

  it('respeita o limite de arquivos sem descartar os já escolhidos', async () => {
    const full = await add(
      [],
      ['1', '2', '3', '4', '5'].map((n) => file(`${n}.pdf`)),
    );
    const over = await add(full.next, [file('6.pdf'), file('7.pdf')]);
    expect(over.next).toHaveLength(5);
    expect(over.overLimit).toBe(2);
  });

  it('é determinística para a atualização de estado (mesmos candidatos, mesmo resultado)', () => {
    const candidates = [file('a.pdf'), file('b.pdf')].map(createPicked);
    expect(addPicked([], candidates, 5).next).toEqual(addPicked([], candidates, 5).next);
  });

  it('remove somente o arquivo indicado', async () => {
    const { next } = await add([], [file('a.pdf'), file('b.pdf')]);
    expect(removePicked(next, next[0]!.id).map((p) => p.file.name)).toEqual(['b.pdf']);
  });

  it('formata o tamanho', () => {
    expect(formatFileSize(512)).toBe('1 KB');
    expect(formatFileSize(1536 * 1024)).toBe('1,5 MB');
  });
});

function crc(bytes: number[]): number[] {
  let c = 0xffffffff;
  for (const byte of bytes) {
    c ^= byte;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  c = (c ^ 0xffffffff) >>> 0;
  return [c >>> 24, (c >>> 16) & 0xff, (c >>> 8) & 0xff, c & 0xff];
}

/** PNG estrutural mínimo com CRC (sem decodificação; os pixels não são conferidos aqui). */
function pngBytes(extra: Array<[string, number[]]> = []): Uint8Array<ArrayBuffer> {
  const chunk = (type: string, data: number[]) => {
    const typeAndData = [...[...type].map((c) => c.charCodeAt(0)), ...data];
    return [...[0, 0, data.length >> 8, data.length & 0xff], ...typeAndData, ...crc(typeAndData)];
  };
  return new Uint8Array([
    ...[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    ...chunk('IHDR', [0, 0, 0, 4, 0, 0, 0, 3, 8, 2, 0, 0, 0]),
    ...extra.flatMap(([type, data]) => chunk(type, data)),
    ...chunk('IDAT', [1, 2, 3]),
    ...chunk('IEND', []),
  ]);
}

describe('preparação do envio', () => {
  it('PDF segue sem alteração (o mesmo arquivo)', async () => {
    const pdf = new File([new TextEncoder().encode('%PDF-1.4\n')], 'recibo.pdf', { type: 'application/pdf' });
    const clean = vi.fn();
    const prepared = await prepareUpload(pdf, clean);
    expect(prepared).toMatchObject({ status: 'ready', cleaned: false, error: null });
    expect(prepared.upload).toBe(pdf);
    expect(clean).not.toHaveBeenCalled();
  });

  it('imagem é reconhecida pelo conteúdo, mesmo com outro nome, e só a cópia limpa é enviada', async () => {
    const png = new File([pngBytes([['tEXt', [97, 0, 98]]])], 'foto.pdf', {
      type: 'application/pdf',
    });
    // Decodificador do navegador simulado (o jsdom não decodifica imagens).
    const codec = { decode: async () => ({ width: 4, height: 3 }), reencode: () => Promise.reject(new Error('x')) };
    const prepared = await prepareUpload(png, (blob) => cleanReceiptImage(blob, codec));
    expect(prepared).toMatchObject({ status: 'ready', cleaned: true, error: null });
    expect(new Uint8Array(await prepared.upload!.arrayBuffer())).toEqual(pngBytes());
  });

  it('imagem que o navegador não consegue ler: item com erro, sem envio do original', async () => {
    const png = new File([pngBytes()], 'ilegivel.png', { type: 'image/png' });
    const unreadable = { decode: () => Promise.reject(new Error('x')), reencode: () => Promise.reject(new Error('x')) };
    const prepared = await prepareUpload(png, (blob) => cleanReceiptImage(blob, unreadable));
    expect(prepared).toMatchObject({ status: 'failed', upload: null, cleaned: false });
  });

  it('falha na limpeza: item com erro e nada para enviar no lugar', async () => {
    const jpeg = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 2])], 'quebrada.jpg', { type: 'image/jpeg' });
    const prepared = await prepareUpload(jpeg);
    expect(prepared).toMatchObject({ status: 'failed', upload: null, cleaned: false });
    expect(prepared.error).toBeTruthy();
  });

  it('acima de 10 MB falha antes de ler', async () => {
    const big = new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'grande.pdf', { type: 'application/pdf' });
    expect(await prepareUpload(big)).toMatchObject({
      status: 'failed',
      upload: null,
      error: 'O arquivo passa de 10 MB.',
    });
  });
});
