import { render, screen } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { Dialog } from './dialog';

// O jsdom não implementa showModal/close; o teste cobre a decisão de fechar, não o diálogo nativo.
// O seletor de arquivos do sistema também não existe aqui: o evento `cancel` que ele dispara é
// simulado (mesma forma da especificação HTML: no próprio campo, com propagação).
beforeAll(() => {
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.removeAttribute('open');
  };
});

function renderDialog(onClose = vi.fn()) {
  render(
    <Dialog open title="Novo lançamento" onClose={onClose}>
      <label>
        Comprovantes
        <input type="file" />
      </label>
    </Dialog>,
  );
  return onClose;
}

describe('Dialog e o cancelamento do seletor de arquivos', () => {
  it('cancelar o seletor de arquivos não fecha o diálogo', () => {
    const onClose = renderDialog();
    const input = screen.getByLabelText('Comprovantes');
    const event = new Event('cancel', { bubbles: true, cancelable: true });
    input.dispatchEvent(event);
    expect(onClose).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });

  it('o cancelamento do próprio diálogo (Esc) continua fechando', () => {
    const onClose = renderDialog();
    const dialog = screen.getByRole('dialog', { hidden: true });
    const event = new Event('cancel', { cancelable: true });
    dialog.dispatchEvent(event);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(true);
  });
});

describe('Dialog e o retorno do foco', () => {
  function Harness({ mounted }: { mounted: boolean }) {
    return (
      <>
        <button type="button">Abrir</button>
        {mounted && (
          <Dialog open title="Rejeitar pedido" onClose={() => {}}>
            <button type="button">Confirmar</button>
          </Dialog>
        )}
      </>
    );
  }

  it('devolve o foco a quem abriu quando o diálogo some da tela', async () => {
    const { rerender } = render(<Harness mounted={false} />);
    const opener = screen.getByRole('button', { name: 'Abrir' });
    opener.focus();
    rerender(<Harness mounted />);
    screen.getByRole('button', { name: 'Confirmar', hidden: true }).focus();
    rerender(<Harness mounted={false} />);
    await vi.waitFor(() => expect(document.activeElement).toBe(opener));
  });

  it('não rouba o foco se outro elemento já o recebeu', async () => {
    const { rerender } = render(
      <>
        <Harness mounted={false} />
        <input aria-label="Outro campo" />
      </>,
    );
    screen.getByRole('button', { name: 'Abrir' }).focus();
    rerender(
      <>
        <Harness mounted />
        <input aria-label="Outro campo" />
      </>,
    );
    const other = screen.getByLabelText('Outro campo');
    rerender(
      <>
        <Harness mounted={false} />
        <input aria-label="Outro campo" />
      </>,
    );
    other.focus();
    await new Promise((r) => setTimeout(r, 10));
    expect(document.activeElement).toBe(other);
  });
});
