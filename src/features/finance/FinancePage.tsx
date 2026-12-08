import { useState } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Alert, Badge, Card, Spinner } from '@/components/ui/feedback';
import { Field, Input, Select } from '@/components/ui/form';
import { formatDate, formatDateTime, institutionToday } from '@/features/animals/labels';
import { useClampPage, useIntentKey } from '@/features/approvals/api';
import { Pager } from '@/features/approvals/ApprovalsPage';
import { useProfile } from '@/features/auth/profile';
import { toAppError } from '@/lib/errors';
import { formatBRL } from '@/lib/money';
import { cn } from '@/lib/utils';
import {
  FINANCE_PAGE_SIZE,
  useCategories,
  useCreateCategory,
  useEntries,
  useReverseEntry,
  useSummary,
  useUpdateCategory,
  type CategoryRow,
  type EntryRow,
} from './api';
import { AttachmentList } from './AttachmentList';
import { EntryDialog } from './EntryDialog';
import { CATEGORY_KIND_LABEL, ENTRY_KIND_LABEL, METHOD_LABEL, type CategoryKind, type EntryKind } from './labels';

type Feedback = { tone: 'success' | 'error'; text: string } | null;
type TabId = 'lancamentos' | 'resumo' | 'categorias';

function monthStart(today: string) {
  return `${today.slice(0, 7)}-01`;
}

/** Gestão financeira (RF-09, RN-11, RN-12). */
export function FinancePage() {
  const { data: profile } = useProfile();
  const isManager = profile?.role === 'manager';
  const [tab, setTab] = useState<TabId>('lancamentos');
  const [creating, setCreating] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const tabs: Array<{ id: TabId; label: string }> = isManager
    ? [
        { id: 'lancamentos', label: 'Lançamentos' },
        { id: 'resumo', label: 'Resumo' },
        { id: 'categorias', label: 'Categorias' },
      ]
    : [{ id: 'lancamentos', label: 'Meus lançamentos' }];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Financeiro</h1>
          <p className="text-sm text-slate-600">
            {isManager
              ? 'Doações e despesas confirmadas. Pendências e doações materiais não entram no saldo.'
              : 'Lançamentos que você registrou e foram confirmados. Propostas aguardando decisão ficam em Pendências.'}
          </p>
        </div>
        <Button onClick={() => setCreating(true)}>Novo lançamento</Button>
      </div>

      {feedback && <Alert tone={feedback.tone}>{feedback.text}</Alert>}

      {tabs.length > 1 && (
        <div
          role="tablist"
          aria-label="Seções do financeiro"
          className="flex flex-wrap gap-1 border-b border-slate-200"
        >
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`fin-tab-${t.id}`}
              aria-selected={tab === t.id}
              aria-controls={`fin-panel-${t.id}`}
              onClick={() => setTab(t.id)}
              className={cn(
                'min-h-11 rounded-t-md px-4 text-sm font-medium',
                tab === t.id ? 'border-b-2 border-brand-700 text-brand-800' : 'text-slate-600 hover:bg-slate-100',
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}

      <div role={tabs.length > 1 ? 'tabpanel' : undefined} id={`fin-panel-${tab}`} aria-labelledby={`fin-tab-${tab}`}>
        {tab === 'lancamentos' && <EntriesSection isManager={isManager} onFeedback={setFeedback} />}
        {tab === 'resumo' && isManager && <SummarySection />}
        {tab === 'categorias' && isManager && <CategoriesSection onFeedback={setFeedback} />}
      </div>

      {creating && (
        <EntryDialog
          isManager={isManager}
          onClose={() => setCreating(false)}
          onDone={(text) => setFeedback({ tone: 'success', text })}
        />
      )}
    </div>
  );
}

// ---- Lançamentos ------------------------------------------------------------------------------

function EntriesSection({ isManager, onFeedback }: { isManager: boolean; onFeedback: (f: Feedback) => void }) {
  // Gestor: período explícito (início do mês até hoje), o mesmo para a lista e para os totais; início
  // vazio = todo o histórico até a data final. Voluntário: datas opcionais, só para filtrar a lista.
  const [from, setFrom] = useState(() => (isManager ? monthStart(institutionToday()) : ''));
  const [to, setTo] = useState(() => (isManager ? institutionToday() : ''));
  const [kind, setKind] = useState<EntryKind | ''>('');
  const [page, setPage] = useState(0);
  const [reversing, setReversing] = useState<EntryRow | null>(null);
  const [attachmentsOf, setAttachmentsOf] = useState<EntryRow | null>(null);
  const periodError = isManager ? managerPeriodError(from, to) : undefined;
  const list = useEntries({ from, to, kind, page }, !periodError);
  useClampPage(page, setPage, list);
  const today = institutionToday();
  const isCurrentMonth = from === monthStart(today) && to === today;
  const isAllHistory = from === '' && to === today;

  function setPeriod(nextFrom: string, nextTo: string) {
    setFrom(nextFrom);
    setTo(nextTo);
    setPage(0);
  }

  return (
    <div className="space-y-4">
      <Card className="space-y-3">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label={isManager ? 'Início do período' : 'De'}
            hint={isManager && !from ? 'Sem data inicial: desde o primeiro registro.' : undefined}
          >
            {(p) => (
              <Input
                {...p}
                type="date"
                value={from}
                onChange={(e) => {
                  setFrom(e.target.value);
                  setPage(0);
                }}
              />
            )}
          </Field>
          <Field label={isManager ? 'Fim do período' : 'Até'} required={isManager} error={periodError}>
            {(p) => (
              <Input
                {...p}
                type="date"
                value={to}
                onChange={(e) => {
                  setTo(e.target.value);
                  setPage(0);
                }}
              />
            )}
          </Field>
        </div>
        {isManager && (
          <div className="flex flex-wrap gap-2" role="group" aria-label="Atalhos de período">
            <Button
              variant="outline"
              size="sm"
              className={PRESSED}
              aria-pressed={isCurrentMonth}
              onClick={() => setPeriod(monthStart(today), today)}
            >
              Mês atual
            </Button>
            <Button
              variant="outline"
              size="sm"
              className={PRESSED}
              aria-pressed={isAllHistory}
              onClick={() => setPeriod('', today)}
            >
              Todo o histórico
            </Button>
          </div>
        )}
      </Card>

      {isManager && !periodError && <PeriodTotals from={from} to={to} />}

      <div className="max-w-xs">
        <Field
          label="Tipo"
          hint={isManager ? 'Filtra só a lista abaixo; os totais incluem todos os tipos.' : undefined}
        >
          {(p) => (
            <Select
              {...p}
              value={kind}
              onChange={(e) => {
                setKind(e.target.value as EntryKind | '');
                setPage(0);
              }}
            >
              <option value="">Todos</option>
              {Object.entries(ENTRY_KIND_LABEL).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>

      {periodError ? null : list.isPending ? (
        <Spinner label="Carregando lançamentos…" />
      ) : list.isError ? (
        <Alert tone="error">{toAppError(list.error).message}</Alert>
      ) : list.data.rows.length === 0 ? (
        <Card>Nenhum lançamento confirmado encontrado.</Card>
      ) : (
        <>
          {/* Enquanto a lista do novo filtro carrega, a anterior fica visível, mas sem ações. */}
          {list.isPlaceholderData && (
            <p role="status" className="text-sm text-slate-700">
              Atualizando a lista para o período e o tipo escolhidos…
            </p>
          )}
          <ul
            className={cn('space-y-3', list.isPlaceholderData && 'opacity-60')}
            aria-label="Lançamentos"
            aria-busy={list.isPlaceholderData || undefined}
          >
            {list.data.rows.map((row) => (
              <li key={row.id}>
                <EntryCard
                  row={row}
                  isManager={isManager}
                  stale={list.isPlaceholderData}
                  onReverse={() => setReversing(row)}
                  onAttachments={() => setAttachmentsOf(row)}
                />
              </li>
            ))}
          </ul>
          <Pager page={page} total={list.data.total} onChange={setPage} pageSize={FINANCE_PAGE_SIZE} />
        </>
      )}

      {reversing && (
        <ReverseDialog
          entry={reversing}
          onClose={() => setReversing(null)}
          onDone={() =>
            onFeedback({ tone: 'success', text: 'Estorno registrado. O lançamento original foi preservado.' })
          }
        />
      )}
      {attachmentsOf && (
        <Dialog open title="Comprovantes do lançamento" onClose={() => setAttachmentsOf(null)}>
          <AttachmentList entryId={attachmentsOf.id} />
          <div className="flex justify-end">
            <Button variant="outline" onClick={() => setAttachmentsOf(null)}>
              Fechar
            </Button>
          </div>
        </Dialog>
      )}
    </div>
  );
}

function EntryCard({
  row,
  isManager,
  stale,
  onReverse,
  onAttachments,
}: {
  row: EntryRow;
  isManager: boolean;
  /** Linha de um filtro anterior, exibida enquanto o novo carrega: ações desativadas. */
  stale: boolean;
  onReverse: () => void;
  onAttachments: () => void;
}) {
  const kind = row.kind as EntryKind;
  const reversed = row.reversal_id !== null;
  const value =
    kind === 'material_donation'
      ? [row.material_quantity, row.material_unit].filter(Boolean).join(' ') || 'Doação material'
      : formatBRL(row.amount);
  return (
    <Card className="space-y-2 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1">
          <p className="font-medium">
            {ENTRY_KIND_LABEL[kind]} · {row.category_name}
          </p>
          <p className="text-sm text-slate-700">{row.description}</p>
        </div>
        <div className="text-right">
          <p
            className={cn(
              'text-lg font-semibold tabular-nums',
              reversed && 'text-slate-500 line-through',
              !reversed && kind === 'expense' && 'text-red-800',
              !reversed && kind === 'monetary_donation' && 'text-emerald-800',
            )}
          >
            {kind === 'expense' ? '− ' : ''}
            {value}
          </p>
          {reversed && <Badge tone="danger">Estornado</Badge>}
        </div>
      </div>
      <dl className="grid gap-x-4 gap-y-1 text-sm text-slate-600 sm:grid-cols-2">
        <div>
          <dt className="inline">Data: </dt>
          <dd className="inline">{formatDate(row.effective_on)}</dd>
        </div>
        {row.method && (
          <div>
            <dt className="inline">Forma: </dt>
            <dd className="inline">{METHOD_LABEL[row.method] ?? row.method}</dd>
          </div>
        )}
        {kind === 'material_donation' && row.estimated_value && (
          <div>
            <dt className="inline">Valor estimado (fora do saldo): </dt>
            <dd className="inline">{formatBRL(row.estimated_value)}</dd>
          </div>
        )}
        {row.animal_id && (
          <div>
            <dt className="inline">Animal: </dt>
            <dd className="inline">
              <Link to={`/app/animais/${row.animal_id}`} className="text-brand-700 underline underline-offset-4">
                {row.animal_name}
              </Link>
            </dd>
          </div>
        )}
        {row.donor_name && (
          <div>
            <dt className="inline">Doador: </dt>
            <dd className="inline">{row.donor_name}</dd>
          </div>
        )}
        <div className="sm:col-span-2">
          <dt className="inline">Registro: </dt>
          <dd className="inline">
            {row.from_approval
              ? `Registrado por ${row.created_by_name}, confirmado por ${row.confirmed_by_name} em ${formatDateTime(row.confirmed_at)}`
              : `Confirmado por ${row.confirmed_by_name} em ${formatDateTime(row.confirmed_at)}`}
          </dd>
        </div>
        {reversed && (
          <div className="sm:col-span-2">
            <dt className="inline">Estorno: </dt>
            <dd className="inline">
              {formatDate(row.reversed_on)} por {row.reversed_by_name} — {row.reversal_reason}
            </dd>
          </div>
        )}
      </dl>
      <div className="flex flex-wrap justify-end gap-2">
        {row.attachment_count > 0 && (
          <Button variant="outline" size="sm" disabled={stale} onClick={onAttachments}>
            Comprovantes ({row.attachment_count})
          </Button>
        )}
        {isManager && !reversed && (
          <Button variant="outline" size="sm" disabled={stale} onClick={onReverse}>
            Estornar
          </Button>
        )}
      </div>
    </Card>
  );
}

function ReverseDialog({ entry, onClose, onDone }: { entry: EntryRow; onClose: () => void; onDone: () => void }) {
  const reverse = useReverseEntry();
  const intent = useIntentKey('finance.reverse');
  const today = institutionToday();
  const [effectiveOn, setEffectiveOn] = useState(today);
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<{ date?: string; reason?: string }>({});
  const [failure, setFailure] = useState<string | null>(null);

  async function submit() {
    const e: typeof errors = {};
    if (!effectiveOn || effectiveOn > today || effectiveOn < entry.effective_on) {
      e.date = `Informe uma data entre ${formatDate(entry.effective_on)} e hoje.`;
    }
    if (!reason.trim()) e.reason = 'Informe o motivo do estorno.';
    setErrors(e);
    if (Object.keys(e).length) return;
    setFailure(null);
    const v = { entryId: entry.id, effectiveOn, reason: reason.trim() };
    try {
      await reverse.mutateAsync({ ...v, key: intent.keyFor(v) });
      intent.reset();
      onClose();
      onDone();
    } catch (err) {
      setFailure(toAppError(err).message);
    }
  }

  return (
    <Dialog
      open
      title="Estornar lançamento"
      description="O estorno é integral e único. O lançamento original é preservado e o estorno entra nos totais pela própria data."
      onClose={onClose}
    >
      <form
        className="space-y-3"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <p className="text-sm">
          {ENTRY_KIND_LABEL[entry.kind as EntryKind]} de {formatDate(entry.effective_on)} —{' '}
          {entry.amount ? formatBRL(entry.amount) : entry.description}
        </p>
        <Field label="Data do estorno" required error={errors.date}>
          {(p) => (
            <Input
              {...p}
              type="date"
              min={entry.effective_on}
              max={today}
              value={effectiveOn}
              onChange={(e) => setEffectiveOn(e.target.value)}
            />
          )}
        </Field>
        <Field label="Motivo do estorno" required error={errors.reason}>
          {(p) => <Input {...p} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />}
        </Field>
        {failure && <Alert tone="error">{failure}</Alert>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Voltar
          </Button>
          <Button type="submit" variant="destructive" disabled={reverse.isPending}>
            Confirmar estorno
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

// ---- Totais do período acima da lista do gestor (RN-12) ----------------------------------------

/** Atalho de período escolhido: destaque visual além do estado anunciado (aria-pressed). */
const PRESSED = 'aria-pressed:border-brand-700 aria-pressed:bg-slate-100 aria-pressed:text-brand-800';

/** Data usada no resumo quando o início está vazio (todo o histórico); não há lançamento anterior a ela. */
const HISTORY_START = '0001-01-01';

function managerPeriodError(from: string, to: string) {
  if (!to) return 'Informe o fim do período.';
  if (!from) return undefined;
  if (to < from) return 'O fim não pode ser anterior ao início.';
  return undefined;
}

/**
 * Mesmos totais do Resumo (`finance_summary`), calculados pelo banco para o período inteiro, e não
 * pela página carregada nem pelo filtro Tipo. Estornos contam na data do estorno; pendências e
 * doações materiais ficam fora.
 */
function PeriodTotals({ from, to }: { from: string; to: string }) {
  const summary = useSummary(from || HISTORY_START, to, true);
  const s = summary.data;
  return (
    <section aria-labelledby="fin-period-totals" className="space-y-2">
      <h2 id="fin-period-totals" className="font-semibold">
        {from
          ? `Totais de ${formatDate(from)} a ${formatDate(to)}`
          : `Totais de todo o histórico até ${formatDate(to)}`}
      </h2>
      <p className="text-sm text-slate-600">
        Calculados para todo o período, com estornos pela data do estorno. Pendências e doações materiais não entram.
      </p>
      {summary.isPending ? (
        <Spinner label="Calculando totais…" />
      ) : summary.isError ? (
        <Alert tone="error">{toAppError(summary.error).message}</Alert>
      ) : (
        s && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Metric
              label="Entradas"
              value={formatBRL(s.income)}
              hint="Doações em dinheiro, já descontados os estornos."
            />
            <Metric label="Despesas líquidas" value={formatBRL(s.expenses)} hint="Já descontados os estornos." />
            <Metric label="Resultado do período" value={formatBRL(s.result)} />
            <Metric
              label={`Saldo das movimentações até ${formatDate(to)}`}
              value={formatBRL(s.balance_until_to)}
              hint="Acumulado desde o primeiro registro. Não inclui saldo anterior ao sistema."
            />
          </div>
        )
      )}
    </section>
  );
}

// ---- Resumo (RN-12) -----------------------------------------------------------------------------

function SummarySection() {
  const today = institutionToday();
  const [from, setFrom] = useState(monthStart(today));
  const [to, setTo] = useState(today);
  const invalid = !from || !to || to < from;
  const summary = useSummary(from, to, !invalid);
  const s = summary.data;

  return (
    <div className="space-y-4">
      <Card className="grid gap-4 sm:grid-cols-2">
        <Field label="Início do período" required>
          {(p) => <Input {...p} type="date" value={from} onChange={(e) => setFrom(e.target.value)} />}
        </Field>
        <Field label="Fim do período" required error={invalid ? 'O fim não pode ser anterior ao início.' : undefined}>
          {(p) => <Input {...p} type="date" value={to} onChange={(e) => setTo(e.target.value)} />}
        </Field>
      </Card>
      {invalid ? null : summary.isPending ? (
        <Spinner label="Calculando totais…" />
      ) : summary.isError ? (
        <Alert tone="error">{toAppError(summary.error).message}</Alert>
      ) : (
        s && (
          <>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Metric label="Entradas do período" value={formatBRL(s.income)} />
              <Metric label="Saídas do período" value={formatBRL(s.expenses)} />
              <Metric label="Resultado do período" value={formatBRL(s.result)} />
              <Metric
                label="Saldo das movimentações registradas"
                value={formatBRL(s.balance_until_to)}
                hint={`Acumulado até ${formatDate(to)}. Não inclui saldo anterior ao sistema.`}
              />
            </div>
            <Card className="space-y-1 text-sm">
              <h2 className="font-semibold">Fora do saldo</h2>
              <p>
                Doações materiais no período: {s.material_in_period}. Ativas até {formatDate(to)}:{' '}
                {s.material_active_until_to}, valor estimado {formatBRL(s.material_estimated_active)} (informativo).
              </p>
              <p>Lançamentos aguardando aprovação (não contabilizados): {s.pending_entries}.</p>
            </Card>
          </>
        )
      )}
    </div>
  );
}

function Metric({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card className="space-y-1 p-4">
      <p className="text-sm text-slate-600">{label}</p>
      <p className="text-xl font-semibold tabular-nums">{value}</p>
      {hint && <p className="text-xs text-slate-600">{hint}</p>}
    </Card>
  );
}

// ---- Categorias ---------------------------------------------------------------------------------

function CategoriesSection({ onFeedback }: { onFeedback: (f: Feedback) => void }) {
  const list = useCategories(undefined, true);
  const create = useCreateCategory();
  const [kind, setKind] = useState<CategoryKind>('expense');
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<CategoryRow | null>(null);

  return (
    <div className="space-y-4">
      <Card>
        <form
          className="grid gap-4 sm:grid-cols-[1fr_2fr_auto] sm:items-end"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            setError(null);
            if (!name.trim()) {
              setError('Informe o nome da categoria.');
              return;
            }
            create.mutate(
              { kind, name: name.trim() },
              {
                onSuccess: () => {
                  setName('');
                  onFeedback({ tone: 'success', text: 'Categoria criada.' });
                },
                onError: (err) => setError(toAppError(err).message),
              },
            );
          }}
        >
          <Field label="Tipo da categoria">
            {(p) => (
              <Select {...p} value={kind} onChange={(e) => setKind(e.target.value as CategoryKind)}>
                {Object.entries(CATEGORY_KIND_LABEL).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Nova categoria" error={error ?? undefined}>
            {(p) => <Input {...p} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />}
          </Field>
          <Button type="submit" disabled={create.isPending}>
            Adicionar
          </Button>
        </form>
      </Card>
      {list.isPending ? (
        <Spinner />
      ) : list.isError ? (
        <Alert tone="error">{toAppError(list.error).message}</Alert>
      ) : (
        (['donation', 'expense'] as const).map((k) => (
          <section key={k} className="space-y-2" aria-label={`Categorias de ${CATEGORY_KIND_LABEL[k].toLowerCase()}`}>
            <h2 className="font-semibold">{CATEGORY_KIND_LABEL[k]}</h2>
            <ul className="space-y-2">
              {list.data
                .filter((c) => c.kind === k)
                .map((c) => (
                  <li key={c.id}>
                    <Card className="flex flex-wrap items-center justify-between gap-2 p-3">
                      <span className="flex items-center gap-2">
                        {c.name}
                        {!c.active && <Badge>Inativa</Badge>}
                      </span>
                      <Button variant="outline" size="sm" onClick={() => setEditing(c)}>
                        Editar {c.name}
                      </Button>
                    </Card>
                  </li>
                ))}
            </ul>
          </section>
        ))
      )}
      {editing && (
        <CategoryDialog
          category={editing}
          onClose={() => setEditing(null)}
          onDone={() => onFeedback({ tone: 'success', text: 'Categoria atualizada.' })}
        />
      )}
    </div>
  );
}

function CategoryDialog({
  category,
  onClose,
  onDone,
}: {
  category: CategoryRow;
  onClose: () => void;
  onDone: () => void;
}) {
  const update = useUpdateCategory();
  const [name, setName] = useState(category.name);
  const [active, setActive] = useState(category.active);
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog
      open
      title="Editar categoria"
      description="Lançamentos já confirmados mantêm a categoria. Categoria inativa não aceita novos lançamentos nem aprovação de pendências."
      onClose={onClose}
    >
      <form
        className="space-y-3"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (!name.trim()) {
            setError('Informe o nome da categoria.');
            return;
          }
          update.mutate(
            { id: category.id, name: name.trim(), active, version: category.version },
            {
              onSuccess: () => {
                onClose();
                onDone();
              },
              onError: (err) => setError(toAppError(err).message),
            },
          );
        }}
      >
        <Field label="Nome">
          {(p) => <Input {...p} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />}
        </Field>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" className="size-6" checked={active} onChange={(e) => setActive(e.target.checked)} />
          Categoria ativa
        </label>
        {error && <Alert tone="error">{error}</Alert>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={update.isPending}>
            Salvar
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
