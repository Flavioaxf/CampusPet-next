import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import { SetPasswordPage } from './SetPasswordPage';

vi.mock('./AuthProvider', () => ({ useAuth: () => ({ initialized: true, session: null }) }));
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
