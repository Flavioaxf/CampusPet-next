// Comprovantes escolhidos no formulário Novo lançamento, mantidos só em memória (sem rascunho
// persistente). Cada escolha no seletor acrescenta arquivos à lista; cancelar o seletor não altera
// nada; a remoção é explícita, um arquivo por vez.
//
// Cada item guarda o arquivo original (nunca enviado se for imagem) e a cópia preparada para envio:
// imagens JPEG/PNG passam pela limpeza de metadados; PDFs seguem sem alteração.
import {
  cleanReceiptImage,
  MAX_RECEIPT_BYTES,
  ReceiptImageError,
  type CleanResult,
  type ReceiptImageErrorCode,
} from '@/lib/receipt-image';
import { canvasCodec } from '@/lib/receipt-image-canvas';

export type PickedStatus = 'preparing' | 'ready' | 'failed';

export type PickedFile = {
  id: string;
  file: File;
  status: PickedStatus;
  /** Bytes a enviar: a cópia limpa (imagens) ou o próprio arquivo (PDF). Nulo até ficar pronto. */
  upload: Blob | null;
  /** Imagem: verdadeiro quando a cópia limpa foi preparada. */
  cleaned: boolean;
  error: string | null;
};

export type AddResult = {
  next: PickedFile[];
  /** Nomes ignorados por já estarem na lista (mesmos atributos e mesmo conteúdo). */
  duplicates: string[];
  /** Quantidade ignorada por ultrapassar o limite de arquivos. */
  overLimit: number;
};

export function createPicked(file: File): PickedFile {
  return { id: crypto.randomUUID(), file, status: 'preparing', upload: null, cleaned: false, error: null };
}

function sameAttributes(a: File, b: File) {
  return a.name === b.name && a.size === b.size && a.lastModified === b.lastModified;
}

async function sameContent(a: Blob, b: Blob) {
  if (a.size !== b.size) return false;
  try {
    const [x, y] = await Promise.all([a.arrayBuffer(), b.arrayBuffer()]);
    const left = new Uint8Array(x);
    const right = new Uint8Array(y);
    return left.every((value, index) => value === right[index]);
  } catch {
    // Arquivo ilegível: não é descartado como repetido (o problema aparece no envio, com aviso).
    return false;
  }
}

/** Para cada arquivo escolhido, os arquivos idênticos a ele: os atributos e o conteúdo coincidem. */
export type Equals = Map<File, File[]>;

/**
 * Compara cada arquivo escolhido com os já presentes na lista e com os anteriores da mesma escolha.
 * Os atributos (nome, tamanho e data) só selecionam candidatos: o conteúdo é comparado antes de
 * tratar dois arquivos como o mesmo, para que comprovantes diferentes não se percam.
 */
export async function findEquals(current: PickedFile[], incoming: File[]): Promise<Equals> {
  const equals: Equals = new Map();
  const seen = current.map((item) => item.file);
  for (const file of incoming) {
    const twins: File[] = [];
    for (const other of seen) {
      if (sameAttributes(other, file) && (await sameContent(other, file))) twins.push(other);
    }
    equals.set(file, twins);
    seen.push(file);
  }
  return equals;
}

/**
 * Acrescenta à lista atual os candidatos (já com identificador) que não repetem um arquivo presente
 * nela, até o limite. Síncrona e determinística: a mesma decisão vale para a lista, o aviso e o que
 * vem depois (como a preparação do envio).
 */
export function addPicked(
  current: PickedFile[],
  candidates: PickedFile[],
  max: number,
  equals: Equals = new Map(),
): AddResult {
  const next = [...current];
  const duplicates: string[] = [];
  let overLimit = 0;
  for (const candidate of candidates) {
    const twins = equals.get(candidate.file) ?? [];
    if (next.some((item) => twins.includes(item.file))) {
      duplicates.push(candidate.file.name);
    } else if (next.some((item) => item.id === candidate.id)) {
      continue;
    } else if (next.length >= max) {
      overLimit += 1;
    } else {
      next.push(candidate);
    }
  }
  return { next, duplicates, overLimit };
}

export function removePicked(current: PickedFile[], id: string): PickedFile[] {
  return current.filter((item) => item.id !== id);
}

/** Atualiza um item, se ainda estiver na lista (pode ter sido removido durante a preparação). */
export function updatePicked(current: PickedFile[], id: string, patch: Partial<PickedFile>): PickedFile[] {
  return current.map((item) => (item.id === id ? { ...item, ...patch } : item));
}

export function formatFileSize(bytes: number) {
  return bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

const PREP_MESSAGE: Record<ReceiptImageErrorCode, string> = {
  too_large: 'O arquivo passa de 10 MB.',
  unsupported_type: 'Não foi possível ler esta imagem.',
  malformed: 'A imagem está corrompida ou incompleta.',
  bad_dimensions: 'A imagem é grande demais (até 8.000 pixels por lado e 40 megapixels).',
  decode_failed: 'Não foi possível ler esta imagem.',
  output_too_large: 'A cópia sem metadados passou de 10 MB.',
};

async function isImage(file: Blob) {
  const head = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  const png = [0x89, 0x50, 0x4e, 0x47].every((v, i) => head[i] === v);
  const jpeg = head[0] === 0xff && head[1] === 0xd8;
  return png || jpeg;
}

/**
 * Prepara o que será enviado. Imagem (reconhecida pelo conteúdo, não pela extensão): somente a cópia
 * limpa; se a limpeza falhar, o item fica com erro e nada é enviado no lugar dela. Demais arquivos
 * (PDF) seguem como estão, sem conversão; o servidor valida tudo de novo.
 */
export async function prepareUpload(
  file: File,
  clean: (file: Blob) => Promise<CleanResult> = (blob) => cleanReceiptImage(blob, canvasCodec),
): Promise<Pick<PickedFile, 'status' | 'upload' | 'cleaned' | 'error'>> {
  if (file.size > MAX_RECEIPT_BYTES) {
    return { status: 'failed', upload: null, cleaned: false, error: PREP_MESSAGE.too_large };
  }
  try {
    if (!(await isImage(file))) return { status: 'ready', upload: file, cleaned: false, error: null };
    const result = await clean(file);
    return { status: 'ready', upload: result.blob, cleaned: true, error: null };
  } catch (err) {
    const code = err instanceof ReceiptImageError ? err.code : 'decode_failed';
    return { status: 'failed', upload: null, cleaned: false, error: PREP_MESSAGE[code] };
  }
}
