// Casos sintéticos de PNG e JPEG para os testes da validação de imagens do servidor: imagens
// válidas fora do comum (entrelaçadas, IDAT fatiado, 16 bits) e as variações recusadas
// (metadados, blocos com bytes livres, dados comprimidos com sobras). Nenhuma fotografia real.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';
import { makeJpeg, makePng } from './images';

export const SECRET = 'SEGREDO-lat-23.55-lon-46.63';
export const enc = (text: string) => new TextEncoder().encode(text);

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'images');
/** Imagens de referência geradas por tests/fixtures/images/generate.py (Pillow). */
export const FIXTURE_NAMES = [
  'jpeg-base-444.jpg',
  'jpeg-base-422.jpg',
  'jpeg-base-420.jpg',
  'jpeg-optimized.jpg',
  'jpeg-progressive-420.jpg',
  'jpeg-progressive-gray.jpg',
  'jpeg-restart.jpg',
  'jpeg-progressive-restart.jpg',
  'jpeg-cmyk-adobe.jpg',
  'jpeg-1x1.jpg',
  'jpeg-odd-size.jpg',
  'png-rgb.png',
  'png-rgba.png',
  'png-gray-alpha.png',
  'png-gray16.png',
  'png-palette-4.png',
  'png-palette-trns.png',
  'png-1bit.png',
  'png-rgb-trns.png',
  'png-dpi.png',
  'png-1x1.png',
] as const;
export const fixture = (name: (typeof FIXTURE_NAMES)[number]) => new Uint8Array(readFileSync(join(FIXTURES, name)));

// ---- PNG ----

export function pngChunk(type: string, data: Uint8Array): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const typeAndData = Buffer.concat([Buffer.from(type, 'latin1'), Buffer.from(data)]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typeAndData) >>> 0);
  return Buffer.concat([length, typeAndData, crc]);
}

export type PngHeader = { width: number; height: number; depth: number; colorType: number; interlace?: number };
const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
const ADAM7 = [
  [0, 0, 8, 8],
  [4, 0, 8, 8],
  [0, 4, 4, 8],
  [2, 0, 4, 4],
  [0, 2, 2, 4],
  [1, 0, 2, 2],
  [0, 1, 1, 2],
] as const;

/** Dados de imagem descompactados válidos (filtro 0), com `fill` em cada byte de amostra. */
export function pngRaw(h: PngHeader, fill = 0): Buffer {
  const bits = (CHANNELS[h.colorType] ?? 1) * h.depth;
  const pass = (w: number, rows: number) =>
    Buffer.concat(
      Array.from({ length: rows }, () =>
        Buffer.concat([Buffer.from([0]), Buffer.alloc(Math.ceil((w * bits) / 8), fill)]),
      ),
    );
  if (!h.interlace) return pass(h.width, h.height);
  return Buffer.concat(
    ADAM7.map(([x0, y0, dx, dy]) => {
      const w = Math.max(0, Math.ceil((h.width - x0) / dx));
      const rows = Math.max(0, Math.ceil((h.height - y0) / dy));
      return w && rows ? pass(w, rows) : Buffer.alloc(0);
    }),
  );
}

export function ihdr(h: PngHeader): Uint8Array {
  const data = Buffer.alloc(13);
  data.writeUInt32BE(h.width, 0);
  data.writeUInt32BE(h.height, 4);
  data[8] = h.depth;
  data[9] = h.colorType;
  data[12] = h.interlace ?? 0;
  return data;
}

/** PNG com chunks na ordem dada (IHDR primeiro e IEND por último são acrescentados). */
export function buildPng(h: PngHeader, chunks: Array<[string, Uint8Array]>): Uint8Array {
  return new Uint8Array(
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      pngChunk('IHDR', ihdr(h)),
      ...chunks.map(([type, data]) => pngChunk(type, data)),
      pngChunk('IEND', new Uint8Array()),
    ]),
  );
}

export const idat = (raw: Uint8Array): [string, Uint8Array] => ['IDAT', deflateSync(raw)];
export const palette = (entries: number): [string, Uint8Array] => [
  'PLTE',
  new Uint8Array(Array.from({ length: entries * 3 }, (_, i) => (i * 37) % 256)),
];

/** PNG RGB 8 bits 4×3 com auxiliares antes do IDAT (para trocar o conteúdo de um deles). */
export const pngWith = (chunks: Array<[string, Uint8Array]>) => makePng(4, 3, chunks);

// ---- JPEG ----

export function jpegSegment(marker: number, payload: Uint8Array | number[]): Buffer {
  const data = Buffer.from(payload);
  const length = data.length + 2;
  return Buffer.concat([Buffer.from([0xff, marker, length >> 8, length & 0xff]), data]);
}

/** Insere bytes logo antes do primeiro marcador indicado (por padrão, o SOF0). */
export function jpegInsertBefore(jpeg: Uint8Array, extra: Uint8Array, marker = 0xc0): Uint8Array {
  const bytes = Buffer.from(jpeg);
  const at = bytes.indexOf(Buffer.from([0xff, marker]));
  if (at < 0) throw new Error(`marcador ${marker.toString(16)} ausente`);
  return new Uint8Array(Buffer.concat([bytes.subarray(0, at), Buffer.from(extra), bytes.subarray(at)]));
}

/** Insere bytes no fim dos dados comprimidos da última varredura (antes do EOI). */
export function jpegBeforeEoi(jpeg: Uint8Array, extra: Uint8Array): Uint8Array {
  return new Uint8Array([...jpeg.subarray(0, -2), ...extra, 0xff, 0xd9]);
}

export { makeJpeg, makePng };

// ---- Matriz de envio direto (sem a preparação do navegador) ----

export type UploadCase = {
  id: string;
  bytes: Uint8Array;
  type: 'image/png' | 'image/jpeg';
  /** `ok` ou o erro esperado da validação (`metadata_present`, `malformed`…). */
  expect: 'ok' | 'metadata_present' | 'malformed' | 'bad_dimensions';
};

const png = (id: string, bytes: Uint8Array, expect: UploadCase['expect']): UploadCase => ({
  id,
  bytes,
  type: 'image/png',
  expect,
});
const jpeg = (id: string, bytes: Uint8Array, expect: UploadCase['expect']): UploadCase => ({
  id,
  bytes,
  type: 'image/jpeg',
  expect,
});
const withSecret = (data: number[]) => new Uint8Array([...data, ...enc(SECRET)]);

export function uploadCases(): UploadCase[] {
  const rgb = { width: 4, height: 3, depth: 8, colorType: 2 };
  return [
    // Válidas
    ...FIXTURE_NAMES.map((name) => (name.endsWith('.png') ? png : jpeg)(`referência ${name}`, fixture(name), 'ok')),
    png('PNG RGB mínimo', makePng(4, 3), 'ok'),
    png(
      'PNG com pHYs, gAMA, sRGB e tRNS do tamanho certo',
      pngWith([
        ['gAMA', new Uint8Array([0, 0, 177, 143])],
        ['sRGB', new Uint8Array([0])],
        ['tRNS', new Uint8Array([0, 1, 0, 2, 0, 3])],
        ['pHYs', new Uint8Array([0, 0, 11, 19, 0, 0, 11, 19, 1])],
      ]),
      'ok',
    ),
    png(
      'PNG entrelaçado (Adam7) com IDAT fatiado',
      (() => {
        const h = { width: 13, height: 7, depth: 8, colorType: 6, interlace: 1 };
        const data = deflateSync(pngRaw(h, 0x80));
        const parts: Array<[string, Uint8Array]> = [];
        for (let i = 0; i < data.length; i += 7) parts.push(['IDAT', data.subarray(i, i + 7)]);
        return buildPng(h, [...parts, ['IDAT', new Uint8Array()]]);
      })(),
      'ok',
    ),
    jpeg('JPEG base mínimo', makeJpeg(4, 3), 'ok'),
    jpeg('JPEG com três componentes, uma varredura cada', threeComponentJpeg(16, 8), 'ok'),
    jpeg('JPEG progressivo com refinamento só por EOBRUN', progressiveEobJpeg(64, 48, 2, { coefficients: 40 }), 'ok'),
    jpeg(
      'JPEG progressivo com reinícios e EOB por intervalo',
      progressiveEobJpeg(64, 48, 2, { coefficients: 3, restart: 5 }),
      'ok',
    ),
    jpeg(
      'JPEG progressivo com ZRL de refinamento na faixa',
      progressiveEobJpeg(64, 48, 2, { zrl: { band: 16 } }),
      'ok',
    ),
    jpeg(
      'JPEG progressivo com correção de coeficiente dentro de EOB',
      progressiveEobJpeg(32, 32, 3, { coefficients: 10, coefAt: 8 }),
      'ok',
    ),
    jpeg(
      'JPEG progressivo com correção de coeficiente no lote de EOB',
      progressiveEobJpeg(32, 32, 3, { coefficients: 10, coefAt: 8, coefBlock: 5 }),
      'ok',
    ),
    png(
      'PNG indexado com filtro Paeth',
      buildPng({ width: 4, height: 2, depth: 8, colorType: 3 }, [
        palette(4),
        idat(
          filterRows(
            [
              [3, 0, 1, 2],
              [2, 3, 0, 1],
            ],
            4,
          ),
        ),
      ]),
      'ok',
    ),
    // Metadados proibidos
    jpeg('JPEG APP1 EXIF', makeJpeg(4, 3, true), 'metadata_present'),
    jpeg(
      'JPEG APP1 XMP',
      jpegInsertBefore(makeJpeg(), jpegSegment(0xe1, enc(`http://ns.adobe.com/xap/1.0/\0${SECRET}`))),
      'metadata_present',
    ),
    jpeg(
      'JPEG APP2 ICC',
      jpegInsertBefore(makeJpeg(), jpegSegment(0xe2, enc(`ICC_PROFILE\0${SECRET}`))),
      'metadata_present',
    ),
    jpeg(
      'JPEG APP13 IPTC',
      jpegInsertBefore(makeJpeg(), jpegSegment(0xed, enc(`Photoshop 3.0\0${SECRET}`))),
      'metadata_present',
    ),
    jpeg('JPEG COM', jpegInsertBefore(makeJpeg(), jpegSegment(0xfe, enc(SECRET))), 'metadata_present'),
    jpeg(
      'JPEG APP0 JFIF com miniatura',
      (() => {
        const thumb = new Uint8Array(makeJpeg());
        thumb[18] = 1;
        return thumb;
      })(),
      'metadata_present',
    ),
    ...(['tEXt', 'iTXt', 'zTXt', 'eXIf', 'tIME', 'iCCP'] as const).map((t) =>
      png(`PNG ${t}`, pngWith([[t, enc(`Comment\0${SECRET}`)]]), 'metadata_present'),
    ),
    png('PNG PLTE opcional em RGB (até 768 bytes sem uso)', pngWith([palette(10)]), 'metadata_present'),
    // Blocos permitidos com tamanho ou conteúdo inválido (bytes livres)
    ...(
      [
        ['pHYs', [0, 0, 11, 19, 0, 0, 11, 19, 1]],
        ['gAMA', [0, 0, 177, 143]],
        ['sRGB', [0]],
        ['tRNS', [0, 1, 0, 2, 0, 3]],
        ['bKGD', [0, 0, 0, 0, 0, 0]],
        ['sBIT', [8, 8, 8]],
        ['cHRM', new Array<number>(32).fill(1)],
      ] as Array<[string, number[]]>
    ).map(([t, data]) => png(`PNG ${t} com texto extra`, pngWith([[t, withSecret(data)]]), 'malformed')),
    png(
      'PNG indexado com PLTE de tamanho não múltiplo de 3',
      buildPng({ width: 4, height: 3, depth: 8, colorType: 3 }, [
        ['PLTE', enc('abcd')],
        idat(pngRaw({ width: 4, height: 3, depth: 8, colorType: 3 })),
      ]),
      'malformed',
    ),
    png('PNG com IDAT extra contendo texto', buildPng(rgb, [idat(pngRaw(rgb)), ['IDAT', enc(SECRET)]]), 'malformed'),
    png(
      'PNG com texto depois do fim do conteúdo comprimido',
      buildPng(rgb, [['IDAT', new Uint8Array([...deflateSync(pngRaw(rgb)), ...enc(SECRET)])]]),
      'malformed',
    ),
    jpeg(
      'JPEG DQT com texto extra',
      jpegInsertBefore(makeJpeg(), jpegSegment(0xdb, withSecret([1, ...new Array<number>(64).fill(1)]))),
      'malformed',
    ),
    jpeg(
      'JPEG DHT com texto extra',
      jpegInsertBefore(makeJpeg(), jpegSegment(0xc4, withSecret([0x01, 1, ...new Array<number>(15).fill(0), 0])), 0xda),
      'malformed',
    ),
    jpeg(
      'JPEG marcador reservado 0xF0 com texto',
      jpegInsertBefore(makeJpeg(), jpegSegment(0xf0, enc(SECRET))),
      'malformed',
    ),
    jpeg('JPEG marcador JPG 0xC8 com texto', jpegInsertBefore(makeJpeg(), jpegSegment(0xc8, enc(SECRET))), 'malformed'),
    jpeg(
      'JPEG DRI com tamanho errado',
      jpegInsertBefore(makeJpeg(), jpegSegment(0xdd, withSecret([0, 0]))),
      'malformed',
    ),
    jpeg('JPEG com texto no fim dos dados comprimidos', jpegBeforeEoi(makeJpeg(), enc(SECRET)), 'malformed'),
    jpeg(
      'JPEG progressivo com texto no fim dos dados comprimidos',
      jpegBeforeEoi(fixture('jpeg-progressive-420.jpg'), enc(SECRET)),
      'malformed',
    ),
    jpeg('JPEG que declara três componentes e transmite um', threeComponentJpeg(16, 8, true), 'malformed'),
    jpeg(
      'JPEG progressivo acima do orçamento de trabalho',
      progressiveEobJpeg(256, 256, 6, { fullRange: true }),
      'malformed',
    ),
    jpeg(
      'JPEG progressivo com 100 varreduras ou mais',
      progressiveEobJpeg(64, 48, 2, { coefficients: 50 }),
      'malformed',
    ),
    jpeg(
      'JPEG progressivo com EOB atravessando o reinício (AC inicial)',
      progressiveEobJpeg(64, 48, 2, { coefficients: 3, restart: 5, overflowAt: 'first' }),
      'malformed',
    ),
    jpeg(
      'JPEG progressivo com EOB atravessando o reinício (refinamento)',
      progressiveEobJpeg(64, 48, 2, { coefficients: 3, restart: 5, overflowAt: 'refine' }),
      'malformed',
    ),
    jpeg(
      'JPEG progressivo com ZRL de refinamento além da faixa',
      progressiveEobJpeg(64, 48, 2, { zrl: { band: 15 } }),
      'malformed',
    ),
    png(
      'PNG indexado cujo filtro reconstrói índice fora da paleta',
      buildPng({ width: 4, height: 1, depth: 8, colorType: 3 }, [palette(4), idat(Buffer.from([1, 3, 1, 0, 0]))]),
      'malformed',
    ),
    // Pixels corrompidos (estrutura aceita, imagem ilegível)
    png('PNG com IDAT corrompido', buildPng(rgb, [['IDAT', enc('dados corrompidos')]]), 'malformed'),
    jpeg(
      'JPEG com dados comprimidos truncados',
      jpegBeforeEoi(makeJpeg(640, 480).subarray(0, -40), new Uint8Array()),
      'malformed',
    ),
  ];
}

/**
 * JPEG progressivo em tons de cinza, válido, sem nenhum coeficiente AC: DC inicial e depois
 * `levels` rodadas de varreduras de um coeficiente cada (63 por rodada), todas codificadas só com
 * EOBRUN. Poucos bytes por varredura, mas cada uma percorre todos os blocos: é o caso que o
 * orçamento de trabalho do validador precisa limitar.
 */
export function progressiveEobJpeg(
  width: number,
  height: number,
  levels: number,
  variant: {
    skipDc?: boolean;
    repeatFirstAc?: boolean;
    wrongRefine?: boolean;
    /** Coeficientes por rodada, um por varredura (padrão 63). */
    coefficients?: number;
    /** Uma varredura por rodada com toda a faixa de AC (1–63). */
    fullRange?: boolean;
    /** Componentes sem subamostragem (padrão 1); DC intercalado, AC um componente por varredura. */
    components?: number;
    /** Intervalo de reinício (DRI), em blocos; as sequências de EOB são cortadas em cada intervalo. */
    restart?: number;
    /** Com `restart`: a primeira sequência de EOB declara um bloco além do intervalo. */
    overflowAt?: 'first' | 'refine';
    /**
     * Faixa 1–`zrl.band` em todas as rodadas; no primeiro refinamento, o primeiro bloco traz um ZRL
     * (16 zeros), que cabe na faixa só se ela tiver ao menos 16 posições.
     */
    zrl?: { band: number };
    /**
     * Com `coefficients`: o primeiro bloco recebe um coeficiente não nulo nesta posição (AC inicial)
     * e o bit de correção dele em cada refinamento, lido dentro da sequência de EOB.
     */
    coefAt?: number;
    /**
     * Bloco do coeficiente de `coefAt` (padrão 0). Acima de 0, no refinamento ele fica dentro do lote
     * de EOBRUN: uma sequência cobre os blocos 0 até ele, segue o bit de correção e outra sequência.
     */
    coefBlock?: number;
  } = {},
): Uint8Array {
  const n = variant.components ?? 1;
  const blocks = Math.ceil(width / 8) * Math.ceil(height / 8);
  const interval = variant.restart ?? blocks;
  const coefBlock = variant.coefBlock ?? 0;
  type Writer = { bits: (value: number, count: number) => void; marker: (m: number) => void };
  const scanData = (write: (w: Writer) => void) => {
    const out: number[] = [];
    let acc = 0;
    let count = 0;
    const bits = (value: number, nbits: number) => {
      for (let i = nbits - 1; i >= 0; i--) {
        acc = (acc << 1) | ((value >> i) & 1);
        count += 1;
        if (count === 8) {
          out.push(acc);
          if (acc === 0xff) out.push(0x00);
          acc = 0;
          count = 0;
        }
      }
    };
    const pad = () => {
      if (count) bits(0xff, 8 - count);
    };
    write({ bits, marker: (m) => (pad(), out.push(0xff, m)) });
    pad();
    return out;
  };
  // EOBn: símbolo r<<4 (código de 4 bits igual a r) seguido de r bits; cobre 2^r + v blocos.
  const runs = (w: Writer, total: number, afterFirst?: () => void) => {
    for (let left = total; left > 0;) {
      const r = Math.min(14, Math.floor(Math.log2(left)));
      const v = Math.min(left - 2 ** r, 2 ** r - 1);
      w.bits(r, 4);
      w.bits(v, r);
      if (left === total) afterFirst?.();
      left -= 2 ** r + v;
    }
  };
  // Percorre os intervalos de reinício, com RST entre eles.
  const perInterval = (w: Writer, each: (count: number, index: number) => void) => {
    for (let done = 0, i = 0; done < blocks; i++) {
      if (i > 0) w.marker(0xd0 + ((i - 1) % 8));
      const count = Math.min(interval, blocks - done);
      each(count, i);
      done += count;
    }
  };
  const eobScan = (level: number, k: number, overflow: boolean) =>
    scanData((w) =>
      perInterval(w, (count, i) => {
        if (i > 0) return runs(w, count);
        if (variant.zrl && level === 1) {
          w.bits(0b11110, 5); // ZRL
          runs(w, count - 1);
        } else if (variant.coefAt === k && level === 0) {
          runs(w, coefBlock);
          w.bits(0b111110, 6); // r=0, s=1
          w.bits(1, 1);
          runs(w, count - coefBlock - 1);
        } else if (variant.coefAt === k) {
          // Correção do coeficiente, logo depois da sequência de EOB que cobre o bloco dele.
          if (coefBlock === 0) runs(w, count, () => w.bits(0, 1));
          else {
            runs(w, coefBlock + 1, () => w.bits(0, 1));
            runs(w, count - coefBlock - 1);
          }
        } else runs(w, count + (overflow ? 1 : 0));
      }),
    );
  const scans: number[] = variant.skipDc
    ? []
    : [
        ...jpegSegment(0xda, [n, ...Array.from({ length: n }, (_, c) => [c + 1, 0x00]).flat(), 0, 0, 0x00]),
        ...scanData((w) => perInterval(w, (count) => w.bits(0, count * n))), // DC categoria 0
      ];
  for (let level = 0; level < levels; level++) {
    const ranges: Array<[number, number]> = variant.zrl
      ? [[1, variant.zrl.band]]
      : variant.fullRange
        ? [[1, 63]]
        : Array.from({ length: variant.coefficients ?? 63 }, (_, i): [number, number] => [i + 1, i + 1]);
    const overflow = variant.overflowAt === (level === 0 ? 'first' : 'refine');
    for (let c = 1; c <= n; c++) {
      for (const [k, se] of ranges) {
        const data = eobScan(level, k, overflow);
        const ah = level === 0 ? 0 : 14 - level + (variant.wrongRefine ? 1 : 0);
        const al = 13 - level;
        scans.push(...jpegSegment(0xda, [1, c, 0x00, k, se, (ah << 4) | al]), ...data);
        if (variant.repeatFirstAc && level === 0 && k === 1) {
          scans.push(...jpegSegment(0xda, [1, c, 0x00, k, k, al]), ...data);
        }
      }
    }
  }
  return new Uint8Array([
    0xff,
    0xd8,
    ...jpegSegment(0xe0, [0x4a, 0x46, 0x49, 0x46, 0x00, 1, 1, 0, 0, 1, 0, 1, 0, 0]),
    ...jpegSegment(0xdb, [0, ...new Array<number>(64).fill(1)]),
    ...jpegSegment(0xc2, [
      8,
      height >> 8,
      height & 0xff,
      width >> 8,
      width & 0xff,
      n,
      ...Array.from({ length: n }, (_, c) => [c + 1, 0x11, 0]).flat(),
    ]),
    ...jpegSegment(0xc4, [0x00, 1, ...new Array<number>(15).fill(0), 0]),
    // AC: EOB0–EOB14 com 4 bits (código = r), ZRL com 5 bits (11110) e r=0/s=1 com 6 (111110).
    ...jpegSegment(0xc4, [
      0x10,
      0,
      0,
      0,
      15,
      1,
      1,
      ...new Array<number>(10).fill(0),
      ...Array.from({ length: 15 }, (_, r) => r << 4),
      0xf0,
      0x01,
    ]),
    ...(variant.restart ? jpegSegment(0xdd, [variant.restart >> 8, variant.restart & 0xff]) : []),
    ...scans,
    0xff,
    0xd9,
  ]);
}

/**
 * JPEG base com 3 componentes (1×1, mesma tabela) em uma varredura por componente; com
 * `onlyFirst`, transmite só o primeiro e termina (componentes sem amostras).
 */
export function threeComponentJpeg(width: number, height: number, onlyFirst = false): Uint8Array {
  const base = Buffer.from(makeJpeg(width, height));
  const sos = base.indexOf(Buffer.from([0xff, 0xda]));
  const scanBytes = base.subarray(sos + 10, base.length - 2); // dados de uma varredura de 1 componente
  const sof = jpegSegment(0xc0, [
    8,
    height >> 8,
    height & 0xff,
    width >> 8,
    width & 0xff,
    3,
    1,
    0x11,
    0,
    2,
    0x11,
    0,
    3,
    0x11,
    0,
  ]);
  const scan = (id: number) => [...jpegSegment(0xda, [1, id, 0x00, 0, 0x3f, 0]), ...scanBytes];
  const header = base.subarray(0, sos);
  const sofAt = header.indexOf(Buffer.from([0xff, 0xc0]));
  const sofLength = header.readUInt16BE(sofAt + 2);
  return new Uint8Array([
    ...header.subarray(0, sofAt),
    ...sof,
    ...header.subarray(sofAt + 2 + sofLength),
    ...scan(1),
    ...(onlyFirst ? [] : [...scan(2), ...scan(3)]),
    0xff,
    0xd9,
  ]);
}

/** Codifica linhas de bytes (1 byte por pixel) com o filtro PNG indicado (0–4). */
export function filterRows(rows: number[][], filter: number): Buffer {
  const out: number[] = [];
  let prev = new Array<number>(rows[0]?.length ?? 0).fill(0);
  const paeth = (a: number, b: number, c: number) => {
    const p = a + b - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - b);
    const pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
  };
  for (const row of rows) {
    out.push(filter);
    row.forEach((x, i) => {
      const a = i > 0 ? (row[i - 1] ?? 0) : 0;
      const b = prev[i] ?? 0;
      const c = i > 0 ? (prev[i - 1] ?? 0) : 0;
      const predictor = [0, a, b, (a + b) >> 1, paeth(a, b, c)][filter] ?? 0;
      out.push((x - predictor) & 0xff);
    });
    prev = row;
  }
  return Buffer.from(out);
}
