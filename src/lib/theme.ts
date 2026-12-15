import { useCallback, useLayoutEffect, useState, useSyncExternalStore } from 'react';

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

/**
 * Troca as cores sem animação: botões e campos têm uma transição curta de cor (efeito ao passar o
 * mouse) e, na troca de tema, cada um animaria no seu tempo, o que parece uma piscada. As transições
 * ficam desligadas só até o navegador aplicar as cores novas.
 */
const NO_TRANSITION_CLASS = 'troca-de-tema';

function withoutTransitions(change: () => void) {
  // Classe do CSS do app (index.css), e não um <style> criado aqui: a CSP do shell (style-src 'self',
  // sem inline) bloquearia o elemento, e a troca voltaria a piscar só na hospedagem.
  const root = document.documentElement;
  root.classList.add(NO_TRANSITION_CLASS);
  change();
  void window.getComputedStyle(document.body).color;
  window.setTimeout(() => root.classList.remove(NO_TRANSITION_CLASS), 1);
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

  // Antes da pintura: o painel já aparece no tema certo, sem um quadro claro antes do escuro.
  useLayoutEffect(() => {
    const root = document.documentElement;
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    const previousColor = meta?.content;
    withoutTransitions(() => {
      if (theme === 'dark') {
        root.dataset.theme = 'dark';
        if (meta) meta.content = DARK_THEME_COLOR;
      } else {
        delete root.dataset.theme;
      }
    });
    return () => {
      withoutTransitions(() => {
        delete root.dataset.theme;
        if (meta && previousColor !== undefined) meta.content = previousColor;
      });
    };
  }, [theme]);

  const choose = useCallback((next: ThemePref) => {
    saveThemePref(next);
    setPref(next);
  }, []);

  return [pref, choose];
}
