import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Button, buttonVariants } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Alert, Badge, Card, Spinner } from '@/components/ui/feedback';
import { Field, Input, Select } from '@/components/ui/form';
import { DetailList, ItemHeader, PageHeader } from '@/components/ui/layout';
import { MoreActions } from '@/components/ui/more-actions';
import { ScrollTabs } from '@/components/ui/tabs';
import { useProfile } from '@/features/auth/profile';
import { formatDate, formatDateTime } from '@/features/animals/labels';
import { toAppError } from '@/lib/errors';
import { useAdoptionRequests, useAdoptions, useClampPage, useTransitionRequest, type AdoptionRequestRow } from './api';
import { Pager } from './ApprovalsPage';
import {
  ADOPTION_STATUS_LABEL,
  REQUEST_STATUS_LABEL,
  requestTransitions,
  transitionActionLabel,
  transitionConsequence,
  transitionNeedsReason,
} from './labels';

type Feedback = { tone: 'success' | 'error'; text: string } | null;

/** Solicitações de interesse (RF-07, RN-08) e adoções efetivadas (RF-08). */
export function AdoptionsPage() {
  // Atalhos do painel abrem a lista já filtrada (ex.: ?status=received).
  const [params] = useSearchParams();
  const linked = params.get('status');
  const initialStatus = linked && linked in REQUEST_STATUS_LABEL ? linked : undefined;
  const [view, setView] = useState<'requests' | 'adoptions'>('requests');
  return (
    <div className="space-y-6">
      <PageHeader
        title="Adoções"
        help={
          <p>
            Aqui você acompanha os pedidos de interesse recebidos pelo portal e as adoções já efetivadas. A adoção em si
            é efetivada na ficha do animal.
          </p>
        }
      />
      <ScrollTabs
        label="Seções de adoção"
        idPrefix="adoc-tab"
        panelPrefix="adoc-panel"
        tabs={[
          { id: 'requests', label: 'Solicitações de interesse' },
          { id: 'adoptions', label: 'Adoções efetivadas' },
        ]}
        active={view}
        onChange={setView}
      />
      <div role="tabpanel" id={`adoc-panel-${view}`} aria-labelledby={`adoc-tab-${view}`}>
        {view === 'requests' ? <RequestsView initialStatus={initialStatus} /> : <AdoptionsView />}
      </div>
    </div>
  );
}

/**
 * Pedidos de interesse. No pedido aprovado, a ação principal é registrar a adoção com aquela pessoa
 * (gestor) ou enviá-la para aprovação (voluntário): na ficha do animal, `onAdopt` abre o formulário
 * já vinculado ao pedido; fora dela, o botão leva à ficha com o pedido escolhido.
 */
export function RequestsView({
  animalId,
  onAdopt,
  initialStatus,
}: {
  animalId?: string;
  onAdopt?: (row: AdoptionRequestRow) => void;
  initialStatus?: string;
}) {
  const { data: profile } = useProfile();
  const isManager = profile?.role === 'manager';
  const [status, setStatus] = useState(initialStatus ?? (animalId ? '' : 'received'));
  const [page, setPage] = useState(0);
  const [intent, setIntent] = useState<{ row: AdoptionRequestRow; to: string } | null>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const list = useAdoptionRequests({ status, animalId, page });
  useClampPage(page, setPage, list);

  return (
    <div className="space-y-4">
      <Card className="max-w-sm">
        <Field label="Situação da solicitação">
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
              {Object.entries(REQUEST_STATUS_LABEL).map(([value, label]) => (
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
        <Spinner label="Carregando solicitações…" />
      ) : list.isError ? (
        <Alert tone="error">{toAppError(list.error).message}</Alert>
      ) : list.data.rows.length === 0 ? (
        <Card>Nenhuma solicitação encontrada.</Card>
      ) : (
        <>
          <ul className="space-y-3" aria-label="Solicitações de interesse">
            {list.data.rows.map((row) => (
              <li key={row.id}>
                <Card className="space-y-3 p-4">
                  <ItemHeader
                    title={row.contact_name ?? 'Contato removido'}
                    subtitle={
                      !animalId && (
                        <Link
                          to={`/app/animais/${row.animal_id}`}
                          className="text-brand-700 underline underline-offset-4"
                        >
                          {row.animal_name}
                        </Link>
                      )
                    }
                    aside={
                      <Badge
                        tone={row.status === 'approved' ? 'success' : row.status === 'rejected' ? 'danger' : 'neutral'}
                      >
                        {REQUEST_STATUS_LABEL[row.status]}
                      </Badge>
                    }
                  />
                  <DetailList
                    items={[
                      { label: 'E-mail', value: row.email || '—' },
                      { label: 'Telefone', value: row.phone || '—' },
                      { label: 'Recebida em', value: formatDateTime(row.created_at) },
                      row.message && {
                        label: 'Mensagem',
                        value: <span className="whitespace-pre-wrap">{row.message}</span>,
                      },
                      row.decision_reason && { label: 'Motivo', value: row.decision_reason },
                    ]}
                  />
                  {row.status === 'approved' && (
                    <p className="text-sm text-slate-700">
                      Pedido aprovado. O animal continua na vitrine até a adoção ser registrada.
                    </p>
                  )}
                  <RequestActions
                    row={row}
                    isManager={isManager}
                    onAdopt={onAdopt}
                    onTransition={(to) => setIntent({ row, to })}
                  />
                </Card>
              </li>
            ))}
          </ul>
          <Pager page={page} total={list.data.total} onChange={setPage} />
        </>
      )}
      {intent && (
        <TransitionDialog
          intent={intent}
          onClose={() => setIntent(null)}
          onDone={(text) => setFeedback({ tone: 'success', text })}
        />
      )}
    </div>
  );
}

/**
 * Ações do pedido em lugares fixos (B-42): a principal ocupa o espaço maior à esquerda, "Rejeitar
 * pedido" fica ao lado, e as demais (encerrar, voltar à análise) ficam no menu "Mais".
 */
export function RequestActions({
  row,
  isManager,
  onAdopt,
  onTransition,
}: {
  row: AdoptionRequestRow;
  isManager: boolean;
  onAdopt?: (row: AdoptionRequestRow) => void;
  onTransition: (to: string) => void;
}) {
  const transitions = requestTransitions(row.status, isManager);
  const adopt = row.status === 'approved';
  const primary = adopt ? null : (transitions.find((to) => to !== 'rejected' && to !== 'closed') ?? null);
  const reject = transitions.includes('rejected') ? 'rejected' : null;
  const rest = transitions.filter((to) => to !== primary && to !== reject);
  if (!adopt && !primary && !reject && rest.length === 0) return null;
  return (
    <div className="flex items-start gap-2">
      {adopt &&
        (onAdopt ? (
          <Button size="sm" className="flex-1" onClick={() => onAdopt(row)}>
            {adoptLabel(isManager)}
          </Button>
        ) : (
          <Link
            to={`/app/animais/${row.animal_id}`}
            state={{ tab: 'situacao', adoptRequestId: row.id }}
            className={buttonVariants({ size: 'sm', className: 'flex-1' })}
          >
            {adoptLabel(isManager)}
          </Link>
        ))}
      {primary && (
        <Button size="sm" className="flex-1" onClick={() => onTransition(primary)}>
          {transitionActionLabel(row.status, primary)}
        </Button>
      )}
      {reject && (
        <Button size="sm" variant="outline" className="flex-1" onClick={() => onTransition(reject)}>
          {transitionActionLabel(row.status, reject)}
        </Button>
      )}
      <MoreActions
        accessibleLabel={`Mais ações do pedido de ${row.contact_name ?? 'contato removido'}`}
        actions={rest.map((to) => ({
          key: to,
          label: transitionActionLabel(row.status, to),
          onSelect: () => onTransition(to),
        }))}
      />
    </div>
  );
}

const adoptLabel = (isManager: boolean) =>
  isManager ? 'Registrar adoção com esta pessoa' : 'Enviar adoção para aprovação';

function TransitionDialog({
  intent,
  onClose,
  onDone,
}: {
  intent: { row: AdoptionRequestRow; to: string };
  onClose: () => void;
  onDone: (text: string) => void;
}) {
  const transition = useTransitionRequest();
  const { row, to } = intent;
  const needsReason = transitionNeedsReason(row.status, to);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog
      open
      title={transitionActionLabel(row.status, to)}
      description={`Pedido de ${row.contact_name ?? 'contato removido'}: ${REQUEST_STATUS_LABEL[row.status]} → ${REQUEST_STATUS_LABEL[to]}. ${transitionConsequence(row.status, to)}`}
      onClose={onClose}
    >
      <form
        className="space-y-4"
        noValidate
        onSubmit={async (event) => {
          event.preventDefault();
          setError(null);
          if (needsReason && !reason.trim()) {
            setError('Informe o motivo.');
            return;
          }
          try {
            await transition.mutateAsync({ id: row.id, version: row.version, status: to, reason });
            onClose();
            onDone('Solicitação atualizada.');
          } catch (err) {
            setError(toAppError(err).message);
          }
        }}
      >
        {needsReason && (
          <Field label="Motivo" required>
            {(p) => <Input {...p} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />}
          </Field>
        )}
        {error && <Alert tone="error">{error}</Alert>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={transition.isPending}>
            Confirmar
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function AdoptionsView({ animalId }: { animalId?: string }) {
  const [page, setPage] = useState(0);
  const list = useAdoptions({ animalId, page });
  useClampPage(page, setPage, list);
  if (list.isPending) return <Spinner label="Carregando adoções…" />;
  if (list.isError) return <Alert tone="error">{toAppError(list.error).message}</Alert>;
  if (list.data.rows.length === 0) return <Card>Nenhuma adoção efetivada.</Card>;
  return (
    <div className="space-y-3">
      <ul className="space-y-3" aria-label="Adoções efetivadas">
        {list.data.rows.map((row) => (
          <li key={row.id}>
            <Card className="space-y-3 p-4">
              <ItemHeader
                title={
                  <Link to={`/app/animais/${row.animal_id}`} className="text-brand-700 underline underline-offset-4">
                    {row.animal_name}
                  </Link>
                }
                aside={<Badge tone="success">{ADOPTION_STATUS_LABEL[row.status] ?? row.status}</Badge>}
              />
              <DetailList
                items={[
                  { label: 'Efetivada em', value: formatDate(row.effective_on) },
                  // Dados do adotante: somente o gestor os recebe do backend.
                  row.adopter_name !== null && { label: 'Adotante', value: row.adopter_name },
                  row.adopter_name !== null && row.adopter_contact && { label: 'Contato', value: row.adopter_contact },
                  { label: 'Registrada por', value: row.created_by_name },
                  { label: 'Confirmada por', value: row.confirmed_by_name },
                  // Origem: só o gestor a recebe (o voluntário poderia correlacioná-la ao interessado).
                  row.from_request !== null && {
                    label: 'Origem',
                    value: row.from_request ? 'Solicitação de interesse' : 'Adoção externa ao portal',
                  },
                ]}
              />
            </Card>
          </li>
        ))}
      </ul>
      <Pager page={page} total={list.data.total} onChange={setPage} />
    </div>
  );
}
