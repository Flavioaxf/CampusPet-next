import { useState } from 'react';
import { Link } from 'react-router';
import { buttonVariants, Button } from '@/components/ui/button';
import { Alert, Badge, Card, Spinner } from '@/components/ui/feedback';
import { Field, Input, Select } from '@/components/ui/form';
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

export function AnimalListPage() {
  const [draft, setDraft] = useState(INITIAL);
  const [filters, setFilters] = useState(INITIAL);
  const animals = useAnimals(filters);
  const total = animals.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Animais</h1>
        <Link to="/app/animais/novo" className={buttonVariants()}>
          Cadastrar animal
        </Link>
      </div>

      <form
        role="search"
        aria-label="Filtrar animais"
        className="grid gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-5"
        onSubmit={(event) => {
          event.preventDefault();
          setFilters({ ...draft, page: 0 });
        }}
      >
        <div className="lg:col-span-2">
          <Field label="Nome ou identificação">
            {(p) => (
              <Input
                {...p}
                type="search"
                value={draft.search}
                maxLength={120}
                onChange={(e) => setDraft({ ...draft, search: e.target.value })}
              />
            )}
          </Field>
        </div>
        <Field label="Espécie">
          {(p) => (
            <Select {...p} value={draft.species} onChange={(e) => setDraft({ ...draft, species: e.target.value })}>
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
            <Select
              {...p}
              value={draft.careStatus}
              onChange={(e) => setDraft({ ...draft, careStatus: e.target.value })}
            >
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
              value={draft.archived}
              onChange={(e) => setDraft({ ...draft, archived: e.target.value as AnimalFilters['archived'] })}
            >
              <option value="active">Ativos</option>
              <option value="archived">Arquivados</option>
              <option value="all">Todos</option>
            </Select>
          )}
        </Field>
        <div className="flex gap-2 sm:col-span-2 lg:col-span-5">
          <Button type="submit">Filtrar</Button>
          <Button
            variant="outline"
            onClick={() => {
              setDraft(INITIAL);
              setFilters(INITIAL);
            }}
          >
            Limpar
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
                  className="block rounded-lg border border-slate-200 bg-white p-4 shadow-sm hover:border-brand-500 focus-visible:outline-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">{a.name}</span>
                    <span className="text-sm text-slate-600">{SPECIES_LABEL[a.species as Species]}</span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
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
                      Saúde: {HEALTH_LABEL[a.health_condition as HealthCondition]}
                    </Badge>
                    {a.archived && <Badge tone="warning">Arquivado</Badge>}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
          <nav aria-label="Paginação" className="flex items-center justify-between gap-3">
            <Button
              variant="outline"
              disabled={filters.page === 0}
              onClick={() => setFilters({ ...filters, page: filters.page - 1 })}
            >
              Anterior
            </Button>
            <span className="text-sm text-slate-600">
              Página {filters.page + 1} de {pages}
            </span>
            <Button
              variant="outline"
              disabled={filters.page + 1 >= pages}
              onClick={() => setFilters({ ...filters, page: filters.page + 1 })}
            >
              Próxima
            </Button>
          </nav>
        </>
      )}
    </div>
  );
}
