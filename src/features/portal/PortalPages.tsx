import { useState } from 'react';
import { HandCoins, HeartHandshake, Info, PawPrint, Scale } from 'lucide-react';
import { Link } from 'react-router';
import { Alert, Card, Spinner } from '@/components/ui/feedback';
import { Field, Input } from '@/components/ui/form';
import { toAppError } from '@/lib/errors';
import { formatBRL } from '@/lib/money';
import { PortalUnavailable } from './PortalLayout';
import { usePortal } from './context';
import { useTransparency } from './api';

export function PortalHome() {
  const config = usePortal();
  const s = config.sections;
  const shortcuts = [
    { show: s.showcase, to: '/adocao', icon: PawPrint, title: 'Adoção', text: 'Conheça os animais disponíveis.' },
    {
      show: s.transparency || s.indicators,
      to: '/transparencia',
      icon: Scale,
      title: 'Transparência',
      text: 'Totais e indicadores da instituição.',
    },
    { show: s.institution, to: '/sobre', icon: Info, title: 'Sobre', text: 'Quem somos e como falar conosco.' },
    { show: s.donations, to: '/ajudar', icon: HandCoins, title: 'Como ajudar', text: 'Formas de contribuir.' },
  ].filter((i) => i.show);
  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-semibold">{config.name}</h1>
      {s.institution && config.description && (
        <p className="max-w-prose whitespace-pre-line text-slate-700">{config.description}</p>
      )}
      {shortcuts.length === 0 ? (
        <Card>
          <p className="text-slate-700">Em breve, mais informações por aqui.</p>
        </Card>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {shortcuts.map(({ to, icon: Icon, title, text }) => (
            <li key={to}>
              <Link
                to={to}
                className="flex h-full items-start gap-3 rounded-lg border border-slate-200 bg-white p-5 shadow-sm hover:border-brand-600"
              >
                <Icon className="mt-0.5 size-6 text-brand-700" aria-hidden="true" />
                <span>
                  <span className="block font-semibold text-slate-900">{title}</span>
                  <span className="block text-sm text-slate-700">{text}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function AboutPage() {
  const config = usePortal();
  if (!config.sections.institution) return <PortalUnavailable />;
  const contacts = config.contacts ?? {};
  const links = config.social_links ?? [];
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Sobre</h1>
      {config.description && <p className="max-w-prose whitespace-pre-line text-slate-800">{config.description}</p>}
      {(contacts.email || contacts.phone || contacts.address) && (
        <Card className="space-y-2">
          <h2 className="text-lg font-semibold">Contatos</h2>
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
          <h2 className="text-lg font-semibold">Redes sociais</h2>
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

export function HelpPage() {
  const config = usePortal();
  if (!config.sections.donations) return <PortalUnavailable />;
  return (
    <div className="space-y-6">
      <h1 className="flex items-center gap-2 text-2xl font-semibold">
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
      <h1 className="text-2xl font-semibold">Transparência</h1>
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
