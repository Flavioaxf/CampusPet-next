// Função administrativa restrita da equipe (docs/05 §3).
// - Autoriza o chamador pelo perfil ativo de gestor no banco (RPC com o JWT do próprio chamador).
// - Usa a chave service_role SOMENTE no servidor, para a Admin API do Auth.
// - Operações Auth e PostgreSQL não são uma transação única: a conta Auth criada pelo convite
//   não obtém token sem perfil ativo (hook auth_access_token_hook), e repetir o convite reconcilia.
// - Ativação/desativação NÃO passa por aqui: é a RPC team_set_active, e o hook de emissão de token
//   aplica o estado do banco a novos logins e renovações, sem sincronização separada com o Auth.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0';

const MAX_BODY_BYTES = 4096;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const allowedOrigins = (Deno.env.get('TEAM_ADMIN_ALLOWED_ORIGINS') ?? 'http://127.0.0.1:5173,http://localhost:5173')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);
const siteUrl = Deno.env.get('TEAM_ADMIN_SITE_URL') ?? 'http://127.0.0.1:5173';

function corsHeaders(origin: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    'Cache-Control': 'no-store',
    'Content-Type': 'application/json; charset=utf-8',
    Vary: 'Origin',
  };
  if (origin && allowedOrigins.includes(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Headers'] = 'authorization, x-client-info, apikey, content-type';
    headers['Access-Control-Allow-Methods'] = 'POST, OPTIONS';
  }
  return headers;
}

function reply(origin: string | null, status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders(origin) });
}

const STATUS_BY_SQLSTATE: Record<string, number> = {
  '42501': 403,
  '22023': 400,
  PT404: 404,
  PT409: 409,
};

function rpcFailure(origin: string | null, error: { code?: string; message?: string }) {
  const status = STATUS_BY_SQLSTATE[error.code ?? ''] ?? 500;
  const code = status === 500 ? 'unexpected' : (error.message ?? 'unexpected');
  if (status === 500) console.error('team-admin rpc failure', error.code);
  return reply(origin, status, { error: code });
}

type InviteBody = { action: 'invite'; email: string; display_name: string; role: 'manager' | 'volunteer' };
function parseBody(raw: unknown): InviteBody | null {
  if (!raw || typeof raw !== 'object') return null;
  const b = raw as Record<string, unknown>;
  if (b.action === 'invite') {
    const email = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
    const name = typeof b.display_name === 'string' ? b.display_name.trim() : '';
    if (!EMAIL_RE.test(email) || email.length > 254) return null;
    if (name.length < 1 || name.length > 120) return null;
    if (b.role !== 'manager' && b.role !== 'volunteer') return null;
    return { action: 'invite', email, display_name: name, role: b.role };
  }
  return null;
}

async function handleInvite(
  origin: string | null,
  body: InviteBody,
  userClient: SupabaseClient,
  adminClient: SupabaseClient,
) {
  let userId: string | null = null;
  let reconciled = false;

  const invite = await adminClient.auth.admin.inviteUserByEmail(body.email, {
    redirectTo: `${siteUrl}/convite`,
  });
  if (invite.error) {
    if (invite.error.code !== 'email_exists') {
      console.error('team-admin invite failure', invite.error.code ?? invite.error.status);
      return reply(origin, 502, { error: 'invite_failed' });
    }
    // Conta Auth já existe (ex.: convite anterior sem perfil): reconciliar.
    const found = await adminClient.rpc('admin_find_user_by_email', { p_email: body.email });
    if (found.error || !found.data) return reply(origin, 502, { error: 'invite_failed' });
    userId = found.data as string;
    reconciled = true;
  } else {
    userId = invite.data.user?.id ?? null;
  }
  if (!userId) return reply(origin, 502, { error: 'invite_failed' });

  const registered = await userClient.rpc('team_register_member', {
    p_user_id: userId,
    p_display_name: body.display_name,
    p_role: body.role,
  });
  if (registered.error) {
    if (registered.error.message === 'already_member') return reply(origin, 409, { error: 'already_member' });
    if (registered.error.code === '42501') return rpcFailure(origin, registered.error);
    console.error('team-admin register failure', registered.error.code);
    return reply(origin, 502, { error: 'profile_not_registered' });
  }
  return reply(origin, 200, { user_id: userId, reconciled });
}

Deno.serve(async (req) => {
  const origin = req.headers.get('Origin');

  if (req.method === 'OPTIONS') {
    return new Response(null, {
      status: origin && allowedOrigins.includes(origin) ? 204 : 403,
      headers: corsHeaders(origin),
    });
  }
  if (req.method !== 'POST') return reply(origin, 405, { error: 'invalid_request' });
  if (origin && !allowedOrigins.includes(origin)) return reply(origin, 403, { error: 'not_authorized' });

  const authorization = req.headers.get('Authorization') ?? '';
  if (!authorization.startsWith('Bearer ')) return reply(origin, 401, { error: 'not_authenticated' });

  const url = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? Deno.env.get('SUPABASE_PUBLISHABLE_KEY');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_SECRET_KEY');
  if (!url || !anonKey || !serviceKey) {
    console.error('team-admin missing configuration');
    return reply(origin, 500, { error: 'unexpected' });
  }

  const authOptions = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };
  const userClient = createClient(url, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: authOptions,
  });

  // Autorização atual: perfil ativo de gestor no banco, nunca metadados do token.
  const me = await userClient.rpc('get_my_profile');
  const profile = Array.isArray(me.data) ? me.data[0] : null;
  if (me.error || !profile || profile.role !== 'manager') {
    return reply(origin, 403, { error: 'not_authorized' });
  }

  const raw = await req.text();
  if (raw.length > MAX_BODY_BYTES) return reply(origin, 413, { error: 'invalid_request' });
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return reply(origin, 400, { error: 'invalid_request' });
  }
  const body = parseBody(parsed);
  if (!body) return reply(origin, 400, { error: 'invalid_request' });

  const adminClient = createClient(url, serviceKey, { auth: authOptions });
  return handleInvite(origin, body, userClient, adminClient);
});
