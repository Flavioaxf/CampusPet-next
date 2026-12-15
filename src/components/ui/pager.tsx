import { useId } from 'react';
import { Button } from './button';

/**
 * Paginação das listas (A-10; B-42). Primeira, Anterior, escolha da página, Próxima e Última. No
 * celular os botões mostram só o símbolo; o nome acessível é sempre a palavra.
 */
export function Pager({
  page,
  total,
  pageSize,
  onChange,
}: {
  page: number;
  total: number;
  pageSize: number;
  onChange: (page: number) => void;
}) {
  const id = useId();
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  const last = pages - 1;
  const first = page === 0;
  const end = page >= last;

  const nav = (label: string, symbol: string, target: number, disabled: boolean) => (
    <Button
      variant="outline"
      className="min-w-11 px-3"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={() => onChange(target)}
    >
      <span aria-hidden="true">{symbol}</span>
      <span aria-hidden="true" className="hidden md:inline">
        {label}
      </span>
    </Button>
  );

  return (
    <nav aria-label="Paginação" className="grid grid-cols-[auto_auto_minmax(0,1fr)_auto_auto] items-center gap-2">
      {nav('Primeira', '«', 0, first)}
      {nav('Anterior', '‹', page - 1, first)}
      <div className="flex items-center justify-center gap-2 text-sm text-slate-700">
        <label htmlFor={id}>Página</label>
        <select
          id={id}
          className="min-h-11 rounded-md border border-slate-500 bg-surface px-2 text-base tabular-nums"
          value={Math.min(page, last)}
          onChange={(e) => onChange(Number(e.target.value))}
        >
          {Array.from({ length: pages }, (_, i) => (
            <option key={i} value={i}>
              {i + 1}
            </option>
          ))}
        </select>
        <span>de {pages}</span>
      </div>
      {nav('Próxima', '›', page + 1, end)}
      {nav('Última', '»', last, end)}
    </nav>
  );
}
