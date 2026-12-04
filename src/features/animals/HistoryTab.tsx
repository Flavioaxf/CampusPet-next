import { Alert, Card, Spinner } from '@/components/ui/feedback';
import { toAppError } from '@/lib/errors';
import { useAnimalHistory } from './api';
import {
  CARE_MODE_LABEL,
  formatDate,
  formatDateTime,
  HEALTH_LABEL,
  HISTORY_EVENT_LABEL,
  type CareMode,
  type HealthCondition,
} from './labels';

function describe(state: Record<string, unknown>) {
  if (typeof state.care_mode === 'string') return CARE_MODE_LABEL[state.care_mode as CareMode];
  if (typeof state.health_condition === 'string') return HEALTH_LABEL[state.health_condition as HealthCondition];
  return null;
}

export function HistoryTab({ animalId }: { animalId: string }) {
  const history = useAnimalHistory(animalId);
  if (history.isPending) return <Spinner label="Carregando histórico…" />;
  if (history.isError) return <Alert tone="error">{toAppError(history.error).message}</Alert>;
  if (history.data.length === 0) return <Card>Sem registros de situação.</Card>;

  return (
    <ol className="space-y-3" aria-label="Histórico de situação">
      {history.data.map((h) => {
        const before = describe(h.before_state as Record<string, unknown>);
        const after = describe(h.after_state as Record<string, unknown>);
        return (
          <li key={h.id}>
            <Card className="space-y-1 p-4">
              <p className="font-medium">{HISTORY_EVENT_LABEL[h.event_type] ?? h.event_type}</p>
              {before && after && (
                <p className="text-sm">
                  {before} → {after}
                </p>
              )}
              {h.reason && <p className="text-sm">Motivo: {h.reason}</p>}
              <p className="text-xs text-slate-600">
                Efetivado em {formatDate(h.effective_on)} por {h.author_name} · registrado em{' '}
                {formatDateTime(h.created_at)}
              </p>
            </Card>
          </li>
        );
      })}
    </ol>
  );
}
