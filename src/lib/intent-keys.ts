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
// Chave encerrada → chave que a sucedeu. Retomadas simultâneas da mesma intenção que reencontram a
// proposta encerrada recebem a mesma sucessora, inclusive depois que outra já concluiu (B-24).
const successors = new Map<string, string>();
// Geração das intenções: muda a cada troca de usuário. Tarefas iniciadas numa geração encerrada não
// consultam nem repovoam o estado da geração atual (B-24).
let generation = 0;

/** Geração atual; capture-a no início de um envio e confira-a depois de cada espera. */
export function intentGeneration(): number {
  return generation;
}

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
export function settleIntentKey(scope: string, payload: unknown, key?: string): boolean {
  const sig = signature(scope, payload);
  // Com `key`, só encerra se a intenção ainda estiver nessa chave: uma resposta atrasada de uma
  // tentativa anterior não apaga a chave de uma proposta mais recente (B-24).
  if (key !== undefined && pendingKeys.get(sig) !== key) return false;
  pendingKeys.delete(sig);
  return true;
}

/**
 * A chave `closed` reencontrou uma proposta já encerrada: o mesmo conteúdo passa a ter uma chave nova.
 * Quem renovar a mesma chave encerrada recebe sempre a mesma sucessora, de modo que retomadas
 * simultâneas não criem duas propostas.
 */
export function renewIntentKey(scope: string, payload: unknown, closed: string): string {
  const existing = successors.get(closed);
  if (existing) return existing;
  const fresh = crypto.randomUUID();
  successors.set(closed, fresh);
  pendingKeys.set(signature(scope, payload), fresh);
  return fresh;
}

const clearListeners = new Set<() => void>();

/** Estado associado às intenções (ex.: comprovantes já enviados) que deve sumir junto com elas. */
export function onIntentKeysCleared(listener: () => void) {
  clearListeners.add(listener);
}

/** Troca de usuário na aba (saída, outra conta): nenhuma intenção da sessão anterior é reutilizada. */
export function clearIntentKeys() {
  generation += 1;
  pendingKeys.clear();
  successors.clear();
  clearListeners.forEach((listener) => listener());
}
