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

  // B-26 (E7): `institution-brand` dispensa a verificação de JWT no gateway (atende também o logotipo
  // público) e respondia 500 quando o PostgREST recusava a sessão. Regressão: sessão vencida ou
  // inválida recebe 401 nas operações da equipe; sessão válida funciona; o visitante vê o logotipo
  // quando o portal permite.
  describe.runIf(Boolean(env.jwtSecret))('institution-brand (B-26)', () => {
    let token = '';
    let now = 0;
    let uploadStatus = 0;
    let portalWas = '';
    let previousLogo = '';
    let objectsBefore = 0;
    let previousRow = '';
    let objectPath = '';
    const currentLogoPath = () => {
      try {
        return localSql('select coalesce(logo_path, $$$$) from app_private.institution_settings where id = 1');
      } catch {
        return '';
      }
    };
    const upload = (bearer: string) => {
      const form = new FormData();
      form.set('file', new Blob([Buffer.from(makePng(8, 8))], { type: 'image/png' }), 'logotipo.png');
      return fetch(`${env.apiUrl}/functions/v1/institution-brand`, {
        method: 'POST',
        headers: { apikey: env.publishableKey, Authorization: `Bearer ${bearer}` },
        body: form,
      });
    };
    const publicLogo = (bearer?: string) =>
      fetch(`${env.apiUrl}/functions/v1/institution-brand?audience=public`, {
        headers: { apikey: env.publishableKey, ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}) },
      });
    const expired = () => resign(token, { iat: now - 1000, exp: now - 60 });
    const bucketCount = () => localSql(`select count(*) from storage.objects where bucket_id = 'institution-brand'`);

    beforeAll(async () => {
      const signed = await signedInClient(env, managerCreds.email, managerCreds.password);
      token = signed.session.access_token;
      now = Math.floor(Date.now() / 1000);
      portalWas = localSql('select portal_enabled from app_private.institution_settings where id = 1');
      // Vínculo anterior (de outro arquivo de teste, se houver) guardado para ser restaurado: a
      // fixture só se torna dona de um caminho NOVO, e a limpeza nunca apaga um objeto anterior.
      previousLogo = localSql(`select coalesce(logo_path, '') from app_private.institution_settings where id = 1`);
      previousRow = localSql(`select row_to_json(s)::text from (select logo_path, logo_mime, logo_updated_at
                                from app_private.institution_settings where id = 1) s`);
      objectsBefore = Number(bucketCount());
      const res = await upload(token);
      uploadStatus = res.status;
      const created = currentLogoPath();
      if (created !== '' && created !== previousLogo) objectPath = created;
      expect(objectPath).not.toBe('');
      expect(Number(bucketCount())).toBe(objectsBefore + 1);
    });

    // Limpeza: desvincula e apaga o objeto em etapas independentes (uma falha não impede a outra),
    // restaura o portal e só depois confere os resultados.
    afterAll(async () => {
      try {
        // Restaura exatamente o vínculo anterior (ou nenhum) e apaga só o objeto desta fixture.
        if (previousRow) {
          localSql(`update app_private.institution_settings s set logo_path = p.logo_path, logo_mime = p.logo_mime,
                      logo_updated_at = p.logo_updated_at
                    from json_populate_record(null::app_private.institution_settings, '${previousRow.replaceAll("'", "''")}'::json) p
                    where s.id = 1`);
        }
        const removed = objectPath
          ? await adminClient(env).storage.from('institution-brand').remove([objectPath])
          : { data: [], error: null };
        expect(removed.error).toBeNull();
        if (objectPath) expect(removed.data).toHaveLength(1);
        expect(currentLogoPath()).toBe(previousLogo);
      } finally {
        if (portalWas) {
          localSql(`update app_private.institution_settings set portal_enabled = ${portalWas === 't'} where id = 1`);
        }
      }
    });

    it('sessão válida: envia e lê o logotipo da equipe', async () => {
      expect(uploadStatus).toBe(200);
      expect(await brandStaff(token)).toBe(200);
      expect(await brandStaff(resign(token, { iat: now - 60, exp: now + 600 }))).toBe(200);
    });

    it('token vencido ou inválido recebe 401 na leitura da equipe', async () => {
      const headers = { apikey: env.publishableKey, Authorization: `Bearer ${expired()}` };
      const res = await fetch(`${env.apiUrl}/functions/v1/institution-brand?audience=staff`, { headers });
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: 'not_authenticated' });
      expect(await brandStaff('abc.def.ghi')).toBe(401);
      // Assinatura de outra chave: recusada pelo PostgREST como inválida (PGRST301).
      const [head, body] = token.split('.');
      expect(await brandStaff(`${head}.${body}.assinatura-invalida`)).toBe(401);
    });

    it('token vencido ou inválido recebe 401 no envio, e o logotipo não muda', async () => {
      for (const bearer of [expired(), 'abc.def.ghi']) {
        const res = await upload(bearer);
        expect(res.status).toBe(401);
        expect(await res.json()).toEqual({ error: 'not_authenticated' });
      }
      expect(currentLogoPath()).toBe(objectPath);
      expect(Number(bucketCount())).toBe(objectsBefore + 1); // nenhum objeto novo ficou no bucket
    });

    it('sessão recusada no registro, depois do envio do arquivo: 401 e o objeto novo é removido', async () => {
      // A recusa da sessão só no registro (token vencido entre a verificação e o registro) não é
      // reproduzível de forma determinística pelo gateway. Um gatilho temporário, só no isolado e só
      // durante este teste, faz o PostgREST responder ao `institution_logo_set` exatamente como na
      // sessão vencida (PGRST303, 401), depois de a verificação e o envio ao Storage terem passado.
      let res: Response;
      try {
        // Instalação atômica: função, permissão e gatilho entram juntos ou nada entra.
        localSql(`begin;
                  create function app_private.e7_b26_reject_session() returns trigger language plpgsql as $f$
                  begin
                    raise sqlstate 'PGRST' using message = '{"code":"PGRST303","message":"JWT expired"}',
                      detail = '{"status":401,"headers":{}}';
                  end $f$;
                  grant execute on function app_private.e7_b26_reject_session() to app_api_owner;
                  create trigger e7_b26_reject_session before update of logo_path on app_private.institution_settings
                    for each row when (new.logo_path is distinct from old.logo_path)
                    execute function app_private.e7_b26_reject_session();
                  commit;`);
        res = await upload(token);
      } finally {
        localSql(`drop trigger if exists e7_b26_reject_session on app_private.institution_settings;
                  drop function if exists app_private.e7_b26_reject_session();`);
        expect(
          localSql(`select (select count(*) from pg_trigger where tgname = 'e7_b26_reject_session')
                         + (select count(*) from pg_proc where proname = 'e7_b26_reject_session')`),
        ).toBe('0');
      }
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: 'not_authenticated' });
      expect(currentLogoPath()).toBe(objectPath);
      expect(Number(bucketCount())).toBe(objectsBefore + 1); // o arquivo enviado nesta chamada foi removido
    });

    it('visitante vê o logotipo só quando o portal permite, mesmo com sessão vencida no navegador', async () => {
      localSql('update app_private.institution_settings set portal_enabled = false where id = 1');
      expect((await publicLogo()).status).toBe(404);
      expect((await publicLogo(expired())).status).toBe(404);
      localSql('update app_private.institution_settings set portal_enabled = true where id = 1');
      const visitor = await publicLogo();
      expect(visitor.status).toBe(200);
      expect(visitor.headers.get('content-type')).toBe('image/png');
      expect((await publicLogo(expired())).status).toBe(200);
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
