export interface AuthUserLike {
  email_confirmed_at?: string | null;
  confirmed_at?: string | null;
  last_sign_in_at?: string | null;
}
export function hasAcceptedInvite(user: AuthUserLike | null | undefined): boolean;
export function decideInvite(input: {
  existingUser: AuthUserLike | null;
  resend: boolean;
}): 'invite' | 'resend' | 'skip_pending' | 'skip_accepted';
