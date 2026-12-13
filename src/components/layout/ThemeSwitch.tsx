import { Monitor, Moon, Sun } from 'lucide-react';
import type { ThemePref } from '@/lib/theme';
import { cn } from '@/lib/utils';

const OPTIONS: { value: ThemePref; label: string; icon: typeof Sun }[] = [
  { value: 'system', label: 'Automático', icon: Monitor },
  { value: 'light', label: 'Claro', icon: Sun },
  { value: 'dark', label: 'Escuro', icon: Moon },
];

/** Escolha do tema do painel (B-47): grupo de opções acessível, com o estado atual marcado. */
export function ThemeSwitch({ value, onChange }: { value: ThemePref; onChange: (pref: ThemePref) => void }) {
  return (
    <fieldset className="mt-4 px-1">
      <legend className="mb-1 px-2 text-xs font-medium text-slate-600">Tema do painel</legend>
      <div className="grid grid-cols-3 gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1">
        {OPTIONS.map(({ value: option, label, icon: Icon }) => (
          <label
            key={option}
            className={cn(
              'flex min-h-10 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-md text-xs font-medium text-slate-700 hover:bg-slate-100',
              'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand-600',
              value === option && 'bg-brand-100 text-brand-800 ring-1 ring-brand-600 hover:bg-brand-100',
            )}
          >
            <input
              type="radio"
              name="tema-do-painel"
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
