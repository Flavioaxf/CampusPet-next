import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Alert, Badge, Card, Spinner } from '@/components/ui/feedback';
import { Field, Input, Select } from '@/components/ui/form';
import { formatDateTime } from '@/features/animals/labels';
import { useTeam } from '@/features/team/api';
import { toAppError } from '@/lib/errors';
import { AUDIT_PAGE_SIZE, useAudit, type AuditFilters } from './api';

const ENTITY_LABEL: Record<string, string> = {
  profile: 'Equipe',
  animal: 'Animal',
  health_event: 'Evento de saúde',
  animal_photo: 'Foto',
};

const ACTION_LABEL: Record<string, string> = {
  'team.bootstrap_manager': 'Gestor inicial criado',
  'team.member_registered': 'Membro convidado',
  'team.member_updated': 'Membro atualizado',
  'team.member_deactivated': 'Membro desativado',
  'team.member_reactivated': 'Membro reativado',
  'animal.created': 'Animal cadastrado',
  'animal.updated': 'Animal atualizado',
  'animal.archived': 'Animal arquivado',
  'animal.restored': 'Animal restaurado',
  'health_event.created': 'Evento de saúde registrado',
  'health_event.revised': 'Evento de saúde corrigido',
  'animal_photo.added': 'Foto adicionada',
};

const INITIAL: AuditFilters = { from: '', to: '', actorId: '', entityType: '', page: 0 };

/** Resumo legível de `changes`: a auditoria guarda nomes de campos e identificadores, não conteúdo sensível. */
function describeChanges(changes: unknown) {
  if (!changes || typeof changes !== 'object') return '';
  return Object.entries(changes as Record<string, unknown>)
    .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
    .join(' · ');
}

export function AuditPage() {
  const [draft, setDraft] = useState(INITIAL);
  const [filters, setFilters] = useState(INITIAL);
  const audit = useAudit(filters);
  const team = useTeam();
  const pages = audit.data ? Math.max(1, Math.ceil(audit.data.total / AUDIT_PAGE_SIZE)) : 1;

  const apply = (event: FormEvent) => {
    event.preventDefault();
    setFilters({ ...draft, page: 0 });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Auditoria</h1>
        <p className="text-sm text-slate-600">
          Registro imutável das operações relevantes. Consulta restrita ao gestor.
        </p>
      </div>

      <Card>
        <form onSubmit={apply} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" aria-label="Filtros da auditoria">
          <Field label="De">
            {(p) => (
              <Input
                {...p}
                type="date"
                value={draft.from}
                onChange={(e) => setDraft({ ...draft, from: e.target.value })}
              />
            )}
          </Field>
          <Field label="Até">
            {(p) => (
              <Input {...p} type="date" value={draft.to} onChange={(e) => setDraft({ ...draft, to: e.target.value })} />
            )}
          </Field>
          <Field label="Autor">
            {(p) => (
              <Select {...p} value={draft.actorId} onChange={(e) => setDraft({ ...draft, actorId: e.target.value })}>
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
              <Select
                {...p}
                value={draft.entityType}
                onChange={(e) => setDraft({ ...draft, entityType: e.target.value })}
              >
                <option value="">Todos</option>
                {Object.entries(ENTITY_LABEL).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-4">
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
                <Card className="space-y-1 p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{ACTION_LABEL[r.action] ?? r.action}</span>
                    <Badge>{ENTITY_LABEL[r.entity_type] ?? r.entity_type}</Badge>
                    {r.outcome !== 'success' && <Badge tone="danger">{r.outcome}</Badge>}
                  </div>
                  <p className="text-sm text-slate-700">
                    {formatDateTime(r.occurred_at)} · {r.actor_name ?? 'Sistema'}
                    {r.entity_type === 'animal' && r.entity_id && (
                      <>
                        {' · '}
                        <Link
                          to={`/app/animais/${r.entity_id}`}
                          className="text-brand-700 underline underline-offset-4"
                        >
                          abrir animal
                        </Link>
                      </>
                    )}
                  </p>
                  {describeChanges(r.changes) && (
                    <p className="break-words text-xs text-slate-600">{describeChanges(r.changes)}</p>
                  )}
                  {r.reason && <p className="text-sm">Motivo: {r.reason}</p>}
                </Card>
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
