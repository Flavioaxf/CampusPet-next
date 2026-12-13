import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Alert, Badge, Card, Spinner } from '@/components/ui/feedback';
import { DetailList } from '@/components/ui/layout';
import { Field, Input, Select, Textarea } from '@/components/ui/form';
import {
  useIntentKey,
  usePublication,
  useSetPublication,
  useSubmitApproval,
  type PublicationState,
} from '@/features/approvals/api';
import { AGE_GROUP, AGE_GROUP_LABEL } from '@/features/approvals/labels';
import { toAppError } from '@/lib/errors';
import { useInlineFormFocus } from '@/lib/use-inline-form-focus';
import { useAnimalPhotos, type AnimalDetail } from './api';
import { SEX, SEX_LABEL, SPECIES, SPECIES_LABEL, formatDateTime } from './labels';
import { PrivatePhoto } from './PhotosTab';

type Draft = {
  adoption_available: boolean;
  published: boolean;
  public_name: string;
  species: string;
  sex: string;
  age_group: string;
  coat: string;
  description: string;
  photo_ids: string[];
};

type Feedback = { tone: 'success' | 'error'; text: string } | null;

function draftFrom(pub: PublicationState, animal: AnimalDetail): Draft {
  const has = pub.publication_id !== null;
  return {
    adoption_available: pub.adoption_available,
    published: has ? pub.published : false,
    public_name: has ? pub.public_name : animal.name,
    species: has ? pub.species : animal.species,
    sex: has ? pub.sex : animal.sex,
    age_group: has ? pub.age_group : 'unknown',
    coat: (has ? pub.coat : animal.coat) ?? '',
    description: has ? pub.description : '',
    photo_ids: pub.photo_ids ?? [],
  };
}

function toPayload(d: Draft) {
  return {
    adoption_available: d.adoption_available,
    published: d.published && d.adoption_available,
    public_name: d.public_name.trim(),
    species: d.species,
    sex: d.sex,
    age_group: d.age_group,
    coat: d.coat.trim() || null,
    description: d.description.trim(),
    photo_ids: d.photo_ids,
  };
}

/**
 * Disponibilidade e snapshot público aprovado (RF-06, RN-07). O snapshot é independente do
 * cadastro interno: editar dados internos não altera o que foi aprovado para exibição.
 */
export function PublicationTab({ animal, isManager }: { animal: AnimalDetail; isManager: boolean }) {
  const pub = usePublication(animal.id);
  const [editing, setEditing] = useState<{ version: number; draft: Draft } | null>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const focus = useInlineFormFocus<'edit'>(editing ? 'edit' : null);

  if (pub.isPending) return <Spinner label="Carregando publicação…" />;
  if (pub.isError) return <Alert tone="error">{toAppError(pub.error).message}</Alert>;
  const p = pub.data;
  const finalState = animal.care_status !== 'in_care' || animal.archived_at !== null;

  return (
    <div data-inline-forms={focus.scope} className="space-y-4">
      {feedback && <Alert tone={feedback.tone}>{feedback.text}</Alert>}
      <Card className="space-y-3">
        <div role="group" aria-label="Situação de exposição">
          <DetailList
            items={[
              {
                label: 'Publicação',
                value: (
                  <Badge tone={p.published ? 'success' : 'neutral'}>
                    {p.published ? 'Publicado' : 'Não publicado'}
                  </Badge>
                ),
              },
              {
                label: 'Exposição',
                value: (
                  <Badge tone={p.exposable ? 'success' : 'neutral'}>
                    {p.exposable ? 'Elegível para exposição' : 'Não elegível'}
                  </Badge>
                ),
              },
              p.publication_suspended && {
                label: 'Suspensão',
                value: <Badge tone="warning">Exposição suspensa preventivamente</Badge>,
              },
            ]}
          />
        </div>
        {p.pending_death && (
          <Alert>Há registro de óbito aguardando decisão: a exposição fica suspensa até a revisão do gestor.</Alert>
        )}
        {p.pending_approval_id && (
          <Alert>Há uma proposta de publicação aguardando decisão na central de pendências.</Alert>
        )}
        {p.publication_id ? (
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            <Item label="Nome público" value={p.public_name} />
            <Item label="Espécie" value={SPECIES_LABEL[p.species as keyof typeof SPECIES_LABEL] ?? p.species} />
            <Item label="Sexo" value={SEX_LABEL[p.sex as keyof typeof SEX_LABEL] ?? p.sex} />
            <Item label="Faixa etária" value={AGE_GROUP_LABEL[p.age_group] ?? p.age_group} />
            <Item label="Pelagem" value={p.coat ?? '—'} />
            <Item label="Fotos públicas" value={String(p.photo_ids.length)} />
            <Item label="Descrição pública" value={p.description} wide />
            <Item label="Aprovado por" value={`${p.approved_by_name} em ${formatDateTime(p.approved_at)}`} wide />
          </dl>
        ) : (
          <p className="text-sm text-slate-700">Ainda não há conteúdo público aprovado para este animal.</p>
        )}
        {!finalState && !editing && !p.pending_approval_id && (
          <Button
            data-opens="edit"
            onClick={() => {
              focus.willOpen();
              setEditing({ version: p.animal_version, draft: draftFrom(p, animal) });
            }}
          >
            {isManager ? 'Editar publicação' : 'Propor publicação'}
          </Button>
        )}
      </Card>

      {editing && (
        <PublicationForm
          animalId={animal.id}
          isManager={isManager}
          initial={editing}
          onCancel={() => setEditing(null)}
          onDone={(text) => {
            setEditing(null);
            setFeedback({ tone: 'success', text });
          }}
        />
      )}
    </div>
  );
}

function PublicationForm({
  animalId,
  isManager,
  initial,
  onCancel,
  onDone,
}: {
  animalId: string;
  isManager: boolean;
  initial: { version: number; draft: Draft };
  onCancel: () => void;
  onDone: (text: string) => void;
}) {
  const [d, setD] = useState<Draft>(initial.draft);
  const [error, setError] = useState<string | null>(null);
  const photos = useAnimalPhotos(animalId);
  const set = useSetPublication(animalId);
  const submit = useSubmitApproval();
  const intent = useIntentKey(`publication:${isManager ? 'direct' : 'proposal'}:${animalId}`);
  const busy = set.isPending || submit.isPending;
  const update = (patch: Partial<Draft>) => setD((prev) => ({ ...prev, ...patch }));

  return (
    <Card>
      <form
        className="space-y-4"
        noValidate
        onSubmit={async (event) => {
          event.preventDefault();
          setError(null);
          if (!d.public_name.trim() || !d.description.trim()) {
            setError('Informe o nome público e a descrição.');
            return;
          }
          if (d.published && d.photo_ids.length === 0) {
            setError('Selecione ao menos uma foto para publicar.');
            return;
          }
          const payload = toPayload(d);
          const key = intent.keyFor({ payload, version: initial.version });
          try {
            if (isManager) {
              await set.mutateAsync({ payload, version: initial.version, key });
              intent.reset();
              onDone('Publicação atualizada.');
            } else {
              await submit.mutateAsync({
                type: 'publication',
                animalId,
                payload,
                key,
                expectedVersion: initial.version,
                renewKey: intent.renew,
              });
              intent.reset();
              onDone('Proposta enviada para aprovação do gestor.');
            }
          } catch (err) {
            setError(toAppError(err).message);
          }
        }}
      >
        <h3 data-form-title tabIndex={-1} className="scroll-mt-4 font-semibold outline-none">
          {isManager ? 'Editar publicação' : 'Propor publicação'}
        </h3>
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-slate-800">Exposição</legend>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-6 shrink-0"
              checked={d.adoption_available}
              onChange={(e) =>
                update({ adoption_available: e.target.checked, published: e.target.checked && d.published })
              }
            />
            Disponível para adoção
          </label>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-6 shrink-0"
              checked={d.published}
              disabled={!d.adoption_available}
              onChange={(e) => update({ published: e.target.checked })}
            />
            Publicar no portal (quando o portal estiver ativo)
          </label>
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nome público" required>
            {(p) => (
              <Input
                {...p}
                maxLength={120}
                value={d.public_name}
                onChange={(e) => update({ public_name: e.target.value })}
              />
            )}
          </Field>
          <Field label="Espécie">
            {(p) => (
              <Select {...p} value={d.species} onChange={(e) => update({ species: e.target.value })}>
                {SPECIES.map((s) => (
                  <option key={s} value={s}>
                    {SPECIES_LABEL[s]}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Sexo">
            {(p) => (
              <Select {...p} value={d.sex} onChange={(e) => update({ sex: e.target.value })}>
                {SEX.map((s) => (
                  <option key={s} value={s}>
                    {SEX_LABEL[s]}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Faixa etária">
            {(p) => (
              <Select {...p} value={d.age_group} onChange={(e) => update({ age_group: e.target.value })}>
                {AGE_GROUP.map((s) => (
                  <option key={s} value={s}>
                    {AGE_GROUP_LABEL[s]}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Pelagem">
            {(p) => <Input {...p} maxLength={120} value={d.coat} onChange={(e) => update({ coat: e.target.value })} />}
          </Field>
        </div>
        <Field
          label="Descrição pública"
          required
          hint="Não inclua localização, dados de saúde detalhados ou dados pessoais."
        >
          {(p) => (
            <Textarea
              {...p}
              maxLength={2000}
              value={d.description}
              onChange={(e) => update({ description: e.target.value })}
            />
          )}
        </Field>
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-slate-800">Fotos públicas</legend>
          {photos.isPending ? (
            <Spinner label="Carregando fotos…" />
          ) : photos.isError ? (
            <Alert tone="error">{toAppError(photos.error).message}</Alert>
          ) : photos.data.length === 0 ? (
            <p className="text-sm text-slate-600">Cadastre fotos na aba Fotos para selecioná-las.</p>
          ) : (
            <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {photos.data.map((photo, index) => {
                const checked = d.photo_ids.includes(photo.id);
                return (
                  <li key={photo.id}>
                    <label className="block space-y-1 text-xs">
                      <PrivatePhoto photoId={photo.id} alt={`Foto ${index + 1}`} />
                      <span className="flex min-h-9 items-center gap-2">
                        <input
                          type="checkbox"
                          className="size-6 shrink-0"
                          checked={checked}
                          onChange={() =>
                            update({
                              photo_ids: checked
                                ? d.photo_ids.filter((x) => x !== photo.id)
                                : [...d.photo_ids, photo.id],
                            })
                          }
                        />
                        Usar foto {index + 1}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </fieldset>
        {error && <Alert tone="error">{error}</Alert>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={onCancel}>
            Cancelar
          </Button>
          <Button type="submit" disabled={busy}>
            {isManager ? 'Salvar publicação' : 'Enviar para aprovação'}
          </Button>
        </div>
      </form>
    </Card>
  );
}

function Item({ label, value, wide }: { label: string; value: string; wide?: boolean }) {
  return (
    <div className={wide ? 'sm:col-span-2' : undefined}>
      <dt className="font-medium text-slate-600">{label}</dt>
      <dd className="whitespace-pre-wrap break-words">{value}</dd>
    </div>
  );
}
