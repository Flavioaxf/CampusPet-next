import { useEffect, useState, type ReactNode } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  CalendarDays,
  ChartColumn,
  Copy,
  Gift,
  HeartHandshake,
  House,
  Mail,
  MessageSquare,
  PawPrint,
  Search,
  Share2,
  Users,
} from 'lucide-react';
import { Link, useLocation } from 'react-router';
import { Button, buttonVariants } from '@/components/ui/button';
import { Alert, Card, Spinner } from '@/components/ui/feedback';
import { Field, Input } from '@/components/ui/form';
import { toAppError } from '@/lib/errors';
import { formatBRL } from '@/lib/money';
import { cn } from '@/lib/utils';
import { formatPhone } from '@/lib/phone';
import { PortalUnavailable } from './PortalLayout';
import { AnimalCard, CardSkeletons } from './ShowcasePages';
import { PORTAL_SECTIONS, usePortal, type EnabledConfig } from './context';
import {
  DEFAULT_APPEARANCE,
  useCoverPhoto,
  useRefreshPortalConfig,
  useShowcase,
  useShowcaseCards,
  useTransparency,
  type Transparency,
} from './api';
import { PortalHero, type HeroCover } from './hero';
import { useReveal } from './reveal';

const HIGHLIGHTS = 3;
const FIRST_PAGE = { species: '', sex: '', ageGroup: '', page: 0 };

/**
 * Página inicial por rolagem, modelo Clássico: capa, animais (logo depois da capa), como funciona,
 * apresentação, transparência resumida e ajuda. Cada seção depende da sua própria chave (portal,
 * vitrine, instituição, transparência/indicadores, doações); seção desligada não aparece nem no
 * menu. A capa usa a foto pública elegível de um dos destaques (URL assinada e renovada); sem foto,
 * vira um bloco ilustrado. Números só aparecem quando a instituição os divulga.
 */
export function PortalHome() {
  const config = usePortal();
  const s = config.sections;
  const location = useLocation();
  const showcase = useShowcase(FIRST_PAGE, s.showcase);
  const highlights = s.showcase ? (showcase.data ?? []).slice(0, HIGHLIGHTS) : [];
  const { photos, descriptions } = useShowcaseCards(highlights, s.showcase);
  const look = config.appearance ?? DEFAULT_APPEARANCE;
  // Capa: a foto escolhida pelo gestor, se ainda for pública; senão a capa padrão (foto pública de
  // um dos destaques). Capa sem foto e modelo Compacto não usam foto. Foto que falha some.
  const wantsPhoto = look.model !== 'compact' && look.cover.mode !== 'none';
  const choice = wantsPhoto && look.cover.mode === 'photo' ? look.cover : null;
  const choiceRevision = choice?.revision ?? null;
  const chosen = useCoverPhoto(choiceRevision);
  const refreshConfig = useRefreshPortalConfig();
  // Link vencido sai da capa no horário de expiração, mesmo que a renovação ainda não tenha chegado.
  const [expiredUrl, setExpiredUrl] = useState<string | null>(null);
  useEffect(() => {
    const link = chosen.data;
    if (!link) return;
    const timer = setTimeout(() => setExpiredUrl(link.url), Math.max(0, Date.parse(link.expires_at) - Date.now()));
    return () => clearTimeout(timer);
  }, [chosen.data]);
  // Link de uma aparência mais nova que a lida: a página relê a configuração (uma vez por par de
  // revisões) em vez de ficar presa à anterior até a aba perder o foco.
  const linkRevision = chosen.data?.revision ?? null;
  useEffect(() => {
    if (choiceRevision !== null && linkRevision !== null && linkRevision !== choiceRevision) void refreshConfig();
  }, [choiceRevision, linkRevision, refreshConfig]);
  // Configuração e link são lidos em momentos diferentes: o link só vale se vier da mesma revisão da
  // aparência (mesma foto, publicação e enquadramento) que dá nome e destino à capa, se a última
  // renovação não falhou (o último link guardado pode ser de uma foto já retirada) e se não venceu.
  // Fora disso, capa padrão.
  const chosenMatches =
    !!choice &&
    !!chosen.data &&
    !chosen.isError &&
    chosen.data.url !== expiredUrl &&
    chosen.data.revision === choice.revision &&
    chosen.data.publication_id === choice.publication_id;
  const highlight = highlights.find((r) => photos[r.publication_id]?.[0]);
  const [failedCover, setFailedCover] = useState<string | null>(null);
  let heroCover: HeroCover | null = null;
  if (choice && chosenMatches) {
    heroCover = { url: chosen.data!.url, name: choice.public_name, to: `/adocao/${choice.publication_id}` };
  } else if (wantsPhoto && (!choice || chosen.isError || chosen.data !== undefined) && highlight) {
    const photo = photos[highlight.publication_id]![0]!;
    heroCover = { url: photo.url, name: highlight.public_name, to: `/adocao/${highlight.publication_id}` };
  }
  if (heroCover && heroCover.url === failedCover) heroCover = null;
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
      <PortalHero
        name={config.name}
        showcase={s.showcase}
        donations={s.donations}
        model={look.model}
        headline={look.headline}
        focusY={look.focus_y}
        cover={heroCover}
        onCoverFailed={() => setFailedCover(heroCover?.url ?? null)}
      />

      {s.showcase && (
        <PortalSection
          id="animais"
          kicker="Adoção"
          title="À procura de um lar"
          intro="Cada um tem seu jeito. Conheça a personalidade e veja se combinam com você."
          tone="white"
          action={
            <Link to="/adocao" className={cn(buttonVariants({ variant: 'outline' }), PILL)}>
              Ver todos os animais
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          }
        >
          {showcase.isPending ? (
            <CardSkeletons count={HIGHLIGHTS} />
          ) : showcase.isError ? (
            <Alert tone="error">{toAppError(showcase.error).message}</Alert>
          ) : highlights.length === 0 ? (
            <Card>
              <p className="text-slate-700">Nenhum animal na vitrine no momento.</p>
            </Card>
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

      {s.showcase && (
        <PortalSection
          id="como-funciona"
          kicker="Como funciona"
          title="Adotar, passo a passo"
          intro="Uma conversa com calma ajuda a encontrar a família certa para cada animal."
        >
          <HowItWorks form={s.form} whatsapp={s.whatsapp} contacts={hasPublicContacts(config)} />
        </PortalSection>
      )}

      {s.institution && (
        <PortalSection id="sobre" kicker="Nosso trabalho" title="Quem somos" tone="white">
          {config.description && (
            <p className="max-w-3xl whitespace-pre-line font-serif text-xl leading-relaxed text-slate-800 md:text-2xl">
              {config.description}
            </p>
          )}
          <Contacts config={config} />
        </PortalSection>
      )}

      {(s.transparency || s.indicators) && (
        <PortalSection
          id="transparencia"
          kicker="Prestação de contas"
          title="Transparência"
          tone="wash"
          action={
            <Link to="/transparencia" className={cn(buttonVariants({ variant: 'outline' }), PILL, 'bg-surface')}>
              Ver detalhes e escolher o período
            </Link>
          }
        >
          <TransparencySummary />
        </PortalSection>
      )}

      {s.donations && (
        <PortalSection
          id="ajudar"
          kicker="Como ajudar"
          title="Uma ajuda de cada vez"
          intro="Doar, conversar com a equipe ou espalhar a palavra: tudo faz diferença."
          tone="brand"
        >
          <HelpCards config={config} />
        </PortalSection>
      )}

      {!anySection && (
        <div className="mx-auto max-w-6xl px-4 pb-16">
          <Card>
            <p className="text-slate-700">Em breve, mais informações por aqui.</p>
          </Card>
        </div>
      )}
    </div>
  );
}

const PILL = 'rounded-full motion-safe:transition-transform motion-safe:active:scale-[0.98]';

function Kicker({ children, light }: { children: ReactNode; light?: boolean }) {
  return (
    <p className={cn('text-xs font-bold uppercase tracking-[0.2em]', light ? 'text-white/85' : 'text-brand-700')}>
      {children}
    </p>
  );
}

const SECTION_TONE = {
  canvas: 'bg-canvas',
  white: 'bg-surface',
  wash: 'bg-wash',
  brand: 'bg-brand-solid-strong text-white',
} as const;

/** Faixa de seção da página inicial, com animação discreta ao entrar na tela (ver `useReveal`). */
function PortalSection({
  id,
  kicker,
  title,
  intro,
  action,
  tone = 'canvas',
  children,
}: {
  id: string;
  kicker: string;
  title: string;
  intro?: string;
  action?: ReactNode;
  tone?: keyof typeof SECTION_TONE;
  children: ReactNode;
}) {
  const reveal = useReveal<HTMLDivElement>();
  const light = tone === 'brand';
  return (
    <section id={id} aria-labelledby={`${id}-title`} className={cn('scroll-mt-20', SECTION_TONE[tone])}>
      <div ref={reveal} className="mx-auto max-w-6xl space-y-8 px-4 py-14 md:py-20">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-3">
            <Kicker light={light}>{kicker}</Kicker>
            <h2
              id={`${id}-title`}
              tabIndex={-1}
              className={cn('font-serif text-4xl tracking-tight md:text-5xl', light ? 'text-white' : 'text-slate-900')}
            >
              {title}
            </h2>
            {intro && <p className={cn('max-w-xl text-lg', light ? 'text-white/90' : 'text-slate-700')}>{intro}</p>}
          </div>
          {action}
        </div>
        {children}
      </div>
    </section>
  );
}

/** Canal de contato publicado na seção institucional (endereço sozinho não é canal). */
function hasPublicContacts(config: EnabledConfig) {
  const c = config.contacts ?? {};
  return config.sections.institution && Boolean(c.email || c.phone || (config.social_links ?? []).length > 0);
}

/** Passos da adoção; o contato citado depende do que a instituição ligou (formulário, WhatsApp). */
function HowItWorks({ form, whatsapp, contacts }: { form: boolean; whatsapp: boolean; contacts: boolean }) {
  const contact =
    form && whatsapp
      ? 'Na página do animal, preencha o formulário de interesse ou converse pelo WhatsApp.'
      : form
        ? 'Na página do animal, preencha o formulário de interesse.'
        : whatsapp
          ? 'Na página do animal, converse com a equipe pelo WhatsApp.'
          : contacts
            ? 'Fale com a equipe pelos contatos da seção “Quem somos”.'
            : null;
  // Sem canal público de interesse, a vitrine é só informativa (RN-17): nada de pedir contato.
  const steps = contact
    ? [
        { icon: Search, title: 'Conheça os animais', text: 'Veja fotos e a personalidade de cada um na vitrine.' },
        { icon: MessageSquare, title: 'Mostre seu interesse', text: contact },
        { icon: Users, title: 'Converse com a equipe', text: 'A equipe entra em contato para vocês se conhecerem.' },
        {
          icon: House,
          title: 'Boas-vindas ao novo lar',
          text: 'Com tudo combinado, a adoção é registrada pela equipe.',
        },
      ]
    : [
        { icon: Search, title: 'Conheça os animais', text: 'Veja fotos e a personalidade de cada um na vitrine.' },
        {
          icon: House,
          title: 'Acompanhe as novidades',
          text: 'Novos animais entram na vitrine quando ficam prontos para um novo lar.',
        },
      ];
  return (
    <ol className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
      {steps.map((step, i) => (
        <li key={step.title} className="relative rounded-3xl border border-slate-200 bg-surface p-6">
          <span aria-hidden="true" className="absolute right-5 top-3 font-serif text-5xl text-wash">
            {i + 1}
          </span>
          <span className="grid size-12 place-items-center rounded-2xl bg-brand-solid text-white">
            <step.icon className="size-6" aria-hidden="true" />
          </span>
          <h3 className="mt-4 text-lg font-semibold text-slate-900">
            <span className="sr-only">Passo {i + 1}: </span>
            {step.title}
          </h3>
          <p className="mt-1 text-slate-700">{step.text}</p>
        </li>
      ))}
    </ol>
  );
}

/** Cartões de ajuda: doação (texto configurado, com cópia), contato da equipe e divulgação. */
function HelpCards({ config }: { config: EnabledConfig }) {
  const contacts = config.sections.institution ? (config.contacts ?? {}) : {};
  const [notice, setNotice] = useState('');
  const say = (text: string) => {
    setNotice(text);
    window.setTimeout(() => setNotice(''), 3000);
  };
  const copy = async (text: string, done: string) => {
    try {
      await navigator.clipboard.writeText(text);
      say(done);
    } catch {
      say('Não foi possível copiar. Selecione o texto e copie manualmente.');
    }
  };
  const share = async () => {
    const url = `${window.location.origin}/`;
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: config.name, url });
      } catch {
        // Compartilhamento cancelado pela pessoa: nada a fazer.
      }
      return;
    }
    await copy(url, 'Link do portal copiado.');
  };
  const card = 'flex flex-col gap-3 rounded-3xl bg-surface p-6 text-slate-900 shadow-sm';
  return (
    <div className="space-y-4">
      <ul className="grid gap-5 md:grid-cols-3">
        {config.donation_info && (
          <li className={card}>
            <IconBadge icon={Gift} />
            <h3 className="font-serif text-2xl">Doe</h3>
            <p className="whitespace-pre-line rounded-2xl border border-dashed border-slate-300 bg-canvas p-4 text-slate-800">
              {config.donation_info}
            </p>
            <Button
              variant="outline"
              className={cn(PILL, 'mt-auto self-start')}
              onClick={() => void copy(config.donation_info ?? '', 'Informações de doação copiadas.')}
            >
              <Copy className="size-4" aria-hidden="true" />
              Copiar informações
            </Button>
          </li>
        )}
        {contacts.email || contacts.phone ? (
          <li className={card}>
            <IconBadge icon={Mail} />
            <h3 className="font-serif text-2xl">Fale com a equipe</h3>
            <p className="text-slate-700">Tire dúvidas sobre adoção, doações ou voluntariado.</p>
            {contacts.email ? (
              <a
                href={`mailto:${contacts.email}`}
                className={cn(buttonVariants({ variant: 'outline' }), PILL, 'mt-auto self-start')}
              >
                Enviar e-mail
              </a>
            ) : (
              <p className="mt-auto font-semibold">{formatPhone(contacts.phone ?? '')}</p>
            )}
          </li>
        ) : null}
        <li className={card}>
          <IconBadge icon={Share2} />
          <h3 className="font-serif text-2xl">Divulgue</h3>
          <p className="text-slate-700">Compartilhar o portal ajuda os animais a serem vistos por mais pessoas.</p>
          <Button variant="outline" className={cn(PILL, 'mt-auto self-start')} onClick={() => void share()}>
            <Share2 className="size-4" aria-hidden="true" />
            Compartilhar o portal
          </Button>
        </li>
      </ul>
      <p role="status" className="min-h-6 text-white">
        {notice}
      </p>
    </div>
  );
}

function IconBadge({ icon: Icon }: { icon: typeof Gift }) {
  return (
    <span className="grid size-12 place-items-center rounded-2xl bg-brand-solid text-white">
      <Icon className="size-6" aria-hidden="true" />
    </span>
  );
}

/**
 * Cada grupo de números exige a chave atual da configuração e o bloco devolvido pelo servidor: uma
 * resposta anterior em cache não reexibe números que a instituição acabou de desligar.
 */
function authorized(data: Transparency, sections: EnabledConfig['sections']): Transparency {
  return {
    ...data,
    financial: sections.transparency ? data.financial : undefined,
    indicators: sections.indicators ? data.indicators : undefined,
  };
}

/** Totais do período padrão (fuso institucional), os mesmos da página de transparência. */
function TransparencySummary() {
  const { sections } = usePortal();
  const query = useTransparency(null, true);
  if (query.isPending) return <Spinner label="Carregando transparência…" />;
  if (query.isError) return <Alert tone="error">{toAppError(query.error).message}</Alert>;
  const data = authorized(query.data, sections);
  const result = data.financial ? Number(data.financial.result) : 0;
  return (
    <div className="space-y-5">
      <p className="inline-flex items-center gap-2 rounded-full bg-surface px-4 py-2 text-sm text-slate-800 ring-1 ring-slate-200">
        <CalendarDays className="size-4 text-brand-700" aria-hidden="true" />
        {formatDate(data.from)} a {formatDate(data.to)} · movimentações confirmadas, com estornos
      </p>
      {data.financial && (
        <dl className="grid gap-4 md:grid-cols-3">
          <BigMetric
            icon={ArrowUp}
            tone="income"
            label="Receitas do período"
            value={formatBRL(data.financial.income)}
            note="Entradas"
          />
          <BigMetric
            icon={ArrowDown}
            tone="expense"
            label="Despesas do período"
            value={formatBRL(data.financial.expenses)}
            note="Saídas"
          />
          <BigMetric
            icon={ChartColumn}
            tone="result"
            label="Resultado do período"
            value={formatBRL(data.financial.result)}
            note={
              result > 0
                ? 'Positivo: entrou mais do que saiu'
                : result < 0
                  ? 'Negativo: saiu mais do que entrou'
                  : 'Entradas e saídas iguais'
            }
          />
        </dl>
      )}
      {data.indicators && (
        <dl className="grid gap-4 md:grid-cols-3">
          <BigMetric
            icon={PawPrint}
            tone="result"
            label="Animais em acompanhamento (hoje)"
            value={String(data.indicators.animals_in_care)}
          />
          <BigMetric
            icon={House}
            tone="result"
            label="Animais na vitrine (hoje)"
            value={String(data.indicators.animals_published)}
          />
          <BigMetric
            icon={HeartHandshake}
            tone="result"
            label="Adoções no período"
            value={String(data.indicators.adoptions_in_period)}
          />
        </dl>
      )}
      {data.financial && (
        <p className="text-sm text-slate-700">
          Doações de materiais e lançamentos pendentes não entram nesses valores.
        </p>
      )}
    </div>
  );
}

const METRIC_TONE = {
  income: 'bg-emerald-100 text-emerald-800',
  expense: 'bg-rose-100 text-rose-800',
  result: 'bg-brand-50 text-brand-700',
} as const;

/** Número com ícone e cor sempre acompanhados de texto (a cor nunca é a única informação). */
function BigMetric({
  icon: Icon,
  tone,
  label,
  value,
  note,
}: {
  icon: typeof Gift;
  tone: keyof typeof METRIC_TONE;
  label: string;
  value: string;
  note?: string;
}) {
  return (
    // Dentro de <dl>, o <div> só pode conter <dt>/<dd>: o ícone fica dentro do <dt>, posicionado à esquerda.
    <div className="relative min-w-0 rounded-3xl border border-slate-200 bg-surface p-5 pl-20">
      <dt className="text-sm text-slate-600">
        <span
          className={cn('absolute top-5 left-5 grid size-11 place-items-center rounded-xl', METRIC_TONE[tone])}
          aria-hidden="true"
        >
          <Icon className="size-5" />
        </span>
        {label}
      </dt>
      <dd className="text-2xl font-bold tracking-tight text-slate-900">{value}</dd>
      {note && <dd className="text-sm text-slate-600">{note}</dd>}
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
                <dd>{formatPhone(contacts.phone)}</dd>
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
  const data = query.data ? authorized(query.data, config.sections) : undefined;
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
    <div className="rounded-lg border border-slate-200 bg-surface p-4 shadow-sm">
      <dt className="text-sm text-slate-600">{label}</dt>
      <dd className="text-xl font-semibold text-slate-900">{value}</dd>
    </div>
  );
}
