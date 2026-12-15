/** Códigos estáveis emitidos pelas RPCs e pela função team-admin (ver migração de identidade). */
const MESSAGES: Record<string, string> = {
  not_authenticated: 'Sua sessão expirou. Entre novamente.',
  not_authorized: 'Você não tem permissão para esta ação ou sua conta está desativada.',
  invalid_display_name: 'Informe um nome entre 1 e 120 caracteres.',
  invalid_role: 'Perfil inválido.',
  invalid_email: 'Informe um e-mail válido.',
  invalid_reason: 'Informe o motivo (até 500 caracteres).',
  invalid_request: 'Requisição inválida.',
  member_not_found: 'Integrante não encontrado.',
  user_not_found: 'Conta não encontrada.',
  already_member: 'Este e-mail já pertence a um integrante da equipe.',
  version_conflict: 'Os dados foram alterados por outra pessoa. Recarregue e tente novamente.',
  invalid_appearance: 'Aparência do portal inválida.',
  invalid_portal_model: 'Escolha um dos modelos do portal.',
  invalid_headline: 'Frase de abertura: use no máximo 60 caracteres.',
  invalid_cover: 'Escolha a capa novamente.',
  invalid_focus: 'Enquadramento inválido.',
  cover_not_eligible: 'A foto escolhida não está mais pública na vitrine. Escolha outra foto ou a capa padrão.',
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
  photo_in_published_publication:
    'Esta foto está na publicação vigente. Retire a publicação ou publique de novo sem esta foto antes de retirá-la.',
  photo_retired: 'Uma das fotos foi retirada. Escolha outras fotos e envie de novo.',
  invalid_retire_reason: 'Informe o motivo da retirada (de 3 a 500 caracteres).',
  approval_not_found: 'Pendência não encontrada.',
  request_not_found: 'Solicitação não encontrada.',
  pending_conflict: 'Já existe uma pendência incompatível para este animal. Aguarde a decisão ou cancele-a.',
  approval_stale:
    'A situação do animal mudou desde o envio. A pendência continua aberta; rejeite-a ou peça novo envio.',
  approval_not_pending: 'Esta pendência já foi decidida ou cancelada.',
  idempotency_key_reused: 'Esta solicitação já foi enviada com outro conteúdo. Recarregue e tente novamente.',
  active_adoption: 'O animal tem adoção ativa e não pode ser arquivado.',
  animal_not_in_care: 'O animal não está mais em acompanhamento.',
  animal_suspended: 'A exposição do animal está suspensa preventivamente.',
  animal_not_eligible: 'O animal não está elegível para exposição (situação, saúde, disponibilidade ou suspensão).',
  request_not_approved: 'A solicitação vinculada precisa estar aprovada.',
  invalid_transition: 'Esta mudança de situação não é permitida.',
  invalid_payload: 'Há campos não permitidos na proposta.',
  invalid_request_key: 'Identificador de envio inválido. Recarregue a página.',
  publication_requires_photo: 'Selecione ao menos uma foto para publicar.',
  invalid_photo_ids: 'Selecione somente fotos deste animal.',
  invalid_published: 'Só é possível publicar um animal disponível para adoção.',
  invalid_adoption_available: 'Indique a disponibilidade para adoção.',
  invalid_public_name: 'Informe um nome público com até 120 caracteres.',
  invalid_age_group: 'Faixa etária inválida.',
  invalid_adopter_name: 'Informe o nome do adotante (até 120 caracteres).',
  invalid_adopter_contact: 'Informe o contato do adotante (até 200 caracteres).',
  invalid_effective_on: 'Informe uma data de efetivação que não seja futura.',
  invalid_request_id: 'Solicitação vinculada inválida.',
  invalid_cause: 'Causa: use no máximo 500 caracteres.',
  invalid_operation_type: 'Tipo de operação inválido.',
  invalid_status: 'Situação inválida.',
  invalid_decision: 'Decisão inválida.',
  invalid_expected_version: 'Versão esperada inválida. Recarregue a página.',
  invalid_kind: 'Tipo de lançamento ou categoria inválido.',
  invalid_category: 'Escolha uma categoria compatível com o tipo do lançamento.',
  invalid_category_name: 'Informe o nome da categoria (até 80 caracteres).',
  invalid_active: 'Indique se a categoria está ativa.',
  category_inactive: 'A categoria está inativa. Escolha outra ou peça ao gestor para reativá-la.',
  category_not_found: 'Categoria não encontrada.',
  category_exists: 'Já existe uma categoria com este nome para este tipo.',
  invalid_amount: 'Informe um valor positivo, com até duas casas decimais.',
  invalid_method: 'Escolha a forma de pagamento.',
  invalid_material_quantity: 'Informe uma quantidade positiva (até três casas decimais).',
  invalid_material_unit: 'Unidade: use no máximo 30 caracteres.',
  invalid_estimated_value: 'Valor estimado: positivo, com até duas casas decimais.',
  invalid_donor_name: 'Doador: até 120 caracteres, somente em doações.',
  invalid_animal: 'Somente despesas podem ser vinculadas a um animal.',
  invalid_attachment_ids: 'Comprovantes inválidos (no máximo 5, sem repetição).',
  invalid_attachment: 'Não foi possível registrar o comprovante.',
  attachment_in_use: 'Um dos comprovantes já está vinculado a outro lançamento ou pendência.',
  attachment_not_found: 'Comprovante não encontrado.',
  attachment_unavailable: 'O comprovante está temporariamente indisponível.',
  attachment_upload_failed: 'Não foi possível armazenar o comprovante. Tente novamente.',
  attachment_too_large: 'O comprovante excede o limite de 10 MB.',
  attachment_empty: 'O arquivo do comprovante está vazio.',
  attachment_unsupported_type: 'Envie o comprovante em JPEG, PNG ou PDF.',
  attachment_malformed: 'O arquivo do comprovante está corrompido ou incompleto.',
  attachment_metadata_present:
    'A imagem ainda contém metadados e foi recusada. Remova o comprovante e escolha-o de novo para o sistema preparar uma cópia limpa.',
  attachment_bad_dimensions: 'As dimensões da imagem não são aceitas.',
  attachment_active_content: 'O PDF contém conteúdo ativo, anexos ou cifragem e não é aceito.',
  entry_not_found: 'Lançamento não encontrado.',
  already_reversed: 'Este lançamento já foi estornado.',
  invalid_reversal_date: 'A data do estorno não pode ser futura nem anterior à do lançamento.',
  profile_not_registered: 'O convite foi criado, mas o perfil não foi registrado. Repita o convite para reconciliar.',
  // E5 — configuração institucional e portal.
  invalid_settings: 'Há campos de configuração inválidos.',
  invalid_institution_name: 'Informe o nome da instituição (até 120 caracteres).',
  invalid_primary_color: 'Cor principal inválida (use #RRGGBB).',
  invalid_secondary_color: 'Cor secundária inválida (use #RRGGBB).',
  invalid_color_contrast: 'As cores precisam ter contraste de pelo menos 4,5:1 com o branco.',
  invalid_contact_email: 'E-mail geral inválido.',
  invalid_contact_phone: 'Telefone geral inválido (8 a 15 dígitos).',
  invalid_contact_address: 'Endereço: use no máximo 200 caracteres.',
  invalid_whatsapp_number: 'WhatsApp inválido: informe de 10 a 15 dígitos, com DDI e DDD.',
  invalid_social_links: 'Redes sociais: até 6, com nome e endereço https:// válidos.',
  invalid_donation_info: 'Informações para doações: use no máximo 2000 caracteres.',
  invalid_timezone: 'Fuso horário inválido.',
  whatsapp_number_required: 'Informe o número para ativar o WhatsApp de adoção.',
  donation_info_required: 'Preencha as informações para ativar a seção Como ajudar.',
  invalid_logo: 'Não foi possível registrar o logotipo.',
  logo_not_found: 'Logotipo não encontrado.',
  portal_unavailable: 'Conteúdo indisponível no momento.',
  rate_limited: 'Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente novamente.',
  request_conflict: 'Este envio já foi feito com outro conteúdo. Recarregue a página e tente novamente.',
  unavailable: 'Serviço temporariamente indisponível. Tente novamente em instantes.',
  invalid_contact_name: 'Informe seu nome (até 120 caracteres).',
  invalid_contact: 'Informe ao menos um meio de contato: e-mail ou telefone.',
  invalid_phone: 'Telefone inválido: use de 8 a 15 dígitos, com DDD.',
  invalid_message: 'Mensagem: use no máximo 1000 caracteres.',
  invalid_notice_version: 'O aviso de privacidade foi atualizado. Recarregue a página.',
  report_too_large: 'O resultado passou de 1.000 linhas. Reduza o período ou use os filtros.',
};

export class AppError extends Error {
  readonly code: string;
  constructor(code: string, message?: string) {
    super(message ?? MESSAGES[code] ?? 'Ocorreu um erro inesperado. Tente novamente.');
    this.code = code;
    this.name = 'AppError';
  }
}

/** Falha de rede (sem conexão ou servidor inalcançável): a operação não teve confirmação. */
export const NETWORK_MESSAGE =
  'Sem conexão com o servidor. A operação não foi confirmada; confira e tente de novo quando a conexão voltar.';
const NETWORK_FAILURE =
  /failed to fetch|networkerror|load failed|fetch failed|network request failed|failed to send a request/i;

function isNetworkFailure(error: object) {
  const { name, message } = error as { name?: unknown; message?: unknown };
  return (
    (typeof message === 'string' && NETWORK_FAILURE.test(message)) ||
    name === 'AuthRetryableFetchError' ||
    name === 'FunctionsFetchError'
  );
}

/** Converte erros de PostgREST/Edge Functions em mensagem segura, sem detalhes internos. */
export function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  if (error && typeof error === 'object') {
    // Transitória ('unavailable'): quem guarda intenção de reenvio mantém a mesma chave.
    if (isNetworkFailure(error)) return new AppError('unavailable', NETWORK_MESSAGE);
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
