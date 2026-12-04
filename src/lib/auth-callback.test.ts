import { describe, expect, it } from 'vitest';
import { readAuthCallback } from './auth-callback';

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
