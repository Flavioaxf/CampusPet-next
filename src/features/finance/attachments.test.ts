import { describe, expect, it } from 'vitest';
import { addPicked, createPicked, findEquals, formatFileSize, removePicked, type PickedFile } from './attachments';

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
