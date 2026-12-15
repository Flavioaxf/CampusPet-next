#!/usr/bin/env node
// Avaliação somente leitura dos arquivos armazenados (docs/08 §2.6; E7, B-21). Executada pelo
// operador, fora do navegador, em ambiente autorizado. A chave secret/service_role vem do ambiente e
// nunca é impressa. Não altera nem apaga nada: para cada recusa, o gestor decide pelos fluxos normais.
//
// Uso local:  npm run admin:storage-audit -- --local [--bucket animal-photos] [--output <arquivo fora do repositório>]
// Ambiente autorizado: SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY definidas fora do repositório, sem --local.
import { execFileSync, execSync } from 'node:child_process';
import { closeSync, existsSync, openSync, realpathSync, writeSync } from 'node:fs';
import { basename, dirname, join, relative, resolve, isAbsolute, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createClient } from '@supabase/supabase-js';
import { AUDIT_BUCKETS, auditStorage } from './storage-audit-lib.mjs';

const { values } = parseArgs({
  options: {
    local: { type: 'boolean', default: false },
    bucket: { type: 'string', multiple: true },
    output: { type: 'string' },
  },
});

function fail(message) {
  console.error(`Erro: ${message}`);
  process.exit(1);
}

function readLocalStatus() {
  const out = execSync('npx supabase status -o env', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const env = Object.fromEntries(
    out
      .split(/\r?\n/)
      .map((line) => line.match(/^([A-Z_]+)="?(.*?)"?$/))
      .filter(Boolean)
      .map((m) => [m[1], m[2]]),
  );
  return { url: env.API_URL, key: env.SERVICE_ROLE_KEY || env.SECRET_KEY };
}

const buckets = values.bucket ?? AUDIT_BUCKETS;
for (const b of buckets) if (!AUDIT_BUCKETS.includes(b)) fail(`--bucket deve ser um de: ${AUDIT_BUCKETS.join(', ')}.`);

// O relatório não é versionado: recusa gravar dentro do repositório (comparando caminhos reais, o que
// cobre junções e links) e nunca sobrescreve um arquivo existente (criação exclusiva).
// Raízes protegidas: a do checkout que contém o script e, numa worktree vinculada, a do checkout principal.
// Se o checkout é do Git e a consulta falha, não há como saber a raiz principal: devolve null (recusa).
function repoRoots() {
  const own = realpathSync(resolve(dirname(fileURLToPath(import.meta.url)), '..', '..'));
  const roots = [own];
  try {
    const common = execFileSync('git', ['-C', own, 'rev-parse', '--path-format=absolute', '--git-common-dir'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    roots.push(realpathSync(dirname(common)));
  } catch {
    if (existsSync(join(own, '.git'))) return null;
  }
  return roots;
}
function insideRepo(target) {
  const roots = repoRoots();
  if (!roots) fail('não foi possível confirmar a raiz do repositório pelo Git; --output recusado.');
  return roots.some((root) => {
    const rel = relative(root, target);
    if (rel === '') return true;
    if (isAbsolute(rel)) return false;
    return rel.split(sep)[0] !== '..';
  });
}
let output = null;
if (values.output) {
  const requested = resolve(values.output);
  let parent;
  try {
    parent = realpathSync(dirname(requested));
  } catch {
    fail('a pasta de --output não existe.');
  }
  output = resolve(parent, basename(requested));
  if (insideRepo(output)) fail('--output deve ficar fora do repositório.');
}

const { url, key } = values.local
  ? readLocalStatus()
  : { url: process.env.SUPABASE_URL, key: process.env.SUPABASE_SERVICE_ROLE_KEY };
if (!url || !key) fail('defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no ambiente (ou use --local).');
const host = new URL(url).hostname;
if (values.local && host !== '127.0.0.1' && host !== 'localhost')
  fail('--local só pode apontar para 127.0.0.1/localhost.');

const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
console.log(`Destino: ${new URL(url).origin} (somente leitura)`);

try {
  const { rows, summary, opaquePaths } = await auditStorage(admin, { buckets });
  for (const bucket of buckets) {
    const counts = summary[bucket] ?? {};
    const total = Object.values(counts).reduce((a, n) => a + n, 0);
    console.log(`${bucket}: ${total} objeto(s) ${JSON.stringify(counts)}`);
  }
  const refused = rows.filter((r) => r.result !== 'ok');
  for (const r of refused) console.log(`  - ${r.bucket}/${r.path} (${r.size} bytes): ${r.result}`);
  if (opaquePaths)
    console.log(`${opaquePaths} caminho(s) fora do formato da aplicação, mostrados como referência opaca.`);
  if (output) {
    let fd;
    try {
      fd = openSync(output, 'wx');
    } catch {
      fail('--output já existe ou não pode ser criado; escolha um arquivo novo.');
    }
    writeSync(
      fd,
      JSON.stringify({ generated_at: new Date().toISOString(), summary, opaque_paths: opaquePaths, rows }, null, 2),
    );
    closeSync(fd);
    console.log(`Relatório completo gravado fora do repositório (${rows.length} linhas).`);
  }
  console.log(
    refused.length ? `${refused.length} recusa(s): decisão do gestor pelos fluxos normais.` : 'Nenhuma recusa.',
  );
} catch (error) {
  fail(error instanceof Error ? error.message : 'falha inesperada.');
}
