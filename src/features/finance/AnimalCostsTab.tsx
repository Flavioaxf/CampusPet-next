import { Alert, Card, Spinner } from '@/components/ui/feedback';
import { toAppError } from '@/lib/errors';
import { formatBRL } from '@/lib/money';
import { useAnimalCosts } from './api';

/** Custos do animal (RF-09): despesas vinculadas, estornos e custo líquido. Somente gestor. */
export function AnimalCostsTab({ animalId }: { animalId: string }) {
  const costs = useAnimalCosts(animalId);
  if (costs.isPending) return <Spinner label="Carregando custos…" />;
  if (costs.isError) return <Alert tone="error">{toAppError(costs.error).message}</Alert>;
  const c = costs.data;
  return (
    <Card className="space-y-2">
      <h2 className="text-lg font-semibold">Custos do animal</h2>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-slate-600">Despesas vinculadas</dt>
        <dd className="tabular-nums">
          {formatBRL(c.expenses)} ({c.entries} {c.entries === 1 ? 'lançamento' : 'lançamentos'})
        </dd>
        <dt className="text-slate-600">Estornadas</dt>
        <dd className="tabular-nums">{formatBRL(c.reversed)}</dd>
        <dt className="font-medium">Custo líquido</dt>
        <dd className="font-semibold tabular-nums">{formatBRL(c.net)}</dd>
      </dl>
      <p className="text-xs text-slate-600">Inclui somente despesas confirmadas; pendências não entram.</p>
    </Card>
  );
}
