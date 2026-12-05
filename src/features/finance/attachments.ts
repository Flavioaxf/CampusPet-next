// Comprovantes escolhidos no formulário Novo lançamento, mantidos só em memória (sem rascunho
// persistente). Cada escolha no seletor acrescenta arquivos à lista; cancelar o seletor não altera
// nada; a remoção é explícita, um arquivo por vez.

export type PickedFile = { id: string; file: File };

export type AddResult = {
  next: PickedFile[];
  /** Nomes ignorados por já estarem na lista (mesmos atributos e mesmo conteúdo). */
  duplicates: string[];
  /** Quantidade ignorada por ultrapassar o limite de arquivos. */
  overLimit: number;
};

export function createPicked(file: File): PickedFile {
  return { id: crypto.randomUUID(), file };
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

export function formatFileSize(bytes: number) {
  return bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
