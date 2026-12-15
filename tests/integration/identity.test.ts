// T01/T10 (superfície da E1): chamadas reais a REST, GraphQL, RPC, Auth e Edge Function
// com o token de cada papel. Invariantes internos do banco ficam no pgTAP (sem duplicação).
import type { SupabaseClient } from '@supabase/supabase-js';
import { beforeAll, describe, expect, inject, it } from 'vitest';
import { localSql } from '../support/local-sql';
import {
  adminClient,
  anonClient,
  createAuthUser,
  latestAuthLink,
  signedInClient,
  syntheticEmail,
  syntheticPassword,
} from '../support/local-supabase';

const env = inject('localEnv');
const managerCreds = inject('manager');

type Member = { id: string; role: string; active: boolean; version: number; invite_pending: boolean; email: string };

let manager: SupabaseClient;
let managerToken: string;

async function teamList(client: SupabaseClient): Promise<Member[]> {
  const { data, error } = await client.rpc('team_list');
  if (error) throw error;
  return data as Member[];
}

async function member(id: string) {
  const found = (await teamList(manager)).find((m) => m.id === id);
  if (!found) throw new Error('membro não encontrado');
  return found;
}

async function callTeamAdmin(token: string | null, body: unknown) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', apikey: env.publishableKey };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${env.apiUrl}/functions/v1/team-admin`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: res.status, json };
}

/** Cria conta Auth sintética e a vincula à equipe pelo gestor. */
async function newMember(role: 'manager' | 'volunteer') {
  const email = syntheticEmail(role);
  const password = syntheticPassword();
  const id = await createAuthUser(env, email, password);
  const { error } = await manager.rpc('team_register_member', {
    p_user_id: id,
    p_display_name: role === 'manager' ? 'Gestor Extra' : 'Voluntário Teste',
    p_role: role,
  });
  if (error) throw error;
  return { id, email, password };
}

beforeAll(async () => {
  const signed = await signedInClient(env, managerCreds.email, managerCreds.password);
  manager = signed.client;
  managerToken = signed.session.access_token;
});

describe('superfície anônima', () => {
  it('tabelas privadas não são expostas pela REST', async () => {
    const res = await fetch(`${env.apiUrl}/rest/v1/profiles?select=*`, { headers: { apikey: env.publishableKey } });
    expect(res.status).not.toBe(200);
    const priv = await fetch(`${env.apiUrl}/rest/v1/profiles?select=*`, {
      headers: { apikey: env.publishableKey, 'Accept-Profile': 'app_private' },
    });
    expect(priv.status).not.toBe(200);
  });

  it('escrita direta é recusada', async () => {
    const res = await fetch(`${env.apiUrl}/rest/v1/profiles`, {
      method: 'POST',
      headers: { apikey: env.publishableKey, 'Content-Type': 'application/json', 'Content-Profile': 'app_private' },
      body: JSON.stringify({ id: crypto.randomUUID(), display_name: 'x', role: 'manager', active: true }),
    });
    expect(res.status).toBeGreaterThanOrEqual(400);
  });

  it('GraphQL não retorna dados', async () => {
    const res = await fetch(`${env.apiUrl}/graphql/v1`, {
      method: 'POST',
      headers: { apikey: env.publishableKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: '{ __schema { queryType { name } } }' }),
    });
    const body = (await res.json().catch(() => null)) as { data?: unknown } | null;
    expect(res.ok && body?.data).toBeFalsy();
  });

  it('RPCs autenticadas e administrativas são negadas ao anônimo', async () => {
    const anon = anonClient(env);
    expect((await anon.rpc('get_my_profile')).error).not.toBeNull();
    expect((await anon.rpc('team_list')).error).not.toBeNull();
    expect((await anon.rpc('admin_bootstrap_status')).error).not.toBeNull();
  });

  it('cadastro público de conta está desativado', async () => {
    const { error } = await anonClient(env).auth.signUp({
      email: syntheticEmail('signup'),
      password: syntheticPassword(),
    });
    expect(error).not.toBeNull();
  });

  it('função team-admin exige sessão de gestor', async () => {
    const res = await callTeamAdmin(null, {
      action: 'invite',
      email: 'a@exemplo.test',
      display_name: 'A',
      role: 'volunteer',
    });
    expect(res.status).toBe(401);
  });
});

describe('voluntário com token real', () => {
  let volunteer: SupabaseClient;
  let volunteerToken: string;
  let volunteerId: string;

  beforeAll(async () => {
    const creds = await newMember('volunteer');
    volunteerId = creds.id;
    const signed = await signedInClient(env, creds.email, creds.password);
    volunteer = signed.client;
    volunteerToken = signed.session.access_token;
  });

  it('obtém apenas o próprio perfil', async () => {
    const { data, error } = await volunteer.rpc('get_my_profile');
    expect(error).toBeNull();
    expect(data).toEqual([{ id: volunteerId, display_name: 'Voluntário Teste', role: 'volunteer' }]);
  });

  it('não lista equipe, não se promove e não usa RPC administrativa', async () => {
    expect((await volunteer.rpc('team_list')).error?.message).toBe('not_authorized');
    const promote = await volunteer.rpc('team_update_member', {
      p_user_id: volunteerId,
      p_display_name: 'Voluntário Teste',
      p_role: 'manager',
      p_expected_version: 1,
    });
    expect(promote.error?.message).toBe('not_authorized');
    const bootstrap = await volunteer.rpc('admin_bootstrap_first_manager', {
      p_user_id: volunteerId,
      p_display_name: 'x',
    });
    expect(bootstrap.error).not.toBeNull();
    expect((await member(volunteerId)).role).toBe('volunteer');
  });

  it('não convida nem desativa pela função administrativa', async () => {
    const invite = await callTeamAdmin(volunteerToken, {
      action: 'invite',
      email: syntheticEmail('x'),
      display_name: 'X',
      role: 'manager',
    });
    expect(invite.status).toBe(403);
    const deactivate = await volunteer.rpc('team_set_active', {
      p_user_id: managerCreds.id,
      p_active: false,
      p_expected_version: 1,
    });
    expect(deactivate.error?.message).toBe('not_authorized');
  });
});

describe('desativação com sessão aberta', () => {
  const setActive = (id: string, active: boolean, version: number, reason?: string) =>
    manager.rpc('team_set_active', {
      p_user_id: id,
      p_active: active,
      p_expected_version: version,
      p_reason: reason,
    });

  it('bloqueia RPC com JWT ainda válido, impede renovação e novo login; reativação restaura', async () => {
    const creds = await newMember('volunteer');
    const { client: volunteer } = await signedInClient(env, creds.email, creds.password);
    expect((await volunteer.rpc('get_my_profile')).error).toBeNull();

    const before = await member(creds.id);
    const off = await setActive(creds.id, false, before.version, 'teste automatizado');
    expect(off.error).toBeNull();

    expect((await volunteer.rpc('get_my_profile')).error?.message).toBe('not_authorized');
    expect((await volunteer.auth.refreshSession()).error).not.toBeNull();
    expect(
      (await anonClient(env).auth.signInWithPassword({ email: creds.email, password: creds.password })).error,
    ).not.toBeNull();

    // Reenvio idempotente da mesma desativação.
    const retry = await setActive(creds.id, false, before.version);
    expect(retry.error).toBeNull();
    expect(retry.data).toBe(off.data);

    const on = await setActive(creds.id, true, (await member(creds.id)).version);
    expect(on.error).toBeNull();
    const again = await signedInClient(env, creds.email, creds.password);
    expect((await again.client.rpc('get_my_profile')).error).toBeNull();
  });

  it('motivo fica só no histórico; a auditoria o referencia e a lista do gestor o mostra (B-13)', async () => {
    const creds = await newMember('volunteer');
    const off = await setActive(creds.id, false, (await member(creds.id)).version, 'Motivo fictício B-13');
    expect(off.error).toBeNull();
    const { data, error } = await manager.rpc('audit_list', { p_entity_id: creds.id, p_entity_type: 'profile' });
    expect(error).toBeNull();
    const row = (data as Array<{ action: string; reason: string | null; changes: Record<string, unknown> }>).find(
      (r) => r.action === 'team.member_deactivated',
    )!;
    expect(row.reason).toBe('Motivo fictício B-13');
    expect(row.changes).toEqual({ active: false, history_id: expect.any(String) });
    // Gravado só no histórico: a auditoria não guarda cópia do motivo.
    const stored = localSql(
      `select coalesce(reason, '<nulo>') from app_private.audit_events where entity_id = '${creds.id}' and action = 'team.member_deactivated';`,
    );
    expect(stored).toBe('<nulo>');
    // O histórico não é acessível pela API, nem pelo próprio membro, nem por outro papel.
    expect((await manager.from('profile_status_history').select('*')).error).not.toBeNull();
    expect(
      (
        await manager
          .schema('app_private' as never)
          .from('profile_status_history')
          .select('*')
      ).error,
    ).not.toBeNull();
  });

  it('após reativação, sessões anteriores à desativação continuam revogadas', async () => {
    const creds = await newMember('volunteer');
    const { client: oldDevice } = await signedInClient(env, creds.email, creds.password);
    const off = await setActive(creds.id, false, (await member(creds.id)).version);
    expect(off.error).toBeNull();
    const on = await setActive(creds.id, true, (await member(creds.id)).version);
    expect(on.error).toBeNull();

    // JWT antigo ainda não expirado também é recusado nas RPCs, não só na renovação.
    expect((await oldDevice.rpc('get_my_profile')).error?.message).toBe('not_authorized');
    expect((await oldDevice.auth.refreshSession()).error).not.toBeNull();
    const fresh = await signedInClient(env, creds.email, creds.password);
    expect((await fresh.client.auth.refreshSession()).error).toBeNull();
    expect((await fresh.client.rpc('get_my_profile')).error).toBeNull();
  });

  it('versão desatualizada é recusada sem efeito', async () => {
    const creds = await newMember('volunteer');
    const res = await setActive(creds.id, false, 999);
    expect(res.error?.message).toBe('version_conflict');
    expect((await member(creds.id)).active).toBe(true);
  });

  it('conta Auth sem perfil não obtém sessão', async () => {
    const email = syntheticEmail('semperfil');
    const password = syntheticPassword();
    await createAuthUser(env, email, password);
    expect((await anonClient(env).auth.signInWithPassword({ email, password })).error).not.toBeNull();
  });

  it('a função administrativa não aceita mais ativação/desativação', async () => {
    const res = await callTeamAdmin(managerToken, {
      action: 'set_active',
      user_id: managerCreds.id,
      active: false,
      expected_version: 1,
    });
    expect(res.status).toBe(400);
  });
});

describe('convite pela função administrativa', () => {
  it('cria conta sem senha compartilhada, registra perfil e envia e-mail de convite', async () => {
    const email = syntheticEmail('convidado');
    const res = await callTeamAdmin(managerToken, {
      action: 'invite',
      email,
      display_name: 'Convidado',
      role: 'volunteer',
    });
    expect(res.status).toBe(200);
    const created = (await teamList(manager)).find((m) => m.email === email);
    expect(created).toMatchObject({ role: 'volunteer', active: true, invite_pending: true });
    expect(await latestAuthLink(env, email)).toContain('type=invite');

    const dup = await callTeamAdmin(managerToken, {
      action: 'invite',
      email,
      display_name: 'Convidado',
      role: 'volunteer',
    });
    expect(dup.status).toBe(409);
    expect(dup.json.error).toBe('already_member');
  });

  it('reconcilia conta Auth existente sem perfil', async () => {
    const email = syntheticEmail('orfao');
    await createAuthUser(env, email, syntheticPassword());
    const res = await callTeamAdmin(managerToken, {
      action: 'invite',
      email,
      display_name: 'Órfão',
      role: 'volunteer',
    });
    expect(res.status).toBe(200);
    expect(res.json.reconciled).toBe(true);
  });

  it('gestor convidado e ainda pendente não substitui o último gestor', async () => {
    const email = syntheticEmail('gestorpendente');
    const res = await callTeamAdmin(managerToken, {
      action: 'invite',
      email,
      display_name: 'Gestor Pendente',
      role: 'manager',
    });
    expect(res.status).toBe(200);
    const self = await member(managerCreds.id);
    const off = await manager.rpc('team_set_active', {
      p_user_id: managerCreds.id,
      p_active: false,
      p_expected_version: self.version,
    });
    expect(off.error?.message).toBe('last_active_manager');
    const demote = await manager.rpc('team_update_member', {
      p_user_id: managerCreds.id,
      p_display_name: 'Outro Nome',
      p_role: 'volunteer',
      p_expected_version: self.version,
    });
    expect(demote.error?.message).toBe('last_active_manager');
    expect(await member(managerCreds.id)).toMatchObject({ active: true, role: 'manager', version: self.version });
  });

  it('rejeita entrada inválida', async () => {
    const res = await callTeamAdmin(managerToken, {
      action: 'invite',
      email: 'invalido',
      display_name: '',
      role: 'admin',
    });
    expect(res.status).toBe(400);
  });
});

describe('Realtime', () => {
  it('não permite inscrição em canais', async () => {
    const { client } = await signedInClient(env, managerCreds.email, managerCreds.password);
    const status = await new Promise<string>((resolve) => {
      const timer = setTimeout(() => resolve('TIMED_OUT'), 6_000);
      client.channel('e1-check').subscribe((s) => {
        if (s !== 'SUBSCRIBED' && s !== 'CHANNEL_ERROR' && s !== 'TIMED_OUT' && s !== 'CLOSED') return;
        clearTimeout(timer);
        resolve(s);
      });
    });
    expect(status).not.toBe('SUBSCRIBED');
    await client.removeAllChannels();
  });
});

// Mantido por último: altera o conjunto de gestores ativos.
describe('concorrência do último gestor', () => {
  it('duas desativações cruzadas simultâneas preservam ao menos um gestor ativo', async () => {
    const extra = await newMember('manager');
    const { client: other } = await signedInClient(env, extra.email, extra.password);
    const a = await member(managerCreds.id);
    const b = await member(extra.id);

    const [r1, r2] = await Promise.all([
      manager.rpc('team_set_active', { p_user_id: extra.id, p_active: false, p_expected_version: b.version }),
      other.rpc('team_set_active', { p_user_id: managerCreds.id, p_active: false, p_expected_version: a.version }),
    ]);
    const successes = [r1, r2].filter((r) => r.error === null).length;
    expect(successes).toBe(1);

    const { data: status } = await adminClient(env).rpc('admin_bootstrap_status');
    expect(status).toBe('closed');
    const survivor = r1.error === null ? manager : other;
    const active = (await teamList(survivor)).filter((m) => m.role === 'manager' && m.active);
    expect(active.length).toBeGreaterThanOrEqual(1);

    // Restaura o gestor principal para as demais suítes (novas sessões; as antigas ficam cortadas).
    if (r2.error === null) {
      const current = (await teamList(other)).find((m) => m.id === managerCreds.id)!;
      const back = await other.rpc('team_set_active', {
        p_user_id: managerCreds.id,
        p_active: true,
        p_expected_version: current.version,
      });
      expect(back.error).toBeNull();
    }
  });
});
