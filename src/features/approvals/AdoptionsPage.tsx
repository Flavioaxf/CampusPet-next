import { useState } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Alert, Badge, Card, Spinner } from '@/components/ui/feedback';
import { Field, Input, Select } from '@/components/ui/form';
import { useProfile } from '@/features/auth/profile';
import { formatDate, formatDateTime } from '@/features/animals/labels';
import { toAppError } from '@/lib/errors';
import { useAdoptionRequests, useAdoptions, useClampPage, useTransitionRequest, type AdoptionRequestRow } from './api';
import { Pager } from './ApprovalsPage';
import {
  ADOPTION_STATUS_LABEL,
  REQUEST_STATUS_LABEL,
  requestTransitions,
  TRANSITION_ACTION_LABEL,
  transitionNeedsReason,
} from './labels';

type Feedback = { tone: 'success' | 'error'; text: string } | null;

/** Solicitações de interesse (RF-07, RN-08) e adoções efetivadas (RF-08). */
export function AdoptionsPage() {
  const [view, setView] = useState<'requests' | 'adoptions'>('requests');
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Adoções</h1>
        <p className="text-sm text-slate-600">
          Acompanhe as solicitações de interesse e as adoções efetivadas. A efetivação é feita na página do animal.
        </p>
      </div>
      <div role="tablist" aria-label="Seções de adoção" className="flex flex-wrap gap-1 border-b border-slate-200">
        {(
          [
            ['requests', 'Solicitações de interesse'],
            ['adoptions', 'Adoções efetivadas'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={view === id}
            onClick={() => setView(id)}
            className={
              view === id
                ? 'min-h-11 border-b-2 border-brand-700 px-4 text-sm font-medium text-brand-800'
                : 'min-h-11 px-4 text-sm text-slate-700 hover:text-slate-900'
            }
          >
            {label}
          </button>
        ))}
      </div>
      <div role="tabpanel">{view === 'requests' ? <RequestsView /> : <AdoptionsView />}</div>
    </div>
  );
}

export function RequestsView({ animalId }: { animalId?: string }) {
  const { data: profile } = useProfile();
  const isManager = profile?.role === 'manager';
  const [status, setStatus] = useState(animalId ? '' : 'received');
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
                <Card className="space-y-2 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-medium">
                      {row.contact_name ?? 'Contato removido'}
                      {!animalId && (
                        <>
                          {' · '}
                          <Link
                            to={`/app/animais/${row.animal_id}`}
                            className="text-brand-700 underline underline-offset-4"
                          >
                            {row.animal_name}
                          </Link>
                        </>
                      )}
                    </p>
                    <Badge
                      tone={row.status === 'approved' ? 'success' : row.status === 'rejected' ? 'danger' : 'neutral'}
                    >
                      {REQUEST_STATUS_LABEL[row.status]}
                    </Badge>
                  </div>
                  <p className="text-sm text-slate-700">
                    {[row.email, row.phone].filter(Boolean).join(' · ') || 'Sem contato'} · recebida em{' '}
                    {formatDateTime(row.created_at)}
                  </p>
                  {row.message && <p className="whitespace-pre-wrap text-sm">{row.message}</p>}
                  {row.decision_reason && <p className="text-sm text-slate-600">Motivo: {row.decision_reason}</p>}
                  <div className="flex flex-wrap gap-2">
                    {requestTransitions(row.status, isManager).map((to) => (
                      <Button key={to} size="sm" variant="outline" onClick={() => setIntent({ row, to })}>
                        {TRANSITION_ACTION_LABEL[to]}
                      </Button>
                    ))}
                  </div>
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
      title={TRANSITION_ACTION_LABEL[to] ?? 'Alterar solicitação'}
      description={`Solicitação de ${row.contact_name ?? 'contato removido'}: ${REQUEST_STATUS_LABEL[row.status]} → ${REQUEST_STATUS_LABEL[to]}.`}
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
            <Card className="space-y-1 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-medium">
                  <Link to={`/app/animais/${row.animal_id}`} className="text-brand-700 underline underline-offset-4">
                    {row.animal_name}
                  </Link>{' '}
                  · efetivada em {formatDate(row.effective_on)}
                </p>
                <Badge tone="success">{ADOPTION_STATUS_LABEL[row.status] ?? row.status}</Badge>
              </div>
              {/* Dados do adotante: somente o gestor os recebe do backend. */}
              {row.adopter_name !== null && (
                <p className="text-sm">
                  Adotante: {row.adopter_name}
                  {row.adopter_contact && <> · {row.adopter_contact}</>}
                </p>
              )}
              <p className="text-sm text-slate-600">
                Registrada por {row.created_by_name} · confirmada por {row.confirmed_by_name}
                {/* Origem: só o gestor a recebe (o voluntário poderia correlacioná-la ao interessado). */}
                {row.from_request === null
                  ? ''
                  : row.from_request
                    ? ' · a partir de solicitação de interesse'
                    : ' · adoção externa ao portal'}
              </p>
            </Card>
          </li>
        ))}
      </ul>
      <Pager page={page} total={list.data.total} onChange={setPage} />
    </div>
  );
}
