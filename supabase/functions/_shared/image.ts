// Validação de imagens no servidor (docs/05 §6, RN-18): tipo real pela assinatura, tamanho,
// dimensões, ausência de metadados e de bytes livres. Módulo puro (sem APIs do Deno; só a
// DecompressionStream padrão da web) para poder ser testado também no Vitest.
//
// Duas camadas:
// - `inspectImage` (síncrona) confere o contêiner inteiro: lista de permissão de chunks/segmentos,
//   tamanho e conteúdo de cada um conforme o formato, ordem, CRC (PNG) e terminador no fim do
//   arquivo.
// - `validateImage` (assíncrona) faz isso e também percorre os dados da imagem: no PNG,
//   descompacta o IDAT (com o tamanho esperado conferido antes e o processamento interrompido se
//   passar dele) e exige que o conteúdo comprimido termine exatamente no fim, com linhas e índices
//   de paleta válidos; no JPEG, decodifica a codificação de Huffman de cada varredura e exige que
//   ela termine exatamente no fim dos blocos da imagem. As funções do servidor usam esta.
//
// Não é possível detectar informação escondida nos próprios pixels ou nos valores dos parâmetros
// de codificação (esteganografia); ver docs/08-guia-instalacao.md §2.6 e o registro (C-01).

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_IMAGE_SIDE = 8000;
export const MAX_IMAGE_PIXELS = 40_000_000;
/** Limite dos dados descompactados de um PNG (bytes de filtro + amostras), conferido antes de descompactar. */
export const MAX_PNG_RAW_BYTES = 160 * 1024 * 1024;
/** Limite de blocos 8×8 de um JPEG (todos os componentes), conferido antes de percorrer as varreduras. */
export const MAX_JPEG_BLOCKS = 2_600_000;
/**
 * Orçamento de trabalho das varreduras de um JPEG, em visitas a blocos (nos refinamentos de AC,
 * vezes os coeficientes da faixa), por bloco do quadro. A progressão padrão do libjpeg chega a
 * cerca de 130 (dois refinamentos de toda a faixa de AC); o dobro disso impede que muitas
 * varreduras baratas (EOBRUN) multipliquem o trabalho sem recusar imagens comuns.
 */
export const JPEG_WORK_PER_BLOCK = 256;
/** Máximo de varreduras de um JPEG: o Chromium não abre imagens com 100 ou mais. */
export const MAX_JPEG_SCANS = 99;

export type ImageInfo = { mime: 'image/jpeg' | 'image/png'; ext: 'jpg' | 'png'; width: number; height: number };

export type ImageCheck = { ok: true; info: ImageInfo } | { ok: false; error: ImageError };

export type ImageError =
  'empty' | 'too_large' | 'unsupported_type' | 'malformed' | 'metadata_present' | 'bad_dimensions';

type Fail = { ok: false; error: ImageError };
const fail = (error: ImageError): Fail => ({ ok: false, error });

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

// Leitura de byte com limite: fora do buffer vale 0 (os chamadores já conferem os tamanhos).
function at(b: Uint8Array, i: number): number {
  return b[i] ?? 0;
}

function u16(b: Uint8Array, i: number) {
  return (at(b, i) << 8) | at(b, i + 1);
}

function u32(b: Uint8Array, i: number) {
  return ((at(b, i) << 24) >>> 0) + (at(b, i + 1) << 16) + (at(b, i + 2) << 8) + at(b, i + 3);
}

function checkDimensions(width: number, height: number): boolean {
  return (
    width >= 1 &&
    height >= 1 &&
    width <= MAX_IMAGE_SIDE &&
    height <= MAX_IMAGE_SIDE &&
    width * height <= MAX_IMAGE_PIXELS
  );
}

// ---- PNG -------------------------------------------------------------------------------------

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(b: Uint8Array, start: number, end: number): number {
  let c = 0xffffffff;
  for (let i = start; i < end; i++) c = (CRC_TABLE[(c ^ at(b, i)) & 0xff] ?? 0) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// Canais por tipo de cor e profundidades válidas (PNG, seção 11.2.2).
const PNG_CHANNELS: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
const PNG_DEPTHS: Record<number, number[]> = {
  0: [1, 2, 4, 8, 16],
  2: [8, 16],
  3: [1, 2, 4, 8],
  4: [8, 16],
  6: [8, 16],
};
// Passagens do entrelaçamento Adam7: início em x/y e passo em x/y.
const ADAM7: Array<[number, number, number, number]> = [
  [0, 0, 8, 8],
  [4, 0, 8, 8],
  [0, 4, 4, 8],
  [2, 0, 4, 4],
  [0, 2, 2, 4],
  [1, 0, 2, 2],
  [0, 1, 1, 2],
];
// Auxiliares permitidos (cor e densidade). Todos vêm antes do IDAT e no máximo uma vez; os quatro
// primeiros também antes do PLTE. Qualquer outro (eXIf, tEXt, iTXt, zTXt, tIME, iCCP, privados…)
// é tratado como metadado.
const PNG_BEFORE_PLTE = new Set(['gAMA', 'cHRM', 'sRGB', 'sBIT']);
const PNG_ANCILLARY = new Set([...PNG_BEFORE_PLTE, 'tRNS', 'bKGD', 'pHYs']);

type PngImage = {
  width: number;
  height: number;
  depth: number;
  colorType: number;
  interlace: number;
  paletteEntries: number;
  idat: Array<[number, number]>;
};

/** Linhas de cada passagem: quantidade e bytes por linha (sem o byte de filtro). */
function pngRows(png: PngImage): Array<{ rows: number; width: number; rowBytes: number }> {
  const bits = (PNG_CHANNELS[png.colorType] ?? 0) * png.depth;
  const pass = (w: number, h: number) => ({ rows: h, width: w, rowBytes: Math.ceil((w * bits) / 8) });
  if (!png.interlace) return [pass(png.width, png.height)];
  return ADAM7.map(([x0, y0, dx, dy]) =>
    pass(Math.max(0, Math.ceil((png.width - x0) / dx)), Math.max(0, Math.ceil((png.height - y0) / dy))),
  ).filter((p) => p.rows > 0 && p.width > 0);
}

function pngRawSize(png: PngImage): number {
  return pngRows(png).reduce((n, p) => n + p.rows * (1 + p.rowBytes), 0);
}

/** Confere tamanho e conteúdo de cada auxiliar permitido conforme o tipo de cor. */
function pngAncillaryOk(type: string, b: Uint8Array, start: number, length: number, png: PngImage): boolean {
  const max = 2 ** png.depth;
  const samples = (n: number) =>
    length === 2 * n && Array.from({ length: n }, (_, i) => u16(b, start + 2 * i)).every((v) => v < max);
  switch (type) {
    case 'gAMA':
      return length === 4 && u32(b, start) > 0;
    case 'cHRM':
      return length === 32;
    case 'sRGB':
      return length === 1 && at(b, start) <= 3;
    case 'sBIT': {
      const n = png.colorType === 3 ? 3 : (PNG_CHANNELS[png.colorType] ?? 0);
      const top = png.colorType === 3 ? 8 : png.depth;
      if (length !== n) return false;
      for (let i = 0; i < n; i++) if (at(b, start + i) < 1 || at(b, start + i) > top) return false;
      return true;
    }
    case 'bKGD':
      if (png.colorType === 3) return length === 1 && at(b, start) < png.paletteEntries;
      return samples(png.colorType === 0 || png.colorType === 4 ? 1 : 3);
    case 'tRNS':
      if (png.colorType === 3) return length >= 1 && length <= png.paletteEntries;
      if (png.colorType === 0) return samples(1);
      if (png.colorType === 2) return samples(3);
      return false; // tipos com alfa não têm tRNS
    case 'pHYs':
      return length === 9 && u32(b, start) > 0 && u32(b, start + 4) > 0 && at(b, start + 8) <= 1;
    default:
      return false;
  }
}

function parsePng(b: Uint8Array): { ok: true; png: PngImage } | Fail {
  const png: PngImage = { width: 0, height: 0, depth: 0, colorType: 0, interlace: 0, paletteEntries: 0, idat: [] };
  const seen = new Set<string>();
  let offset = 8;
  let idat: 'before' | 'inside' | 'after' = 'before';
  while (offset + 12 <= b.length) {
    const length = u32(b, offset);
    const type = String.fromCharCode(at(b, offset + 4), at(b, offset + 5), at(b, offset + 6), at(b, offset + 7));
    const start = offset + 8;
    const end = start + length;
    const next = end + 4; // dados + CRC
    if (length > 0x7fffffff || next > b.length) return fail('malformed');
    if (!/^[A-Za-z]{4}$/.test(type)) return fail('malformed');
    if (crc32(b, offset + 4, end) !== u32(b, end)) return fail('malformed');
    if (idat === 'inside' && type !== 'IDAT') idat = 'after';

    if (offset === 8) {
      if (type !== 'IHDR' || length !== 13) return fail('malformed');
      png.width = u32(b, start);
      png.height = u32(b, start + 4);
      png.depth = at(b, start + 8);
      png.colorType = at(b, start + 9);
      png.interlace = at(b, start + 12);
      if (!(PNG_DEPTHS[png.colorType] ?? []).includes(png.depth)) return fail('malformed');
      if (at(b, start + 10) !== 0 || at(b, start + 11) !== 0 || png.interlace > 1) return fail('malformed');
      if (!checkDimensions(png.width, png.height)) return fail('bad_dimensions');
    } else if (type === 'IHDR') {
      return fail('malformed');
    } else if (type === 'PLTE') {
      // PLTE é obrigatório e indispensável na imagem indexada. Em RGB/RGBA o formato o admite como
      // sugestão de paleta, mas ele não muda a imagem e carrega até 768 bytes livres: o CampusPet o
      // recusa (a preparação no navegador gera cópias sem ele).
      if (png.colorType === 2 || png.colorType === 6) return fail('metadata_present');
      if (png.colorType !== 3 || seen.has(type) || idat !== 'before') return fail('malformed');
      const entries = length / 3;
      if (length === 0 || length % 3 !== 0 || entries > 2 ** png.depth) return fail('malformed');
      png.paletteEntries = entries;
    } else if (type === 'IDAT') {
      if (idat === 'after' || (png.colorType === 3 && !png.paletteEntries)) return fail('malformed');
      idat = 'inside';
      png.idat.push([start, end]);
    } else if (type === 'IEND') {
      // IEND vazio e no último byte do arquivo: nada é aceito depois do terminador.
      if (idat === 'before' || length !== 0 || next !== b.length) return fail('malformed');
      return { ok: true, png };
    } else if (PNG_ANCILLARY.has(type)) {
      if (seen.has(type) || idat !== 'before') return fail('malformed');
      if (PNG_BEFORE_PLTE.has(type) && seen.has('PLTE')) return fail('malformed');
      if ((type === 'tRNS' || type === 'bKGD') && png.colorType === 3 && !seen.has('PLTE')) return fail('malformed');
      if (!pngAncillaryOk(type, b, start, length, png)) return fail('malformed');
    } else {
      return fail('metadata_present');
    }
    seen.add(type);
    offset = next;
  }
  return fail('malformed');
}

/**
 * Descompacta os IDAT em fluxo, sem guardar a imagem: interrompe ao passar do tamanho esperado e
 * exige que o conteúdo comprimido termine exatamente no fim (sem sobras nem truncamento). Em cada
 * linha confere o tipo de filtro e, na imagem indexada com paleta menor que a profundidade
 * permite, desfaz o filtro da linha (guardando só a linha anterior) e confere se cada índice
 * existe na paleta.
 */
async function verifyPngData(b: Uint8Array, png: PngImage): Promise<boolean> {
  const passes = pngRows(png);
  const expected = pngRawSize(png);
  const checkIndex = png.colorType === 3 && png.paletteEntries < 2 ** png.depth;
  const perByte = 8 / png.depth;
  const mask = (1 << png.depth) - 1;
  let passIndex = 0;
  let row = 0;
  let col = 0; // posição na linha atual: 0 é o byte de filtro
  let filter = 0;
  // Imagem indexada: no máximo 8 bits por pixel, então o filtro olha 1 byte à esquerda.
  let prev = new Uint8Array(checkIndex ? (passes[0]?.rowBytes ?? 0) : 0);
  let cur = new Uint8Array(prev.length);
  const paeth = (a: number, up: number, c: number) => {
    const p = a + up - c;
    const pa = Math.abs(p - a);
    const pb = Math.abs(p - up);
    const pc = Math.abs(p - c);
    return pa <= pb && pa <= pc ? a : pb <= pc ? up : c;
  };
  const consume = (chunk: Uint8Array): boolean => {
    for (let i = 0; i < chunk.length; i++) {
      const p = passes[passIndex];
      if (!p) return false;
      const value = chunk[i] ?? 0;
      if (col === 0) {
        if (value > 4) return false;
        filter = value;
      } else if (checkIndex) {
        const x = col - 1;
        const left = x > 0 ? (cur[x - 1] ?? 0) : 0;
        const up = prev[x] ?? 0;
        const upLeft = x > 0 ? (prev[x - 1] ?? 0) : 0;
        const predictor =
          filter === 1
            ? left
            : filter === 2
              ? up
              : filter === 3
                ? (left + up) >> 1
                : filter === 4
                  ? paeth(left, up, upLeft)
                  : 0;
        const byte = (value + predictor) & 0xff;
        cur[x] = byte;
        const first = x * perByte;
        const count = Math.min(perByte, p.width - first);
        for (let s = 0; s < count; s++) {
          if (((byte >> (8 - png.depth * (s + 1))) & mask) >= png.paletteEntries) return false;
        }
      }
      col += 1;
      if (col > p.rowBytes) {
        col = 0;
        row += 1;
        if (checkIndex) [prev, cur] = [cur, prev];
        if (row === p.rows) {
          row = 0;
          passIndex += 1;
          // Cada passagem do entrelaçamento começa sem linha anterior.
          if (checkIndex) {
            prev = new Uint8Array(passes[passIndex]?.rowBytes ?? 0);
            cur = new Uint8Array(prev.length);
          }
        }
      }
    }
    return true;
  };

  const stream = new DecompressionStream('deflate');
  const writer = stream.writable.getWriter();
  const writing = (async () => {
    for (const [start, end] of png.idat) await writer.write(b.slice(start, end));
    await writer.close();
  })().catch(() => undefined);
  const reader = stream.readable.getReader();
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > expected || !consume(value)) {
        await reader.cancel().catch(() => undefined);
        return false;
      }
    }
  } catch {
    // Fluxo inválido, truncado ou com dados depois do fim do conteúdo comprimido.
    return false;
  }
  await writing;
  return total === expected;
}

// ---- JPEG ------------------------------------------------------------------------------------

// Somente codificação de Huffman sequencial (SOF0 base, SOF1 estendido) e progressiva (SOF2), em
// 8 bits: é o que os navegadores exibem. Aritmético, sem perdas e hierárquico são recusados.
const JPEG_SOF = new Set([0xc0, 0xc1, 0xc2]);

type HuffTable = { maxcode: Int32Array; valptr: Int32Array; mincode: Int32Array; values: Uint8Array };
type Component = {
  id: number;
  h: number;
  v: number;
  tq: number;
  bpl: number;
  bpc: number;
  gridW: number;
  gridH: number;
};
type Frame = { progressive: boolean; width: number; height: number; comps: Component[]; mcusX: number; mcusY: number };
type Scan = {
  comps: Array<{ comp: Component; dc: number; ac: number; index: number }>;
  ss: number;
  se: number;
  ah: number;
  al: number;
};

// APPn permitidos só com estrutura fixa, sem campo livre: APP0 JFIF sem miniatura (16 bytes) e
// APP14 Adobe (14 bytes). Os demais (APP1 EXIF/XMP com GPS, APP2 perfil ICC, APP13 IPTC etc.) e
// COM são metadados e são recusados.
function appSegmentOk(b: Uint8Array, offset: number, marker: number, length: number): boolean {
  const id = (text: string) => [...text].every((c, i) => at(b, offset + 4 + i) === c.charCodeAt(0));
  if (marker === 0xe0) {
    // "JFIF" + NUL, versão 1.x, unidade 0–2, densidades não nulas e miniatura 0x0.
    return (
      length === 16 &&
      id('JFIF\u0000') &&
      at(b, offset + 9) === 1 &&
      at(b, offset + 11) <= 2 &&
      u16(b, offset + 12) > 0 &&
      u16(b, offset + 14) > 0 &&
      at(b, offset + 16) === 0 &&
      at(b, offset + 17) === 0
    );
  }
  // "Adobe", versão 100, transformação de cor 0–2.
  if (marker === 0xee) return length === 14 && id('Adobe') && u16(b, offset + 9) === 100 && at(b, offset + 15) <= 2;
  return false;
}

/** Monta a tabela canônica; recusa contagens que excedem o espaço de códigos ou símbolos repetidos. */
function buildHuffman(counts: number[], values: Uint8Array): HuffTable | null {
  const maxcode = new Int32Array(18).fill(-1);
  const valptr = new Int32Array(17);
  const mincode = new Int32Array(17);
  let code = 0;
  let k = 0;
  for (let l = 1; l <= 16; l++) {
    const n = counts[l - 1] ?? 0;
    mincode[l] = code;
    valptr[l] = k;
    code += n;
    k += n;
    if (n) maxcode[l] = code - 1;
    // O código formado só por bits 1 é reservado (o próximo código precisa caber no comprimento).
    if (code >= 2 ** l) return null;
    code <<= 1;
  }
  if (new Set(values).size !== values.length) return null;
  return { maxcode, valptr, mincode, values };
}

/** Lê os segmentos DQT/DHT/SOF/SOS conferindo tamanho exato e conteúdo; retorna a estrutura para a varredura. */
function inspectJpegStructure(b: Uint8Array): { ok: true; info: ImageInfo } | Fail {
  const result = walkJpeg(b, null);
  return result.ok ? { ok: true, info: result.info } : result;
}

type Tables = Array<Array<HuffTable | null>>;
type ScanHandler = (scan: Scan, frame: Frame, start: number, restart: number, tables: Tables) => number | null;

/**
 * Percorre o arquivo inteiro. Sem `onScan`, os dados comprimidos de cada varredura são apenas
 * atravessados (FF00, RST); com `onScan`, a varredura é decodificada e precisa terminar exatamente
 * onde começa o próximo marcador.
 */
function walkJpeg(b: Uint8Array, onScan: ScanHandler | null): { ok: true; info: ImageInfo } | Fail {
  let offset = 2;
  let frame: Frame | null = null;
  let restart = 0;
  let sawScan = false;
  let segments = 0;
  const quant: Array<'free' | 'defined' | 'used'> = ['free', 'free', 'free', 'free'];
  const huff: Tables = [
    [null, null, null, null],
    [null, null, null, null],
  ];
  const huffUsed: boolean[][] = [
    [false, false, false, false],
    [false, false, false, false],
  ];
  const seenApp = new Set<number>();
  // Componentes transmitidos: no sequencial, uma varredura por componente; no progressivo, a
  // aproximação atual (Al) de cada coeficiente, -1 enquanto ainda não transmitido.
  let progression: Int8Array[] = [];
  let sequentialDone: boolean[] = [];
  let work = 0;
  let scans = 0;
  for (;;) {
    if (offset + 2 > b.length || at(b, offset) !== 0xff) return fail('malformed');
    const marker = at(b, offset + 1);
    if (marker === 0xff) {
      offset += 1; // preenchimento antes de marcador
      continue;
    }
    if (marker === 0xd9) {
      if (!sawScan || !frame || offset + 2 !== b.length) return fail('malformed');
      // Todo componente do quadro precisa ter sido transmitido (no progressivo, ao menos o DC).
      if (frame.progressive ? progression.some((c) => c[0] === -1) : sequentialDone.includes(false)) {
        return fail('malformed');
      }
      // Tabelas definidas e nunca usadas seriam bytes livres.
      if (quant.includes('defined') || huff.some((t, c) => t.some((h, i) => h && !huffUsed[c]?.[i]))) {
        return fail('malformed');
      }
      return { ok: true, info: { mime: 'image/jpeg', ext: 'jpg', width: frame.width, height: frame.height } };
    }
    if (offset + 4 > b.length) return fail('malformed');
    const length = u16(b, offset + 2);
    const start = offset + 4;
    const end = offset + 2 + length;
    if (length < 2 || end > b.length) return fail('malformed');
    segments += 1;

    if ((marker >= 0xe0 && marker <= 0xef) || marker === 0xfe) {
      const fixed = marker === 0xe0 || marker === 0xee;
      if (!fixed || !appSegmentOk(b, offset, marker, length)) return fail('metadata_present');
      // JFIF só como primeiro segmento; cada um no máximo uma vez, antes do quadro.
      if (seenApp.has(marker) || frame || (marker === 0xe0 && segments !== 1)) return fail('malformed');
      seenApp.add(marker);
    } else if (marker === 0xdb) {
      let p = start;
      while (p < end) {
        const pq = at(b, p) >> 4;
        const tq = at(b, p) & 15;
        const size = 1 + 64 * (pq + 1);
        if (pq > 1 || tq > 3 || p + size > end) return fail('malformed');
        for (let i = 0; i < 64; i++)
          if ((pq ? u16(b, p + 1 + 2 * i) : at(b, p + 1 + i)) === 0) return fail('malformed');
        if (quant[tq] === 'defined') return fail('malformed'); // redefinida sem uso
        quant[tq] = 'defined';
        p += size;
      }
      if (p !== end) return fail('malformed');
    } else if (marker === 0xc4) {
      let p = start;
      while (p < end) {
        const tc = at(b, p) >> 4;
        const th = at(b, p) & 15;
        if (tc > 1 || th > 3 || p + 17 > end) return fail('malformed');
        const counts = Array.from({ length: 16 }, (_, i) => at(b, p + 1 + i));
        const total = counts.reduce((n, c) => n + c, 0);
        if (total === 0 || total > 256 || p + 17 + total > end) return fail('malformed');
        const values = b.subarray(p + 17, p + 17 + total);
        // DC: categorias 0–11; AC: tamanho 0–10 (8 bits).
        if (values.some((v) => (tc === 0 ? v > 11 : (v & 15) > 10))) return fail('malformed');
        const table = buildHuffman(counts, values);
        if (!table) return fail('malformed');
        const row = huff[tc]!;
        if (row[th] && !huffUsed[tc]![th]) return fail('malformed'); // redefinida sem uso
        row[th] = table;
        huffUsed[tc]![th] = false;
        p += 17 + total;
      }
      if (p !== end) return fail('malformed');
    } else if (JPEG_SOF.has(marker)) {
      const nf = at(b, start + 5);
      if (frame || at(b, start) !== 8 || ![1, 3, 4].includes(nf) || length !== 8 + 3 * nf) return fail('malformed');
      const height = u16(b, start + 1);
      const width = u16(b, start + 3);
      if (!width || !height) return fail('malformed'); // altura via DNL não é aceita
      if (!checkDimensions(width, height)) return fail('bad_dimensions');
      const raw = Array.from({ length: nf }, (_, i) => ({
        id: at(b, start + 6 + 3 * i),
        h: at(b, start + 7 + 3 * i) >> 4,
        v: at(b, start + 7 + 3 * i) & 15,
        tq: at(b, start + 8 + 3 * i),
      }));
      if (new Set(raw.map((c) => c.id)).size !== nf) return fail('malformed');
      if (raw.some((c) => c.h < 1 || c.h > 4 || c.v < 1 || c.v > 4 || c.tq > 3)) return fail('malformed');
      const hmax = Math.max(...raw.map((c) => c.h));
      const vmax = Math.max(...raw.map((c) => c.v));
      const mcusX = Math.ceil(width / (8 * hmax));
      const mcusY = Math.ceil(height / (8 * vmax));
      const comps = raw.map((c) => ({
        ...c,
        bpl: Math.ceil(Math.ceil((width * c.h) / hmax) / 8),
        bpc: Math.ceil(Math.ceil((height * c.v) / vmax) / 8),
        gridW: mcusX * c.h,
        gridH: mcusY * c.v,
      }));
      if (comps.reduce((n, c) => n + c.gridW * c.gridH, 0) > MAX_JPEG_BLOCKS) return fail('bad_dimensions');
      frame = { progressive: marker === 0xc2, width, height, comps, mcusX, mcusY };
      progression = comps.map(() => new Int8Array(64).fill(-1));
      sequentialDone = comps.map(() => false);
    } else if (marker === 0xdd) {
      if (length !== 4) return fail('malformed');
      restart = u16(b, start);
    } else if (marker === 0xda) {
      const ns = at(b, start);
      scans += 1;
      if (!frame || ns < 1 || ns > 4 || length !== 6 + 2 * ns || scans > MAX_JPEG_SCANS) return fail('malformed');
      const f: Frame = frame;
      const ss = at(b, start + 1 + 2 * ns);
      const se = at(b, start + 2 + 2 * ns);
      const ah = at(b, start + 3 + 2 * ns) >> 4;
      const al = at(b, start + 3 + 2 * ns) & 15;
      const comps: Scan['comps'] = [];
      let lastIndex = -1;
      for (let i = 0; i < ns; i++) {
        const index = f.comps.findIndex((c) => c.id === at(b, start + 1 + 2 * i));
        const comp = f.comps[index];
        // Componentes do quadro, sem repetição e na ordem do quadro.
        if (!comp || index <= lastIndex) return fail('malformed');
        lastIndex = index;
        comps.push({ comp, dc: at(b, start + 2 + 2 * i) >> 4, ac: at(b, start + 2 + 2 * i) & 15, index });
      }
      if (f.progressive) {
        const dcScan = ss === 0;
        if (se > 63 || ss > se || (dcScan && se !== 0) || (!dcScan && ns !== 1)) return fail('malformed');
        if (al > 13 || (ah !== 0 && al !== ah - 1)) return fail('malformed');
      } else if (ss !== 0 || se !== 63 || ah !== 0 || al !== 0) {
        return fail('malformed');
      }
      if (ns > 1 && comps.reduce((n, c) => n + c.comp.h * c.comp.v, 0) > 10) return fail('malformed');
      if (f.progressive) {
        // Ordem das aproximações sucessivas por coeficiente: a primeira tem Ah = 0; as seguintes,
        // Ah igual ao Al anterior. AC só depois do DC inicial do componente.
        for (const c of comps) {
          const state = progression[c.index]!;
          if (ss > 0 && state[0] === -1) return fail('malformed');
          for (let k = ss; k <= se; k++) {
            if ((ah === 0 && state[k] !== -1) || (ah !== 0 && state[k] !== ah)) return fail('malformed');
            state[k] = al;
          }
        }
      } else {
        for (const c of comps) {
          if (sequentialDone[c.index]) return fail('malformed');
          sequentialDone[c.index] = true;
        }
      }
      const blocks =
        comps.length === 1
          ? comps[0]!.comp.bpl * comps[0]!.comp.bpc
          : f.mcusX * f.mcusY * comps.reduce((n, c) => n + c.comp.h * c.comp.v, 0);
      work += blocks * (f.progressive && ss > 0 && ah > 0 ? se - ss + 1 : 1);
      const frameBlocks = f.comps.reduce((n, c) => n + c.gridW * c.gridH, 0);
      if (work > frameBlocks * JPEG_WORK_PER_BLOCK) return fail('malformed');
      const needsDc = ss === 0 && ah === 0;
      const needsAc = se > 0;
      for (const c of comps) {
        if (quant[c.comp.tq] === 'free') return fail('malformed');
        quant[c.comp.tq] = 'used';
        if (needsDc) {
          if (!huff[0]![c.dc]) return fail('malformed');
          huffUsed[0]![c.dc] = true;
        }
        if (needsAc) {
          if (!huff[1]![c.ac]) return fail('malformed');
          huffUsed[1]![c.ac] = true;
        }
      }
      sawScan = true;
      const scan: Scan = { comps, ss, se, ah, al };
      if (onScan) {
        const after = onScan(scan, f, end, restart, huff);
        if (after === null) return fail('malformed');
        offset = after;
        continue;
      }
      offset = skipScan(b, end);
      continue;
    } else {
      // SOI repetido, RST fora de varredura, TEM, DNL, DAC, SOF não suportados e reservados.
      return fail('malformed');
    }
    offset = end;
  }
}

/** Atravessa os dados comprimidos (FF00 e RST pertencem à varredura) até o próximo marcador. */
function skipScan(b: Uint8Array, offset: number): number {
  while (offset < b.length) {
    if (at(b, offset) !== 0xff) {
      offset += 1;
      continue;
    }
    const next = at(b, offset + 1);
    if (next === 0x00 || (next >= 0xd0 && next <= 0xd7)) offset += 2;
    else if (next === 0xff) offset += 1;
    else break;
  }
  return offset;
}

class BitReader {
  private bits = 0;
  private count = 0;
  // Campos declarados à parte (sem propriedades de parâmetro), para o Node carregar este arquivo
  // direto do TypeScript na avaliação de arquivos armazenados (B-21).
  private readonly b: Uint8Array;
  public pos: number;
  constructor(b: Uint8Array, pos: number) {
    this.b = b;
    this.pos = pos;
  }

  bit(): number {
    if (this.count === 0) {
      const byte = at(this.b, this.pos);
      if (this.pos >= this.b.length) throw new Error('fim');
      if (byte === 0xff) {
        // Dentro da varredura, FF só aparece como FF00; um marcador aqui significa dados faltando.
        if (at(this.b, this.pos + 1) !== 0x00) throw new Error('marcador');
        this.pos += 2;
      } else {
        this.pos += 1;
      }
      this.bits = byte;
      this.count = 8;
    }
    this.count -= 1;
    return (this.bits >> this.count) & 1;
  }

  receive(n: number): number {
    let v = 0;
    for (let i = 0; i < n; i++) v = (v << 1) | this.bit();
    return v;
  }

  decode(t: HuffTable): number {
    let code = 0;
    for (let l = 1; l <= 16; l++) {
      code = (code << 1) | this.bit();
      if (code <= (t.maxcode[l] ?? -1)) return t.values[(t.valptr[l] ?? 0) + code - (t.mincode[l] ?? 0)] ?? 0;
    }
    throw new Error('código inválido');
  }

  /** Descarta o preenchimento (até 7 bits) no fim de um intervalo. */
  align() {
    this.count = 0;
  }
}

/**
 * Decodifica a codificação de Huffman de todas as varreduras (sem calcular pixels). Cada varredura
 * precisa conter exatamente os blocos da imagem, com os marcadores RST na sequência e nada depois
 * do último bloco. Na progressiva, guarda só quais coeficientes já são não nulos (1 bit cada).
 */
function verifyJpegData(b: Uint8Array): boolean {
  let nonzero: Uint8Array[] | null = null;
  const result = walkJpeg(b, (scan, frame, start, restart, tables) => {
    if (frame.progressive && !nonzero) nonzero = frame.comps.map((c) => new Uint8Array(c.gridW * c.gridH * 8));
    try {
      return decodeScan(b, start, scan, frame, restart, tables, nonzero);
    } catch {
      return null;
    }
  });
  return result.ok;
}

function decodeScan(
  b: Uint8Array,
  start: number,
  scan: Scan,
  frame: Frame,
  restart: number,
  tables: Tables,
  nonzero: Uint8Array[] | null,
): number | null {
  const reader = new BitReader(b, start);
  const single = scan.comps.length === 1;
  const only = scan.comps[0]!;
  const units = single ? only.comp.bpl * only.comp.bpc : frame.mcusX * frame.mcusY;
  let eobrun = 0;
  let rst = 0;

  const isNz = (ci: number, block: number, k: number) => ((nonzero![ci]![block * 8 + (k >> 3)] ?? 0) >> (k & 7)) & 1;
  const setNz = (ci: number, block: number, k: number) => {
    const arr = nonzero![ci]!;
    arr[block * 8 + (k >> 3)] = (arr[block * 8 + (k >> 3)] ?? 0) | (1 << (k & 7));
  };
  // Bits de correção de um bloco coberto por EOBRUN no refinamento: um por coeficiente já não nulo
  // entre `from` e `scan.se`. Percorre bytes do mapa (até 8 por bloco), não posição por posição.
  const skipRefinement = (ci: number, block: number, from: number) => {
    const arr = nonzero![ci]!;
    for (let byte = from >> 3; byte <= scan.se >> 3; byte++) {
      let v = arr[block * 8 + byte] ?? 0;
      if (byte === from >> 3) v &= 0xff << (from & 7);
      if (byte === scan.se >> 3) v &= 0xff >> (7 - (scan.se & 7));
      for (; v; v &= v - 1) reader.bit();
    }
  };

  const decodeBlock = (sc: Scan['comps'][number], block: number) => {
    const dc = tables[0]![sc.dc];
    const ac = tables[1]![sc.ac];
    if (!frame.progressive) {
      const t = reader.decode(dc!);
      reader.receive(t);
      for (let k = 1; k < 64;) {
        const rs = reader.decode(ac!);
        const s = rs & 15;
        const r = rs >> 4;
        if (s === 0) {
          if (r < 15) break;
          k += 16;
          if (k > 64) throw new Error('excesso');
          continue;
        }
        k += r;
        if (k > 63) throw new Error('excesso');
        reader.receive(s);
        k += 1;
      }
      return;
    }
    if (scan.ss === 0) {
      if (scan.ah === 0) reader.receive(reader.decode(dc!));
      else reader.bit();
      return;
    }
    const ci = sc.index;
    if (scan.ah === 0) {
      if (eobrun > 0) {
        eobrun -= 1;
        return;
      }
      for (let k = scan.ss; k <= scan.se;) {
        const rs = reader.decode(ac!);
        const s = rs & 15;
        const r = rs >> 4;
        if (s === 0) {
          if (r < 15) {
            eobrun = (1 << r) - 1 + (r ? reader.receive(r) : 0);
            break;
          }
          k += 16;
          if (k > scan.se + 1) throw new Error('excesso');
          continue;
        }
        k += r;
        if (k > scan.se) throw new Error('excesso');
        reader.receive(s);
        setNz(ci, block, k);
        k += 1;
      }
      return;
    }
    // Refinamento de AC (aproximações sucessivas), como no libjpeg.
    let k = scan.ss;
    if (eobrun <= 0) {
      for (; k <= scan.se; k++) {
        const rs = reader.decode(ac!);
        let r = rs >> 4;
        const s = rs & 15;
        if (s) {
          if (s !== 1) throw new Error('refinamento');
          reader.bit();
        } else if (r !== 15) {
          eobrun = (1 << r) + (r ? reader.receive(r) : 0);
          break;
        }
        do {
          if (isNz(ci, block, k)) {
            reader.bit();
          } else {
            if (--r < 0) break;
          }
          k += 1;
        } while (k <= scan.se);
        // Sem a posição zero pedida (coeficiente novo ou 16ª do ZRL) dentro da faixa: excesso.
        if (r >= 0) throw new Error('excesso');
        if (s) setNz(ci, block, k);
      }
    }
    if (eobrun > 0) {
      if (k <= scan.se) skipRefinement(ci, block, k);
      eobrun -= 1;
    }
  };

  // Depois de `done` unidades: se um intervalo de reinício terminou (e não é o fim), exige o RST
  // seguinte da sequência. Uma sequência de EOB não atravessa o reinício (T.81, G.1.2.2).
  const afterUnits = (done: number): boolean => {
    if (!restart || done === units || done % restart !== 0) return true;
    if (eobrun !== 0) return false;
    reader.align();
    let p = reader.pos;
    while (at(b, p) === 0xff && at(b, p + 1) === 0xff) p += 1;
    if (at(b, p) !== 0xff || at(b, p + 1) !== 0xd0 + (rst % 8)) return false;
    reader.pos = p + 2;
    rst += 1;
    return true;
  };
  const progressiveAc = single && frame.progressive && scan.ss > 0;

  for (let unit = 0; unit < units;) {
    if (progressiveAc && eobrun > 0) {
      // Blocos cobertos por EOBRUN são tratados em lote até o fim do intervalo: no AC inicial não
      // leem nada; no refinamento, só um bit de correção por coeficiente já não nulo da faixa.
      const end = restart ? Math.min(units, (Math.floor(unit / restart) + 1) * restart) : units;
      const n = Math.min(eobrun, end - unit);
      if (scan.ah > 0) {
        for (let u = unit; u < unit + n; u++) {
          skipRefinement(only.index, Math.floor(u / only.comp.bpl) * only.comp.gridW + (u % only.comp.bpl), scan.ss);
        }
      }
      eobrun -= n;
      unit += n;
      if (!afterUnits(unit)) return null;
      continue;
    }
    if (single) {
      const row = Math.floor(unit / only.comp.bpl);
      const col = unit % only.comp.bpl;
      decodeBlock(only, row * only.comp.gridW + col);
    } else {
      const my = Math.floor(unit / frame.mcusX);
      const mx = unit % frame.mcusX;
      for (const sc of scan.comps) {
        for (let v = 0; v < sc.comp.v; v++) {
          for (let h = 0; h < sc.comp.h; h++) {
            decodeBlock(sc, (my * sc.comp.v + v) * sc.comp.gridW + mx * sc.comp.h + h);
          }
        }
      }
    }
    unit += 1;
    if (!afterUnits(unit)) return null;
  }
  // No fim, só o preenchimento do último byte; o próximo byte já é o marcador seguinte.
  reader.align();
  if (eobrun > 0) return null;
  const p = reader.pos;
  if (at(b, p) !== 0xff || at(b, p + 1) === 0x00 || (at(b, p + 1) >= 0xd0 && at(b, p + 1) <= 0xd7)) return null;
  return p;
}

// ---- Entrada ---------------------------------------------------------------------------------

function sniff(bytes: Uint8Array): 'png' | 'jpeg' | null {
  if (bytes.length >= 8 && PNG_SIGNATURE.every((v, i) => at(bytes, i) === v)) return 'png';
  if (bytes.length >= 4 && at(bytes, 0) === 0xff && at(bytes, 1) === 0xd8 && at(bytes, 2) === 0xff) return 'jpeg';
  return null;
}

/**
 * Confere o contêiner (síncrono, sem descompactar): o tipo declarado pelo cliente é ignorado.
 * `maxBytes` permite o limite de cada uso (fotos e logotipo: 5 MB; comprovantes: 10 MB).
 */
export function inspectImage(bytes: Uint8Array, maxBytes: number = MAX_IMAGE_BYTES): ImageCheck {
  if (bytes.length === 0) return fail('empty');
  if (bytes.length > maxBytes) return fail('too_large');
  const kind = sniff(bytes);
  if (kind === 'png') {
    const parsed = parsePng(bytes);
    if (!parsed.ok) return parsed;
    const { width, height } = parsed.png;
    return { ok: true, info: { mime: 'image/png', ext: 'png', width, height } };
  }
  if (kind === 'jpeg') return inspectJpegStructure(bytes);
  return fail('unsupported_type');
}

/**
 * Validação completa usada pelo servidor: contêiner e dados da imagem. Imagens que passam aqui têm
 * estrutura íntegra e nenhum byte fora do que o formato usa para formar a imagem.
 */
export async function validateImage(bytes: Uint8Array, maxBytes: number = MAX_IMAGE_BYTES): Promise<ImageCheck> {
  const check = inspectImage(bytes, maxBytes);
  if (!check.ok) return check;
  if (check.info.mime === 'image/png') {
    const parsed = parsePng(bytes);
    if (!parsed.ok) return parsed;
    if (pngRawSize(parsed.png) > MAX_PNG_RAW_BYTES) return fail('bad_dimensions');
    return (await verifyPngData(bytes, parsed.png)) ? check : fail('malformed');
  }
  return verifyJpegData(bytes) ? check : fail('malformed');
}
