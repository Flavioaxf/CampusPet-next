import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppearanceRow, CoverCandidate, SettingsRow } from './api';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));
// Miniaturas e prévia vêm do proxy da equipe; aqui ficam carregando.
vi.mock('@/features/animals/api', () => ({ downloadPhoto: () => new Promise(() => {}) }));

const mutateAsync = vi.fn();
const state: { row: AppearanceRow; candidates: CoverCandidate[] } = {
  row: {} as AppearanceRow,
  candidates: [],
};

vi.mock('./api', () => ({
  useAppearance: () => ({ isPending: false, isError: false, data: state.row, error: null }),
  useCoverCandidates: () => ({
    isPending: false,
    isError: false,
    data: state.candidates,
    error: null,
    refetch: vi.fn(),
  }),
  useUpdateAppearance: () => ({ mutateAsync, isPending: false }),
}));

const { AppearanceCard } = await import('./AppearanceCard');

const settings = {
  name: 'Abrigo Fictício',
  portal_enabled: true,
  showcase_enabled: true,
  donations_enabled: false,
} as SettingsRow;

const candidate = (version: number): CoverCandidate => ({
  publication_id: 'pub-1',
  publication_version: version,
  public_name: 'Luna',
  photo_id: 'foto-1',
  sort_order: 0,
});

function renderCard() {
  return render(
    <MemoryRouter>
      <AppearanceCard settings={settings} />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  mutateAsync.mockReset();
  mutateAsync.mockResolvedValue(3);
  state.row = {
    model: 'photo',
    headline: '',
    cover_mode: 'photo',
    cover_publication_id: 'pub-1',
    cover_publication_version: 1,
    cover_photo_id: 'foto-1',
    focus_y: 50,
    cover_valid: true,
    version: 2,
    updated_at: '2026-12-06T12:00:00Z',
    updated_by_name: 'Gestora',
  };
  state.candidates = [candidate(1)];
});

describe('AppearanceCard (B-23)', () => {
  it('reabre com a foto gravada marcada quando a versão da publicação coincide', () => {
    renderCard();
    expect(screen.getByRole('radio', { name: 'Foto 1 de 1 de Luna' })).toBeChecked();
    expect(screen.queryByText(/deixou de estar pública/)).not.toBeInTheDocument();
  });

  it('gravação com outra versão da publicação começa na capa padrão, com aviso', async () => {
    state.candidates = [candidate(2)];
    renderCard();
    expect(screen.getByRole('radio', { name: /Capa padrão/ })).toBeChecked();
    expect(await screen.findByText(/deixou de estar pública/)).toBeInTheDocument();
  });

  it('sem alterações na tela, republicação volta à capa padrão com aviso', async () => {
    const view = renderCard();
    state.candidates = [candidate(2)];
    view.rerender(
      <MemoryRouter>
        <AppearanceCard settings={settings} />
      </MemoryRouter>,
    );
    expect(screen.getByRole('radio', { name: /Capa padrão/ })).toBeChecked();
    expect(await screen.findByText(/deixou de estar pública/)).toBeInTheDocument();
  });

  it('republicação com alterações em andamento exige nova escolha antes de salvar', async () => {
    const view = renderCard();
    // Há uma alteração em andamento quando a lista é relida com a foto numa versão nova da publicação.
    fireEvent.change(screen.getByLabelText(/Frase de abertura/), { target: { value: 'Frase fictícia' } });
    state.candidates = [candidate(2)];
    view.rerender(
      <MemoryRouter>
        <AppearanceCard settings={settings} />
      </MemoryRouter>,
    );
    const radio = screen.getByRole('radio', { name: 'Foto 1 de 1 de Luna' });
    expect(radio).not.toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Salvar modelo e capa' }));
    expect(mutateAsync).not.toHaveBeenCalled();
    expect(screen.getAllByText(/A publicação da foto escolhida mudou/).length).toBeGreaterThan(0);

    fireEvent.click(radio);
    expect(radio).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Salvar modelo e capa' }));
    await screen.findByText('Modelo e capa salvos (2 alterações).');
    expect(mutateAsync).toHaveBeenCalledWith({
      version: 2,
      appearance: expect.objectContaining({ cover_mode: 'photo', cover_publication_version: 2 }),
    });
  });
});
