// B-42: ações do pedido de interesse em lugares fixos. A principal e "Rejeitar pedido" ficam
// visíveis; as demais ficam no menu "Mais".
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import type { AdoptionRequestRow } from './api';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));
const { RequestActions } = await import('./AdoptionsPage');

const row = (status: string) =>
  ({ id: 'p1', animal_id: 'a1', status, contact_name: 'Ana Fictícia', version: 1 }) as unknown as AdoptionRequestRow;

function renderActions(status: string, isManager = true, onTransition = vi.fn()) {
  render(
    <MemoryRouter>
      <RequestActions row={row(status)} isManager={isManager} onTransition={onTransition} />
    </MemoryRouter>,
  );
  return onTransition;
}

const visible = () => screen.getAllByRole('button').map((b) => b.getAttribute('aria-label') ?? b.textContent);

describe('ações do pedido de interesse', () => {
  it('recebido: Iniciar análise e Rejeitar à vista; Encerrar sem adoção no menu Mais', () => {
    const onTransition = renderActions('received');
    expect(visible()).toEqual(['Iniciar análise', 'Rejeitar pedido', 'Mais ações do pedido de Ana Fictícia']);
    fireEvent.click(screen.getByRole('button', { name: /Mais ações/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Encerrar sem adoção' }));
    expect(onTransition).toHaveBeenCalledWith('closed');
  });

  it('em análise: Aprovar pedido é a ação principal', () => {
    renderActions('in_review');
    expect(visible()[0]).toBe('Aprovar pedido');
    expect(visible()[1]).toBe('Rejeitar pedido');
  });

  it('aprovado (gestor): registrar a adoção à vista; voltar à análise e encerrar no menu', () => {
    renderActions('approved');
    expect(screen.getByRole('link', { name: 'Registrar adoção com esta pessoa' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Mais ações/ }));
    expect(screen.getByRole('button', { name: 'Voltar à análise' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Encerrar sem adoção' })).toBeInTheDocument();
  });

  it('encerrado (gestor): só Reabrir pedido, sem menu', () => {
    renderActions('closed');
    expect(visible()).toEqual(['Reabrir pedido']);
  });

  it('encerrado (voluntário): nenhuma ação', () => {
    const { container } = render(
      <MemoryRouter>
        <RequestActions row={row('closed')} isManager={false} onTransition={() => {}} />
      </MemoryRouter>,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
