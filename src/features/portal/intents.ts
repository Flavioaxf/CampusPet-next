// Intenções de envio do formulário público (04 §4.1; 06 §4): UUID aleatório por intenção,
// preservado nos reenvios do mesmo conteúdo enquanto o resultado é incerto. Só em memória na aba
// (o conteúdo tem dados pessoais e não vai para o armazenamento do navegador nem para o cache da
// PWA); a chave nunca é derivada dos dados pessoais.

const pending = new Map<string, string>();

function signature(payload: unknown) {
  return JSON.stringify(payload);
}

export function interestKeyFor(payload: unknown): string {
  const sig = signature(payload);
  let key = pending.get(sig);
  if (!key) {
    key = crypto.randomUUID();
    pending.set(sig, key);
  }
  return key;
}

/** Resposta recebida (sucesso ou recusa definitiva): a intenção está resolvida. */
export function settleInterest(payload: unknown) {
  pending.delete(signature(payload));
}

/** Somente para testes. */
export function resetInterestIntentsForTests() {
  pending.clear();
}
