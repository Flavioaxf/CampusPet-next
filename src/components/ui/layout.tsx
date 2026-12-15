import { ChevronDown, ChevronLeft } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { cn } from '@/lib/utils';

// B-42: posições fixas. Cada informação tem um lugar que não depende do tamanho do texto: o título
// quebra só dentro da própria coluna, o que fica à direita (valor, selo, ação) tem coluna própria e
// os dados secundários formam uma grade de rótulo e valor, sempre na mesma ordem.

/** Cabeçalho de página: título e ação principal na mesma linha; a descrição ocupa a largura toda. */
export function PageHeader({
  title,
  description,
  actions,
  help,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  /** Explicação das regras da tela, recolhida em "Como funciona?" (B-42). */
  help?: ReactNode;
}) {
  return (
    // Título e ação centrados na mesma linha (o botão é mais alto que o texto); a descrição fica
    // afastada dos dois, para o botão não encostar nela.
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2">
      <h1 className="min-w-0 text-2xl font-semibold break-words">{title}</h1>
      {actions ? <div className="flex justify-end gap-2">{actions}</div> : <span />}
      {description && <div className="col-span-2 text-sm text-slate-600">{description}</div>}
      {help && (
        <div className="col-span-2">
          <HelpToggle>{help}</HelpToggle>
        </div>
      )}
    </div>
  );
}

/**
 * "Como funciona?": explicação recolhida (B-42). A tela mostra só o essencial; quem está começando
 * abre a explicação com um toque, e quem já conhece a regra não precisa lê-la toda vez.
 */
export function HelpToggle({ label = 'Como funciona?', children }: { label?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="text-sm">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen((v) => !v)}
        className="-ml-2 inline-flex min-h-11 items-center gap-1 rounded-md px-2 font-medium text-brand-700 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-brand-600"
      >
        {label}
        <ChevronDown className={cn('size-4 transition-transform', open && 'rotate-180')} aria-hidden="true" />
      </button>
      {open && (
        <div id={id} className="mt-1 space-y-1 rounded-md bg-slate-50 p-3 text-slate-700">
          {children}
        </div>
      )}
    </div>
  );
}

/** Voltar para a lista: botão com seta, alvo de toque de 44 px, alinhado à esquerda do conteúdo. */
export function BackLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link
      to={to}
      className="-ml-3 inline-flex min-h-11 items-center gap-1 rounded-md px-3 text-sm font-medium text-brand-700 hover:bg-slate-100 hover:text-brand-800 focus-visible:outline-2 focus-visible:outline-brand-600"
    >
      <ChevronLeft className="size-5" aria-hidden="true" />
      {children}
    </Link>
  );
}

/**
 * Topo de um cartão: título (e linha de apoio) à esquerda, numa coluna que encolhe; `aside` (valor,
 * selo ou ação curta) fica sempre no canto superior direito, sem cair para a linha de baixo.
 */
export function ItemHeader({
  title,
  subtitle,
  aside,
  className,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  aside?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3', className)}>
      <div className="min-w-0 space-y-0.5">
        <div className="font-medium break-words">{title}</div>
        {subtitle && <div className="text-sm break-words text-slate-700">{subtitle}</div>}
      </div>
      {aside ? <div className="flex flex-col items-end gap-1 text-right">{aside}</div> : <span />}
    </div>
  );
}

export type Detail = { label: string; value: ReactNode } | null | false | '' | 0 | undefined;

/** Grade de rótulo e valor: rótulos numa coluna de largura fixa, valores alinhados ao lado. */
export function DetailList({ items, className }: { items: Detail[]; className?: string }) {
  const rows = items.filter((item): item is { label: string; value: ReactNode } => Boolean(item));
  if (rows.length === 0) return null;
  return (
    <dl
      className={cn(
        'grid grid-cols-[7rem_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm sm:grid-cols-[10rem_minmax(0,1fr)]',
        className,
      )}
    >
      {rows.map((item, i) => (
        <div key={`${i}-${item.label}`} className="contents">
          <dt className="text-slate-600">{item.label}</dt>
          <dd className="min-w-0 break-words text-slate-800">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Linha de ações de um cartão ou formulário: sempre alinhada à direita, na mesma ordem. */
export function ActionRow({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('flex flex-wrap justify-end gap-2', className)}>{children}</div>;
}
