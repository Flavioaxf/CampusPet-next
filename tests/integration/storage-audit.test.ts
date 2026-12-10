// E7 (B-21; docs/08 §2.6): avaliação somente leitura dos arquivos já armazenados, como o script do
// operador faz (scripts/admin/storage-audit-lib.mjs), com a chave de servidor. Os objetos são enviados
// direto ao Storage local, sem passar pelas funções (como arquivos aceitos antes da validação atual).
import { beforeAll, describe, expect, inject, it } from 'vitest';
import { auditStorage, listBucket, reportPath } from '../../scripts/admin/storage-audit-lib.mjs';
import { makeJpeg, makePng } from '../support/images';
import { localSql } from '../support/local-sql';
import { adminClient, anonClient } from '../support/local-supabase';
import { makePdf } from '../support/pdf';

const env = inject('localEnv');
const admin = adminClient(env);
const folder = crypto.randomUUID();
const id = () => crypto.randomUUID();

const cases = [
  { bucket: 'animal-photos', path: `${folder}/${id()}.jpg`, bytes: makeJpeg(4, 3), type: 'image/jpeg', result: 'ok' },
  {
    bucket: 'animal-photos',
    path: `${folder}/${id()}.jpg`,
    bytes: makeJpeg(4, 3, true),
    type: 'image/jpeg',
    result: 'image_metadata_present',
  },
  {
    bucket: 'animal-photos',
    path: `${folder}/${id()}.jpg`,
    bytes: makePng(4, 3),
    type: 'image/jpeg',
    result: 'extension_mismatch',
  },
  { bucket: 'financial-attachments', path: `${id()}.pdf`, bytes: makePdf(), type: 'application/pdf', result: 'ok' },
  {
    bucket: 'financial-attachments',
    path: `${id()}.pdf`,
    bytes: makePdf('/OpenAction 3 0 R'),
    type: 'application/pdf',
    result: 'pdf_active_content',
  },
  { bucket: 'financial-attachments', path: `${id()}.png`, bytes: makePng(4, 3), type: 'image/png', result: 'ok' },
  { bucket: 'institution-brand', path: `logo/${id()}.png`, bytes: makePng(4, 3), type: 'image/png', result: 'ok' },
  // Caminho fora do formato da aplicação, com aparência de dado pessoal: nunca vai ao relatório.
  {
    bucket: 'financial-attachments',
    path: `${folder}/recibo-maria-silva-123.456.789-00.png`,
    bytes: makePng(4, 3),
    type: 'image/png',
    result: 'ok',
  },
  {
    bucket: 'institution-brand',
    path: `logo/${id()}.png`,
    bytes: new TextEncoder().encode('não é imagem'),
    type: 'image/png',
    result: 'image_unsupported_type',
  },
];

const snapshot = () =>
  localSql(`select count(*) || ':' || coalesce(sum((metadata ->> 'size')::bigint), 0) || ':' ||
                   coalesce(max(updated_at)::text, '-') from storage.objects
            where bucket_id in ('animal-photos', 'financial-attachments', 'institution-brand');
            select count(*) from app_private.audit_events;`);

beforeAll(async () => {
  for (const c of cases) {
    const { error } = await admin.storage.from(c.bucket).upload(c.path, c.bytes, { contentType: c.type });
    if (error) throw new Error(`envio de teste falhou: ${error.message}`);
  }
});

describe('avaliação somente leitura dos arquivos armazenados (B-21)', () => {
  it('aplica a validação atual e devolve só bucket, caminho, tamanho e código', async () => {
    const before = snapshot();
    const { rows, summary, opaquePaths } = await auditStorage(admin);
    for (const c of cases) {
      const shown = reportPath(c.bucket, c.path);
      expect(
        rows.find((r) => r.bucket === c.bucket && r.path === shown),
        c.path,
      ).toEqual({
        bucket: c.bucket,
        path: shown,
        size: c.bytes.byteLength,
        result: c.result,
      });
    }
    for (const row of rows) expect(Object.keys(row).sort()).toEqual(['bucket', 'path', 'result', 'size']);
    expect(summary['animal-photos']?.image_metadata_present).toBeGreaterThanOrEqual(1);
    expect(opaquePaths).toBeGreaterThanOrEqual(1);
    expect(JSON.stringify(rows)).not.toMatch(/maria|123\.456/);
    // Nada foi escrito: mesmos objetos, tamanhos e datas no Storage, e nenhum evento novo de auditoria.
    expect(snapshot()).toBe(before);
  });

  it('lista por cursor, sem pular objetos quando outro é removido entre as páginas', async () => {
    const all = await listBucket(admin, 'animal-photos', { pageSize: 2 });
    expect(all.length).toBeGreaterThanOrEqual(3);
    for (const c of cases.filter((x) => x.bucket === 'animal-photos')) expect(all.map((o) => o.path)).toContain(c.path);

    // A própria rotina pagina de 1 em 1; logo depois da primeira página, um objeto já visto some
    // (como numa remoção concorrente). Nenhum objeto ainda não visto pode ser pulado.
    const extra = `${folder}/${id()}.jpg`;
    await admin.storage.from('animal-photos').upload(extra, makeJpeg(4, 3), { contentType: 'image/jpeg' });
    const initial = (await listBucket(admin, 'animal-photos')).map((o) => o.path);
    let removed = false;
    const racing = {
      storage: {
        from: (bucket: string) => ({
          listV2: async (options: { limit?: number; cursor?: string }) => {
            const page = await admin.storage.from(bucket).listV2(options);
            if (!removed && page.data?.objects.length) {
              const name = page.data.objects[0]!.name;
              const { data, error } = await admin.storage.from(bucket).remove([name]);
              if (error || data?.length !== 1 || data[0]?.name !== name)
                throw new Error('remoção de teste não confirmada');
              removed = true;
            }
            return page;
          },
        }),
      },
    } as unknown as typeof admin;
    const listed = (await listBucket(racing, 'animal-photos', { pageSize: 1 })).map((o) => o.path);
    expect(removed).toBe(true);
    expect([...listed].sort()).toEqual([...initial].sort());
  });

  it('sem a chave de servidor, a avaliação é recusada em vez de sair vazia', async () => {
    const anon = anonClient(env);
    await expect(auditStorage(anon, { buckets: ['animal-photos'] })).rejects.toThrow(/acesso administrativo/);
    const download = await anon.storage.from('animal-photos').download(cases[0]!.path);
    expect(download.error).not.toBeNull();
  });
});
