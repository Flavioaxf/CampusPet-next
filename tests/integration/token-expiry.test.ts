// T01 (07 §5): expiração natural do token de acesso, sem desativação da conta. Os tokens de sessão
// do stack local são assinados com chave assimétrica (ES256), cuja chave privada não está
// disponível; por isso o teste da bateria reassina as MESMAS declarações do token real com o
// segredo legado do stack (HS256), mudando só a validade, e usa uma cópia ainda válida como controle:
// se o controle passa e a cópia vencida é recusada, a recusa vem da validade, não da assinatura.
// O teste lento (RUN_SLOW_TOKEN_EXPIRY=1) espera o próprio token real vencer (jwt_expiry do stack).
import { createHmac } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { makePng } from '../support/images';
import { localSql } from '../support/local-sql';
import { adminClient, anonClient, signedInClient } from '../support/local-supabase';

const env = inject('localEnv');
const managerCreds = inject('manager');

const b64 = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

function resign(token: string, changes: Record<string, number>) {
  const claims = JSON.parse(Buffer.from(token.split('.')[1]!, 'base64url').toString()) as Record<string, unknown>;
  const head = b64({ alg: 'HS256', typ: 'JWT' });
  const body = b64({ ...claims, ...changes });
  const signature = createHmac('sha256', env.jwtSecret!).update(`${head}.${body}`).digest('base64url');
  return `${head}.${body}.${signature}`;
}

const expOf = (token: string) =>
  (JSON.parse(Buffer.from(token.split('.')[1]!, 'base64url').toString()) as { exp: number }).exp;

const NO_PHOTO = '00000000-0000-4000-8000-000000000000';

/**
 * Mesmas superfícies que o app usa com o token do usuário: RPC (REST), Storage e uma Edge Function
 * com verificação de JWT no gateway (`animal-photos`; foto inexistente, 404 quando a sessão vale).
 */
async function probe(token: string) {
  const headers = { apikey: env.publishableKey, Authorization: `Bearer ${token}` };
  const rpc = await fetch(`${env.apiUrl}/rest/v1/rpc/get_my_profile`, { method: 'POST', headers });
  const storage = await fetch(`${env.apiUrl}/storage/v1/bucket`, { headers });
  const fn = await fetch(`${env.apiUrl}/functions/v1/animal-photos?photo_id=${NO_PHOTO}`, { headers });
  return { rpc: rpc.status, storage: storage.status, fn: fn.status };
}

async function brandStaff(token: string) {
  const headers = { apikey: env.publishableKey, Authorization: `Bearer ${token}` };
  return (await fetch(`${env.apiUrl}/functions/v1/institution-brand?audience=staff`, { headers })).status;
}

describe('expiração natural do token de acesso (T01)', () => {
  it.runIf(Boolean(env.jwtSecret))(
    'token vencido é recusado na RPC, no Storage e na função; a mesma sessão renova e volta a funcionar',
    async () => {
      const { client, session } = await signedInClient(env, managerCreds.email, managerCreds.password);
      const now = Math.floor(Date.now() / 1000);

      // Controle: mesmas declarações, ainda válidas, aceitas em todas as superfícies.
      const valid = await probe(resign(session.access_token, { iat: now - 60, exp: now + 600 }));
      expect(valid.rpc).toBe(200);
      expect(valid.storage).toBe(200);
      expect(valid.fn).toBe(404); // foto inexistente: a sessão foi aceita.

      // Vencido há 1 minuto: recusado.
      const expired = await probe(resign(session.access_token, { iat: now - 1000, exp: now - 60 }));
      expect(expired.rpc).toBe(401);
      expect(expired.storage).not.toBe(200);
      expect(expired.fn).toBe(401);

      // Renovação pela própria sessão (conta ativa): novo token aceito.
      const refreshed = await client.auth.refreshSession();
      expect(refreshed.error).toBeNull();
      const fresh = refreshed.data.session!.access_token;
      expect(expOf(fresh)).toBeGreaterThan(now);
      expect((await probe(fresh)).rpc).toBe(200);
    },
  );

  // Falha de produto registrada (E7, docs/17 T01), sem correção nesta rodada: `institution-brand`
  // dispensa a verificação de JWT no gateway (atende também o logotipo público) e não mapeia a
  // recusa do PostgREST (PGRST303) — responde 500 em vez de 401. O acesso continua negado.
  describe.runIf(Boolean(env.jwtSecret))('institution-brand (logotipo da equipe)', () => {
    let token = '';
    let now = 0;
    let client: Awaited<ReturnType<typeof signedInClient>>['client'] | null = null;
    let objectPath = '';
    const currentLogoPath = () => {
      try {
        return localSql('select coalesce(logo_path, $$$$) from app_private.institution_settings where id = 1');
      } catch {
        return '';
      }
    };

    beforeAll(async () => {
      const signed = await signedInClient(env, managerCreds.email, managerCreds.password);
      client = signed.client;
      token = signed.session.access_token;
      now = Math.floor(Date.now() / 1000);
      const form = new FormData();
      form.set('file', new Blob([Buffer.from(makePng(8, 8))], { type: 'image/png' }), 'logotipo.png');
      const res = await fetch(`${env.apiUrl}/functions/v1/institution-brand`, {
        method: 'POST',
        headers: { apikey: env.publishableKey, Authorization: `Bearer ${token}` },
        body: form,
      });
      objectPath = currentLogoPath();
      expect(res.status).toBe(200);
      expect(objectPath).not.toBe('');
    });

    // Limpeza registrada antes do envio: desvincula e apaga o objeto em etapas independentes
    // (uma falha não impede a outra) e só depois confere os dois resultados.
    afterAll(async () => {
      const path = objectPath || currentLogoPath();
      const unlink = client ? await client.rpc('institution_logo_remove') : { error: null };
      const removed = path
        ? await adminClient(env).storage.from('institution-brand').remove([path])
        : { data: [], error: null };
      expect(unlink.error).toBeNull();
      expect(removed.error).toBeNull();
      if (path) expect(removed.data).toHaveLength(1);
    });

    it('controle: com token válido a rota devolve o logotipo', async () => {
      expect(await brandStaff(resign(token, { iat: now - 60, exp: now + 600 }))).toBe(200);
    });

    it('falha conhecida: com token vencido a rota recusa, mas com 500 (não 401)', async () => {
      expect(await brandStaff(resign(token, { iat: now - 1000, exp: now - 60 }))).toBe(500);
    });

    // Requisito: 401. `it.fails` passa enquanto a falha existir e avisa quando ela for corrigida.
    it.fails('requisito: com token vencido a rota responde 401', async () => {
      expect(await brandStaff(resign(token, { iat: now - 1000, exp: now - 60 }))).toBe(401);
    });
  });

  it.runIf(process.env.RUN_SLOW_TOKEN_EXPIRY === '1')(
    'lento: o próprio token real vence pelo prazo do stack e é recusado; a renovação funciona',
    async () => {
      const client = anonClient(env);
      const { data, error } = await client.auth.signInWithPassword({
        email: managerCreds.email,
        password: managerCreds.password,
      });
      expect(error).toBeNull();
      const token = data.session!.access_token;
      expect((await probe(token)).rpc).toBe(200);
      // O PostgREST tolera ~30 s de diferença de relógio depois de `exp` (observado na E7: 5 s depois,
      // o token ainda era aceito); por isso a espera passa de 30 s além do vencimento.
      const waitMs = (expOf(token) + 45) * 1000 - Date.now();
      await new Promise((resolve) => setTimeout(resolve, waitMs));
      const after = await probe(token);
      expect(after.rpc).toBe(401);
      expect(after.fn).toBe(401);
      const refreshed = await client.auth.refreshSession();
      expect(refreshed.error).toBeNull();
      expect((await probe(refreshed.data.session!.access_token)).rpc).toBe(200);
    },
    20 * 60 * 1000,
  );
});
