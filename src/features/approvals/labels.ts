// Rótulos em português dos domínios da E3 (04 §4; 06 §2).

export const OPERATION_LABEL: Record<string, string> = {
  death: 'Registro de óbito',
  adoption: 'Adoção',
  publication: 'Publicação do animal',
  financial_entry: 'Lançamento financeiro',
};

export const APPROVAL_STATUS_LABEL: Record<string, string> = {
  pending: 'Pendente',
  approved: 'Aprovada',
  rejected: 'Rejeitada',
  cancelled: 'Cancelada',
};

export const APPROVAL_STATUS_TONE: Record<string, 'neutral' | 'success' | 'warning' | 'danger'> = {
  pending: 'warning',
  approved: 'success',
  rejected: 'danger',
  cancelled: 'neutral',
};

export const REQUEST_STATUS_LABEL: Record<string, string> = {
  received: 'Recebida',
  in_review: 'Em análise',
  approved: 'Aprovada',
  rejected: 'Rejeitada',
  closed: 'Encerrada',
};

export const AGE_GROUP = ['juvenile', 'young', 'adult', 'senior', 'unknown'] as const;
export const AGE_GROUP_LABEL: Record<string, string> = {
  juvenile: 'Filhote',
  young: 'Jovem',
  adult: 'Adulto',
  senior: 'Idoso',
  unknown: 'Não informada',
};

export const ADOPTION_STATUS_LABEL: Record<string, string> = {
  active: 'Ativa',
  returned: 'Devolvida',
  corrected: 'Corrigida',
};

/**
 * Transições oferecidas na interface (RN-08). O backend é a autoridade: reabertura e correção de
 * aprovada exigem gestor e motivo.
 */
export function requestTransitions(status: string, isManager: boolean): string[] {
  switch (status) {
    case 'received':
      return ['in_review', 'rejected', 'closed'];
    case 'in_review':
      return ['approved', 'rejected', 'closed'];
    case 'approved':
      return isManager ? ['in_review', 'closed'] : ['closed'];
    case 'rejected':
    case 'closed':
      return isManager ? ['in_review'] : [];
    default:
      return [];
  }
}

export const TRANSITION_ACTION_LABEL: Record<string, string> = {
  in_review: 'Iniciar análise',
  approved: 'Aprovar pedido',
  rejected: 'Rejeitar pedido',
  closed: 'Encerrar sem adoção',
};

/** Rótulo da ação conforme a origem: voltar de aprovada ou reabrir uma final não é "iniciar". */
export function transitionActionLabel(from: string, to: string) {
  if (to === 'in_review' && from === 'approved') return 'Voltar à análise';
  if (to === 'in_review' && (from === 'rejected' || from === 'closed')) return 'Reabrir pedido';
  return TRANSITION_ACTION_LABEL[to] ?? 'Alterar pedido';
}

/** Consequência explicada antes de confirmar cada transição de um pedido de interesse. */
export function transitionConsequence(from: string, to: string) {
  switch (to) {
    case 'in_review':
      return from === 'received'
        ? 'O pedido passa para análise da equipe. Nada muda para o animal.'
        : 'O pedido volta para análise. Nada muda para o animal nem para os outros pedidos.';
    case 'approved':
      return 'Aprovar o pedido não efetiva a adoção: o animal continua na vitrine até a adoção ser registrada a partir deste pedido.';
    case 'rejected':
      return 'Só este pedido é rejeitado. O animal continua na vitrine e os outros pedidos não mudam.';
    case 'closed':
      return 'Este pedido é encerrado sem adoção. O animal continua na vitrine e os outros pedidos não mudam.';
    default:
      return '';
  }
}

/** Motivo obrigatório: rejeição, encerramento e correções/reaberturas (status anterior final). */
export function transitionNeedsReason(from: string, to: string) {
  return to === 'rejected' || to === 'closed' || (to === 'in_review' && from !== 'received');
}
