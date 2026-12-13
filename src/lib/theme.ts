import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';

/**
 * Modo escuro do painel (B-47). A preferência fica só neste aparelho (localStorage), sem dado
 * pessoal nem ida ao servidor: "Automático" segue o tema do sistema; "Claro" e "Escuro" fixam.
 * O tema vale só enquanto o painel está aberto; portal, entrada e manual de instalação são claros.
 */
export type ThemePref = 'system' | 'light' | 'dark';

const KEY = 'campuspet:tema-do-painel';
const DARK_QUERY = '(prefers-color-scheme: dark)';
const DARK_THEME_COLOR = '#0b1220';

export function readThemePref(): ThemePref {
  try {
    const value = localStorage.getItem(KEY);
    return value === 'light' || value === 'dark' ? value : 'system';
  } catch {
    return 'system';
  }
}

function saveThemePref(pref: ThemePref) {
  try {
    if (pref === 'system') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, pref);
  } catch {
    /* sem armazenamento (modo privado): a escolha vale só nesta visita */
  }
}

function subscribeSystem(onChange: () => void) {
  if (typeof window.matchMedia !== 'function') return () => undefined;
  const media = window.matchMedia(DARK_QUERY);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

function systemIsDark() {
  return typeof window.matchMedia === 'function' && window.matchMedia(DARK_QUERY).matches;
}

export function resolveTheme(pref: ThemePref, systemDark: boolean): 'light' | 'dark' {
  return pref === 'system' ? (systemDark ? 'dark' : 'light') : pref;
}

/**
 * Aplica o tema ao documento enquanto o componente estiver montado e devolve a preferência e o
 * modo de trocá-la. Ao desmontar (saída do painel), o documento volta ao tema claro.
 */
export function usePanelTheme(): [ThemePref, (pref: ThemePref) => void] {
  const [pref, setPref] = useState<ThemePref>(readThemePref);
  const systemDark = useSyncExternalStore(subscribeSystem, systemIsDark, () => false);
  const theme = resolveTheme(pref, systemDark);

  useEffect(() => {
    const root = document.documentElement;
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    const previousColor = meta?.content;
    if (theme === 'dark') {
      root.dataset.theme = 'dark';
      if (meta) meta.content = DARK_THEME_COLOR;
    } else {
      delete root.dataset.theme;
    }
    return () => {
      delete root.dataset.theme;
      if (meta && previousColor !== undefined) meta.content = previousColor;
    };
  }, [theme]);

  const choose = useCallback((next: ThemePref) => {
    saveThemePref(next);
    setPref(next);
  }, []);

  return [pref, choose];
}
