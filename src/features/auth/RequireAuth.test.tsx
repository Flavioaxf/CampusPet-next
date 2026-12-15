import { act, render, screen } from '@testing-library/react';
import { onlineManager } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RequireAuth } from './RequireAuth';

const auth = vi.hoisted(() => ({ initialized: true, session: {} as object | null }));
const profile = vi.hoisted(() => ({ isPending: true, isError: false, data: undefined as unknown }));

vi.mock('./AuthProvider', () => ({ useAuth: () => auth }));
vi.mock('./profile', () => ({ useProfile: () => profile }));

function renderGuard() {
  return render(
    <MemoryRouter initialEntries={['/app']}>
      <Routes>
        <Route element={<RequireAuth />}>
          <Route path="/app" element={<p>conteúdo protegido</p>} />
        </Route>
        <Route path="/login" element={<p>tela de login</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

afterEach(() => {
  act(() => onlineManager.setOnline(true));
  Object.assign(auth, { initialized: true, session: {} });
  Object.assign(profile, { isPending: true, isError: false, data: undefined });
});

describe('RequireAuth sem conexão', () => {
  it('troca o carregamento sem fim da verificação de acesso pelo motivo, sem liberar a tela', async () => {
    act(() => onlineManager.setOnline(false));
    renderGuard();
    expect(await screen.findByText(/O acesso é conferido no servidor/)).toBeInTheDocument();
    expect(screen.queryByText('Verificando acesso…')).not.toBeInTheDocument();
    expect(screen.queryByText('conteúdo protegido')).not.toBeInTheDocument();
  });

  it('também enquanto a sessão local ainda é verificada', async () => {
    auth.initialized = false;
    act(() => onlineManager.setOnline(false));
    renderGuard();
    expect(await screen.findByText(/O acesso é conferido no servidor/)).toBeInTheDocument();
    expect(screen.queryByText('conteúdo protegido')).not.toBeInTheDocument();
  });

  it('com a conexão de volta, retoma a verificação normal', () => {
    act(() => onlineManager.setOnline(false));
    renderGuard();
    act(() => onlineManager.setOnline(true));
    expect(screen.queryByText(/O acesso é conferido no servidor/)).not.toBeInTheDocument();
    expect(screen.getByText('Verificando acesso…')).toBeInTheDocument();
  });

  it('sem sessão continua indo para o login, mesmo sem conexão', () => {
    auth.session = null;
    act(() => onlineManager.setOnline(false));
    renderGuard();
    expect(screen.getByText('tela de login')).toBeInTheDocument();
  });

  it('com o perfil já confirmado, a tela aberta continua disponível sem conexão', () => {
    Object.assign(profile, { isPending: false, data: { role: 'manager' } });
    act(() => onlineManager.setOnline(false));
    renderGuard();
    expect(screen.getByText('conteúdo protegido')).toBeInTheDocument();
  });
});
