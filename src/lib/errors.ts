/** Códigos estáveis emitidos pelas RPCs e pela função team-admin (ver migração de identidade). */
const MESSAGES: Record<string, string> = {
  not_authenticated: 'Sua sessão expirou. Entre novamente.',
  not_authorized: 'Você não tem permissão para esta ação ou sua conta está desativada.',
  invalid_display_name: 'Informe um nome entre 1 e 120 caracteres.',
  invalid_role: 'Perfil inválido.',
  invalid_email: 'Informe um e-mail válido.',
  invalid_reason: 'O motivo deve ter no máximo 500 caracteres.',
  invalid_request: 'Requisição inválida.',
  member_not_found: 'Integrante não encontrado.',
  user_not_found: 'Conta não encontrada.',
  already_member: 'Este e-mail já pertence a um integrante da equipe.',
  version_conflict: 'Os dados foram alterados por outra pessoa. Recarregue e tente novamente.',
  last_active_manager: 'A instalação precisa manter ao menos um gestor ativo.',
  invite_failed: 'Não foi possível enviar o convite. Tente novamente.',
  profile_not_registered: 'O convite foi criado, mas o perfil não foi registrado. Repita o convite para reconciliar.',
};

export class AppError extends Error {
  readonly code: string;
  constructor(code: string, message?: string) {
    super(message ?? MESSAGES[code] ?? 'Ocorreu um erro inesperado. Tente novamente.');
    this.code = code;
    this.name = 'AppError';
  }
}

/** Converte erros de PostgREST/Edge Functions em mensagem segura, sem detalhes internos. */
export function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  if (error && typeof error === 'object') {
    const candidate = (error as { message?: unknown; code?: unknown }).message;
    if (typeof candidate === 'string' && candidate in MESSAGES) return new AppError(candidate);
    const code = (error as { code?: unknown }).code;
    if (code === '42501' || code === 'PGRST301' || code === 'PGRST303') {
      return new AppError('not_authorized');
    }
  }
  return new AppError('unexpected');
}

export function isAuthorizationError(error: unknown): boolean {
  const code = toAppError(error).code;
  return code === 'not_authorized' || code === 'not_authenticated';
}
