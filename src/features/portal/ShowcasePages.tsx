import { useState, type FormEvent } from 'react';
import { ChevronLeft, ChevronRight, ImageOff, MessageCircle } from 'lucide-react';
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
  type InterestPayload,
  type PublicAnimal,
  type ShowcaseFilters,
} from './api';
import { interestKeyFor, settleInterest } from './intents';

const speciesLabel = (v: string) => SPECIES_LABEL[v as Species] ?? v;
const sexLabel = (v: string) => SEX_LABEL[v as Sex] ?? v;

/** Foto pública por URL assinada; em falha (expirada ou retirada), placeholder sem cache. */
function PublicPhoto({ url, alt, className }: { url?: string; alt: string; className?: string }) {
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
      className={`object-cover ${className ?? ''}`}
      referrerPolicy="no-referrer"
      onError={() => setFailedUrl(url)}
    />
  );
}

export function ShowcasePage() {
  const config = usePortal();
  const [filters, setFilters] = useState<ShowcaseFilters>({ species: '', sex: '', ageGroup: '', page: 0 });
  const enabled = config.sections.showcase;
  const list = useShowcase(filters, enabled);
  const rows = list.data ?? [];
  const photos = usePhotoUrls(
    rows.filter((r) => r.photo_count > 0).map((r) => r.publication_id),
    false,
  );
  if (!enabled) return <PortalUnavailable />;
  const total = Number(rows[0]?.total_count ?? 0);
  const pages = Math.max(1, Math.ceil(total / SHOWCASE_PAGE_SIZE));
  const change = (patch: Partial<ShowcaseFilters>) => setFilters((f) => ({ ...f, ...patch, page: 0 }));

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Animais para adoção</h1>
      <Card className="grid gap-4 sm:grid-cols-3">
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
      </Card>

      {list.isPending ? (
        <Spinner />
      ) : list.isError ? (
        <Alert tone="error">{toAppError(list.error).message}</Alert>
      ) : rows.length === 0 ? (
        <Card>
          <p className="text-slate-700">Nenhum animal encontrado com esses filtros.</p>
        </Card>
      ) : (
        <>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {rows.map((r) => (
              <li key={r.publication_id}>
                <Link
                  to={`/adocao/${r.publication_id}`}
                  className="block overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm hover:border-brand-600"
                >
                  <PublicPhoto
                    url={photos.data?.[r.publication_id]?.[0]?.url}
                    alt={`Foto de ${r.public_name}`}
                    className="aspect-[4/3] w-full"
                  />
                  <span className="block space-y-1 p-4">
                    <span className="block text-lg font-semibold text-slate-900">{r.public_name}</span>
                    <span className="block text-sm text-slate-700">
                      {speciesLabel(r.species)} · {sexLabel(r.sex)} · {AGE_GROUP_LABEL[r.age_group] ?? r.age_group}
                    </span>
                  </span>
                </Link>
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
        <div className="grid gap-3 sm:grid-cols-2">
          {urls.length === 0 ? (
            <PublicPhoto alt="" className="aspect-[4/3] w-full rounded-lg sm:col-span-2" />
          ) : (
            urls.map((p, i) => (
              <PublicPhoto
                key={p.url}
                url={p.url}
                alt={`Foto ${i + 1} de ${a.public_name}`}
                className={`w-full rounded-lg ${i === 0 ? 'aspect-[4/3] sm:col-span-2' : 'aspect-square'}`}
              />
            ))
          )}
        </div>
        <div className="space-y-4">
          <h1 className="text-3xl font-semibold">{a.public_name}</h1>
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
          <p className="whitespace-pre-line text-slate-800">{a.description}</p>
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
