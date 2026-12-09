import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { useInlineFormFocus } from './use-inline-form-focus';

/** Botão fica na tela (aba Situação) ou some enquanto o formulário está aberto (aba Publicação). */
function Harness({ hideOpener = false }: { hideOpener?: boolean }) {
  const [open, setOpen] = useState(false);
  const focus = useInlineFormFocus<'death'>(open ? 'death' : null);
  return (
    <div data-inline-forms={focus.scope}>
      {!(hideOpener && open) && (
        <button
          data-opens="death"
          onClick={() => {
            focus.willOpen();
            setOpen(true);
          }}
        >
          Comunicar óbito
        </button>
      )}
      {open && (
        <form>
          <h3 data-form-title tabIndex={-1}>
            Comunicar óbito
          </h3>
          <input aria-label="Causa" />
          <button type="button" onClick={() => setOpen(false)}>
            Cancelar
          </button>
          <button type="button" onClick={() => setOpen(false)}>
            Enviar para aprovação
          </button>
        </form>
      )}
    </div>
  );
}

const opener = () => screen.getByRole('button', { name: 'Comunicar óbito' });

describe('useInlineFormFocus: foco de formulários embutidos (A-05)', () => {
  it('ao abrir, o foco vai ao título do formulário', () => {
    render(<Harness />);
    opener().focus();
    fireEvent.click(opener());
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Comunicar óbito' }));
  });

  it('ao cancelar, o foco volta ao botão que abriu, não à raiz da página', () => {
    render(<Harness />);
    fireEvent.click(opener());
    const cancel = screen.getByRole('button', { name: 'Cancelar' });
    cancel.focus();
    fireEvent.click(cancel);
    expect(document.activeElement).toBe(opener());
  });

  it('ao concluir, o foco também volta ao botão', () => {
    render(<Harness />);
    fireEvent.click(opener());
    const send = screen.getByRole('button', { name: 'Enviar para aprovação' });
    send.focus();
    fireEvent.click(send);
    expect(document.activeElement).toBe(opener());
  });

  it('botão escondido enquanto o formulário está aberto: o foco vai ao botão montado de novo', () => {
    render(<Harness hideOpener />);
    fireEvent.click(opener());
    expect(screen.queryByRole('button', { name: 'Comunicar óbito' })).toBeNull();
    const cancel = screen.getByRole('button', { name: 'Cancelar' });
    cancel.focus();
    fireEvent.click(cancel);
    expect(document.activeElement).toBe(opener());
  });

  it('não tira o foco de onde a pessoa já o colocou', () => {
    render(
      <>
        <Harness />
        <input aria-label="Busca" />
      </>,
    );
    fireEvent.click(opener());
    const search = screen.getByRole('textbox', { name: 'Busca' });
    search.focus();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(document.activeElement).toBe(search);
  });
});
