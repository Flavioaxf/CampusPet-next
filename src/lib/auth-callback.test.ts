import { afterEach, describe, expect, it, vi } from 'vitest';
import { passwordRouteFor, readAuthCallback } from './auth-callback';

const token = (sub: string) => `h.${btoa(JSON.stringify({ sub })).replace(/=+$/, '')}.s`;

describe('readAuthCallback', () => {
  it('sem parâmetros de retorno não há callback', () => {
    expect(readAuthCallback({ pathname: '/convite', hash: '', search: '' })).toBeNull();
  });

  it('extrai tipo e titular do token do link', () => {
    const cb = readAuthCallback({
      pathname: '/convite',
      hash: `#access_token=${token('user-1')}&type=invite&refresh_token=r`,
      search: '',
    });
    expect(cb).toEqual({
      path: '/convite',
      type: 'invite',
      error: false,
      userId: 'user-1',
      accessToken: token('user-1'),
    });
  });

  it('link expirado é marcado como erro', () => {
    const cb = readAuthCallback({
      pathname: '/redefinir-senha',
      hash: '#error=access_denied&error_code=otp_expired',
      search: '',
    });
    expect(cb).toMatchObject({ error: true, userId: null });
  });
});

describe('retorno do Auth fora da página de senha (B-53)', () => {
  const cb = (path: string, type: string | null, error = false) => ({
    path,
    type,
    error,
    userId: error ? null : 'user-1',
    accessToken: error ? null : token('user-1'),
  });

  it('convite e recuperação que caem na página inicial vão para a página de senha', () => {
    expect(passwordRouteFor(cb('/', 'invite'))).toBe('/convite');
    expect(passwordRouteFor(cb('/', 'recovery'))).toBe('/redefinir-senha');
  });

  it('não mexe na rota certa, em outros tipos nem em link com erro', () => {
    expect(passwordRouteFor(cb('/convite', 'invite'))).toBeNull();
    expect(passwordRouteFor(cb('/', 'magiclink'))).toBeNull();
    expect(passwordRouteFor(cb('/', null))).toBeNull();
    expect(passwordRouteFor(cb('/', 'invite', true))).toBeNull();
    expect(passwordRouteFor(null)).toBeNull();
  });
});

describe('convite aberto sem criar a senha (B-53)', () => {
  afterEach(() => {
    window.history.replaceState(null, '', '/');
    window.localStorage.clear();
    vi.resetModules();
  });

  async function openLink(url: string) {
    vi.resetModules();
    window.history.replaceState(null, '', url);
    return import('./auth-callback');
  }

  it('troca a rota mantendo o fragmento e lembra a conta até a senha ser criada', async () => {
    const t = token('user-1');
    const mod = await openLink(`/#access_token=${t}&type=invite`);
    expect(window.location.pathname).toBe('/convite');
    expect(window.location.hash).toContain('access_token=');
    expect(mod.authCallbackFor('/convite', 'invite')).toMatchObject({ userId: 'user-1' });
    expect(mod.pendingInviteUserId()).toBeNull();
    mod.confirmAuthCallback('SIGNED_IN', 'outro-token');
    expect(mod.pendingInviteUserId()).toBeNull();
    mod.confirmAuthCallback('SIGNED_IN', t);
    expect(mod.pendingInviteUserId()).toBe('user-1');
    mod.consumeAuthCallback();
    expect(mod.pendingInviteUserId()).toBeNull();
  });

  it('a recuperação de senha não deixa marca de convite', async () => {
    const t = token('user-1');
    const mod = await openLink(`/redefinir-senha#access_token=${t}&type=recovery`);
    mod.confirmAuthCallback('PASSWORD_RECOVERY', t);
    expect(mod.isAuthCallbackConfirmed()).toBe(true);
    expect(mod.pendingInviteUserId()).toBeNull();
  });
});
