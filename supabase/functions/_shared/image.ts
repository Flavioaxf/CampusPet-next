// Validação de imagens no servidor (docs/05 §6, RN-18): tipo real pela assinatura, tamanho,
// dimensões e ausência de metadados sensíveis. Módulo puro (sem APIs do Deno) para poder ser
// testado também no Vitest. Não decodifica os pixels: confere o contêiner inteiro, do cabeçalho
// ao terminador, com lista de permissão de segmentos/chunks.

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_IMAGE_SIDE = 8000;
export const MAX_IMAGE_PIXELS = 40_000_000;

export type ImageInfo = { mime: 'image/jpeg' | 'image/png'; ext: 'jpg' | 'png'; width: number; height: number };

export type ImageCheck = { ok: true; info: ImageInfo } | { ok: false; error: ImageError };

export type ImageError =
  'empty' | 'too_large' | 'unsupported_type' | 'malformed' | 'metadata_present' | 'bad_dimensions';

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
// Lista de permissão de chunks PNG (estrutura e cor). Qualquer outro, inclusive eXIf, tEXt, iTXt,
// zTXt, tIME e iCCP (perfil com texto descritivo), é tratado como metadado e recusado.
const PNG_ALLOWED_CHUNKS = new Set([
  'IHDR',
  'PLTE',
  'IDAT',
  'IEND',
  'tRNS',
  'gAMA',
  'cHRM',
  'sRGB',
  'sBIT',
  'bKGD',
  'pHYs',
]);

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

function inspectPng(b: Uint8Array): ImageCheck {
  let offset = 8;
  let width = 0;
  let height = 0;
  let sawIhdr = false;
  let sawIdat = false;
  while (offset + 12 <= b.length) {
    const length = u32(b, offset);
    const type = String.fromCharCode(at(b, offset + 4), at(b, offset + 5), at(b, offset + 6), at(b, offset + 7));
    const dataStart = offset + 8;
    const next = dataStart + length + 4; // dados + CRC
    if (next > b.length) return { ok: false, error: 'malformed' };
    if (!sawIhdr) {
      if (type !== 'IHDR' || length !== 13) return { ok: false, error: 'malformed' };
      width = u32(b, dataStart);
      height = u32(b, dataStart + 4);
      sawIhdr = true;
    } else if (!PNG_ALLOWED_CHUNKS.has(type) || type === 'IHDR') {
      return { ok: false, error: /^[A-Za-z]{4}$/.test(type) ? 'metadata_present' : 'malformed' };
    } else if (type === 'IDAT') {
      sawIdat = true;
    } else if (type === 'IEND') {
      // IEND precisa ser o último byte do arquivo: nada é aceito depois do terminador.
      if (!sawIdat || length !== 0 || next !== b.length) return { ok: false, error: 'malformed' };
      if (!checkDimensions(width, height)) return { ok: false, error: 'bad_dimensions' };
      return { ok: true, info: { mime: 'image/png', ext: 'png', width, height } };
    }
    offset = next;
  }
  return { ok: false, error: 'malformed' };
}

// Marcadores SOF com dimensões (exclui DHT C4, JPG C8 e DAC CC).
const JPEG_SOF = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
// APPn permitidos só com estrutura fixa, sem campo livre: APP0 JFIF sem miniatura (16 bytes) e
// APP14 Adobe (14 bytes). Os demais (APP1 EXIF/XMP com GPS, APP2 perfil ICC com textos
// descritivos, APP13 IPTC etc.) e COM são metadados e são recusados.
function allowedAppSegment(b: Uint8Array, offset: number, marker: number, length: number): boolean {
  const id = (text: string) => [...text].every((c, i) => at(b, offset + 4 + i) === c.charCodeAt(0));
  if (marker === 0xe0) {
    // "JFIF" + NUL, versão, unidades, densidades e miniatura 0x0.
    return length === 16 && id('JFIF\u0000') && at(b, offset + 16) === 0 && at(b, offset + 17) === 0;
  }
  if (marker === 0xee) return length === 14 && id('Adobe');
  return false;
}

/**
 * Percorre o arquivo inteiro: segmentos de cabeçalho, dados de cada varredura (com bytes de
 * preenchimento e RST) e segmentos entre varreduras (JPEG progressivo), até o EOI, que precisa
 * encerrar o arquivo. Não decodifica os pixels.
 */
function inspectJpeg(b: Uint8Array): ImageCheck {
  let offset = 2;
  let width = 0;
  let height = 0;
  let sawSos = false;
  for (;;) {
    if (offset + 2 > b.length || at(b, offset) !== 0xff) return { ok: false, error: 'malformed' };
    const marker = at(b, offset + 1);
    if (marker === 0xff) {
      offset += 1; // preenchimento antes de marcador
      continue;
    }
    if (marker === 0xd9) {
      if (!sawSos || !width || !height || offset + 2 !== b.length) return { ok: false, error: 'malformed' };
      if (!checkDimensions(width, height)) return { ok: false, error: 'bad_dimensions' };
      return { ok: true, info: { mime: 'image/jpeg', ext: 'jpg', width, height } };
    }
    // SOI repetido, RST fora de varredura, TEM e reservados não têm lugar aqui.
    if (marker === 0xd8 || marker === 0x01 || marker === 0x00 || (marker >= 0xd0 && marker <= 0xd7)) {
      return { ok: false, error: 'malformed' };
    }
    if (offset + 4 > b.length) return { ok: false, error: 'malformed' };
    const length = u16(b, offset + 2);
    if (length < 2 || offset + 2 + length > b.length) return { ok: false, error: 'malformed' };
    if ((marker >= 0xe0 && marker <= 0xef && !allowedAppSegment(b, offset, marker, length)) || marker === 0xfe) {
      return { ok: false, error: 'metadata_present' };
    }
    if (JPEG_SOF.has(marker)) {
      if (length < 7 || width) return { ok: false, error: 'malformed' };
      height = u16(b, offset + 5);
      width = u16(b, offset + 7);
    }
    offset += 2 + length;
    if (marker === 0xda) {
      if (!width || !height) return { ok: false, error: 'malformed' };
      sawSos = true;
      // Dados comprimidos: FF00 (byte literal) e FFD0–FFD7 (RST) pertencem à varredura; FF seguido
      // de outro marcador encerra a varredura e volta à leitura de segmentos.
      while (offset < b.length) {
        if (at(b, offset) !== 0xff) {
          offset += 1;
          continue;
        }
        const next = at(b, offset + 1);
        if (next === 0x00 || (next >= 0xd0 && next <= 0xd7)) {
          offset += 2;
        } else if (next === 0xff) {
          offset += 1;
        } else {
          break;
        }
      }
    }
  }
}

/**
 * Valida bytes de imagem; o tipo declarado pelo cliente é ignorado. `maxBytes` permite o limite
 * próprio de cada uso (fotos: 5 MB; comprovantes financeiros: 10 MB).
 */
export function inspectImage(bytes: Uint8Array, maxBytes: number = MAX_IMAGE_BYTES): ImageCheck {
  if (bytes.length === 0) return { ok: false, error: 'empty' };
  if (bytes.length > maxBytes) return { ok: false, error: 'too_large' };
  if (bytes.length >= 8 && PNG_SIGNATURE.every((v, i) => at(bytes, i) === v)) return inspectPng(bytes);
  if (bytes.length >= 4 && at(bytes, 0) === 0xff && at(bytes, 1) === 0xd8 && at(bytes, 2) === 0xff) {
    return inspectJpeg(bytes);
  }
  return { ok: false, error: 'unsupported_type' };
}
