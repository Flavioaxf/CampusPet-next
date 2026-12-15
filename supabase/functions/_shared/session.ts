// Recusa da sessão pelo PostgREST (B-26): JWT inválido (PGRST301), ausente (PGRST302) ou vencido
// (PGRST303). A recusa acontece antes de qualquer transação, então nada foi executado no banco.
// Só se aplica a chamadas feitas com o token do usuário; com a credencial do servidor, o mesmo
// código indica falha de configuração e não deve virar "sessão expirada".
const SESSION_REJECTED = new Set(['PGRST301', 'PGRST302', 'PGRST303']);

export function isSessionRejected(code: string | undefined | null): boolean {
  return typeof code === 'string' && SESSION_REJECTED.has(code);
}
