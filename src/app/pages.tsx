import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, ClipboardCheck, Globe, HandCoins, HeartHandshake, PawPrint, Plus, Settings } from 'lucide-react';
import { Link } from 'react-router';
import { ROLE_LABEL, useProfile } from '@/features/auth/profile';
import { toAppError } from '@/lib/errors';
import { supabase } from '@/lib/supabase';
import { cn } from '@/lib/utils';

/**
 * Total informado pelo servidor (`total_count`), pedindo uma única linha. Nada é somado na página:
 * sem linha, o total é zero; em falha, o cartão diz que não foi possível carregar.
 */
function useServerTotal(name: 'approval_list' | 'adoption_request_list', status: string) {
  return useQuery({
    // Prefixos já invalidados após cada ação do domínio (approvals/api.ts).
    queryKey: [name === 'approval_list' ? 'approvals' : 'adoption-requests', 'total', status],
    staleTime: 30_000,
    queryFn: async ({ signal }) => {
      const { data, error } = await supabase
        .rpc(name, { p_status: status, p_limit: 1, p_offset: 0 })
        .abortSignal(signal);
      if (error) throw toAppError(error);
      return Number(data?.[0]?.total_count ?? 0);
    },
  });
}

/**
 * Painel por perfil: tarefas com os totais já disponíveis e autorizados (a central de pendências do
 * voluntário só traz as próprias propostas) e atalhos para as ações frequentes. Indicadores novos,
 * relatórios e totais financeiros ficam para a E6.
 */
export function DashboardPage() {
  const { data: profile } = useProfile();
  const isManager = profile?.role === 'manager';
  const approvals = useServerTotal('approval_list', 'pending');
  const received = useServerTotal('adoption_request_list', 'received');
  const approved = useServerTotal('adoption_request_list', 'approved');

  return (
    <div className="space-y-8">
      <div className="space-y-1">
        {profile && (
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-brand-700">
            Perfil: {ROLE_LABEL[profile.role]} · {profile.displayName}
          </p>
        )}
        <h1 className="text-3xl font-bold tracking-tight">Visão geral</h1>
        <p className="text-slate-700">Abra uma tarefa para continuar.</p>
      </div>

      <section aria-labelledby="tasks-title" className="space-y-3">
        <h2 id="tasks-title" className="text-lg font-semibold">
          Tarefas
        </h2>
        <ul className="grid gap-4 md:grid-cols-3">
          <TaskCard
            to="/app/pendencias"
            tag={isManager ? 'Para decidir' : 'Minhas propostas'}
            tone="amber"
            query={approvals}
            text={(n) =>
              isManager
                ? `${n === 1 ? 'proposta aguarda' : 'propostas aguardam'} sua decisão`
                : `${n === 1 ? 'proposta sua aguarda' : 'propostas suas aguardam'} decisão do gestor`
            }
          />
          <TaskCard
            to="/app/adocoes"
            tag="Pedidos de interesse"
            tone="blue"
            query={received}
            text={(n) => (n === 1 ? 'pedido recebido para analisar' : 'pedidos recebidos para analisar')}
          />
          <TaskCard
            to="/app/adocoes"
            tag="Pedidos aprovados"
            tone="green"
            query={approved}
            text={(n) =>
              n === 1
                ? 'pedido aprovado aguardando o registro da adoção'
                : 'pedidos aprovados aguardando o registro da adoção'
            }
          />
        </ul>
      </section>

      <section aria-labelledby="shortcuts-title" className="space-y-3">
        <h2 id="shortcuts-title" className="text-lg font-semibold">
          Atalhos
        </h2>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Shortcut to="/app/animais/novo" icon={<Plus />} label="Cadastrar animal" />
          <Shortcut to="/app/animais" icon={<PawPrint />} label="Ver animais" />
          <Shortcut to="/app/adocoes" icon={<HeartHandshake />} label="Acompanhar adoções" />
          <Shortcut
            to="/app/financeiro"
            icon={<HandCoins />}
            label={isManager ? 'Lançar no financeiro' : 'Propor lançamento financeiro'}
          />
          <Shortcut to="/app/pendencias" icon={<ClipboardCheck />} label="Central de pendências" />
          {isManager && <Shortcut to="/app/configuracoes" icon={<Settings />} label="Configurações e portal" />}
          <Shortcut to="/" icon={<Globe />} label="Ver o portal como visitante" />
        </ul>
      </section>
    </div>
  );
}

const TAG_TONE = {
  amber: 'bg-amber-100 text-amber-900',
  blue: 'bg-sky-100 text-sky-900',
  green: 'bg-emerald-100 text-emerald-900',
} as const;

function TaskCard({
  to,
  tag,
  tone,
  query,
  text,
}: {
  to: string;
  tag: string;
  tone: keyof typeof TAG_TONE;
  query: { data?: number; isError: boolean };
  text: (n: number) => string;
}) {
  return (
    <li>
      <Link
        to={to}
        className="flex h-full flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm hover:border-brand-600"
      >
        <span className={cn('self-start rounded-full px-3 py-1 text-xs font-bold', TAG_TONE[tone])}>{tag}</span>
        {query.isError ? (
          <span className="text-slate-700">Não foi possível carregar.</span>
        ) : query.data === undefined ? (
          <span className="text-slate-600">Carregando…</span>
        ) : (
          <span>
            <span className="block text-3xl font-bold text-slate-900">{query.data}</span>
            <span className="block text-slate-700">{text(query.data)}</span>
          </span>
        )}
        <span className="mt-auto flex items-center gap-1 text-sm font-semibold text-brand-800">
          Abrir <ArrowRight className="size-4" aria-hidden="true" />
        </span>
      </Link>
    </li>
  );
}

function Shortcut({ to, icon, label }: { to: string; icon: ReactNode; label: string }) {
  return (
    <li>
      <Link
        to={to}
        className="flex min-h-14 items-center gap-3 rounded-xl border border-slate-200 bg-white px-4 font-medium hover:border-brand-600 [&_svg]:size-5 [&_svg]:text-brand-700"
      >
        <span aria-hidden="true">{icon}</span>
        {label}
      </Link>
    </li>
  );
}

export function NotFoundPage() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 px-4 text-center">
      <h1 className="text-2xl font-semibold">Página não encontrada</h1>
      <Link to="/" className="text-brand-700 underline underline-offset-4">
        Ir para o início
      </Link>
    </main>
  );
}
