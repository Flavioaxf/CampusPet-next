/** Falha técnica: sem resposta (rede), chave recusada (401/403) ou erro do servidor (5xx). */
export function isTechnicalFailure(status: number | undefined): boolean {
  return status === undefined || status === 0 || status === 401 || status === 403 || status >= 500;
}
