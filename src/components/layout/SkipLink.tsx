/**
 * Primeiro item do Tab: leva o foco direto ao conteúdo, sem passar pelo menu (WCAG 2.4.1).
 * Fica oculto até receber foco. Move o foco por script, sem `#âncora` na URL, para não disparar a
 * rolagem por seção do portal nem criar entrada no histórico.
 */
export function SkipLink() {
  return (
    <a
      href="#conteudo"
      onClick={(event) => {
        event.preventDefault();
        const main = document.getElementById('conteudo');
        main?.focus();
        main?.scrollIntoView({ block: 'start' });
      }}
      className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-md focus:bg-surface focus:px-4 focus:py-3 focus:text-sm focus:font-medium focus:text-brand-800 focus:shadow-lg"
    >
      Pular para o conteúdo
    </a>
  );
}
