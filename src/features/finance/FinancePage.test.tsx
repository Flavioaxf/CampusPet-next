import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { institutionToday } from '@/features/animals/labels';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));

const state = { role: 'manager' as 'manager' | 'volunteer', entriesPlaceholder: false };
vi.mock('@/features/auth/profile', () => ({ useProfile: () => ({ data: { role: state.role } }) }));
vi.mock('@/features/approvals/api', () => ({ useClampPage: () => undefined, useIntentKey: () => ({}) }));
vi.mock('@/features/approvals/ApprovalsPage', () => ({ Pager: () => null }));

const summaryCalls: Array<{ from: string; to: string }> = [];
const entryCalls: Array<{ filters: { from?: string; to?: string; kind?: string }; enabled: boolean }> = [];
const ROW = {
  id: 'e1',
  kind: 'expense',
  category_name: 'Veterinário',
  description: 'Consulta (fictícia)',
  amount: '80.00',
  effective_on: '2026-12-02',
  reversal_id: null,
  attachment_count: 0,
  from_approval: false,
  confirmed_by_name: 'Gestora Fictícia',
  confirmed_at: '2026-12-02T10:00:00Z',
};
vi.mock('./api', () => ({
  FINANCE_PAGE_SIZE: 20,
  useSummary: (from: string, to: string) => {
    summaryCalls.push({ from, to });
    return {
      isPending: false,
      isError: false,
      data: {
        income: '150.00',
        expenses: '80.00',
        result: '70.00',
        balance_until_to: '-12.50',
        material_in_period: 1,
        material_active_until_to: 1,
        material_estimated_active: '300.00',
        pending_entries: 2,
      },
    };
  },
  useEntries: (filters: { from?: string; to?: string; kind?: string }, enabled = true) => {
    entryCalls.push({ filters, enabled });
    return {
      isPending: false,
      isError: false,
      data: { rows: [ROW], total: 1 },
      isPlaceholderData: state.entriesPlaceholder,
    };
  },
  useCategories: () => ({ isPending: false, isError: false, data: [] }),
  useCreateCategory: () => ({ mutate: vi.fn(), isPending: false }),
  useUpdateCategory: () => ({ mutate: vi.fn(), isPending: false }),
  useReverseEntry: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

const { FinancePage } = await import('./FinancePage');

beforeEach(() => {
  state.role = 'manager';
  state.entriesPlaceholder = false;
  summaryCalls.length = 0;
  entryCalls.length = 0;
});

function renderPage() {
  return render(
    <MemoryRouter>
      <FinancePage />
    </MemoryRouter>,
  );
}

const totals = () => screen.getByRole('region', { name: /^Totais de/ });
const metric = (label: string) => within(totals()).getByText(label, { exact: true }).parentElement!;

describe('Financeiro: totais acima dos lançamentos da gestora', () => {
  it('mostra os quatro totais do banco para o período explícito, acima da lista', () => {
    renderPage();
    const today = institutionToday();
    const first = `${today.slice(0, 7)}-01`;
    expect(screen.getByLabelText(/Início do período/)).toHaveValue(first);
    expect(screen.getByLabelText(/Fim do período/)).toHaveValue(today);
    expect(summaryCalls.at(-1)).toEqual({ from: first, to: today });
    expect(entryCalls.at(-1)).toMatchObject({ filters: { from: first, to: today }, enabled: true });

    expect(metric('Entradas')).toHaveTextContent('R$ 150,00');
    expect(metric('Despesas líquidas')).toHaveTextContent('R$ 80,00');
    expect(metric('Resultado do período')).toHaveTextContent('R$ 70,00');
    const [y, m, d] = today.split('-');
    expect(metric(`Saldo das movimentações até ${d}/${m}/${y}`)).toHaveTextContent('-R$ 12,50');
    // B-42: a regra dos totais fica recolhida em "Como funciona?".
    expect(screen.queryByText(/doações materiais não entram no saldo/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Como funciona?' }));
    expect(screen.getByText(/doações materiais não entram no saldo/)).toBeInTheDocument();

    // Os totais vêm antes da lista de lançamentos.
    const list = screen.getByRole('list', { name: 'Lançamentos' });
    expect(totals().compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('o filtro Tipo muda só a lista; os totais continuam do período inteiro', () => {
    renderPage();
    // B-42: o filtro fica no cabeçalho da lista, depois dos totais.
    const heading = screen.getByRole('heading', { name: 'Lançamentos do período' });
    expect(heading.parentElement).toContainElement(screen.getByLabelText(/^Tipo/));
    const before = summaryCalls.at(-1);
    fireEvent.change(screen.getByLabelText(/^Tipo/), { target: { value: 'expense' } });
    expect(entryCalls.at(-1)!.filters.kind).toBe('expense');
    expect(summaryCalls.at(-1)).toEqual(before);
  });

  it('mudar o período atualiza lista e totais; período inválido não consulta nenhum dos dois', () => {
    renderPage();
    fireEvent.change(screen.getByLabelText(/Início do período/), { target: { value: '2026-11-01' } });
    fireEvent.change(screen.getByLabelText(/Fim do período/), { target: { value: '2026-11-30' } });
    expect(summaryCalls.at(-1)).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(entryCalls.at(-1)!.filters).toMatchObject({ from: '2026-11-01', to: '2026-11-30' });
    expect(screen.getByRole('heading', { name: 'Totais de 01/11/2026 a 30/11/2026' })).toBeInTheDocument();

    const calls = summaryCalls.length;
    fireEvent.change(screen.getByLabelText(/Fim do período/), { target: { value: '2026-10-31' } });
    expect(screen.getByText('O fim não pode ser anterior ao início.')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /^Totais de/ })).toBeNull();
    expect(summaryCalls.length).toBe(calls);
    expect(entryCalls.at(-1)!.enabled).toBe(false);
    expect(screen.queryByRole('list', { name: 'Lançamentos' })).toBeNull();

    fireEvent.change(screen.getByLabelText(/Fim do período/), { target: { value: '' } });
    expect(screen.getByText('Informe o fim do período.')).toBeInTheDocument();
    expect(summaryCalls.length).toBe(calls);
  });

  it('atalhos: Todo o histórico (início vazio, datas visíveis) e volta ao Mês atual; Tipo segue só na lista', () => {
    renderPage();
    const today = institutionToday();
    const [y, m, d] = today.split('-');
    const month = screen.getByRole('button', { name: 'Mês atual' });
    const all = screen.getByRole('button', { name: 'Todo o histórico' });
    expect(month).toHaveAttribute('aria-pressed', 'true');
    expect(all).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(all);
    expect(screen.getByLabelText(/Início do período/)).toHaveValue('');
    expect(screen.getByLabelText(/Fim do período/)).toHaveValue(today);
    expect(screen.getByText('Sem data inicial: desde o primeiro registro.')).toBeInTheDocument();
    expect(all).toHaveAttribute('aria-pressed', 'true');
    expect(month).toHaveAttribute('aria-pressed', 'false');
    // Lista sem data inicial; resumo desde a menor data possível até hoje.
    expect(entryCalls.at(-1)).toMatchObject({ filters: { from: '', to: today }, enabled: true });
    expect(summaryCalls.at(-1)).toEqual({ from: '0001-01-01', to: today });
    expect(screen.getByRole('heading', { name: `Totais de todo o histórico até ${d}/${m}/${y}` })).toBeInTheDocument();

    const before = summaryCalls.at(-1);
    fireEvent.change(screen.getByLabelText(/^Tipo/), { target: { value: 'monetary_donation' } });
    expect(entryCalls.at(-1)!.filters).toMatchObject({ from: '', kind: 'monetary_donation' });
    expect(summaryCalls.at(-1)).toEqual(before);

    fireEvent.click(month);
    expect(screen.getByLabelText(/Início do período/)).toHaveValue(`${y}-${m}-01`);
    expect(summaryCalls.at(-1)).toEqual({ from: `${y}-${m}-01`, to: today });
    expect(entryCalls.at(-1)!.filters.kind).toBe('monetary_donation');
  });

  it('enquanto a lista do novo filtro carrega, as linhas anteriores ficam sem ações', () => {
    const { rerender } = renderPage();
    const list = screen.getByRole('list', { name: 'Lançamentos' });
    expect(within(list).getByRole('button', { name: 'Estornar' })).toBeEnabled();
    state.entriesPlaceholder = true;
    rerender(
      <MemoryRouter>
        <FinancePage />
      </MemoryRouter>,
    );
    expect(screen.getByRole('status')).toHaveTextContent('Atualizando a lista para o período e o tipo escolhidos…');
    expect(screen.getByRole('list', { name: 'Lançamentos' })).toHaveAttribute('aria-busy', 'true');
    expect(
      within(screen.getByRole('list', { name: 'Lançamentos' })).getByRole('button', { name: 'Estornar' }),
    ).toBeDisabled();
  });

  it('voluntário: sem totais nem consulta de resumo; datas continuam opcionais', () => {
    state.role = 'volunteer';
    renderPage();
    expect(screen.queryByRole('region', { name: /^Totais de/ })).toBeNull();
    expect(summaryCalls).toEqual([]);
    expect(screen.getByLabelText('De')).toHaveValue('');
    expect(screen.getByLabelText('Até')).toHaveValue('');
    expect(entryCalls.at(-1)).toMatchObject({ filters: { from: '', to: '' }, enabled: true });
    expect(screen.queryByText('Filtra só a lista abaixo; os totais incluem todos os tipos.')).toBeNull();
    expect(screen.queryByRole('tab', { name: 'Resumo' })).toBeNull();
  });
});
