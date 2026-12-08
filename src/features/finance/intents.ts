// Intenções de lançamento com resultado incerto (04 §4.1). A chave vem do repositório comum de
// intenções (src/lib/intent-keys.ts), em memória na aba e fora dos componentes; aqui ficam só os
// comprovantes enviados, para que a retomada reutilize o mesmo arquivo e, logo, a mesma chave.
import { clearIntentKeys, intentKeyFor as sharedKeyFor, onIntentKeysCleared, settleIntentKey } from '@/lib/intent-keys';

const SCOPE = 'finance.entry';
// Envio do comprovante por conteúdo, inclusive em andamento: uma retomada (outro diálogo, depois
// de trocar de rota) aguarda o mesmo envio e recebe o mesmo identificador, logo a mesma chave.
const uploadedByHash = new Map<string, Promise<string>>();
onIntentKeysCleared(() => uploadedByHash.clear());

/** Chave da intenção: a mesma para o mesmo conteúdo até a confirmação ser recebida. */
export function intentKeyFor(payload: unknown): string {
  return sharedKeyFor(SCOPE, payload);
}

/** Resultado recebido: a intenção deixa de ser incerta; os comprovantes já estão vinculados. */
export function settleIntent(payload: unknown, contentHashes: string[]) {
  settleIntentKey(SCOPE, payload);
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
  clearIntentKeys();
}
