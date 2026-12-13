import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Download } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { Alert, Card, Spinner } from '@/components/ui/feedback';
import { Field, Input, Select } from '@/components/ui/form';
import { PageHeader } from '@/components/ui/layout';
import { formatDate, institutionToday, SPECIES, SPECIES_LABEL, type Species } from '@/features/animals/labels';
import { ADOPTION_STATUS_LABEL } from '@/features/approvals/labels';
import { formatBRL } from '@/lib/money';
import { toAppError } from '@/lib/errors';
import { cn } from '@/lib/utils';
import {
  useAdoptionsReport,
  useAnimalExpensesReport,
  useAnimalsReport,
  useFinanceReport,
  useMaterialsReport,
} from './api';
import { date, downloadCsv, money, num, text, toCsv, type CsvCell } from './csv';
import { subtractMoney, sumMoney } from './totals';

// ---- Tipos de relatório ------------------------------------------------------------------------

const REPORTS = {
  financeiro: 'Receitas e despesas por categoria',
  'despesas-animal': 'Despesas por animal',
  adocoes: 'Adoções no período',
  animais: 'Animais por situação e espécie',
  materiais: 'Doações materiais',
} as const;
type ReportType = keyof typeof REPORTS;
const isReport = (v: string | null): v is ReportType => v !== null && v in REPORTS;

const MAX_PERIOD_DAYS = 1830;

function daysBetween(from: string, to: string) {
  return (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;
}

/** Mensagem de período inválido, ou `null` se válido (o banco também valida). */
function periodError(from: string, to: string) {
  if (!from || !to) return 'Informe o início e o fim do período.';
  if (to < from) return 'O fim não pode ser anterior ao início.';
  if (daysBetween(from, to) > MAX_PERIOD_DAYS) return 'Use um período de até cinco anos.';
  return null;
}

// ---- Célula: a mesma informação vai para a tela e para o CSV ---------------------------------------

type Cell = CsvCell & { to?: string; strong?: boolean };

function show(cell: Cell): ReactNode {
  if (cell.value === null || cell.value === undefined || cell.value === '') return '—';
  switch (cell.kind) {
    case 'money':
      return formatBRL(cell.value);
    case 'date':
      return formatDate(cell.value);
    case 'number':
      return String(cell.value);
    case 'text':
      return cell.value;
  }
}

type Column = { label: string; numeric?: boolean };
/** `cardTitle`: coluna que dá título a cada cartão no celular (padrão: a primeira). */
type Table = { columns: Column[]; rows: Cell[][]; footer?: Cell[][]; cardTitle?: number };

const isEmpty = (cell: Cell | undefined) =>
  !cell || cell.value === null || cell.value === undefined || cell.value === '';

function CellContent({ cell }: { cell: Cell }) {
  return cell.to ? (
    <Link to={cell.to} className="font-medium text-brand-700 underline underline-offset-2 hover:text-brand-800">
      {show(cell)}
    </Link>
  ) : (
    show(cell)
  );
}

/**
 * Tabela quando ela cabe no espaço disponível; cartões quando não cabe, para os valores não ficarem
 * fora da vista numa tabela rolada para o lado. A decisão mede a própria tabela (não a largura da
 * tela), então vale para qualquer aparelho, barra lateral aberta ou fonte ampliada. As medições
 * ocorrem antes da pintura (useLayoutEffect), sem piscar a tabela no celular. Sem ResizeObserver
 * (ambiente de teste), fica a tabela.
 */
function ReportView({ caption, table }: { caption: string; table: Table }) {
  const box = useRef<HTMLDivElement>(null);
  // Cartões valem só para os dados em que a tabela não coube; dados novos voltam a ser medidos.
  const [cardsFor, setCardsFor] = useState<Table | null>(null);
  const cards = cardsFor === table;
  // Largura de que a tabela precisou quando não coube.
  const needed = useRef(0);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const check = () => {
      const tableEl = el.querySelector('table');
      if (tableEl) {
        if (tableEl.scrollWidth > el.clientWidth + 1) {
          needed.current = tableEl.scrollWidth;
          setCardsFor(table);
        }
      } else if (el.clientWidth >= needed.current) {
        setCardsFor(null);
      }
    };
    check();
    const observer = new ResizeObserver(check);
    observer.observe(el);
    const tableEl = el.querySelector('table');
    if (tableEl) observer.observe(tableEl);
    return () => observer.disconnect();
  }, [cards, table]);

  return (
    <div ref={box} className="w-full min-w-0">
      {cards ? <ReportCards caption={caption} table={table} /> : <ReportTable caption={caption} table={table} />}
    </div>
  );
}

/** Celular: um cartão por linha, com rótulo acima de cada valor, e os totais num quadro final. */
function ReportCards({ caption, table }: { caption: string; table: Table }) {
  const titleIndex = table.cardTitle ?? 0;
  const footer = table.footer ?? [];
  return (
    <div className="space-y-3">
      <ul aria-label={caption} className="space-y-2">
        {table.rows.map((row, i) => (
          <li key={i} className="rounded-md border border-slate-200 bg-surface p-3">
            <p className="font-semibold [overflow-wrap:anywhere] text-slate-900">
              <CellContent cell={row[titleIndex]!} />
            </p>
            <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
              {row.map((cell, j) =>
                j === titleIndex ? null : (
                  <div key={j} className="min-w-0">
                    <dt className="text-xs text-slate-600">{table.columns[j]?.label}</dt>
                    <dd className="font-medium tabular-nums [overflow-wrap:anywhere] text-slate-900">
                      <CellContent cell={cell} />
                    </dd>
                  </div>
                ),
              )}
            </dl>
          </li>
        ))}
      </ul>
      {footer.length > 0 && (
        <section aria-label={`Totais — ${caption}`} className="rounded-md border border-slate-200 bg-slate-50 p-3">
          {footer.map((row, i) => {
            const values = row.map((cell, j) => ({ cell, j })).filter(({ cell, j }) => j > 0 && !isEmpty(cell));
            // Total de um valor só (ex.: "Total de saídas"): rótulo e valor na mesma linha.
            if (values.length === 1) {
              return (
                <dl key={i} className="flex items-baseline justify-between gap-3 py-1 text-sm">
                  <dt className="font-semibold text-slate-900">{show(row[0]!)}</dt>
                  <dd className="font-semibold tabular-nums whitespace-nowrap text-slate-900">
                    {show(values[0]!.cell)}
                  </dd>
                </dl>
              );
            }
            return (
              <div key={i} className="py-1">
                <p className="font-semibold text-slate-900">{show(row[0]!)}</p>
                <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                  {values.map(({ cell, j }) => (
                    <div key={j} className="min-w-0">
                      <dt className="text-xs text-slate-600">{table.columns[j]?.label}</dt>
                      <dd className="font-semibold tabular-nums text-slate-900">{show(cell)}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            );
          })}
        </section>
      )}
    </div>
  );
}

function ReportTable({ caption, table }: { caption: string; table: Table }) {
  const cellClass = (col: Column | undefined) =>
    cn('px-3 py-2 align-top', col?.numeric ? 'text-right tabular-nums whitespace-nowrap' : 'text-left');
  return (
    <div className="overflow-x-auto rounded-md border border-slate-200 bg-surface">
      <table className="w-full min-w-max border-collapse text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-slate-50 text-slate-700">
          <tr>
            {table.columns.map((col) => (
              <th key={col.label} scope="col" className={cn(cellClass(col), 'font-semibold')}>
                {col.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {table.rows.map((row, i) => (
            <tr key={i}>
              {row.map((cell, j) => (
                <td key={j} className={cellClass(table.columns[j])}>
                  {cell.to ? (
                    <Link
                      to={cell.to}
                      className="font-medium text-brand-700 underline underline-offset-2 hover:text-brand-800"
                    >
                      {show(cell)}
                    </Link>
                  ) : (
                    show(cell)
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {table.footer && table.footer.length > 0 && (
          <tfoot className="border-t-2 border-slate-200 bg-slate-50 font-semibold">
            {table.footer.map((row, i) => (
              <tr key={i}>
                {row.map((cell, j) => (
                  <td key={j} className={cellClass(table.columns[j])}>
                    {show(cell)}
                  </td>
                ))}
              </tr>
            ))}
          </tfoot>
        )}
      </table>
    </div>
  );
}

/** Estados de carregamento, erro e vazio, resumo, tabela e exportação do mesmo resultado. */
function Result({
  title,
  query,
  table,
  summary,
  notes,
  filename,
  empty,
}: {
  title: string;
  query: {
    isPending: boolean;
    isFetching: boolean;
    isError: boolean;
    error: unknown;
    fetchStatus: 'fetching' | 'paused' | 'idle';
    refetch: () => unknown;
  };
  table: Table | null;
  summary?: ReactNode;
  notes?: ReactNode;
  filename: string;
  empty: string;
}) {
  if (query.isError) {
    return (
      <Alert tone="error">
        {toAppError(query.error).message}{' '}
        <button type="button" className="font-medium underline underline-offset-2" onClick={() => void query.refetch()}>
          Tentar novamente
        </button>
      </Alert>
    );
  }
  // Sem conexão a consulta fica pausada (isFetching falso). Relatório é network-only (05 §8): não
  // mostra nem exporta resultado anterior; só volta quando chegar uma resposta nova do banco.
  if (query.fetchStatus === 'paused') {
    return (
      <Alert tone="error">
        Sem conexão. Os relatórios são gerados no servidor; ao reconectar, a consulta é refeita automaticamente.
      </Alert>
    );
  }
  if (query.isPending || !table) return <Spinner label="Gerando relatório…" />;
  const hasRows = table.rows.length > 0;
  return (
    <section aria-labelledby="report-result-title" className="space-y-3">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <div className="min-w-0">
          <h2 id="report-result-title" className="text-lg font-semibold break-words">
            {title}
          </h2>
          {summary && <div className="text-sm text-slate-700">{summary}</div>}
        </div>
        <Button
          variant="outline"
          disabled={!hasRows || query.isFetching}
          onClick={() =>
            downloadCsv(
              filename,
              toCsv(
                table.columns.map((c) => c.label),
                [...table.rows, ...(table.footer ?? [])],
              ),
            )
          }
        >
          <Download className="size-4" aria-hidden="true" />
          Exportar CSV
        </Button>
      </div>
      {hasRows ? (
        <ReportView caption={title} table={table} />
      ) : (
        <Card className="text-sm text-slate-700" role="status">
          {empty}
        </Card>
      )}
      {notes && <p className="text-xs text-slate-600">{notes}</p>}
    </section>
  );
}

// ---- Página ------------------------------------------------------------------------------------------

function monthStart(today: string) {
  return `${today.slice(0, 7)}-01`;
}

const speciesLabel = (s: string | null | undefined) => (s ? (SPECIES_LABEL[s as Species] ?? s) : null);

/** Relatórios internos do gestor (RF-15). Rota protegida por perfil; o banco também recusa. */
export function ReportsPage() {
  const [params, setParams] = useSearchParams();
  const requested = params.get('relatorio');
  const type: ReportType = isReport(requested) ? requested : 'financeiro';
  const today = institutionToday();
  const [from, setFrom] = useState(() => monthStart(today));
  const [to, setTo] = useState(today);
  const [species, setSpecies] = useState<string>('');
  const [status, setStatus] = useState<string>('');
  const [kind, setKind] = useState<string>('');
  const [includeArchived, setIncludeArchived] = useState(false);
  const usesPeriod = type !== 'animais';
  const invalid = usesPeriod ? periodError(from, to) : null;
  const sp = species || null;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Relatórios"
        help={
          <p>
            Os relatórios mostram só registros efetivados; pendências não entram. O CSV exportado usa os mesmos filtros
            da tela.
          </p>
        }
      />

      <Card className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2">
            <Field label="Relatório">
              {(p) => (
                <Select
                  {...p}
                  value={type}
                  onChange={(e) => setParams({ relatorio: e.target.value }, { replace: true })}
                >
                  {Object.entries(REPORTS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </div>
          {usesPeriod && (
            <>
              <Field label="Início do período" required>
                {(p) => (
                  <Input
                    {...p}
                    type="date"
                    value={from}
                    max={to || undefined}
                    onChange={(e) => setFrom(e.target.value)}
                  />
                )}
              </Field>
              <Field label="Fim do período" required error={invalid ?? undefined}>
                {(p) => <Input {...p} type="date" value={to} onChange={(e) => setTo(e.target.value)} />}
              </Field>
            </>
          )}
          {type !== 'financeiro' && type !== 'materiais' && (
            <Field label="Espécie">
              {(p) => (
                <Select {...p} value={species} onChange={(e) => setSpecies(e.target.value)}>
                  <option value="">Todas</option>
                  {SPECIES.map((s) => (
                    <option key={s} value={s}>
                      {SPECIES_LABEL[s]}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          )}
          {type === 'adocoes' && (
            <Field label="Situação da adoção">
              {(p) => (
                <Select {...p} value={status} onChange={(e) => setStatus(e.target.value)}>
                  <option value="">Todas</option>
                  {Object.entries(ADOPTION_STATUS_LABEL).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          )}
          {type === 'financeiro' && (
            <Field label="Tipo">
              {(p) => (
                <Select {...p} value={kind} onChange={(e) => setKind(e.target.value)}>
                  <option value="">Entradas e saídas</option>
                  <option value="monetary_donation">Só entradas</option>
                  <option value="expense">Só saídas</option>
                </Select>
              )}
            </Field>
          )}
          {type === 'animais' && (
            <label className="flex min-h-11 items-center gap-3 self-end text-sm font-medium text-slate-800">
              <input
                type="checkbox"
                className="size-6 accent-brand-700"
                checked={includeArchived}
                onChange={(e) => setIncludeArchived(e.target.checked)}
              />
              Incluir arquivados
            </label>
          )}
        </div>
      </Card>

      {invalid ? null : type === 'financeiro' ? (
        <FinanceReport from={from} to={to} kind={kind || null} />
      ) : type === 'despesas-animal' ? (
        <AnimalExpensesReport from={from} to={to} species={sp} />
      ) : type === 'adocoes' ? (
        <AdoptionsReport from={from} to={to} species={sp} status={status || null} />
      ) : type === 'materiais' ? (
        <MaterialsReport from={from} to={to} />
      ) : (
        <AnimalsReport species={sp} includeArchived={includeArchived} today={today} />
      )}
    </div>
  );
}

const periodText = (from: string, to: string) => `de ${formatDate(from)} a ${formatDate(to)}`;
const fileSuffix = (from: string, to: string) => `${from}-a-${to}`;

// ---- 1. Receitas e despesas por categoria ----------------------------------------------------------

function FinanceReport({ from, to, kind }: { from: string; to: string; kind: string | null }) {
  const query = useFinanceReport(from, to, kind, true);
  const rows = query.data;
  const table = useMemo<Table | null>(() => {
    if (!rows) return null;
    const income = sumMoney(rows.filter((r) => r.kind === 'monetary_donation').map((r) => r.net));
    const expenses = sumMoney(rows.filter((r) => r.kind === 'expense').map((r) => r.net));
    const footer: Cell[][] = [];
    if (kind !== 'expense')
      footer.push([text('Total de entradas'), text(null), num(null), money(null), money(null), money(income)]);
    if (kind !== 'monetary_donation')
      footer.push([text('Total de saídas'), text(null), num(null), money(null), money(null), money(expenses)]);
    if (!kind)
      footer.push([
        text('Resultado do período'),
        text(null),
        num(null),
        money(null),
        money(null),
        money(subtractMoney(income, expenses)),
      ]);
    return {
      columns: [
        { label: 'Tipo' },
        { label: 'Categoria' },
        { label: 'Lançamentos', numeric: true },
        { label: 'Lançado', numeric: true },
        { label: 'Estornado', numeric: true },
        { label: 'Líquido', numeric: true },
      ],
      rows: rows.map((r) => [
        text(r.kind === 'expense' ? 'Saída' : 'Entrada'),
        // B-34: as doações em dinheiro formam uma linha só, sem categoria.
        text(r.category_name ?? (r.kind === 'monetary_donation' ? 'Doações em dinheiro' : null)),
        num(r.entries),
        money(r.gross),
        money(r.reversed),
        money(r.net),
      ]),
      footer: rows.length > 0 ? footer : [],
      cardTitle: 1,
    };
  }, [rows, kind]);
  return (
    <Result
      title={REPORTS.financeiro}
      query={query}
      table={table}
      summary={<p>Período {periodText(from, to)}.</p>}
      filename={`relatorio-receitas-despesas-${fileSuffix(from, to)}.csv`}
      empty="Nenhuma entrada ou saída confirmada neste período. Totais: R$ 0,00."
      notes="Só valores em dinheiro confirmados. Lançamentos e estornos entram pela própria data de efeito; o estorno aparece no período em que foi feito. Doações materiais e lançamentos pendentes ficam fora. O resultado do período não é saldo acumulado."
    />
  );
}

// ---- 2. Despesas por animal --------------------------------------------------------------------------

function AnimalExpensesReport({ from, to, species }: { from: string; to: string; species: string | null }) {
  const query = useAnimalExpensesReport(from, to, species, true);
  const rows = query.data;
  const table = useMemo<Table | null>(() => {
    if (!rows) return null;
    return {
      columns: [
        { label: 'Animal' },
        { label: 'Espécie' },
        { label: 'Lançamentos', numeric: true },
        { label: 'Lançado', numeric: true },
        { label: 'Estornado', numeric: true },
        { label: 'Líquido', numeric: true },
      ],
      rows: rows.map((r) => [
        r.animal_id
          ? { ...text(r.animal_name), to: `/app/animais/${r.animal_id}` }
          : text('Despesas gerais (sem animal)'),
        text(speciesLabel(r.species)),
        num(r.entries),
        money(r.gross),
        money(r.reversed),
        money(r.net),
      ]),
      footer:
        rows.length > 0
          ? [
              [
                text('Total'),
                text(null),
                num(rows.reduce((n, r) => n + r.entries, 0)),
                money(sumMoney(rows.map((r) => r.gross))),
                money(sumMoney(rows.map((r) => r.reversed))),
                money(sumMoney(rows.map((r) => r.net))),
              ],
            ]
          : [],
    };
  }, [rows]);
  return (
    <Result
      title={REPORTS['despesas-animal']}
      query={query}
      table={table}
      summary={<p>Período {periodText(from, to)}.</p>}
      filename={`relatorio-despesas-por-animal-${fileSuffix(from, to)}.csv`}
      empty="Nenhuma despesa confirmada neste período. Total: R$ 0,00."
      notes={
        species
          ? 'Com o filtro de espécie, só entram despesas vinculadas a animais dessa espécie; despesas gerais ficam fora.'
          : 'Despesas gerais aparecem em linha própria, sem rateio entre os animais. Estornos entram pela própria data de efeito.'
      }
    />
  );
}

// ---- 3. Adoções no período ----------------------------------------------------------------------------

function AdoptionsReport({
  from,
  to,
  species,
  status,
}: {
  from: string;
  to: string;
  species: string | null;
  status: string | null;
}) {
  const query = useAdoptionsReport(from, to, species, status, true);
  const rows = query.data;
  const closed = rows?.filter((r) => r.status !== 'active').length ?? 0;
  const table = useMemo<Table | null>(() => {
    if (!rows) return null;
    return {
      columns: [
        { label: 'Efetivada em' },
        { label: 'Animal' },
        { label: 'Espécie' },
        { label: 'Situação atual' },
        { label: 'Encerrada em' },
        { label: 'Origem' },
      ],
      rows: rows.map((r) => [
        date(r.effective_on),
        { ...text(r.animal_name), to: `/app/animais/${r.animal_id}` },
        text(speciesLabel(r.species)),
        text(ADOPTION_STATUS_LABEL[r.status] ?? r.status),
        date(r.closed_on),
        text(r.origin === 'request' ? 'Pedido de adoção' : 'Registro direto'),
      ]),
      cardTitle: 1,
    };
  }, [rows]);
  return (
    <Result
      title={REPORTS.adocoes}
      query={query}
      table={table}
      summary={
        rows && (
          <p>
            {rows.length} {rows.length === 1 ? 'adoção efetivada' : 'adoções efetivadas'} {periodText(from, to)}
            {closed > 0 &&
              `; ${closed} ${closed === 1 ? 'encerrada depois' : 'encerradas depois'} (devolução ou correção)`}
            .
          </p>
        )
      }
      filename={`relatorio-adocoes-${fileSuffix(from, to)}.csv`}
      empty="Nenhuma adoção efetivada neste período."
      notes="Conta as adoções pela data de efetivação, inclusive de animais arquivados depois. Dados de adotantes não aparecem no relatório."
    />
  );
}

// ---- 4. Animais por situação e espécie ------------------------------------------------------------------

function AnimalsReport({
  species,
  includeArchived,
  today,
}: {
  species: string | null;
  includeArchived: boolean;
  today: string;
}) {
  const query = useAnimalsReport(species, includeArchived);
  const rows = query.data;
  const table = useMemo<Table | null>(() => {
    if (!rows) return null;
    const sum = (k: 'in_care' | 'available' | 'adopted' | 'deceased' | 'archived' | 'total') =>
      rows.reduce((n, r) => n + r[k], 0);
    const columns: Column[] = [
      { label: 'Espécie' },
      { label: 'Em acompanhamento', numeric: true },
      { label: 'Disponíveis para adoção', numeric: true },
      { label: 'Adotados', numeric: true },
      { label: 'Falecidos', numeric: true },
      ...(includeArchived ? [{ label: 'Arquivados', numeric: true }] : []),
      { label: 'Total', numeric: true },
    ];
    const line = (label: string, v: (k: Parameters<typeof sum>[0]) => number): Cell[] => [
      text(label),
      num(v('in_care')),
      num(v('available')),
      num(v('adopted')),
      num(v('deceased')),
      ...(includeArchived ? [num(v('archived'))] : []),
      num(v('total')),
    ];
    return {
      columns,
      rows: rows.map((r) => line(speciesLabel(r.species) ?? r.species, (k) => r[k])),
      footer: rows.length > 0 ? [line('Total', sum)] : [],
    };
  }, [rows, includeArchived]);
  return (
    <Result
      title={REPORTS.animais}
      query={query}
      table={table}
      summary={<p>Situação em {formatDate(today)}.</p>}
      filename={`relatorio-animais-${today}.csv`}
      empty="Nenhum animal cadastrado com estes filtros."
      notes={`Disponíveis para adoção fazem parte de Em acompanhamento. ${
        includeArchived
          ? 'Arquivados aparecem só na coluna própria, qualquer que seja a situação.'
          : 'Animais arquivados ficam fora.'
      }`}
    />
  );
}

// ---- 5. Doações materiais --------------------------------------------------------------------------------

function MaterialsReport({ from, to }: { from: string; to: string }) {
  const query = useMaterialsReport(from, to, true);
  const rows = query.data;
  const reversed = rows?.filter((r) => r.reversed_on).length ?? 0;
  const table = useMemo<Table | null>(() => {
    if (!rows) return null;
    return {
      columns: [
        { label: 'Recebida em' },
        { label: 'Categoria' },
        { label: 'Descrição' },
        { label: 'Quantidade', numeric: true },
        { label: 'Unidade' },
        { label: 'Valor estimado', numeric: true },
        { label: 'Situação' },
      ],
      rows: rows.map((r) => [
        date(r.effective_on),
        text(r.category_name),
        text(r.description),
        text(r.quantity ? r.quantity.replace('.', ',') : null),
        text(r.unit),
        money(r.estimated_value),
        text(r.reversed_on ? `Estornada em ${formatDate(r.reversed_on)}` : 'Vigente'),
      ]),
      cardTitle: 2,
    };
  }, [rows]);
  return (
    <Result
      title={REPORTS.materiais}
      query={query}
      table={table}
      summary={
        rows && (
          <p>
            {rows.length} {rows.length === 1 ? 'doação recebida' : 'doações recebidas'} {periodText(from, to)}
            {reversed > 0 && `; ${reversed} ${reversed === 1 ? 'estornada' : 'estornadas'}`}.
          </p>
        )
      }
      filename={`relatorio-doacoes-materiais-${fileSuffix(from, to)}.csv`}
      empty="Nenhuma doação material registrada neste período."
      notes="Doações materiais não entram no saldo nem no resultado. O valor estimado é informativo. O nome do doador não aparece no relatório."
    />
  );
}
