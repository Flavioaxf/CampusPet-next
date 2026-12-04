import { useState } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Alert, Card } from '@/components/ui/feedback';
import { Field, Input, Select, Textarea } from '@/components/ui/form';
import {
  useAdoptionRequests,
  useConfirmAdoption,
  useConfirmDeath,
  useIntentKey,
  useLiftSuspension,
  usePublication,
  useSubmitApproval,
} from '@/features/approvals/api';
import { AdoptionsView, RequestsView } from '@/features/approvals/AdoptionsPage';
import { toAppError } from '@/lib/errors';
import type { AnimalDetail } from './api';
import { institutionToday } from './labels';

type Feedback = { tone: 'success' | 'error'; text: string } | null;

/**
 * Situação do animal: óbito e adoção (RF-05, RF-08), suspensão preventiva (RN-06), interesses e
 * adoções. Gestor efetiva diretamente; voluntário envia proposta à central de pendências.
 */
export function SituationTab({ animal, isManager }: { animal: AnimalDetail; isManager: boolean }) {
  const [form, setForm] = useState<'none' | 'death' | 'adoption' | 'lift'>('none');
  const [feedback, setFeedback] = useState<Feedback>(null);
  const pub = usePublication(animal.id);
  const active = animal.care_status === 'in_care' && animal.archived_at === null;
  const done = (text: string) => {
    setForm('none');
    setFeedback({ tone: 'success', text });
  };

  return (
    <div className="space-y-6">
      {feedback && <Alert tone={feedback.tone}>{feedback.text}</Alert>}
      {animal.publication_suspended && (
        <Alert>
          Exposição pública suspensa preventivamente.{' '}
          {pub.data?.pending_death
            ? 'Há registro de óbito aguardando decisão.'
            : 'A suspensão permanece até revisão explícita do gestor.'}
        </Alert>
      )}

      {active && (
        <Card className="space-y-3">
          <h2 className="text-lg font-semibold">Registrar mudança de situação</h2>
          <p className="text-sm text-slate-600">
            {isManager
              ? 'Como gestor, a efetivação é imediata e auditada.'
              : 'Sua proposta vai para a central de pendências; nada é efetivado antes da decisão do gestor.'}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setForm('adoption')}>
              {isManager ? 'Registrar adoção' : 'Propor adoção'}
            </Button>
            <Button variant="outline" onClick={() => setForm('death')}>
              {isManager ? 'Registrar óbito' : 'Comunicar óbito'}
            </Button>
            {isManager && animal.publication_suspended && !pub.data?.pending_death && (
              <Button variant="outline" onClick={() => setForm('lift')}>
                Remover suspensão preventiva
              </Button>
            )}
          </div>
        </Card>
      )}

      {form === 'death' && (
        <DeathForm animalId={animal.id} isManager={isManager} onCancel={() => setForm('none')} onDone={done} />
      )}
      {form === 'adoption' && (
        <AdoptionForm animalId={animal.id} isManager={isManager} onCancel={() => setForm('none')} onDone={done} />
      )}
      {form === 'lift' && <LiftForm animal={animal} onCancel={() => setForm('none')} onDone={done} />}

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Solicitações de interesse</h2>
        <RequestsView animalId={animal.id} />
      </section>
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Adoções</h2>
        <AdoptionsView animalId={animal.id} />
      </section>
    </div>
  );
}

type FormProps = { animalId: string; isManager: boolean; onCancel: () => void; onDone: (text: string) => void };

function DeathForm({ animalId, isManager, onCancel, onDone }: FormProps) {
  const [unknownDate, setUnknownDate] = useState(false);
  const [occurredOn, setOccurredOn] = useState(institutionToday());
  const [cause, setCause] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const confirm = useConfirmDeath(animalId);
  const submit = useSubmitApproval();
  const intent = useIntentKey();

  return (
    <Card>
      <form
        className="space-y-4"
        noValidate
        onSubmit={async (event) => {
          event.preventDefault();
          setError(null);
          const payload = {
            occurred_on: unknownDate ? null : occurredOn || null,
            cause: cause.trim() || null,
            notes: notes.trim() || null,
          };
          const key = intent.keyFor(payload);
          try {
            if (isManager) {
              await confirm.mutateAsync({ payload, key });
              intent.reset();
              onDone('Óbito registrado. O animal foi retirado da exposição e os interesses abertos foram encerrados.');
            } else {
              await submit.mutateAsync({ type: 'death', animalId, payload, key });
              intent.reset();
              onDone('Comunicação enviada. A exposição pública foi suspensa até a decisão do gestor.');
            }
          } catch (err) {
            setError(toAppError(err).message);
          }
        }}
      >
        <h3 className="font-semibold">{isManager ? 'Registrar óbito' : 'Comunicar óbito'}</h3>
        <Field label="Data do óbito" hint="Não pode ser futura.">
          {(p) => (
            <Input
              {...p}
              type="date"
              max={institutionToday()}
              disabled={unknownDate}
              value={occurredOn}
              onChange={(e) => setOccurredOn(e.target.value)}
            />
          )}
        </Field>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="size-5"
            checked={unknownDate}
            onChange={(e) => setUnknownDate(e.target.checked)}
          />
          Data desconhecida
        </label>
        <Field label="Causa (se conhecida)">
          {(p) => <Input {...p} maxLength={500} value={cause} onChange={(e) => setCause(e.target.value)} />}
        </Field>
        <Field label="Observações">
          {(p) => <Textarea {...p} maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} />}
        </Field>
        {error && <Alert tone="error">{error}</Alert>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={onCancel}>
            Cancelar
          </Button>
          <Button type="submit" variant="destructive" disabled={confirm.isPending || submit.isPending}>
            {isManager ? 'Confirmar óbito' : 'Enviar para aprovação'}
          </Button>
        </div>
      </form>
    </Card>
  );
}

function AdoptionForm({ animalId, isManager, onCancel, onDone }: FormProps) {
  const approved = useAdoptionRequests({ status: 'approved', animalId, page: 0 });
  // Origem escolhida explicitamente; a solicitação é fixada (id e versão observada) no momento da
  // escolha, sem ser resolvida de novo na lista em cache ao enviar (04 §4.1).
  const [origin, setOrigin] = useState<'' | 'external' | { id: string; version: number; label: string }>('');
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const [effectiveOn, setEffectiveOn] = useState(institutionToday());
  const [error, setError] = useState<string | null>(null);
  const confirm = useConfirmAdoption(animalId);
  const submit = useSubmitApproval();
  const intent = useIntentKey();
  const requests = approved.data?.rows ?? [];

  return (
    <Card>
      <form
        className="space-y-4"
        noValidate
        onSubmit={async (event) => {
          event.preventDefault();
          setError(null);
          if (origin === '') {
            setError('Escolha a origem da adoção.');
            return;
          }
          if (!name.trim() || !contact.trim() || !effectiveOn) {
            setError('Informe nome e contato do adotante e a data de efetivação.');
            return;
          }
          const request = origin === 'external' ? null : origin;
          const payload = {
            adopter_name: name.trim(),
            adopter_contact: contact.trim(),
            effective_on: effectiveOn,
            request_id: request?.id ?? null,
          };
          const key = intent.keyFor({ payload, version: request?.version ?? null });
          try {
            if (isManager) {
              await confirm.mutateAsync({ payload, requestVersion: request?.version ?? null, key });
              intent.reset();
              onDone('Adoção efetivada. O animal foi despublicado e as demais solicitações foram encerradas.');
            } else {
              await submit.mutateAsync({
                type: 'adoption',
                animalId,
                payload,
                key,
                expectedVersion: request?.version ?? null,
              });
              intent.reset();
              onDone('Proposta de adoção enviada para aprovação do gestor.');
            }
          } catch (err) {
            setError(toAppError(err).message);
          }
        }}
      >
        <h3 className="font-semibold">{isManager ? 'Registrar adoção' : 'Propor adoção'}</h3>
        <Field label="Origem" required hint="Solicitações precisam estar aprovadas para serem vinculadas.">
          {(p) => (
            <Select
              {...p}
              value={typeof origin === 'object' ? origin.id : origin}
              onChange={(e) => {
                const value = e.target.value;
                if (value === '' || value === 'external') {
                  setOrigin(value);
                  return;
                }
                const r = requests.find((x) => x.id === value);
                if (!r) return;
                const label = `Solicitação aprovada de ${r.contact_name ?? 'contato removido'}`;
                setOrigin({ id: r.id, version: r.version, label });
                setName(r.contact_name ?? '');
                setContact(r.email ?? r.phone ?? '');
              }}
            >
              <option value="">Selecione…</option>
              <option value="external">Adoção externa ao portal</option>
              {/* A solicitação escolhida continua exibida mesmo se sair da lista atualizada. */}
              {typeof origin === 'object' && !requests.some((r) => r.id === origin.id) && (
                <option value={origin.id}>{origin.label}</option>
              )}
              {requests.map((r) => (
                <option key={r.id} value={r.id}>
                  Solicitação aprovada de {r.contact_name ?? 'contato removido'}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nome do adotante" required>
            {(p) => <Input {...p} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />}
          </Field>
          <Field label="Contato do adotante" required>
            {(p) => <Input {...p} maxLength={200} value={contact} onChange={(e) => setContact(e.target.value)} />}
          </Field>
          <Field label="Data de efetivação" required>
            {(p) => (
              <Input
                {...p}
                type="date"
                max={institutionToday()}
                value={effectiveOn}
                onChange={(e) => setEffectiveOn(e.target.value)}
              />
            )}
          </Field>
        </div>
        {error && <Alert tone="error">{error}</Alert>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={onCancel}>
            Cancelar
          </Button>
          <Button type="submit" disabled={confirm.isPending || submit.isPending}>
            {isManager ? 'Confirmar adoção' : 'Enviar para aprovação'}
          </Button>
        </div>
      </form>
    </Card>
  );
}

function LiftForm({
  animal,
  onCancel,
  onDone,
}: {
  animal: AnimalDetail;
  onCancel: () => void;
  onDone: (text: string) => void;
}) {
  const lift = useLiftSuspension(animal.id);
  const [version] = useState(animal.version);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  return (
    <Card>
      <form
        className="space-y-4"
        noValidate
        onSubmit={async (event) => {
          event.preventDefault();
          setError(null);
          if (!reason.trim()) {
            setError('Informe o motivo da revisão.');
            return;
          }
          try {
            await lift.mutateAsync({ version, reason });
            onDone('Suspensão removida. A publicação não é refeita automaticamente; revise-a na aba Publicação.');
          } catch (err) {
            setError(toAppError(err).message);
          }
        }}
      >
        <h3 className="font-semibold">Remover suspensão preventiva</h3>
        <p className="text-sm text-slate-600">
          Confirme que o animal segue elegível. A remoção não republica o animal. Veja também a{' '}
          <Link to="/app/pendencias" className="text-brand-700 underline underline-offset-4">
            central de pendências
          </Link>
          .
        </p>
        <Field label="Motivo" required>
          {(p) => <Input {...p} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />}
        </Field>
        {error && <Alert tone="error">{error}</Alert>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={onCancel}>
            Cancelar
          </Button>
          <Button type="submit" disabled={lift.isPending}>
            Confirmar remoção
          </Button>
        </div>
      </form>
    </Card>
  );
}
