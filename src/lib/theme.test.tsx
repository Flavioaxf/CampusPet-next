import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ThemeOptions, ThemeSwitch } from '@/components/layout/ThemeSwitch';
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

const user = () => userEvent.setup();
async function choose(u: ReturnType<typeof userEvent.setup>, label: string) {
  await u.click(screen.getByRole('button', { name: /^Tema do painel/ }));
  await u.click(screen.getByRole('radio', { name: label }));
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
    const u = user();
    const { unmount } = render(<Panel />);
    expect(screen.getByRole('button', { name: 'Tema do painel: Automático' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(document.documentElement.dataset.theme).toBeUndefined();

    await choose(u, 'Escuro');
    // Escolher fecha o menu, e o botão passa a mostrar o tema escolhido.
    expect(screen.queryByRole('radio', { name: 'Escuro' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tema do painel: Escuro' })).toHaveFocus();
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(localStorage.getItem(KEY)).toBe('dark');

    await choose(u, 'Automático');
    expect(document.documentElement.dataset.theme).toBeUndefined();
    expect(localStorage.getItem(KEY)).toBeNull();

    await choose(u, 'Escuro');
    unmount();
    // Portal, entrada e manual de instalação continuam claros.
    expect(document.documentElement.dataset.theme).toBeUndefined();
  });

  it('Automático com o sistema escuro já abre o painel no escuro', () => {
    setSystemDark(true);
    render(<Panel />);
    expect(document.documentElement.dataset.theme).toBe('dark');
  });

  it('o menu abre um grupo de opções acessível e fecha com Esc', async () => {
    const u = user();
    render(<ThemeSwitch value="light" onChange={() => undefined} />);
    await u.click(screen.getByRole('button', { name: 'Tema do painel: Claro' }));
    expect(screen.getByRole('group', { name: 'Tema do painel' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Claro' })).toBeChecked();
    await u.keyboard('{Escape}');
    expect(screen.queryByRole('group', { name: 'Tema do painel' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tema do painel: Claro' })).toHaveFocus();
  });
});

describe('Tema no painel da conta (celular, B-47)', () => {
  it('as três opções ficam visíveis e a escolha muda o tema', async () => {
    const u = userEvent.setup();
    const onChange = vi.fn();
    render(<ThemeOptions value="system" onChange={onChange} />);
    expect(screen.getByRole('group', { name: 'Tema do painel' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Automático' })).toBeChecked();
    await u.click(screen.getByRole('radio', { name: 'Escuro' }));
    expect(onChange).toHaveBeenCalledWith('dark');
  });
});

describe('Troca de tema sem piscar (B-47)', () => {
  it('as transições ficam desligadas só durante a troca', async () => {
    vi.useFakeTimers();
    try {
      const Probe = () => {
        usePanelTheme();
        return null;
      };
      localStorage.setItem(KEY, 'dark');
      render(<Probe />);
      expect(document.documentElement.dataset.theme).toBe('dark');
      expect(document.documentElement).toHaveClass('troca-de-tema');
      // Nenhum <style> criado por script: a CSP do shell (style-src 'self') o bloquearia.
      expect(document.head.querySelector('style')).toBeNull();
      vi.advanceTimersByTime(5);
      expect(document.documentElement).not.toHaveClass('troca-de-tema');
    } finally {
      vi.useRealTimers();
    }
  });
});
