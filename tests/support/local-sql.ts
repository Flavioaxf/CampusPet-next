// SQL administrativo SOMENTE no banco local descartável (contêiner do Supabase CLI), para
// preparar cenários que, nesta etapa, não têm superfície na API — por exemplo a recepção de
// interesse, cujo endpoint público com honeypot e rate limit chega na E5.
import { execFile, execFileSync } from 'node:child_process';
import { ISOLATED } from './reset-guard';

let verified = false;

/**
 * Só o banco ISOLADO (também no CI, que usa a mesma identidade): o nome do contêiner é fixo e não
 * depende da pasta de execução nem de SUPABASE_WORKDIR, então a demonstração nunca é alcançada.
 * Antes da primeira sessão, confere que esse contêiner publica a porta do banco isolado; se não,
 * recusa sem abrir sessão. (A proteção completa do destino fica no reset da preparação dos testes.)
 */
function containerName() {
  if (!verified) {
    let port: string;
    try {
      port = execFileSync('docker', ['port', ISOLATED.container, '5432/tcp'], { encoding: 'utf8' });
    } catch {
      port = '';
    }
    if (port.match(/:(\d+)\s*$/m)?.[1] !== ISOLATED.dbPort) {
      throw new Error(`SQL administrativo RECUSADO: ${ISOLATED.container} não publica a porta ${ISOLATED.dbPort}.`);
    }
    verified = true;
  }
  return ISOLATED.container;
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
