import { useState, type FormEvent } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, ImageOff, MessageCircle } from 'lucide-react';
import { Link, useParams } from 'react-router';
import { Button, buttonVariants } from '@/components/ui/button';
import { Alert, Card, Spinner } from '@/components/ui/feedback';
import { Field, Input, Select, Textarea } from '@/components/ui/form';
import { SEX, SEX_LABEL, SPECIES, SPECIES_LABEL, type Sex, type Species } from '@/features/animals/labels';
import { AGE_GROUP, AGE_GROUP_LABEL } from '@/features/approvals/labels';
import { AppError, toAppError } from '@/lib/errors';
import { whatsappLink } from '@/lib/institution';
import { PortalUnavailable } from './PortalLayout';
import { usePortal } from './context';
import {
  SHOWCASE_PAGE_SIZE,
  submitInterest,
  usePhotoUrls,
  usePortalAnimal,
  useShowcase,
  useShowcaseCards,
  type InterestPayload,
  type PublicAnimal,
  type ShowcaseFilters,
  type ShowcaseRow,
  type SignedPhoto,
} from './api';
import { interestKeyFor, settleInterest } from './intents';

const speciesLabel = (v: string) => SPECIES_LABEL[v as Species] ?? v;
const sexLabel = (v: string) => SEX_LABEL[v as Sex] ?? v;

/**
 * Foto pública por URL assinada; em falha (expirada ou retirada), placeholder sem cache. `contain`
 * mostra a foto inteira (galeria do perfil); nos cartões, a foto preenche o quadro.
 */
export function PublicPhoto({
  url,
  alt,
  className,
  fit = 'cover',
  onFailed,
}: {
  url?: string;
  alt: string;
  className?: string;
  fit?: 'cover' | 'contain';
  /** Avisa quem usa a foto que ela não carregou (a capa troca pelo bloco ilustrado). */
  onFailed?: () => void;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  if (!url || failedUrl === url) {
    return (
      <div className={`flex items-center justify-center bg-slate-100 text-slate-500 ${className ?? ''}`}>
        <ImageOff className="size-8" aria-hidden="true" />
        <span className="sr-only">Foto indisponível</span>
      </div>
    );
  }
  return (
    <img
      src={url}
      alt={alt}
      className={`${fit === 'contain' ? 'bg-wash object-contain' : 'object-cover'} ${className ?? ''}`}
      referrerPolicy="no-referrer"
      onError={() => {
        setFailedUrl(url);
        onFailed?.();
      }}
    />
  );
}

const ageLabel = (v: string) => AGE_GROUP_LABEL[v] ?? v;

/**
 * Cartão da vitrine: foto em destaque com espécie e sexo sobre ela, nome e personalidade (descrição
 * pública) em primeiro plano; a faixa etária fica como informação complementar, sem destaque.
 */
export function AnimalCard({
  row,
  photo,
  description,
}: {
  row: ShowcaseRow;
  photo?: SignedPhoto;
  description: string | null | undefined;
}) {
  return (
    <Link
      to={`/adocao/${row.publication_id}`}
      className="group flex h-full flex-col overflow-hidden rounded-3xl border border-slate-200 bg-surface shadow-sm hover:border-brand-600 hover:shadow-lg motion-safe:transition motion-safe:duration-300 motion-safe:hover:-translate-y-1"
    >
      <span className="relative block">
        <PublicPhoto url={photo?.url} alt={`Foto de ${row.public_name}`} className="aspect-[4/3] w-full" />
        <span className="absolute left-3 top-3 flex flex-wrap gap-1.5">
          <span className="rounded-full bg-surface/95 px-2.5 py-1 text-xs font-bold text-slate-800">
            {speciesLabel(row.species)}
          </span>
          <span className="rounded-full bg-surface/95 px-2.5 py-1 text-xs font-bold text-slate-800">
            {sexLabel(row.sex)}
          </span>
        </span>
      </span>
      <span className="flex flex-1 flex-col gap-2 p-5">
        <span className="block font-serif text-2xl text-slate-900">{row.public_name}</span>
        {description && <span className="line-clamp-3 block text-slate-700">{description}</span>}
        <span className="block text-sm text-slate-600">{ageLabel(row.age_group)}</span>
        <span className="mt-auto inline-flex items-center gap-1 pt-1 font-semibold text-brand-800">
          Conhecer {row.public_name}
          <ArrowRight
            className="size-4 motion-safe:transition-transform motion-safe:group-hover:translate-x-1"
            aria-hidden="true"
          />
        </span>
      </span>
    </Link>
  );
}

/** Esqueleto dos cartões durante o carregamento (pulsa só sem preferência por menos movimento). */
export function CardSkeletons({ count = 3, label = 'Carregando animais…' }: { count?: number; label?: string }) {
  return (
    <div role="status" aria-label={label}>
      <ul aria-hidden="true" className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: count }, (_, i) => (
          <li key={i} className="overflow-hidden rounded-3xl border border-slate-200 bg-surface">
            <div className="aspect-[4/3] bg-wash motion-safe:animate-pulse" />
            <div className="space-y-3 p-5">
              <div className="h-6 w-1/2 rounded bg-slate-200 motion-safe:animate-pulse" />
              <div className="h-4 w-full rounded bg-slate-100 motion-safe:animate-pulse" />
              <div className="h-4 w-3/4 rounded bg-slate-100 motion-safe:animate-pulse" />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ShowcasePage() {
  const config = usePortal();
  const [filters, setFilters] = useState<ShowcaseFilters>({ species: '', sex: '', ageGroup: '', page: 0 });
  const enabled = config.sections.showcase;
  const list = useShowcase(filters, enabled);
  const rows = list.data ?? [];
  const { photos, descriptions } = useShowcaseCards(rows, enabled);
  if (!enabled) return <PortalUnavailable />;
  const total = Number(rows[0]?.total_count ?? 0);
  const pages = Math.max(1, Math.ceil(total / SHOWCASE_PAGE_SIZE));
  const change = (patch: Partial<ShowcaseFilters>) => setFilters((f) => ({ ...f, ...patch, page: 0 }));

  return (
    <div className="space-y-6">
      <h1 className="font-serif text-4xl text-slate-900">Animais para adoção</h1>
      <Card className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Espécie">
            {(p) => (
              <Select {...p} value={filters.species} onChange={(e) => change({ species: e.target.value })}>
                <option value="">Todas</option>
                {SPECIES.map((s) => (
                  <option key={s} value={s}>
                    {speciesLabel(s)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Sexo">
            {(p) => (
              <Select {...p} value={filters.sex} onChange={(e) => change({ sex: e.target.value })}>
                <option value="">Todos</option>
                {SEX.map((s) => (
                  <option key={s} value={s}>
                    {sexLabel(s)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
        {/* A faixa etária não é critério principal: fica recolhida e começa em "Todas". */}
        <details open={filters.ageGroup !== '' || undefined} className="group">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 text-sm font-medium text-brand-800 [&::-webkit-details-marker]:hidden">
            <ChevronRight
              className="size-4 transition-transform group-open:rotate-90 motion-reduce:transition-none"
              aria-hidden="true"
            />
            Mais filtros
          </summary>
          <div className="grid gap-4 pt-2 sm:grid-cols-2">
            <Field label="Faixa etária">
              {(p) => (
                <Select {...p} value={filters.ageGroup} onChange={(e) => change({ ageGroup: e.target.value })}>
                  <option value="">Todas</option>
                  {AGE_GROUP.map((a) => (
                    <option key={a} value={a}>
                      {AGE_GROUP_LABEL[a]}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </div>
        </details>
      </Card>

      {list.isPending ? (
        <CardSkeletons count={6} />
      ) : list.isError ? (
        <Alert tone="error">{toAppError(list.error).message}</Alert>
      ) : rows.length === 0 ? (
        <Card>
          <p className="text-slate-700">Nenhum animal encontrado com esses filtros.</p>
        </Card>
      ) : (
        <>
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {rows.map((r) => (
              <li key={r.publication_id}>
                <AnimalCard
                  row={r}
                  photo={photos[r.publication_id]?.[0]}
                  description={descriptions[r.publication_id]}
                />
              </li>
            ))}
          </ul>
          {pages > 1 && (
            <nav aria-label="Paginação" className="flex items-center justify-center gap-3">
              <Button
                variant="outline"
                disabled={filters.page === 0}
                onClick={() => setFilters((f) => ({ ...f, page: f.page - 1 }))}
              >
                <ChevronLeft className="size-4" aria-hidden="true" />
                Anterior
              </Button>
              <span className="text-sm text-slate-700">
                Página {filters.page + 1} de {pages}
              </span>
              <Button
                variant="outline"
                disabled={filters.page + 1 >= pages}
                onClick={() => setFilters((f) => ({ ...f, page: f.page + 1 }))}
              >
                Próxima
                <ChevronRight className="size-4" aria-hidden="true" />
              </Button>
            </nav>
          )}
        </>
      )}
    </div>
  );
}

export function AnimalProfilePage() {
  const { id = '' } = useParams();
  const config = usePortal();
  const enabled = config.sections.showcase;
  const animal = usePortalAnimal(id, enabled);
  const photos = usePhotoUrls(animal.data && animal.data.photo_count > 0 ? [id] : [], true);
  if (!enabled) return <PortalUnavailable />;
  if (animal.isPending) return <Spinner />;
  if (animal.isError) return <PortalUnavailable title="Animal indisponível" />;
  const a = animal.data;
  const urls = photos.data?.[id] ?? [];
  return (
    <div className="space-y-6">
      <Link to="/adocao" className="text-sm text-brand-700 underline underline-offset-4">
        Voltar para a vitrine
      </Link>
      <div className="grid gap-6 lg:grid-cols-2">
        <Gallery urls={urls} name={a.public_name} />
        <div className="space-y-4">
          <h1 className="font-serif text-4xl text-slate-900">{a.public_name}</h1>
          <p className="whitespace-pre-line text-lg text-slate-800">{a.description}</p>
          <dl className="grid grid-cols-[8rem_1fr] gap-x-4 gap-y-1">
            <dt className="text-slate-600">Espécie</dt>
            <dd>{speciesLabel(a.species)}</dd>
            <dt className="text-slate-600">Sexo</dt>
            <dd>{sexLabel(a.sex)}</dd>
            <dt className="text-slate-600">Faixa etária</dt>
            <dd>{AGE_GROUP_LABEL[a.age_group] ?? a.age_group}</dd>
            {a.coat && (
              <>
                <dt className="text-slate-600">Pelagem</dt>
                <dd>{a.coat}</dd>
              </>
            )}
          </dl>
          {a.whatsapp_number && (
            <a
              href={whatsappLink(a.whatsapp_number, a.public_name)}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonVariants({ variant: 'outline' })}
            >
              <MessageCircle className="size-4" aria-hidden="true" />
              Conversar pelo WhatsApp
            </a>
          )}
          {a.form_available && <InterestForm animal={a} />}
        </div>
      </div>
    </div>
  );
}

/**
 * Galeria do perfil: a foto escolhida aparece inteira (sem corte); as miniaturas trocam a foto.
 * As URLs são as assinadas e renovadas pela consulta; falha de carga mostra o aviso padrão.
 */
/** Identificação estável da foto: o caminho do objeto, sem o token da URL assinada. */
const photoKey = (url: string) => {
  try {
    return new URL(url).pathname;
  } catch {
    return url;
  }
};

/**
 * Galeria do perfil. Cada miniatura é identificada pela própria foto (não pela URL assinada nem pela
 * posição): a renovação troca só o `src`, mantendo o foco e a foto escolhida; se a foto escolhida
 * deixar de vir, a galeria volta à primeira.
 */
export function Gallery({ urls, name }: { urls: SignedPhoto[]; name: string }) {
  const [selected, setSelected] = useState<string | null>(null);
  const keys = urls.map((p) => photoKey(p.url));
  const found = selected === null ? -1 : keys.indexOf(selected);
  const shown = found === -1 ? 0 : found;
  const current = urls[shown];
  if (!current) return <PublicPhoto alt="" className="aspect-[4/3] w-full rounded-2xl" />;
  return (
    <div className="space-y-3">
      <PublicPhoto
        url={current.url}
        alt={`Foto ${shown + 1} de ${urls.length} de ${name}`}
        fit="contain"
        className="aspect-[4/3] w-full rounded-2xl"
      />
      {urls.length > 1 && (
        <ul className="flex flex-wrap gap-2" aria-label="Fotos">
          {urls.map((p, i) => (
            <li key={keys[i]}>
              <button
                type="button"
                onClick={() => setSelected(keys[i] ?? null)}
                aria-label={`Ver foto ${i + 1} de ${urls.length}`}
                aria-pressed={i === shown}
                className={`overflow-hidden rounded-lg border-2 ${i === shown ? 'border-brand-700' : 'border-transparent'}`}
              >
                <PublicPhoto url={p.url} alt="" className="size-16" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const EMPTY = { contact_name: '', email: '', phone: '', message: '', website: '' };

/** Respostas definitivas encerram a intenção; falhas transitórias mantêm a chave para reenvio. */
function isDefinitive(error: AppError) {
  return !['unavailable', 'unexpected', 'rate_limited'].includes(error.code);
}

function InterestForm({ animal }: { animal: PublicAnimal }) {
  const [values, setValues] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const set = (key: keyof typeof EMPTY, value: string) => setValues((v) => ({ ...v, [key]: value }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setFeedback(null);
    const e: Record<string, string> = {};
    if (!values.contact_name.trim()) e.contact_name = 'Informe seu nome.';
    if (!values.email.trim() && !values.phone.trim()) e.contact = 'Informe e-mail ou telefone.';
    setErrors(e);
    if (Object.keys(e).length > 0) return;
    const payload: InterestPayload = {
      publication_id: animal.publication_id,
      contact_name: values.contact_name.trim(),
      email: values.email.trim() || null,
      phone: values.phone.trim() || null,
      message: values.message.trim() || null,
      website: values.website,
    };
    setBusy(true);
    try {
      await submitInterest(payload, interestKeyFor(payload));
      settleInterest(payload);
      setValues(EMPTY);
      setFeedback({
        tone: 'success',
        text: 'Interesse recebido. A equipe da instituição entrará em contato pelos meios informados.',
      });
    } catch (err) {
      const error = toAppError(err);
      if (isDefinitive(error)) settleInterest(payload);
      setFeedback({ tone: 'error', text: error.message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="space-y-4">
      <h2 className="text-lg font-semibold">Tenho interesse em adotar</h2>
      <form className="space-y-4" onSubmit={submit} noValidate>
        <Field label="Seu nome" required error={errors.contact_name}>
          {(p) => (
            <Input
              {...p}
              autoComplete="name"
              maxLength={120}
              value={values.contact_name}
              onChange={(e) => set('contact_name', e.target.value)}
            />
          )}
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="E-mail" error={errors.contact}>
            {(p) => (
              <Input
                {...p}
                type="email"
                autoComplete="email"
                maxLength={254}
                value={values.email}
                onChange={(e) => set('email', e.target.value)}
              />
            )}
          </Field>
          <Field label="Telefone" hint="Informe e-mail ou telefone.">
            {(p) => (
              <Input
                {...p}
                type="tel"
                autoComplete="tel"
                maxLength={20}
                value={values.phone}
                onChange={(e) => set('phone', e.target.value)}
              />
            )}
          </Field>
        </div>
        <Field label="Mensagem (opcional)">
          {(p) => (
            <Textarea {...p} maxLength={1000} value={values.message} onChange={(e) => set('message', e.target.value)} />
          )}
        </Field>
        {/* Campo-armadilha (honeypot): invisível para pessoas e leitores de tela. */}
        <div aria-hidden="true" className="absolute -left-[10000px] h-px w-px overflow-hidden">
          <label htmlFor="portal-website">Site</label>
          <input
            id="portal-website"
            name="website"
            type="text"
            tabIndex={-1}
            autoComplete="off"
            value={values.website}
            onChange={(e) => set('website', e.target.value)}
          />
        </div>
        <p className="text-sm text-slate-700">
          Aviso: seu nome, contato e mensagem serão usados somente pela equipe da instituição para conversar sobre a
          adoção deste animal. Não peça nem envie documentos por aqui. O envio não cria conta e não garante a adoção.
        </p>
        {feedback && <Alert tone={feedback.tone}>{feedback.text}</Alert>}
        <Button type="submit" disabled={busy}>
          {busy ? 'Enviando…' : 'Enviar interesse'}
        </Button>
      </form>
    </Card>
  );
}
