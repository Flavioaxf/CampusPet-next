#!/usr/bin/env node
// Limpeza de objetos órfãos do Storage (docs/08 §5; E7, A-07 e C-08). Executada pelo operador da
// instalação, fora do navegador. A chave secret/service_role vem do ambiente e nunca é impressa.
//
// 1) Simulação (não remove nada; grava o plano e mostra contagens e identificadores técnicos):
//   npm run admin:storage-cleanup -- --local plan [--grace-hours 168] [--details]
// 2) Execução, depois de conferir a simulação e fazer backup (só itens ainda órfãos são removidos):
//   npm run admin:storage-cleanup -- --local execute --run <id do plano> --confirm
// Em ambiente autorizado, sem --local, com SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY definidas fora
// do repositório.
import { execSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { createClient } from '@supabase/supabase-js';
import { executeCleanup, listCleanupItems, planCleanup } from './storage-cleanup-lib.mjs';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    local: { type: 'boolean', default: false },
    'grace-hours': { type: 'string', default: '168' },
    details: { type: 'boolean', default: false },
    run: { type: 'string' },
    confirm: { type: 'boolean', default: false },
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

const command = positionals[0];
if (command !== 'plan' && command !== 'execute') fail('informe o comando: plan ou execute.');

const { url, key } = values.local
  ? readLocalStatus()
  : { url: process.env.SUPABASE_URL, key: process.env.SUPABASE_SERVICE_ROLE_KEY };
if (!url || !key) fail('defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no ambiente (ou use --local).');
const host = new URL(url).hostname;
if (values.local && host !== '127.0.0.1' && host !== 'localhost')
  fail('--local só pode apontar para 127.0.0.1/localhost.');

const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
console.log(`Destino: ${new URL(url).origin}`);

try {
  if (command === 'plan') {
    const graceHours = Number(values['grace-hours']);
    if (!Number.isInteger(graceHours) || graceHours < 24 || graceHours > 8760)
      fail('--grace-hours deve ser um inteiro entre 24 e 8760.');
    const plan = await planCleanup(admin, graceHours);
    console.log(
      `Plano ${plan.run_id} (simulação; nada foi removido). Carência: ${plan.grace_hours} h. Itens: ${plan.total_items}.`,
    );
    if (plan.groups.length === 0) console.log('Nenhum objeto órfão.');
    for (const g of plan.groups) console.log(`  ${g.bucket_id} / ${g.reason}: ${g.items} objeto(s), ${g.bytes} bytes`);
    if (values.details) {
      const items = await listCleanupItems(admin, plan.run_id);
      for (const item of items)
        console.log(`  - ${item.bucket_id}/${item.object_path} (${item.reason}, ${item.size_bytes ?? '?'} bytes)`);
      // A conferência só vale se todos os itens do plano foram listados.
      if (items.length !== plan.total_items) fail(`listagem incompleta: ${items.length} de ${plan.total_items} itens.`);
      console.log(`Listados ${items.length} de ${plan.total_items} itens.`);
    }
    if (plan.groups.length > 0)
      console.log(
        `Para remover, depois de conferir e fazer backup: execute --run ${plan.run_id} --confirm (válido por 24 h).`,
      );
  } else {
    if (!values.run) fail('informe --run com o identificador do plano.');
    if (!values.confirm) fail('a execução remove arquivos: confira a simulação, faça backup e repita com --confirm.');
    const result = await executeCleanup(admin, values.run);
    console.log(`Removidos: ${result.removed}. Falhas: ${result.failed}.`);
    console.log(`Situação do plano: ${JSON.stringify(result.summary.counts)}`);
    if (result.expired)
      console.log('Plano com mais de 24 h: nenhum item novo foi reservado. Para os demais, simule de novo.');
    if (!result.summary.complete) {
      console.log('Há itens pendentes: repita o mesmo comando para tentar de novo.');
      process.exitCode = 2;
    }
  }
} catch (error) {
  fail(error instanceof Error ? error.message : 'falha inesperada.');
}
