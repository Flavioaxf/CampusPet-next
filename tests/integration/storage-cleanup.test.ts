// E7 (A-07, C-08; 08 §5, T12): limpeza de objetos órfãos do Storage com a chave de servidor, como o
// script do operador faz (scripts/admin/storage-cleanup-lib.mjs). Objetos reais enviados ao Storage
// local; a idade é ajustada no banco descartável para simular o período de carência.
// Invariantes (reserva, revalidação, trava com o registro, grants) ficam no pgTAP 09_storage_cleanup.
import { beforeAll, describe, expect, inject, it } from 'vitest';
import { executeCleanup, listCleanupItems, planCleanup } from '../../scripts/admin/storage-cleanup-lib.mjs';
import { makeJpeg, makePng } from '../support/images';
import { localSql, localSqlAsync } from '../support/local-sql';
import { adminClient, anonClient } from '../support/local-supabase';
import { makePdf } from '../support/pdf';

const env = inject('localEnv');
const managerCreds = inject('manager');
const admin = adminClient(env);

const animalId = crypto.randomUUID();
const paths = {
  orphanPhoto: `${animalId}/${crypto.randomUUID()}.jpg`,
  keptPhoto: `${animalId}/${crypto.randomUUID()}.jpg`,
  orphanAttachment: `${crypto.randomUUID()}.pdf`,
  recentAttachment: `${crypto.randomUUID()}.pdf`,
};

async function upload(bucket: string, path: string, bytes: Uint8Array, contentType: string) {
  const { error } = await admin.storage.from(bucket).upload(path, bytes, { contentType });
  if (error) throw new Error(`envio de teste falhou: ${error.message}`);
}

async function exists(bucket: string, path: string) {
  return !(await admin.storage.from(bucket).download(path)).error;
}

beforeAll(async () => {
  localSql(`insert into app_private.animals (id, name, species, created_by, updated_by)
            values ('${animalId}', 'Limpeza E7', 'cat', '${managerCreds.id}', '${managerCreds.id}');`);
  const jpeg = makeJpeg(4, 3);
  await upload('animal-photos', paths.orphanPhoto, jpeg, 'image/jpeg');
  await upload('animal-photos', paths.keptPhoto, jpeg, 'image/jpeg');
  await upload('financial-attachments', paths.orphanAttachment, makePdf(), 'application/pdf');
  await upload('financial-attachments', paths.recentAttachment, makePdf(), 'application/pdf');
  localSql(`insert into app_private.animal_photos (animal_id, object_path, mime_type, size_bytes, width, height, created_by)
            values ('${animalId}', '${paths.keptPhoto}', 'image/jpeg', ${jpeg.byteLength}, 4, 3, '${managerCreds.id}');
            update storage.objects set created_at = now() - interval '3 days'
            where name in ('${paths.orphanPhoto}', '${paths.keptPhoto}', '${paths.orphanAttachment}');`);
});

describe('limpeza de órfãos do Storage (A-07, C-08)', () => {
  it('somente a chave de servidor simula ou executa', async () => {
    const plan = await anonClient(env).rpc('admin_storage_cleanup_plan', { p_grace_hours: 48 });
    expect(plan.error).not.toBeNull();
    const claim = await anonClient(env).rpc('admin_storage_cleanup_claim', { p_run_id: crypto.randomUUID() });
    expect(claim.error).not.toBeNull();
  });

  it('simula sem remover, executa pela API do Storage e preserva referenciados e recentes', async () => {
    const plan = await planCleanup(admin, 48);
    const items = await listCleanupItems(admin, plan.run_id);
    const planned = items.map((i) => `${i.bucket_id}/${i.object_path}`);
    expect(planned).toContain(`animal-photos/${paths.orphanPhoto}`);
    expect(planned).toContain(`financial-attachments/${paths.orphanAttachment}`);
    expect(planned).not.toContain(`animal-photos/${paths.keptPhoto}`);
    expect(planned).not.toContain(`financial-attachments/${paths.recentAttachment}`);
    // Simulação não remove nada.
    expect(await exists('animal-photos', paths.orphanPhoto)).toBe(true);
    expect(await exists('financial-attachments', paths.orphanAttachment)).toBe(true);

    const result = await executeCleanup(admin, plan.run_id);
    expect(result.failed).toBe(0);
    expect(result.summary.complete).toBe(true);
    expect(await exists('animal-photos', paths.orphanPhoto)).toBe(false);
    expect(await exists('financial-attachments', paths.orphanAttachment)).toBe(false);
    expect(await exists('animal-photos', paths.keptPhoto)).toBe(true);
    expect(await exists('financial-attachments', paths.recentAttachment)).toBe(true);

    const after = await listCleanupItems(admin, plan.run_id);
    expect(after.find((i) => i.object_path === paths.orphanPhoto)?.status).toBe('removed');
    expect(after.find((i) => i.object_path === paths.orphanAttachment)?.status).toBe('removed');

    // Repetir a execução não remove mais nada.
    const again = await executeCleanup(admin, plan.run_id);
    expect(again).toMatchObject({ removed: 0, failed: 0 });
    // Plano seguinte não repete o que foi removido.
    const next = await listCleanupItems(admin, (await planCleanup(admin, 48)).run_id);
    expect(next.map((i) => i.object_path)).not.toContain(paths.orphanPhoto);
  });

  it('execução interrompida depois de remover e antes de relatar é retomada pelo mesmo comando', async () => {
    const path = `${crypto.randomUUID()}.pdf`;
    await upload('financial-attachments', path, makePdf(), 'application/pdf');
    localSql(`update storage.objects set created_at = now() - interval '3 days' where name = '${path}';`);
    const plan = await planCleanup(admin, 48);
    // Primeira execução cai depois de reservar e remover, sem relatar nem encerrar.
    const claimed = await admin.rpc('admin_storage_cleanup_claim', { p_run_id: plan.run_id });
    expect(claimed.error).toBeNull();
    expect((claimed.data as { items: { object_path: string }[] }).items.map((i) => i.object_path)).toContain(path);
    expect((await admin.storage.from('financial-attachments').remove([path])).error).toBeNull();
    // A reserva já ficou auditada.
    expect(
      localSql(`select count(*) from app_private.audit_events
                where action = 'storage_cleanup.claimed' and entity_id = '${plan.run_id}';`),
    ).toBe('1');

    const result = await executeCleanup(admin, plan.run_id);
    expect(result.failed).toBe(0);
    expect(result.summary.complete).toBe(true);
    const items = await listCleanupItems(admin, plan.run_id);
    expect(items.find((i) => i.object_path === path)?.status).toBe('removed');
  });

  it('plano com mais de 1000 itens: listagem completa em páginas e execução em lotes', async () => {
    const folder = crypto.randomUUID();
    // Linhas sintéticas de storage.objects (sem arquivo), só no banco descartável.
    localSql(`insert into storage.objects (bucket_id, name, created_at, metadata)
              select 'animal-photos', '${folder}/' || gen_random_uuid() || '.jpg', now() - interval '3 days',
                     '{"size": 1, "mimetype": "image/jpeg"}'
              from generate_series(1, 1005);`);
    const plan = await planCleanup(admin, 48);
    expect(plan.total_items).toBeGreaterThanOrEqual(1005);
    const items = await listCleanupItems(admin, plan.run_id);
    expect(items).toHaveLength(plan.total_items);
    expect(new Set(items.map((i) => i.object_path)).size).toBe(plan.total_items);

    const result = await executeCleanup(admin, plan.run_id, { batchSize: 300 });
    expect(result).toMatchObject({ removed: plan.total_items, failed: 0 });
    expect(result.summary.complete).toBe(true);
    expect(localSql(`select count(*) from storage.objects where name like '${folder}/%';`)).toBe('0');
  }, 120_000);

  it('reserva de comprovantes na mesma ordem dos envios: sem espera circular', async () => {
    // Dois comprovantes sem vínculo cuja ordem por caminho é a inversa da ordem por id.
    const [low, high] = ['00000000-0000-4000-8000-0000000e7001', 'ffffffff-ffff-4fff-bfff-fffffffe7002'];
    const [pathOfLow, pathOfHigh] = [
      `ffffffff${crypto.randomUUID().slice(8)}.pdf`,
      `00000000${crypto.randomUUID().slice(8)}.pdf`,
    ];
    localSql(`insert into storage.objects (bucket_id, name, created_at, metadata) values
                ('financial-attachments', '${pathOfLow}', now() - interval '3 days', '{"size": 1, "mimetype": "application/pdf"}'),
                ('financial-attachments', '${pathOfHigh}', now() - interval '3 days', '{"size": 1, "mimetype": "application/pdf"}');
              insert into app_private.financial_attachments (id, object_path, mime_type, size_bytes, uploaded_by, created_at) values
                ('${low}', '${pathOfLow}', 'application/pdf', 1, '${managerCreds.id}', now() - interval '3 days'),
                ('${high}', '${pathOfHigh}', 'application/pdf', 1, '${managerCreds.id}', now() - interval '3 days');`);
    const plan = await planCleanup(admin, 48);
    // Outra transação trava como os envios financeiros (id crescente), com uma pausa entre as travas.
    const other = localSqlAsync(`begin;
      select 1 from app_private.financial_attachments where id = '${low}' for update;
      select pg_sleep(1.5);
      select 1 from app_private.financial_attachments where id = '${high}' for update;
      commit;`);
    await new Promise((r) => setTimeout(r, 400));
    const claim = admin.rpc('admin_storage_cleanup_claim', { p_run_id: plan.run_id });
    const [otherResult, claimResult] = await Promise.allSettled([other, claim]);
    expect(otherResult.status).toBe('fulfilled');
    expect(claimResult.status === 'fulfilled' && claimResult.value.error).toBeNull();
    const claimed = (claimResult.status === 'fulfilled' ? (claimResult.value.data?.items ?? []) : []) as {
      object_path: string;
    }[];
    expect(claimed.map((i) => i.object_path)).toEqual(expect.arrayContaining([pathOfLow, pathOfHigh]));
    const result = await executeCleanup(admin, plan.run_id);
    expect(result.failed).toBe(0);
  });

  it('lote só de itens mantidos não encerra a execução antes do fim do plano', async () => {
    const [first, second] = [
      `${animalId}/00000000${crypto.randomUUID().slice(8)}.jpg`,
      `${animalId}/ffffffff${crypto.randomUUID().slice(8)}.jpg`,
    ];
    localSql(`insert into storage.objects (bucket_id, name, created_at, metadata) values
                ('animal-photos', '${first}', now() - interval '3 days', '{"size": 1, "mimetype": "image/jpeg"}'),
                ('animal-photos', '${second}', now() - interval '3 days', '{"size": 1, "mimetype": "image/jpeg"}');`);
    const plan = await planCleanup(admin, 48);
    // Depois da simulação, o primeiro passa a ter registro: é mantido, sozinho, no primeiro lote.
    localSql(`insert into app_private.animal_photos (animal_id, object_path, mime_type, size_bytes, width, height, created_by)
              values ('${animalId}', '${first}', 'image/jpeg', 1, 1, 1, '${managerCreds.id}');`);
    const result = await executeCleanup(admin, plan.run_id, { batchSize: 1 });
    expect(result.summary.complete).toBe(true);
    const items = await listCleanupItems(admin, plan.run_id);
    expect(items.find((i) => i.object_path === first)?.status).toBe('skipped');
    expect(items.find((i) => i.object_path === second)?.status).toBe('removed');
  });

  it('plano vence com um executor anterior parado: a reserva não é liberada nem reaproveitada', async () => {
    const path = `logo/${crypto.randomUUID()}.png`;
    await upload('institution-brand', path, makePng(), 'image/png');
    localSql(`update storage.objects set created_at = now() - interval '3 days' where name = '${path}';`);
    const plan = await planCleanup(admin, 48);
    // Executor A reserva o lote e para antes de remover.
    const claimed = await admin.rpc('admin_storage_cleanup_claim', { p_run_id: plan.run_id });
    expect((claimed.data as { items: { object_path: string }[] }).items.map((i) => i.object_path)).toContain(path);
    localSql(
      `update app_private.storage_cleanup_runs set planned_at = now() - interval '25 hours' where id = '${plan.run_id}';`,
    );
    // Com o plano vencido, o caminho continua bloqueado: não pode virar o logotipo atual.
    expect(localSql(`select count(*) from app_private.institution_brand_objects where name = '${path}';`)).toBe('0');
    // Executor A retoma e remove; o relato confirma.
    expect((await admin.storage.from('institution-brand').remove([path])).error).toBeNull();
    const report = await admin.rpc('admin_storage_cleanup_report', {
      p_run_id: plan.run_id,
      p_bucket_id: 'institution-brand',
      p_object_paths: [path],
    });
    expect(report.error).toBeNull();
    expect((report.data as { status: string }[])[0]?.status).toBe('removed');
    const result = await executeCleanup(admin, plan.run_id);
    expect(result).toMatchObject({ failed: 0, expired: true });
    expect(result.summary.complete).toBe(true);
  });
});
