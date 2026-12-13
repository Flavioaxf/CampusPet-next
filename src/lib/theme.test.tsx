import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ThemeSwitch } from '@/components/layout/ThemeSwitch';
import { readThemePref, resolveTheme, usePanelTheme } from './theme';

const KEY = 'campuspet:tema-do-painel';

function setSystemDark(dark: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: dark && query.includes('dark'),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
}

function Panel() {
  const [pref, setPref] = usePanelTheme();
  return <ThemeSwitch value={pref} onChange={setPref} />;
}

afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
  delete document.documentElement.dataset.theme;
});

describe('Modo escuro do painel (B-47)', () => {
  it('Automático segue o sistema; Claro e Escuro fixam o tema', () => {
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
  });

  it('a preferência salva é lida; valor desconhecido vira Automático', () => {
    expect(readThemePref()).toBe('system');
    localStorage.setItem(KEY, 'dark');
    expect(readThemePref()).toBe('dark');
    localStorage.setItem(KEY, 'roxo');
    expect(readThemePref()).toBe('system');
  });

  it('a escolha marca o documento, fica salva e some ao sair do painel', async () => {
    setSystemDark(false);
    const user = userEvent.setup();
    const { unmount } = render(<Panel />);
    expect(screen.getByRole('radio', { name: 'Automático' })).toBeChecked();
    expect(document.documentElement.dataset.theme).toBeUndefined();

    await user.click(screen.getByRole('radio', { name: 'Escuro' }));
    expect(screen.getByRole('radio', { name: 'Escuro' })).toBeChecked();
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(localStorage.getItem(KEY)).toBe('dark');

    await user.click(screen.getByRole('radio', { name: 'Automático' }));
    expect(document.documentElement.dataset.theme).toBeUndefined();
    expect(localStorage.getItem(KEY)).toBeNull();

    await user.click(screen.getByRole('radio', { name: 'Escuro' }));
    unmount();
    // Portal, entrada e manual de instalação continuam claros.
    expect(document.documentElement.dataset.theme).toBeUndefined();
  });

  it('Automático com o sistema escuro já abre o painel no escuro', () => {
    setSystemDark(true);
    render(<Panel />);
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('o grupo de opções é acessível pelo nome', () => {
    render(<ThemeSwitch value="light" onChange={() => undefined} />);
    expect(screen.getByRole('group', { name: 'Tema do painel' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Claro' })).toBeChecked();
  });
});
