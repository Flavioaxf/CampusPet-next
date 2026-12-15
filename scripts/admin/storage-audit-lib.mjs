// Avaliação somente leitura dos arquivos armazenados (E7, B-21; docs/08 §2.6). Aplica aos objetos já
// guardados a mesma validação das Edge Functions, sem alterar nem apagar nada: só lista e baixa para a
// memória. Recebe um cliente com a chave de servidor; nunca deve ser importada pelo código do navegador.
// O resultado traz só bucket, caminho, tamanho e código, sem conteúdo nem dado pessoal: caminhos fora
// do formato aleatório da aplicação viram uma referência opaca, e erros da API viram mensagens fixas.
import { createHash } from 'node:crypto';
import { MAX_IMAGE_BYTES, validateImage } from '../../supabase/functions/_shared/image.ts';
import { inspectPdf, MAX_PDF_BYTES } from '../../supabase/functions/_shared/pdf.ts';

export const AUDIT_BUCKETS = ['animal-photos', 'financial-attachments', 'institution-brand'];

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
// Formatos gerados pelas funções de envio (caminho aleatório, sem nome original).
const PATH_FORMAT = {
  'animal-photos': new RegExp(`^${UUID}/${UUID}\\.(jpg|png)$`),
  'financial-attachments': new RegExp(`^${UUID}\\.(jpg|png|pdf)$`),
  'institution-brand': new RegExp(`^logo/${UUID}\\.(jpg|png)$`),
};

/** Caminho como pode ir ao relatório: o próprio, se no formato da aplicação; senão, referência opaca. */
export function reportPath(bucket, path) {
  if (PATH_FORMAT[bucket]?.test(path)) return path;
  return `opaque:${createHash('sha256').update(`${bucket}\0${path}`).digest('hex').slice(0, 16)}`;
}

/** Confirma acesso administrativo (só leitura): a chave publicável não enxerga os buckets privados. */
export async function confirmAdminAccess(admin, buckets = AUDIT_BUCKETS) {
  const { data, error } = await admin.storage.listBuckets();
  const visible = new Set((data ?? []).map((b) => b.id));
  if (error || !buckets.every((b) => visible.has(b))) {
    throw new Error('acesso administrativo ao Storage não confirmado: use a chave de servidor do ambiente.');
  }
}

/**
 * Lista todos os objetos de um bucket, com o caminho completo, por cursor (listV2 sem delimitador):
 * remoções ou envios entre páginas não deslocam objetos ainda não vistos.
 */
export async function listBucket(admin, bucket, { pageSize = 1000 } = {}) {
  const out = [];
  let cursor;
  for (;;) {
    const { data, error } = await admin.storage.from(bucket).listV2({ limit: pageSize, cursor });
    if (error || !data) throw new Error(`listagem recusada no bucket ${bucket}.`);
    for (const entry of data.objects ?? []) out.push({ path: entry.name, size: Number(entry.metadata?.size ?? 0) });
    if (!data.hasNext) return out;
    if (!data.nextCursor || data.nextCursor === cursor) throw new Error(`paginação inválida no bucket ${bucket}.`);
    cursor = data.nextCursor;
  }
}

/** Código do resultado para os bytes de um objeto, com as mesmas regras e limites do envio. */
export async function evaluateObject(bucket, path, bytes) {
  const ext = path.slice(path.lastIndexOf('.') + 1).toLowerCase();
  try {
    if (
      bucket === 'financial-attachments' &&
      bytes.length >= 5 &&
      new TextDecoder('latin1').decode(bytes.subarray(0, 5)) === '%PDF-'
    ) {
      const pdf = inspectPdf(bytes, MAX_PDF_BYTES);
      if (!pdf.ok) return `pdf_${pdf.error}`;
      return ext === 'pdf' ? 'ok' : 'extension_mismatch';
    }
    const check = await validateImage(bytes, bucket === 'financial-attachments' ? MAX_PDF_BYTES : MAX_IMAGE_BYTES);
    if (!check.ok) return `image_${check.error}`;
    return check.info.ext === ext ? 'ok' : 'extension_mismatch';
  } catch {
    return 'validation_error';
  }
}

/** Avalia todos os objetos dos buckets indicados. Só lê: nenhuma escrita no Storage nem no banco. */
export async function auditStorage(admin, { buckets = AUDIT_BUCKETS, pageSize } = {}) {
  for (const bucket of buckets) {
    if (!AUDIT_BUCKETS.includes(bucket)) throw new Error('bucket fora da avaliação.');
  }
  await confirmAdminAccess(admin, buckets);
  const rows = [];
  let opaquePaths = 0;
  for (const bucket of buckets) {
    for (const object of await listBucket(admin, bucket, { pageSize })) {
      const path = reportPath(bucket, object.path);
      if (path !== object.path) opaquePaths += 1;
      const download = await admin.storage.from(bucket).download(object.path);
      if (download.error || !download.data) {
        rows.push({ bucket, path, size: object.size, result: 'download_failed' });
        continue;
      }
      const bytes = new Uint8Array(await download.data.arrayBuffer());
      rows.push({ bucket, path, size: bytes.length, result: await evaluateObject(bucket, object.path, bytes) });
    }
  }
  const summary = {};
  for (const row of rows) {
    summary[row.bucket] ??= {};
    summary[row.bucket][row.result] = (summary[row.bucket][row.result] ?? 0) + 1;
  }
  return { rows, summary, opaquePaths };
}
