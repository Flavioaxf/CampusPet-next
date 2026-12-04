// Preparação da foto no navegador (05 §6): redimensiona e reexporta em JPEG pelo canvas, o que
// descarta EXIF/GPS, e remove do cabeçalho os segmentos APPn/COM que o próprio navegador insere
// (p. ex. perfil ICC sRGB em APP2), mantendo só o APP0 JFIF. O servidor valida o resultado de novo.

export const MAX_INPUT_BYTES = 20 * 1024 * 1024;
export const MAX_OUTPUT_BYTES = 5 * 1024 * 1024;
const MAX_SIDE = 1600;

export class ImagePrepError extends Error {
  constructor(readonly code: 'unsupported_type' | 'input_too_large' | 'decode_failed' | 'output_too_large') {
    super(code);
  }
}

export async function prepareImage(file: File): Promise<Blob> {
  if (file.type !== 'image/jpeg' && file.type !== 'image/png') throw new ImagePrepError('unsupported_type');
  if (file.size > MAX_INPUT_BYTES) throw new ImagePrepError('input_too_large');

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new ImagePrepError('decode_failed');
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new ImagePrepError('decode_failed');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const encoded = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
  if (!encoded) throw new ImagePrepError('decode_failed');
  const bytes = stripJpegHeaderMetadata(new Uint8Array(await encoded.arrayBuffer()));
  if (bytes.length > MAX_OUTPUT_BYTES) throw new ImagePrepError('output_too_large');
  return new Blob([bytes], { type: 'image/jpeg' });
}

/**
 * Remove segmentos APP1–APP15 e COM anteriores ao primeiro SOS, preservando o APP0 (JFIF) e os
 * segmentos de codificação. Sem efeito sobre os pixels; o perfil ICC removido é o sRGB padrão.
 */
export function stripJpegHeaderMetadata(input: Uint8Array): Uint8Array<ArrayBuffer> {
  if (input[0] !== 0xff || input[1] !== 0xd8) throw new ImagePrepError('decode_failed');
  const parts: Uint8Array[] = [input.subarray(0, 2)];
  let offset = 2;
  while (offset + 4 <= input.length && input[offset] === 0xff) {
    const marker = input[offset + 1] ?? 0;
    if (marker === 0xda) break;
    const length = ((input[offset + 2] ?? 0) << 8) | (input[offset + 3] ?? 0);
    if (length < 2 || offset + 2 + length > input.length) throw new ImagePrepError('decode_failed');
    const drop = (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe;
    if (!drop) parts.push(input.subarray(offset, offset + 2 + length));
    offset += 2 + length;
  }
  if (input[offset] !== 0xff || input[offset + 1] !== 0xda) throw new ImagePrepError('decode_failed');
  parts.push(input.subarray(offset));
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let pos = 0;
  for (const part of parts) {
    out.set(part, pos);
    pos += part.length;
  }
  return out;
}
