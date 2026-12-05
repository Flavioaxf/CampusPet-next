import { useEffect, useState, type ReactNode } from 'react';
import { HeartHandshake, PawPrint } from 'lucide-react';
import { Link, useLocation } from 'react-router';
import { buttonVariants } from '@/components/ui/button';
import { Alert, Card, Spinner } from '@/components/ui/feedback';
import { Field, Input } from '@/components/ui/form';
import { toAppError } from '@/lib/errors';
import { formatBRL } from '@/lib/money';
import { cn } from '@/lib/utils';
import { PortalUnavailable } from './PortalLayout';
import { AnimalCard, PublicPhoto } from './ShowcasePages';
import { PORTAL_SECTIONS, usePortal, type EnabledConfig } from './context';
import { useShowcase, useShowcaseCards, useTransparency, type SignedPhoto } from './api';

const HIGHLIGHTS = 3;
const FIRST_PAGE = { species: '', sex: '', ageGroup: '', page: 0 };

/**
 * Página inicial por rolagem: capa, animais, apresentação, transparência resumida e ajuda. Cada
 * seção depende da sua própria chave (portal, vitrine, instituição, transparência/indicadores,
 * doações); seção desligada não aparece nem no menu. A capa usa a foto pública elegível de um dos
 * destaques (URL assinada e renovada); sem foto, a capa é só texto.
 */
export function PortalHome() {
  const config = usePortal();
  const s = config.sections;
  const location = useLocation();
  const showcase = useShowcase(FIRST_PAGE, s.showcase);
  const highlights = s.showcase ? (showcase.data ?? []).slice(0, HIGHLIGHTS) : [];
  const { photos, descriptions } = useShowcaseCards(highlights, s.showcase);
  const cover = highlights.find((r) => photos[r.publication_id]?.[0]);
  const anySection = PORTAL_SECTIONS.some((item) => item.show(s));

  // Link do menu (/#secao): rola até a seção e leva o foco ao título dela, para teclado e leitor de tela.
  useEffect(() => {
    const id = location.hash.slice(1);
    const target = id ? document.getElementById(id) : null;
    if (!target) return;
    target.scrollIntoView();
    target.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
  }, [location.hash, location.key]);

  return (
    <div>
      <section aria-labelledby="portal-title" className="grid items-center gap-8 pb-12 pt-4 md:grid-cols-2 md:pt-10">
        <div className="space-y-5">
          {s.showcase && <Kicker>Adoção responsável</Kicker>}
          <h1 id="portal-title" className="font-serif text-5xl leading-none tracking-tight text-slate-900 md:text-6xl">
            {config.name}
          </h1>
          {s.showcase && (
            <p className="max-w-md text-lg text-slate-700">
              Conheça os animais que aguardam um lar e saiba como fazer parte da vida deles.
            </p>
          )}
          {(s.showcase || s.donations) && (
            <div className="flex flex-wrap items-center gap-4">
              {s.showcase && (
                <Link to={{ hash: 'animais' }} className={cn(buttonVariants(), 'rounded-full px-6')}>
                  Conheça os animais
                </Link>
              )}
              {s.donations && (
                <Link
                  to={{ hash: 'ajudar' }}
                  className="min-h-11 content-center font-semibold text-slate-900 underline underline-offset-4"
                >
                  Quero ajudar
                </Link>
              )}
            </div>
          )}
        </div>
        <Cover photo={cover ? photos[cover.publication_id]?.[0] : undefined} name={cover?.public_name} />
      </section>

      {s.showcase && (
        <PortalSection
          id="animais"
          kicker="Adoção responsável"
          title="À procura de um lar"
          action={
            <Link to="/adocao" className={cn(buttonVariants({ variant: 'outline' }), 'rounded-full')}>
              Ver todos os animais
            </Link>
          }
        >
          {showcase.isPending ? (
            <Spinner label="Carregando animais…" />
          ) : showcase.isError ? (
            <Alert tone="error">{toAppError(showcase.error).message}</Alert>
          ) : highlights.length === 0 ? (
            <p className="text-slate-700">Nenhum animal na vitrine no momento.</p>
          ) : (
            <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {highlights.map((r) => (
                <li key={r.publication_id}>
                  <AnimalCard
                    row={r}
                    photo={photos[r.publication_id]?.[0]}
                    description={descriptions[r.publication_id]}
                  />
                </li>
              ))}
            </ul>
          )}
        </PortalSection>
      )}

      {s.institution && (
        <PortalSection id="sobre" kicker="Nosso trabalho" title="Quem somos">
          {config.description && (
            <p className="max-w-prose whitespace-pre-line text-lg text-slate-700">{config.description}</p>
          )}
          <Contacts config={config} />
        </PortalSection>
      )}

      {(s.transparency || s.indicators) && (
        <PortalSection
          id="transparencia"
          kicker="Prestação de contas"
          title="Transparência"
          action={
            <Link to="/transparencia" className={cn(buttonVariants({ variant: 'outline' }), 'rounded-full')}>
              Ver detalhes e escolher o período
            </Link>
          }
        >
          <TransparencySummary />
        </PortalSection>
      )}

      {s.donations && (
        <PortalSection id="ajudar" kicker="Como ajudar" title="Uma ajuda de cada vez" tint>
          <p className="max-w-prose whitespace-pre-line text-lg text-slate-800">{config.donation_info}</p>
        </PortalSection>
      )}

      {!anySection && (
        <Card>
          <p className="text-slate-700">Em breve, mais informações por aqui.</p>
        </Card>
      )}
    </div>
  );
}

function Kicker({ children }: { children: ReactNode }) {
  return <p className="text-xs font-bold uppercase tracking-[0.2em] text-brand-700">{children}</p>;
}

function PortalSection({
  id,
  kicker,
  title,
  action,
  tint,
  children,
}: {
  id: string;
  kicker: string;
  title: string;
  action?: ReactNode;
  tint?: boolean;
  children: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-24 border-t border-slate-200 py-10">
      <div className={cn('space-y-5', tint && 'rounded-3xl bg-wash p-6 md:p-10')}>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-2">
            <Kicker>{kicker}</Kicker>
            <h2 id={`${id}-title`} tabIndex={-1} className="font-serif text-4xl tracking-tight text-slate-900">
              {title}
            </h2>
          </div>
          {action}
        </div>
        {children}
      </div>
    </section>
  );
}

function Cover({ photo, name }: { photo?: SignedPhoto; name?: string }) {
  if (photo && name) {
    return (
      <PublicPhoto
        url={photo.url}
        alt={`Foto de ${name}`}
        className="aspect-[5/4] w-full rounded-b-3xl rounded-t-[42%]"
      />
    );
  }
  return (
    <div
      aria-hidden="true"
      className="flex aspect-[5/4] w-full flex-col justify-center gap-4 rounded-3xl bg-wash p-8 font-serif text-3xl text-slate-900 md:text-4xl"
    >
      <PawPrint className="size-10 text-brand-700" />
      <span>
        Acolher.
        <br />
        Cuidar.
        <br />
        Encontrar um lar.
      </span>
    </div>
  );
}

/** Totais do período padrão (fuso institucional), os mesmos da página de transparência. */
function TransparencySummary() {
  const query = useTransparency(null, true);
  if (query.isPending) return <Spinner />;
  if (query.isError) return <Alert tone="error">{toAppError(query.error).message}</Alert>;
  const data = query.data;
  return (
    <div className="space-y-4">
      <p className="text-slate-700">
        {formatDate(data.from)} a {formatDate(data.to)} · movimentações confirmadas, com estornos.
      </p>
      {data.financial && (
        <dl className="grid gap-3 sm:grid-cols-3">
          <Metric label="Receitas do período" value={formatBRL(data.financial.income)} />
          <Metric label="Despesas do período" value={formatBRL(data.financial.expenses)} />
          <Metric label="Resultado do período" value={formatBRL(data.financial.result)} />
        </dl>
      )}
      {data.indicators && (
        <dl className="grid gap-3 sm:grid-cols-3">
          <Metric label="Animais em acompanhamento (hoje)" value={String(data.indicators.animals_in_care)} />
          <Metric label="Animais na vitrine (hoje)" value={String(data.indicators.animals_published)} />
          <Metric label="Adoções no período" value={String(data.indicators.adoptions_in_period)} />
        </dl>
      )}
    </div>
  );
}

/** Contatos opcionais da instituição (nenhum é obrigatório, inclusive o endereço). */
function Contacts({ config, level = 'h3' }: { config: EnabledConfig; level?: 'h2' | 'h3' }) {
  const Heading = level;
  const contacts = config.contacts ?? {};
  const links = config.social_links ?? [];
  if (!contacts.email && !contacts.phone && !contacts.address && links.length === 0) return null;
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {(contacts.email || contacts.phone || contacts.address) && (
        <Card className="space-y-2">
          <Heading className="text-lg font-semibold">Contatos</Heading>
          <dl className="grid gap-x-4 gap-y-1 sm:grid-cols-[8rem_1fr]">
            {contacts.email && (
              <>
                <dt className="text-slate-600">E-mail</dt>
                <dd>
                  <a className="text-brand-700 underline underline-offset-4" href={`mailto:${contacts.email}`}>
                    {contacts.email}
                  </a>
                </dd>
              </>
            )}
            {contacts.phone && (
              <>
                <dt className="text-slate-600">Telefone</dt>
                <dd>{contacts.phone}</dd>
              </>
            )}
            {contacts.address && (
              <>
                <dt className="text-slate-600">Endereço</dt>
                <dd>{contacts.address}</dd>
              </>
            )}
          </dl>
        </Card>
      )}
      {links.length > 0 && (
        <Card className="space-y-2">
          <Heading className="text-lg font-semibold">Redes sociais</Heading>
          <ul className="flex flex-wrap gap-3">
            {links.map((l) => (
              <li key={l.url}>
                <a
                  className="text-brand-700 underline underline-offset-4"
                  href={l.url}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                >
                  {l.label}
                </a>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

export function AboutPage() {
  const config = usePortal();
  if (!config.sections.institution) return <PortalUnavailable />;
  return (
    <div className="space-y-6">
      <h1 className="font-serif text-4xl text-slate-900">Sobre</h1>
      {config.description && <p className="max-w-prose whitespace-pre-line text-slate-800">{config.description}</p>}
      <Contacts config={config} level="h2" />
    </div>
  );
}

export function HelpPage() {
  const config = usePortal();
  if (!config.sections.donations) return <PortalUnavailable />;
  return (
    <div className="space-y-6">
      <h1 className="flex items-center gap-2 font-serif text-4xl text-slate-900">
        <HeartHandshake className="size-6 text-brand-700" aria-hidden="true" />
        Como ajudar
      </h1>
      <Card>
        <p className="whitespace-pre-line text-slate-800">{config.donation_info}</p>
      </Card>
    </div>
  );
}

const formatDate = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('pt-BR', { timeZone: 'UTC' });

export function TransparencyPage() {
  const config = usePortal();
  const enabled = config.sections.transparency || config.sections.indicators;
  // Começa sem período: o padrão vem do servidor, no fuso institucional (o navegador pode estar em
  // outro dia, inclusive na virada do ano). Os campos mostram o período efetivo devolvido.
  const [period, setPeriod] = useState<{ from: string; to: string } | null>(null);
  const query = useTransparency(period, enabled);
  if (!enabled) return <PortalUnavailable />;
  const data = query.data;
  const shown = period ?? (data ? { from: data.from, to: data.to } : { from: '', to: '' });
  const change = (field: 'from' | 'to', value: string) => {
    if (value && shown.from && shown.to) setPeriod({ ...shown, [field]: value });
  };
  return (
    <div className="space-y-6">
      <h1 className="font-serif text-4xl text-slate-900">Transparência</h1>
      <Card className="grid gap-4 sm:grid-cols-2">
        <Field label="Início do período">
          {(p) => <Input {...p} type="date" value={shown.from} onChange={(e) => change('from', e.target.value)} />}
        </Field>
        <Field label="Fim do período">
          {(p) => <Input {...p} type="date" value={shown.to} onChange={(e) => change('to', e.target.value)} />}
        </Field>
      </Card>
      {query.isPending ? (
        <Spinner />
      ) : query.isError ? (
        <Alert tone="error">{toAppError(query.error).message}</Alert>
      ) : data ? (
        <>
          <p className="text-sm text-slate-700">
            Período apurado: {formatDate(data.from)} a {formatDate(data.to)}.
          </p>
          {data.financial && (
            <section aria-labelledby="fin-title" className="space-y-3">
              <h2 id="fin-title" className="text-lg font-semibold">
                Movimentação financeira
              </h2>
              <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Metric label="Receitas do período" value={formatBRL(data.financial.income)} />
                <Metric label="Despesas do período" value={formatBRL(data.financial.expenses)} />
                <Metric label="Resultado do período" value={formatBRL(data.financial.result)} />
                <Metric
                  label="Saldo das movimentações registradas"
                  value={formatBRL(data.financial.balance_until_to)}
                />
              </dl>
              <p className="text-sm text-slate-700">
                Receitas são doações em dinheiro confirmadas; despesas são gastos confirmados; estornos contam na data
                em que ocorreram. O saldo soma somente as movimentações registradas no sistema até o fim do período e
                não equivale a saldo bancário. Lançamentos pendentes e doações de materiais não entram nos valores (
                {data.financial.material_in_period} doação(ões) de materiais registrada(s) no período).
              </p>
            </section>
          )}
          {data.indicators && (
            <section aria-labelledby="ind-title" className="space-y-3">
              <h2 id="ind-title" className="text-lg font-semibold">
                Indicadores
              </h2>
              <dl className="grid gap-3 sm:grid-cols-3">
                <Metric label="Animais em acompanhamento (hoje)" value={String(data.indicators.animals_in_care)} />
                <Metric label="Animais na vitrine (hoje)" value={String(data.indicators.animals_published)} />
                <Metric label="Adoções no período" value={String(data.indicators.adoptions_in_period)} />
              </dl>
            </section>
          )}
        </>
      ) : null}
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <dt className="text-sm text-slate-600">{label}</dt>
      <dd className="text-xl font-semibold text-slate-900">{value}</dd>
    </div>
  );
}
