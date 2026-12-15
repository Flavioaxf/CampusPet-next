// Cópia limpa de comprovantes JPEG/PNG, preparada no navegador antes do envio (RF-09, 05 §6).
// - Sem recorte nem redução: as dimensões e, quando possível, os próprios bytes da imagem são
//   preservados. O arquivo original não é alterado nem enviado; nada sai para serviços externos.
// - Caminho sem perdas: remove do contêiner os segmentos/chunks de metadados (EXIF com GPS e
//   aparelho, XMP, IPTC, perfis ICC com textos, comentários, textos PNG, miniaturas embutidas e
//   dados após o fim da imagem), mantendo os dados comprimidos intactos.
// - Orientação: se o EXIF manda girar/espelhar, a imagem é redesenhada (canvas, em
//   receipt-image-canvas.ts) já na orientação correta, no tamanho integral, e a cópia é limpa do
//   mesmo modo. Este módulo não usa APIs do DOM, para ser testado também fora do navegador.
// - Bytes e dimensões são limitados ANTES de qualquer decodificação; o resultado é conferido pela
//   mesma validação do servidor (que continua validando de forma independente) e decodificado uma
//   vez, para não aceitar uma imagem que não possa ser lida.
import { inspectImage, MAX_IMAGE_PIXELS, MAX_IMAGE_SIDE } from '../../supabase/functions/_shared/image';

export const MAX_RECEIPT_BYTES = 10 * 1024 * 1024;

export type ReceiptImageErrorCode =
  'too_large' | 'unsupported_type' | 'malformed' | 'bad_dimensions' | 'decode_failed' | 'output_too_large';

export class ReceiptImageError extends Error {
  constructor(readonly code: ReceiptImageErrorCode) {
    super(code);
  }
}

export type CleanResult = { blob: Blob; mime: 'image/jpeg' | 'image/png'; reencoded: boolean };

export type ReceiptImageKind = 'jpeg' | 'png';
type Kind = ReceiptImageKind;
/**
 * Operações que dependem do decodificador do navegador (injetáveis nos testes):
 * `decode` confere que a cópia pode ser lida e devolve suas dimensões; `reencode` redesenha a imagem
 * na orientação correta e a codifica no mesmo formato.
 */
export type ReceiptImageCodec = {
  decode: (image: Blob) => Promise<{ width: number; height: number }>;
  reencode: (source: Blob, kind: Kind) => Promise<Uint8Array>;
};

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_SOF = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);

const at = (b: Uint8Array, i: number) => b[i] ?? 0;
const u16 = (b: Uint8Array, i: number) => (at(b, i) << 8) | at(b, i + 1);
const u32 = (b: Uint8Array, i: number) =>
  ((at(b, i) << 24) >>> 0) + (at(b, i + 1) << 16) + (at(b, i + 2) << 8) + at(b, i + 3);

function kindOf(b: Uint8Array): Kind | null {
  if (b.length >= 8 && PNG_SIGNATURE.every((v, i) => at(b, i) === v)) return 'png';
  if (b.length >= 4 && at(b, 0) === 0xff && at(b, 1) === 0xd8 && at(b, 2) === 0xff) return 'jpeg';
  return null;
}

function concat(parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let pos = 0;
  for (const part of parts) {
    out.set(part, pos);
    pos += part.length;
  }
  return out;
}

function checkDimensions(width: number, height: number) {
  if (
    width < 1 ||
    height < 1 ||
    width > MAX_IMAGE_SIDE ||
    height > MAX_IMAGE_SIDE ||
    width * height > MAX_IMAGE_PIXELS
  ) {
    throw new ReceiptImageError('bad_dimensions');
  }
}

/** Orientação EXIF (tag 0x0112 do IFD0) em um bloco TIFF; 1 quando ausente ou ilegível. */
export function tiffOrientation(tiff: Uint8Array): number {
  if (tiff.length < 8) return 1;
  const little = at(tiff, 0) === 0x49 && at(tiff, 1) === 0x49;
  if (!little && !(at(tiff, 0) === 0x4d && at(tiff, 1) === 0x4d)) return 1;
  const r16 = (i: number) => (little ? at(tiff, i) | (at(tiff, i + 1) << 8) : u16(tiff, i));
  const r32 = (i: number) => (little ? (r16(i) | (r16(i + 2) << 16)) >>> 0 : u32(tiff, i));
  const ifd = r32(4);
  if (ifd + 2 > tiff.length) return 1;
  const count = r16(ifd);
  for (let n = 0; n < count; n += 1) {
    const entry = ifd + 2 + n * 12;
    if (entry + 12 > tiff.length) return 1;
    if (r16(entry) === 0x0112) {
      const value = r16(entry + 8);
      return value >= 1 && value <= 8 ? value : 1;
    }
  }
  return 1;
}

type Parsed = { width: number; height: number; orientation: number; clean: Uint8Array<ArrayBuffer> };

/**
 * PNG: mantém só os chunks indispensáveis para exibir a imagem (IHDR, IDAT, IEND, e PLTE e tRNS quando o
 * tipo de cor os usa), cada
 * um com o tamanho exigido pelo formato, e descarta os demais — inclusive auxiliares de cor e
 * densidade, que poderiam carregar bytes livres — e qualquer byte após o IEND.
 */
function cleanPng(b: Uint8Array): Parsed {
  const parts: Uint8Array[] = [b.subarray(0, 8)];
  let offset = 8;
  let width = 0;
  let height = 0;
  let orientation = 1;
  let first = true;
  let colorType = 0;
  let paletteEntries = 0;
  while (offset + 12 <= b.length) {
    const length = u32(b, offset);
    const type = String.fromCharCode(at(b, offset + 4), at(b, offset + 5), at(b, offset + 6), at(b, offset + 7));
    const end = offset + 12 + length;
    if (!/^[A-Za-z]{4}$/.test(type) || end > b.length) throw new ReceiptImageError('malformed');
    if (first) {
      if (type !== 'IHDR' || length !== 13) throw new ReceiptImageError('malformed');
      width = u32(b, offset + 8);
      height = u32(b, offset + 12);
      colorType = at(b, offset + 17);
      checkDimensions(width, height);
      first = false;
      parts.push(b.subarray(offset, end));
    } else if (type === 'IHDR') {
      throw new ReceiptImageError('malformed');
    } else if (type === 'PLTE') {
      // Só a imagem indexada (tipo de cor 3) usa a paleta; nas de cor verdadeira ela é opcional e
      // não altera os pixels, logo é descartada (poderia carregar até 768 bytes livres).
      if (colorType === 3) {
        if (length === 0 || length % 3 !== 0 || length > 768 || paletteEntries)
          throw new ReceiptImageError('malformed');
        paletteEntries = length / 3;
        parts.push(b.subarray(offset, end));
      }
    } else if (type === 'IDAT') {
      parts.push(b.subarray(offset, end));
    } else if (type === 'IEND') {
      if (length !== 0) throw new ReceiptImageError('malformed');
      parts.push(b.subarray(offset, end));
    } else if (type === 'tRNS') {
      const expected =
        colorType === 0 ? length === 2 : colorType === 2 ? length === 6 : colorType === 3 && length <= paletteEntries;
      if (expected && length > 0) parts.push(b.subarray(offset, end));
    } else if (type === 'eXIf') {
      orientation = tiffOrientation(b.subarray(offset + 8, offset + 8 + length));
    }
    offset = end;
    if (type === 'IEND') return { width, height, orientation, clean: concat(parts) };
  }
  throw new ReceiptImageError('malformed');
}

/** Segmentos de codificação mantidos, cada um com tamanho exatamente o do formato (sem sobras). */
function jpegCodingSegmentOk(marker: number, payload: Uint8Array): boolean {
  if (JPEG_SOF.has(marker)) return payload.length >= 6 && payload.length === 6 + 3 * at(payload, 5);
  if (marker === 0xda) return payload.length >= 1 && payload.length === 4 + 2 * at(payload, 0);
  if (marker === 0xdd || marker === 0xdc) return payload.length === 2; // DRI, DNL
  if (marker === 0xcc) return payload.length > 0 && payload.length % 2 === 0; // DAC
  if (marker === 0xdb) {
    // DQT: tabelas de 64 (8 bits) ou 128 (16 bits) valores.
    let i = 0;
    while (i < payload.length) {
      const precision = at(payload, i) >> 4;
      if (precision > 1) return false;
      i += 1 + (precision ? 128 : 64);
    }
    return payload.length > 0 && i === payload.length;
  }
  if (marker === 0xc4) {
    // DHT: classe/destino, 16 contagens e os valores contados.
    let i = 0;
    while (i < payload.length) {
      if (i + 17 > payload.length) return false;
      let values = 0;
      for (let k = 1; k <= 16; k += 1) values += at(payload, i + k);
      i += 17 + values;
    }
    return payload.length > 0 && i === payload.length;
  }
  return false;
}

/**
 * JPEG: percorre cabeçalhos, varreduras e segmentos entre varreduras até o EOI. Mantém só os
 * segmentos de codificação conhecidos (quadro, tabelas, varredura e intervalo de reinício), com
 * tamanho conferido; normaliza o APP0 JFIF (sem miniatura) e mantém o APP14 Adobe de estrutura fixa
 * (cores). Descarta todo o resto: APP1–APP13, APP15, COM, outros APP0 (JFXX), marcadores reservados
 * e bytes após o EOI (p. ex. imagens MPF anexadas).
 */
function cleanJpeg(b: Uint8Array): Parsed {
  const parts: Uint8Array[] = [b.subarray(0, 2)];
  let offset = 2;
  let width = 0;
  let height = 0;
  let orientation = 1;
  let jfif = false;
  for (;;) {
    if (offset + 2 > b.length || at(b, offset) !== 0xff) throw new ReceiptImageError('malformed');
    const marker = at(b, offset + 1);
    if (marker === 0xff) {
      offset += 1;
      continue;
    }
    if (marker === 0xd9) {
      if (!width || !height) throw new ReceiptImageError('malformed');
      parts.push(b.subarray(offset, offset + 2));
      return { width, height, orientation, clean: concat(parts) };
    }
    if (marker === 0xd8 || marker === 0x01 || marker === 0x00 || (marker >= 0xd0 && marker <= 0xd7)) {
      throw new ReceiptImageError('malformed');
    }
    if (offset + 4 > b.length) throw new ReceiptImageError('malformed');
    const length = u16(b, offset + 2);
    const end = offset + 2 + length;
    if (length < 2 || end > b.length) throw new ReceiptImageError('malformed');
    const payload = b.subarray(offset + 4, end);
    const startsWith = (text: string) => [...text].every((c, i) => at(payload, i) === c.charCodeAt(0));

    if (marker === 0xe0) {
      if (!jfif && length >= 16 && startsWith('JFIF\u0000')) {
        // Versão, unidades e densidades; miniatura zerada.
        parts.push(new Uint8Array([0xff, 0xe0, 0, 16, ...payload.subarray(0, 12), 0, 0]));
        jfif = true;
      }
    } else if (marker === 0xe1) {
      if (startsWith('Exif\u0000\u0000')) orientation = tiffOrientation(payload.subarray(6));
    } else if (marker === 0xee) {
      if (length === 14 && startsWith('Adobe')) parts.push(b.subarray(offset, end));
    } else if (JPEG_SOF.has(marker) || [0xc4, 0xcc, 0xda, 0xdb, 0xdc, 0xdd].includes(marker)) {
      if (!jpegCodingSegmentOk(marker, payload)) throw new ReceiptImageError('malformed');
      if (JPEG_SOF.has(marker)) {
        if (width) throw new ReceiptImageError('malformed');
        height = u16(b, offset + 5);
        width = u16(b, offset + 7);
        checkDimensions(width, height);
      }
      parts.push(b.subarray(offset, end));
    }
    // Demais marcadores (metadados, APPn, COM, reservados): descartados.
    offset = end;
    if (marker === 0xda) {
      if (!width || !height) throw new ReceiptImageError('malformed');
      const scanStart = offset;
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
      parts.push(b.subarray(scanStart, offset));
    }
  }
}

function cleanContainer(bytes: Uint8Array, kind: Kind): Parsed {
  return kind === 'png' ? cleanPng(bytes) : cleanJpeg(bytes);
}

/** A cópia é decodificável e tem as dimensões declaradas no cabeçalho. */
async function decodes(codec: ReceiptImageCodec, bytes: Uint8Array<ArrayBuffer>, mime: string, parsed: Parsed) {
  try {
    const size = await codec.decode(new Blob([bytes], { type: mime }));
    return size.width === parsed.width && size.height === parsed.height;
  } catch {
    return false;
  }
}

/**
 * Prepara a cópia limpa de um comprovante JPEG/PNG. Lança `ReceiptImageError` em qualquer falha:
 * quem chama nunca deve enviar o original como alternativa.
 */
export async function cleanReceiptImage(file: Blob, codec: ReceiptImageCodec): Promise<CleanResult> {
  if (file.size > MAX_RECEIPT_BYTES) throw new ReceiptImageError('too_large');
  const original = new Uint8Array(await file.arrayBuffer());
  const kind = kindOf(original);
  if (!kind) throw new ReceiptImageError('unsupported_type');
  const mime = kind === 'png' ? 'image/png' : 'image/jpeg';
  // Cabeçalho lido e dimensões limitadas antes de qualquer decodificação.
  const parsed = cleanContainer(original, kind);

  // Caminho sem perdas: aceito só se não houver orientação a aplicar, se a estrutura passar na
  // validação do servidor e se a cópia puder ser lida (pixels corrompidos não viram comprovante).
  const lossless =
    parsed.orientation === 1 &&
    inspectImage(parsed.clean, MAX_RECEIPT_BYTES).ok &&
    (await decodes(codec, parsed.clean, mime, parsed));
  let bytes: Uint8Array<ArrayBuffer> = parsed.clean;
  let reencoded = false;
  if (!lossless) {
    const drawn = await codec.reencode(new Blob([original], { type: mime }), kind);
    if (kindOf(drawn) !== kind) throw new ReceiptImageError('decode_failed');
    const again = cleanContainer(drawn, kind);
    if (!(await decodes(codec, again.clean, mime, again))) throw new ReceiptImageError('decode_failed');
    bytes = again.clean;
    reencoded = true;
  }
  if (bytes.length > MAX_RECEIPT_BYTES) throw new ReceiptImageError('output_too_large');
  const check = inspectImage(bytes, MAX_RECEIPT_BYTES);
  if (!check.ok) throw new ReceiptImageError(check.error === 'bad_dimensions' ? 'bad_dimensions' : 'malformed');
  return { blob: new Blob([bytes], { type: mime }), mime, reencoded };
}
