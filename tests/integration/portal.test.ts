// E5 (RF-06/07/16/17/18; RN-07/08/17/18; T04, T05, T09, T10 parcial): portal e personalização com
// token real de cada papel e chamadas HTTP às Edge Functions públicas — configuração, logotipo,
// vitrine, URLs assinadas de 300 s, formulário com honeypot, rate limit persistente e idempotência
// de 24 h, transparência agregada. Invariantes internos ficam em supabase/tests/database/05_portal.test.sql.
import type { SupabaseClient } from '@supabase/supabase-js';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { inject } from 'vitest';
import { makeJpeg, makePng } from '../support/images';
import { localSql, localSqlAsync } from '../support/local-sql';
import {
  anonClient,
  createAuthUser,
  signedInClient,
  syntheticEmail,
  syntheticPassword,
} from '../support/local-supabase';

const env = inject('localEnv');
const managerCreds = inject('manager');
const FN = `${env.apiUrl}/functions/v1`;

let manager: SupabaseClient;
let managerToken: string;
let volunteer: SupabaseClient;
let volunteerToken: string;
const anon = anonClient(env);
const key = () => crypto.randomUUID();
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Fortaleza' }).format(new Date());

const BASE = {
  name: 'Instituição Fictícia E5',
  description: 'Texto institucional fictício.',
  primary_color: '#185a42',
  secondary_color: '#134734',
  general_contacts: { email: 'contato@exemplo.test' },
  whatsapp_number: '5584999990000',
  social_links: [{ label: 'Site', url: 'https://exemplo.test' }],
  donation_info: 'Doações pelo e-mail institucional.',
  timezone: 'America/Fortaleza',
  portal_enabled: false,
  institution_enabled: false,
  donations_enabled: false,
  showcase_enabled: false,
  form_enabled: false,
  whatsapp_enabled: false,
  transparency_enabled: false,
  public_indicators_enabled: false,
};
type Settings = typeof BASE;

async function setSettings(patch: Partial<Settings>) {
  const current = await manager.rpc('institution_settings_get');
  if (current.error) throw current.error;
  const version = (current.data as Array<{ version: number }>)[0]!.version;
  const { error } = await manager.rpc('institution_settings_update', {
    p_expected_version: version,
    p_settings: { ...BASE, ...patch },
  });
  if (error) throw error;
}

const OPEN: Partial<Settings> = {
  portal_enabled: true,
  institution_enabled: true,
  showcase_enabled: true,
  form_enabled: true,
};

async function uploadPhoto(animalId: string) {
  const form = new FormData();
  form.set('animal_id', animalId);
  form.set('file', new Blob([Buffer.from(makePng(8, 6))], { type: 'image/png' }), 'foto.png');
  const res = await fetch(`${FN}/animal-photos`, {
    method: 'POST',
    headers: { apikey: env.publishableKey, Authorization: `Bearer ${managerToken}` },
    body: form,
  });
  return ((await res.json()) as { photo_id: string }).photo_id;
}

/** Animal publicado e elegível; devolve o id interno e o identificador público. */
async function publishedAnimal(name: string, species = 'dog') {
  const created = await manager.rpc('animal_create', { p_name: name, p_species: species });
  if (created.error) throw created.error;
  const id = created.data as string;
  const photo = await uploadPhoto(id);
  const { error } = await manager.rpc('publication_set', {
    p_animal_id: id,
    p_payload: {
      adoption_available: true,
      published: true,
      public_name: `${name} (público)`,
      species,
      sex: 'female',
      age_group: 'young',
      coat: null,
      description: 'Descrição pública aprovada.',
      photo_ids: [photo],
    },
    p_expected_version: 1,
    p_request_key: key(),
  });
  if (error) throw error;
  const pub = await manager.rpc('publication_get', { p_animal_id: id });
  return { id, publicationId: (pub.data as Array<{ publication_id: string }>)[0]!.publication_id };
}

async function interest(body: Record<string, unknown>, headers: Record<string, string> = {}) {
  const res = await fetch(`${FN}/portal-interest`, {
    method: 'POST',
    headers: { apikey: env.publishableKey, 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

const interestBody = (publicationId: string, extra: Record<string, unknown> = {}) => ({
  publication_id: publicationId,
  request_key: key(),
  contact_name: 'Pessoa Interessada Fictícia',
  email: 'interessada@exemplo.test',
  phone: null,
  message: 'Tenho quintal.',
  notice_version: '2026-12-v1',
  website: '',
  ...extra,
});

async function requestsFor(animalId: string) {
  const { data, error } = await manager.rpc('adoption_request_list', { p_animal_id: animalId });
  if (error) throw error;
  return data as Array<{ id: string; contact_name: string }>;
}

async function photos(ids: string[], all = false) {
  const res = await fetch(`${FN}/portal-photos`, {
    method: 'POST',
    headers: { apikey: env.publishableKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ publication_ids: ids, all }),
  });
  return {
    status: res.status,
    cache: res.headers.get('cache-control'),
    body: (await res.json()) as { photos: Record<string, Array<{ url: string; expires_at: string }>> },
  };
}

function setOriginLimit(maxHits: number) {
  localSql(`update app_private.public_rate_limit_rules set max_hits = ${maxHits} where scope = 'origin';
            delete from app_private.public_rate_limits;`);
}

/** Cotas das fotos e do logotipo (B-19), por endereço; zera as contagens. */
function setAssetLimits(limits: { photos: number; logo: number }) {
  localSql(`update app_private.public_rate_limit_rules set max_hits = ${limits.photos} where scope = 'photos_origin';
            update app_private.public_rate_limit_rules set max_hits = ${limits.logo} where scope = 'logo_origin';
            delete from app_private.public_rate_limits;`);
}

beforeAll(async () => {
  const m = await signedInClient(env, managerCreds.email, managerCreds.password);
  manager = m.client;
  managerToken = m.session.access_token;
  const email = syntheticEmail('vol.e5');
  const password = syntheticPassword();
  const id = await createAuthUser(env, email, password);
  const reg = await manager.rpc('team_register_member', {
    p_user_id: id,
    p_display_name: 'Voluntária E5',
    p_role: 'volunteer',
  });
  if (reg.error) throw reg.error;
  const v = await signedInClient(env, email, password);
  volunteer = v.client;
  volunteerToken = v.session.access_token;
  // Todas as requisições desta suíte vêm da mesma origem local: limite amplo, exceto no teste
  // específico do rate limit.
  setOriginLimit(10_000);
  setAssetLimits({ photos: 10_000, logo: 10_000 });
});

afterAll(() => {
  setOriginLimit(10);
  setAssetLimits({ photos: 120, logo: 60 });
});

describe('configuração institucional (RF-16)', () => {
  it('somente o gestor lê e altera; voluntário vê só a identidade do painel', async () => {
    const vRead = await volunteer.rpc('institution_settings_get');
    expect(vRead.error?.message).toBe('not_authorized');
    const vUpdate = await volunteer.rpc('institution_settings_update', { p_expected_version: 1, p_settings: BASE });
    expect(vUpdate.error?.message).toBe('not_authorized');
    const anonUpdate = await anon.rpc('institution_settings_update', { p_expected_version: 1, p_settings: BASE });
    expect(anonUpdate.error?.code).toBe('42501');
    const anonIdentity = await anon.rpc('institution_identity');
    expect(anonIdentity.error?.code).toBe('42501');

    await setSettings({});
    const identity = await volunteer.rpc('institution_identity');
    expect(identity.error).toBeNull();
    expect(identity.data?.[0]).toMatchObject({ name: BASE.name, timezone: 'America/Fortaleza', has_logo: false });
    expect(Object.keys(identity.data?.[0] ?? {})).not.toContain('whatsapp_number');
  });

  it('tabelas privadas e funções da chave de servidor não respondem a clientes', async () => {
    const table = await anon.from('institution_settings' as never).select('*');
    expect(table.error).not.toBeNull();
    for (const client of [anon, volunteer]) {
      const receive = await client.rpc(
        'portal_interest_receive' as never,
        {
          p_publication_id: key(),
          p_request_key: key(),
          p_contact_name: 'x',
          p_email: 'x@exemplo.test',
          p_phone: null,
          p_message: null,
          p_notice_version: '2026-12-v1',
        } as never,
      );
      expect(receive.error?.code).toBe('42501');
      const hit = await client.rpc('portal_rate_hit' as never, { p_origin: '1.1.1.1' } as never);
      expect(hit.error?.code).toBe('42501');
      const paths = await client.rpc(
        'portal_photo_paths' as never,
        { p_publication_ids: [key()], p_all: false } as never,
      );
      expect(paths.error?.code).toBe('42501');
    }
  });

  it('portal desligado: nenhuma seção pública, inclusive para integrante autenticado', async () => {
    await setSettings({ institution_enabled: true, showcase_enabled: true, transparency_enabled: true });
    for (const client of [anon, volunteer]) {
      const config = await client.rpc('portal_config');
      expect(config.data).toEqual({ portal_enabled: false });
      const showcase = await client.rpc('portal_showcase', {});
      expect(showcase.error?.message).toBe('portal_unavailable');
      const transparency = await client.rpc('portal_transparency', { p_from: '2026-01-01', p_to: today });
      expect(transparency.error?.message).toBe('portal_unavailable');
    }
    // O painel autenticado continua funcionando (RF-16).
    const animals = await volunteer.rpc('animal_list', {});
    expect(animals.error).toBeNull();
  });
});

describe('logotipo (RN-17/18)', () => {
  const upload = (token: string, bytes: Uint8Array, type = 'image/png') => {
    const form = new FormData();
    form.set('file', new Blob([Buffer.from(bytes)], { type }), 'logo');
    return fetch(`${FN}/institution-brand`, {
      method: 'POST',
      headers: { apikey: env.publishableKey, Authorization: `Bearer ${token}` },
      body: form,
    });
  };
  const get = (audience: string, token?: string) =>
    fetch(`${FN}/institution-brand?audience=${audience}`, {
      headers: { apikey: env.publishableKey, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    });

  it('somente gestor envia; arquivo validado no servidor', async () => {
    const byVolunteer = await upload(volunteerToken, makePng(32, 32));
    expect(byVolunteer.status).toBe(403);
    const withExif = await upload(managerToken, makeJpeg(16, 16, true), 'image/jpeg');
    expect(withExif.status).toBe(400);
    expect(((await withExif.json()) as { error: string }).error).toBe('photo_metadata_present');
    const svg = await upload(
      managerToken,
      new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'),
      'image/svg+xml',
    );
    expect(svg.status).toBe(400);
    const ok = await upload(managerToken, makePng(32, 32));
    expect(ok.status).toBe(200);
  });

  it('público só com portal ativo; equipe sempre; sem cache', async () => {
    await setSettings({ portal_enabled: false });
    expect((await get('public')).status).toBe(404);
    const staff = await get('staff', volunteerToken);
    expect(staff.status).toBe(200);
    expect(staff.headers.get('content-type')).toBe('image/png');
    expect(staff.headers.get('cache-control')).toBe('no-store');
    expect((await get('staff')).status).toBe(401);

    await setSettings({ portal_enabled: true });
    const pub = await get('public');
    expect(pub.status).toBe(200);
    expect(pub.headers.get('cache-control')).toBe('no-store');
    expect(pub.headers.get('x-content-type-options')).toBe('nosniff');
    // Seção institucional desligada não retira a marca do cabeçalho (RN-17).
    const config = await anon.rpc('portal_config');
    expect((config.data as { has_logo: boolean }).has_logo).toBe(true);

    await setSettings({ portal_enabled: false });
    expect((await get('public')).status).toBe(404);
  });
});

describe('vitrine e fotos públicas (RF-17, T04)', () => {
  let a: { id: string; publicationId: string };

  beforeAll(async () => {
    await setSettings(OPEN);
    a = await publishedAnimal('Vitrine E5');
  });

  it('perfil e lista mostram só campos autorizados, com filtros', async () => {
    const list = await anon.rpc('portal_showcase', { p_species: 'dog' });
    expect(list.error).toBeNull();
    const row = (list.data as Array<{ publication_id: string }>).find((r) => r.publication_id === a.publicationId)!;
    expect(row).toMatchObject({
      public_name: 'Vitrine E5 (público)',
      sex: 'female',
      age_group: 'young',
      photo_count: 1,
    });
    const cats = await anon.rpc('portal_showcase', { p_species: 'cat' });
    expect((cats.data as Array<{ publication_id: string }>).some((r) => r.publication_id === a.publicationId)).toBe(
      false,
    );

    const profile = await anon.rpc('portal_animal_get', { p_publication_id: a.publicationId });
    expect(profile.error).toBeNull();
    const fields = Object.keys(profile.data![0]!).sort();
    expect(fields).toEqual(
      [
        'age_group',
        'coat',
        'description',
        'form_available',
        'photo_count',
        'public_name',
        'publication_id',
        'sex',
        'species',
        'whatsapp_number',
      ].sort(),
    );
    expect(JSON.stringify(profile.data)).not.toContain(a.id);
    // Identificador interno do animal não abre perfil.
    const byInternal = await anon.rpc('portal_animal_get', { p_publication_id: a.id });
    expect(byInternal.error?.message).toBe('portal_unavailable');
  });

  it('URL assinada válida por 300 s, sem cache; retirada impede novas URLs, a anterior expira sozinha', async () => {
    const first = await photos([a.publicationId], true);
    expect(first.status).toBe(200);
    expect(first.cache).toBe('no-store');
    const issued = first.body.photos[a.publicationId]!;
    expect(issued).toHaveLength(1);
    const url = new URL(issued[0]!.url);
    expect(url.origin).toBe(new URL(env.apiUrl).origin);
    const token = url.searchParams.get('token')!;
    const claims = JSON.parse(Buffer.from(token.split('.')[1]!, 'base64url').toString()) as {
      iat: number;
      exp: number;
    };
    expect(claims.exp - claims.iat).toBe(300);

    const img = await fetch(url);
    expect(img.status).toBe(200);
    // Cache do navegador limitado à validade da URL: `Expires` no fim do token, sem max-age longo.
    const expires = Date.parse(img.headers.get('expires') ?? '') / 1000;
    expect(expires).toBeGreaterThan(Date.now() / 1000);
    expect(expires).toBeLessThanOrEqual(claims.exp + 1);
    expect(img.headers.get('cache-control') ?? '').not.toMatch(/max-age=[1-9]/);

    // Perda de elegibilidade: perfil e novas URLs indisponíveis na origem.
    localSql(`update app_private.animals set health_condition = 'critical' where id = '${a.id}'`);
    const after = await photos([a.publicationId], true);
    expect(after.body.photos).toEqual({});
    const profile = await anon.rpc('portal_animal_get', { p_publication_id: a.publicationId });
    expect(profile.error?.message).toBe('portal_unavailable');
    // Limitação documentada: a URL já emitida continua válida até expirar (sem revogação imediata).
    expect((await fetch(url)).status).toBe(200);
    // Caminho arbitrário do bucket não é assinável pelo público.
    const forged = await fetch(`${env.apiUrl}/storage/v1/object/sign/animal-photos/${a.id}/x.png`);
    expect(forged.status).toBeGreaterThanOrEqual(400);
  });

  it('pedido inválido de fotos recusado', async () => {
    expect((await photos(['../../etc'], false)).status).toBe(400);
    expect((await photos([key(), key()], true)).status).toBe(400);
  });
});

describe('formulário público de interesse (RF-07, T05)', () => {
  let a: { id: string; publicationId: string };

  beforeAll(async () => {
    await setSettings(OPEN);
    a = await publishedAnimal('Interesse E5');
  });

  it('envio sem conta: resposta genérica sem PII; reenvio idempotente; conteúdo diferente recusado', async () => {
    const body = interestBody(a.publicationId);
    const res = await interest(body);
    expect(res).toEqual({ status: 200, body: { status: 'received' } });
    // Reenvio com a mesma chave: sem duplicar. A independência da origem é estrutural (a recepção
    // não recebe origem e usa escopo fixo) e é verificada no pgTAP 05; o stack local só tem uma
    // origem efetiva, então trocar `X-Forwarded-For` aqui não provaria nada.
    const again = await interest(body);
    expect(again).toEqual({ status: 200, body: { status: 'received' } });
    expect(await requestsFor(a.id)).toHaveLength(1);
    const changed = await interest({ ...body, contact_name: 'Outra Pessoa' });
    expect(changed).toEqual({ status: 409, body: { error: 'request_conflict' } });
    expect(await requestsFor(a.id)).toHaveLength(1);
    const stored = localSql(`select count(*) from app_private.idempotency_keys
      where actor_scope = 'public:adoption_interest' and response_payload::text like '%exemplo.test%'`);
    expect(stored).toBe('0');
  });

  it('envios concorrentes com a mesma chave produzem uma única solicitação', async () => {
    const b = await publishedAnimal('Concorrência E5');
    const body = interestBody(b.publicationId);
    const results = await Promise.all(Array.from({ length: 5 }, () => interest(body)));
    expect(results.every((r) => r.status === 200)).toBe(true);
    expect(await requestsFor(b.id)).toHaveLength(1);
  });

  it('recepção em andamento segura o lock da própria chave; a limpeza de outra recepção não a remove', async () => {
    const b = await publishedAnimal('Limpeza E5');
    const advisoryHeld = (k: string) =>
      localSql(`select count(*) from pg_locks l, (select app_private.public_key_lock('${k}') as v) x
        where l.locktype = 'advisory' and l.granted and l.objsubid = 1
          and l.classid::bigint = ((x.v >> 32) & 4294967295) and l.objid::bigint = (x.v & 4294967295)`);
    const waitFor = async (check: () => boolean) => {
      for (let i = 0; i < 100; i++) {
        if (check()) return true;
        await new Promise((r) => setTimeout(r, 100));
      }
      return false;
    };
    // Portão: outra sessão trava a linha do animal. A recepção real reserva a chave e para em
    // `adoption_request_receive` (FOR UPDATE do animal) até o portão ser cancelado.
    const gate = localSqlAsync(`set application_name = 'e5_gate'; begin;
      select 1 from app_private.animals where id = '${b.id}' for update;
      select pg_sleep(60); commit;`).catch(() => 'cancelado');
    const release = () =>
      localSql(`select count(pg_cancel_backend(pid)) from pg_stat_activity where application_name = 'e5_gate'`);
    try {
      expect(
        await waitFor(
          () =>
            localSql(`select count(*) from pg_stat_activity where application_name = 'e5_gate'
          and query like '%pg_sleep%'`) === '1',
        ),
      ).toBe(true);
      const paused = interestBody(b.publicationId);
      const pending = interest(paused);
      // A recepção pausada detém o lock consultivo da própria chave.
      expect(await waitFor(() => advisoryHeld(paused.request_key) === '1')).toBe(true);

      // Chave expirada de outra recepção com o lock ocupado (simula reenvio em andamento).
      const stale = crypto.randomUUID();
      localSql(`insert into app_private.idempotency_keys (actor_scope, request_key, operation, request_fingerprint,
          response_payload, created_at)
        values ('public:adoption_interest', '${stale}', 'portal.adoption_interest', repeat('a', 64),
          '{"status":"received"}', now() - interval '25 hours')`);
      const holder = localSqlAsync(`set application_name = 'e5_gate'; begin;
        select pg_advisory_xact_lock(app_private.public_key_lock('${stale}'));
        select pg_sleep(60); commit;`).catch(() => 'cancelado');
      expect(await waitFor(() => advisoryHeld(stale) === '1')).toBe(true);
      // Outra chave em animal livre: a limpeza pula a chave travada.
      const other = await publishedAnimal('Limpeza E5 outra');
      expect((await interest(interestBody(other.publicationId))).status).toBe(200);
      expect(localSql(`select count(*) from app_private.idempotency_keys where request_key = '${stale}'`)).toBe('1');

      release();
      await holder;
      await gate;
      expect((await pending).status).toBe(200);
      expect(await requestsFor(b.id)).toHaveLength(1);
      // Sem o lock, a próxima recepção remove a chave expirada.
      expect(
        (await interest(interestBody(other.publicationId, { contact_name: 'Terceira Pessoa Fictícia' }))).status,
      ).toBe(200);
      expect(localSql(`select count(*) from app_private.idempotency_keys where request_key = '${stale}'`)).toBe('0');
    } finally {
      release();
    }
  });

  it('honeypot preenchido: mesma resposta, nada gravado', async () => {
    const before = (await requestsFor(a.id)).length;
    const res = await interest(interestBody(a.publicationId, { website: 'https://spam.exemplo.test' }));
    expect(res).toEqual({ status: 200, body: { status: 'received' } });
    expect(await requestsFor(a.id)).toHaveLength(before);
  });

  it('validação no servidor e campos extras recusados', async () => {
    expect((await interest(interestBody(a.publicationId, { email: null, phone: null }))).body).toEqual({
      error: 'invalid_contact',
    });
    expect((await interest(interestBody(a.publicationId, { email: 'sem-arroba' }))).body).toEqual({
      error: 'invalid_email',
    });
    expect((await interest(interestBody(a.publicationId, { status: 'approved' }))).status).toBe(400);
    expect((await interest(interestBody(a.publicationId, { notice_version: 'antigo' }))).body).toEqual({
      error: 'invalid_notice_version',
    });
  });

  it('formulário, vitrine e WhatsApp: habilitação independente e efeito na origem', async () => {
    await setSettings({ ...OPEN, form_enabled: false, whatsapp_enabled: true });
    expect((await interest(interestBody(a.publicationId))).status).toBe(404);
    const profile = await anon.rpc('portal_animal_get', { p_publication_id: a.publicationId });
    expect(profile.data?.[0]).toMatchObject({ form_available: false, whatsapp_number: '5584999990000' });

    await setSettings({ ...OPEN, whatsapp_enabled: false });
    const noWhats = await anon.rpc('portal_animal_get', { p_publication_id: a.publicationId });
    expect(noWhats.data?.[0]).toMatchObject({ form_available: true, whatsapp_number: null });

    // Vitrine desligada impede novos interesses mesmo com o formulário ligado (RF-16).
    await setSettings({ ...OPEN, showcase_enabled: false });
    expect((await interest(interestBody(a.publicationId))).status).toBe(404);
    await setSettings(OPEN);
  });

  it('animal que perde elegibilidade não recebe interesse', async () => {
    const c = await publishedAnimal('Inelegível E5');
    localSql(`update app_private.animals set publication_suspended = true where id = '${c.id}'`);
    expect(await interest(interestBody(c.publicationId))).toEqual({
      status: 404,
      body: { error: 'portal_unavailable' },
    });
    expect(await requestsFor(c.id)).toHaveLength(0);
  });

  it('rate limit persistente conta tentativas inválidas e não depende de cabeçalho do cliente', async () => {
    setOriginLimit(3);
    try {
      const results: number[] = [];
      for (let i = 0; i < 3; i++) {
        results.push((await interest({ invalido: true }, { 'X-Forwarded-For': `198.51.100.${i}` })).status);
      }
      expect(results).toEqual([400, 400, 400]);
      // A origem efetiva é a acrescentada pelo gateway: forjar o cabeçalho não abre novo balde.
      const blocked = await interest(interestBody(a.publicationId), { 'X-Forwarded-For': '198.51.100.99' });
      expect(blocked).toEqual({ status: 429, body: { error: 'rate_limited' } });
      const stored = localSql(`select count(*) from app_private.public_rate_limits where scope_key like '%198.51%'`);
      expect(stored).toBe('0');
    } finally {
      setOriginLimit(10_000);
    }
  });
});

describe('transparência (RF-18, T08 parcial)', () => {
  it('usa o mesmo cálculo do resumo interno, sem pendências nem estimativas; desligada some na origem', async () => {
    const cat = await manager.rpc('finance_category_create', { p_kind: 'donation', p_name: 'Doações E5' });
    const exp = await manager.rpc('finance_category_create', { p_kind: 'expense', p_name: 'Despesas E5' });
    // Outros arquivos (finance.test.ts) podem ter lançado no mesmo ano, conforme a ordem de execução:
    // compara-se o acréscimo deste teste ao resumo anterior, em centavos.
    const cents = (v: unknown) => BigInt(String(v).replace('.', ''));
    const before = (await manager.rpc('finance_summary', { p_from: '2026-01-01', p_to: today })).data![0]!;
    const entry = (payload: Record<string, unknown>) =>
      manager.rpc('finance_entry_create', { p_payload: payload, p_request_key: key() });
    expect(
      (
        await entry({
          kind: 'monetary_donation',
          category_id: cat.data,
          effective_on: today,
          description: 'Doação fictícia',
          amount: '500.00',
          method: 'pix',
        })
      ).error,
    ).toBeNull();
    expect(
      (
        await entry({
          kind: 'expense',
          category_id: exp.data,
          effective_on: today,
          description: 'Despesa fictícia',
          amount: '150.00',
          method: 'pix',
        })
      ).error,
    ).toBeNull();
    expect(
      (
        await entry({
          kind: 'material_donation',
          category_id: cat.data,
          effective_on: today,
          description: 'Ração fictícia',
          material_quantity: '2',
          material_unit: 'saco',
          estimated_value: '200.00',
        })
      ).error,
    ).toBeNull();
    const pending = await volunteer.rpc('approval_submit', {
      p_operation_type: 'financial_entry',
      p_animal_id: null,
      p_payload: {
        kind: 'expense',
        category_id: exp.data,
        effective_on: today,
        description: 'Pendente fictícia',
        amount: '70.00',
        method: 'pix',
      },
      p_request_key: key(),
      p_expected_version: null,
    });
    expect(pending.error).toBeNull();

    await setSettings({ portal_enabled: true, transparency_enabled: true });
    const pub = await anon.rpc('portal_transparency', { p_from: '2026-01-01', p_to: today });
    expect(pub.error).toBeNull();
    const internal = await manager.rpc('finance_summary', { p_from: '2026-01-01', p_to: today });
    const s = internal.data![0]!;
    const t = pub.data as { financial: Record<string, unknown>; indicators?: unknown };
    expect(t.financial).toEqual({
      income: s.income,
      expenses: s.expenses,
      result: s.result,
      balance_until_to: s.balance_until_to,
      material_in_period: s.material_in_period,
    });
    expect({
      income: cents(t.financial.income) - cents(before.income),
      expenses: cents(t.financial.expenses) - cents(before.expenses),
      result: cents(t.financial.result) - cents(before.result),
    }).toEqual({ income: 50000n, expenses: 15000n, result: 35000n });
    expect(t.indicators).toBeUndefined();
    expect(JSON.stringify(pub.data)).not.toMatch(/fictícia|exemplo\.test|200\.00|70\.00/);

    await setSettings({ portal_enabled: true, public_indicators_enabled: true });
    const ind = await anon.rpc('portal_transparency', { p_from: '2026-01-01', p_to: today });
    expect((ind.data as Record<string, unknown>).financial).toBeUndefined();
    expect((ind.data as { indicators: Record<string, number> }).indicators).toHaveProperty('animals_in_care');

    await setSettings({ portal_enabled: true });
    const off = await anon.rpc('portal_transparency', { p_from: '2026-01-01', p_to: today });
    expect(off.error?.message).toBe('portal_unavailable');
  });
});

describe('aparência e capa do portal (B-23)', () => {
  type Cover = { publication_id: string; revision: number; url: string; expires_at: string } | null;

  async function cover(body: Record<string, unknown> = { cover: true }) {
    const res = await fetch(`${FN}/portal-photos`, {
      method: 'POST',
      headers: { apikey: env.publishableKey, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return {
      status: res.status,
      cache: res.headers.get('cache-control'),
      body: (await res.json()) as { cover: Cover },
    };
  }

  async function appearanceVersion() {
    const { data, error } = await manager.rpc('portal_appearance_get');
    if (error) throw error;
    return (data as Array<{ version: number }>)[0]!.version;
  }

  afterAll(async () => {
    await manager.rpc('portal_appearance_update', {
      p_expected_version: await appearanceVersion(),
      p_appearance: { model: 'classic', headline: null, focus_y: 50, cover_mode: 'default' },
    });
    await setSettings({});
  });

  it('capa escolhida: link de 300 s só com portal e vitrine ativos e foto ainda pública', async () => {
    await setSettings(OPEN);
    const a = await publishedAnimal('Capa E5');
    const candidates = await manager.rpc('portal_cover_candidates');
    expect(candidates.error).toBeNull();
    const choice = (
      candidates.data as Array<{ publication_id: string; publication_version: number; photo_id: string }>
    ).find((c) => c.publication_id === a.publicationId)!;
    expect(choice).toBeDefined();

    // Voluntário não lê nem altera a aparência; a função da chave de servidor não responde a clientes.
    expect((await volunteer.rpc('portal_appearance_get')).error).not.toBeNull();
    expect((await volunteer.rpc('portal_cover_candidates')).error).not.toBeNull();
    expect((await anon.rpc('portal_cover_path')).error).not.toBeNull();
    expect((await manager.rpc('portal_cover_path')).error).not.toBeNull();

    const saved = await manager.rpc('portal_appearance_update', {
      p_expected_version: await appearanceVersion(),
      p_appearance: {
        model: 'photo',
        headline: 'Frase fictícia.',
        focus_y: 30,
        cover_mode: 'photo',
        cover_publication_id: choice.publication_id,
        cover_publication_version: Number(choice.publication_version),
        cover_photo_id: choice.photo_id,
      },
    });
    expect(saved.error).toBeNull();

    const config = await anon.rpc('portal_config');
    expect((config.data as { appearance: unknown }).appearance).toEqual({
      model: 'photo',
      headline: 'Frase fictícia.',
      focus_y: 30,
      cover: {
        mode: 'photo',
        publication_id: a.publicationId,
        public_name: 'Capa E5 (público)',
        revision: saved.data,
      },
    });
    // Nenhum identificador interno da foto ou do animal sai no portal.
    expect(JSON.stringify(config.data)).not.toContain(choice.photo_id);
    expect(JSON.stringify(config.data)).not.toContain(a.id);

    const on = await cover();
    expect(on.status).toBe(200);
    expect(on.cache).toBe('no-store');
    expect(on.body.cover!.publication_id).toBe(a.publicationId);
    // O link leva a mesma revisão da configuração lida pelo visitante.
    expect(on.body.cover!.revision).toBe(saved.data);
    const url = new URL(on.body.cover!.url);
    expect(url.origin).toBe(new URL(env.apiUrl).origin);
    const token = url.searchParams.get('token')!;
    const claims = JSON.parse(Buffer.from(token.split('.')[1]!, 'base64url').toString()) as {
      iat: number;
      exp: number;
    };
    expect(claims.exp - claims.iat).toBe(300);
    expect((await fetch(url)).status).toBe(200);

    // Vitrine desligada: sem capa escolhida; portal desligado: resposta neutra, sem aparência.
    await setSettings({ ...OPEN, showcase_enabled: false });
    expect((await cover()).body.cover).toBeNull();
    await setSettings({});
    expect((await cover()).body.cover).toBeNull();
    expect((await anon.rpc('portal_config')).data).toEqual({ portal_enabled: false });

    // Animal que perde elegibilidade: a capa deixa de ser emitida e a escolha fica inválida para o gestor.
    await setSettings(OPEN);
    expect((await cover()).body.cover).not.toBeNull();
    localSql(`update app_private.animals set health_condition = 'critical' where id = '${a.id}'`);
    expect((await cover()).body.cover).toBeNull();
    const look = await manager.rpc('portal_appearance_get');
    expect((look.data as Array<{ cover_valid: boolean }>)[0]!.cover_valid).toBe(false);
  });

  it('pedido de capa combinado com outros campos é recusado', async () => {
    expect((await cover({ cover: true, all: true })).status).toBe(400);
    expect((await cover({ cover: 'sim' })).status).toBe(400);
  });
});

describe('limite de pedidos das fotos e do logotipo (B-19)', () => {
  let a: { id: string; publicationId: string };
  const publicLogo = () =>
    fetch(`${FN}/institution-brand?audience=public`, { headers: { apikey: env.publishableKey } });
  const staffLogo = () =>
    fetch(`${FN}/institution-brand?audience=staff`, {
      headers: { apikey: env.publishableKey, Authorization: `Bearer ${volunteerToken}` },
    });

  beforeAll(async () => {
    await setSettings(OPEN);
    a = await publishedAnimal('Cota B-19');
    // O logotipo é enviado no bloco do logotipo; aqui só se confere que continua disponível.
    expect((await publicLogo()).status).toBe(200);
  });

  afterEach(() => {
    setOriginLimit(10_000);
    setAssetLimits({ photos: 10_000, logo: 10_000 });
  });

  it('cota das fotos esgotada não bloqueia logotipo nem formulário; após o período, as fotos voltam', async () => {
    setAssetLimits({ photos: 2, logo: 10_000 });
    setOriginLimit(10_000);
    expect((await photos([a.publicationId])).status).toBe(200);
    expect((await photos([a.publicationId])).status).toBe(200);
    const blocked = await photos([a.publicationId]);
    expect(blocked.status).toBe(429);
    expect(blocked.body).toEqual({ error: 'rate_limited' });

    expect((await publicLogo()).status).toBe(200);
    expect(await interest(interestBody(a.publicationId))).toEqual({ status: 200, body: { status: 'received' } });
    expect((await photos([a.publicationId])).status).toBe(429);

    // Período seguinte (janela atual deslocada para trás): as fotos voltam a carregar.
    localSql(`update app_private.public_rate_limits set window_start = window_start - interval '10 minutes'
              where scope_key like 'photos:%'`);
    const back = await photos([a.publicationId]);
    expect(back.status).toBe(200);
    expect(back.body.photos[a.publicationId]?.length).toBeGreaterThan(0);
  });

  it('cota do logotipo é própria e a leitura da equipe não conta nela', async () => {
    setAssetLimits({ photos: 10_000, logo: 1 });
    // A leitura da equipe vem antes: se contasse, a primeira leitura pública já seria recusada.
    expect((await staffLogo()).status).toBe(200);
    expect((await staffLogo()).status).toBe(200);
    expect((await publicLogo()).status).toBe(200);
    const blocked = await publicLogo();
    expect(blocked.status).toBe(429);
    expect(await blocked.json()).toEqual({ error: 'rate_limited' });
    // Cota pública esgotada não bloqueia a equipe nem as fotos.
    expect((await staffLogo()).status).toBe(200);
    expect((await photos([a.publicationId])).status).toBe(200);
  });

  it('pedido de fotos inválido também conta na cota', async () => {
    setAssetLimits({ photos: 1, logo: 10_000 });
    const invalid = await fetch(`${FN}/portal-photos`, {
      method: 'POST',
      headers: { apikey: env.publishableKey, 'Content-Type': 'application/json' },
      body: '{"x":1}',
    });
    expect(invalid.status).toBe(400);
    expect((await photos([a.publicationId])).status).toBe(429);
  });

  it('limpeza de janelas vencidas presa em outra sessão não segura fotos, logotipo nem formulário', async () => {
    const stuck = `logo:${'a'.repeat(64)}`;
    localSql(`insert into app_private.public_rate_limits (scope_key, window_start, hits)
              values ('${stuck}', now() - interval '3 days', 1)`);
    let cancelled = false;
    const holder = localSqlAsync(`set application_name = 'b19_gate'; begin;
      select 1 from app_private.public_rate_limits where scope_key = '${stuck}' for update;
      select pg_sleep(60); commit;`).catch((error: unknown) => {
      // Só o cancelamento feito no fim do teste é esperado; qualquer outra falha derruba o teste.
      if (cancelled) return 'cancelado';
      throw error;
    });
    const release = () => {
      cancelled = true;
      localSql(`select count(pg_cancel_backend(pid)) from pg_stat_activity where application_name = 'b19_gate'`);
    };
    try {
      // A sessão precisa estar no pg_sleep, já com a linha vencida travada.
      let locked = false;
      for (let i = 0; i < 100 && !locked; i++) {
        locked =
          localSql(`select count(*) from pg_locks l join pg_stat_activity s on s.pid = l.pid
                    where s.application_name = 'b19_gate' and s.query like '%pg_sleep%'
                      and l.relation = 'app_private.public_rate_limits'::regclass and l.mode = 'RowShareLock'`) === '1';
        if (!locked) await new Promise((r) => setTimeout(r, 100));
      }
      expect(locked).toBe(true);
      const started = Date.now();
      expect((await photos([a.publicationId])).status).toBe(200);
      expect((await publicLogo()).status).toBe(200);
      expect((await interest(interestBody(a.publicationId))).status).toBe(200);
      expect(Date.now() - started).toBeLessThan(10_000);
      // A linha travada continua lá: foi pulada, não apagada.
      expect(localSql(`select count(*) from app_private.public_rate_limits where scope_key = '${stuck}'`)).toBe('1');
    } finally {
      release();
      await holder;
    }
  });

  it('endereço guardado só como HMAC, sem contagem global para fotos e logotipo', async () => {
    setAssetLimits({ photos: 10_000, logo: 10_000 });
    await photos([a.publicationId]);
    await publicLogo();
    expect(
      localSql(`select count(*) from app_private.public_rate_limits where scope_key ~ '^(photos|logo):[0-9a-f]{64}$'`),
    ).toBe('2');
    expect(localSql(`select count(*) from app_private.public_rate_limits where scope_key = 'installation'`)).toBe('0');
  });
});
