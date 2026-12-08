// Imagens sintéticas para testes (nenhuma fotografia real).
import { crc32, deflateSync } from 'node:zlib';

function chunk(type: string, data: Uint8Array): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const typeAndData = Buffer.concat([Buffer.from(type, 'ascii'), Buffer.from(data)]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typeAndData) >>> 0);
  return Buffer.concat([length, typeAndData, crc]);
}

/** PNG RGB válido (decodificável), cor sólida; `extraChunks` permite injetar metadados. */
export function makePng(width = 4, height = 3, extraChunks: Array<[string, Uint8Array]> = []): Uint8Array {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // profundidade
  ihdr[9] = 2; // RGB
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 3, 0x7f)]);
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  return new Uint8Array(
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', ihdr),
      ...extraChunks.map(([type, data]) => chunk(type, data)),
      chunk('IDAT', deflateSync(raw)),
      chunk('IEND', new Uint8Array()),
    ]),
  );
}

/**
 * PNG indexado válido (tipo de cor 3, 8 bits): paleta com vermelho e branco; a metade de cima da
 * imagem usa o índice 0 (vermelho) e a de baixo o índice 1 (branco).
 */
export function makeIndexedPng(width = 4, height = 4, extraChunks: Array<[string, Uint8Array]> = []): Uint8Array {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // profundidade
  ihdr[9] = 3; // indexado
  const palette = new Uint8Array([0xff, 0, 0, 0xff, 0xff, 0xff]);
  const rows = Array.from({ length: height }, (_, y) =>
    Buffer.concat([Buffer.from([0]), Buffer.alloc(width, y < height / 2 ? 0 : 1)]),
  );
  return new Uint8Array(
    Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', ihdr),
      ...extraChunks.map(([type, data]) => chunk(type, data)),
      chunk('PLTE', palette),
      chunk('IDAT', deflateSync(Buffer.concat(rows))),
      chunk('IEND', new Uint8Array()),
    ]),
  );
}

function segment(marker: number, payload: number[]): number[] {
  const length = payload.length + 2;
  return [0xff, marker, length >> 8, length & 0xff, ...payload];
}

/**
 * JPEG base (SOF0) em tons de cinza, válido e decodificável: tabela de quantização e tabelas de
 * Huffman mínimas e um bloco 8×8 uniforme (cinza médio) por posição, codificado com 2 bits.
 */
export function makeJpeg(width = 4, height = 3, withExif = false): Uint8Array {
  const blocks = Math.ceil(width / 8) * Math.ceil(height / 8);
  // Cada bloco: DC categoria 0 (código "0") e fim de bloco (código "0"); preenchimento com 1.
  const scan = new Array<number>(Math.ceil((2 * blocks) / 8)).fill(0);
  const used = (2 * blocks) % 8;
  if (used) scan[scan.length - 1] = 0xff >> used;
  const bytes = [
    0xff,
    0xd8,
    ...segment(0xe0, [0x4a, 0x46, 0x49, 0x46, 0x00, 1, 1, 0, 0, 1, 0, 1, 0, 0]),
    ...(withExif ? segment(0xe1, [0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0x4d, 0x4d, 0x00, 0x2a]) : []),
    ...segment(0xdb, [0, ...new Array<number>(64).fill(1)]),
    ...segment(0xc0, [8, height >> 8, height & 0xff, width >> 8, width & 0xff, 1, 1, 0x11, 0]),
    ...segment(0xc4, [0x00, 1, ...new Array<number>(15).fill(0), 0]),
    ...segment(0xc4, [0x10, 1, ...new Array<number>(15).fill(0), 0]),
    ...segment(0xda, [1, 1, 0, 0, 0x3f, 0]),
    ...scan,
    0xff,
    0xd9,
  ];
  return new Uint8Array(bytes);
}
