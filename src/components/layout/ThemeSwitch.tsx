import { useEffect, useId, useRef, useState } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { ThemePref } from '@/lib/theme';
import { cn } from '@/lib/utils';

const OPTIONS: { value: ThemePref; label: string; icon: typeof Sun }[] = [
  { value: 'system', label: 'Automático', icon: Monitor },
  { value: 'light', label: 'Claro', icon: Sun },
  { value: 'dark', label: 'Escuro', icon: Moon },
];

/**
 * Opções de tema como rádios visíveis, lado a lado (B-47). No celular ficam no painel da conta,
 * aberto pelo botão com as iniciais.
 */
export function ThemeOptions({ value, onChange }: { value: ThemePref; onChange: (pref: ThemePref) => void }) {
  const name = useId();
  return (
    <fieldset>
      <legend className="mb-1 text-xs font-medium text-slate-600">Tema do painel</legend>
      <div className="grid grid-cols-3 gap-1 rounded-md border border-slate-300 p-0.5">
        {OPTIONS.map(({ value: option, label, icon: Icon }) => (
          <label
            key={option}
            className={cn(
              'flex min-h-11 cursor-pointer flex-col items-center justify-center gap-0.5 rounded text-xs text-slate-700 hover:bg-slate-100',
              'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand-600',
              value === option && 'bg-brand-100 font-medium text-brand-800 hover:bg-brand-100',
            )}
          >
            <input
              type="radio"
              name={`tema-do-painel-${name}`}
              value={option}
              checked={value === option}
              onChange={() => onChange(option)}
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

/**
 * Escolha do tema do painel no computador (B-47): um botão só com o ícone do tema atual, encaixado
 * no mesmo bloco do "Sair". Ele mostra e esconde (padrão disclosure, como o "Mais") um grupo de
 * opções de rádio; fecha com Esc, com um toque fora ou ao escolher.
 */
export function ThemeSwitch({
  value,
  onChange,
  className,
}: {
  value: ThemePref;
  onChange: (pref: ThemePref) => void;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const current = OPTIONS.find((o) => o.value === value) ?? OPTIONS[0]!;
  const CurrentIcon = current.icon;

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

  return (
    <div ref={root} className="relative shrink-0">
      <Button
        ref={toggle}
        variant="ghost"
        className={className}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={`Tema do painel: ${current.label}`}
        title={`Tema do painel: ${current.label}`}
        onClick={() => setOpen((v) => !v)}
      >
        <CurrentIcon className="size-5" aria-hidden="true" />
      </Button>
      {open && (
        <fieldset
          id={id}
          className="absolute right-0 z-30 mt-1 w-44 rounded-md border border-slate-200 bg-surface p-1 shadow-lg"
        >
          <legend className="sr-only">Tema do painel</legend>
          {OPTIONS.map(({ value: option, label, icon: Icon }) => (
            <label
              key={option}
              className={cn(
                'flex min-h-11 cursor-pointer items-center gap-2 rounded px-3 text-sm text-slate-800 hover:bg-slate-100',
                'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand-600',
                value === option && 'bg-brand-100 font-medium text-brand-800 hover:bg-brand-100',
              )}
            >
              <input
                type="radio"
                name={`tema-do-painel-${id}`}
                value={option}
                checked={value === option}
                onChange={() => {
                  onChange(option);
                  setOpen(false);
                  toggle.current?.focus();
                }}
                className="sr-only"
              />
              <Icon className="size-4" aria-hidden="true" />
              {label}
            </label>
          ))}
        </fieldset>
      )}
    </div>
  );
}
