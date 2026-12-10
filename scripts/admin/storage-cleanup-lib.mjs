// Limpeza de objetos órfãos do Storage (E7, A-07 e C-08; docs/08 §5). Usada pelo script do operador
// (storage-cleanup.mjs) e pelos testes de integração. Recebe um cliente com a chave de servidor:
// nunca deve ser importada pelo código do navegador.

/** Simulação: grava o plano e devolve contagens por bucket e motivo. Não reserva nem remove nada. */
export async function planCleanup(admin, graceHours) {
  const { data, error } = await admin.rpc('admin_storage_cleanup_plan', { p_grace_hours: graceHours });
  if (error) throw new Error(`plano recusado: ${error.message}`);
  return data;
}

const PAGE = 500;

/** Itens de um plano, em páginas: só identificadores técnicos (bucket, caminho aleatório, motivo, tamanho, situação). */
export async function listCleanupItems(admin, runId) {
  const items = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await admin.rpc('admin_storage_cleanup_items', {
      p_run_id: runId,
      p_limit: PAGE,
      p_offset: offset,
    });
    if (error) throw new Error(`itens indisponíveis: ${error.message}`);
    items.push(...(data ?? []));
    if (!data || data.length < PAGE) return items;
  }
}

/**
 * Execução aprovada, em lotes: o banco revalida e reserva cada item sob trava (com auditoria na mesma
 * transação); a remoção usa a API do Storage (nunca DELETE direto em storage.objects); o banco confere
 * que cada objeto sumiu. Reservas de uma execução interrompida voltam no primeiro lote e falhas
 * anteriores são tentadas de novo, uma vez por chamada.
 */
export async function executeCleanup(admin, runId, { batchSize = 200 } = {}) {
  const retry = await admin.rpc('admin_storage_cleanup_retry', { p_run_id: runId });
  if (retry.error) throw new Error(`execução recusada: ${retry.error.message}`);
  const outcome = { removed: 0, failed: 0, expired: false };
  const seen = new Set();
  for (;;) {
    const claimed = await admin.rpc('admin_storage_cleanup_claim', { p_run_id: runId, p_limit: batchSize });
    if (claimed.error) throw new Error(`execução recusada: ${claimed.error.message}`);
    const batch = claimed.data?.items ?? [];
    outcome.expired = Boolean(claimed.data?.expired);
    // Lote sem reservas (todos mantidos) não encerra: cada chamada avalia ao menos um planejado.
    if (batch.length === 0) {
      if ((claimed.data?.planned_remaining ?? 0) > 0) continue;
      break;
    }
    const byBucket = new Map();
    for (const item of batch) {
      const id = `${item.bucket_id}/${item.object_path}`;
      // Cada item relatado deixa de estar reservado; repetir um item indicaria relato perdido.
      if (seen.has(id)) throw new Error('item repetido na execução; interrompida para conferência.');
      seen.add(id);
      byBucket.set(item.bucket_id, [...(byBucket.get(item.bucket_id) ?? []), item.object_path]);
    }
    for (const [bucket, paths] of byBucket) {
      const removal = await admin.storage.from(bucket).remove(paths);
      const error = removal.error ? String(removal.error.message ?? 'storage_error') : null;
      const report = await admin.rpc('admin_storage_cleanup_report', {
        p_run_id: runId,
        p_bucket_id: bucket,
        p_object_paths: paths,
        p_error: error,
      });
      if (report.error) throw new Error(`relato recusado: ${report.error.message}`);
      for (const row of report.data ?? []) outcome[row.status === 'removed' ? 'removed' : 'failed'] += 1;
    }
  }
  const finish = await admin.rpc('admin_storage_cleanup_finish', { p_run_id: runId });
  if (finish.error) throw new Error(`encerramento recusado: ${finish.error.message}`);
  return { ...outcome, summary: finish.data };
}
