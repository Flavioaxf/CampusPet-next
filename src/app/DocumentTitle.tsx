import { useDocumentTitle } from '@/lib/document-title';

/** Título da aba acompanha o título visível de cada tela (WCAG 2.4.2). */
export function DocumentTitle() {
  useDocumentTitle();
  return null;
}
