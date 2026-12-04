// Intenções de lançamento com resultado incerto (04 §4.1). Mantidas em memória na aba, fora dos
// componentes: sobrevivem ao fechamento do diálogo, a outros envios e à troca de rota, de modo
// que reenviar o mesmo conteúdo reutiliza a mesma chave e o backend devolve o resultado original
// em vez de gravar de novo. Não são gravadas no armazenamento do navegador, para não persistir
// dados de doadores; recarregar a página as descarta (limitação registrada).

const pendingKeys = new Map<string, string>();
// Envio do comprovante por conteúdo, inclusive em andamento: uma retomada (outro diálogo, depois
// de trocar de rota) aguarda o mesmo envio e recebe o mesmo identificador, logo a mesma chave.
const uploadedByHash = new Map<string, Promise<string>>();

function signature(payload: unknown) {
  return JSON.stringify(payload);
}

/** Chave da intenção: a mesma para o mesmo conteúdo até a confirmação ser recebida. */
export function intentKeyFor(payload: unknown): string {
  const sig = signature(payload);
  let key = pendingKeys.get(sig);
  if (!key) {
    key = crypto.randomUUID();
    pendingKeys.set(sig, key);
  }
  return key;
}

/** Resultado recebido: a intenção deixa de ser incerta; os comprovantes já estão vinculados. */
export function settleIntent(payload: unknown, contentHashes: string[]) {
  pendingKeys.delete(signature(payload));
  for (const hash of contentHashes) uploadedByHash.delete(hash);
}

/**
 * Comprovante do conteúdo (SHA-256): reutiliza o envio concluído ou em andamento; uma falha libera
 * o conteúdo para nova tentativa.
 */
export function uploadOnce(hash: string, upload: () => Promise<string>): Promise<string> {
  let pending = uploadedByHash.get(hash);
  if (!pending) {
    pending = upload();
    uploadedByHash.set(hash, pending);
    pending.catch(() => {
      if (uploadedByHash.get(hash) === pending) uploadedByHash.delete(hash);
    });
  }
  return pending;
}

export async function contentHash(file: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Somente para testes. */
export function resetIntentsForTests() {
  pendingKeys.clear();
  uploadedByHash.clear();
}
