// B-42: componentes de posição fixa (cabeçalho, cartão, grade de rótulo e valor), abas numa linha e
// menu "Mais".
import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { DetailList, ItemHeader, PageHeader } from './layout';
import { MoreActions } from './more-actions';
import { ScrollTabs } from './tabs';

describe('PageHeader e ItemHeader', () => {
  it('título e ação ficam em colunas próprias; a descrição vem depois', () => {
    render(<PageHeader title="Financeiro" description="Texto" actions={<button type="button">Novo</button>} />);
    const heading = screen.getByRole('heading', { level: 1, name: 'Financeiro' });
    const grid = heading.parentElement!;
    expect(grid.className).toContain('grid-cols-[minmax(0,1fr)_auto]');
    expect(grid.className).not.toContain('flex-wrap');
    expect([...grid.children].map((c) => c.textContent)).toEqual(['Financeiro', 'Novo', 'Texto']);
  });

  it('o canto direito do cartão tem coluna própria, mesmo sem conteúdo', () => {
    const { container, rerender } = render(<ItemHeader title="Título longo" aside={<span>R$ 10,00</span>} />);
    const grid = container.firstElementChild!;
    expect(grid.children).toHaveLength(2);
    expect(grid.children[1]).toHaveTextContent('R$ 10,00');
    rerender(<ItemHeader title="Sem valor" />);
    expect(container.firstElementChild!.children).toHaveLength(2);
  });
});

describe('DetailList', () => {
  it('mostra rótulo e valor na ordem dada e ignora itens vazios', () => {
    render(
      <DetailList
        items={[
          { label: 'Data', value: '12/12/2026' },
          false,
          null,
          '',
          { label: 'Autor', value: 'Gestora' },
          { label: 'Autor', value: 'repetido não quebra a lista' },
        ]}
      />,
    );
    const terms = screen.getAllByRole('term').map((t) => t.textContent);
    const values = screen.getAllByRole('definition').map((d) => d.textContent);
    expect(terms).toEqual(['Data', 'Autor', 'Autor']);
    expect(values).toEqual(['12/12/2026', 'Gestora', 'repetido não quebra a lista']);
  });

  it('sem itens, não desenha nada', () => {
    const { container } = render(<DetailList items={[false, null]} />);
    expect(container).toBeEmptyDOMElement();
  });
});

function TabsHarness() {
  const [active, setActive] = useState<'a' | 'b' | 'c'>('a');
  return (
    <ScrollTabs
      label="Seções"
      idPrefix="t"
      panelPrefix="p"
      tabs={[
        { id: 'a', label: 'Dados' },
        { id: 'b', label: 'Saúde' },
        { id: 'c', label: 'Custos' },
      ]}
      active={active}
      onChange={setActive}
    />
  );
}

describe('ScrollTabs', () => {
  it('fica numa linha só, que desliza em vez de quebrar', () => {
    render(<TabsHarness />);
    const list = screen.getByRole('tablist', { name: 'Seções' });
    expect(list.className).toContain('overflow-x-auto');
    expect(list.className).not.toContain('flex-wrap');
  });

  it('setas, Home e End movem a seleção e o foco; só a aba ativa entra na tabulação', () => {
    render(<TabsHarness />);
    const tab = (name: string) => screen.getByRole('tab', { name });
    expect(tab('Dados')).toHaveAttribute('aria-selected', 'true');
    expect(tab('Dados')).toHaveAttribute('aria-controls', 'p-a');
    expect(tab('Saúde')).toHaveAttribute('tabindex', '-1');
    tab('Dados').focus();
    fireEvent.keyDown(tab('Dados'), { key: 'ArrowRight' });
    expect(tab('Saúde')).toHaveAttribute('aria-selected', 'true');
    expect(tab('Saúde')).toHaveFocus();
    fireEvent.keyDown(tab('Saúde'), { key: 'End' });
    expect(tab('Custos')).toHaveFocus();
    fireEvent.keyDown(tab('Custos'), { key: 'ArrowRight' });
    expect(tab('Dados')).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(tab('Dados'), { key: 'ArrowLeft' });
    expect(tab('Custos')).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(tab('Custos'), { key: 'Home' });
    expect(tab('Dados')).toHaveFocus();
    fireEvent.click(tab('Saúde'));
    expect(tab('Saúde')).toHaveAttribute('tabindex', '0');
  });
});

describe('MoreActions', () => {
  it('mostra e esconde as ações secundárias; escolher uma fecha a lista', () => {
    const encerrar = vi.fn();
    render(
      <MoreActions
        accessibleLabel="Mais ações do pedido de Ana"
        actions={[{ key: 'closed', label: 'Encerrar sem adoção', onSelect: encerrar }]}
      />,
    );
    const toggle = screen.getByRole('button', { name: 'Mais ações do pedido de Ana' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: 'Encerrar sem adoção' })).toBeNull();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Encerrar sem adoção' }));
    expect(encerrar).toHaveBeenCalledTimes(1);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  it('Esc fecha e devolve o foco ao botão; toque fora também fecha', () => {
    render(
      <div>
        <p>fora</p>
        <MoreActions actions={[{ key: 'x', label: 'Voltar à análise', onSelect: () => {} }]} />
      </div>,
    );
    const toggle = screen.getByRole('button', { name: /Mais/ });
    fireEvent.click(toggle);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveFocus();
    fireEvent.click(toggle);
    fireEvent.pointerDown(screen.getByText('fora'));
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  it('sem ações, não aparece', () => {
    const { container } = render(<MoreActions actions={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
