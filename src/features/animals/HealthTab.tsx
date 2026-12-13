import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Alert, Badge, Card, Spinner } from '@/components/ui/feedback';
import { DetailList, ItemHeader, type Detail } from '@/components/ui/layout';
import { Field, Input, Select, Textarea } from '@/components/ui/form';
import { toAppError } from '@/lib/errors';
import { useCreateHealthEvent, useHealthEvents, useReviseHealthEvent, type HealthEventRow } from './api';
import { formatDate, formatDateTime, HEALTH_EVENT_LABEL, HEALTH_EVENT_TYPES, type HealthEventType } from './labels';
import { healthDetails, healthEventSchema, type HealthEventFormInput, type HealthEventFormOutput } from './schemas';

const EMPTY: HealthEventFormInput = {
  eventType: 'vaccination',
  occurredOn: '',
  description: '',
  vaccineName: '',
  productOrProcedure: '',
  nextOn: '',
  weightKg: '',
  performed: 'yes',
  notes: '',
  consultationReason: '',
  professional: '',
  endOn: '',
  reason: '',
};

function str(v: unknown) {
  return typeof v === 'string' ? v : '';
}

function fromEvent(e: HealthEventRow): HealthEventFormInput {
  const d = (e.details ?? {}) as Record<string, unknown>;
  return {
    ...EMPTY,
    eventType: e.event_type as HealthEventType,
    occurredOn: e.occurred_on ?? '',
    description: e.description ?? '',
    vaccineName: str(d.vaccine_name),
    productOrProcedure: str(d.product_or_procedure),
    nextOn: str(d.next_dose_on) || str(d.next_application_on),
    weightKg: typeof d.weight_kg === 'number' ? String(d.weight_kg) : '',
    performed: d.performed === false ? 'no' : 'yes',
    notes: str(d.notes),
    consultationReason: str(d.reason),
    professional: str(d.professional),
    endOn: str(d.end_on),
  };
}

function summary(e: HealthEventRow) {
  const d = (e.details ?? {}) as Record<string, unknown>;
  switch (e.event_type) {
    case 'vaccination':
      return `${str(d.vaccine_name)}${d.next_dose_on ? ` · próxima dose ${formatDate(str(d.next_dose_on))}` : ''}`;
    case 'deworming':
      return `${str(d.product_or_procedure)}${d.next_application_on ? ` · próxima ${formatDate(str(d.next_application_on))}` : ''}`;
    case 'weight':
      return `${String(d.weight_kg).replace('.', ',')} kg`;
    case 'neutering':
      return `${d.performed ? 'Realizada' : 'Não realizada'}${d.notes ? ` · ${str(d.notes)}` : ''}`;
    case 'consultation':
      return `${str(d.reason)}${d.professional ? ` · ${str(d.professional)}` : ''}`;
    case 'treatment':
      return d.end_on ? `Término em ${formatDate(str(d.end_on))}` : 'Em andamento ou sem término informado';
    default:
      return '';
  }
}

/** Dados do evento em rótulo e valor (B-42): cada tipo tem os seus campos, sempre na mesma ordem. */
function eventDetailItems(e: HealthEventRow): Detail[] {
  const d = (e.details ?? {}) as Record<string, unknown>;
  switch (e.event_type) {
    case 'vaccination':
      return [
        { label: 'Vacina', value: str(d.vaccine_name) },
        d.next_dose_on ? { label: 'Próxima dose', value: formatDate(str(d.next_dose_on)) } : null,
      ];
    case 'deworming':
      return [
        { label: 'Produto', value: str(d.product_or_procedure) },
        d.next_application_on ? { label: 'Próxima aplicação', value: formatDate(str(d.next_application_on)) } : null,
      ];
    case 'weight':
      return [{ label: 'Peso', value: `${String(d.weight_kg).replace('.', ',')} kg` }];
    case 'neutering':
      return [
        { label: 'Castração', value: d.performed ? 'Realizada' : 'Não realizada' },
        d.notes ? { label: 'Observações', value: str(d.notes) } : null,
      ];
    case 'consultation':
      return [
        { label: 'Motivo da consulta', value: str(d.reason) },
        d.professional ? { label: 'Profissional', value: str(d.professional) } : null,
      ];
    case 'treatment':
      return [{ label: 'Término', value: d.end_on ? formatDate(str(d.end_on)) : 'Em andamento ou não informado' }];
    default:
      return [];
  }
}

export function HealthTab({ animalId, archived }: { animalId: string; archived: boolean }) {
  const events = useHealthEvents(animalId);
  const [creating, setCreating] = useState(false);
  const [revising, setRevising] = useState<HealthEventRow | null>(null);
  const [showVersions, setShowVersions] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
        <p className="text-sm text-slate-600">
          Registros de cuidados realizados. O sistema não diagnostica nem prescreve; o prontuário não é publicado.
        </p>
        {!archived && (
          <div className="flex justify-end">
            <Button onClick={() => setCreating(true)}>Registrar evento</Button>
          </div>
        )}
      </div>
      {feedback && <Alert tone="success">{feedback}</Alert>}

      {events.isPending ? (
        <Spinner label="Carregando histórico de saúde…" />
      ) : events.isError ? (
        <Alert tone="error">{toAppError(events.error).message}</Alert>
      ) : events.data.length === 0 ? (
        <Card>Nenhum evento de saúde registrado.</Card>
      ) : (
        <ol className="space-y-3" aria-label="Eventos de saúde em ordem cronológica">
          {events.data
            .filter((e) => e.is_current)
            .map((e) => {
              const versions = events.data.filter((v) => v.root_id === e.root_id && v.id !== e.id);
              return (
                <li key={e.id}>
                  <Card className="space-y-2 p-4">
                    <ItemHeader
                      title={HEALTH_EVENT_LABEL[e.event_type as HealthEventType]}
                      subtitle={
                        <>
                          {e.event_type === 'treatment' ? 'Início em ' : ''}
                          {e.occurred_on ? formatDate(e.occurred_on) : 'Data não informada'}
                        </>
                      }
                      aside={
                        <>
                          {e.can_revise && (
                            <Button variant="outline" size="sm" onClick={() => setRevising(e)}>
                              Corrigir
                              <span className="sr-only"> {HEALTH_EVENT_LABEL[e.event_type as HealthEventType]}</span>
                            </Button>
                          )}
                          {versions.length > 0 && <Badge tone="warning">Corrigido</Badge>}
                        </>
                      }
                    />
                    <DetailList
                      items={[
                        ...eventDetailItems(e),
                        e.description && {
                          label: 'Descrição',
                          value: <span className="whitespace-pre-wrap">{e.description}</span>,
                        },
                        e.reason && { label: 'Motivo da correção', value: e.reason },
                        { label: 'Registrado por', value: e.author_name },
                        { label: 'Registrado em', value: formatDateTime(e.created_at) },
                      ]}
                    />
                    {versions.length > 0 && (
                      <div>
                        <Button
                          variant="link"
                          aria-expanded={showVersions === e.root_id}
                          onClick={() => setShowVersions(showVersions === e.root_id ? null : e.root_id)}
                        >
                          {showVersions === e.root_id ? 'Ocultar versões anteriores' : 'Ver versões anteriores'}
                        </Button>
                        {showVersions === e.root_id && (
                          <ul className="mt-2 space-y-2 border-l-2 border-slate-200 pl-3">
                            {versions.map((v) => (
                              <li key={v.id}>
                                <DetailList
                                  className="text-slate-700"
                                  items={[
                                    {
                                      label: 'Data',
                                      value: v.occurred_on ? formatDate(v.occurred_on) : 'Data não informada',
                                    },
                                    { label: 'Registro', value: summary(v) },
                                    { label: 'Motivo', value: v.reason ?? 'Registro original' },
                                    { label: 'Por', value: `${v.author_name}, ${formatDateTime(v.created_at)}` },
                                  ]}
                                />
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </Card>
                </li>
              );
            })}
        </ol>
      )}

      <HealthEventDialog
        key={revising?.id ?? (creating ? 'new' : 'closed')}
        open={creating || revising !== null}
        animalId={animalId}
        revising={revising}
        onClose={() => {
          setCreating(false);
          setRevising(null);
        }}
        onDone={(text) => setFeedback(text)}
      />
    </div>
  );
}

function HealthEventDialog({
  open,
  animalId,
  revising,
  onClose,
  onDone,
}: {
  open: boolean;
  animalId: string;
  revising: HealthEventRow | null;
  onClose: () => void;
  onDone: (text: string) => void;
}) {
  const create = useCreateHealthEvent(animalId);
  const revise = useReviseHealthEvent(animalId);
  const [error, setError] = useState<string | null>(null);
  const form = useForm<HealthEventFormInput, unknown, HealthEventFormOutput>({
    resolver: zodResolver(healthEventSchema),
    defaultValues: revising ? fromEvent(revising) : EMPTY,
  });
  const errors = form.formState.errors;
  const type = useWatch({ control: form.control, name: 'eventType' });

  const onSubmit = form.handleSubmit(async (v) => {
    setError(null);
    const input = {
      eventType: v.eventType,
      occurredOn: v.occurredOn,
      description: v.description,
      details: healthDetails(v),
    };
    try {
      if (revising) {
        if (!v.reason) {
          form.setError('reason', { message: 'Informe o motivo da correção.' });
          return;
        }
        await revise.mutateAsync({ ...input, eventId: revising.id, reason: v.reason });
        onDone('Correção registrada; a versão anterior foi preservada.');
      } else {
        await create.mutateAsync(input);
        onDone('Evento de saúde registrado.');
      }
      onClose();
    } catch (err) {
      setError(toAppError(err).message);
    }
  });

  return (
    <Dialog open={open} title={revising ? 'Corrigir evento de saúde' : 'Registrar evento de saúde'} onClose={onClose}>
      <form onSubmit={onSubmit} noValidate className="max-h-[70dvh] space-y-4 overflow-y-auto pr-1">
        {error && <Alert tone="error">{error}</Alert>}
        <Field label="Tipo" required>
          {(p) => (
            <Select {...p} disabled={Boolean(revising)} {...form.register('eventType')}>
              {HEALTH_EVENT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {HEALTH_EVENT_LABEL[t]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field
          label={type === 'treatment' ? 'Data de início' : 'Data'}
          required={type !== 'neutering'}
          error={errors.occurredOn?.message}
          hint={type === 'neutering' ? 'Opcional, se desconhecida.' : undefined}
        >
          {(p) => <Input {...p} type="date" {...form.register('occurredOn')} />}
        </Field>

        {type === 'vaccination' && (
          <Field label="Vacina" required error={errors.vaccineName?.message}>
            {(p) => <Input {...p} {...form.register('vaccineName')} />}
          </Field>
        )}
        {type === 'deworming' && (
          <Field label="Produto ou procedimento" required error={errors.productOrProcedure?.message}>
            {(p) => <Input {...p} {...form.register('productOrProcedure')} />}
          </Field>
        )}
        {(type === 'vaccination' || type === 'deworming') && (
          <Field
            label={type === 'vaccination' ? 'Próxima dose' : 'Próxima aplicação'}
            error={errors.nextOn?.message}
            hint="Opcional."
          >
            {(p) => <Input {...p} type="date" {...form.register('nextOn')} />}
          </Field>
        )}
        {type === 'weight' && (
          <Field label="Peso (kg)" required error={errors.weightKg?.message}>
            {(p) => <Input {...p} inputMode="decimal" {...form.register('weightKg')} />}
          </Field>
        )}
        {type === 'neutering' && (
          <>
            <Field label="Realizada?" required error={errors.performed?.message}>
              {(p) => (
                <Select {...p} {...form.register('performed')}>
                  <option value="yes">Sim</option>
                  <option value="no">Não</option>
                </Select>
              )}
            </Field>
            <Field label="Observações" error={errors.notes?.message}>
              {(p) => <Input {...p} {...form.register('notes')} />}
            </Field>
          </>
        )}
        {type === 'consultation' && (
          <>
            <Field label="Motivo ou registro do atendimento" required error={errors.consultationReason?.message}>
              {(p) => <Input {...p} {...form.register('consultationReason')} />}
            </Field>
            <Field label="Profissional" error={errors.professional?.message} hint="Opcional.">
              {(p) => <Input {...p} {...form.register('professional')} />}
            </Field>
          </>
        )}
        {type === 'treatment' && (
          <Field label="Término" error={errors.endOn?.message} hint="Opcional; não anterior ao início.">
            {(p) => <Input {...p} type="date" {...form.register('endOn')} />}
          </Field>
        )}
        <Field
          label={type === 'treatment' ? 'Descrição do tratamento' : 'Descrição'}
          required={type === 'treatment'}
          error={errors.description?.message}
        >
          {(p) => <Textarea {...p} rows={3} {...form.register('description')} />}
        </Field>
        {revising && (
          <Field label="Motivo da correção" required error={errors.reason?.message}>
            {(p) => <Input {...p} {...form.register('reason')} />}
          </Field>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={form.formState.isSubmitting}>
            {revising ? 'Salvar correção' : 'Registrar'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
