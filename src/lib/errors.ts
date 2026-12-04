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
  animal_not_found: 'Animal não encontrado.',
  animal_archived: 'Este animal está arquivado; restaure-o antes de alterar.',
  health_event_not_found: 'Registro de saúde não encontrado.',
  revision_conflict: 'Este registro já foi corrigido por outra pessoa. Recarregue para ver a versão vigente.',
  invalid_species: 'Espécie inválida.',
  invalid_sex: 'Sexo inválido.',
  invalid_coat: 'Pelagem: use no máximo 120 caracteres.',
  invalid_estimated_birth_date: 'A data de nascimento não pode ser futura.',
  invalid_age_precision: 'Indique se a data de nascimento é exata ou estimada.',
  invalid_intake_date: 'A data de entrada não pode ser futura.',
  invalid_care_mode: 'Modalidade de acolhimento inválida.',
  invalid_health_condition: 'Condição de saúde inválida.',
  invalid_location_notes: 'Localização descritiva: use no máximo 500 caracteres.',
  invalid_internal_notes: 'Observações internas: use no máximo 2000 caracteres.',
  invalid_event_type: 'Tipo de evento de saúde inválido.',
  invalid_details: 'Há campos incompatíveis com o tipo de evento.',
  invalid_occurred_on: 'Informe uma data válida, que não seja futura.',
  invalid_vaccine_name: 'Informe a vacina.',
  invalid_next_dose_on: 'A próxima dose não pode ser anterior à aplicação.',
  invalid_product_or_procedure: 'Informe o produto ou procedimento.',
  invalid_next_application_on: 'A próxima aplicação não pode ser anterior à aplicação.',
  invalid_weight_kg: 'Informe um peso positivo em kg.',
  invalid_performed: 'Indique se a castração foi realizada.',
  invalid_notes: 'Observações: use no máximo 500 caracteres.',
  invalid_consultation_reason: 'Informe o motivo da consulta.',
  invalid_professional: 'Profissional: use no máximo 120 caracteres.',
  invalid_description: 'Descreva o evento (obrigatório para tratamento).',
  invalid_end_on: 'O término não pode ser anterior ao início nem futuro.',
  invalid_search: 'Busca muito longa.',
  invalid_pagination: 'Paginação inválida.',
  invalid_period: 'O fim do período não pode ser anterior ao início.',
  invalid_photo: 'Não foi possível registrar a foto.',
  photo_unsupported_type: 'Envie uma imagem JPEG ou PNG.',
  photo_malformed: 'O arquivo de imagem está corrompido ou incompleto.',
  photo_metadata_present: 'A imagem contém metadados (como localização). Tente novamente pelo sistema.',
  photo_bad_dimensions: 'As dimensões da imagem não são aceitas.',
  photo_too_large: 'A imagem excede o limite de 5 MB.',
  photo_empty: 'O arquivo está vazio.',
  photo_upload_failed: 'Não foi possível armazenar a foto. Tente novamente.',
  photo_not_found: 'Foto não encontrada.',
  photo_unavailable: 'A foto está temporariamente indisponível.',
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
