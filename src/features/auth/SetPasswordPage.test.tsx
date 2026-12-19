import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SetPasswordPage } from './SetPasswordPage';

const auth = vi.hoisted(() => ({ initialized: true, session: null as object | null }));
vi.mock('./AuthProvider', () => ({ useAuth: () => auth }));
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { updateUser: vi.fn() } } }));

describe('SetPasswordPage com link sem sessão válida (B-39)', () => {
  it.each([
    ['invite', '/convite'],
    ['reset', '/redefinir-senha'],
  ] as const)('%s: mesmo texto para link inválido, expirado ou já usado, com Entrar e novo link', (mode, path) => {
    render(
      <MemoryRouter initialEntries={[path]}>
        <SetPasswordPage mode={mode} />
      </MemoryRouter>,
    );
    expect(screen.getByText(/Este link é inválido, expirou ou já foi usado/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Entrar' })).toHaveAttribute('href', '/login');
    expect(screen.getByRole('link', { name: 'Solicitar novo link' })).toHaveAttribute('href', '/recuperar-senha');
    expect(screen.queryByLabelText(/Nova senha/)).not.toBeInTheDocument();
  });
});

describe('convite retomado sem a senha criada (B-53)', () => {
  afterEach(() => {
    auth.session = null;
    window.localStorage.clear();
  });

  const abrir = (mode: 'invite' | 'reset', path: string) =>
    render(
      <MemoryRouter initialEntries={[path]}>
        <SetPasswordPage mode={mode} />
      </MemoryRouter>,
    );

  it('mostra o formulário para a mesma conta que abriu o convite', () => {
    auth.session = { user: { id: 'user-1' } };
    window.localStorage.setItem('campuspet:convite-sem-senha', 'user-1');
    abrir('invite', '/convite');
    expect(screen.getByLabelText(/Nova senha/)).toBeInTheDocument();
  });

  it.each([
    ['sem a marca', null, 'invite', '/convite'],
    ['com a marca de outra conta', 'user-2', 'invite', '/convite'],
    ['na recuperação', 'user-1', 'reset', '/redefinir-senha'],
  ] as const)('não libera a troca de senha de uma sessão comum: %s', (_caso, marca, mode, path) => {
    auth.session = { user: { id: 'user-1' } };
    if (marca) window.localStorage.setItem('campuspet:convite-sem-senha', marca);
    abrir(mode, path);
    expect(screen.queryByLabelText(/Nova senha/)).not.toBeInTheDocument();
  });
});
