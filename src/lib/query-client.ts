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
      mutations: { retry: false },
    },
  });
}

/** Cancela consultas pendentes e remove todo o cache (logout, troca de usuário, sessão inválida). */
export async function resetQueryCache(client: QueryClient) {
  await client.cancelQueries();
  client.getMutationCache().clear();
  client.clear();
}
