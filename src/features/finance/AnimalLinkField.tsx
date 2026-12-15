import { useEffect, useId, useState, type KeyboardEvent } from 'react';
import { Field, Input } from '@/components/ui/form';
import { PAGE_SIZE, useAnimals, type AnimalRow } from '@/features/animals/api';
import { formatDate, SEX_LABEL, SPECIES_LABEL, type Sex, type Species } from '@/features/animals/labels';
import { cn } from '@/lib/utils';

export type LinkedAnimal = { id: string; name: string };

/** Espécie, sexo e data de entrada distinguem animais de mesmo nome; dados não informados são omitidos. */
function details(a: AnimalRow) {
  const parts = [SPECIES_LABEL[a.species as Species] ?? a.species];
  if (a.sex && a.sex !== 'unknown') parts.push(SEX_LABEL[a.sex as Sex] ?? a.sex);
  if (a.intake_date) parts.push(`entrada em ${formatDate(a.intake_date)}`);
  if (a.archived) parts.push('arquivado');
  return parts.join(' · ');
}

/**
 * Vínculo opcional de uma despesa a um animal (RF-09). Sem marcar, a despesa é geral. Marcar
 * "Vincular a um animal" abre um único campo de busca e seleção; desmarcar limpa a escolha.
 */
export function AnimalLinkField({
  linked,
  animal,
  onLinkedChange,
  onAnimalChange,
  error,
  disabled,
}: {
  linked: boolean;
  animal: LinkedAnimal | null;
  onLinkedChange: (linked: boolean) => void;
  onAnimalChange: (animal: LinkedAnimal | null) => void;
  error?: string;
  disabled?: boolean;
}) {
  return (
    <div className="space-y-2">
      <label className="flex min-h-11 items-center gap-2 text-sm font-medium text-slate-800">
        <input
          type="checkbox"
          className="size-6"
          checked={linked}
          disabled={disabled}
          onChange={(e) => {
            // Desmarcar limpa a escolha: a despesa volta a ser geral.
            if (!e.target.checked) onAnimalChange(null);
            onLinkedChange(e.target.checked);
          }}
        />
        Vincular a um animal
      </label>
      {linked ? (
        <AnimalCombobox animal={animal} onChange={onAnimalChange} error={error} disabled={disabled} />
      ) : (
        <p className="text-sm text-slate-600">Sem marcar, a despesa é registrada como despesa geral.</p>
      )}
    </div>
  );
}

function AnimalCombobox({
  animal,
  onChange,
  error,
  disabled,
}: {
  animal: LinkedAnimal | null;
  onChange: (animal: LinkedAnimal | null) => void;
  error?: string;
  disabled?: boolean;
}) {
  const listId = useId();
  const [text, setText] = useState(animal?.name ?? '');
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState(false);
  // O destaque guarda o animal, não a posição: se a lista for atualizada e reordenada, Enter nunca
  // escolhe outro animal; se o destacado sair da página, o destaque some.
  const [activeId, setActiveId] = useState<string | null>(null);
  // A busca só existe enquanto o vínculo está marcado (o campo é montado ao marcar).
  const animals = useAnimals({ search: text, species: '', careStatus: '', archived: 'all', page });
  // Resultado de uma busca anterior (mantido durante a nova consulta) nunca pode ser escolhido.
  const loading = animals.isPending || animals.isPlaceholderData;
  const options = loading || animals.isError ? [] : (animals.data?.rows ?? []);
  const total = loading ? 0 : (animals.data?.total ?? 0);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const expanded = open && !disabled;
  const active = activeId ? options.findIndex((row) => row.id === activeId) : -1;
  const optionId = (row: AnimalRow) => `${listId}-${row.id}`;
  const activeRow = active >= 0 ? options[active] : undefined;
  // Página que ficou vazia depois de uma atualização (resultados diminuíram): volta à primeira.
  const emptyLaterPage = !loading && !animals.isError && page > 0 && options.length === 0;

  // Ajuste durante a renderização (padrão do React para estado derivado); a condição deixa de valer
  // assim que a página volta a 0, sem laço.
  if (emptyLaterPage) setPage(0);

  // A opção destacada pelo teclado fica sempre à vista na lista rolável.
  useEffect(() => {
    if (!expanded || !activeRow) return;
    document.getElementById(`${listId}-${activeRow.id}`)?.scrollIntoView?.({ block: 'nearest' });
  }, [expanded, activeRow, listId]);

  function choose(row: AnimalRow) {
    onChange({ id: row.id, name: row.name });
    setText(row.name);
    // O nome completo é uma nova busca: volta à primeira página.
    setPage(0);
    setOpen(false);
    setActiveId(null);
  }

  function goTo(next: number) {
    if (next < 0 || next >= pages || loading) return;
    setPage(next);
    setActiveId(null);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!expanded) {
        setOpen(true);
        return;
      }
      if (!options.length) return;
      const step = event.key === 'ArrowDown' ? 1 : -1;
      const next = active < 0 && step < 0 ? options.length - 1 : (active + step + options.length) % options.length;
      setActiveId(options[next]!.id);
    } else if ((event.key === 'PageDown' || event.key === 'PageUp') && expanded) {
      event.preventDefault();
      goTo(page + (event.key === 'PageDown' ? 1 : -1));
    } else if (event.key === 'Enter' && expanded) {
      // Com a lista aberta, Enter escolhe o animal destacado em vez de enviar o formulário.
      event.preventDefault();
      if (activeRow) choose(activeRow);
    } else if (event.key === 'Escape' && expanded) {
      // Esc fecha só a lista; um segundo Esc fecha o formulário.
      event.preventDefault();
      setOpen(false);
      setActiveId(null);
    }
  }

  const first = page * PAGE_SIZE + 1;
  const last = Math.min(total, (page + 1) * PAGE_SIZE);

  return (
    <Field
      label="Animal"
      required
      error={error}
      hint={animal ? `Despesa vinculada a ${animal.name}.` : 'Digite parte do nome e escolha o animal na lista.'}
    >
      {(p) => (
        <div className="relative">
          <Input
            {...p}
            type="text"
            role="combobox"
            autoComplete="off"
            aria-autocomplete="list"
            aria-expanded={expanded}
            aria-controls={listId}
            aria-activedescendant={expanded && activeRow ? optionId(activeRow) : undefined}
            aria-required
            disabled={disabled}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setPage(0);
              setOpen(true);
              setActiveId(null);
              // Mudar o texto desfaz a escolha anterior até um animal ser escolhido de novo.
              if (animal) onChange(null);
            }}
            onFocus={() => setOpen(true)}
            onBlur={() => setOpen(false)}
            onKeyDown={onKeyDown}
          />
          <div
            hidden={!expanded}
            className="absolute z-10 mt-1 w-full rounded-md border border-slate-300 bg-surface shadow-lg"
          >
            <ul id={listId} role="listbox" aria-label="Animais encontrados" className="max-h-64 overflow-y-auto py-1">
              {loading ? (
                <li className="px-3 py-2 text-sm text-slate-600">Buscando animais…</li>
              ) : animals.isError ? (
                <li className="px-3 py-2 text-sm text-red-700">Não foi possível buscar os animais.</li>
              ) : options.length === 0 ? (
                <li className="px-3 py-2 text-sm text-slate-600">Nenhum animal encontrado.</li>
              ) : (
                options.map((row, index) => (
                  <li
                    key={row.id}
                    id={optionId(row)}
                    role="option"
                    aria-selected={index === active}
                    className={cn(
                      'flex min-h-11 cursor-pointer flex-col justify-center px-3 py-1 text-sm',
                      index === active ? 'bg-slate-200' : 'hover:bg-slate-100',
                    )}
                    // Escolher com o ponteiro sem tirar o foco do campo (o blur fecharia a lista antes).
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => choose(row)}
                  >
                    <span className="font-medium text-slate-900">{row.name}</span>
                    <span className="text-xs text-slate-600">{details(row)}</span>
                  </li>
                ))
              )}
            </ul>
            {!loading && total > PAGE_SIZE && (
              <div className="flex items-center justify-between gap-2 border-t border-slate-200 px-3 py-1 text-xs text-slate-700">
                <span aria-live="polite">
                  {first}–{last} de {total}. No teclado: Page Down e Page Up.
                </span>
                <span className="flex gap-1">
                  {/* Botões fora da ordem de tabulação: no teclado, Page Up e Page Down. */}
                  <button
                    type="button"
                    tabIndex={-1}
                    className="min-h-11 rounded px-2 hover:bg-slate-100 disabled:text-slate-400"
                    disabled={page === 0}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => goTo(page - 1)}
                  >
                    Anteriores
                  </button>
                  <button
                    type="button"
                    tabIndex={-1}
                    className="min-h-11 rounded px-2 hover:bg-slate-100 disabled:text-slate-400"
                    disabled={page >= pages - 1}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => goTo(page + 1)}
                  >
                    Próximos
                  </button>
                </span>
              </div>
            )}
          </div>
        </div>
      )}
    </Field>
  );
}
