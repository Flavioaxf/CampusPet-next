import { useEffect } from 'react';
import { PRODUCT_NAME } from './product';

/**
 * Título da aba = título visível da tela (WCAG 2.4.2). O leitor de tela anuncia o título ao trocar de
 * página; com um único "CampusPet" em todas, a pessoa não sabe onde está. Em vez de repetir o título
 * em cada página, segue o primeiro `<h1>` do `<main>`, que toda tela já tem. O sufixo é o nome do
 * produto, ou o da instituição quando o `<main>` o informa em `data-title-suffix` (portal).
 */
export function titleFor(doc: Document): string {
  const main = doc.querySelector('main');
  const heading = main?.querySelector('h1')?.textContent?.replace(/\s+/g, ' ').trim();
  const suffix = main?.getAttribute('data-title-suffix')?.trim() || PRODUCT_NAME;
  return heading && heading !== suffix ? `${heading} · ${suffix}` : suffix;
}

export function useDocumentTitle() {
  useEffect(() => {
    const update = () => {
      const next = titleFor(document);
      if (document.title !== next) document.title = next;
    };
    update();
    // A tela muda sem recarregar (rotas, abas, dados que chegam): acompanha o corpo da página.
    const observer = new MutationObserver(update);
    observer.observe(document.body, { subtree: true, childList: true, characterData: true });
    return () => observer.disconnect();
  }, []);
}
