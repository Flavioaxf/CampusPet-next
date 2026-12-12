import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppError } from '@/lib/errors';
import { PhotosTab } from './PhotosTab';

const retire = vi.hoisted(() => ({ mutateAsync: vi.fn(), isPending: false }));
vi.mock('./api', () => ({
  useAnimalPhotos: () => ({
    isPending: false,
    isError: false,
    data: [
      {
        id: 'f1',
        object_path: 'a/f1.png',
        mime_type: 'image/png',
        size_bytes: 10,
        width: 1,
        height: 1,
        created_at: '2026-12-11T12:00:00Z',
        author_name: 'Voluntária Ana',
      },
    ],
  }),
  useUploadPhoto: () => ({ isPending: false, mutateAsync: vi.fn() }),
  useRetirePhoto: () => retire,
  downloadPhoto: () => new Promise(() => {}),
}));

beforeAll(() => {
  // jsdom não implementa o diálogo modal nativo.
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.open = false;
  };
});

afterEach(() => retire.mutateAsync.mockReset());

async function openDialog() {
  render(<PhotosTab animalId="a1" archived={false} canRetire />);
  await userEvent.click(screen.getByRole('button', { name: /Retirar foto enviada por Voluntária Ana/ }));
  return screen.getByRole('dialog', { name: 'Retirar foto' });
}

describe('PhotosTab: retirada de foto (B-36)', () => {
  it('voluntário não vê a retirada', () => {
    render(<PhotosTab animalId="a1" archived={false} />);
    expect(screen.queryByRole('button', { name: /Retirar foto/ })).not.toBeInTheDocument();
  });

  it('gestor abre o diálogo com o aviso definitivo e a orientação do motivo', async () => {
    const dialog = await openDialog();
    expect(within(dialog).getByText(/de forma definitiva e não poderá ser recuperada/)).toBeInTheDocument();
    expect(within(dialog).getByText(/sem descrever a foto. Exemplo: foto enviada por engano/)).toBeInTheDocument();
  });

  it('exige o motivo antes de enviar', async () => {
    const dialog = await openDialog();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Retirar foto definitivamente' }));
    expect(within(dialog).getByText('Informe o motivo da retirada.')).toBeInTheDocument();
    expect(retire.mutateAsync).not.toHaveBeenCalled();
  });

  it('retira com o motivo e confirma', async () => {
    retire.mutateAsync.mockResolvedValue({ retired: true, already_retired: false, file_removed: true });
    const dialog = await openDialog();
    await userEvent.type(within(dialog).getByLabelText(/Motivo/), 'Foto enviada por engano');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Retirar foto definitivamente' }));
    expect(retire.mutateAsync).toHaveBeenCalledWith({ photoId: 'f1', reason: 'Foto enviada por engano' });
    expect(await screen.findByText('Foto retirada.')).toBeInTheDocument();
  });

  it('avisa quando o arquivo fica para a limpeza', async () => {
    retire.mutateAsync.mockResolvedValue({ retired: true, already_retired: false, file_removed: false });
    const dialog = await openDialog();
    await userEvent.type(within(dialog).getByLabelText(/Motivo/), 'Foto enviada por engano');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Retirar foto definitivamente' }));
    expect(await screen.findByText(/apagado na próxima limpeza/)).toBeInTheDocument();
  });

  it('explica a recusa com publicação vigente', async () => {
    retire.mutateAsync.mockRejectedValue(new AppError('photo_in_published_publication'));
    const dialog = await openDialog();
    await userEvent.type(within(dialog).getByLabelText(/Motivo/), 'Foto enviada por engano');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Retirar foto definitivamente' }));
    expect(
      await within(dialog).findByText(/Retire a publicação ou publique de novo sem esta foto/),
    ).toBeInTheDocument();
  });
});
