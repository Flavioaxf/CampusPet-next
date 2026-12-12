import { describe, expect, it } from 'vitest';
import { decideInvite, hasAcceptedInvite } from '../../scripts/admin/bootstrap-invite.mjs';

const pending = { id: 'u1', email_confirmed_at: null, last_sign_in_at: null };
const accepted = { id: 'u1', email_confirmed_at: '2026-12-11T00:00:00Z', last_sign_in_at: '2026-12-11T00:00:00Z' };

describe('decideInvite (B-40)', () => {
  it('conta nova: convida', () => {
    expect(decideInvite({ existingUser: null, resend: false })).toBe('invite');
  });

  it('conta pendente sem opção explícita: não reenvia', () => {
    expect(decideInvite({ existingUser: pending, resend: false })).toBe('skip_pending');
  });

  it('conta pendente com --reenviar-convite: reenvia', () => {
    expect(decideInvite({ existingUser: pending, resend: true })).toBe('resend');
  });

  it('conta que já aceitou: nunca reenvia, nem com a opção', () => {
    expect(decideInvite({ existingUser: accepted, resend: false })).toBe('skip_accepted');
    expect(decideInvite({ existingUser: accepted, resend: true })).toBe('skip_accepted');
  });

  it('aceite reconhecido por confirmação ou por login', () => {
    expect(hasAcceptedInvite({ confirmed_at: 'x' })).toBe(true);
    expect(hasAcceptedInvite({ last_sign_in_at: 'x' })).toBe(true);
    expect(hasAcceptedInvite(pending)).toBe(false);
  });
});
