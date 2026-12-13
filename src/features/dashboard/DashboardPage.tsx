import { useEffect, useState, type ReactNode } from 'react';
import { ArrowRight, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, Globe, Plus } from 'lucide-react';
import { Link } from 'react-router';
import { buttonVariants } from '@/components/ui/button';
import { Alert, Card } from '@/components/ui/feedback';
import { formatDate, institutionToday } from '@/features/animals/labels';
import { usePortalConfig } from '@/features/portal/api';
import { useProfile } from '@/features/auth/profile';
import { useSummary } from '@/features/finance/api';
import { toAppError } from '@/lib/errors';
import { formatBRL } from '@/lib/money';
import { cn } from '@/lib/utils';
import {
  ATTENTION_PAGE,
  useAttentionAnimals,
  useAttentionMore,
  useDashboardOverview,
  type AttentionAnimal,
} from './api';
import { longDate, monthLabel, monthPeriod, monthShort, shiftMonth } from './period';

type Overview = NonNullable<ReturnType<typeof useDashboardOverview>['data']>;

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
const dash = '–';

/** Data institucional de hoje, conferida a cada minuto: o painel aberto acompanha a virada do dia. */
function useInstitutionDay() {
  const [day, setDay] = useState(institutionToday);
  useEffect(() => {
    const id = window.setInterval(() => setDay(institutionToday()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  return day;
}

// ---- Página ------------------------------------------------------------------------------------

/**
 * Visão geral (RF-14). Primeira tela: o que pede ação ao lado do resumo do mês escolhido; abaixo, a
 * situação de hoje, que não muda com o mês. Os números vêm do banco (`dashboard_overview`); os
 * financeiros, só para o gestor, da mesma consulta da aba Resumo (`finance_summary`).
 */
export function DashboardPage() {
  const { data: profile } = useProfile();
  const isManager = profile?.role === 'manager';
  const today = useInstitutionDay();
  const currentMonth = today.slice(0, 7);
  // Só uma escolha explícita de mês anterior fica guardada; sem ela, o painel acompanha o mês atual,
  // inclusive se ficar aberto na virada do mês.
  const [chosen, setChosen] = useState<string | null>(null);
  const month = chosen && chosen < currentMonth ? chosen : currentMonth;
  const setMonth = (next: string) => setChosen(next < currentMonth ? next : null);
  const period = monthPeriod(month, today);

  // Pendências e situação de hoje não dependem do mês escolhido.
  const current = monthPeriod(currentMonth, today);
  const now = useDashboardOverview(current.from, current.to);
  const chosenMonth = useDashboardOverview(period.from, period.to);
  const portal = usePortalConfig();
  const portalOn = portal.data?.portal_enabled === true;

  return (
    <div className="space-y-4 lg:space-y-5">
      <header className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm text-slate-600">{longDate(today)}</p>
          <h1 className="text-2xl font-semibold tracking-tight">Visão geral</h1>
        </div>
        {/* B-42: no celular, ícone com rótulo curto ("Novo", "Portal"); a partir de sm, o texto inteiro.
            B-35: "Ver o portal" só aparece com o portal ligado. */}
        <div className="flex shrink-0 gap-2">
          <Link
            to="/app/animais/novo"
            title="Cadastrar animal"
            className={cn(buttonVariants({ variant: 'outline' }), 'px-3 sm:px-4 md:min-h-9')}
          >
            <Plus className="size-5 sm:size-4" aria-hidden="true" />
            <span className="sm:hidden">
              Novo<span className="sr-only"> animal</span>
            </span>
            <span className="hidden sm:inline">Cadastrar animal</span>
          </Link>
          {portalOn && (
            <Link
              to="/"
              title="Ver o portal"
              className={cn(buttonVariants({ variant: 'ghost' }), 'px-3 sm:px-4 md:min-h-9')}
            >
              <Globe className="size-5 sm:size-4" aria-hidden="true" />
              <span className="sm:hidden">Portal</span>
              <span className="hidden sm:inline">Ver o portal</span>
            </Link>
          )}
        </div>
      </header>

      {/* Celular: atenção → situação de hoje → resumo do mês. Computador: atenção e resumo lado a lado,
          situação de hoje na faixa de baixo. */}
      <div className="grid items-start gap-4 lg:grid-cols-2 lg:gap-5">
        <AttentionSection isManager={isManager} query={now} />
        <TodaySection query={now} className="lg:order-last lg:col-span-2" />
        <MonthSection
          isManager={isManager}
          month={month}
          currentMonth={currentMonth}
          period={period}
          query={chosenMonth}
          onMonth={setMonth}
        />
      </div>
    </div>
  );
}

// ---- Precisa de atenção --------------------------------------------------------------------------

type Tone = 'urgent' | 'decision' | 'follow';
type Item = {
  key: string;
  tone: Tone;
  count: number;
  title: string;
  to: string;
  action: string;
  animals?: AttentionAnimal[];
};

function attentionItems(d: Overview, isManager: boolean, animals: AttentionAnimal[]): Item[] {
  const items: Item[] = [];
  const critical = animals.filter((a) => a.reason === 'critical');
  const suspended = animals.filter((a) => a.reason === 'suspended');

  if (isManager) {
    items.push({
      key: 'death',
      tone: 'urgent',
      count: d.approvals_death,
      title: plural(d.approvals_death, 'registro de óbito para confirmar', 'registros de óbito para confirmar'),
      to: '/app/pendencias?tipo=death',
      action: 'Revisar',
    });
  }
  items.push({
    key: 'critical',
    tone: 'urgent',
    count: d.animals_critical,
    title: plural(d.animals_critical, 'animal em condição grave', 'animais em condição grave'),
    to: '/app/animais',
    action: 'Ver animais',
    animals: critical,
  });
  if (isManager) {
    items.push(
      {
        key: 'adoption',
        tone: 'decision',
        count: d.approvals_adoption,
        title: plural(d.approvals_adoption, 'adoção proposta aguarda decisão', 'adoções propostas aguardam decisão'),
        to: '/app/pendencias?tipo=adoption',
        action: 'Decidir',
      },
      {
        key: 'publication',
        tone: 'decision',
        count: d.approvals_publication,
        title: plural(
          d.approvals_publication,
          'publicação no portal aguarda decisão',
          'publicações no portal aguardam decisão',
        ),
        to: '/app/pendencias?tipo=publication',
        action: 'Decidir',
      },
      {
        key: 'financial',
        tone: 'decision',
        count: d.approvals_financial,
        title: plural(
          d.approvals_financial,
          'lançamento financeiro aguarda aprovação',
          'lançamentos financeiros aguardam aprovação',
        ),
        to: '/app/pendencias?tipo=financial_entry',
        action: 'Decidir',
      },
    );
  }
  items.push(
    {
      key: 'approved',
      tone: 'decision',
      count: d.requests_approved,
      title: plural(
        d.requests_approved,
        'pedido aprovado sem adoção registrada',
        'pedidos aprovados sem adoção registrada',
      ),
      to: '/app/adocoes?status=approved',
      action: isManager ? 'Registrar' : 'Abrir',
    },
    {
      key: 'received',
      tone: 'decision',
      count: d.requests_received,
      title: plural(d.requests_received, 'pedido de interesse novo', 'pedidos de interesse novos'),
      to: '/app/adocoes?status=received',
      action: 'Analisar',
    },
    {
      key: 'in_review',
      tone: 'follow',
      count: d.requests_in_review,
      title: plural(d.requests_in_review, 'pedido em análise', 'pedidos em análise'),
      to: '/app/adocoes?status=in_review',
      action: 'Acompanhar',
    },
  );
  if (isManager) {
    items.push({
      key: 'suspended',
      tone: 'decision',
      count: d.animals_suspended,
      title: plural(
        d.animals_suspended,
        'animal com exposição suspensa para revisar',
        'animais com exposição suspensa para revisar',
      ),
      to: '/app/animais',
      action: 'Ver animais',
      animals: suspended,
    });
  } else {
    const own = d.approvals_death + d.approvals_adoption + d.approvals_publication + d.approvals_financial;
    items.push({
      key: 'own',
      tone: 'follow',
      count: own,
      title: plural(own, 'proposta sua aguarda decisão do gestor', 'propostas suas aguardam decisão do gestor'),
      to: '/app/pendencias',
      action: 'Acompanhar',
    });
  }
  return items.filter((i) => i.count > 0);
}

const TONE_DOT: Record<Tone, string> = {
  urgent: 'bg-red-600',
  decision: 'bg-amber-500',
  follow: 'bg-slate-400',
};

function SectionTitle({ id, children, aside }: { id: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 lg:min-h-11">
      <h2 id={id} className="text-lg font-semibold">
        {children}
      </h2>
      {aside}
    </div>
  );
}

function AttentionSection({
  isManager,
  query,
}: {
  isManager: boolean;
  query: ReturnType<typeof useDashboardOverview>;
}) {
  const animals = useAttentionAnimals();
  const items = query.data ? attentionItems(query.data, isManager, animals.data ?? []) : [];
  const total = items.reduce((sum, i) => sum + i.count, 0);

  return (
    <section aria-labelledby="attention-title" className="space-y-2">
      <SectionTitle
        id="attention-title"
        aside={
          query.data &&
          total > 0 && (
            <span className="text-sm text-slate-600">
              {total} {plural(total, 'item', 'itens')}
            </span>
          )
        }
      >
        Precisa de atenção
      </SectionTitle>
      {query.isError ? (
        <LoadError error={query.error} onRetry={() => void query.refetch()} />
      ) : !query.data ? (
        <Card className="p-4 text-sm text-slate-600" role="status">
          Carregando pendências…
        </Card>
      ) : items.length === 0 ? (
        <Card className="flex items-center gap-3 p-4">
          <CheckCircle2 className="size-5 shrink-0 text-emerald-700" aria-hidden="true" />
          <div>
            <p className="font-medium">Nada pendente agora.</p>
            <p className="text-sm text-slate-600">
              Propostas, pedidos de adoção e alertas de saúde aparecem aqui assim que chegarem.
            </p>
          </div>
        </Card>
      ) : (
        <Card className="@container p-0">
          <ul className="divide-y divide-slate-100">
            {items.map((item) => (
              <AttentionRow key={item.key} item={item} />
            ))}
          </ul>
        </Card>
      )}
    </section>
  );
}

const FIRST_NAMES = 5;

function AnimalLink({ animal }: { animal: AttentionAnimal }) {
  return (
    <Link
      to={`/app/animais/${animal.animal_id}`}
      state={{ tab: animal.reason === 'suspended' ? 'situacao' : 'saude' }}
      className="font-medium text-brand-700 underline underline-offset-2 hover:text-brand-800"
    >
      {animal.name}
    </Link>
  );
}

function AttentionRow({ item }: { item: Item }) {
  const [expanded, setExpanded] = useState(false);
  const [requested, setRequested] = useState(false);
  const loaded = item.animals ?? [];
  const reason = loaded[0]?.reason ?? '';
  const total = loaded[0]?.total_count ?? item.count;
  // Mais nomes só depois de pedidos; cada página avança a partir do último animal recebido.
  const more = useAttentionMore(reason, loaded.at(-1)?.animal_id, expanded && requested);
  const extra = more.data?.pages.flat() ?? [];
  const shown = expanded ? [...loaded, ...extra] : loaded.slice(0, FIRST_NAMES);
  const hasMore = requested ? Boolean(more.hasNextPage) : loaded.length === ATTENTION_PAGE;
  const remaining = Math.max(0, total - loaded.length - extra.length);
  const busy = requested && (more.isPending || more.isFetchingNextPage);
  const linkButton = 'font-medium text-slate-700 underline underline-offset-2 hover:text-slate-900';
  return (
    <li className="flex items-center gap-3 px-4 py-2 @max-xs:flex-wrap @max-xs:gap-y-1">
      <span className={cn('size-2 shrink-0 rounded-full', TONE_DOT[item.tone])} aria-hidden="true" />
      <p className="min-w-0 flex-1 py-1.5 text-[0.9375rem] leading-snug text-slate-900 @max-xs:basis-[calc(100%-1.25rem)]">
        <span className="font-semibold tabular-nums">{item.count}</span> {item.title}
        {shown.length > 0 && (
          <>
            {': '}
            {shown.map((a, i) => (
              <span key={a.animal_id}>
                {i > 0 && ', '}
                <AnimalLink animal={a} />
              </span>
            ))}
            {total > FIRST_NAMES && (
              <>
                {' '}
                <button
                  type="button"
                  className={cn(linkButton, 'text-sm')}
                  aria-expanded={expanded}
                  onClick={() => {
                    setExpanded((v) => !v);
                    setRequested(false);
                  }}
                >
                  {expanded ? 'Mostrar menos' : `Ver mais ${loaded.length - FIRST_NAMES} nomes`}
                </button>
              </>
            )}
            {expanded && busy && <span className="text-sm text-slate-600"> · Carregando…</span>}
            {expanded && requested && more.isError && !busy && (
              <span className="text-sm">
                {' · Não foi possível carregar mais nomes. '}
                <button
                  type="button"
                  className={linkButton}
                  onClick={() => void (more.data ? more.fetchNextPage() : more.refetch())}
                >
                  Tentar novamente
                </button>
              </span>
            )}
            {expanded && hasMore && !busy && !more.isError && (
              <span className="text-sm">
                {' · '}
                <button
                  type="button"
                  className={linkButton}
                  onClick={() => (requested ? void more.fetchNextPage() : setRequested(true))}
                >
                  {remaining > 0 ? `Carregar mais (${remaining} restantes)` : 'Carregar mais'}
                </button>
              </span>
            )}
          </>
        )}
      </p>
      {!(item.animals && loaded.length > 0) && (
        <Link
          to={item.to}
          className={cn(
            buttonVariants({ variant: 'outline', size: 'sm' }),
            'min-h-11 shrink-0 md:min-h-8 @max-xs:ml-5',
          )}
          aria-label={`${item.action}: ${item.count} ${item.title}`}
        >
          {item.action}
          <ArrowRight className="size-3.5" aria-hidden="true" />
        </Link>
      )}
    </li>
  );
}

// ---- Resumo do mês ---------------------------------------------------------------------------------

function MonthSection({
  isManager,
  month,
  currentMonth,
  period,
  query,
  onMonth,
}: {
  isManager: boolean;
  month: string;
  currentMonth: string;
  period: { from: string; to: string };
  query: ReturnType<typeof useDashboardOverview>;
  onMonth: (month: string) => void;
}) {
  const d = query.data;
  const prev = shiftMonth(month, -1);
  const next = shiftMonth(month, 1);
  const arrow = cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'size-11 px-0 md:size-9');
  return (
    <section aria-labelledby="month-title" className="space-y-2">
      <SectionTitle
        id="month-title"
        aside={
          <>
            {/* Celular e tablet: seletor compacto; computador: setas com o nome do mês. */}
            <MonthSelect month={month} currentMonth={currentMonth} onMonth={onMonth} />
            <div className="hidden items-center gap-1 lg:flex" role="group" aria-label="Mês do resumo">
              <button
                type="button"
                className={arrow}
                aria-label={`Mês anterior: ${monthLabel(prev)}`}
                onClick={() => onMonth(prev)}
              >
                <ChevronLeft className="size-4" aria-hidden="true" />
              </button>
              <span className="min-w-36 text-center text-sm font-medium text-slate-900" aria-live="polite">
                {monthLabel(month)}
              </span>
              <button
                type="button"
                className={arrow}
                aria-label={`Próximo mês: ${monthLabel(next)}`}
                disabled={month >= currentMonth}
                onClick={() => onMonth(next)}
              >
                <ChevronRight className="size-4" aria-hidden="true" />
              </button>
            </div>
          </>
        }
      >
        Resumo do mês
      </SectionTitle>
      <Card className="space-y-3 p-3 lg:p-4">
        <p className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600">
          <span>
            De {formatDate(period.from)} a {formatDate(period.to)}
            {month === currentMonth ? ' (até hoje)' : ''}
          </span>
          {month !== currentMonth && (
            <button
              type="button"
              className="hidden font-medium text-brand-700 underline underline-offset-2 hover:text-brand-800 lg:inline"
              onClick={() => onMonth(currentMonth)}
            >
              Voltar ao mês atual
            </button>
          )}
        </p>
        {isManager && <FinanceGrid from={period.from} to={period.to} />}
        {query.isError ? (
          <LoadError error={query.error} onRetry={() => void query.refetch()} />
        ) : (
          <div role="region" aria-labelledby="month-counts-title" className="@container space-y-2">
            <h3 id="month-counts-title" className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              Animais e adoções no mês
            </h3>
            <dl className="grid grid-cols-3 gap-3 max-lg:@max-xs:grid-cols-1 max-lg:@max-xs:gap-y-1.5">
              <Stat label="Entradas de animais" value={d?.intakes_in_period ?? dash} />
              <Stat
                label="Adoções"
                value={d?.adoptions_in_period ?? dash}
                hint={
                  d && d.adoptions_closed_in_period > 0
                    ? `${d.adoptions_closed_in_period} ${plural(d.adoptions_closed_in_period, 'encerrada', 'encerradas')} depois`
                    : undefined
                }
              />
              <Stat label="Pedidos recebidos" value={d?.requests_in_period ?? dash} />
            </dl>
          </div>
        )}
      </Card>
    </section>
  );
}

function FinanceGrid({ from, to }: { from: string; to: string }) {
  const summary = useSummary(from, to, true);
  const s = summary.data;
  return (
    <div role="region" aria-labelledby="finance-title" className="@container space-y-2">
      <h3 id="finance-title" className="text-xs font-semibold uppercase tracking-wide text-slate-600">
        Financeiro
      </h3>
      {summary.isError ? (
        <LoadError error={summary.error} onRetry={() => void summary.refetch()} />
      ) : (
        <dl className="grid grid-cols-2 gap-2 @max-2xs:grid-cols-1">
          <Money label="Entradas" value={s?.income} />
          <Money label="Saídas" value={s?.expenses} />
          <Money label="Resultado do mês" value={s?.result} />
          <Money label="Saldo acumulado" value={s?.balance_until_to} hint={`Até ${formatDate(to)}`} />
        </dl>
      )}
      <p className="text-xs text-slate-600">
        Fora dos totais: doações materiais e lançamentos pendentes
        {s && s.pending_entries > 0 && ` (${s.pending_entries} aguardando aprovação)`}.
      </p>
    </div>
  );
}

function Money({ label, value, hint }: { label: string; value?: string; hint?: string }) {
  return (
    <div className="min-w-0 rounded-md bg-slate-50 px-3 py-2">
      <dt className="text-sm text-slate-600">{label}</dt>
      <dd className="text-lg font-semibold tabular-nums [overflow-wrap:anywhere] text-slate-900 @xs:text-xl">
        {value ? formatBRL(value) : dash}
      </dd>
      {hint && <dd className="text-xs text-slate-600">{hint}</dd>}
    </div>
  );
}

/**
 * Arranjo do indicador abaixo de lg, conforme o espaço do bloco (consulta de contêiner em rem, que
 * também acompanha a fonte ampliada): com espaço, valor em destaque e rótulo embaixo, centralizados;
 * sem espaço, linha com rótulo à esquerda e valor à direita. `xs` = 20rem, `sm` = 24rem.
 */
const STAT_LAYOUT = {
  xs: {
    box: 'max-lg:@xs:text-center max-lg:@max-xs:grid max-lg:@max-xs:grid-cols-[minmax(0,1fr)_auto] max-lg:@max-xs:items-baseline max-lg:@max-xs:gap-x-3',
    label: 'max-lg:@xs:order-2 max-lg:@xs:leading-tight',
    value: 'max-lg:@xs:order-1 max-lg:@max-xs:col-start-2 max-lg:@max-xs:row-start-1 max-lg:@max-xs:text-lg',
    hint: 'max-lg:@xs:order-3 max-lg:@xs:mt-0.5',
  },
  sm: {
    box: 'max-lg:@sm:text-center max-lg:@max-sm:grid max-lg:@max-sm:grid-cols-[minmax(0,1fr)_auto] max-lg:@max-sm:items-baseline max-lg:@max-sm:gap-x-3',
    label: 'max-lg:@sm:order-2 max-lg:@sm:leading-tight',
    value: 'max-lg:@sm:order-1 max-lg:@max-sm:col-start-2 max-lg:@max-sm:row-start-1 max-lg:@max-sm:text-lg',
    hint: 'max-lg:@sm:order-3 max-lg:@sm:mt-0.5',
  },
} as const;

/** Indicador numérico; no computador, rótulo acima do valor (a ordem no DOM nunca muda). */
function Stat({
  label,
  value,
  hint,
  className,
  hintClassName,
  columnsFrom = 'xs',
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  className?: string;
  hintClassName?: string;
  columnsFrom?: keyof typeof STAT_LAYOUT;
}) {
  const layout = STAT_LAYOUT[columnsFrom];
  return (
    <div className={cn('flex flex-col', layout.box, className)}>
      <dt className={cn('text-sm text-slate-600', layout.label)}>{label}</dt>
      <dd className={cn('text-xl font-semibold tabular-nums text-slate-900', layout.value)}>{value}</dd>
      {hint && <dd className={cn('text-xs text-slate-600', layout.hint, hintClassName)}>{hint}</dd>}
    </div>
  );
}

/** Seletor de mês compacto ("Dez/2026 ▾"), com alvo de toque de 44 px. */
function MonthSelect({
  month,
  currentMonth,
  onMonth,
}: {
  month: string;
  currentMonth: string;
  onMonth: (month: string) => void;
}) {
  const options = Array.from({ length: 24 }, (_, i) => shiftMonth(currentMonth, -i));
  if (!options.includes(month)) options.push(month);
  return (
    <div className="relative lg:hidden">
      <select
        aria-label="Escolher o mês do resumo"
        value={month}
        onChange={(e) => onMonth(e.target.value)}
        className="min-h-11 appearance-none rounded-md border border-slate-500 bg-surface py-2 pr-9 pl-3 text-[0.9375rem] font-medium text-slate-900 focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:outline-none"
      >
        {options.map((m) => (
          <option key={m} value={m}>
            {`${monthShort(m)}/${m.slice(0, 4)}`}
          </option>
        ))}
      </select>
      <ChevronDown
        className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-slate-600"
        aria-hidden="true"
      />
    </div>
  );
}

// ---- Hoje --------------------------------------------------------------------------------------------

function TodaySection({ query, className }: { query: ReturnType<typeof useDashboardOverview>; className?: string }) {
  const d = query.data;
  const others = d ? d.animals_in_care - d.animals_in_care_dogs - d.animals_in_care_cats : 0;
  const mix = d
    ? [
        `${d.animals_in_care_dogs} ${plural(d.animals_in_care_dogs, 'cão', 'cães')}`,
        `${d.animals_in_care_cats} ${plural(d.animals_in_care_cats, 'gato', 'gatos')}`,
        ...(others > 0 ? [`${others} ${plural(others, 'outro', 'outros')}`] : []),
      ].join(', ')
    : undefined;
  const open = d ? d.requests_received + d.requests_in_review + d.requests_approved : 0;
  return (
    <section aria-labelledby="today-title" className={cn('space-y-2', className)}>
      <SectionTitle
        id="today-title"
        aside={
          <span className="text-sm text-slate-600">
            Não muda com o mês<span className="hidden lg:inline"> do resumo</span>.
          </span>
        }
      >
        Situação de hoje
      </SectionTitle>
      {query.isError ? (
        <LoadError error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <Card className="@container p-3 lg:p-4">
          {/* Abaixo de lg, três números: o portal vira detalhe de "Disponíveis" e os casos graves já
              aparecem em destaque nas pendências. */}
          <dl className="grid gap-x-3 gap-y-1.5 max-lg:@sm:grid-cols-3 max-lg:@sm:gap-y-3 lg:grid-cols-5 lg:gap-x-4 lg:gap-y-3">
            <Stat columnsFrom="sm" label="Em acompanhamento" value={d?.animals_in_care ?? dash} hint={mix} />
            <Stat
              columnsFrom="sm"
              label="Disponíveis para adoção"
              value={d?.animals_available ?? dash}
              hint={d && (d.showcase_enabled ? `${d.animals_published} no portal` : 'vitrine desligada')}
              hintClassName="lg:hidden"
            />
            <Stat
              columnsFrom="sm"
              label="Visíveis no portal"
              value={d ? (d.showcase_enabled ? d.animals_published : dash) : dash}
              hint={d && !d.showcase_enabled ? 'Vitrine do portal desligada' : undefined}
              className="max-lg:hidden!"
            />
            <Stat
              columnsFrom="sm"
              label="Em condição grave"
              value={d?.animals_critical ?? dash}
              className="max-lg:hidden!"
            />
            <Stat
              columnsFrom="sm"
              label="Pedidos em aberto"
              value={d ? open : dash}
              hint={
                d &&
                `${d.requests_received} ${plural(d.requests_received, 'novo', 'novos')}, ${d.requests_in_review} em análise, ${d.requests_approved} ${plural(d.requests_approved, 'aprovado', 'aprovados')}`
              }
              hintClassName="hidden lg:block"
            />
          </dl>
        </Card>
      )}
    </section>
  );
}

// ---- Auxiliares ---------------------------------------------------------------------------------------

function LoadError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <Alert tone="error">
      {toAppError(error).message}{' '}
      <button type="button" className="font-medium underline underline-offset-2" onClick={onRetry}>
        Tentar novamente
      </button>
    </Alert>
  );
}
