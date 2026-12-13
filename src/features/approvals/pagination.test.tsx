// A-10 (LT-18): paginação das listas. `useClampPage` volta uma página quando a atual fica vazia
// depois de uma atualização; `Pager` mostra a posição, permite escolher a página (B-42) e limita a
// navegação às páginas existentes.
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({ supabase: { rpc: vi.fn() } }));
const { useClampPage, PAGE_SIZE } = await import('./api');
const { Pager } = await import('./ApprovalsPage');

type Result = { data?: { rows: unknown[] }; isPlaceholderData: boolean };

function useHarness(initialPage: number, initial: Result) {
  const [page, setPage] = useState(initialPage);
  const [result, setResult] = useState(initial);
  useClampPage(page, setPage, result);
  return { page, setResult };
}

describe('useClampPage', () => {
  it('volta para a página anterior quando a atual fica vazia', () => {
    const { result } = renderHook(() => useHarness(2, { data: { rows: [1] }, isPlaceholderData: false }));
    expect(result.current.page).toBe(2);
    act(() => result.current.setResult({ data: { rows: [] }, isPlaceholderData: false }));
    // Volta uma página por vez até encontrar itens; com a lista ainda vazia, chega à primeira.
    expect(result.current.page).toBe(0);
  });

  it('não muda de página com dados provisórios (troca de página em andamento) nem sem dados', () => {
    const { result } = renderHook(() => useHarness(1, { data: { rows: [] }, isPlaceholderData: true }));
    expect(result.current.page).toBe(1);
    act(() => result.current.setResult({ data: undefined, isPlaceholderData: false }));
    expect(result.current.page).toBe(1);
  });

  it('não sai da primeira página quando a lista está vazia', () => {
    const { result } = renderHook(() => useHarness(0, { data: { rows: [] }, isPlaceholderData: false }));
    expect(result.current.page).toBe(0);
  });

  it('mantém a página quando ainda há itens', () => {
    const { result } = renderHook(() => useHarness(3, { data: { rows: [1, 2] }, isPlaceholderData: false }));
    expect(result.current.page).toBe(3);
  });
});

describe('Pager', () => {
  const position = () => screen.getByRole('combobox', { name: 'Página' });

  it('não aparece com uma única página', () => {
    const { container } = render(<Pager page={0} total={PAGE_SIZE} onChange={() => {}} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('mostra a posição e limita Primeira, Anterior, Próxima e Última às páginas existentes', () => {
    const onChange = vi.fn();
    const { rerender } = render(<Pager page={0} total={PAGE_SIZE * 2 + 1} onChange={onChange} />);
    expect(position()).toHaveValue('0');
    expect(screen.getByText('de 3')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Primeira' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Anterior' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Próxima' }));
    expect(onChange).toHaveBeenLastCalledWith(1);
    fireEvent.click(screen.getByRole('button', { name: 'Última' }));
    expect(onChange).toHaveBeenLastCalledWith(2);

    onChange.mockClear();
    rerender(<Pager page={2} total={PAGE_SIZE * 2 + 1} onChange={onChange} />);
    expect(position()).toHaveValue('2');
    expect(screen.getByRole('button', { name: 'Próxima' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Última' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Anterior' }));
    expect(onChange).toHaveBeenLastCalledWith(1);
    fireEvent.click(screen.getByRole('button', { name: 'Primeira' }));
    expect(onChange).toHaveBeenLastCalledWith(0);
  });

  it('B-42: escolhe a página diretamente', () => {
    const onChange = vi.fn();
    render(<Pager page={0} total={PAGE_SIZE * 250 + 1} onChange={onChange} />);
    expect(screen.getByText('de 251')).toBeInTheDocument();
    expect(position().querySelectorAll('option')).toHaveLength(251);
    fireEvent.change(position(), { target: { value: '199' } });
    expect(onChange).toHaveBeenCalledWith(199);
  });

  it('usa o tamanho de página informado (financeiro)', () => {
    render(<Pager page={0} total={41} pageSize={20} onChange={() => {}} />);
    expect(screen.getByText('de 3')).toBeInTheDocument();
  });
});
