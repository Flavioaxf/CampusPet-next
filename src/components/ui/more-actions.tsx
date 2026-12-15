import { useEffect, useId, useRef, useState } from 'react';
import { Button } from './button';

/**
 * Botão "Mais" que mostra ações secundárias (B-42). É um botão de mostrar e esconder (padrão
 * disclosure): a lista, que só existe aberta, tem botões comuns, na ordem da tabulação. Fecha com
 * Esc, com um toque fora ou ao escolher uma ação.
 */
export function MoreActions({
  label = 'Mais',
  accessibleLabel,
  actions,
}: {
  label?: string;
  /** Nome acessível do botão, começando pelo texto visível (ex.: "Mais ações do pedido de Ana"). */
  accessibleLabel?: string;
  actions: Array<{ key: string; label: string; onSelect: () => void }>;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        toggle.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (actions.length === 0) return null;
  return (
    <div ref={root} className="relative">
      <Button
        ref={toggle}
        size="sm"
        variant="outline"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={accessibleLabel}
        onClick={() => setOpen((v) => !v)}
      >
        {label}
        <span aria-hidden="true">▾</span>
      </Button>
      {open && (
        <div
          id={id}
          className="absolute right-0 z-20 mt-1 min-w-48 rounded-md border border-slate-200 bg-surface p-1 shadow-lg"
        >
          {actions.map((a) => (
            <button
              key={a.key}
              type="button"
              className="block min-h-11 w-full rounded px-3 text-left text-sm hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-brand-600"
              onClick={() => {
                setOpen(false);
                a.onSelect();
              }}
            >
              {a.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
