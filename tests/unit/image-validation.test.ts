// Validação de imagem do servidor (supabase/functions/_shared/image.ts), testada sem Deno. A mesma
// matriz de casos é enviada às três funções no teste de integração (tests/integration/image-upload).
import { deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { shouldRemoveAfterRegisterError } from '../../supabase/functions/_shared/compensation';
import {
  inspectImage,
  MAX_IMAGE_BYTES,
  MAX_PNG_RAW_BYTES,
  validateImage,
} from '../../supabase/functions/_shared/image';
import {
  buildPng,
  enc,
  filterRows,
  fixture,
  FIXTURE_NAMES,
  idat,
  jpegBeforeEoi,
  jpegInsertBefore,
  jpegSegment,
  makeJpeg,
  makePng,
  palette,
  pngRaw,
  pngWith,
  progressiveEobJpeg,
  SECRET,
  threeComponentJpeg,
  uploadCases,
} from '../support/image-cases';

const rgb = { width: 4, height: 3, depth: 8, colorType: 2 };
const indexed = (depth: number, entries: number, fill = 0) => {
  const h = { width: 5, height: 3, depth, colorType: 3 };
  return buildPng(h, [palette(entries), idat(pngRaw(h, fill))]);
};
const result = async (bytes: Uint8Array) => {
  const r = await validateImage(bytes, 10 * 1024 * 1024);
  return r.ok ? 'ok' : r.error;
};

describe('matriz de envio direto', () => {
  for (const c of uploadCases()) {
    it(`${c.id}: ${c.expect}`, async () => {
      expect(await result(c.bytes)).toBe(c.expect);
    });
  }
});

describe('imagens válidas', () => {
  it('informa tipo real e dimensões', async () => {
    expect(await validateImage(makePng(4, 3))).toEqual({
      ok: true,
      info: { mime: 'image/png', ext: 'png', width: 4, height: 3 },
    });
    expect(await validateImage(makeJpeg(640, 480))).toEqual({
      ok: true,
      info: { mime: 'image/jpeg', ext: 'jpg', width: 640, height: 480 },
    });
    expect(await validateImage(makeJpeg(17, 9))).toMatchObject({ ok: true });
  });

  it('as referências cobrem varredura progressiva, intervalos de reinício e Adobe/CMYK', () => {
    const has = (name: (typeof FIXTURE_NAMES)[number], marker: number) =>
      Buffer.from(fixture(name)).includes(Buffer.from([0xff, marker]));
    expect(has('jpeg-progressive-420.jpg', 0xc2)).toBe(true);
    expect(has('jpeg-restart.jpg', 0xdd)).toBe(true);
    expect(has('jpeg-restart.jpg', 0xd0)).toBe(true);
    expect(has('jpeg-progressive-restart.jpg', 0xdd)).toBe(true);
    expect(has('jpeg-cmyk-adobe.jpg', 0xee)).toBe(true);
  });

  it('PNG: profundidades menores que 8 com índices dentro da paleta, 16 bits e IDAT vazio no meio', async () => {
    expect(await result(indexed(1, 2, 0xff))).toBe('ok');
    expect(await result(indexed(2, 4, 0xe4))).toBe('ok');
    expect(await result(indexed(4, 16, 0xab))).toBe('ok');
    const deep = { width: 3, height: 2, depth: 16, colorType: 2 };
    expect(await result(buildPng(deep, [idat(pngRaw(deep, 0x7f))]))).toBe('ok');
    const data = deflateSync(pngRaw(rgb));
    expect(
      await result(
        buildPng(rgb, [
          ['IDAT', data.subarray(0, 5)],
          ['IDAT', new Uint8Array()],
          ['IDAT', data.subarray(5)],
        ]),
      ),
    ).toBe('ok');
  });
});

describe('PNG: estrutura conforme o formato', () => {
  it('CRC, cabeçalho e ordem dos blocos', async () => {
    const bad = new Uint8Array(makePng());
    bad[29] = (bad[29] ?? 0) ^ 1; // CRC do IHDR
    expect(await result(bad)).toBe('malformed');
    expect(await result(buildPng({ ...rgb, depth: 4 }, [idat(pngRaw(rgb))]))).toBe('malformed');
    expect(await result(buildPng({ ...rgb, interlace: 2 }, [idat(pngRaw(rgb))]))).toBe('malformed');
    // Auxiliar depois do IDAT, repetido, ou cor antes da paleta fora de ordem.
    expect(
      await result(buildPng(rgb, [idat(pngRaw(rgb)), ['pHYs', new Uint8Array([0, 0, 0, 1, 0, 0, 0, 1, 0])]])),
    ).toBe('malformed');
    const gama = (): [string, Uint8Array] => ['gAMA', new Uint8Array([0, 0, 177, 143])];
    expect(await result(pngWith([gama(), gama()]))).toBe('malformed');
    const h3 = { width: 5, height: 3, depth: 8, colorType: 3 };
    expect(await result(buildPng(h3, [palette(4), gama(), idat(pngRaw(h3))]))).toBe('malformed');
    expect(await result(buildPng(h3, [['tRNS', new Uint8Array([0])], palette(4), idat(pngRaw(h3))]))).toBe('malformed');
    // IDAT precisam ser consecutivos; texto entre eles é metadado.
    const data = deflateSync(pngRaw(rgb));
    expect(
      await result(
        buildPng(rgb, [
          ['IDAT', data.subarray(0, 5)],
          ['tEXt', enc(`a\0${SECRET}`)],
          ['IDAT', data.subarray(5)],
        ]),
      ),
    ).toBe('metadata_present');
    // Indexada sem paleta; paleta maior que a profundidade permite.
    expect(await result(buildPng(h3, [idat(pngRaw(h3))]))).toBe('malformed');
    expect(await result(indexed(1, 3))).toBe('malformed');
  });

  it('conteúdo dos auxiliares conforme o tipo de cor', async () => {
    expect(await result(pngWith([['sRGB', new Uint8Array([9])]]))).toBe('malformed');
    expect(await result(pngWith([['gAMA', new Uint8Array([0, 0, 0, 0])]]))).toBe('malformed');
    expect(await result(pngWith([['sBIT', new Uint8Array([8, 9, 8])]]))).toBe('malformed');
    const rgba = { width: 2, height: 2, depth: 8, colorType: 6 };
    expect(await result(buildPng(rgba, [['tRNS', new Uint8Array([0, 1])], idat(pngRaw(rgba))]))).toBe('malformed');
    const h3 = { width: 5, height: 3, depth: 8, colorType: 3 };
    expect(await result(buildPng(h3, [palette(4), ['bKGD', new Uint8Array([4])], idat(pngRaw(h3))]))).toBe('malformed');
    expect(await result(buildPng(h3, [palette(4), ['tRNS', new Uint8Array(5)], idat(pngRaw(h3))]))).toBe('malformed');
  });

  it('dados descompactados: filtro válido, índice dentro da paleta, sem sobra nem falta', async () => {
    const raw = pngRaw(rgb);
    raw[0] = 5; // tipo de filtro inexistente
    expect(await result(buildPng(rgb, [idat(raw)]))).toBe('malformed');
    expect(await result(indexed(8, 4, 9))).toBe('malformed'); // índice 9 em paleta de 4
    expect(await result(indexed(2, 3, 0xff))).toBe('malformed'); // índice 3 em paleta de 3
    expect(await result(buildPng(rgb, [idat(pngRaw(rgb).subarray(1))]))).toBe('malformed');
    expect(await result(buildPng(rgb, [idat(Buffer.concat([pngRaw(rgb), Buffer.from([0])]))]))).toBe('malformed');
    const truncated = deflateSync(pngRaw(rgb));
    expect(await result(buildPng(rgb, [['IDAT', truncated.subarray(0, -3)]]))).toBe('malformed');
  });

  it('imagem indexada: índices conferidos depois de desfazer o filtro de cada linha', async () => {
    const h = { width: 6, height: 4, depth: 8, colorType: 3 };
    const rows = [
      [3, 0, 1, 2, 3, 0],
      [0, 0, 3, 3, 1, 2],
      [2, 1, 0, 3, 2, 1],
      [1, 3, 2, 0, 0, 3],
    ];
    for (const filter of [0, 1, 2, 3, 4]) {
      expect(await result(buildPng(h, [palette(4), idat(filterRows(rows, filter))]))).toBe('ok');
    }
    // Sub: índices 3 e 0 viram os bytes 3 e 253 (válido); os bytes 3 e 1 reconstroem o índice 4.
    const sub = (bytes: number[]) => Buffer.from([1, ...bytes, ...new Array<number>(4).fill(0)]);
    const h1 = { width: 6, height: 1, depth: 8, colorType: 3 };
    expect(await result(buildPng(h1, [palette(4), idat(sub([3, 253]))]))).toBe('ok');
    expect(await result(buildPng(h1, [palette(4), idat(sub([3, 1]))]))).toBe('malformed');
    // Entrelaçada: cada passagem começa sem linha anterior.
    const hi = { width: 5, height: 5, depth: 8, colorType: 3, interlace: 1 };
    // Passagens de 5×5: 1×1, 1×1, 2×1, 1×2, 3×1, 2×3, 5×2 (largura × linhas).
    const passRows = [
      [[1]],
      [[2]],
      [[3, 0]],
      [[1], [2]],
      [[3, 1, 2]],
      [
        [1, 3],
        [2, 0],
        [3, 3],
      ],
      [
        [0, 1, 2, 3, 0],
        [1, 2, 3, 0, 1],
      ],
    ];
    const raw = Buffer.concat(passRows.map((rows) => filterRows(rows, 4)));
    expect(await result(buildPng(hi, [palette(4), idat(raw)]))).toBe('ok');
  });

  it('limita o tamanho descompactado antes de descompactar e interrompe o que passar do esperado', async () => {
    // 8000×5000 RGBA de 16 bits: 320 MB esperados, acima do limite; recusada sem descompactar.
    const huge = { width: 8000, height: 5000, depth: 16, colorType: 6 };
    expect(8000 * 5000 * 8).toBeGreaterThan(MAX_PNG_RAW_BYTES);
    expect(await result(buildPng(huge, [['IDAT', deflateSync(Buffer.alloc(10))]]))).toBe('bad_dimensions');
    // 100×100 em cinza (10.100 bytes esperados) com IDAT que se expande para 50 MB.
    const small = { width: 100, height: 100, depth: 8, colorType: 0 };
    const bomb = deflateSync(Buffer.alloc(50 * 1024 * 1024));
    const started = performance.now();
    expect(await result(buildPng(small, [['IDAT', bomb]]))).toBe('malformed');
    expect(performance.now() - started).toBeLessThan(5000);
  });
});

describe('JPEG: segmentos e dados comprimidos', () => {
  it('tabelas com tamanho exato, sem símbolos inválidos e todas usadas', async () => {
    const quant = (id: number, value = 1) => jpegSegment(0xdb, [id, ...new Array<number>(64).fill(value)]);
    const huff = (head: number, symbols: number[], counts = [symbols.length]) =>
      jpegSegment(0xc4, [head, ...counts, ...new Array<number>(16 - counts.length).fill(0), ...symbols]);
    expect(await result(jpegInsertBefore(makeJpeg(), quant(1)))).toBe('malformed'); // tabela 1 sem uso
    expect(await result(jpegInsertBefore(makeJpeg(), quant(0)))).toBe('malformed'); // redefinida sem uso
    expect(await result(jpegInsertBefore(makeJpeg(), quant(2, 0)))).toBe('malformed'); // valor zero
    expect(await result(jpegInsertBefore(makeJpeg(), huff(0x11, [0]), 0xda))).toBe('malformed'); // AC 1 sem uso
    expect(await result(jpegInsertBefore(makeJpeg(), huff(0x01, [12]), 0xda))).toBe('malformed'); // DC > 11
    expect(await result(jpegInsertBefore(makeJpeg(), huff(0x01, [0, 1, 2]), 0xda))).toBe('malformed'); // excede
    expect(await result(jpegInsertBefore(makeJpeg(), huff(0x01, [1, 1], [0, 2]), 0xda))).toBe('malformed'); // repetido
  });

  it('somente Huffman sequencial ou progressivo em 8 bits, com dimensões no quadro', async () => {
    const base = makeJpeg();
    const sof = Buffer.from(base).indexOf(Buffer.from([0xff, 0xc0]));
    for (const marker of [0xc3, 0xc9, 0xca, 0xc5]) {
      const other = new Uint8Array(base);
      other[sof + 1] = marker;
      expect(await result(other)).toBe('malformed');
    }
    const twelve = new Uint8Array(base);
    twelve[sof + 4] = 12;
    expect(await result(twelve)).toBe('malformed');
    const noHeight = new Uint8Array(base);
    noHeight[sof + 5] = 0;
    noHeight[sof + 6] = 0;
    expect(await result(noHeight)).toBe('malformed');
    expect(await result(makeJpeg(9000, 10))).toBe('bad_dimensions');
  });

  it('APP0 só no início e uma vez; Adobe com tamanho fixo', async () => {
    const jfif = Buffer.from(makeJpeg()).subarray(2, 20);
    expect(await result(jpegInsertBefore(makeJpeg(), jfif))).toBe('malformed');
    const adobe = jpegSegment(0xee, [...enc('Adobe'), 0, 100, 0, 0, 0, 0, 0]);
    expect(await result(jpegInsertBefore(makeJpeg(), adobe))).toBe('ok');
    expect(
      await result(jpegInsertBefore(makeJpeg(), jpegSegment(0xee, [...enc('Adobe'), 0, 100, 0, 0, 0, 0, 0, 1]))),
    ).toBe('metadata_present');
  });

  it('a varredura termina exatamente no último bloco, com RST na sequência', async () => {
    expect(await result(jpegBeforeEoi(makeJpeg(), new Uint8Array([0x12, 0xff, 0x00, 0x34])))).toBe('malformed');
    expect(await result(jpegBeforeEoi(makeJpeg(), new Uint8Array([0xff, 0xd0])))).toBe('malformed'); // RST sem DRI
    const restart = new Uint8Array(fixture('jpeg-restart.jpg'));
    const rst = Buffer.from(restart).indexOf(Buffer.from([0xff, 0xd0]));
    restart[rst + 1] = 0xd1; // fora de ordem
    expect(await result(restart)).toBe('malformed');
    // Sem a tabela de Huffman exigida pela varredura.
    const jpeg = Buffer.from(makeJpeg());
    const dht = jpeg.indexOf(Buffer.from([0xff, 0xc4]));
    expect(await result(new Uint8Array(Buffer.concat([jpeg.subarray(0, dht), jpeg.subarray(dht + 22)])))).toBe(
      'malformed',
    );
  });

  it('todos os componentes do quadro precisam ser transmitidos', async () => {
    expect(await result(threeComponentJpeg(16, 8))).toBe('ok');
    expect(await result(threeComponentJpeg(16, 8, true))).toBe('malformed');
  });

  it('progressivo: DC antes de AC, aproximações na ordem e sem repetir faixa', async () => {
    expect(await result(progressiveEobJpeg(64, 48, 2, { coefficients: 40 }))).toBe('ok');
    expect(await result(progressiveEobJpeg(64, 48, 1, { skipDc: true }))).toBe('malformed');
    expect(await result(progressiveEobJpeg(64, 48, 1, { repeatFirstAc: true }))).toBe('malformed');
    expect(await result(progressiveEobJpeg(64, 48, 2, { coefficients: 40, wrongRefine: true }))).toBe('malformed');
    // 99 varreduras abrem no Chromium; 100 não (conferido no navegador).
    expect(await result(progressiveEobJpeg(64, 48, 2, { coefficients: 49 }))).toBe('ok');
    expect(await result(progressiveEobJpeg(64, 48, 2, { coefficients: 50 }))).toBe('malformed');
  });

  it('orçamento de trabalho: muitas varreduras baratas são recusadas antes de decodificar', async () => {
    // Refinamentos de toda a faixa de AC. 5 rodadas: DC + AC inicial + 4 refinamentos de 63 =
    // 254 visitas por bloco (dentro do orçamento de 256). 6 rodadas: 317 (acima), recusado já na
    // leitura estrutural, antes de decodificar.
    expect(await result(progressiveEobJpeg(256, 256, 5, { fullRange: true }))).toBe('ok');
    const heavy = progressiveEobJpeg(8000, 5000, 6, { fullRange: true });
    expect(inspectImage(heavy)).toMatchObject({ ok: false, error: 'malformed' });
    expect(await result(progressiveEobJpeg(256, 256, 6, { fullRange: true }))).toBe('malformed');
  });

  it('sequência de EOB não atravessa o intervalo de reinício (AC inicial e refinamento)', async () => {
    expect(await result(progressiveEobJpeg(64, 48, 2, { coefficients: 3, restart: 5 }))).toBe('ok');
    expect(await result(progressiveEobJpeg(64, 48, 2, { coefficients: 3, restart: 8 }))).toBe('ok');
    const first = progressiveEobJpeg(64, 48, 2, { coefficients: 3, restart: 5, overflowAt: 'first' });
    const refine = progressiveEobJpeg(64, 48, 2, { coefficients: 3, restart: 5, overflowAt: 'refine' });
    expect(await result(first)).toBe('malformed');
    expect(await result(refine)).toBe('malformed');
  });

  it('refinamento dentro de EOB lê só as correções dos coeficientes da própria faixa', async () => {
    // Coeficiente não nulo no primeiro bloco (posição 2 ou 8): a faixa dele lê um bit de correção
    // dentro da sequência de EOB; as faixas vizinhas, no mesmo byte do mapa, não leem nada. Com 16
    // blocos a sequência ocupa 8 bits exatos: um bit lido a mais esbarra no marcador seguinte.
    expect(await result(progressiveEobJpeg(32, 32, 3, { coefficients: 4, coefAt: 2 }))).toBe('ok');
    expect(await result(progressiveEobJpeg(32, 32, 3, { coefficients: 10, coefAt: 8 }))).toBe('ok');
    // Coeficiente no bloco 5, dentro do lote de EOBRUN: sem ler a correção, a sequência seguinte
    // seria lida fora de alinhamento.
    expect(await result(progressiveEobJpeg(32, 32, 3, { coefficients: 4, coefAt: 2, coefBlock: 5 }))).toBe('ok');
    expect(await result(progressiveEobJpeg(32, 32, 3, { coefficients: 10, coefAt: 8, coefBlock: 5 }))).toBe('ok');
  });

  it('ZRL no refinamento precisa caber na faixa', async () => {
    expect(await result(progressiveEobJpeg(64, 48, 2, { zrl: { band: 16 } }))).toBe('ok');
    expect(await result(progressiveEobJpeg(64, 48, 2, { zrl: { band: 15 } }))).toBe('malformed');
    expect(await result(progressiveEobJpeg(64, 48, 2, { zrl: { band: 1 } }))).toBe('malformed');
  });

  it('pior caso aceito no teto (4 componentes, refinamentos de toda a faixa) decodifica a tempo', async () => {
    const heavy = progressiveEobJpeg(8000, 5000, 5, { fullRange: true, components: 4 });
    const t = performance.now();
    expect(await result(heavy)).toBe('ok');
    expect(performance.now() - t).toBeLessThan(5_000);
  });

  it('dados progressivos truncados são recusados', async () => {
    const prog = fixture('jpeg-progressive-420.jpg');
    expect(await result(jpegBeforeEoi(prog.subarray(0, prog.length - 200), new Uint8Array()))).toBe('malformed');
  });
});

describe('inspectImage (estrutura, sem os dados comprimidos)', () => {
  it('recusa tipo errado, vazio, truncado, acima do limite e bytes depois do terminador', () => {
    expect(inspectImage(enc('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toEqual({
      ok: false,
      error: 'unsupported_type',
    });
    expect(inspectImage(enc('%PDF-1.7'))).toMatchObject({ ok: false, error: 'unsupported_type' });
    expect(inspectImage(new Uint8Array())).toMatchObject({ ok: false, error: 'empty' });
    expect(inspectImage(makePng().slice(0, 30))).toMatchObject({ ok: false, error: 'malformed' });
    expect(inspectImage(makeJpeg().slice(0, -2))).toMatchObject({ ok: false, error: 'malformed' });
    const big = new Uint8Array(MAX_IMAGE_BYTES + 1);
    big.set(makePng());
    expect(inspectImage(big)).toMatchObject({ ok: false, error: 'too_large' });
    expect(inspectImage(new Uint8Array([...makeJpeg(), 0x47]))).toMatchObject({ ok: false, error: 'malformed' });
    expect(inspectImage(new Uint8Array([...makePng(), 0x00]))).toMatchObject({ ok: false, error: 'malformed' });
  });

  it('não percorre os dados comprimidos: só validateImage recusa sobras dentro deles', async () => {
    const tail = jpegBeforeEoi(makeJpeg(), enc(SECRET));
    expect(inspectImage(tail)).toMatchObject({ ok: true });
    expect(await validateImage(tail)).toMatchObject({ ok: false, error: 'malformed' });
  });
});

describe('shouldRemoveAfterRegisterError', () => {
  it('remove só em recusa conhecida do banco; resultado ambíguo preserva o objeto', () => {
    for (const code of ['42501', '22023', 'PT404', 'PT409', '23505']) {
      expect(shouldRemoveAfterRegisterError(code)).toBe(true);
    }
    for (const code of ['08007', '08006', '40001', 'XX000', '', undefined, null]) {
      expect(shouldRemoveAfterRegisterError(code)).toBe(false);
    }
  });
});

describe('limite próprio de cada uso (comprovantes financeiros: 10 MB)', () => {
  it('aplica o limite recebido e mantém 5 MB como padrão das fotos', async () => {
    const image = makePng(4, 3);
    expect(await validateImage(image, image.length - 1)).toEqual({ ok: false, error: 'too_large' });
    expect((await validateImage(image, image.length)).ok).toBe(true);
    expect(MAX_IMAGE_BYTES).toBe(5 * 1024 * 1024);
  });
});
