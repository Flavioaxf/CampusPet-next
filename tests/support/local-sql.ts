// SQL administrativo SOMENTE no banco local descartável (contêiner do Supabase CLI), para
// preparar cenários que, nesta etapa, não têm superfície na API — por exemplo a recepção de
// interesse, cujo endpoint público com honeypot e rate limit chega na E5.
import { execFile, execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

function containerName() {
  const config = readFileSync('supabase/config.jsonc', 'utf8');
  const id = config.match(/"project_id"\s*:\s*"([a-z0-9-]+)"/)?.[1];
  if (!id) throw new Error('project_id ausente em supabase/config.jsonc');
  return `supabase_db_${id}`;
}

export function localSql(sql: string): string {
  return execFileSync(
    'docker',
    ['exec', '-i', containerName(), 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-q', '-t', '-A'],
    { input: sql, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] },
  ).trim();
}

/** Versão assíncrona: mantém uma sessão aberta (por exemplo, segurando um lock) enquanto o teste age. */
export function localSqlAsync(sql: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      'docker',
      ['exec', '-i', containerName(), 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-q', '-t', '-A'],
      { encoding: 'utf8' },
      (error, stdout) => (error ? reject(error) : resolve(stdout.trim())),
    );
    child.stdin?.end(sql);
  });
}

const literal = (v: string | null) => (v === null ? 'null' : `'${v.replaceAll("'", "''")}'`);

/** Recepção de interesse pela função interna (mesma regra que o endpoint público usará). */
export function receiveInterest(
  animalId: string,
  contact: { name: string; email?: string | null; phone?: string | null; message?: string | null },
): string {
  return localSql(
    `select app_private.adoption_request_receive(${literal(animalId)}::uuid, ${literal(contact.name)}, ` +
      `${literal(contact.email ?? null)}, ${literal(contact.phone ?? null)}, ${literal(contact.message ?? null)}, 'v1');`,
  );
}
