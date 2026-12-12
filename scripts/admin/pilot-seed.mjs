#!/usr/bin/env node
// Semente sintética de volume para medir o T12 no aparelho real (docs/18, D2 b). Executada pelo
// operador, fora do navegador, com a conta de GESTOR e a chave PUBLICÁVEL: usa só as RPCs da
// interface, sem chave de servidor. Os dados são fictícios e não são publicados no portal.
//
// Uso (a senha é pedida sem eco; nunca é impressa nem gravada):
//   npm run admin:pilot-seed -- --url https://<ref>.supabase.co --publishable-key sb_publishable_... \
//     --email <e-mail do gestor>
// Cada execução nova recebe uma etiqueta aleatória (T12-xxxxxx), que vai nos nomes dos animais e das
// categorias. Para retomar, repita o comando com --etiqueta e --data-base impressos na primeira vez:
// completa o que faltou, sem duplicar. Animais com os nomes da etiqueta só são reaproveitados se
// tiverem a marca da semente; sem ela, o script para sem criar nem alterar nada.
// Duas execuções com a mesma etiqueta não rodam ao mesmo tempo na mesma máquina (trava no diretório
// temporário, liberada ao terminar). Opção: --concorrencia N (padrão 4).
// Sem terminal interativo, a senha é lida de CAMPUSPET_SEED_PASSWORD (só para testes locais).
import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import { parseArgs } from 'node:util';
import { createClient } from '@supabase/supabase-js';
import { PUBLISHABLE_KEY_PATTERN } from '../../src/lib/publishable-key.ts';
import { acquireRunLock, DEFAULT_VOLUME, institutionToday, seedVolume } from './pilot-seed-lib.mjs';

const { values } = parseArgs({
  options: {
    url: { type: 'string' },
    'publishable-key': { type: 'string' },
    email: { type: 'string' },
    'data-base': { type: 'string' },
    etiqueta: { type: 'string' },
    concorrencia: { type: 'string', default: '4' },
  },
});

function fail(message) {
  console.error(`Erro: ${message}`);
  process.exit(1);
}

function readHidden(prompt) {
  if (!process.stdin.isTTY) {
    const fromEnv = process.env.CAMPUSPET_SEED_PASSWORD;
    if (!fromEnv) fail('sem terminal interativo: defina CAMPUSPET_SEED_PASSWORD.');
    return Promise.resolve(fromEnv);
  }
  return new Promise((resolve) => {
    process.stdout.write(prompt);
    const stdin = process.stdin;
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    let value = '';
    const onData = (chunk) => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n') {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off('data', onData);
          process.stdout.write('\n');
          resolve(value);
          return;
        }
        if (ch === '\u0003') {
          process.stdout.write('\n');
          process.exit(130);
        }
        if (ch === '\u0008' || ch === '\u007f') value = value.slice(0, -1);
        else value += ch;
      }
    };
    stdin.on('data', onData);
  });
}

const url = values.url;
const key = values['publishable-key'];
const email = values.email;
if (!url || !key || !email) fail('informe --url, --publishable-key e --email.');
let origin;
try {
  origin = new URL(url);
} catch {
  fail('--url inválida.');
}
if (origin.protocol !== 'https:' && !['127.0.0.1', 'localhost'].includes(origin.hostname))
  fail('--url precisa usar HTTPS.');
if (!PUBLISHABLE_KEY_PATTERN.test(key)) fail('--publishable-key precisa ser a chave publicável (sb_publishable_…).');
const today = values['data-base'] ?? institutionToday();
if (!/^\d{4}-\d{2}-\d{2}$/.test(today) || today > institutionToday())
  fail('--data-base precisa ser uma data AAAA-MM-DD que não esteja no futuro.');
const tag = values.etiqueta ?? `T12-${randomBytes(3).toString('hex')}`;
if (!/^T12-[0-9a-f]{6}$/.test(tag)) fail('--etiqueta precisa ser a impressa na primeira execução (T12-xxxxxx).');
const concurrency = Number(values.concorrencia);
if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 8) fail('--concorrencia vai de 1 a 8.');

let releaseLock;
try {
  releaseLock = acquireRunLock(tmpdir(), tag);
} catch (e) {
  fail(e.message);
}
process.on('exit', () => releaseLock());
process.on('SIGINT', () => process.exit(130));

const client = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: true, detectSessionInUrl: false },
});
console.log(`Destino: ${origin.origin}`);
const password = await readHidden('Senha do gestor: ');
const { error: loginError } = await client.auth.signInWithPassword({ email, password });
if (loginError) fail('não foi possível entrar com essa conta.');
const { data: profile, error: profileError } = await client.rpc('get_my_profile');
const me = Array.isArray(profile) ? profile[0] : profile;
if (profileError || me?.role !== 'manager') fail('a conta precisa ser de gestor ativo.');

console.log(`Etiqueta: ${tag}. Data de referência: ${today}.`);
console.log(`Para retomar, repita o comando com: --etiqueta ${tag} --data-base ${today}`);
console.log(`Volume: ${JSON.stringify(DEFAULT_VOLUME)}`);
const started = Date.now();
try {
  const result = await seedVolume(client, {
    tag,
    concurrency,
    today,
    log: (m) => console.log(`• ${m}`),
  });
  const minutes = ((Date.now() - started) / 60000).toFixed(1);
  console.log(`Concluído em ${minutes} min.`);
  console.log(
    `Animais sintéticos: ${result.animals} + ficha pesada (${result.heavyEvents} eventos, ${result.heavyHistory} registros de histórico).`,
  );
  console.log(`Lançamentos: ${result.entries}. Estornos: ${result.reversals}.`);
} catch (e) {
  if (String(e.message).includes('idempotency_key_reused'))
    fail(
      'a data de referência difere da execução anterior: repita com --etiqueta e --data-base impressos na primeira execução.',
    );
  fail(`${e.message} Para completar, repita com --etiqueta ${tag} --data-base ${today}.`);
} finally {
  await client.auth.signOut();
}
