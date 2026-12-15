import { execSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { assertResetAllowed, readResetTarget, type ResetTarget } from './reset-guard';

export type LocalEnv = {
  apiUrl: string;
  publishableKey: string;
  serviceKey: string;
  mailpitUrl: string;
  /** Segredo legado do stack local, só para testes de expiração de token (nunca impresso). */
  jwtSecret?: string;
};

/** Lê a configuração do stack LOCAL. Recusa qualquer destino que não seja 127.0.0.1/localhost. */
export function readLocalEnv(): LocalEnv {
  const out = execSync('npx supabase status -o env', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const env = Object.fromEntries(
    out
      .split(/\r?\n/)
      .map((line) => line.match(/^([A-Z_]+)="?(.*?)"?$/))
      .filter((m): m is RegExpMatchArray => Boolean(m))
      .map((m) => [m[1], m[2]]),
  ) as Record<string, string | undefined>;
  const apiUrl = env.API_URL;
  const publishableKey = env.PUBLISHABLE_KEY ?? env.ANON_KEY;
  const serviceKey = env.SERVICE_ROLE_KEY ?? env.SECRET_KEY;
  const mailpitUrl = env.MAILPIT_URL ?? 'http://127.0.0.1:54324';
  if (!apiUrl || !publishableKey || !serviceKey) throw new Error('Stack local do Supabase indisponível.');
  const host = new URL(apiUrl).hostname;
  if (host !== '127.0.0.1' && host !== 'localhost') throw new Error('Testes só rodam contra o stack local.');
  return { apiUrl, publishableKey, serviceKey, mailpitUrl, jwtSecret: env.JWT_SECRET };
}

/**
 * Zera o banco local para os testes, só depois de a proteção confirmar que o destino é o Supabase
 * de testes (isolado), também no CI. Ver `reset-guard.ts`.
 */
export function resetLocalDatabase(
  target: ResetTarget = readResetTarget(),
  run: (command: string) => void = (command) => execSync(command, { stdio: ['ignore', 'ignore', 'inherit'] }),
) {
  assertResetAllowed(target);
  run('npx supabase db reset --local');
}

const noPersist = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };

export function adminClient(env: LocalEnv): SupabaseClient {
  return createClient(env.apiUrl, env.serviceKey, { auth: noPersist });
}

export function anonClient(env: LocalEnv): SupabaseClient {
  return createClient(env.apiUrl, env.publishableKey, { auth: noPersist });
}

/** Senha sintética aleatória por execução (mantida apenas em memória). */
export function syntheticPassword() {
  return `Tst${randomBytes(12).toString('base64url')}9a`;
}

export function syntheticEmail(prefix: string) {
  return `${prefix}.${randomUUID().slice(0, 8)}@exemplo.test`;
}

export async function createAuthUser(env: LocalEnv, email: string, password: string) {
  const { data, error } = await adminClient(env).auth.admin.createUser({ email, password, email_confirm: true });
  if (error || !data.user) throw new Error(`createUser falhou: ${error?.code ?? 'sem usuário'}`);
  return data.user.id;
}

export async function signedInClient(env: LocalEnv, email: string, password: string) {
  const client = anonClient(env);
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error || !data.session) throw new Error(`login falhou: ${error?.code ?? 'sem sessão'}`);
  return { client, session: data.session };
}

/** Cria a conta Auth e executa o bootstrap do primeiro gestor (instalação nova). */
export async function bootstrapManager(env: LocalEnv, displayName = 'Gestor Teste') {
  const email = syntheticEmail('gestor');
  const password = syntheticPassword();
  const id = await createAuthUser(env, email, password);
  const { data, error } = await adminClient(env).rpc('admin_bootstrap_first_manager', {
    p_user_id: id,
    p_display_name: displayName,
  });
  if (error || data !== 'bootstrapped') throw new Error(`bootstrap falhou: ${error?.message ?? data}`);
  return { id, email, password };
}

type MailpitMessage = { ID: string; To: { Address: string }[]; Subject: string };

/** Último e-mail recebido pelo capturador local (Mailpit) para o destinatário; retorna o primeiro link de verificação. */
export async function latestAuthLink(
  env: LocalEnv,
  to: string,
  type: 'invite' | 'recovery' = 'invite',
  timeoutMs = 15_000,
): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const list = (await (await fetch(`${env.mailpitUrl}/api/v1/messages`)).json()) as { messages: MailpitMessage[] };
    const messages = list.messages.filter((m) => m.To.some((t) => t.Address.toLowerCase() === to.toLowerCase()));
    for (const message of messages) {
      const detail = (await (await fetch(`${env.mailpitUrl}/api/v1/message/${message.ID}`)).json()) as {
        HTML?: string;
        Text?: string;
      };
      const body = `${detail.HTML ?? ''} ${detail.Text ?? ''}`.replaceAll('&amp;', '&');
      const link = body.match(/https?:\/\/[^\s"'<>]*\/auth\/v1\/verify[^\s"'<>]*/)?.[0];
      if (link?.includes(`type=${type}`)) return link;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('E-mail de autenticação não recebido no Mailpit local.');
}
