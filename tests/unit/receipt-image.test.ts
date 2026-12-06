import { describe, expect, it, vi } from 'vitest';
import { inspectImage } from '../../supabase/functions/_shared/image';
import { makeIndexedPng, makeJpeg, makePng } from '../support/images';
import {
  cleanReceiptImage,
  ReceiptImageError,
  tiffOrientation,
  type ReceiptImageCodec,
} from '../../src/lib/receipt-image';

// Imagens sintéticas. O redesenho real (canvas) não existe no jsdom: aqui ele é substituído por um
// dublê, e o caminho real é coberto no teste ponta a ponta (Chromium).

const ascii = (text: string) => [...text].map((c) => c.charCodeAt(0));

/** Bloco TIFF (big-endian) com Make fictício, Orientation e ponteiro para um IFD de GPS fictício. */
function tiff(orientation: number): number[] {
  const make = [...ascii('CameraFicticia'), 0, 0]; // 16 bytes a partir de 50
  const out = [0x4d, 0x4d, 0, 42, 0, 0, 0, 8, 0, 3];
  out.push(0x01, 0x0f, 0, 2, 0, 0, 0, 15, 0, 0, 0, 50); // Make
  out.push(0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0); // Orientation
  out.push(0x88, 0x25, 0, 4, 0, 0, 0, 1, 0, 0, 0, 66); // GPSInfo
  out.push(0, 0, 0, 0);
  out.push(...make);
  out.push(0, 1, 0x00, 0x01, 0, 2, 0, 0, 0, 2, ...ascii('S'), 0, 0, 0, 0, 0, 0, 0); // GPSLatitudeRef
  return out;
}

function segment(marker: number, payload: number[]): number[] {
  const length = payload.length + 2;
  return [0xff, marker, length >> 8, length & 0xff, ...payload];
}

/** JPEG com EXIF/GPS, IPTC, comentário, miniatura JFIF e dados após o EOI. */
function dirtyJpeg(orientation = 1, width = 4, height = 3): Uint8Array {
  const base = [...makeJpeg(width, height)];
  const afterApp0 = 2 + 18;
  const jfifWithThumb = segment(0xe0, [...ascii('JFIF'), 0, 1, 1, 0, 0, 1, 0, 1, 1, 1, 0xaa, 0xbb, 0xcc]);
  return new Uint8Array([
    0xff,
    0xd8,
    ...jfifWithThumb,
    ...segment(0xe1, [...ascii('Exif'), 0, 0, ...tiff(orientation)]),
    ...segment(0xed, ascii('Photoshop 3.0 IPTC ficticio')),
    ...segment(0xe2, ascii('ICC_PROFILE perfil ficticio')),
    ...segment(0xfe, ascii('comentario ficticio')),
    ...base.slice(afterApp0),
    ...ascii('MPF segunda imagem ficticia'),
  ]);
}

const blob = (bytes: Uint8Array, type = 'image/jpeg') => new Blob([bytes as Uint8Array<ArrayBuffer>], { type });
const bytesOf = async (b: Blob) => new Uint8Array(await b.arrayBuffer());
const text = (bytes: Uint8Array) => new TextDecoder('latin1').decode(bytes);
type Reencoder = ReceiptImageCodec['reencode'];
const failingReencoder: Reencoder = () => Promise.reject(new Error('não deveria redesenhar'));

/**
 * Dublê do decodificador do navegador: "lê" a imagem pela estrutura (dimensões do cabeçalho) e
 * recusa as marcadas como ilegíveis (sequência "BAD!" nos dados, simulando pixels corrompidos).
 */
async function fakeDecode(image: Blob) {
  const bytes = await bytesOf(image);
  const check = inspectImage(bytes, 10 * 1024 * 1024);
  if (!check.ok || text(bytes).includes('BAD!')) throw new Error('ilegível');
  return { width: check.info.width, height: check.info.height };
}
const codecWith = (reencode: Reencoder): ReceiptImageCodec => ({ decode: fakeDecode, reencode });

describe('cópia limpa de comprovantes JPEG', () => {
  it('remove EXIF com GPS e aparelho, IPTC, ICC, comentário, miniatura e dados extras sem tocar na imagem', async () => {
    const dirty = dirtyJpeg(1);
    expect(inspectImage(dirty)).toMatchObject({ ok: false, error: 'metadata_present' });
    const reencode = vi.fn(failingReencoder);
    const result = await cleanReceiptImage(blob(dirty), codecWith(reencode));
    const out = await bytesOf(result.blob);
    expect(reencode).not.toHaveBeenCalled();
    expect(result).toMatchObject({ mime: 'image/jpeg', reencoded: false });
    expect(inspectImage(out)).toMatchObject({ ok: true, info: { width: 4, height: 3 } });
    for (const leaked of ['Exif', 'CameraFicticia', 'IPTC', 'ICC_PROFILE', 'comentario', 'MPF']) {
      expect(text(out)).not.toContain(leaked);
    }
    // Sem perdas: a cópia é exatamente a imagem sem os metadados.
    expect(out).toEqual(makeJpeg(4, 3));
  });

  it('imagem já limpa segue idêntica', async () => {
    const clean = makeJpeg(640, 480);
    const result = await cleanReceiptImage(blob(clean), codecWith(failingReencoder));
    expect(await bytesOf(result.blob)).toEqual(clean);
  });

  it('orientação EXIF diferente de 1 é aplicada por redesenho, e o redesenho também é limpo', async () => {
    const reencode = vi.fn<Reencoder>(async () => dirtyJpeg(1, 3, 4));
    const result = await cleanReceiptImage(blob(dirtyJpeg(6)), codecWith(reencode));
    expect(reencode).toHaveBeenCalledWith(expect.any(Blob), 'jpeg');
    expect(result.reencoded).toBe(true);
    const out = await bytesOf(result.blob);
    expect(inspectImage(out)).toMatchObject({ ok: true, info: { width: 3, height: 4 } });
    expect(text(out)).not.toContain('CameraFicticia');
  });

  it('lê a orientação em TIFF big-endian e little-endian', () => {
    expect(tiffOrientation(new Uint8Array(tiff(6)))).toBe(6);
    const le = [0x49, 0x49, 42, 0, 8, 0, 0, 0, 1, 0, 0x12, 0x01, 3, 0, 1, 0, 0, 0, 8, 0, 0, 0, 0, 0, 0, 0];
    expect(tiffOrientation(new Uint8Array(le))).toBe(8);
    expect(tiffOrientation(new Uint8Array([1, 2, 3]))).toBe(1);
  });
});

describe('cópia limpa de comprovantes PNG', () => {
  const meta: Array<[string, Uint8Array]> = [
    ['tEXt', new Uint8Array(ascii('Comment\u0000texto ficticio'))],
    ['iTXt', new Uint8Array(ascii('XML:com.adobe.xmp\u0000\u0000\u0000\u0000\u0000GPS ficticio'))],
    ['zTXt', new Uint8Array(ascii('Author\u0000\u0000x'))],
    ['tIME', new Uint8Array([7, 234, 12, 5, 10, 0, 0])],
    ['iCCP', new Uint8Array(ascii('perfil\u0000\u0000x'))],
    ['eXIf', new Uint8Array(tiff(1))],
  ];

  it('remove textos, XMP, data, perfil e EXIF sem tocar nos dados da imagem', async () => {
    const dirty = makePng(4, 3, meta);
    expect(inspectImage(dirty)).toMatchObject({ ok: false, error: 'metadata_present' });
    const result = await cleanReceiptImage(blob(dirty, 'image/png'), codecWith(failingReencoder));
    const out = await bytesOf(result.blob);
    expect(result).toMatchObject({ mime: 'image/png', reencoded: false });
    expect(out).toEqual(makePng(4, 3));
  });

  it('descarta bytes após o IEND', async () => {
    const dirty = new Uint8Array([...makePng(4, 3), ...ascii('dados extras')]);
    const result = await cleanReceiptImage(blob(dirty, 'image/png'), codecWith(failingReencoder));
    expect(await bytesOf(result.blob)).toEqual(makePng(4, 3));
  });

  it('orientação em eXIf também é aplicada por redesenho', async () => {
    const reencode = vi.fn<Reencoder>(async () => makePng(3, 4, [['tEXt', new Uint8Array(ascii('a\u0000b'))]]));
    const result = await cleanReceiptImage(
      blob(makePng(4, 3, [['eXIf', new Uint8Array(tiff(8))]]), 'image/png'),
      codecWith(reencode),
    );
    expect(reencode).toHaveBeenCalledWith(expect.any(Blob), 'png');
    expect(await bytesOf(result.blob)).toEqual(makePng(3, 4));
  });
});

describe('limites e falhas (sem enviar o original)', () => {
  const code = (p: Promise<unknown>) =>
    p.then(
      () => 'ok',
      (e: unknown) => (e instanceof ReceiptImageError ? e.code : 'outro'),
    );

  it('recusa acima de 10 MB sem ler o conteúdo', async () => {
    const arrayBuffer = vi.fn();
    const big = { size: 10 * 1024 * 1024 + 1, arrayBuffer } as unknown as Blob;
    expect(await code(cleanReceiptImage(big, codecWith(failingReencoder)))).toBe('too_large');
    expect(arrayBuffer).not.toHaveBeenCalled();
  });

  it('recusa dimensões acima do limite pelo cabeçalho, sem decodificar', async () => {
    const reencode = vi.fn(failingReencoder);
    expect(await code(cleanReceiptImage(blob(makeJpeg(9000, 10)), codecWith(reencode)))).toBe('bad_dimensions');
    expect(await code(cleanReceiptImage(blob(makePng(8001, 1), 'image/png'), codecWith(reencode)))).toBe(
      'bad_dimensions',
    );
    expect(await code(cleanReceiptImage(blob(dirtyJpeg(6, 7000, 7000)), codecWith(reencode)))).toBe('bad_dimensions');
    expect(reencode).not.toHaveBeenCalled();
  });

  it('recusa arquivo que não é imagem e imagem truncada', async () => {
    expect(
      await code(cleanReceiptImage(blob(new Uint8Array(ascii('texto')), 'image/png'), codecWith(failingReencoder))),
    ).toBe('unsupported_type');
    expect(await code(cleanReceiptImage(blob(makeJpeg().slice(0, -2)), codecWith(failingReencoder)))).toBe('malformed');
    expect(await code(cleanReceiptImage(blob(makePng().slice(0, 30), 'image/png'), codecWith(failingReencoder)))).toBe(
      'malformed',
    );
  });

  it('falha no redesenho não vira envio do original', async () => {
    const broken: Reencoder = () => Promise.reject(new ReceiptImageError('decode_failed'));
    expect(await code(cleanReceiptImage(blob(dirtyJpeg(6)), codecWith(broken)))).toBe('decode_failed');
    const wrongFormat: Reencoder = async () => makePng(3, 4);
    expect(await code(cleanReceiptImage(blob(dirtyJpeg(6)), codecWith(wrongFormat)))).toBe('decode_failed');
  });
});

describe('somente estrutura indispensável é mantida (sem bytes livres)', () => {
  const chunk = (type: string, data: number[]): [string, Uint8Array] => [type, new Uint8Array(data)];

  it('PNG: descarta auxiliares de cor e densidade, inclusive com dados extras', async () => {
    const dirty = makePng(4, 3, [
      chunk('pHYs', [0, 0, 11, 19, 0, 0, 11, 19, 1, ...ascii('segredo')]),
      chunk('gAMA', [0, 0, 177, 143]),
      chunk('cHRM', new Array(32).fill(1)),
      chunk('sRGB', [0]),
      chunk('sBIT', [8, 8, 8]),
      chunk('bKGD', [0, 0, 0, 0, 0, 0]),
    ]);
    const out = await bytesOf((await cleanReceiptImage(blob(dirty, 'image/png'), codecWith(failingReencoder))).blob);
    expect(out).toEqual(makePng(4, 3));
    expect(text(out)).not.toContain('segredo');
  });

  it('PNG: paleta só é mantida na imagem indexada', async () => {
    const palette = chunk('PLTE', [1, 2, 3, 4, 5, 6]);
    const trueColor = makePng(4, 3, [palette]);
    expect(
      await bytesOf((await cleanReceiptImage(blob(trueColor, 'image/png'), codecWith(failingReencoder))).blob),
    ).toEqual(makePng(4, 3));
    // PNG indexado válido (CRC e índices coerentes), com texto: a paleta fica, o texto sai.
    const indexed = makeIndexedPng(4, 4, [chunk('tEXt', ascii('Author\0pessoa ficticia'))]);
    expect(inspectImage(indexed)).toMatchObject({ ok: false, error: 'metadata_present' });
    const out = await bytesOf((await cleanReceiptImage(blob(indexed, 'image/png'), codecWith(failingReencoder))).blob);
    expect(out).toEqual(makeIndexedPng(4, 4));
    expect(inspectImage(out)).toMatchObject({ ok: true, info: { width: 4, height: 4 } });
  });

  it('PNG: mantém tRNS válido e descarta tRNS com tamanho errado', async () => {
    const valid = makePng(4, 3, [chunk('tRNS', [0, 1, 0, 2, 0, 3])]);
    expect(
      await bytesOf((await cleanReceiptImage(blob(valid, 'image/png'), codecWith(failingReencoder))).blob),
    ).toEqual(valid);
    const padded = makePng(4, 3, [chunk('tRNS', [0, 1, 0, 2, 0, 3, ...ascii('extra')])]);
    expect(
      await bytesOf((await cleanReceiptImage(blob(padded, 'image/png'), codecWith(failingReencoder))).blob),
    ).toEqual(makePng(4, 3));
  });

  it('JPEG: descarta marcadores reservados e recusa tabelas com sobras', async () => {
    const base = [...makeJpeg(4, 3)];
    const sof = base.indexOf(0xc0) - 1;
    const withReserved = new Uint8Array([
      ...base.slice(0, sof),
      ...segment(0xf0, ascii('dados livres')),
      ...base.slice(sof),
    ]);
    const out = await bytesOf((await cleanReceiptImage(blob(withReserved), codecWith(failingReencoder))).blob);
    expect(out).toEqual(makeJpeg(4, 3));
    const dqt = [0, ...new Array(64).fill(1)];
    // As tabelas do próprio arquivo (DQT/DHT de tamanho exato) são mantidas.
    const withDqt = makeJpeg(4, 3);
    expect(await bytesOf((await cleanReceiptImage(blob(withDqt), codecWith(failingReencoder))).blob)).toEqual(withDqt);
    const padded = new Uint8Array([
      ...base.slice(0, sof),
      ...segment(0xdb, [...dqt, ...ascii('sobra')]),
      ...base.slice(sof),
    ]);
    await expect(cleanReceiptImage(blob(padded), codecWith(failingReencoder))).rejects.toMatchObject({
      code: 'malformed',
    });
  });
});

describe('imagem que não pode ser lida não vira comprovante', () => {
  const corruptPng = () => makePng(4, 3, [['IDAT', new Uint8Array(ascii('BAD!'))]]);

  it('pixels corrompidos: tenta redesenhar e, sem conseguir ler, recusa', async () => {
    const reencode = vi.fn<Reencoder>(() => Promise.reject(new ReceiptImageError('decode_failed')));
    await expect(cleanReceiptImage(blob(corruptPng(), 'image/png'), codecWith(reencode))).rejects.toMatchObject({
      code: 'decode_failed',
    });
    expect(reencode).toHaveBeenCalledTimes(1);
  });

  it('redesenho que também não pode ser lido é recusado', async () => {
    const reencode = vi.fn<Reencoder>(async () => corruptPng());
    await expect(cleanReceiptImage(blob(corruptPng(), 'image/png'), codecWith(reencode))).rejects.toMatchObject({
      code: 'decode_failed',
    });
  });

  it('se só o redesenho pode ser lido, envia o redesenho', async () => {
    const reencode = vi.fn<Reencoder>(async () => makePng(4, 3));
    const result = await cleanReceiptImage(blob(corruptPng(), 'image/png'), codecWith(reencode));
    expect(result.reencoded).toBe(true);
    expect(await bytesOf(result.blob)).toEqual(makePng(4, 3));
  });
});
