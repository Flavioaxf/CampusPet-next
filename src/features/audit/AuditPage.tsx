import { useState } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Alert, Badge, Card, Spinner } from '@/components/ui/feedback';
import { Field, Input, Select } from '@/components/ui/form';
import { DetailList, ItemHeader, PageHeader } from '@/components/ui/layout';
import { Pager } from '@/components/ui/pager';
import { formatDateTime } from '@/features/animals/labels';
import { useTeam } from '@/features/team/api';
import { toAppError } from '@/lib/errors';
import { AUDIT_PAGE_SIZE, useAudit, type AuditFilters } from './api';
import { ACTION_LABEL, ENTITY_LABEL, describeChangeItems } from './describe';

const INITIAL: AuditFilters = { from: '', to: '', actorId: '', entityType: '', page: 0 };

export function AuditPage() {
  // B-42: os filtros aplicam ao escolher, como nas demais listas.
  const [filters, setFilters] = useState(INITIAL);
  const audit = useAudit(filters);
  const team = useTeam();
  const set = (patch: Partial<AuditFilters>) => setFilters((f) => ({ ...f, ...patch, page: 0 }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Auditoria"
        help={
          <p>
            Registro permanente das operações relevantes: nenhum item pode ser alterado ou apagado. Só o gestor
            consulta.
          </p>
        }
      />

      <Card>
        <form
          role="search"
          onSubmit={(e) => e.preventDefault()}
          className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
          aria-label="Filtros da auditoria"
        >
          <Field label="De">
            {(p) => <Input {...p} type="date" value={filters.from} onChange={(e) => set({ from: e.target.value })} />}
          </Field>
          <Field label="Até">
            {(p) => <Input {...p} type="date" value={filters.to} onChange={(e) => set({ to: e.target.value })} />}
          </Field>
          <Field label="Autor">
            {(p) => (
              <Select {...p} value={filters.actorId} onChange={(e) => set({ actorId: e.target.value })}>
                <option value="">Todos</option>
                {(team.data ?? []).map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.displayName}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Tipo de registro">
            {(p) => (
              <Select {...p} value={filters.entityType} onChange={(e) => set({ entityType: e.target.value })}>
                <option value="">Todos</option>
                {Object.entries(ENTITY_LABEL).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <div className="flex justify-end sm:col-span-2 lg:col-span-4">
            <Button variant="outline" onClick={() => setFilters(INITIAL)}>
              Limpar filtros
            </Button>
          </div>
        </form>
      </Card>

      {audit.isPending ? (
        <Spinner label="Carregando auditoria…" />
      ) : audit.isError ? (
        <Alert tone="error">{toAppError(audit.error).message}</Alert>
      ) : audit.data.rows.length === 0 ? (
        <Card>Nenhum registro encontrado para os filtros.</Card>
      ) : (
        <>
          <ul className="space-y-2" aria-label="Registros de auditoria">
            {audit.data.rows.map((r) => (
              <li key={r.id}>
                <Card className="space-y-2 p-4">
                  <ItemHeader
                    title={ACTION_LABEL[r.action] ?? r.action}
                    aside={
                      <>
                        <Badge>{ENTITY_LABEL[r.entity_type] ?? r.entity_type}</Badge>
                        {r.outcome !== 'success' && (
                          <Badge tone="danger">{r.outcome === 'denied' ? 'Negado' : r.outcome}</Badge>
                        )}
                      </>
                    }
                  />
                  <DetailList
                    items={[
                      { label: 'Registrado em', value: formatDateTime(r.occurred_at) },
                      { label: 'Autor', value: r.actor_name ?? 'Sistema' },
                      r.entity_type === 'animal' &&
                        r.entity_id && {
                          label: 'Animal',
                          value: (
                            <Link
                              to={`/app/animais/${r.entity_id}`}
                              className="text-brand-700 underline underline-offset-4"
                            >
                              Abrir ficha
                            </Link>
                          ),
                        },
                      ...describeChangeItems(r.action, r.changes),
                      r.reason && { label: 'Motivo', value: r.reason },
                    ]}
                  />
                </Card>
              </li>
            ))}
          </ul>
          <Pager
            page={filters.page}
            total={audit.data.total}
            pageSize={AUDIT_PAGE_SIZE}
            onChange={(page) => setFilters({ ...filters, page })}
          />
        </>
      )}
    </div>
  );
}
