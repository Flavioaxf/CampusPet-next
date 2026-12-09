// Chaves de idempotência por intenção (04 §4.1), compartilhadas pelo financeiro (E4) e pelos
// diálogos de óbito, adoção e publicação da E3 (B-18).
//
// Uma intenção com resultado incerto (a resposta não chegou) mantém a mesma chave enquanto o mesmo
// conteúdo for reenviado, de modo que o backend devolva o resultado original em vez de gravar de
// novo. A chave fica em memória na aba, fora dos componentes: sobrevive ao fechamento do diálogo,
// à troca de rota e a outros envios. Só a resposta recebida (sucesso ou recusa definitiva) encerra a
// intenção; a partir daí o mesmo conteúdo é uma intenção nova, com chave nova.
//
// Nada vai para o armazenamento do navegador (o conteúdo pode ter dados pessoais de adotantes e
// doadores); recarregar a página descarta as intenções (C-10). A troca de usuário também as descarta.

const pendingKeys = new Map<string, string>();

function signature(scope: string, payload: unknown) {
  return JSON.stringify([scope, payload]);
}

/** Chave da intenção: a mesma para o mesmo escopo e conteúdo até o resultado ser recebido. */
export function intentKeyFor(scope: string, payload: unknown): string {
  const sig = signature(scope, payload);
  let key = pendingKeys.get(sig);
  if (!key) {
    key = crypto.randomUUID();
    pendingKeys.set(sig, key);
  }
  return key;
}

/** Resultado recebido: a intenção deixa de ser incerta. */
export function settleIntentKey(scope: string, payload: unknown) {
  pendingKeys.delete(signature(scope, payload));
}

const clearListeners = new Set<() => void>();

/** Estado associado às intenções (ex.: comprovantes já enviados) que deve sumir junto com elas. */
export function onIntentKeysCleared(listener: () => void) {
  clearListeners.add(listener);
}

/** Troca de usuário na aba (saída, outra conta): nenhuma intenção da sessão anterior é reutilizada. */
export function clearIntentKeys() {
  pendingKeys.clear();
  clearListeners.forEach((listener) => listener());
}
