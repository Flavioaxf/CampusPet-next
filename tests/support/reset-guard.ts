import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Proteção do reset dos testes (incidentes de 05/12 e 08/12/2026: a preparação dos testes zerou o banco
 * da demonstração). `supabase db reset --local` age sobre o projeto da pasta de execução; mudar a pasta,
 * sozinho, não pode liberar o reset. Só passa quando o destino efetivo é comprovadamente o ISOLADO:
 * - project_id da configuração usada pelo comando = `campuspet-next-iso`;
 * - API e banco informados por `supabase status` (mesma pasta e ambiente do reset) em 127.0.0.1:55321/55322;
 * - a porta 55322 publicada pelo contêiner `supabase_db_campuspet-next-iso`.
 * Única outra saída: o runner do GitHub Actions, descartável a cada execução (CI=true e GITHUB_ACTIONS=true).
 * Qualquer outro caso (demonstração, destino desconhecido, falha ao identificar) recusa antes de alterar dados.
 */
export const ISOLATED = {
  projectId: 'campuspet-next-iso',
  apiPort: '55321',
  dbPort: '55322',
  container: 'supabase_db_campuspet-next-iso',
};

export type ResetTarget = {
  projectId: string | null;
  apiUrl: string | null;
  dbUrl: string | null;
  /** Porta do host publicada pelo contêiner do banco isolado (null se ele não existe). */
  isolatedContainerPort: string | null;
  ci: boolean;
};

export type ResetDecision = { allowed: true; reason: string } | { allowed: false; reason: string };

function local(url: URL) {
  return url.hostname === '127.0.0.1' || url.hostname === 'localhost';
}

export function decideReset(target: ResetTarget): ResetDecision {
  if (target.ci) return { allowed: true, reason: 'runner descartável do GitHub Actions' };
  if (!target.projectId) return { allowed: false, reason: 'project_id do Supabase não identificado' };
  if (target.projectId !== ISOLATED.projectId) {
    return { allowed: false, reason: `projeto "${target.projectId}" não é o isolado (${ISOLATED.projectId})` };
  }
  let api: URL;
  let db: URL;
  try {
    api = new URL(target.apiUrl ?? '');
    db = new URL(target.dbUrl ?? '');
  } catch {
    return { allowed: false, reason: 'endereço da API ou do banco não identificado' };
  }
  if (!local(api) || api.port !== ISOLATED.apiPort) {
    return { allowed: false, reason: `API em ${api.host}, esperada 127.0.0.1:${ISOLATED.apiPort}` };
  }
  if (!local(db) || db.port !== ISOLATED.dbPort) {
    return { allowed: false, reason: `banco em ${db.host}, esperado 127.0.0.1:${ISOLATED.dbPort}` };
  }
  if (target.isolatedContainerPort !== ISOLATED.dbPort) {
    return { allowed: false, reason: `a porta ${ISOLATED.dbPort} não pertence ao contêiner ${ISOLATED.container}` };
  }
  return { allowed: true, reason: 'Supabase isolado' };
}

function quiet(command: string, env: NodeJS.ProcessEnv): string | null {
  try {
    return execSync(command, { encoding: 'utf8', env, stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    return null;
  }
}

/** Lê o destino efetivo do reset na pasta e no ambiente atuais (os mesmos que o comando usaria). */
export function readResetTarget(env: NodeJS.ProcessEnv = process.env, cwd = process.cwd()): ResetTarget {
  const workdir = env.SUPABASE_WORKDIR ? join(cwd, env.SUPABASE_WORKDIR) : cwd;
  let projectId: string | null = null;
  for (const name of ['config.jsonc', 'config.json', 'config.toml']) {
    const file = join(workdir, 'supabase', name);
    if (!existsSync(file)) continue;
    const match = readFileSync(file, 'utf8').match(/^\s*"?project_id"?\s*[:=]\s*"([^"]+)"/m);
    projectId = match?.[1] ?? null;
    break;
  }
  const status = quiet('npx supabase status -o env', env) ?? '';
  const read = (name: string) => status.match(new RegExp(`^${name}="?(.*?)"?$`, 'm'))?.[1] ?? null;
  const port = quiet(`docker port ${ISOLATED.container} 5432/tcp`, env);
  return {
    projectId,
    apiUrl: read('API_URL'),
    dbUrl: read('DB_URL'),
    isolatedContainerPort: port?.match(/:(\d+)\s*$/m)?.[1] ?? null,
    ci: env.CI === 'true' && env.GITHUB_ACTIONS === 'true',
  };
}

/** Recusa (lança erro) antes de qualquer alteração se o destino não for o isolado ou o runner do CI. */
export function assertResetAllowed(target: ResetTarget): void {
  const decision = decideReset(target);
  if (!decision.allowed) {
    throw new Error(
      `Reset do banco RECUSADO: ${decision.reason}. Os testes que zeram o banco só rodam no Supabase isolado ` +
        `(.claude/iso, API ${ISOLATED.apiPort}); a demonstração nunca é zerada pelos testes.`,
    );
  }
}
