// B-42: filtros da lista de animais aplicam ao escolher; a busca por nome aplica ao parar de digitar
// (ou com Enter); "Limpar filtros" volta ao início.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AnimalFilters } from './api';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));
const calls: AnimalFilters[] = [];
vi.mock('./api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./api')>()),
  useAnimals: (filters: AnimalFilters) => {
    calls.push(filters);
    return { isPending: false, isError: false, data: { rows: [], total: 0 } };
  },
}));
const { AnimalListPage } = await import('./AnimalListPage');

const last = () => calls.at(-1)!;

beforeEach(() => {
  calls.length = 0;
  vi.useFakeTimers();
  render(
    <MemoryRouter>
      <AnimalListPage />
    </MemoryRouter>,
  );
});
afterEach(() => vi.useRealTimers());

describe('filtros da lista de animais', () => {
  it('não há botão Filtrar; espécie e situação aplicam ao escolher', () => {
    expect(screen.queryByRole('button', { name: 'Filtrar' })).toBeNull();
    fireEvent.change(screen.getByLabelText('Espécie'), { target: { value: 'cat' } });
    expect(last()).toMatchObject({ species: 'cat', page: 0 });
    fireEvent.change(screen.getByLabelText('Situação'), { target: { value: 'adopted' } });
    expect(last()).toMatchObject({ species: 'cat', careStatus: 'adopted' });
  });

  it('a busca espera a pausa na digitação; Enter aplica na hora', () => {
    const box = screen.getByLabelText('Nome ou identificação');
    fireEvent.change(box, { target: { value: 'Lu' } });
    expect(last().search).toBe('');
    act(() => vi.advanceTimersByTime(400));
    expect(last().search).toBe('Lu');
    fireEvent.change(box, { target: { value: 'Luna' } });
    fireEvent.submit(box.closest('form')!);
    expect(last().search).toBe('Luna');
  });

  it('Limpar filtros volta tudo ao início', () => {
    fireEvent.change(screen.getByLabelText('Espécie'), { target: { value: 'dog' } });
    fireEvent.change(screen.getByLabelText('Nome ou identificação'), { target: { value: 'Rex' } });
    fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros' }));
    expect(last()).toMatchObject({ search: '', species: '', careStatus: '', archived: 'active', page: 0 });
    expect(screen.getByLabelText('Nome ou identificação')).toHaveValue('');
  });
});
