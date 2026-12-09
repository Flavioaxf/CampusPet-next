// Intenções de lançamento com resultado incerto (04 §4.1). A chave vem do repositório comum de
// intenções (src/lib/intent-keys.ts), em memória na aba e fora dos componentes; aqui ficam só os
// comprovantes enviados, para que a retomada reutilize o mesmo arquivo e, logo, a mesma chave.
import {
  clearIntentKeys,
  intentGeneration,
  intentKeyFor as sharedKeyFor,
  onIntentKeysCleared,
  renewIntentKey as sharedRenew,
  settleIntentKey,
} from '@/lib/intent-keys';
import { AppError } from '@/lib/errors';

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
export function settleIntent(payload: unknown, contentHashes: string[], key?: string) {
  // Resposta atrasada de uma tentativa já sucedida: a intenção e os comprovantes continuam com a
  // tentativa mais recente, que ainda pode ser retomada.
  if (!settleIntentKey(SCOPE, payload, key)) return;
  for (const hash of contentHashes) uploadedByHash.delete(hash);
}

export { intentGeneration };

/**
 * A chave `closed` reencontrou a proposta já encerrada (cancelada ou rejeitada): o mesmo conteúdo
 * recebe uma chave nova, a mesma para todas as retomadas dessa chave. Os comprovantes continuam os
 * mesmos (B-24).
 */
export function renewIntentKey(
  payload: unknown,
  closed: string,
  attachments: { hash: string; id: string }[] = [],
): string {
  // A chave nova continua com os mesmos comprovantes: se outra retomada já tiver concluído e
  // liberado o cache, ele volta a apontar para eles, para que a retomada da sucessora reutilize o
  // mesmo conteúdo e, logo, a mesma chave.
  for (const { hash, id } of attachments) {
    if (!uploadedByHash.has(hash)) uploadedByHash.set(hash, Promise.resolve(id));
  }
  return sharedRenew(SCOPE, payload, closed);
}

/**
 * Comprovante do conteúdo (SHA-256): reutiliza o envio concluído ou em andamento; uma falha libera
 * o conteúdo para nova tentativa.
 */
export function uploadOnce(hash: string, upload: () => Promise<string>, generation?: number): Promise<string> {
  // Envio iniciado antes de uma troca de usuário: não usa nem repovoa os comprovantes da conta atual.
  if (generation !== undefined && generation !== intentGeneration()) {
    return Promise.reject(new AppError('not_authenticated'));
  }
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
