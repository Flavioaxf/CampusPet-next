import { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router';
import { ChevronDown, Lightbulb, Search } from 'lucide-react';
import { Spinner } from '@/components/ui/feedback';
import { Input } from '@/components/ui/form';
import { useProfile, type Role } from '@/features/auth/profile';
import { PRODUCT_NAME, ProductLogo } from '@/lib/product';
import { cn } from '@/lib/utils';
import { faqFor, figureSize, manualFor, type ManualFigure, type Section, type Topic } from './manual';

const ROLE_NAME: Record<Role, string> = { manager: 'gestor', volunteer: 'voluntário' };

/** Texto pesquisável sem acentos nem maiúsculas ("estorno" acha "Estornar"). */
const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

const topicText = (t: Topic) => fold([t.title, t.intro, ...(t.steps ?? []), ...(t.tips ?? [])].join(' '));

/**
 * Manual de uso (B-43): tarefas do dia a dia com imagens e perguntas frequentes. Cada perfil vê só o
 * que usa. As cores e a logo são as do produto, fixas (classe `product-brand`), e não as da instituição.
 */
export function ManualPage() {
  const { data: profile, isPending } = useProfile();
  const { hash } = useLocation();
  const [query, setQuery] = useState('');

  const role: Role = profile?.role ?? 'volunteer';
  const sections = useMemo(() => manualFor(role), [role]);
  const faq = useMemo(() => faqFor(role), [role]);

  const q = fold(query.trim());
  const filtered: Section[] = useMemo(
    () =>
      q
        ? sections
            .map((s) => ({ ...s, topics: s.topics.filter((t) => topicText(t).includes(q)) }))
            .filter((s) => s.topics.length > 0)
        : sections,
    [q, sections],
  );
  const filteredFaq = q ? faq.filter((f) => fold(`${f.q} ${f.a}`).includes(q)) : faq;
  const results = filtered.reduce((n, s) => n + s.topics.length, 0) + filteredFaq.length;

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
      <header className="overflow-hidden rounded-2xl border border-brand-100 bg-gradient-to-br from-brand-50 via-white to-brand-50">
        <div className="flex items-center gap-4 p-5 sm:p-6">
          <ProductLogo className="aspect-[1055/927] h-14 shrink-0 text-brand-800 sm:h-16" />
          <div className="min-w-0">
            <p className="text-sm font-semibold tracking-wide text-brand-700 uppercase">{PRODUCT_NAME}</p>
            <h1 className="text-2xl font-semibold text-brand-900 sm:text-3xl">Manual de uso</h1>
          </div>
        </div>
        <p className="border-t border-brand-100 bg-white/70 px-5 py-3 text-sm text-slate-700 sm:px-6">
          Passo a passo das tarefas do dia a dia, com imagens da tela. Você está vendo as partes que o perfil{' '}
          <strong className="font-semibold">{ROLE_NAME[role]}</strong> usa.
        </p>
      </header>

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
        {q && (
          <p role="status" className="text-sm text-slate-600">
            {results === 0
              ? 'Nada encontrado. Tente outra palavra.'
              : `${results} ${results === 1 ? 'resultado' : 'resultados'}.`}
          </p>
        )}
      </div>

      {!q && (
        <nav aria-labelledby="sumario-titulo" className="space-y-3">
          <h2 id="sumario-titulo" className="text-lg font-semibold text-brand-900">
            Nesta página
          </h2>
          <ol className="grid gap-2 sm:grid-cols-2">
            {sections.map((s, i) => (
              <li key={s.id}>
                <a
                  href={`#${s.id}`}
                  className="flex min-h-11 items-start gap-3 rounded-xl border border-slate-200 bg-white p-3 hover:border-brand-600 hover:bg-brand-50 focus-visible:outline-2 focus-visible:outline-brand-600"
                >
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-brand-700 text-sm font-semibold text-white">
                    {i + 1}
                  </span>
                  <span className="min-w-0">
                    <span className="block font-medium text-slate-900">{s.title}</span>
                    <span className="block text-sm text-slate-600">{s.summary}</span>
                  </span>
                </a>
              </li>
            ))}
            <li>
              <a
                href="#perguntas-frequentes"
                className="flex min-h-11 items-start gap-3 rounded-xl border border-slate-200 bg-white p-3 hover:border-brand-600 hover:bg-brand-50 focus-visible:outline-2 focus-visible:outline-brand-600"
              >
                <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-brand-800 text-sm font-semibold text-white">
                  ?
                </span>
                <span className="min-w-0">
                  <span className="block font-medium text-slate-900">Perguntas frequentes</span>
                  <span className="block text-sm text-slate-600">Dúvidas comuns e o que fazer.</span>
                </span>
              </a>
            </li>
          </ol>
        </nav>
      )}

      {filtered.map((s) => (
        <section key={s.id} id={s.id} aria-labelledby={`${s.id}-titulo`} className="scroll-mt-20 space-y-3">
          <div className="border-l-4 border-brand-700 pl-3">
            <h2 id={`${s.id}-titulo`} className="text-xl font-semibold text-brand-900">
              {s.title}
            </h2>
            <p className="text-sm text-slate-600">{s.summary}</p>
          </div>
          <div className="space-y-2">
            {s.topics.map((t) => (
              <TopicCard key={t.id} topic={t} forceOpen={q.length > 0} />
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
              <details key={f.q} open={q.length > 0 || undefined} className="group rounded-xl bg-white">
                <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 py-3 font-medium text-slate-900 focus-visible:outline-2 focus-visible:outline-brand-600 [&::-webkit-details-marker]:hidden">
                  {f.q}
                  <ChevronDown
                    className="size-5 shrink-0 text-brand-700 transition-transform group-open:rotate-180"
                    aria-hidden="true"
                  />
                </summary>
                <p className="px-4 pb-4 text-slate-700">{f.a}</p>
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

function TopicCard({ topic, forceOpen }: { topic: Topic; forceOpen: boolean }) {
  return (
    <details
      id={topic.id}
      open={forceOpen || undefined}
      className="group scroll-mt-20 rounded-xl border border-slate-200 bg-white open:shadow-sm"
    >
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-xl px-4 py-3 font-medium text-slate-900 hover:bg-brand-50 focus-visible:outline-2 focus-visible:outline-brand-600 [&::-webkit-details-marker]:hidden">
        {topic.title}
        <ChevronDown
          className="size-5 shrink-0 text-brand-700 transition-transform group-open:rotate-180"
          aria-hidden="true"
        />
      </summary>
      <div className="space-y-4 border-t border-slate-100 px-4 pt-3 pb-4">
        {topic.intro && <p className="text-slate-700">{topic.intro}</p>}
        {topic.steps && (
          <ol className="space-y-3">
            {topic.steps.map((step, i) => (
              <li key={step} className="grid grid-cols-[1.75rem_minmax(0,1fr)] gap-3">
                <span
                  className="flex size-7 items-center justify-center rounded-full bg-brand-100 text-sm font-semibold text-brand-800"
                  aria-hidden="true"
                >
                  {i + 1}
                </span>
                <span className="pt-0.5 text-slate-800">{step}</span>
              </li>
            ))}
          </ol>
        )}
        {topic.figures && (
          <div className={cn('grid gap-4', topic.figures.length > 1 && 'sm:grid-cols-2')}>
            {topic.figures.map((f) => (
              <Figure key={f.id} figure={f} />
            ))}
          </div>
        )}
        {topic.tips?.map((tip) => (
          <p key={tip} className="flex gap-2 rounded-lg bg-brand-50 p-3 text-sm text-slate-800">
            <Lightbulb className="mt-0.5 size-4 shrink-0 text-brand-700" aria-hidden="true" />
            <span>
              <span className="font-semibold text-brand-800">Dica: </span>
              {tip}
            </span>
          </p>
        ))}
      </div>
    </details>
  );
}

/** Captura da tela num quadro de celular; carrega só quando o tópico é aberto (loading lazy). */
function Figure({ figure }: { figure: ManualFigure }) {
  const size = figureSize(figure.id);
  return (
    <figure className="mx-auto w-full max-w-xs">
      <div className="overflow-hidden rounded-[1.25rem] border-4 border-slate-800 bg-slate-800 shadow-md">
        <img
          src={`/ajuda/${figure.id}.webp`}
          alt={figure.alt}
          width={size.width}
          height={size.height}
          loading="lazy"
          decoding="async"
          className="block h-auto w-full rounded-[0.9rem] bg-white"
        />
      </div>
      {figure.caption && <figcaption className="mt-2 text-center text-sm text-slate-600">{figure.caption}</figcaption>}
    </figure>
  );
}
