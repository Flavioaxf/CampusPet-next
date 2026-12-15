import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { buttonVariants, Button } from '@/components/ui/button';
import { Alert, Badge, Card, Spinner } from '@/components/ui/feedback';
import { Field, Input, Select } from '@/components/ui/form';
import { ItemHeader, PageHeader } from '@/components/ui/layout';
import { Pager } from '@/components/ui/pager';
import { toAppError } from '@/lib/errors';
import { PAGE_SIZE, useAnimals, type AnimalFilters } from './api';
import {
  CARE_MODE_LABEL,
  CARE_STATUS,
  CARE_STATUS_LABEL,
  HEALTH_LABEL,
  SPECIES,
  SPECIES_LABEL,
  type CareMode,
  type CareStatus,
  type HealthCondition,
  type Species,
} from './labels';

const INITIAL: AnimalFilters = { search: '', species: '', careStatus: '', archived: 'active', page: 0 };

/** Espera a pessoa parar de digitar antes de buscar (B-42). */
const SEARCH_DELAY_MS = 400;

export function AnimalListPage() {
  // B-42: os filtros aplicam ao escolher; a busca por nome aplica ao parar de digitar.
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState(INITIAL);
  const animals = useAnimals(filters);
  const total = animals.data?.total ?? 0;
  const set = (patch: Partial<AnimalFilters>) => setFilters((f) => ({ ...f, ...patch, page: 0 }));

  useEffect(() => {
    if (search === filters.search) return;
    const timer = setTimeout(() => setFilters((f) => ({ ...f, search, page: 0 })), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [search, filters.search]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Animais"
        actions={
          <Link to="/app/animais/novo" className={buttonVariants()}>
            Cadastrar animal
          </Link>
        }
      />

      <form
        role="search"
        aria-label="Filtrar animais"
        className="grid gap-3 rounded-lg border border-slate-200 bg-surface p-4 sm:grid-cols-2 lg:grid-cols-5"
        onSubmit={(event) => {
          event.preventDefault();
          // Enter na busca aplica na hora, sem esperar a pausa.
          setFilters((f) => ({ ...f, search, page: 0 }));
        }}
      >
        <div className="lg:col-span-2">
          <Field label="Nome ou identificação">
            {(p) => (
              <Input {...p} type="search" value={search} maxLength={120} onChange={(e) => setSearch(e.target.value)} />
            )}
          </Field>
        </div>
        <Field label="Espécie">
          {(p) => (
            <Select {...p} value={filters.species} onChange={(e) => set({ species: e.target.value })}>
              <option value="">Todas</option>
              {SPECIES.map((v) => (
                <option key={v} value={v}>
                  {SPECIES_LABEL[v]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Situação">
          {(p) => (
            <Select {...p} value={filters.careStatus} onChange={(e) => set({ careStatus: e.target.value })}>
              <option value="">Todas</option>
              {CARE_STATUS.map((v) => (
                <option key={v} value={v}>
                  {CARE_STATUS_LABEL[v]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Registros">
          {(p) => (
            <Select
              {...p}
              value={filters.archived}
              onChange={(e) => set({ archived: e.target.value as AnimalFilters['archived'] })}
            >
              <option value="active">Ativos</option>
              <option value="archived">Arquivados</option>
              <option value="all">Todos</option>
            </Select>
          )}
        </Field>
        <div className="flex justify-end sm:col-span-2 lg:col-span-5">
          <Button
            variant="outline"
            onClick={() => {
              setSearch('');
              setFilters(INITIAL);
            }}
          >
            Limpar filtros
          </Button>
        </div>
      </form>

      {animals.isPending ? (
        <Spinner label="Carregando animais…" />
      ) : animals.isError ? (
        <Alert tone="error">{toAppError(animals.error).message}</Alert>
      ) : animals.data.rows.length === 0 ? (
        <Card>Nenhum animal encontrado com estes filtros.</Card>
      ) : (
        <>
          <p className="text-sm text-slate-600" aria-live="polite">
            {total} {total === 1 ? 'animal encontrado' : 'animais encontrados'}
          </p>
          <ul className="grid gap-3" aria-label="Animais">
            {animals.data.rows.map((a) => (
              <li key={a.id}>
                <Link
                  to={`/app/animais/${a.id}`}
                  className="block rounded-lg border border-slate-200 bg-surface p-4 shadow-sm hover:border-brand-500 focus-visible:outline-2"
                >
                  <ItemHeader
                    title={a.name}
                    aside={<span className="text-sm text-slate-600">{SPECIES_LABEL[a.species as Species]}</span>}
                  />
                  {/* B-42: selos curtos e sempre na mesma ordem (arquivado, situação, modo, saúde), para
                      caberem numa linha no celular; numa tela mais estreita passam para a linha de
                      baixo em vez de ficarem escondidos. */}
                  <div className="mt-2 flex flex-wrap gap-2">
                    {a.archived && <Badge tone="warning">Arquivado</Badge>}
                    <Badge>{CARE_STATUS_LABEL[a.care_status as CareStatus]}</Badge>
                    <Badge>{CARE_MODE_LABEL[a.care_mode as CareMode]}</Badge>
                    <Badge
                      tone={
                        a.health_condition === 'critical'
                          ? 'danger'
                          : a.health_condition === 'treatment'
                            ? 'warning'
                            : 'neutral'
                      }
                    >
                      <span className="sr-only">Saúde: </span>
                      {HEALTH_LABEL[a.health_condition as HealthCondition]}
                    </Badge>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
          <Pager
            page={filters.page}
            total={total}
            pageSize={PAGE_SIZE}
            onChange={(page) => setFilters({ ...filters, page })}
          />
        </>
      )}
    </div>
  );
}
