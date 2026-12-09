import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { titleFor, useDocumentTitle } from './document-title';

function Probe({ children }: { children: React.ReactNode }) {
  useDocumentTitle();
  return <>{children}</>;
}

describe('título da aba', () => {
  it('segue o h1 da tela com o nome do produto', async () => {
    const { rerender } = render(
      <Probe>
        <main>
          <h1>Animais</h1>
        </main>
      </Probe>,
    );
    expect(document.title).toBe('Animais · CampusPet');
    rerender(
      <Probe>
        <main>
          <h1>Financeiro</h1>
        </main>
      </Probe>,
    );
    await new Promise((r) => setTimeout(r, 0));
    expect(document.title).toBe('Financeiro · CampusPet');
  });

  it('no portal usa o nome da instituição e não o repete na página inicial', () => {
    document.body.innerHTML = '<main data-title-suffix="Abrigo Fictício"><h1>Transparência</h1></main>';
    expect(titleFor(document)).toBe('Transparência · Abrigo Fictício');
    document.body.innerHTML = '<main data-title-suffix="Abrigo Fictício"><h1>Abrigo Fictício</h1></main>';
    expect(titleFor(document)).toBe('Abrigo Fictício');
  });

  it('sem título visível, fica o nome do produto', () => {
    document.body.innerHTML = '<main><p>Carregando…</p></main>';
    expect(titleFor(document)).toBe('CampusPet');
  });
});
