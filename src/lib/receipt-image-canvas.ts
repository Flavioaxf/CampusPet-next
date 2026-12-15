// Redesenho de comprovantes no navegador (canvas), usado só quando a orientação EXIF precisa ser
// aplicada ou a limpeza sem perdas não basta. Tamanho integral, sem recorte nem redução.
import { ReceiptImageError, type ReceiptImageCodec } from './receipt-image';

/** Redesenho no navegador, no tamanho integral, aplicando a orientação do arquivo. */
const reencode: ReceiptImageCodec['reencode'] = async (source, kind) => {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(source, { imageOrientation: 'from-image' });
  } catch {
    throw new ReceiptImageError('decode_failed');
  }
  try {
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new ReceiptImageError('decode_failed');
    if (kind === 'jpeg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.drawImage(bitmap, 0, 0);
    const mime = kind === 'png' ? 'image/png' : 'image/jpeg';
    // Qualidade alta: o objetivo é preservar texto, valores e códigos legíveis.
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, 0.95));
    if (!blob) throw new ReceiptImageError('decode_failed');
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    bitmap.close();
  }
};

/** Decodifica a cópia pelo navegador e devolve as dimensões lidas. */
const decode: ReceiptImageCodec['decode'] = async (image) => {
  const bitmap = await createImageBitmap(image);
  const size = { width: bitmap.width, height: bitmap.height };
  bitmap.close();
  return size;
};

export const canvasCodec: ReceiptImageCodec = { decode, reencode };
