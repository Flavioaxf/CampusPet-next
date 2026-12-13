import { useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Alert, Badge, Card, Spinner } from '@/components/ui/feedback';
import { Field, Input } from '@/components/ui/form';
import { ActionRow, PageHeader } from '@/components/ui/layout';
import { ScrollTabs } from '@/components/ui/tabs';
import { useProfile } from '@/features/auth/profile';
import { usePublication } from '@/features/approvals/api';
import { usePortalConfig } from '@/features/portal/api';
import { toAppError } from '@/lib/errors';
import { AnimalForm } from './AnimalForm';
import { useAnimal, useSetArchived, useUpdateAnimal, type AnimalDetail } from './api';
import { AnimalCostsTab } from '@/features/finance/AnimalCostsTab';
import { HealthTab } from './HealthTab';
import { HistoryTab } from './HistoryTab';
import {
  AGE_PRECISION_LABEL,
  CARE_MODE_LABEL,
  CARE_STATUS_LABEL,
  formatDate,
  formatDateTime,
  HEALTH_LABEL,
  SEX_LABEL,
  SPECIES_LABEL,
  type AgePrecision,
  type CareMode,
  type CareStatus,
  type HealthCondition,
  type Sex,
  type Species,
} from './labels';
import { PhotosTab } from './PhotosTab';
import { PublicationTab } from './PublicationTab';
import { SituationTab } from './SituationTab';
import type { AnimalFormInput } from './schemas';

const TABS = [
  { id: 'dados', label: 'Dados' },
  { id: 'saude', label: 'Saúde' },
  { id: 'fotos', label: 'Fotos' },
  { id: 'publicacao', label: 'Publicação' },
  { id: 'situacao', label: 'Situação e adoção' },
  { id: 'historico', label: 'Histórico' },
  { id: 'custos', label: 'Custos', managerOnly: true },
] as const;
type TabId = (typeof TABS)[number]['id'];

type Feedback = { tone: 'success' | 'error'; text: string } | null;

function toForm(a: AnimalDetail): AnimalFormInput {
  return {
    name: a.name,
    species: a.species as Species,
    sex: a.sex as Sex,
    coat: a.coat ?? '',
    estimatedBirthDate: a.estimated_birth_date ?? '',
    agePrecision: (a.age_precision as AgePrecision | null) ?? '',
    intakeDate: a.intake_date ?? '',
    careMode: a.care_mode as CareMode,
    healthCondition: a.health_condition as HealthCondition,
    locationNotes: a.location_notes ?? '',
    internalNotes: a.internal_notes ?? '',
    reason: '',
  };
}

export function AnimalDetailPage() {
  const { id = '' } = useParams();
  const location = useLocation();
  const animal = useAnimal(id);
  const { data: profile } = useProfile();
  // Aba inicial pedida pela navegação: Fotos depois de "Cadastrar e adicionar fotos"; Situação e
  // adoção a partir de um pedido aprovado (com o pedido já escolhido) ou de uma suspensão a revisar
  // no painel; Saúde a partir de um alerta de condição grave no painel.
  const navState = location.state as { tab?: TabId; adoptRequestId?: string } | null;
  const [tab, setTab] = useState<TabId>(
    navState?.tab === 'fotos' || navState?.tab === 'situacao' || navState?.tab === 'saude' ? navState.tab : 'dados',
  );
  // Rascunho e versão capturados juntos ao abrir a edição: uma atualização da consulta em segundo
  // plano não pode fazer valores antigos serem enviados com a versão nova.
  const [editing, setEditing] = useState<{ version: number; values: AnimalFormInput } | null>(null);
  // Ação e versão capturadas juntas ao abrir o diálogo: uma atualização concorrente não pode
  // inverter arquivar/restaurar nem trocar a versão esperada.
  const [archiveIntent, setArchiveIntent] = useState<{ archive: boolean; version: number } | null>(null);
  const [feedback, setFeedback] = useState<Feedback>(
    (location.state as { created?: boolean } | null)?.created ? { tone: 'success', text: 'Animal cadastrado.' } : null,
  );
  const update = useUpdateAnimal(id);

  if (animal.isPending) return <Spinner label="Carregando animal…" />;
  if (animal.isError) {
    return (
      <div className="space-y-4">
        <Alert tone="error">{toAppError(animal.error).message}</Alert>
        <Link to="/app/animais" className="text-sm text-brand-700 underline underline-offset-4">
          Voltar para animais
        </Link>
      </div>
    );
  }

  const a = animal.data;
  const archived = a.archived_at !== null;
  const isManager = profile?.role === 'manager';

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Link to="/app/animais" className="text-sm text-brand-700 underline underline-offset-4">
          Voltar para animais
        </Link>
        {/* B-42: a ação principal do registro fica no canto superior direito. Com o registro ativo, é
            editar os dados; arquivado, o gestor vê ali a restauração. Arquivar fica no fim da aba Dados. */}
        <PageHeader
          title={a.name}
          description={SPECIES_LABEL[a.species as Species]}
          actions={
            !archived ? (
              <Button
                variant="outline"
                onClick={() => {
                  setTab('dados');
                  setEditing({ version: a.version, values: toForm(a) });
                }}
                disabled={editing !== null}
              >
                Editar dados
              </Button>
            ) : isManager ? (
              <Button variant="outline" onClick={() => setArchiveIntent({ archive: false, version: a.version })}>
                Restaurar do arquivo
              </Button>
            ) : null
          }
        />
        <StatusSummary animal={a} />
      </div>

      {feedback && <Alert tone={feedback.tone}>{feedback.text}</Alert>}
      {archived && <Alert>Registro arquivado: consulta permitida; alterações exigem restauração pelo gestor.</Alert>}

      <ScrollTabs
        label="Seções do animal"
        idPrefix="tab"
        panelPrefix="panel"
        tabs={TABS.filter((t) => !('managerOnly' in t) || isManager)}
        active={tab}
        onChange={setTab}
      />

      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === 'dados' &&
          (editing ? (
            <Card>
              <AnimalForm
                defaultValues={editing.values}
                submitLabel="Salvar alterações"
                showReason
                onCancel={() => setEditing(null)}
                onSubmit={async (values) => {
                  setFeedback(null);
                  try {
                    await update.mutateAsync({ values, version: editing.version });
                    setEditing(null);
                    setFeedback({ tone: 'success', text: 'Dados atualizados.' });
                  } catch (err) {
                    setFeedback({ tone: 'error', text: toAppError(err).message });
                  }
                }}
              />
            </Card>
          ) : (
            <Card className="space-y-4">
              <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
                <Item label="Sexo" value={SEX_LABEL[a.sex as Sex]} />
                <Item label="Pelagem" value={a.coat ?? 'Não informada'} />
                <Item
                  label="Nascimento"
                  value={
                    a.estimated_birth_date
                      ? `${formatDate(a.estimated_birth_date)} (${AGE_PRECISION_LABEL[a.age_precision as AgePrecision]})`
                      : 'Não informado'
                  }
                />
                <Item label="Entrada" value={a.intake_date ? formatDate(a.intake_date) : 'Não informada'} />
                <Item label="Localização descritiva" value={a.location_notes ?? '—'} wide />
                <Item label="Observações internas" value={a.internal_notes ?? '—'} wide />
                <Item label="Cadastrado por" value={`${a.created_by_name} em ${formatDateTime(a.created_at)}`} />
                <Item label="Última alteração" value={`${a.updated_by_name} em ${formatDateTime(a.updated_at)}`} />
              </dl>
              {isManager && !archived && (
                <div className="border-t border-slate-200 pt-4">
                  <ActionRow>
                    <Button
                      variant="outline"
                      className="border-red-300 text-red-800 hover:bg-red-50"
                      onClick={() => setArchiveIntent({ archive: true, version: a.version })}
                    >
                      Arquivar registro
                    </Button>
                  </ActionRow>
                </div>
              )}
            </Card>
          ))}
        {tab === 'saude' && <HealthTab animalId={id} archived={archived} />}
        {tab === 'fotos' && <PhotosTab animalId={id} archived={archived} canRetire={isManager} />}
        {tab === 'publicacao' && <PublicationTab animal={a} isManager={isManager} />}
        {tab === 'situacao' && (
          <SituationTab animal={a} isManager={isManager} adoptRequestId={navState?.adoptRequestId} />
        )}
        {tab === 'historico' && <HistoryTab animalId={id} />}
        {tab === 'custos' && isManager && <AnimalCostsTab animalId={id} />}
      </div>

      {isManager && archiveIntent && (
        <ArchiveDialog
          animalId={a.id}
          intent={archiveIntent}
          onClose={() => setArchiveIntent(null)}
          onDone={(text) => setFeedback({ tone: 'success', text })}
        />
      )}
    </div>
  );
}

/**
 * Situação, disponibilidade e visibilidade efetiva aparecem separadas (06 §4): o animal pode estar
 * em acompanhamento e disponível, mas fora da vitrine (não publicado ou inelegível).
 */
function StatusSummary({ animal: a }: { animal: AnimalDetail }) {
  const pub = usePublication(a.id);
  // A vitrine pública também depende das chaves do portal e da vitrine (portal_showcase).
  const portal = usePortalConfig();
  const archived = a.archived_at !== null;
  const reasons = [
    archived && 'registro arquivado',
    a.care_status !== 'in_care' && CARE_STATUS_LABEL[a.care_status as CareStatus].toLowerCase(),
    !a.adoption_available && 'indisponível para adoção',
    a.health_condition === 'critical' && 'saúde em estado crítico',
    a.publication_suspended && 'exposição suspensa',
  ].filter(Boolean) as string[];
  const published = pub.data?.published ?? false;
  const eligible = published && pub.data?.exposable === true;
  const portalOn = portal.data?.portal_enabled === true && portal.data.sections.showcase;
  const visible = eligible && portalOn;
  return (
    <dl className="grid gap-3 sm:grid-cols-3" aria-label="Situação atual">
      <div className="rounded-xl border border-slate-200 bg-white p-3">
        <dt className="text-xs font-bold uppercase tracking-wide text-slate-600">Situação</dt>
        <dd className="space-y-1">
          <span className="block font-semibold">
            {archived ? 'Arquivado' : CARE_STATUS_LABEL[a.care_status as CareStatus]}
          </span>
          <span className="block text-sm text-slate-700">{CARE_MODE_LABEL[a.care_mode as CareMode]}</span>
          <span className="block text-sm text-slate-700">
            Saúde: {HEALTH_LABEL[a.health_condition as HealthCondition]}
          </span>
          {a.publication_suspended && <Badge tone="warning">Exposição suspensa</Badge>}
        </dd>
      </div>
      <div className="rounded-xl border border-slate-200 bg-white p-3">
        <dt className="text-xs font-bold uppercase tracking-wide text-slate-600">Disponibilidade</dt>
        <dd>
          <Badge tone={a.adoption_available ? 'success' : 'neutral'}>
            {a.adoption_available ? 'Disponível para adoção' : 'Indisponível para adoção'}
          </Badge>
        </dd>
      </div>
      <div className="rounded-xl border border-slate-200 bg-white p-3">
        <dt className="text-xs font-bold uppercase tracking-wide text-slate-600">Visibilidade no portal</dt>
        <dd className="space-y-1">
          {pub.isPending || (eligible && portal.isPending) ? (
            <span className="text-sm text-slate-600">Carregando…</span>
          ) : pub.isError || (eligible && portal.isError) ? (
            <span className="text-sm text-slate-700">Não foi possível carregar.</span>
          ) : (
            <>
              <Badge tone={visible ? 'success' : 'neutral'}>{visible ? 'Na vitrine' : 'Fora da vitrine'}</Badge>
              <span className="block text-sm text-slate-700">
                {visible
                  ? 'Visitantes podem ver este animal na vitrine.'
                  : eligible
                    ? 'Publicado, mas o portal ou a vitrine está desligado.'
                    : !published
                      ? 'Não publicado.'
                      : `Motivo: ${reasons.join(', ') || 'não elegível'}.`}
              </span>
            </>
          )}
        </dd>
      </div>
    </dl>
  );
}

function Item({ label, value, wide }: { label: string; value: string; wide?: boolean }) {
  return (
    <div className={wide ? 'sm:col-span-2' : undefined}>
      <dt className="text-sm font-medium text-slate-600">{label}</dt>
      <dd className="whitespace-pre-wrap break-words">{value}</dd>
    </div>
  );
}

function ArchiveDialog({
  animalId,
  intent,
  onClose,
  onDone,
}: {
  animalId: string;
  intent: { archive: boolean; version: number };
  onClose: () => void;
  onDone: (text: string) => void;
}) {
  const { archive, version } = intent;
  const setArchived = useSetArchived(animalId);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  return (
    <Dialog
      open
      title={archive ? 'Arquivar animal' : 'Restaurar animal'}
      description={
        archive
          ? 'Arquivar tira o registro do fluxo de trabalho, sem apagar nada: o histórico é preservado e o animal sai da vitrine. Não registra óbito nem adoção; para isso, use a aba Situação e adoção.'
          : 'Restaurar devolve o registro ao fluxo de trabalho. Não altera a situação do animal nem o republica.'
      }
      onClose={onClose}
    >
      <form
        className="space-y-4"
        noValidate
        onSubmit={async (event) => {
          event.preventDefault();
          setError(null);
          if (!reason.trim()) {
            setError('Informe o motivo.');
            return;
          }
          try {
            await setArchived.mutateAsync({ archived: archive, version, reason });
            setReason('');
            onClose();
            onDone(archive ? 'Animal arquivado.' : 'Animal restaurado.');
          } catch (err) {
            setError(toAppError(err).message);
          }
        }}
      >
        <Field label="Motivo" required error={error ?? undefined}>
          {(p) => <Input {...p} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />}
        </Field>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" variant={archive ? 'destructive' : 'primary'} disabled={setArchived.isPending}>
            {archive ? 'Confirmar arquivamento' : 'Confirmar restauração'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
