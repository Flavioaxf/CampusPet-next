import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useLocation } from 'react-router';
import { ChevronDown, Lightbulb, Monitor, Search, Smartphone } from 'lucide-react';
import { Spinner } from '@/components/ui/feedback';
import { Input } from '@/components/ui/form';
import { useProfile, type Role } from '@/features/auth/profile';
import { PRODUCT_NAME, ProductLogo } from '@/lib/product';
import { cn } from '@/lib/utils';
import type { ShotId } from './figures';
import {
  adapt,
  faqFor,
  manualFor,
  shotSize,
  stepShot,
  stepText,
  type Device,
  type Section,
  type Topic,
} from './manual';

const ROLE_NAME: Record<Role, string> = { manager: 'gestor', volunteer: 'voluntário' };

/** Mesmo ponto em que o painel troca o menu de três linhas pelo menu lateral (`md`, 768 px). */
const DESKTOP_QUERY = '(min-width: 768px)';

const desktopQuery = () => (typeof window.matchMedia === 'function' ? window.matchMedia(DESKTOP_QUERY) : null);

function useLayoutDevice(): Device {
  const desktop = useSyncExternalStore(
    (onChange) => {
      const mq = desktopQuery();
      mq?.addEventListener('change', onChange);
      return () => mq?.removeEventListener('change', onChange);
    },
    () => desktopQuery()?.matches ?? false,
    () => false,
  );
  return desktop ? 'computador' : 'celular';
}

/** Texto pesquisável sem acentos nem maiúsculas ("estorno" acha "Estornar"). */
const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

const topicText = (t: Topic, device: Device) =>
  fold(
    [
      t.title,
      t.intro && adapt(t.intro, device),
      ...(t.steps ?? []).map((st) => adapt(stepText(st), device)),
      ...(t.tips ?? []).map((tip) => adapt(tip, device)),
    ].join(' '),
  );

/**
 * Manual de uso (B-43, B-44): tarefas do dia a dia, passo a passo, com uma imagem da tela por passo
 * e perguntas frequentes. As telas e o texto seguem o layout em uso (celular ou computador), com uma
 * chave para ver a outra versão. Cada perfil vê só o que usa. Cores e logo do produto, fixas.
 */
export function ManualPage() {
  const { data: profile, isPending } = useProfile();
  const { hash } = useLocation();
  const [query, setQuery] = useState('');
  const layoutDevice = useLayoutDevice();
  const [chosen, setChosen] = useState<Device | null>(null);
  const device = chosen ?? layoutDevice;

  const role: Role = profile?.role ?? 'volunteer';
  const sections = useMemo(() => manualFor(role), [role]);
  const faq = useMemo(() => faqFor(role), [role]);

  const q = fold(query.trim());
  const filtered: Section[] = useMemo(
    () =>
      q
        ? sections
            .map((sec) => ({ ...sec, topics: sec.topics.filter((t) => topicText(t, device).includes(q)) }))
            .filter((sec) => sec.topics.length > 0)
        : sections,
    [q, sections, device],
  );
  const filteredFaq = q ? faq.filter((f) => fold(`${f.q} ${adapt(f.a, device)}`).includes(q)) : faq;
  const results = filtered.reduce((n, sec) => n + sec.topics.length, 0) + filteredFaq.length;

  // Link direto para um tópico (/app/ajuda#estornar): abre e mostra o tópico.
  useEffect(() => {
    const id = decodeURIComponent(hash.slice(1));
    if (!id || isPending) return;
    const el = document.getElementById(id);
    if (el instanceof HTMLDetailsElement) el.open = true;
    el?.scrollIntoView({ block: 'start' });
  }, [hash, isPending]);

  if (isPending) return <Spinner label="Carregando o manual…" />;

  return (
    <div className="product-brand space-y-8">
      <header className="overflow-hidden rounded-2xl border border-brand-100 bg-gradient-to-br from-brand-50 via-surface to-brand-50">
        <div className="flex items-center gap-4 p-5 sm:p-6">
          <ProductLogo className="aspect-[1055/927] h-14 shrink-0 text-brand-800 sm:h-16" />
          <div className="min-w-0">
            <p className="text-sm font-semibold tracking-wide text-brand-700 uppercase">{PRODUCT_NAME}</p>
            <h1 className="text-2xl font-semibold text-brand-900 sm:text-3xl">Manual de uso</h1>
          </div>
        </div>
        <p className="border-t border-brand-100 bg-surface/70 px-5 py-3 text-sm text-slate-700 sm:px-6">
          Passo a passo das tarefas do dia a dia, com a tela de cada passo. Você está vendo as partes que o perfil{' '}
          <strong className="font-semibold">{ROLE_NAME[role]}</strong> usa.
        </p>
      </header>

      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
        <div role="search" className="space-y-2">
          <label htmlFor="busca-manual" className="text-sm font-medium text-slate-800">
            Buscar no manual
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-slate-500"
              aria-hidden="true"
            />
            <Input
              id="busca-manual"
              type="search"
              className="pl-10"
              placeholder="Ex.: estorno, foto, convite"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        </div>
        <DeviceSwitch device={device} onChange={setChosen} />
      </div>
      {q && (
        <p role="status" className="-mt-4 text-sm text-slate-600">
          {results === 0
            ? 'Nada encontrado. Tente outra palavra.'
            : `${results} ${results === 1 ? 'resultado' : 'resultados'}.`}
        </p>
      )}

      {!q && (
        <nav aria-labelledby="sumario-titulo" className="space-y-3">
          <h2 id="sumario-titulo" className="text-lg font-semibold text-brand-900">
            Nesta página
          </h2>
          <ol className="grid gap-2 sm:grid-cols-2">
            {sections.map((sec, i) => (
              <li key={sec.id}>
                <TocLink href={`#${sec.id}`} badge={String(i + 1)} title={sec.title} summary={sec.summary} />
              </li>
            ))}
            <li>
              <TocLink
                href="#perguntas-frequentes"
                badge="?"
                title="Perguntas frequentes"
                summary="Dúvidas comuns e o que fazer."
                dark
              />
            </li>
          </ol>
        </nav>
      )}

      {filtered.map((sec) => (
        <section key={sec.id} id={sec.id} aria-labelledby={`${sec.id}-titulo`} className="scroll-mt-20 space-y-3">
          <div className="border-l-4 border-brand-700 pl-3">
            <h2 id={`${sec.id}-titulo`} className="text-xl font-semibold text-brand-900">
              {sec.title}
            </h2>
            <p className="text-sm text-slate-600">{sec.summary}</p>
          </div>
          <div className="space-y-2">
            {sec.topics.map((t) => (
              <TopicCard key={t.id} topic={t} device={device} forceOpen={q.length > 0} />
            ))}
          </div>
        </section>
      ))}

      {filteredFaq.length > 0 && (
        <section
          id="perguntas-frequentes"
          aria-labelledby="faq-titulo"
          className="scroll-mt-20 space-y-3 rounded-2xl bg-brand-50 p-4 sm:p-5"
        >
          <h2 id="faq-titulo" className="text-xl font-semibold text-brand-900">
            Perguntas frequentes
          </h2>
          <div className="space-y-2">
            {filteredFaq.map((f) => (
              <details key={f.q} open={q.length > 0 || undefined} className={cn(CARD, 'border-brand-100')}>
                <summary className={SUMMARY}>
                  {f.q}
                  <Chevron />
                </summary>
                <p className="border-t border-slate-100 px-4 pt-3 pb-4 text-slate-700">{adapt(f.a, device)}</p>
              </details>
            ))}
          </div>
        </section>
      )}

      <p className="text-center text-sm">
        <a href="#busca-manual" className="inline-flex min-h-11 items-center px-3 text-brand-700 underline">
          Voltar ao início do manual
        </a>
      </p>
    </div>
  );
}

/**
 * Cartão recolhível. O destaque ao passar o mouse vale para o cartão inteiro (borda e cor do título)
 * e só enquanto ele está fechado: aberto, o título não muda de cor nem se separa do conteúdo.
 */
const CARD =
  'group scroll-mt-20 rounded-xl border border-slate-200 bg-surface text-slate-900 transition-colors not-open:hover:border-brand-600 not-open:hover:text-brand-800 open:shadow-sm';

const SUMMARY =
  'flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 py-3 font-medium focus-visible:outline-2 focus-visible:outline-brand-600 [&::-webkit-details-marker]:hidden';

function Chevron() {
  return (
    <ChevronDown
      className="size-5 shrink-0 text-brand-700 transition-transform group-open:rotate-180"
      aria-hidden="true"
    />
  );
}

/** Escolha das telas mostradas; começa pelo layout em uso. */
function DeviceSwitch({ device, onChange }: { device: Device; onChange: (d: Device) => void }) {
  const options: Array<{ value: Device; label: string; Icon: typeof Monitor }> = [
    { value: 'celular', label: 'Celular', Icon: Smartphone },
    { value: 'computador', label: 'Computador', Icon: Monitor },
  ];
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium text-slate-800">Ver telas de</legend>
      <div className="inline-flex rounded-lg border border-slate-300 bg-surface p-1">
        {options.map(({ value, label, Icon }) => (
          <label
            key={value}
            className={cn(
              'flex min-h-10 cursor-pointer items-center gap-2 rounded-md px-3 text-sm font-medium text-slate-700 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand-600',
              device === value && 'bg-brand-solid text-white',
            )}
          >
            <input
              type="radio"
              name="dispositivo-manual"
              value={value}
              checked={device === value}
              onChange={() => onChange(value)}
              className="sr-only"
            />
            <Icon className="size-4" aria-hidden="true" />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function TocLink({
  href,
  badge,
  title,
  summary,
  dark,
}: {
  href: string;
  badge: string;
  title: string;
  summary: string;
  dark?: boolean;
}) {
  return (
    <a
      href={href}
      className="flex min-h-11 items-start gap-3 rounded-xl border border-slate-200 bg-surface p-3 hover:border-brand-600 hover:bg-brand-50 focus-visible:outline-2 focus-visible:outline-brand-600"
    >
      <span
        className={cn(
          'flex size-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-white',
          dark ? 'bg-brand-solid-strong' : 'bg-brand-solid',
        )}
      >
        {badge}
      </span>
      <span className="min-w-0">
        <span className="block font-medium text-slate-900">{title}</span>
        <span className="block text-sm text-slate-600">{summary}</span>
      </span>
    </a>
  );
}

function TopicCard({ topic, device, forceOpen }: { topic: Topic; device: Device; forceOpen: boolean }) {
  return (
    <details id={topic.id} open={forceOpen || undefined} className={CARD}>
      <summary className={SUMMARY}>
        {topic.title}
        <Chevron />
      </summary>
      <div className="space-y-4 border-t border-slate-100 px-4 pt-3 pb-4">
        {topic.intro && <p className="text-slate-700">{adapt(topic.intro, device)}</p>}
        {topic.steps && (
          <ol className="space-y-5">
            {topic.steps.map((step, i) => {
              const text = adapt(stepText(step), device);
              const shot = stepShot(step);
              return (
                <li key={text} className="grid grid-cols-[1.75rem_minmax(0,1fr)] gap-3">
                  <span
                    className="flex size-7 items-center justify-center rounded-full bg-brand-100 text-sm font-semibold text-brand-800"
                    aria-hidden="true"
                  >
                    {i + 1}
                  </span>
                  <div className="min-w-0 space-y-3 pt-0.5">
                    <p className="text-slate-800">{text}</p>
                    {shot && <Shot id={shot} device={device} alt={`Tela do passo ${i + 1}: ${text}`} />}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
        {topic.tips?.map((tip) => (
          <p key={adapt(tip, 'celular')} className="flex gap-2 rounded-lg bg-brand-50 p-3 text-sm text-slate-800">
            <Lightbulb className="mt-0.5 size-4 shrink-0 text-brand-700" aria-hidden="true" />
            <span>
              <span className="font-semibold text-brand-800">Dica: </span>
              {adapt(tip, device)}
            </span>
          </p>
        ))}
      </div>
    </details>
  );
}

/**
 * Tela do passo, com o ponto a tocar ou clicar destacado. No celular, num quadro de aparelho; no
 * computador, numa janela. Carrega só quando o tópico é aberto (loading lazy).
 */
function Shot({ id, device, alt }: { id: ShotId; device: Device; alt: string }) {
  const size = shotSize(device, id);
  const img = (
    <img
      src={`/ajuda/${device}/${id}.webp`}
      alt={alt}
      width={size.width}
      height={size.height}
      loading="lazy"
      decoding="async"
      className="block h-auto w-full bg-surface"
    />
  );
  if (device === 'celular') {
    return (
      <div className="w-full max-w-[17rem] overflow-hidden rounded-[1.5rem] border-[6px] border-[#1e293b] bg-[#1e293b] shadow-md">
        <div className="overflow-hidden rounded-[1.1rem]">{img}</div>
      </div>
    );
  }
  return (
    <div className="overflow-hidden rounded-lg border border-slate-300 bg-slate-100 shadow-md">
      <div className="flex items-center gap-1.5 border-b border-slate-300 px-3 py-2" aria-hidden="true">
        <span className="size-2.5 rounded-full bg-slate-300" />
        <span className="size-2.5 rounded-full bg-slate-300" />
        <span className="size-2.5 rounded-full bg-slate-300" />
      </div>
      {img}
    </div>
  );
}
