#!/usr/bin/env node
// Bootstrap do primeiro gestor (docs/08 §4). Executado pelo operador da instalação,
// fora do navegador. A chave secret/service_role vem do ambiente e nunca é impressa.
//
// Uso local (lê URL e chave de `npx supabase status -o env`, somente para 127.0.0.1/localhost):
//   npm run admin:bootstrap -- --local --email gestor@exemplo.test --name "Gestor Exemplo"
// Uso em ambiente autorizado (variáveis definidas fora do repositório):
//   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... SITE_URL=https://... \
//   npm run admin:bootstrap -- --email <e-mail> --name "<nome>"
// Repetir o comando com a conta ainda pendente não reenvia o convite (B-40); para gerar outro
// (o link anterior deixa de valer), acrescente --reenviar-convite.
import { execSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { createClient } from '@supabase/supabase-js';
import { decideInvite } from './bootstrap-invite.mjs';

const { values } = parseArgs({
  options: {
    email: { type: 'string' },
    name: { type: 'string' },
    local: { type: 'boolean', default: false },
    'site-url': { type: 'string' },
    'reenviar-convite': { type: 'boolean', default: false },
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

const email = values.email?.trim().toLowerCase();
const name = values.name?.trim();
if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail('informe --email válido.');
if (!name || name.length > 120) fail('informe --name com 1 a 120 caracteres.');

const { url, key } = values.local
  ? readLocalStatus()
  : { url: process.env.SUPABASE_URL, key: process.env.SUPABASE_SERVICE_ROLE_KEY };
if (!url || !key) fail('defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no ambiente (ou use --local).');

const host = new URL(url).hostname;
if (values.local && host !== '127.0.0.1' && host !== 'localhost')
  fail('--local só pode apontar para 127.0.0.1/localhost.');

const siteUrl = values['site-url'] ?? process.env.SITE_URL ?? 'http://127.0.0.1:5173';
const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

// 0. Pré-verificação: instalação já inicializada não cria nem convida contas novas.
const status = await admin.rpc('admin_bootstrap_status');
if (status.error) fail('não foi possível verificar o estado da instalação.');
if (status.data === 'closed') {
  const existing = await admin.rpc('admin_find_user_by_email', { p_email: email });
  if (existing.error || !existing.data)
    fail('a instalação já possui gestor ativo ou já foi inicializada; use a gestão de equipe.');
}

// 1. Conta Auth pela via administrativa (convite: a pessoa define a própria senha; nenhuma senha fixa).
// Conta já existente não recebe novo convite, salvo pedido explícito (B-40).
let userId;
let invited = false;
let note;
const found = await admin.rpc('admin_find_user_by_email', { p_email: email });
if (found.error) fail('não foi possível verificar se a conta já existe.');
let existingUser = null;
if (found.data) {
  const lookup = await admin.auth.admin.getUserById(found.data);
  if (lookup.error || !lookup.data?.user) fail('conta existente não localizada para reconciliação.');
  existingUser = lookup.data.user;
  userId = existingUser.id;
}
const decision = decideInvite({ existingUser, resend: values['reenviar-convite'] });
if (decision === 'invite' || decision === 'resend') {
  const invite = await admin.auth.admin.inviteUserByEmail(email, { redirectTo: `${siteUrl}/convite` });
  if (invite.error) fail(`convite recusado pelo Auth (${invite.error.code ?? invite.error.status}).`);
  userId = invite.data.user?.id ?? userId;
  invited = true;
  if (decision === 'resend') note = 'novo convite enviado; o link anterior deixou de valer.';
} else if (decision === 'skip_pending') {
  note =
    'convite já enviado e ainda não aceito: nada reenviado. Para gerar outro (o link anterior deixa de valer), repita com --reenviar-convite.';
} else {
  note = 'a conta já aceitou o convite: nada reenviado.';
}
if (!userId) fail('Auth não retornou o identificador da conta.');

// 2. Perfil de gestor ativo sob lock administrativo e auditoria (idempotente).
const result = await admin.rpc('admin_bootstrap_first_manager', { p_user_id: userId, p_display_name: name });
if (result.error) {
  fail(
    result.error.message === 'bootstrap_not_allowed'
      ? 'a instalação já possui gestor ativo ou já foi inicializada; use a gestão de equipe.'
      : `bootstrap recusado (${result.error.message}). A conta Auth permanece sem acesso; repita o comando para reconciliar.`,
  );
}

console.log(
  JSON.stringify(
    {
      status: result.data,
      user_id: userId,
      invite_sent: invited,
      ...(note ? { note } : {}),
      next: `${siteUrl}/convite`,
    },
    null,
    2,
  ),
);
