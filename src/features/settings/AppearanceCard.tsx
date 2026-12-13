import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Alert, Card, Spinner } from '@/components/ui/feedback';
import { Field, Input } from '@/components/ui/form';
import { downloadPhoto } from '@/features/animals/api';
import { PortalHero, type HeroCover } from '@/features/portal/hero';
import { toAppError } from '@/lib/errors';
import { cn } from '@/lib/utils';
import { SAVE_BAR_SCROLL_MARGIN, SaveBar, type Feedback } from './SaveBar';
import {
  useAppearance,
  useCoverCandidates,
  useUpdateAppearance,
  type AppearanceInput,
  type AppearanceRow,
  type CoverCandidate,
  type SettingsRow,
} from './api';

const MODELS = [
  { value: 'classic', label: 'Clássico', hint: 'Texto ao lado de uma foto em moldura arqueada.' },
  { value: 'photo', label: 'Foto em destaque', hint: 'A foto ocupa a faixa toda, com o texto por cima.' },
  { value: 'compact', label: 'Compacto', hint: 'Só o título e as chamadas; os animais aparecem logo abaixo.' },
] as const;

const HEADLINE_MAX = 60;

type Form = {
  model: AppearanceInput['model'];
  headline: string;
  focusY: number;
  cover: AppearanceInput['cover_mode'];
  pick: CoverCandidate | null;
};

/**
 * Aba Modelo e capa (B-23): modelo, frase de abertura, capa e enquadramento, com prévia no celular e
 * no computador montada só com o que está na tela (sem rascunho salvo). Salvar grava só isso e não
 * mexe nas seções: um portal desligado continua desligado.
 */
export function AppearanceCard({
  settings,
  onDirtyChange,
  generalPending = false,
}: {
  settings: SettingsRow;
  onDirtyChange?: (dirty: boolean) => void;
  /** Há alterações não salvas em Configurações gerais (a prévia usa as já salvas). */
  generalPending?: boolean;
}) {
  const appearance = useAppearance();
  const candidates = useCoverCandidates();
  // Última gravação confirmada: vale enquanto a leitura não alcança a versão devolvida pelo servidor
  // (releitura lenta ou que falhou). Descartar ou desfazer volta a ela, não à versão anterior.
  const [confirmed, setConfirmed] = useState<AppearanceRow | null>(null);
  if (!appearance.data || !candidates.data) {
    if (appearance.isError || candidates.isError) {
      return (
        <Card>
          <Alert tone="error">{toAppError(appearance.error ?? candidates.error).message}</Alert>
        </Card>
      );
    }
    return (
      <Card>
        <Spinner label="Carregando modelo e capa…" />
      </Card>
    );
  }
  // Uma releitura que falha não desmonta o formulário (nem apaga o rascunho): avisa e mantém os dados.
  const refreshError = appearance.isError || candidates.isError ? (appearance.error ?? candidates.error) : null;
  return (
    <AppearanceForm
      refreshError={refreshError ? toAppError(refreshError).message : null}
      retry={() => {
        void appearance.refetch();
        void candidates.refetch();
      }}
      row={confirmed && Number(confirmed.version) > Number(appearance.data.version) ? confirmed : appearance.data}
      onConfirmed={setConfirmed}
      candidates={candidates.data}
      settings={settings}
      onDirtyChange={onDirtyChange}
      generalPending={generalPending}
      reloadCandidates={() => void candidates.refetch()}
    />
  );
}

/**
 * Identidade de uma opção de capa: publicação, foto e versão da publicação. Uma republicação muda a
 * versão, e a escolha anterior deixa de corresponder sem que o gestor escolha de novo (RN-18).
 */
function samePick(
  a: Pick<CoverCandidate, 'publication_id' | 'photo_id' | 'publication_version'>,
  b: Pick<CoverCandidate, 'publication_id' | 'photo_id' | 'publication_version'>,
) {
  return (
    a.publication_id === b.publication_id &&
    a.photo_id === b.photo_id &&
    Number(a.publication_version) === Number(b.publication_version)
  );
}

function initialForm(row: AppearanceRow, candidates: CoverCandidate[]): Form {
  const pick =
    row.cover_mode === 'photo' && row.cover_valid
      ? (candidates.find((c) =>
          samePick(c, {
            publication_id: row.cover_publication_id,
            photo_id: row.cover_photo_id,
            publication_version: row.cover_publication_version,
          }),
        ) ?? null)
      : null;
  return {
    model: row.model as Form['model'],
    headline: row.headline ?? '',
    focusY: row.focus_y,
    // Escolha que perdeu a validade (o portal já usa a capa padrão): o formulário começa na padrão.
    cover: row.cover_mode === 'photo' && !pick ? 'default' : (row.cover_mode as Form['cover']),
    pick,
  };
}

const sameCover = (a: Form, b: Form) =>
  a.cover === b.cover && (a.cover !== 'photo' || (a.pick && b.pick ? samePick(a.pick, b.pick) : a.pick === b.pick));

/** Mensagem de confirmação: específica quando há uma só alteração. */
function describeAppearance(before: Form, after: Form, portalEnabled: boolean): string {
  const changes: string[] = [];
  if (before.model !== after.model)
    changes.push(`O modelo do portal agora é ${MODELS.find((m) => m.value === after.model)?.label}.`);
  if (before.headline.trim() !== after.headline.trim())
    changes.push(
      after.headline.trim()
        ? 'A frase de abertura foi atualizada.'
        : 'A frase de abertura foi removida; o título volta a ser o nome da instituição.',
    );
  if (!sameCover(before, after))
    changes.push(
      after.cover === 'default'
        ? 'A capa passou a usar a capa padrão.'
        : after.cover === 'none'
          ? 'A capa passou a ser sem foto.'
          : 'A foto de capa foi trocada.',
    );
  if (before.focusY !== after.focusY) changes.push('O enquadramento da foto foi ajustado.');
  const [only] = changes;
  const text =
    only && changes.length === 1
      ? only
      : changes.length > 1
        ? `Modelo e capa salvos (${changes.length} alterações).`
        : 'Modelo e capa salvos.';
  return portalEnabled ? text : `${text} O portal continua desligado para visitantes.`;
}

function AppearanceForm({
  row,
  candidates,
  settings,
  onDirtyChange,
  generalPending,
  reloadCandidates,
  refreshError,
  retry,
  onConfirmed,
}: {
  row: AppearanceRow;
  candidates: CoverCandidate[];
  settings: SettingsRow;
  onDirtyChange?: (dirty: boolean) => void;
  generalPending: boolean;
  reloadCandidates: () => void;
  refreshError: string | null;
  retry: () => void;
  onConfirmed: (row: AppearanceRow) => void;
}) {
  const update = useUpdateAppearance();
  const version = Number(row.version);
  const saved = useMemo(() => initialForm(row, candidates), [row, candidates]);
  // Rascunho com a versão de onde partiu: um erro ao salvar (inclusive conflito de versão) não o apaga.
  // `row` já traz a última gravação confirmada enquanto a leitura não a alcança (ver AppearanceCard).
  const [draft, setDraft] = useState<{ values: Form; version: number; origin: Form } | null>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const dirty =
    !!draft &&
    !(
      draft.values.model === draft.origin.model &&
      draft.values.headline.trim() === draft.origin.headline.trim() &&
      draft.values.focusY === draft.origin.focusY &&
      sameCover(draft.values, draft.origin)
    );
  // Rascunho sem diferença real só vale na mesma versão (preserva espaços em digitação).
  const live = draft && (dirty || draft.version === version) ? draft : null;
  const form = live?.values ?? saved;

  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);

  const set = <K extends keyof Form>(key: K, value: Form[K]) =>
    setDraft(() => {
      const from = live ?? { values: saved, version, origin: saved };
      return { values: { ...from.values, [key]: value }, version: from.version, origin: from.origin };
    });
  const discard = () => {
    setDraft(null);
    setFeedback(null);
  };

  const stale = row.cover_mode === 'photo' && !saved.pick;
  const headlineError =
    form.headline.trim().length > HEADLINE_MAX ? `Use no máximo ${HEADLINE_MAX} caracteres.` : undefined;
  // A lista de candidatas é relida (foco, erro de elegibilidade): a escolha só vale se ainda for uma
  // candidata atual, na mesma versão. Senão o gestor precisa escolher de novo.
  const pick = form.pick ? (candidates.find((c) => samePick(c, form.pick!)) ?? null) : null;
  const pickOutdated = form.cover === 'photo' && !!form.pick && !pick;
  const photoMissing = form.cover === 'photo' && !pick;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    // Enter num campo durante o salvamento não envia de novo (o segundo envio daria conflito de versão).
    if (update.isPending) return;
    setFeedback(null);
    if (headlineError || photoMissing) {
      setFeedback({
        tone: 'error',
        text: `Nada foi salvo. ${
          pickOutdated
            ? 'A publicação da foto escolhida mudou: escolha a foto de novo ou use a capa padrão.'
            : photoMissing
              ? 'Escolha uma foto para a capa ou use outra opção de capa.'
              : `Encurte a frase de abertura para até ${HEADLINE_MAX} caracteres.`
        } Suas alterações continuam na tela.`,
      });
      return;
    }
    const payload: AppearanceInput = {
      model: form.model,
      headline: form.headline.trim() || null,
      focus_y: form.focusY,
      cover_mode: form.cover,
    };
    if (form.cover === 'photo' && pick) {
      payload.cover_publication_id = pick.publication_id;
      payload.cover_publication_version = Number(pick.publication_version);
      payload.cover_photo_id = pick.photo_id;
    }
    try {
      const confirmed = Number(await update.mutateAsync({ version: live?.version ?? version, appearance: payload }));
      // Só depois da confirmação do servidor.
      setFeedback({ tone: 'success', text: describeAppearance(live?.origin ?? saved, form, settings.portal_enabled) });
      const photo = form.cover === 'photo' && pick ? pick : null;
      onConfirmed({
        ...row,
        model: form.model,
        headline: form.headline.trim(),
        focus_y: form.focusY,
        cover_mode: form.cover,
        cover_publication_id: photo ? photo.publication_id : row.cover_publication_id,
        cover_publication_version: photo ? Number(photo.publication_version) : row.cover_publication_version,
        cover_photo_id: photo ? photo.photo_id : row.cover_photo_id,
        cover_valid: true,
        version: confirmed,
      });
      setDraft(null);
    } catch (err) {
      const error = toAppError(err);
      if (error.code === 'cover_not_eligible') reloadCandidates();
      setFeedback({
        tone: 'error',
        text:
          error.code === 'version_conflict'
            ? 'Outra pessoa salvou o modelo e a capa enquanto você editava, e nada foi gravado. Suas alterações continuam na tela: anote o que precisar, clique em Descartar para carregar a versão atual e refaça as alterações.'
            : `Não foi possível salvar: ${error.message} Suas alterações continuam na tela.`,
      });
    }
  };

  const showsPhoto = form.model !== 'compact' && form.cover !== 'none';
  // Prévia: a capa padrão é a primeira foto do animal publicado mais recente (como no portal).
  const previewPick =
    !settings.showcase_enabled || !showsPhoto ? null : form.cover === 'photo' ? pick : (candidates[0] ?? null);
  const previewUrl = usePrivatePhotoUrl(previewPick?.photo_id ?? null);
  const previewCover: HeroCover | null =
    previewPick && previewUrl ? { url: previewUrl, name: previewPick.public_name, to: '/' } : null;

  // Fotos agrupadas por animal, na ordem aprovada.
  const groups = candidates.reduce<Array<{ id: string; name: string; photos: CoverCandidate[] }>>((acc, c) => {
    const last = acc[acc.length - 1];
    if (last && last.id === c.publication_id) last.photos.push(c);
    else acc.push({ id: c.publication_id, name: c.public_name, photos: [c] });
    return acc;
  }, []);

  return (
    <form className={cn('space-y-6', SAVE_BAR_SCROLL_MARGIN)} onSubmit={submit} noValidate aria-label="Modelo e capa">
      {refreshError && (
        <Alert tone="error">
          Não foi possível atualizar o modelo e a capa: {refreshError} O que está na tela foi mantido.{' '}
          <Button variant="link" onClick={retry}>
            Tentar de novo
          </Button>
        </Alert>
      )}
      {/* Durante o envio os campos ficam bloqueados: nada digitado depois do envio se perde na resposta. */}
      <fieldset disabled={update.isPending} className="min-w-0 space-y-6">
        <Card className="space-y-4">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold">Modelo e frase de abertura</h2>
            <p className="text-sm text-slate-700">
              Vale só para a abertura do portal público. Salvar o modelo e a capa não liga o portal: se ele estiver
              desligado, continua desligado.
              {row.updated_by_name &&
                ` Último salvamento: ${new Date(row.updated_at).toLocaleString('pt-BR')} por ${row.updated_by_name}.`}
            </p>
          </div>
          {!settings.portal_enabled && (
            <Alert tone="info">
              O portal está desligado. O modelo e a capa ficam guardados para quando ele for ligado em Configurações
              gerais.
            </Alert>
          )}
          {stale && (
            <Alert tone="info">
              A foto de capa escolhida deixou de estar pública (o animal saiu da vitrine ou foi publicado de novo). O
              portal está usando a capa padrão. Escolha a foto novamente, se quiser.
            </Alert>
          )}

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-slate-800">Modelo</legend>
            <div className="grid gap-3 sm:grid-cols-3">
              {MODELS.map((m) => (
                <Choice
                  key={m.value}
                  name="portal-model"
                  checked={form.model === m.value}
                  onChange={() => set('model', m.value)}
                  label={m.label}
                  hint={m.hint}
                />
              ))}
            </div>
          </fieldset>

          <Field
            label="Frase de abertura"
            error={headlineError}
            hint={`Opcional, até ${HEADLINE_MAX} caracteres. Sem frase, o título é o nome da instituição.`}
          >
            {(p) => (
              <Input
                {...p}
                value={form.headline}
                maxLength={HEADLINE_MAX + 20}
                placeholder="Todo encontro pode virar lar."
                onChange={(e) => set('headline', e.target.value)}
              />
            )}
          </Field>
        </Card>

        <Card className="space-y-4">
          <h2 className="text-lg font-semibold">Foto e enquadramento</h2>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-slate-800">Capa</legend>
            {form.model === 'compact' && (
              <p className="text-sm text-slate-600">O modelo Compacto não exibe foto de capa.</p>
            )}
            <div className="grid gap-3 sm:grid-cols-3">
              <Choice
                name="portal-cover"
                checked={form.cover === 'default'}
                onChange={() => set('cover', 'default')}
                label="Capa padrão"
                hint="Foto de um dos animais em destaque na vitrine."
              />
              <Choice
                name="portal-cover"
                checked={form.cover === 'none'}
                onChange={() => set('cover', 'none')}
                label="Sem foto"
                hint="Capa ilustrada, sem foto de animal."
              />
              <Choice
                name="portal-cover"
                checked={form.cover === 'photo'}
                onChange={() => set('cover', 'photo')}
                label="Escolher uma foto"
                hint="Uma foto já pública da vitrine."
                disabled={candidates.length === 0}
              />
            </div>
            {candidates.length === 0 && (
              <p className="text-sm text-slate-600">Nenhum animal publicado com foto no momento.</p>
            )}
            {form.cover === 'photo' && candidates.length > 0 && (
              <div className="space-y-3">
                {photoMissing && (
                  <p className="text-sm text-red-700">
                    {pickOutdated
                      ? 'A publicação da foto escolhida mudou. Escolha a foto de novo ou use a capa padrão.'
                      : 'Escolha uma foto para a capa.'}
                  </p>
                )}
                {groups.map((g) => (
                  <fieldset key={g.id} className="space-y-2">
                    <legend className="text-sm font-semibold text-slate-800">{g.name}</legend>
                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                      {g.photos.map((c, i) => {
                        const checked = !!pick && samePick(pick, c);
                        return (
                          <label
                            key={c.photo_id}
                            className={cn(
                              'relative block cursor-pointer overflow-hidden rounded-md ring-2 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand-600',
                              checked ? 'ring-brand-700' : 'ring-transparent',
                            )}
                          >
                            <input
                              type="radio"
                              name="portal-cover-photo"
                              className="sr-only"
                              checked={checked}
                              onChange={() => set('pick', c)}
                            />
                            <span className="sr-only">
                              Foto {i + 1} de {g.photos.length} de {g.name}
                            </span>
                            <PrivateThumb photoId={c.photo_id} />
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>
                ))}
              </div>
            )}
          </fieldset>

          {showsPhoto && (
            <Field label="Enquadramento vertical" hint="Escolha qual parte da foto aparece quando ela é cortada.">
              {(p) => (
                <div className="flex items-center gap-3">
                  <span className="text-sm text-slate-600" aria-hidden="true">
                    Topo
                  </span>
                  <input
                    {...p}
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={form.focusY}
                    aria-valuetext={`${form.focusY}% (0 é o topo, 100 é a base)`}
                    className="min-h-11 w-full accent-brand-700"
                    onChange={(e) => set('focusY', Number(e.target.value))}
                  />
                  <span className="text-sm text-slate-600" aria-hidden="true">
                    Base
                  </span>
                </div>
              )}
            </Field>
          )}
        </Card>

        <Card className="space-y-3">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold">Prévia da capa</h2>
            <p className="text-sm text-slate-700">
              Mostra a abertura do portal, o topo da página inicial que o visitante vê primeiro, com o que está na tela
              agora. Nada muda para os visitantes até você salvar.
            </p>
          </div>
          {generalPending && (
            <p className="text-sm text-amber-800">
              Há alterações não salvas em Configurações gerais. A prévia usa o nome e as seções já salvos.
            </p>
          )}
          {!settings.showcase_enabled && showsPhoto && (
            <p className="text-sm text-slate-600">Com a vitrine desligada, a capa fica sem foto.</p>
          )}
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
            <PreviewFrame label="Celular" width={375}>
              <Hero settings={settings} form={form} cover={previewCover} />
            </PreviewFrame>
            <PreviewFrame label="Computador" width={1280}>
              <Hero settings={settings} form={form} cover={previewCover} />
            </PreviewFrame>
          </div>
        </Card>
      </fieldset>

      <SaveBar
        dirty={dirty}
        saving={update.isPending}
        saveLabel="Salvar modelo e capa"
        feedback={feedback}
        onDiscard={discard}
      />
    </form>
  );
}

function Hero({ settings, form, cover }: { settings: SettingsRow; form: Form; cover: HeroCover | null }) {
  return (
    <PortalHero
      name={settings.name}
      showcase={settings.showcase_enabled}
      donations={settings.donations_enabled}
      model={form.model}
      headline={form.headline.trim().slice(0, HEADLINE_MAX) || null}
      focusY={form.focusY}
      cover={cover}
    />
  );
}

function Choice({
  name,
  checked,
  onChange,
  label,
  hint,
  disabled,
}: {
  name: string;
  checked: boolean;
  onChange: () => void;
  label: string;
  hint: string;
  disabled?: boolean;
}) {
  return (
    <label
      className={cn(
        'flex min-h-11 cursor-pointer gap-3 rounded-lg border p-3 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand-600',
        checked ? 'border-brand-700 bg-brand-50' : 'border-slate-300 bg-surface',
        disabled && 'cursor-not-allowed opacity-60',
      )}
    >
      <input
        type="radio"
        name={name}
        checked={checked}
        onChange={onChange}
        disabled={disabled}
        className="size-6 shrink-0 accent-brand-700"
      />
      <span>
        <span className="block font-semibold text-slate-900">{label}</span>
        <span className="block text-sm text-slate-700">{hint}</span>
      </span>
    </label>
  );
}

/**
 * Moldura da prévia: a capa é montada na largura real do aparelho e reduzida para caber. Fica
 * inerte (sem foco nem clique) e escondida de leitores de tela, que já têm o formulário.
 */
function PreviewFrame({ label, width, children }: { label: string; width: number; children: ReactNode }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ scale: 1, height: 0 });
  useLayoutEffect(() => {
    const o = outer.current;
    const i = inner.current;
    if (!o || !i || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const scale = Math.min(1, o.clientWidth / width);
      setSize({ scale, height: i.offsetHeight * scale });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(o);
    observer.observe(i);
    measure();
    return () => observer.disconnect();
  }, [width]);
  return (
    <figure className="min-w-0 space-y-2">
      <figcaption className="text-sm text-slate-700">{label}</figcaption>
      <div
        ref={outer}
        className="overflow-hidden rounded-lg border border-slate-300 bg-canvas"
        style={{ height: size.height || undefined }}
      >
        <div
          ref={inner}
          inert
          aria-hidden="true"
          style={{ width, transform: `scale(${size.scale})`, transformOrigin: 'top left' }}
        >
          {children}
        </div>
      </div>
    </figure>
  );
}

/** Foto interna pelo proxy autenticado, em blob URL temporária (sem URL reutilizável; 05 §6). */
function usePrivatePhotoUrl(photoId: string | null) {
  const [loaded, setLoaded] = useState<{ id: string; url: string } | null>(null);
  useEffect(() => {
    if (!photoId) return;
    const controller = new AbortController();
    let url: string | null = null;
    downloadPhoto(photoId, controller.signal)
      .then((blob) => {
        url = URL.createObjectURL(blob);
        setLoaded({ id: photoId, url });
      })
      .catch(() => undefined);
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [photoId]);
  return photoId && loaded?.id === photoId ? loaded.url : null;
}

function PrivateThumb({ photoId }: { photoId: string }) {
  const url = usePrivatePhotoUrl(photoId);
  return url ? (
    <img src={url} alt="" className="aspect-square w-full object-cover" />
  ) : (
    <span className="block aspect-square w-full animate-pulse bg-slate-100" />
  );
}
