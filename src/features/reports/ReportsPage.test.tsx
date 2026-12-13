import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ReportsPage } from './ReportsPage';

const state = vi.hoisted(() => ({
  empty: false,
  fetching: false,
  paused: false,
  calls: [] as Array<[string, unknown[]]>,
}));
const downloads = vi.hoisted(() => [] as Array<{ filename: string; content: string }>);

vi.mock('./csv', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./csv')>()),
  downloadCsv: (filename: string, content: string) => downloads.push({ filename, content }),
}));

const ok = <T,>(data: T) => ({
  data,
  isPending: false,
  isFetching: state.fetching,
  fetchStatus: state.paused ? 'paused' : state.fetching ? 'fetching' : 'idle',
  isError: false,
  error: null,
  refetch: vi.fn(),
});

vi.mock('./api', () => ({
  useFinanceReport: (...args: unknown[]) => {
    state.calls.push(['finance', args]);
    return ok(
      state.empty
        ? []
        : [
            {
              // B-34: doação em dinheiro sem categoria, numa linha só.
              kind: 'monetary_donation',
              category_id: null,
              category_name: null,
              entries: 1,
              gross: '150.00',
              reversed: '0.00',
              net: '150.00',
            },
            {
              kind: 'expense',
              category_id: 'c2',
              category_name: 'Ração',
              entries: 1,
              gross: '40.00',
              reversed: '0.00',
              net: '40.00',
            },
            {
              kind: 'expense',
              category_id: 'c3',
              category_name: '=Veterinário',
              entries: 1,
              gross: '80.00',
              reversed: '30.00',
              net: '50.00',
            },
          ],
    );
  },
  useAnimalExpensesReport: (...args: unknown[]) => {
    state.calls.push(['animal-expenses', args]);
    return ok([
      {
        animal_id: 'a2',
        animal_name: 'Dois',
        species: 'cat',
        entries: 1,
        gross: '80.00',
        reversed: '0.00',
        net: '80.00',
      },
      {
        animal_id: 'a1',
        animal_name: 'Um',
        species: 'dog',
        entries: 0,
        gross: '0.00',
        reversed: '30.00',
        net: '-30.00',
      },
      { animal_id: null, animal_name: null, species: null, entries: 1, gross: '40.00', reversed: '0.00', net: '40.00' },
    ]);
  },
  useAdoptionsReport: (...args: unknown[]) => {
    state.calls.push(['adoptions', args]);
    return ok([
      {
        adoption_id: 'd1',
        effective_on: '2026-11-20',
        animal_id: 'a4',
        animal_name: 'Quatro',
        species: 'cat',
        status: 'returned',
        closed_on: '2026-12-01',
        origin: 'direct',
      },
    ]);
  },
  useAnimalsReport: (...args: unknown[]) => {
    state.calls.push(['animals', args]);
    return ok([
      { species: 'dog', in_care: 5, available: 3, adopted: 2, deceased: 1, archived: 0, total: 8 },
      { species: 'cat', in_care: 4, available: 1, adopted: 0, deceased: 0, archived: 0, total: 4 },
    ]);
  },
  useMaterialsReport: (...args: unknown[]) => {
    state.calls.push(['materials', args]);
    return ok([
      {
        entry_id: 'm1',
        effective_on: '2026-12-06',
        category_name: 'Itens',
        description: '=HIPERLINK("x";"y")',
        quantity: '10.5',
        unit: 'kg',
        estimated_value: '120.00',
        reversed_on: null,
      },
      {
        entry_id: 'm2',
        effective_on: '2026-12-07',
        category_name: 'Itens',
        description: 'Cobertores',
        quantity: '3',
        unit: 'un',
        estimated_value: null,
        reversed_on: '2026-12-08',
      },
    ]);
  },
}));

beforeEach(() => {
  state.empty = false;
  state.fetching = false;
  state.paused = false;
  state.calls.length = 0;
  downloads.length = 0;
});

function renderPage(search = '') {
  return render(
    <MemoryRouter initialEntries={[`/app/relatorios${search}`]}>
      <ReportsPage />
    </MemoryRouter>,
  );
}

class FakeResizeObserver {
  observe() {}
  disconnect() {}
}

/** Espaço de 360 px e tabela de 700 px: não cabe. (No jsdom as larguras são 0 por padrão.) */
function narrowScreen() {
  vi.stubGlobal('ResizeObserver', FakeResizeObserver);
  Object.defineProperty(HTMLTableElement.prototype, 'scrollWidth', { configurable: true, get: () => 700 });
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 360 });
}
function restoreScreen() {
  vi.unstubAllGlobals();
  delete (HTMLTableElement.prototype as { scrollWidth?: number }).scrollWidth;
  delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth;
}

const exportButton = () => screen.getByRole('button', { name: 'Exportar CSV' });
const lines = (csv: string) => csv.slice(1).trimEnd().split('\r\n');

describe('Relatórios', () => {
  it('receitas e despesas: totais exatos e CSV com as mesmas linhas da tela', () => {
    renderPage();
    const table = screen.getByRole('table');
    expect(within(table).getByText('Total de entradas').closest('tr')).toHaveTextContent(/R\$\s150,00/);
    expect(within(table).getByText('Total de saídas').closest('tr')).toHaveTextContent(/R\$\s90,00/);
    expect(within(table).getByText('Resultado do período').closest('tr')).toHaveTextContent(/R\$\s60,00/);

    fireEvent.click(exportButton());
    expect(downloads).toHaveLength(1);
    const csv = downloads[0]!;
    expect(csv.filename).toMatch(/^relatorio-receitas-despesas-\d{4}-\d{2}-01-a-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(lines(csv.content)).toEqual([
      'Tipo;Categoria;Lançamentos;Lançado;Estornado;Líquido',
      'Entrada;Doações em dinheiro;1;150,00;0,00;150,00',
      'Saída;Ração;1;40,00;0,00;40,00',
      "Saída;'=Veterinário;1;80,00;30,00;50,00",
      'Total de entradas;;;;;150,00',
      'Total de saídas;;;;;90,00',
      'Resultado do período;;;;;60,00',
    ]);
  });

  it('sem registros: mensagem clara, total zero e exportação desabilitada', () => {
    state.empty = true;
    renderPage();
    expect(screen.getByText(/Nenhuma entrada ou saída confirmada neste período/)).toBeInTheDocument();
    expect(screen.getByText(/R\$ 0,00/)).toBeInTheDocument();
    expect(exportButton()).toBeDisabled();
  });

  it('tabela que não cabe vira cartões com os valores visíveis e totais em linha; CSV igual', () => {
    narrowScreen();
    try {
      renderPage();
      expect(screen.queryByRole('table')).toBeNull();
      const cards = within(screen.getByRole('list', { name: 'Receitas e despesas por categoria' })).getAllByRole(
        'listitem',
      );
      expect(cards).toHaveLength(3);
      // Título do cartão é a categoria; os valores ficam com rótulo, sem rolagem lateral.
      expect(cards[2]).toHaveTextContent('=Veterinário');
      expect(cards[2]).toHaveTextContent(/TipoSaída/);
      expect(cards[2]).toHaveTextContent(/LíquidoR\$\s50,00/);
      const totals = screen.getByRole('region', { name: 'Totais — Receitas e despesas por categoria' });
      expect(totals).toHaveTextContent(/Total de saídasR\$\s90,00/);
      expect(totals).toHaveTextContent(/Resultado do períodoR\$\s60,00/);

      fireEvent.click(exportButton());
      expect(lines(downloads[0]!.content)).toContain("Saída;'=Veterinário;1;80,00;30,00;50,00");
      expect(lines(downloads[0]!.content).at(-1)).toBe('Resultado do período;;;;;60,00');
    } finally {
      restoreScreen();
    }
  });

  it('cartões: despesas por animal com link no título e total com todos os valores', () => {
    narrowScreen();
    try {
      renderPage('?relatorio=despesas-animal');
      expect(screen.getByRole('link', { name: 'Um' })).toHaveAttribute('href', '/app/animais/a1');
      const totals = screen.getByRole('region', { name: 'Totais — Despesas por animal' });
      expect(totals).toHaveTextContent(/Lançamentos2/);
      expect(totals).toHaveTextContent(/LíquidoR\$\s90,00/);
    } finally {
      restoreScreen();
    }
  });

  it('tabela que cabe continua como tabela', () => {
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    try {
      renderPage();
      expect(screen.getByRole('table')).toBeInTheDocument();
      expect(screen.queryByRole('list')).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('enquanto a consulta é refeita, o CSV fica bloqueado', () => {
    state.fetching = true;
    renderPage();
    expect(exportButton()).toBeDisabled();
  });

  it('sem conexão com dados anteriores: aviso, sem tabela e sem CSV', () => {
    // Atualização pausada pela falta de rede: o dado antigo ainda existe, mas isFetching é falso.
    state.paused = true;
    renderPage();
    expect(screen.getByText(/Sem conexão\. Os relatórios são gerados no servidor/)).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Exportar CSV' })).toBeNull();
  });

  it('período inválido não consulta o banco', () => {
    renderPage();
    const calls = state.calls.length;
    fireEvent.change(screen.getByLabelText(/Fim do período/), { target: { value: '2000-01-01' } });
    expect(screen.getByText('O fim não pode ser anterior ao início.')).toBeInTheDocument();
    expect(state.calls.length).toBe(calls);
    expect(screen.queryByRole('button', { name: 'Exportar CSV' })).toBeNull();
  });

  it('despesas por animal: linha das despesas gerais, link para a ficha e total igual à soma', () => {
    renderPage('?relatorio=despesas-animal');
    expect(screen.getByRole('link', { name: 'Um' })).toHaveAttribute('href', '/app/animais/a1');
    expect(screen.getByText('Despesas gerais (sem animal)')).toBeInTheDocument();
    fireEvent.click(exportButton());
    expect(lines(downloads[0]!.content).at(-1)).toBe('Total;;2;120,00;30,00;90,00');
  });

  it('doações materiais: descrição neutralizada no CSV, mas exibida como foi registrada', () => {
    renderPage('?relatorio=materiais');
    expect(screen.getByText('=HIPERLINK("x";"y")')).toBeInTheDocument();
    expect(screen.getByText('Estornada em 08/12/2026')).toBeInTheDocument();
    fireEvent.click(exportButton());
    expect(lines(downloads[0]!.content)).toEqual([
      'Recebida em;Categoria;Descrição;Quantidade;Unidade;Valor estimado;Situação',
      `06/12/2026;Itens;"'=HIPERLINK(""x"";""y"")";10,5;kg;120,00;Vigente`,
      '07/12/2026;Itens;Cobertores;3;un;;Estornada em 08/12/2026',
    ]);
  });

  it('adoções: situação, encerramento e origem, sem dados de adotantes', () => {
    renderPage('?relatorio=adocoes');
    expect(screen.getByText(/1 adoção efetivada/)).toHaveTextContent('1 encerrada depois');
    fireEvent.click(exportButton());
    expect(lines(downloads[0]!.content)).toEqual([
      'Efetivada em;Animal;Espécie;Situação atual;Encerrada em;Origem',
      '20/11/2026;Quatro;Gato;Devolvida;01/12/2026;Registro direto',
    ]);
  });

  it('animais: filtro de espécie e arquivados vão para a consulta; total por coluna', () => {
    renderPage('?relatorio=animais');
    fireEvent.change(screen.getByLabelText('Espécie'), { target: { value: 'dog' } });
    fireEvent.click(screen.getByLabelText('Incluir arquivados'));
    expect(state.calls.at(-1)).toEqual(['animals', ['dog', true]]);
    fireEvent.click(exportButton());
    expect(lines(downloads[0]!.content)).toEqual([
      'Espécie;Em acompanhamento;Disponíveis para adoção;Adotados;Falecidos;Arquivados;Total',
      'Cão;5;3;2;1;0;8',
      'Gato;4;1;0;0;0;4',
      'Total;9;4;2;1;0;12',
    ]);
  });
});
