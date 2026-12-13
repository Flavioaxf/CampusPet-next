import { useEffect, useRef, type KeyboardEvent } from 'react';
import { cn } from '@/lib/utils';

/**
 * Abas numa linha só (B-42). Quando não cabem na largura, a linha desliza para o lado em vez de
 * quebrar, e a aba ativa é trazida para a área visível. Teclado conforme o padrão de abas: setas,
 * Home e End movem a seleção; só a aba ativa entra na ordem de tabulação.
 */
export function ScrollTabs<Id extends string>({
  label,
  tabs,
  active,
  onChange,
  idPrefix,
  panelPrefix,
}: {
  label: string;
  tabs: ReadonlyArray<{ id: Id; label: string }>;
  active: Id;
  onChange: (id: Id) => void;
  idPrefix?: string;
  panelPrefix?: string;
}) {
  const refs = useRef(new Map<Id, HTMLButtonElement>());
  const listRef = useRef<HTMLDivElement>(null);

  // Rola só a linha das abas (nunca a página) até a aba ativa ficar inteira à vista.
  useEffect(() => {
    const list = listRef.current;
    const el = refs.current.get(active);
    if (!list || !el) return;
    const left = el.offsetLeft;
    const right = left + el.offsetWidth;
    if (left < list.scrollLeft) list.scrollLeft = left;
    else if (right > list.scrollLeft + list.clientWidth) list.scrollLeft = right - list.clientWidth;
  }, [active]);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const index = tabs.findIndex((t) => t.id === active);
    const next =
      event.key === 'ArrowRight'
        ? (index + 1) % tabs.length
        : event.key === 'ArrowLeft'
          ? (index - 1 + tabs.length) % tabs.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? tabs.length - 1
              : -1;
    if (next < 0) return;
    event.preventDefault();
    const id = tabs[next]!.id;
    onChange(id);
    refs.current.get(id)?.focus();
  }

  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label={label}
      onKeyDown={onKeyDown}
      className="relative -mx-4 flex snap-x overflow-x-auto border-b border-slate-200 px-4 [scrollbar-width:thin] sm:mx-0 sm:px-0"
    >
      {tabs.map((t) => {
        const selected = t.id === active;
        return (
          <button
            key={t.id}
            ref={(el) => {
              if (el) refs.current.set(t.id, el);
              else refs.current.delete(t.id);
            }}
            type="button"
            role="tab"
            id={idPrefix ? `${idPrefix}-${t.id}` : undefined}
            aria-controls={panelPrefix ? `${panelPrefix}-${t.id}` : undefined}
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(t.id)}
            className={cn(
              '-mb-px min-h-11 shrink-0 snap-start border-b-2 px-4 text-sm whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand-600',
              selected
                ? 'border-brand-700 font-medium text-brand-800'
                : 'border-transparent text-slate-700 hover:border-slate-300 hover:text-slate-900',
            )}
          >
            {t.label}
          </button>
        );
      })}
    </div>
  );
}
