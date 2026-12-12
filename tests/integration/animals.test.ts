// E2 (T02, T03 parcial, T10, T01-Storage): chamadas reais a RPC, Storage e Edge Function com o
// token de cada papel. Invariantes internos (triggers, CHECK, índices) ficam no pgTAP.
import type { SupabaseClient } from '@supabase/supabase-js';
import { beforeAll, describe, expect, inject, it } from 'vitest';
import { makeJpeg, makePng } from '../support/images';
import {
  adminClient,
  anonClient,
  createAuthUser,
  signedInClient,
  syntheticEmail,
  syntheticPassword,
} from '../support/local-supabase';

const env = inject('localEnv');
const managerCreds = inject('manager');
const BUCKET = 'animal-photos';

let manager: SupabaseClient;
let volunteer: SupabaseClient;
let volunteerToken: string;
let volunteerId: string;

async function newVolunteer() {
  const email = syntheticEmail('vol.animais');
  const password = syntheticPassword();
  const id = await createAuthUser(env, email, password);
  const { error } = await manager.rpc('team_register_member', {
    p_user_id: id,
    p_display_name: 'Voluntário Animais',
    p_role: 'volunteer',
  });
  if (error) throw error;
  return { id, email, password };
}

async function createAnimal(client: SupabaseClient, extra: Record<string, unknown> = {}) {
  const { data, error } = await client.rpc('animal_create', { p_name: 'Animal Teste', p_species: 'cat', ...extra });
  if (error) throw error;
  return data as string;
}

async function getAnimal(client: SupabaseClient, id: string) {
  const { data, error } = await client.rpc('animal_get', { p_animal_id: id });
  if (error) throw error;
  return (data as Array<Record<string, unknown> & { version: number }>)[0]!;
}

function fullUpdate(animal: Record<string, unknown>, changes: Record<string, unknown>) {
  return {
    p_animal_id: animal.id,
    p_expected_version: animal.version,
    p_name: animal.name,
    p_species: animal.species,
    p_sex: animal.sex,
    p_coat: animal.coat,
    p_estimated_birth_date: animal.estimated_birth_date,
    p_age_precision: animal.age_precision,
    p_intake_date: animal.intake_date,
    p_care_mode: animal.care_mode,
    p_health_condition: animal.health_condition,
    p_location_notes: animal.location_notes,
    p_internal_notes: animal.internal_notes,
    ...changes,
  };
}

async function uploadPhoto(token: string | null, animalId: string, bytes: Uint8Array, name = 'foto.png') {
  const form = new FormData();
  form.set('animal_id', animalId);
  form.set('file', new Blob([Buffer.from(bytes)], { type: 'image/png' }), name);
  const headers: Record<string, string> = { apikey: env.publishableKey };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${env.apiUrl}/functions/v1/animal-photos`, { method: 'POST', headers, body: form });
  return { status: res.status, json: (await res.json().catch(() => ({}))) as Record<string, unknown> };
}

async function readPhoto(token: string | null, photoId: string) {
  const headers: Record<string, string> = { apikey: env.publishableKey };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${env.apiUrl}/functions/v1/animal-photos?photo_id=${photoId}`, { headers });
  return {
    status: res.status,
    cache: res.headers.get('cache-control'),
    bytes: new Uint8Array(await res.arrayBuffer()),
  };
}

async function retirePhoto(token: string | null, body: unknown) {
  const headers: Record<string, string> = { apikey: env.publishableKey, 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${env.apiUrl}/functions/v1/animal-photos`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  return { status: res.status, json: (await res.json().catch(() => ({}))) as Record<string, unknown> };
}

async function accessToken(client: SupabaseClient) {
  return (await client.auth.getSession()).data.session!.access_token;
}

function tomorrow() {
  const d = new Date(Date.now() + 2 * 86_400_000);
  return d.toISOString().slice(0, 10);
}

beforeAll(async () => {
  const m = await signedInClient(env, managerCreds.email, managerCreds.password);
  manager = m.client;

  const creds = await newVolunteer();
  volunteerId = creds.id;
  const v = await signedInClient(env, creds.email, creds.password);
  volunteer = v.client;
  volunteerToken = v.session.access_token;
});

describe('superfície sem autorização', () => {
  it('anônimo não lista nem cria animais e não alcança tabelas privadas', async () => {
    const anon = anonClient(env);
    expect((await anon.rpc('animal_list')).error).not.toBeNull();
    expect((await anon.rpc('animal_create', { p_name: 'x', p_species: 'cat' })).error).not.toBeNull();
    const res = await fetch(`${env.apiUrl}/rest/v1/animals?select=*`, {
      headers: { apikey: env.publishableKey, 'Accept-Profile': 'app_private' },
    });
    expect(res.status).not.toBe(200);
  });

  it('integrante autenticado não faz DML direto nas tabelas de domínio', async () => {
    const res = await fetch(`${env.apiUrl}/rest/v1/animals`, {
      method: 'POST',
      headers: {
        apikey: env.publishableKey,
        Authorization: `Bearer ${volunteerToken}`,
        'Content-Type': 'application/json',
        'Content-Profile': 'app_private',
      },
      body: JSON.stringify({ name: 'Direto', species: 'cat' }),
    });
    expect(res.status).toBeGreaterThanOrEqual(400);
  });
});

describe('cadastro e edição (RF-03)', () => {
  it('cadastro mínimo não inventa dados desconhecidos e registra autoria e histórico', async () => {
    const id = await createAnimal(volunteer, { p_name: '  Mingau  ' });
    const animal = await getAnimal(manager, id);
    expect(animal).toMatchObject({
      name: 'Mingau',
      species: 'cat',
      sex: 'unknown',
      coat: null,
      estimated_birth_date: null,
      age_precision: null,
      intake_date: null,
      care_status: 'in_care',
      care_mode: 'unknown',
      health_condition: 'unknown',
      adoption_available: false,
      created_by_name: 'Voluntário Animais',
    });
    const { data: history } = await volunteer.rpc('animal_history_list', { p_animal_id: id });
    expect(history).toEqual([expect.objectContaining({ event_type: 'created', author_name: 'Voluntário Animais' })]);
  });

  it('rejeita domínio inválido, data futura e idade sem precisão', async () => {
    const bad = [
      { p_species: 'dragon' },
      { p_estimated_birth_date: tomorrow(), p_age_precision: 'exact' },
      { p_estimated_birth_date: '2020-01-01' },
      { p_intake_date: tomorrow() },
      { p_care_mode: 'street' },
    ];
    for (const extra of bad) {
      const { error } = await volunteer.rpc('animal_create', { p_name: 'Inválido', p_species: 'dog', ...extra });
      expect(error?.code, JSON.stringify(extra)).toBe('22023');
    }
  });

  it('edição interna versionada: situação no histórico, conflito e reenvio idempotente', async () => {
    const id = await createAnimal(manager);
    const before = await getAnimal(volunteer, id);
    const change = fullUpdate(before, {
      p_care_mode: 'foster',
      p_health_condition: 'treatment',
      p_reason: 'Lar temporário',
    });

    const first = await volunteer.rpc('animal_update', change);
    expect(first.error).toBeNull();
    const retry = await volunteer.rpc('animal_update', change);
    expect(retry.error).toBeNull();
    expect(retry.data).toBe(first.data);

    const stale = await manager.rpc('animal_update', fullUpdate(before, { p_name: 'Outro nome' }));
    expect(stale.error?.message).toBe('version_conflict');

    // Em tratamento e com acolhimento independente (RF-03): dimensões separadas.
    const after = await getAnimal(manager, id);
    expect(after).toMatchObject({ care_status: 'in_care', care_mode: 'foster', health_condition: 'treatment' });
    const { data: history } = await manager.rpc('animal_history_list', { p_animal_id: id });
    const types = (history as Array<{ event_type: string; reason: string | null }>).map((h) => h.event_type);
    expect(types).toEqual(expect.arrayContaining(['care_mode_changed', 'health_condition_changed', 'created']));
  });

  it('edição genérica não altera estado final, disponibilidade nem publicação', async () => {
    const id = await createAnimal(manager);
    const before = await getAnimal(manager, id);
    const attempt = await manager.rpc('animal_update', {
      ...fullUpdate(before, {}),
      p_care_status: 'adopted',
      p_adoption_available: true,
    });
    expect(attempt.error).not.toBeNull(); // assinatura inexistente: não há parâmetro para estados finais
    expect(await getAnimal(manager, id)).toMatchObject({ care_status: 'in_care', adoption_available: false });
  });

  it('lista com busca, filtros e paginação', async () => {
    const tag = `Busca${Date.now()}`;
    await createAnimal(manager, { p_name: `${tag} Um`, p_species: 'dog' });
    await createAnimal(manager, { p_name: `${tag} Dois`, p_species: 'cat' });
    const { data, error } = await volunteer.rpc('animal_list', { p_search: tag, p_species: 'dog' });
    expect(error).toBeNull();
    expect(data).toEqual([expect.objectContaining({ name: `${tag} Um`, total_count: 1 })]);
    const page = await volunteer.rpc('animal_list', { p_search: tag, p_limit: 1, p_offset: 1 });
    expect(page.data).toHaveLength(1);
    expect((page.data as Array<{ total_count: number }>)[0]!.total_count).toBe(2);
    // Curingas de LIKE na busca são tratados como texto.
    expect((await volunteer.rpc('animal_list', { p_search: '%' })).data).toEqual([]);
  });
});

describe('arquivamento (RF-05, gestor)', () => {
  it('voluntário não arquiva; gestor arquiva com motivo; arquivado fica só leitura e restaura', async () => {
    const id = await createAnimal(volunteer);
    let animal = await getAnimal(manager, id);

    const byVolunteer = await volunteer.rpc('animal_set_archived', {
      p_animal_id: id,
      p_archived: true,
      p_expected_version: animal.version,
      p_reason: 'teste',
    });
    expect(byVolunteer.error?.message).toBe('not_authorized');

    const noReason = await manager.rpc('animal_set_archived', {
      p_animal_id: id,
      p_archived: true,
      p_expected_version: animal.version,
      p_reason: '   ',
    });
    expect(noReason.error?.message).toBe('invalid_reason');

    const archived = await manager.rpc('animal_set_archived', {
      p_animal_id: id,
      p_archived: true,
      p_expected_version: animal.version,
      p_reason: 'Registro duplicado',
    });
    expect(archived.error).toBeNull();

    animal = await getAnimal(volunteer, id);
    expect(animal.archived_at).not.toBeNull();
    const edit = await volunteer.rpc('animal_update', fullUpdate(animal, { p_name: 'Novo' }));
    expect(edit.error?.message).toBe('animal_archived');
    const health = await volunteer.rpc('health_event_create', {
      p_animal_id: id,
      p_event_type: 'weight',
      p_occurred_on: '2026-11-01',
      p_details: { weight_kg: 3 },
    });
    expect(health.error?.message).toBe('animal_archived');
    const listed = await volunteer.rpc('animal_list', { p_search: 'Animal Teste', p_limit: 100 });
    expect((listed.data as Array<{ id: string }>).some((a) => a.id === id)).toBe(false);
    const archivedList = await volunteer.rpc('animal_list', { p_archived: 'archived', p_limit: 100 });
    expect((archivedList.data as Array<{ id: string }>).some((a) => a.id === id)).toBe(true);

    const restored = await manager.rpc('animal_set_archived', {
      p_animal_id: id,
      p_archived: false,
      p_expected_version: animal.version,
      p_reason: 'Arquivado por engano',
    });
    expect(restored.error).toBeNull();
    const { data: history } = await manager.rpc('animal_history_list', { p_animal_id: id });
    expect((history as Array<{ event_type: string }>).map((h) => h.event_type).slice(0, 2)).toEqual([
      'restored',
      'archived',
    ]);
  });
});

describe('histórico de saúde (RF-04)', () => {
  let animalId: string;
  beforeAll(async () => {
    animalId = await createAnimal(manager, { p_name: 'Paciente' });
  });

  const create = (
    client: SupabaseClient,
    type: string,
    occurred: string | null,
    details: object,
    description?: string,
  ) =>
    client.rpc('health_event_create', {
      p_animal_id: animalId,
      p_event_type: type,
      p_occurred_on: occurred,
      p_description: description ?? null,
      p_details: details,
    });

  it('registra todos os tipos e lista em ordem cronológica', async () => {
    const cases: Array<[string, string | null, object, string?]> = [
      ['vaccination', '2026-10-01', { vaccine_name: 'V4', next_dose_on: '2027-10-01' }],
      ['deworming', '2026-10-05', { product_or_procedure: 'Vermífugo X' }],
      ['weight', '2026-10-10', { weight_kg: 4.25 }],
      ['neutering', null, { performed: true }],
      ['consultation', '2026-10-20', { reason: 'Rotina', professional: 'Clínica parceira' }],
      ['treatment', '2026-10-25', { end_on: '2026-11-05' }, 'Antibiótico prescrito pela clínica'],
    ];
    for (const [type, occurred, details, description] of cases) {
      const { error } = await create(volunteer, type, occurred, details, description);
      expect(error, type).toBeNull();
    }
    const { data } = await volunteer.rpc('health_event_list', { p_animal_id: animalId });
    const dated = (data as Array<{ occurred_on: string | null }>).map((e) => e.occurred_on).filter(Boolean);
    expect(dated).toEqual([...dated].sort().reverse());
    expect(data).toHaveLength(6);
  });

  it('rejeita peso não positivo, campos incompatíveis, datas inválidas e tratamento sem início', async () => {
    const bad: Array<[string, string | null, object, string?]> = [
      ['weight', '2026-10-10', { weight_kg: -1 }],
      ['weight', '2026-10-10', { weight_kg: 0 }],
      ['weight', '2026-10-10', { weight_kg: '3' }],
      ['vaccination', '2026-10-10', { vaccine_name: 'V4', weight_kg: 3 }],
      ['vaccination', '2026-10-10', {}],
      ['vaccination', null, { vaccine_name: 'V4' }],
      ['vaccination', tomorrow(), { vaccine_name: 'V4' }],
      ['vaccination', '2026-10-10', { vaccine_name: 'V4', next_dose_on: '2026-01-01' }],
      ['treatment', null, {}, 'Sem início'],
      ['treatment', '2026-10-10', {}],
      ['treatment', '2026-10-10', { end_on: '2026-10-01' }, 'Fim antes do início'],
      ['diagnosis', '2026-10-10', {}],
    ];
    for (const [type, occurred, details, description] of bad) {
      const { error } = await create(volunteer, type, occurred, details, description);
      expect(error?.code, `${type} ${JSON.stringify(details)}`).toBe('22023');
    }
  });

  it('correção exige motivo, preserva o original e só o autor voluntário corrige o próprio registro', async () => {
    const own = await create(volunteer, 'weight', '2026-11-01', { weight_kg: 5 });
    const managers = await create(manager, 'weight', '2026-11-02', { weight_kg: 6 });

    for (const reason of [null, '', '   ']) {
      const { error } = await volunteer.rpc('health_event_revise', {
        p_event_id: own.data,
        p_occurred_on: '2026-11-01',
        p_description: null,
        p_details: { weight_kg: 5.5 },
        p_reason: reason,
      });
      expect(error?.message).toBe('invalid_reason');
    }

    const third = await volunteer.rpc('health_event_revise', {
      p_event_id: managers.data,
      p_occurred_on: '2026-11-02',
      p_description: null,
      p_details: { weight_kg: 6.5 },
      p_reason: 'Balança aferida',
    });
    expect(third.error?.message).toBe('not_authorized');

    const revised = await volunteer.rpc('health_event_revise', {
      p_event_id: own.data,
      p_occurred_on: '2026-11-01',
      p_description: null,
      p_details: { weight_kg: 5.5 },
      p_reason: 'Balança aferida',
    });
    expect(revised.error).toBeNull();

    // Gestor corrige evento de terceiro; a versão anterior não pode ganhar outro sucessor.
    const byManager = await manager.rpc('health_event_revise', {
      p_event_id: revised.data,
      p_occurred_on: '2026-11-01',
      p_description: null,
      p_details: { weight_kg: 5.4 },
      p_reason: 'Conferência',
    });
    expect(byManager.error).toBeNull();
    const fork = await manager.rpc('health_event_revise', {
      p_event_id: own.data,
      p_occurred_on: '2026-11-01',
      p_description: null,
      p_details: { weight_kg: 9 },
      p_reason: 'Bifurcação',
    });
    expect(fork.error?.message).toBe('revision_conflict');

    const { data } = await volunteer.rpc('health_event_list', { p_animal_id: animalId });
    const chain = (data as Array<{ root_id: string; is_current: boolean; details: { weight_kg: number } }>).filter(
      (e) => e.root_id === own.data,
    );
    expect(chain).toHaveLength(3);
    expect(chain.filter((e) => e.is_current).map((e) => e.details.weight_kg)).toEqual([5.4]);
  });

  it('correções concorrentes do mesmo registro: exatamente uma vence', async () => {
    const base = await create(manager, 'consultation', '2026-11-03', { reason: 'Retorno' });
    const revise = (client: SupabaseClient, note: string) =>
      client.rpc('health_event_revise', {
        p_event_id: base.data,
        p_occurred_on: '2026-11-03',
        p_description: null,
        p_details: { reason: note },
        p_reason: note,
      });
    const results = await Promise.all([revise(manager, 'Correção A'), revise(manager, 'Correção B')]);
    expect(results.filter((r) => r.error === null)).toHaveLength(1);
    expect(results.find((r) => r.error)?.error?.message).toBe('revision_conflict');
  });
});

describe('fotos internas (RF-03, RN-18, Storage)', () => {
  let animalId: string;
  let photoPath: string;
  let photoId: string;

  beforeAll(async () => {
    animalId = await createAnimal(manager, { p_name: 'Fotogênico' });
  });

  it('voluntário envia PNG válido; integrante ativo lê pelo proxy autenticado, sem cache', async () => {
    const png = makePng(8, 6);
    const res = await uploadPhoto(volunteerToken, animalId, png);
    expect(res.status).toBe(200);
    const { data } = await manager.rpc('animal_photo_list', { p_animal_id: animalId });
    const photos = data as Array<{ id: string; object_path: string; width: number; height: number; mime_type: string }>;
    expect(photos[0]).toMatchObject({ width: 8, height: 6, mime_type: 'image/png' });
    photoPath = photos[0]!.object_path;
    photoId = photos[0]!.id;
    expect(photoPath.startsWith(`${animalId}/`)).toBe(true);

    const read = await readPhoto(await accessToken(manager), photoId);
    expect(read.status).toBe(200);
    expect(read.cache).toContain('no-store');
    expect(read.bytes).toEqual(png);
    expect((await readPhoto(await accessToken(manager), crypto.randomUUID())).status).toBe(404);
  });

  it('integrante ativo não lê o bucket diretamente nem emite URL assinada reutilizável', async () => {
    expect((await manager.storage.from(BUCKET).download(photoPath)).error).not.toBeNull();
    expect((await volunteer.storage.from(BUCKET).download(photoPath)).error).not.toBeNull();
    const signed = await manager.storage.from(BUCKET).createSignedUrl(photoPath, 31_536_000);
    expect(signed.data?.signedUrl ?? null).toBeNull();
    const signedMany = await volunteer.storage.from(BUCKET).createSignedUrls([photoPath], 60);
    expect((signedMany.data ?? []).filter((u) => u.signedUrl)).toHaveLength(0);
  });

  it('recusa arquivo inválido, com metadados, acima do limite, sem sessão ou de papel inválido', async () => {
    const text = new TextEncoder().encode('<html>não é imagem</html>');
    expect((await uploadPhoto(volunteerToken, animalId, text, 'foto.jpg')).json.error).toBe('photo_unsupported_type');
    expect((await uploadPhoto(volunteerToken, animalId, makeJpeg(4, 4, true))).json.error).toBe(
      'photo_metadata_present',
    );
    const big = new Uint8Array(5 * 1024 * 1024 + 10);
    big.set(makePng());
    expect((await uploadPhoto(volunteerToken, animalId, big)).status).toBe(413);
    expect((await uploadPhoto(null, animalId, makePng())).status).toBe(401);
    expect((await uploadPhoto(volunteerToken, crypto.randomUUID(), makePng())).status).toBe(404);
  });

  it('cliente não escreve no bucket nem registra objeto inexistente', async () => {
    const direct = await volunteer.storage
      .from(BUCKET)
      .upload(`${animalId}/${crypto.randomUUID()}.png`, makePng(), { contentType: 'image/png' });
    expect(direct.error).not.toBeNull();
    const register = await volunteer.rpc('animal_photo_register', {
      p_animal_id: animalId,
      p_object_path: `${animalId}/${crypto.randomUUID()}.png`,
      p_mime_type: 'image/png',
      p_size_bytes: 100,
      p_width: 1,
      p_height: 1,
    });
    expect(register.error?.message).toBe('invalid_photo');
  });

  it('anônimo e objeto não registrado (órfão) são negados', async () => {
    expect((await anonClient(env).storage.from(BUCKET).download(photoPath)).error).not.toBeNull();
    expect((await readPhoto(null, photoId)).status).toBe(401);
    expect((await readPhoto(env.publishableKey, photoId)).status).toBe(403);
    const orphan = `${animalId}/${crypto.randomUUID()}.png`;
    const put = await adminClient(env).storage.from(BUCKET).upload(orphan, makePng(), { contentType: 'image/png' });
    expect(put.error).toBeNull();
    expect((await manager.storage.from(BUCKET).download(orphan)).error).not.toBeNull();
  });

  it('conta desativada com JWT válido e sessão anterior à reativação não leem fotos', async () => {
    const creds = await newVolunteer();
    const { client: oldSession, session } = await signedInClient(env, creds.email, creds.password);
    expect((await readPhoto(session.access_token, photoId)).status).toBe(200);

    const version = async () =>
      ((await manager.rpc('team_list')).data as Array<{ id: string; version: number }>).find((m) => m.id === creds.id)!
        .version;
    expect(
      (
        await manager.rpc('team_set_active', {
          p_user_id: creds.id,
          p_active: false,
          p_expected_version: await version(),
        })
      ).error,
    ).toBeNull();
    expect((await readPhoto(session.access_token, photoId)).status).toBe(403);
    expect((await uploadPhoto(session.access_token, animalId, makePng())).status).toBe(403);

    expect(
      (
        await manager.rpc('team_set_active', {
          p_user_id: creds.id,
          p_active: true,
          p_expected_version: await version(),
        })
      ).error,
    ).toBeNull();
    // Reativada: o JWT antigo continua sem acesso (corte de sessão); nova sessão funciona.
    expect((await readPhoto(session.access_token, photoId)).status).toBe(403);
    expect((await oldSession.rpc('animal_photo_list', { p_animal_id: animalId })).error?.message).toBe(
      'not_authorized',
    );
    const fresh = await signedInClient(env, creds.email, creds.password);
    expect((await readPhoto(fresh.session.access_token, photoId)).status).toBe(200);
  });
});

describe('retirada de foto (B-36)', () => {
  let animalId: string;
  let photoId: string;
  let photoPath: string;

  beforeAll(async () => {
    animalId = await createAnimal(manager, { p_name: 'Foto Retirada' });
    expect((await uploadPhoto(volunteerToken, animalId, makePng(5, 5))).status).toBe(200);
    const { data } = await manager.rpc('animal_photo_list', { p_animal_id: animalId });
    const photos = data as Array<{ id: string; object_path: string }>;
    photoId = photos[0]!.id;
    photoPath = photos[0]!.object_path;
  });

  it('voluntário, sem sessão e pedido malformado são recusados, sem remover o arquivo', async () => {
    expect((await retirePhoto(volunteerToken, { photo_id: photoId, reason: 'Enviada por engano' })).status).toBe(403);
    expect((await retirePhoto(null, { photo_id: photoId, reason: 'Enviada por engano' })).status).toBe(401);
    const token = await accessToken(manager);
    expect((await retirePhoto(token, { photo_id: 'x', reason: 'Enviada por engano' })).status).toBe(400);
    expect((await retirePhoto(token, { photo_id: photoId })).status).toBe(400);
    expect((await retirePhoto(token, { photo_id: photoId, reason: ' ' })).json.error).toBe('invalid_retire_reason');
    expect((await readPhoto(token, photoId)).status).toBe(200);
  });

  it('gestor retira: o arquivo sai do Storage, a foto some da ficha e o acesso é recusado', async () => {
    const token = await accessToken(manager);
    const res = await retirePhoto(token, { photo_id: photoId, reason: 'Enviada por engano' });
    expect(res).toEqual({ status: 200, json: { retired: true, already_retired: false, file_removed: true } });
    const listing = await adminClient(env).storage.from(BUCKET).list(animalId);
    expect((listing.data ?? []).map((o) => `${animalId}/${o.name}`)).not.toContain(photoPath);
    const { data } = await volunteer.rpc('animal_photo_list', { p_animal_id: animalId });
    expect(data).toEqual([]);
    expect((await readPhoto(volunteerToken, photoId)).status).toBe(404);
  });

  it('repetir não grava nova auditoria e informa que já estava retirada', async () => {
    const token = await accessToken(manager);
    const res = await retirePhoto(token, { photo_id: photoId, reason: 'Outra justificativa' });
    expect(res).toEqual({ status: 200, json: { retired: true, already_retired: true, file_removed: true } });
    const { data } = await manager.rpc('audit_list', { p_entity_id: photoId, p_entity_type: 'animal_photo' });
    const retired = (data as Array<{ action: string }>).filter((e) => e.action === 'animal_photo.retired');
    expect(retired).toHaveLength(1);
  });
});

describe('auditoria (RF-13)', () => {
  it('gestor consulta por entidade e período; voluntário não consulta auditoria geral', async () => {
    const id = await createAnimal(volunteer, { p_name: 'Auditado', p_location_notes: 'Ponto sensível 123' });
    const { data, error } = await manager.rpc('audit_list', {
      p_entity_type: 'animal',
      p_entity_id: id,
      p_from: new Date(Date.now() - 3_600_000).toISOString(),
    });
    expect(error).toBeNull();
    expect(data).toEqual([
      expect.objectContaining({ action: 'animal.created', actor_id: volunteerId, actor_name: 'Voluntário Animais' }),
    ]);
    // Texto livre sensível (localização/observações) não é copiado para a auditoria.
    expect(JSON.stringify(data)).not.toContain('Ponto sensível');

    // Justificativas livres ficam no registro de domínio (histórico/revisão), não na auditoria.
    const reasonText = 'Contato fictício 555-0100';
    const animal = await getAnimal(manager, id);
    expect(
      (await manager.rpc('animal_update', fullUpdate(animal, { p_care_mode: 'foster', p_reason: reasonText }))).error,
    ).toBeNull();
    const archived = await manager.rpc('animal_set_archived', {
      p_animal_id: id,
      p_archived: true,
      p_expected_version: animal.version + 1,
      p_reason: reasonText,
    });
    expect(archived.error).toBeNull();
    const event = await manager.rpc('health_event_create', {
      p_animal_id: await createAnimal(manager),
      p_event_type: 'weight',
      p_occurred_on: '2026-11-01',
      p_details: { weight_kg: 3 },
    });
    const revised = await manager.rpc('health_event_revise', {
      p_event_id: event.data,
      p_occurred_on: '2026-11-01',
      p_description: null,
      p_details: { weight_kg: 3.1 },
      p_reason: reasonText,
    });
    expect(revised.error).toBeNull();
    const all = await manager.rpc('audit_list', { p_from: new Date(Date.now() - 60_000).toISOString(), p_limit: 200 });
    expect(JSON.stringify(all.data)).not.toContain('555-0100');
    const updated = (
      all.data as Array<{ action: string; entity_id: string; changes: { history_ids?: string[] } }>
    ).find((e) => e.action === 'animal.updated' && e.entity_id === id);
    expect(updated?.changes.history_ids).toHaveLength(1);
    const history = await manager.rpc('animal_history_list', { p_animal_id: id });
    expect((history.data as Array<{ reason: string | null }>).filter((h) => h.reason === reasonText)).toHaveLength(2);

    expect((await volunteer.rpc('audit_list')).error?.message).toBe('not_authorized');
    expect((await manager.rpc('audit_list', { p_limit: 500 })).error?.code).toBe('22023');
  });
});
