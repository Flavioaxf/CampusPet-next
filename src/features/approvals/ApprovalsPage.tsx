import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Alert, Badge, Card, Spinner } from '@/components/ui/feedback';
import { Field, Input, Select } from '@/components/ui/form';
import { ActionRow, DetailList, ItemHeader, PageHeader, type Detail } from '@/components/ui/layout';
import { Pager as ListPager } from '@/components/ui/pager';
import { useProfile } from '@/features/auth/profile';
import {
  CARE_STATUS_LABEL,
  formatDate,
  formatDateTime,
  HEALTH_LABEL,
  SEX_LABEL,
  SPECIES_LABEL,
  type CareStatus,
  type HealthCondition,
  type Sex,
  type Species,
} from '@/features/animals/labels';
import { PrivatePhoto } from '@/features/animals/PhotosTab';
import { AttachmentList } from '@/features/finance/AttachmentList';
import { ENTRY_KIND_LABEL, METHOD_LABEL, type EntryKind } from '@/features/finance/labels';
import { toAppError } from '@/lib/errors';
import { formatBRL } from '@/lib/money';
import {
  PAGE_SIZE,
  useApproval,
  useClampPage,
  useApprovals,
  useCancelApproval,
  useDecideApproval,
  type ApprovalDetail,
  type ApprovalRow,
} from './api';
import { AGE_GROUP_LABEL, APPROVAL_STATUS_LABEL, APPROVAL_STATUS_TONE, OPERATION_LABEL } from './labels';

type Feedback = { tone: 'success' | 'error'; text: string } | null;

/** Central de pendências (RF-12): proposta, situação vigente, decisão e trilha. */
export function ApprovalsPage() {
  const { data: profile } = useProfile();
  const isManager = profile?.role === 'manager';
  // Atalhos do painel abrem a lista já filtrada por tipo (ex.: ?tipo=death).
  const [params] = useSearchParams();
  const linkedType = params.get('tipo');
  const [status, setStatus] = useState('pending');
  const [operationType, setOperationType] = useState(linkedType && linkedType in OPERATION_LABEL ? linkedType : '');
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const list = useApprovals({ status, operationType, page });
  useClampPage(page, setPage, list);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pendências"
        help={
          <p>
            {isManager
              ? 'Aqui ficam as propostas da equipe aguardando a sua decisão. Nada é efetivado antes da aprovação.'
              : 'Aqui ficam as propostas que você enviou para decisão do gestor. Nada é efetivado antes da aprovação.'}
          </p>
        }
      />

      <Card className="grid gap-4 sm:grid-cols-2">
        <Field label="Situação">
          {(p) => (
            <Select
              {...p}
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(0);
              }}
            >
              <option value="">Todas</option>
              {Object.entries(APPROVAL_STATUS_LABEL).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Tipo de operação">
          {(p) => (
            <Select
              {...p}
              value={operationType}
              onChange={(e) => {
                setOperationType(e.target.value);
                setPage(0);
              }}
            >
              <option value="">Todos</option>
              {Object.entries(OPERATION_LABEL).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </Card>

      {feedback && <Alert tone={feedback.tone}>{feedback.text}</Alert>}

      {list.isPending ? (
        <Spinner label="Carregando pendências…" />
      ) : list.isError ? (
        <Alert tone="error">{toAppError(list.error).message}</Alert>
      ) : list.data.rows.length === 0 ? (
        <Card>Nenhuma pendência encontrada.</Card>
      ) : (
        <>
          <ul className="space-y-3" aria-label="Pendências">
            {list.data.rows.map((row) => (
              <li key={row.id}>
                <Card className="space-y-3 p-4">
                  <ItemHeader
                    title={OPERATION_LABEL[row.operation_type] ?? row.operation_type}
                    subtitle={row.animal_name}
                    aside={<Badge tone={APPROVAL_STATUS_TONE[row.status]}>{APPROVAL_STATUS_LABEL[row.status]}</Badge>}
                  />
                  <DetailList
                    items={[
                      ...entryDetails(row),
                      { label: 'Enviada por', value: row.submitted_by_name },
                      { label: 'Enviada em', value: formatDateTime(row.submitted_at) },
                    ]}
                  />
                  <ActionRow>
                    <Button variant="outline" size="sm" onClick={() => setSelected(row.id)}>
                      Ver detalhes
                    </Button>
                  </ActionRow>
                </Card>
              </li>
            ))}
          </ul>
          <Pager page={page} total={list.data.total} onChange={setPage} />
        </>
      )}

      {selected && (
        <ApprovalDialog
          id={selected}
          isManager={isManager}
          currentUserId={profile?.id}
          onClose={() => setSelected(null)}
          onDone={(text) => setFeedback({ tone: 'success', text })}
        />
      )}
    </div>
  );
}

/** Lançamento proposto na lista (B-16; B-42): tipo e valor, categoria, cada um no seu lugar. */
function entryDetails(row: ApprovalRow): Detail[] {
  if (row.operation_type !== 'financial_entry' || !row.entry_kind) return [];
  const kind = row.entry_kind as EntryKind;
  const value =
    kind === 'material_donation'
      ? row.entry_estimated_value
        ? `valor estimado ${formatBRL(row.entry_estimated_value)} (fora do saldo)`
        : 'sem valor estimado'
      : formatBRL(row.entry_amount);
  return [
    { label: ENTRY_KIND_LABEL[kind] ?? kind, value },
    row.entry_category_name ? { label: 'Categoria', value: row.entry_category_name } : null,
  ];
}

/** Resumo do lançamento proposto em uma linha (B-16): tipo, valor e categoria. */
export function EntrySummary({ row }: { row: ApprovalRow }) {
  if (row.operation_type !== 'financial_entry' || !row.entry_kind) return null;
  const kind = row.entry_kind as EntryKind;
  const value =
    kind === 'material_donation'
      ? row.entry_estimated_value
        ? `valor estimado ${formatBRL(row.entry_estimated_value)} (fora do saldo)`
        : 'sem valor estimado'
      : formatBRL(row.entry_amount);
  return (
    <p className="text-sm text-slate-800">
      {[ENTRY_KIND_LABEL[kind] ?? kind, value, row.entry_category_name].filter(Boolean).join(' · ')}
    </p>
  );
}

export function Pager({
  page,
  total,
  onChange,
  pageSize = PAGE_SIZE,
}: {
  page: number;
  total: number;
  onChange: (page: number) => void;
  pageSize?: number;
}) {
  return <ListPager page={page} total={total} onChange={onChange} pageSize={pageSize} />;
}

function ApprovalDialog({
  id,
  isManager,
  currentUserId,
  onClose,
  onDone,
}: {
  id: string;
  isManager: boolean;
  currentUserId?: string;
  onClose: () => void;
  onDone: (text: string) => void;
}) {
  const detail = useApproval(id);
  const decide = useDecideApproval();
  const cancel = useCancelApproval();
  const [mode, setMode] = useState<'view' | 'reject' | 'cancel'>('view');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const busy = decide.isPending || cancel.isPending;

  async function run(action: () => Promise<unknown>, done: string) {
    setError(null);
    try {
      await action();
      onClose();
      onDone(done);
    } catch (err) {
      setError(toAppError(err).message);
    }
  }

  const d = detail.data;
  const pending = d?.status === 'pending';
  const canCancel = pending && (isManager || d?.submitted_by === currentUserId);

  return (
    <Dialog open title="Detalhe da pendência" onClose={onClose}>
      {detail.isPending ? (
        <Spinner />
      ) : detail.isError ? (
        <Alert tone="error">{toAppError(detail.error).message}</Alert>
      ) : (
        <div className="space-y-4">
          <ItemHeader
            title={OPERATION_LABEL[d!.operation_type]}
            aside={<Badge tone={APPROVAL_STATUS_TONE[d!.status]}>{APPROVAL_STATUS_LABEL[d!.status]}</Badge>}
          />
          <DetailList
            items={[
              d!.animal_id && {
                label: 'Animal',
                value: (
                  <Link to={`/app/animais/${d!.animal_id}`} className="text-brand-700 underline underline-offset-4">
                    {d!.animal_name}
                  </Link>
                ),
              },
              { label: 'Enviada por', value: d!.submitted_by_name },
              { label: 'Enviada em', value: formatDateTime(d!.submitted_at) },
              d!.decided_at && { label: 'Decidida por', value: d!.decided_by_name },
              d!.decided_at && { label: 'Decidida em', value: formatDateTime(d!.decided_at) },
              d!.decision_reason && { label: 'Motivo', value: d!.decision_reason },
            ]}
          />

          <section aria-label="Proposta" className="space-y-1">
            <h3 className="text-sm font-semibold">Proposta</h3>
            <ProposalView detail={d!} />
          </section>
          {/* B-34: doação em dinheiro sem categoria nem animal não tem o que conferir; a seção some. */}
          {(d!.operation_type !== 'financial_entry' || financialCurrentItems(d!).length > 0) && (
            <section aria-label="Situação vigente" className="space-y-1">
              <h3 className="text-sm font-semibold">Situação vigente</h3>
              <CurrentView detail={d!} />
            </section>
          )}

          {error && <Alert tone="error">{error}</Alert>}

          {mode !== 'view' ? (
            <form
              className="space-y-3"
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                if (!reason.trim()) {
                  setError('Informe o motivo.');
                  return;
                }
                void (mode === 'reject'
                  ? run(() => decide.mutateAsync({ id, approve: false, reason }), 'Pendência rejeitada.')
                  : run(() => cancel.mutateAsync({ id, reason }), 'Pendência cancelada.'));
              }}
            >
              <Field label={mode === 'reject' ? 'Motivo da rejeição' : 'Motivo do cancelamento'} required>
                {(p) => <Input {...p} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />}
              </Field>
              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="outline" onClick={() => setMode('view')}>
                  Voltar
                </Button>
                <Button type="submit" variant="destructive" disabled={busy}>
                  {mode === 'reject' ? 'Confirmar rejeição' : 'Confirmar cancelamento'}
                </Button>
              </div>
            </form>
          ) : (
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" onClick={onClose}>
                Fechar
              </Button>
              {canCancel && (
                <Button variant="outline" onClick={() => setMode('cancel')}>
                  Cancelar pendência
                </Button>
              )}
              {isManager && pending && (
                <>
                  <Button variant="destructive" onClick={() => setMode('reject')}>
                    Rejeitar
                  </Button>
                  <Button
                    disabled={busy}
                    onClick={() =>
                      void run(() => decide.mutateAsync({ id, approve: true }), 'Pendência aprovada e efetivada.')
                    }
                  >
                    Aprovar
                  </Button>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </Dialog>
  );
}

type Dict = Record<string, unknown>;
const str = (v: unknown) => (v === null || v === undefined || v === '' ? '—' : String(v));

function Rows({ items }: { items: Array<[string, string]> }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-md bg-slate-50 p-3 text-sm">
      {items.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-slate-600">{k}</dt>
          <dd className="break-words">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function ProposalView({ detail }: { detail: ApprovalDetail }) {
  const p = (detail.payload ?? {}) as Dict;
  if (detail.operation_type === 'financial_entry') return <FinancialProposal detail={detail} p={p} />;
  if (detail.operation_type === 'death') {
    return (
      <Rows
        items={[
          ['Data do óbito', p.occurred_on ? formatDate(String(p.occurred_on)) : 'Desconhecida'],
          ['Causa', str(p.cause)],
          ['Observações', str(p.notes)],
        ]}
      />
    );
  }
  if (detail.operation_type === 'adoption') {
    return (
      <Rows
        items={[
          ['Adotante', str(p.adopter_name)],
          ['Contato', str(p.adopter_contact)],
          ['Data de efetivação', formatDate(String(p.effective_on ?? ''))],
          ['Origem', p.request_id ? 'Solicitação de interesse aprovada' : 'Adoção externa ao portal'],
        ]}
      />
    );
  }
  return <PublicationRows p={p} label="Proposta" />;
}

function PublicationRows({ p, label }: { p: Dict; label: string }) {
  const photoIds = Array.isArray(p.photo_ids) ? (p.photo_ids as string[]) : [];
  return (
    <div className="space-y-2">
      <Rows
        items={[
          ['Disponível para adoção', p.adoption_available ? 'Sim' : 'Não'],
          ['Publicado', p.published ? 'Sim' : 'Não'],
          ['Nome público', str(p.public_name)],
          ['Espécie', SPECIES_LABEL[p.species as Species] ?? str(p.species)],
          ['Sexo', SEX_LABEL[p.sex as Sex] ?? str(p.sex)],
          ['Faixa etária', AGE_GROUP_LABEL[String(p.age_group)] ?? str(p.age_group)],
          ['Pelagem', str(p.coat)],
          ['Descrição', str(p.description)],
        ]}
      />
      {/* Fotos exatas (RN-07): o gestor confere o conteúdo, não só a quantidade. */}
      {photoIds.length === 0 ? (
        <p className="text-sm text-slate-600">Nenhuma foto selecionada.</p>
      ) : (
        <ul className="grid grid-cols-3 gap-2" aria-label={`Fotos — ${label}`}>
          {photoIds.map((photoId, index) => (
            <li key={photoId}>
              <PrivatePhoto photoId={photoId} alt={`${label}: foto ${index + 1}`} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function CurrentView({ detail }: { detail: ApprovalDetail }) {
  const c = (detail.current_state ?? {}) as Dict;
  if (detail.operation_type === 'financial_entry') return <Rows items={financialCurrentItems(detail)} />;
  const animal = (c.animal ?? {}) as Dict;
  const publication = c.publication as Dict | null;
  const request = c.request as Dict | null;
  return (
    <div className="space-y-2">
      <Rows
        items={[
          ['Situação', CARE_STATUS_LABEL[animal.care_status as CareStatus] ?? '—'],
          ['Saúde', HEALTH_LABEL[animal.health_condition as HealthCondition] ?? '—'],
          ['Disponível para adoção', animal.adoption_available ? 'Sim' : 'Não'],
          ['Exposição suspensa', animal.publication_suspended ? 'Sim' : 'Não'],
          ['Arquivado', animal.archived ? 'Sim' : 'Não'],
          ...(request ? ([['Solicitação vinculada', String(request.status)]] as Array<[string, string]>) : []),
        ]}
      />
      {detail.operation_type === 'publication' &&
        (publication ? (
          <PublicationRows
            p={{ ...publication, adoption_available: animal.adoption_available }}
            label="Publicação vigente"
          />
        ) : (
          <p className="text-sm">Ainda não há publicação aprovada.</p>
        ))}
    </div>
  );
}

// ---- Lançamento financeiro (E4) ---------------------------------------------------------------

function FinancialProposal({ detail, p }: { detail: ApprovalDetail; p: Dict }) {
  const c = (detail.current_state ?? {}) as Dict;
  const category = (c.category ?? {}) as Dict;
  const animal = c.animal as Dict | null;
  const kind = p.kind as EntryKind;
  const items: Array<[string, string]> = [['Tipo', ENTRY_KIND_LABEL[kind] ?? str(p.kind)]];
  // B-34: a doação em dinheiro não tem categoria. Uma enviada antes da mudança ainda mostra a sua.
  if (kind !== 'monetary_donation' || p.category_id) items.push(['Categoria', str(category.name)]);
  items.push(['Data', formatDate(String(p.effective_on ?? ''))], ['Descrição', str(p.description)]);
  if (kind === 'material_donation') {
    items.push(['Quantidade', [p.material_quantity, p.material_unit].filter(Boolean).join(' ') || '—']);
    items.push(['Valor estimado (fora do saldo)', p.estimated_value ? formatBRL(String(p.estimated_value)) : '—']);
  } else {
    items.push(['Valor', formatBRL(String(p.amount ?? ''))]);
    items.push(['Forma de pagamento', METHOD_LABEL[String(p.method)] ?? str(p.method)]);
  }
  if (kind !== 'expense' && 'donor_name' in p) items.push(['Doador', str(p.donor_name)]);
  if (kind === 'expense') items.push(['Animal', animal ? str(animal.name) : 'Despesa geral']);
  return (
    <div className="space-y-2">
      <Rows items={items} />
      <h4 className="text-sm font-medium">Comprovantes</h4>
      <AttachmentList approvalId={detail.id} />
    </div>
  );
}

/** Situação vigente do lançamento proposto, revalidada na decisão (RN-11). */
function financialCurrentItems(detail: ApprovalDetail): Array<[string, string]> {
  const c = (detail.current_state ?? {}) as Dict;
  const p = (detail.payload ?? {}) as Dict;
  const category = (c.category ?? {}) as Dict;
  const animal = c.animal as Dict | null;
  const items: Array<[string, string]> = [];
  if (p.kind !== 'monetary_donation') {
    items.push(['Categoria ativa', category.active ? 'Sim' : 'Não (a aprovação será recusada)']);
  } else if (p.category_id) {
    // B-34: enviada antes da mudança, com categoria; a decisão a recusa (RN-11 revalida a categoria).
    items.push([
      'Categoria',
      'A doação em dinheiro não tem mais categoria: a aprovação será recusada. Rejeite e peça o reenvio.',
    ]);
  }
  if (animal) {
    items.push(
      ['Situação do animal', CARE_STATUS_LABEL[animal.care_status as CareStatus] ?? '—'],
      ['Animal arquivado', animal.archived ? 'Sim' : 'Não'],
    );
  }
  return items;
}
