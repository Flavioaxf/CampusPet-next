// Decisão de convite do bootstrap (B-40). Repetir o comando com a conta ainda pendente não deve gerar
// novo convite sem pedido explícito: o Auth emitiria outro link e o anterior deixaria de valer.

/** A conta já aceitou o convite (confirmou o e-mail ou entrou alguma vez). */
export function hasAcceptedInvite(user) {
  return Boolean(user?.email_confirmed_at || user?.confirmed_at || user?.last_sign_in_at);
}

/**
 * @param {{ existingUser: object | null, resend: boolean }} input
 * @returns {'invite' | 'resend' | 'skip_pending' | 'skip_accepted'}
 */
export function decideInvite({ existingUser, resend }) {
  if (!existingUser) return 'invite';
  if (hasAcceptedInvite(existingUser)) return 'skip_accepted';
  return resend ? 'resend' : 'skip_pending';
}
