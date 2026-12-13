import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { manualFor, MANUAL } from './manual';
import { ManualPage } from './ManualPage';

const state = vi.hoisted(() => ({ role: 'manager' as 'manager' | 'volunteer' }));
vi.mock('@/features/auth/profile', () => ({
  useProfile: () => ({ data: { role: state.role }, isPending: false }),
}));

const renderPage = () =>
  render(
    <MemoryRouter>
      <ManualPage />
    </MemoryRouter>,
  );

describe('Manual de uso (B-43)', () => {
  beforeEach(() => {
    state.role = 'manager';
  });

  it('gestor vê as seções de gestão; voluntário não', () => {
    renderPage();
    expect(screen.getByRole('heading', { level: 1, name: 'Manual de uso' })).toBeInTheDocument();
    for (const title of ['Equipe', 'Auditoria', 'Configurações', 'Relatórios']) {
      expect(screen.getByRole('heading', { level: 2, name: title })).toBeInTheDocument();
    }
  });

  it('voluntário vê só o que usa, com os tópicos próprios do perfil', () => {
    state.role = 'volunteer';
    renderPage();
    for (const title of ['Equipe', 'Auditoria', 'Configurações', 'Relatórios']) {
      expect(screen.queryByRole('heading', { level: 2, name: title })).toBeNull();
    }
    expect(screen.getByText('Acompanhar as suas propostas')).toBeInTheDocument();
    expect(screen.queryByText('Decidir uma pendência')).toBeNull();
    expect(screen.queryByText('Estornar um lançamento')).toBeNull();
    expect(screen.getByText('voluntário', { selector: 'strong' })).toBeInTheDocument();
  });

  it('busca sem acento acha o tópico e o abre; sem resultado, avisa', () => {
    renderPage();
    const search = screen.getByRole('searchbox', { name: 'Buscar no manual' });
    fireEvent.change(search, { target: { value: 'estorno' } });
    const topic = screen.getByText('Estornar um lançamento').closest('details')!;
    expect(topic).toHaveAttribute('open');
    expect(screen.queryByText('Cadastrar um animal')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent(/resultado/);

    fireEvent.change(search, { target: { value: 'zzzz' } });
    expect(screen.getByRole('status')).toHaveTextContent('Nada encontrado. Tente outra palavra.');
  });

  it('tópico aberto mostra passos numerados, imagem com texto alternativo e dica', () => {
    renderPage();
    const topic = screen.getByText('Registrar um lançamento').closest('details')!;
    fireEvent.click(within(topic).getByText('Registrar um lançamento'));
    const img = within(topic).getByRole('img', { name: /R\$ 150,00/ });
    expect(img).toHaveAttribute('src', '/ajuda/financeiro-novo.webp');
    expect(img).toHaveAttribute('loading', 'lazy');
    expect(within(topic).getAllByRole('listitem').length).toBeGreaterThan(3);
    expect(within(topic).getAllByText('Dica:').length).toBeGreaterThan(0);
  });

  it('usa as cores fixas do produto, e não as da instituição', () => {
    const { container } = renderPage();
    expect(container.firstElementChild).toHaveClass('product-brand');
  });

  it('identificadores de tópico únicos (servem de link direto)', () => {
    const ids = MANUAL.flatMap((s) => [s.id, ...s.topics.map((t) => t.id)]);
    expect(new Set(ids).size).toBe(ids.length);
    expect(manualFor('volunteer').every((s) => s.topics.length > 0)).toBe(true);
  });
});
