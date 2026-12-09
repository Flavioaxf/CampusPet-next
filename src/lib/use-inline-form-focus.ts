import { useCallback, useEffect, useId, useRef } from 'react';

/**
 * Foco de formulários embutidos na página, abertos por um botão (WCAG 2.4.3, A-05).
 *
 * - O elemento que contém o botão e o formulário recebe `data-inline-forms={scope}`; o botão que
 *   abre o formulário `key` recebe `data-opens={key}`; o título do formulário recebe
 *   `data-form-title` e `tabIndex={-1}`.
 * - Ao abrir por ação da pessoa (`willOpen` antes de mudar o estado), o foco vai ao título, que o
 *   leitor de tela anuncia.
 * - Ao fechar (cancelar ou concluir), o foco volta ao botão que abriu o formulário, inclusive
 *   quando ele foi desmontado e montado de novo enquanto o formulário estava aberto. Se a pessoa
 *   já pôs o foco em outro lugar, ele não é movido.
 *
 * Sem isso, o botão focado some com o formulário e o foco cai na raiz da página: no Android, o
 * TalkBack anuncia só a página ("visualização da web") e a pessoa perde o lugar.
 */
export function useInlineFormFocus<K extends string>(active: K | null) {
  const scope = useId();
  const shown = useRef<K | null>(active);
  const focusTitle = useRef(false);

  useEffect(() => {
    const root = document.querySelector(`[data-inline-forms="${scope}"]`);
    if (active !== null) {
      shown.current = active;
      if (focusTitle.current) {
        focusTitle.current = false;
        root?.querySelector<HTMLElement>('[data-form-title]')?.focus();
      }
      return;
    }
    const key = shown.current;
    shown.current = null;
    if (key === null) return;
    const current = document.activeElement;
    const lost = !current || current === document.body || !current.isConnected;
    if (lost) root?.querySelector<HTMLElement>(`[data-opens="${key}"]`)?.focus();
  }, [active, scope]);

  /** Chamar ao abrir por ação da pessoa: o foco vai ao título do formulário. */
  const willOpen = useCallback(() => {
    focusTitle.current = true;
  }, []);

  return { scope, willOpen };
}
