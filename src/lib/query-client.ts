import { QueryCache, QueryClient, MutationCache } from '@tanstack/react-query';
import { isAuthorizationError } from '@/lib/errors';

export type SessionInvalidHandler = () => void;

/**
 * Cliente de consultas sem persistência: nenhum dado autenticado é gravado em
 * armazenamento local. Erros de autorização disparam a invalidação da sessão.
 */
export function createQueryClient(onSessionInvalid: SessionInvalidHandler) {
  const handle = (error: unknown) => {
    if (isAuthorizationError(error)) onSessionInvalid();
  };
  return new QueryClient({
    queryCache: new QueryCache({ onError: handle }),
    mutationCache: new MutationCache({ onError: handle }),
    defaultOptions: {
      queries: {
        retry: (failureCount, error) => !isAuthorizationError(error) && failureCount < 2,
        refetchOnWindowFocus: true,
        staleTime: 30_000,
      },
      // Sem fila local (05 §8): sem conexão, a operação é tentada na hora e falha com aviso, em vez
      // de ficar pausada e ser enviada sozinha quando a rede voltar. Só aparece como concluída
      // depois da confirmação do servidor.
      mutations: { retry: false, networkMode: 'always' },
    },
  });
}

/**
 * Cancela consultas pendentes e remove todo o cache (logout, troca de usuário, sessão inválida).
 * A remoção é síncrona: esperar o cancelamento antes de limpar deixava uma brecha em que a tela
 * seguinte (ex.: o painel logo após o login) iniciava uma consulta que em seguida era apagada,
 * e a tela ficava em "Carregando…" para sempre.
 */
export async function resetQueryCache(client: QueryClient) {
  const cancelled = client
    .getQueryCache()
    .getAll()
    .map((query) => query.cancel({ revert: true }));
  client.getMutationCache().clear();
  client.clear();
  await Promise.all(cancelled);
}
