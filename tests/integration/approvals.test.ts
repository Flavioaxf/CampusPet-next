// E3 (T03, T04 parcial, T05 parcial, T07, T10): central de pendências, óbito, publicação,
// solicitações e adoções com o token real de cada papel. Invariantes internos e a projeção
// pública interna ficam no pgTAP (supabase/tests/database/03_approvals_adoptions.test.sql).
import type { SupabaseClient } from '@supabase/supabase-js';
import { beforeAll, describe, expect, inject, it } from 'vitest';
import { makePng } from '../support/images';
import { localSql, receiveInterest } from '../support/local-sql';
import {
  anonClient,
  createAuthUser,
  signedInClient,
  syntheticEmail,
  syntheticPassword,
} from '../support/local-supabase';

const env = inject('localEnv');
const managerCreds = inject('manager');

let manager: SupabaseClient;
let managerToken: string;
let vol1: SupabaseClient;
let vol1Id: string;
let vol2: SupabaseClient;

async function newVolunteer(name: string) {
  const email = syntheticEmail('vol.e3');
  const password = syntheticPassword();
  const id = await createAuthUser(env, email, password);
  const { error } = await manager.rpc('team_register_member', {
    p_user_id: id,
    p_display_name: name,
    p_role: 'volunteer',
  });
  if (error) throw error;
  const { client } = await signedInClient(env, email, password);
  return { id, client };
}

async function createAnimal(client: SupabaseClient, name = 'Animal E3') {
  const { data, error } = await client.rpc('animal_create', { p_name: name, p_species: 'dog' });
  if (error) throw error;
  return data as string;
}

async function animal(id: string) {
  const { data, error } = await manager.rpc('animal_get', { p_animal_id: id });
  if (error) throw error;
  return (data as Array<Record<string, unknown> & { version: number }>)[0]!;
}

async function publication(client: SupabaseClient, id: string) {
  const { data, error } = await client.rpc('publication_get', { p_animal_id: id });
  if (error) throw error;
  return (
    data as Array<
      Record<string, unknown> & { version: number; animal_version: number; published: boolean; photo_ids: string[] }
    >
  )[0]!;
}

async function uploadPhoto(animalId: string) {
  const form = new FormData();
  form.set('animal_id', animalId);
  form.set('file', new Blob([Buffer.from(makePng(8, 6))], { type: 'image/png' }), 'foto.png');
  const res = await fetch(`${env.apiUrl}/functions/v1/animal-photos`, {
    method: 'POST',
    headers: { apikey: env.publishableKey, Authorization: `Bearer ${managerToken}` },
    body: form,
  });
  const json = (await res.json()) as { photo_id: string };
  return json.photo_id;
}

const key = () => crypto.randomUUID();

function pubPayload(photoIds: string[], extra: Record<string, unknown> = {}) {
  return {
    adoption_available: true,
    published: true,
    public_name: 'Nome Público',
    species: 'dog',
    sex: 'unknown',
    age_group: 'adult',
    coat: null,
    description: 'Descrição pública aprovada.',
    photo_ids: photoIds,
    ...extra,
  };
}

/** Animal publicado e elegível, com uma foto. */
async function publishedAnimal(name = 'Publicado') {
  const id = await createAnimal(manager, name);
  const photo = await uploadPhoto(id);
  const { error } = await manager.rpc('publication_set', {
    p_animal_id: id,
    p_payload: pubPayload([photo]),
    // Token de concorrência da publicação: versão do animal (recém-cadastrado: 1).
    p_expected_version: 1,
    p_request_key: key(),
  });
  if (error) throw error;
  return { id, photo };
}

async function transition(requestId: string, status: string, reason: string | null = null, client = manager) {
  const { data: list } = await manager.rpc('adoption_request_list', {});
  const req = (list as Array<{ id: string; version: number }>).find((r) => r.id === requestId)!;
  return client.rpc('adoption_request_transition', {
    p_request_id: requestId,
    p_expected_version: req.version,
    p_status: status,
    p_reason: reason,
  });
}

async function approvedRequest(animalId: string, name = 'Interessado Fictício') {
  const id = receiveInterest(animalId, { name, email: 'interessado@exemplo.test', message: 'Tenho quintal.' });
  expect((await transition(id, 'in_review')).error).toBeNull();
  expect((await transition(id, 'approved')).error).toBeNull();
  const { data } = await manager.rpc('adoption_request_list', { p_animal_id: animalId });
  return (data as Array<{ id: string; version: number }>).find((r) => r.id === id)!;
}

const adoptionPayload = (extra: Record<string, unknown> = {}) => ({
  adopter_name: 'Adotante Fictício',
  adopter_contact: 'adotante@exemplo.test',
  effective_on: '2026-12-01',
  ...extra,
});

beforeAll(async () => {
  const m = await signedInClient(env, managerCreds.email, managerCreds.password);
  manager = m.client;
  managerToken = m.session.access_token;
  const v1 = await newVolunteer('Voluntária E3');
  vol1 = v1.client;
  vol1Id = v1.id;
  vol2 = (await newVolunteer('Voluntário E3 B')).client;
});

describe('superfície e papéis (T07/T10)', () => {
  it('anônimo não alcança as RPCs; cliente não faz DML nas tabelas novas', async () => {
    const anon = anonClient(env);
    expect((await anon.rpc('approval_list', {})).error).not.toBeNull();
    expect((await anon.rpc('adoption_request_list', {})).error).not.toBeNull();
    expect((await anon.rpc('adoption_list', {})).error).not.toBeNull();
    for (const table of ['approvals', 'adoptions', 'adoption_requests', 'animal_publications', 'idempotency_keys']) {
      const { error } = await vol1.from(table).insert({});
      expect(error).not.toBeNull();
    }
  });

  it('voluntário não executa comandos diretos nem decide; gestor não submete para si', async () => {
    const id = await createAnimal(vol1);
    expect(
      (await vol1.rpc('animal_confirm_death', { p_animal_id: id, p_payload: {}, p_request_key: key() })).error?.message,
    ).toBe('not_authorized');
    expect(
      (
        await vol1.rpc('adoption_confirm', {
          p_animal_id: id,
          p_payload: adoptionPayload(),
          p_request_version: null,
          p_request_key: key(),
        })
      ).error?.message,
    ).toBe('not_authorized');
    expect(
      (
        await vol1.rpc('publication_set', {
          p_animal_id: id,
          p_payload: pubPayload([]),
          p_expected_version: 0,
          p_request_key: key(),
        })
      ).error?.message,
    ).toBe('not_authorized');
    expect(
      (
        await manager.rpc('approval_submit', {
          p_operation_type: 'death',
          p_animal_id: id,
          p_payload: {},
          p_request_key: key(),
        })
      ).error?.message,
    ).toBe('not_authorized');
    const { data: approvalId } = await vol1.rpc('approval_submit', {
      p_operation_type: 'death',
      p_animal_id: id,
      p_payload: {},
      p_request_key: key(),
    });
    expect((await vol1.rpc('approval_decide', { p_approval_id: approvalId, p_approve: true })).error?.message).toBe(
      'not_authorized',
    );
  });
});

describe('óbito e suspensão preventiva (RF-05, RN-06, T03)', () => {
  it('proposta suspende exposição sem confirmar; rejeição e cancelamento mantêm a suspensão', async () => {
    const { id } = await publishedAnimal('Óbito proposto');
    const { data: approvalId, error } = await vol1.rpc('approval_submit', {
      p_operation_type: 'death',
      p_animal_id: id,
      p_payload: { occurred_on: '2026-12-02', cause: null, notes: 'Encontrado sem vida (fictício)' },
      p_request_key: key(),
    });
    expect(error).toBeNull();
    let a = await animal(id);
    expect(a).toMatchObject({ care_status: 'in_care', publication_suspended: true });
    expect((await publication(manager, id)).published).toBe(false);
    // Novo interesse bloqueado durante a pendência.
    expect(() => receiveInterest(id, { name: 'Bloqueado', email: 'b@exemplo.test' })).toThrow(/animal_not_eligible/);

    expect((await manager.rpc('approval_decide', { p_approval_id: approvalId, p_approve: false })).error?.message).toBe(
      'invalid_reason',
    );
    expect(
      (
        await manager.rpc('approval_decide', {
          p_approval_id: approvalId,
          p_approve: false,
          p_reason: 'Animal localizado vivo',
        })
      ).error,
    ).toBeNull();
    a = await animal(id);
    expect(a).toMatchObject({ care_status: 'in_care', publication_suspended: true });

    // Elegibilidade atual (RN-06): condição grave impede remover a suspensão.
    localSql(`update app_private.animals set health_condition = 'critical' where id = '${id}'`);
    a = await animal(id);
    expect(
      (
        await manager.rpc('animal_lift_suspension', {
          p_animal_id: id,
          p_expected_version: a.version,
          p_reason: 'Tentativa com condição grave',
        })
      ).error?.message,
    ).toBe('animal_not_eligible');
    localSql(`update app_private.animals set health_condition = 'stable' where id = '${id}'`);
    a = await animal(id);

    // Remoção explícita da suspensão pelo gestor: exige motivo, não republica.
    expect(
      (await manager.rpc('animal_lift_suspension', { p_animal_id: id, p_expected_version: a.version, p_reason: ' ' }))
        .error?.message,
    ).toBe('invalid_reason');
    expect(
      (await vol1.rpc('animal_lift_suspension', { p_animal_id: id, p_expected_version: a.version, p_reason: 'x' }))
        .error?.message,
    ).toBe('not_authorized');
    expect(
      (
        await manager.rpc('animal_lift_suspension', {
          p_animal_id: id,
          p_expected_version: a.version,
          p_reason: 'Elegibilidade revalidada',
        })
      ).error,
    ).toBeNull();
    expect((await animal(id)).publication_suspended).toBe(false);
    expect((await publication(manager, id)).published).toBe(false);

    // Cancelamento pelo próprio voluntário: suspensão volta a valer e permanece.
    const { data: second } = await vol1.rpc('approval_submit', {
      p_operation_type: 'death',
      p_animal_id: id,
      p_payload: {},
      p_request_key: key(),
    });
    expect((await vol2.rpc('approval_cancel', { p_approval_id: second, p_reason: 'x' })).error?.message).toBe(
      'approval_not_found',
    );
    expect(
      (await vol1.rpc('approval_cancel', { p_approval_id: second, p_reason: 'Enviado por engano' })).error,
    ).toBeNull();
    a = await animal(id);
    expect(a.publication_suspended).toBe(true);
  });

  it('suspensão não é removida com pendência de óbito; aprovação confirma óbito e encerra interesses', async () => {
    const { id } = await publishedAnimal('Óbito aprovado');
    const interest = receiveInterest(id, { name: 'Interessada', phone: '+5511999990000' });
    const { data: approvalId } = await vol1.rpc('approval_submit', {
      p_operation_type: 'death',
      p_animal_id: id,
      p_payload: { cause: 'Atropelamento (fictício)' },
      p_request_key: key(),
    });
    const a = await animal(id);
    expect(
      (
        await manager.rpc('animal_lift_suspension', {
          p_animal_id: id,
          p_expected_version: a.version,
          p_reason: 'Tentativa',
        })
      ).error?.message,
    ).toBe('pending_conflict');
    expect((await manager.rpc('approval_decide', { p_approval_id: approvalId, p_approve: true })).error).toBeNull();
    expect(await animal(id)).toMatchObject({ care_status: 'deceased', adoption_available: false });
    const { data: reqs } = await manager.rpc('adoption_request_list', { p_animal_id: id });
    expect((reqs as Array<{ id: string; status: string }>).find((r) => r.id === interest)?.status).toBe('closed');
    // Dupla decisão: a repetição não produz novo efeito; decisão oposta é recusada.
    expect((await manager.rpc('approval_decide', { p_approval_id: approvalId, p_approve: true })).error).toBeNull();
    expect(
      (await manager.rpc('approval_decide', { p_approval_id: approvalId, p_approve: false, p_reason: 'tarde' })).error
        ?.message,
    ).toBe('approval_not_pending');
    const { data: history } = await manager.rpc('animal_history_list', { p_animal_id: id });
    expect((history as Array<{ event_type: string }>).filter((h) => h.event_type === 'deceased')).toHaveLength(1);
  });

  it('gestor confirma óbito diretamente, com idempotência; data futura é recusada', async () => {
    const id = await createAnimal(manager, 'Óbito direto');
    expect(
      (
        await manager.rpc('animal_confirm_death', {
          p_animal_id: id,
          p_payload: { occurred_on: '2099-01-01' },
          p_request_key: key(),
        })
      ).error?.message,
    ).toBe('invalid_occurred_on');
    const k = key();
    const first = await manager.rpc('animal_confirm_death', { p_animal_id: id, p_payload: {}, p_request_key: k });
    const again = await manager.rpc('animal_confirm_death', { p_animal_id: id, p_payload: {}, p_request_key: k });
    expect(first.error).toBeNull();
    expect(again.data).toBe(first.data);
    expect(
      (await manager.rpc('animal_confirm_death', { p_animal_id: id, p_payload: { cause: 'outra' }, p_request_key: k }))
        .error?.message,
    ).toBe('idempotency_key_reused');
    expect((await animal(id)).care_status).toBe('deceased');
  });
});

describe('pendências incompatíveis (RN-14, T07)', () => {
  it('óbito pendente bloqueia adoção e publicação, inclusive comandos diretos do gestor', async () => {
    const { id, photo } = await publishedAnimal('Incompatível');
    await vol1.rpc('approval_submit', {
      p_operation_type: 'death',
      p_animal_id: id,
      p_payload: {},
      p_request_key: key(),
    });
    expect(
      (
        await vol2.rpc('approval_submit', {
          p_operation_type: 'adoption',
          p_animal_id: id,
          p_payload: adoptionPayload(),
          p_request_key: key(),
        })
      ).error?.message,
    ).toBe('pending_conflict');
    expect(
      (
        await vol2.rpc('approval_submit', {
          p_operation_type: 'publication',
          p_animal_id: id,
          p_payload: pubPayload([photo]),
          p_request_key: key(),
          p_expected_version: 2,
        })
      ).error?.message,
    ).toBe('pending_conflict');
    expect(
      (
        await manager.rpc('adoption_confirm', {
          p_animal_id: id,
          p_payload: adoptionPayload(),
          p_request_version: null,
          p_request_key: key(),
        })
      ).error?.message,
    ).toBe('pending_conflict');
    expect(
      (await manager.rpc('animal_confirm_death', { p_animal_id: id, p_payload: {}, p_request_key: key() })).error
        ?.message,
    ).toBe('pending_conflict');
  });

  it('submissões concorrentes de óbito e adoção: exatamente uma é registrada', async () => {
    const id = await createAnimal(manager, 'Corrida');
    const results = await Promise.all([
      vol1.rpc('approval_submit', { p_operation_type: 'death', p_animal_id: id, p_payload: {}, p_request_key: key() }),
      vol2.rpc('approval_submit', {
        p_operation_type: 'adoption',
        p_animal_id: id,
        p_payload: adoptionPayload(),
        p_request_key: key(),
      }),
    ]);
    expect(results.filter((r) => r.error === null)).toHaveLength(1);
    expect(results.find((r) => r.error)?.error?.message).toMatch(/pending_conflict|animal_suspended/);
    const pending = localSql(
      `select count(*) from app_private.approvals where animal_id = '${id}' and status = 'pending'`,
    );
    expect(pending).toBe('1');
  });

  it('reenvio da mesma submissão não duplica; mesma chave com outro conteúdo é recusada', async () => {
    const id = await createAnimal(manager, 'Idempotente');
    const k = key();
    const a = await vol1.rpc('approval_submit', {
      p_operation_type: 'adoption',
      p_animal_id: id,
      p_payload: adoptionPayload(),
      p_request_key: k,
    });
    const b = await vol1.rpc('approval_submit', {
      p_operation_type: 'adoption',
      p_animal_id: id,
      p_payload: adoptionPayload(),
      p_request_key: k,
    });
    expect(a.error).toBeNull();
    expect(b.data).toBe(a.data);
    const c = await vol1.rpc('approval_submit', {
      p_operation_type: 'adoption',
      p_animal_id: id,
      p_payload: adoptionPayload({ adopter_name: 'Outro' }),
      p_request_key: k,
    });
    expect(c.error?.message).toBe('idempotency_key_reused');
  });

  it('envio com intenção distingue criação de reenvio e informa a situação observada (B-18)', async () => {
    const id = await createAnimal(manager, 'Intenção');
    const k = key();
    const submit = (client: SupabaseClient, requestKey: string, payload = adoptionPayload()) =>
      client.rpc('approval_submit_intent', {
        p_operation_type: 'adoption',
        p_animal_id: id,
        p_payload: payload,
        p_request_key: requestKey,
      });

    expect((await submit(anonClient(env), k)).error).not.toBeNull();
    expect((await submit(manager, k)).error?.message).toBe('not_authorized');

    const created = await submit(vol1, k);
    expect(created.error).toBeNull();
    expect(created.data).toEqual([{ approval_id: expect.any(String), replayed: false, status: 'pending' }]);
    const approvalId = created.data![0].approval_id;

    const replay = await submit(vol1, k);
    expect(replay.data).toEqual([{ approval_id: approvalId, replayed: true, status: 'pending' }]);
    expect((await submit(vol1, k, adoptionPayload({ adopter_name: 'Outro' }))).error?.message).toBe(
      'idempotency_key_reused',
    );

    expect(
      (await vol1.rpc('approval_cancel', { p_approval_id: approvalId, p_reason: 'Enviado por engano' })).error,
    ).toBeNull();
    const afterCancel = await submit(vol1, k);
    expect(afterCancel.data).toEqual([{ approval_id: approvalId, replayed: true, status: 'cancelled' }]);

    // Nova intenção legítima, com chave nova: outra proposta, registrada como criação.
    const fresh = await submit(vol1, key());
    expect(fresh.data?.[0]).toMatchObject({ replayed: false, status: 'pending' });
    expect(fresh.data?.[0].approval_id).not.toBe(approvalId);
  });

  it('envio com intenção sob concorrência: mesma chave, uma proposta; reenvio e decisão sem impasse (B-18)', async () => {
    for (let round = 0; round < 6; round++) {
      const id = await createAnimal(manager, `Concorrência ${round}`);
      const k = key();
      const submit = () =>
        vol1.rpc('approval_submit_intent', {
          p_operation_type: 'adoption',
          p_animal_id: id,
          p_payload: adoptionPayload(),
          p_request_key: k,
        });
      // Dois envios simultâneos da mesma chave: uma única proposta pendente, devolvida aos dois.
      const [a, b] = await Promise.all([submit(), submit()]);
      expect(a.error).toBeNull();
      expect(b.error).toBeNull();
      expect(b.data![0].approval_id).toBe(a.data![0].approval_id);
      expect([a.data![0].status, b.data![0].status]).toEqual(['pending', 'pending']);
      const approvalId = a.data![0].approval_id;

      // Reenvio simultâneo à rejeição do gestor: a resposta é coerente com a situação observada.
      const [replay, decision] = await Promise.all([
        submit(),
        manager.rpc('approval_decide', { p_approval_id: approvalId, p_approve: false, p_reason: 'Rejeição fictícia' }),
      ]);
      expect(decision.error).toBeNull();
      expect(replay.error).toBeNull();
      expect(replay.data![0]).toMatchObject({ approval_id: approvalId, replayed: true });
      expect(['pending', 'rejected']).toContain(replay.data![0].status);
      const after = await submit();
      expect(after.data).toEqual([{ approval_id: approvalId, replayed: true, status: 'rejected' }]);
      const count = Number(
        localSql(
          `select count(*) from app_private.approvals where animal_id = '${id}' and operation_type = 'adoption'`,
        ),
      );
      expect(count).toBe(1);
    }
  });
});

describe('publicação e disponibilidade (RF-06, RN-07, T04)', () => {
  it('snapshot não muda com edição interna; condição grave despublica e impede republicar', async () => {
    const { id, photo } = await publishedAnimal('Snapshot');
    const before = await publication(manager, id);
    expect(before).toMatchObject({ published: true, public_name: 'Nome Público', exposable: true });
    const a = await animal(id);
    const edit = await manager.rpc('animal_update', {
      p_animal_id: id,
      p_expected_version: a.version,
      p_name: 'Nome interno alterado',
      p_species: 'dog',
      p_sex: 'unknown',
      p_coat: null,
      p_estimated_birth_date: null,
      p_age_precision: null,
      p_intake_date: null,
      p_care_mode: 'unknown',
      p_health_condition: 'critical',
      p_location_notes: null,
      p_internal_notes: null,
      p_reason: 'Piora clínica',
    });
    expect(edit.error).toBeNull();
    const after = await publication(manager, id);
    expect(after).toMatchObject({ public_name: 'Nome Público', published: false, exposable: false });
    const retry = await manager.rpc('publication_set', {
      p_animal_id: id,
      p_payload: pubPayload([photo]),
      p_expected_version: after.animal_version,
      p_request_key: key(),
    });
    expect(retry.error?.message).toBe('animal_not_eligible');
  });

  it('valida conteúdo: foto obrigatória e do próprio animal, versão do animal', async () => {
    const id = await createAnimal(manager, 'Validação pública');
    const other = await publishedAnimal('Outro');
    const err = async (payload: Record<string, unknown>, version = 1) =>
      (
        await manager.rpc('publication_set', {
          p_animal_id: id,
          p_payload: payload,
          p_expected_version: version,
          p_request_key: key(),
        })
      ).error?.message;
    expect(await err(pubPayload([]))).toBe('publication_requires_photo');
    expect(await err(pubPayload([other.photo]))).toBe('invalid_photo_ids');
    expect(await err(pubPayload([other.photo], { published: true, adoption_available: false }))).toBe(
      'invalid_published',
    );
    expect(await err({ ...pubPayload([]), internal_notes: 'x' })).toBe('invalid_payload');
    expect(await err(pubPayload([], { age_group: 'puppy', published: false }))).toBe('invalid_age_group');
    const photo = await uploadPhoto(id);
    expect(await err(pubPayload([photo]), 5)).toBe('version_conflict');
    expect(await err(pubPayload([photo]))).toBeUndefined();
  });

  it('proposta de publicação do voluntário não altera o snapshot até a aprovação; proposta obsoleta é recusada', async () => {
    const { id, photo } = await publishedAnimal('Proposta pública');
    const { data: approvalId } = await vol1.rpc('approval_submit', {
      p_operation_type: 'publication',
      p_animal_id: id,
      p_payload: pubPayload([photo], { public_name: 'Nome sugerido' }),
      p_request_key: key(),
      p_expected_version: 2,
    });
    expect((await publication(manager, id)).public_name).toBe('Nome Público');
    const { data: detail } = await manager.rpc('approval_get', { p_approval_id: approvalId });
    expect(
      (detail as Array<{ current_state: { publication: { public_name: string } } }>)[0]!.current_state.publication
        .public_name,
    ).toBe('Nome Público');
    expect((await manager.rpc('approval_decide', { p_approval_id: approvalId, p_approve: true })).error).toBeNull();
    expect((await publication(manager, id)).public_name).toBe('Nome sugerido');

    // Proposta cujo estado observado mudou depois da submissão: conflito, segue pendente.
    const { data: stale } = await vol1.rpc('approval_submit', {
      p_operation_type: 'publication',
      p_animal_id: id,
      p_payload: pubPayload([photo], { description: 'Versão do voluntário' }),
      p_request_key: key(),
      p_expected_version: 3,
    });
    // O gestor não pode alterar diretamente enquanto há proposta pendente (incompatível).
    const current = await publication(manager, id);
    expect(
      (
        await manager.rpc('publication_set', {
          p_animal_id: id,
          p_payload: pubPayload([photo]),
          p_expected_version: current.version,
          p_request_key: key(),
        })
      ).error?.message,
    ).toBe('pending_conflict');
    // Mudança por outra via (condição grave despublica e incrementa a versão do animal).
    localSql(`update app_private.animals set health_condition = 'critical' where id = '${id}'`);
    expect((await manager.rpc('approval_decide', { p_approval_id: stale, p_approve: true })).error?.message).toBe(
      'approval_stale',
    );
    const { data: still } = await manager.rpc('approval_list', { p_status: 'pending', p_animal_id: id });
    expect(still).toHaveLength(1);
  });
});

describe('versão observada pelo autor (04 §4.1)', () => {
  it('proposta preenchida sobre snapshot ou solicitação já alterados é recusada na submissão', async () => {
    const { id, photo } = await publishedAnimal('Versão observada');
    const submit = (type: string, payload: Record<string, unknown>, version?: number | null) =>
      vol1.rpc('approval_submit', {
        p_operation_type: type,
        p_animal_id: id,
        p_payload: payload,
        p_request_key: key(),
        ...(version === undefined ? {} : { p_expected_version: version as number }),
      });
    // Formulário aberto antes da edição do gestor (versão 0 → snapshot já na versão 1).
    expect((await submit('publication', pubPayload([photo]), 0)).error?.message).toBe('version_conflict');
    expect((await submit('publication', pubPayload([photo]))).error?.message).toBe('invalid_expected_version');
    expect((await submit('death', {}, 3)).error?.message).toBe('invalid_expected_version');
    expect((await submit('adoption', adoptionPayload(), 1)).error?.message).toBe('invalid_expected_version');
    const req = await approvedRequest(id, 'Outra Pessoa Fictícia');
    expect((await submit('adoption', adoptionPayload({ request_id: req.id }))).error?.message).toBe(
      'invalid_expected_version',
    );
    expect((await submit('adoption', adoptionPayload({ request_id: req.id }), req.version - 1)).error?.message).toBe(
      'version_conflict',
    );
    expect(localSql(`select count(*) from app_private.approvals where animal_id = '${id}'`)).toBe('0');
  });

  it('arquivar e restaurar invalida formulário de publicação aberto antes (disponibilidade forçada)', async () => {
    const id = await createAnimal(manager, 'Arquivo e disponibilidade');
    // Disponível, sem publicar (snapshot despublicado).
    expect(
      (
        await manager.rpc('publication_set', {
          p_animal_id: id,
          p_payload: pubPayload([], { published: false }),
          p_expected_version: 1,
          p_request_key: key(),
        })
      ).error,
    ).toBeNull();
    const observed = await publication(vol1, id);
    expect(observed.adoption_available).toBe(true);
    for (const archived of [true, false]) {
      const a = await animal(id);
      const { error } = await manager.rpc('animal_set_archived', {
        p_animal_id: id,
        p_archived: archived,
        p_expected_version: a.version,
        p_reason: archived ? 'Arquivado (fictício)' : 'Restaurado (fictício)',
      });
      expect(error).toBeNull();
    }
    expect((await animal(id)).adoption_available).toBe(false);
    const stale = await vol1.rpc('approval_submit', {
      p_operation_type: 'publication',
      p_animal_id: id,
      p_payload: pubPayload([], { published: false }),
      p_request_key: key(),
      p_expected_version: observed.animal_version,
    });
    expect(stale.error?.message).toBe('version_conflict');
  });

  it('reenvio de submissão já registrada devolve a pendência mesmo após o arquivamento do animal', async () => {
    const id = await createAnimal(manager, 'Replay arquivado');
    const k = key();
    const args = { p_operation_type: 'adoption', p_animal_id: id, p_payload: adoptionPayload(), p_request_key: k };
    const first = await vol1.rpc('approval_submit', args);
    expect(first.error).toBeNull();
    const a = await animal(id);
    expect(
      (
        await manager.rpc('animal_set_archived', {
          p_animal_id: id,
          p_archived: true,
          p_expected_version: a.version,
          p_reason: 'Transferido (fictício)',
        })
      ).error,
    ).toBeNull();
    const again = await vol1.rpc('approval_submit', args);
    expect(again.error).toBeNull();
    expect(again.data).toBe(first.data);
    // Nova intenção no animal arquivado continua recusada.
    expect((await vol1.rpc('approval_submit', { ...args, p_request_key: key() })).error?.message).toBe(
      'animal_archived',
    );
  });
});

describe('solicitações de interesse (RF-07, RN-08)', () => {
  it('transições permitidas, motivo obrigatório, reabertura só pelo gestor, versão conferida', async () => {
    const { id } = await publishedAnimal('Interesses');
    const r = receiveInterest(id, { name: 'Pessoa Fictícia', email: 'pessoa@exemplo.test' });
    expect((await transition(r, 'approved')).error?.message).toBe('invalid_transition');
    expect((await transition(r, 'rejected')).error?.message).toBe('invalid_reason');
    expect((await transition(r, 'in_review', null, vol1)).error).toBeNull();
    expect((await transition(r, 'rejected', 'Sem retorno', vol1)).error).toBeNull();
    expect((await transition(r, 'in_review', 'Retomado', vol1)).error?.message).toBe('invalid_transition');
    expect((await transition(r, 'in_review', null)).error?.message).toBe('invalid_reason');
    expect((await transition(r, 'in_review', 'Contato retomado')).error).toBeNull();
    const stale = await manager.rpc('adoption_request_transition', {
      p_request_id: r,
      p_expected_version: 1,
      p_status: 'approved',
    });
    expect(stale.error?.message).toBe('version_conflict');
    // Voluntário vê os contatos mínimos necessários à análise.
    const { data } = await vol1.rpc('adoption_request_list', { p_animal_id: id });
    expect((data as Array<{ email: string }>)[0]!.email).toBe('pessoa@exemplo.test');
    // Animal não publicado não recebe interesse.
    const hidden = await createAnimal(manager, 'Não publicado');
    expect(() => receiveInterest(hidden, { name: 'X', email: 'x@exemplo.test' })).toThrow(/animal_not_eligible/);
    expect(() => receiveInterest(id, { name: 'Sem contato' })).toThrow(/invalid_contact/);
  });
});

describe('adoções (RF-08, RN-09, T05)', () => {
  it('gestor efetiva por solicitação aprovada: animal adotado, interesses encerrados, snapshot despublicado', async () => {
    const { id } = await publishedAnimal('Adoção direta');
    const req = await approvedRequest(id);
    const other = receiveInterest(id, { name: 'Outra pessoa', email: 'outra@exemplo.test' });
    const k = key();
    const args = {
      p_animal_id: id,
      p_payload: adoptionPayload({ request_id: req.id }),
      p_request_version: req.version,
      p_request_key: k,
    };
    const first = await manager.rpc('adoption_confirm', args);
    expect(first.error).toBeNull();
    const again = await manager.rpc('adoption_confirm', args);
    expect(again.data).toBe(first.data);
    expect(await animal(id)).toMatchObject({ care_status: 'adopted', adoption_available: false });
    expect((await publication(manager, id)).published).toBe(false);
    const { data: reqs } = await manager.rpc('adoption_request_list', { p_animal_id: id });
    const statuses = Object.fromEntries((reqs as Array<{ id: string; status: string }>).map((x) => [x.id, x.status]));
    expect(statuses[req.id]).toBe('closed');
    expect(statuses[other]).toBe('closed');
    // Voluntário: a adoção não aponta a solicitação e os encerramentos são indistinguíveis.
    const { data: volAdoptions } = await vol1.rpc('adoption_list', { p_animal_id: id });
    expect((volAdoptions as Array<Record<string, unknown>>)[0]).toMatchObject({ request_id: null, from_request: null });
    const { data: mgrAdoptions } = await manager.rpc('adoption_list', { p_animal_id: id });
    expect((mgrAdoptions as Array<Record<string, unknown>>)[0]).toMatchObject({
      request_id: req.id,
      from_request: true,
    });
    const { data: volReqs } = await vol1.rpc('adoption_request_list', { p_animal_id: id });
    const reasons = new Set((volReqs as Array<{ decision_reason: string }>).map((x) => x.decision_reason));
    expect([...reasons]).toEqual(['Animal adotado']);
    expect(localSql(`select count(*) from app_private.adoptions where animal_id = '${id}'`)).toBe('1');

    // Arquivamento bloqueado com adoção ativa.
    const a = await animal(id);
    expect(
      (
        await manager.rpc('animal_set_archived', {
          p_animal_id: id,
          p_archived: true,
          p_expected_version: a.version,
          p_reason: 'Teste',
        })
      ).error?.message,
    ).toBe('active_adoption');
  });

  it('versão da solicitação alterada após a submissão gera conflito sem efeito', async () => {
    const { id } = await publishedAnimal('Versão da solicitação');
    const req = await approvedRequest(id);
    const { data: approvalId } = await vol1.rpc('approval_submit', {
      p_operation_type: 'adoption',
      p_animal_id: id,
      p_payload: adoptionPayload({ request_id: req.id }),
      p_request_key: key(),
      p_expected_version: req.version,
    });
    // Correção da solicitação pelo gestor (volta para análise e é reaprovada): nova versão.
    expect((await transition(req.id, 'in_review', 'Conferir contato')).error).toBeNull();
    expect((await transition(req.id, 'approved')).error).toBeNull();
    expect((await manager.rpc('approval_decide', { p_approval_id: approvalId, p_approve: true })).error?.message).toBe(
      'approval_stale',
    );
    expect((await animal(id)).care_status).toBe('in_care');
    expect(
      (
        await manager.rpc('adoption_confirm', {
          p_animal_id: id,
          p_payload: adoptionPayload({ request_id: req.id }),
          p_request_version: req.version,
          p_request_key: key(),
        })
      ).error?.message,
    ).toBe('pending_conflict');
  });

  it('proposta do voluntário aprovada preserva autor original e gestor confirmador; voluntário não vê o adotante', async () => {
    const id = await createAnimal(vol1, 'Adoção externa');
    const { data: approvalId, error } = await vol1.rpc('approval_submit', {
      p_operation_type: 'adoption',
      p_animal_id: id,
      p_payload: adoptionPayload(),
      p_request_key: key(),
    });
    expect(error).toBeNull();
    expect((await animal(id)).care_status).toBe('in_care');
    const { data: adoptionId, error: decideError } = await manager.rpc('approval_decide', {
      p_approval_id: approvalId,
      p_approve: true,
    });
    expect(decideError).toBeNull();
    const { data: full } = await manager.rpc('adoption_list', { p_animal_id: id });
    expect((full as Array<Record<string, unknown>>)[0]).toMatchObject({
      id: adoptionId,
      adopter_name: 'Adotante Fictício',
      created_by_name: 'Voluntária E3',
      confirmed_by_name: 'Gestor Integração',
      source_approval_id: approvalId,
    });
    const { data: limited } = await vol2.rpc('adoption_list', { p_animal_id: id });
    expect((limited as Array<Record<string, unknown>>)[0]).toMatchObject({
      adopter_name: null,
      adopter_contact: null,
      request_id: null,
      from_request: null,
    });
    // Depois da decisão, nem o autor voluntário recebe os dados do adotante na proposta.
    const { data: authorView } = await vol1.rpc('approval_get', { p_approval_id: approvalId });
    expect((authorView as Array<{ payload: Record<string, unknown> }>)[0]!.payload).not.toHaveProperty('adopter_name');
    expect((authorView as Array<{ payload: Record<string, unknown> }>)[0]!.payload).not.toHaveProperty(
      'adopter_contact',
    );
    const { data: managerView } = await manager.rpc('approval_get', { p_approval_id: approvalId });
    expect((managerView as Array<{ payload: Record<string, unknown> }>)[0]!.payload).toMatchObject({
      adopter_name: 'Adotante Fictício',
    });
    // Voluntário só vê as próprias pendências.
    const { data: own } = await vol2.rpc('approval_list', {});
    expect((own as Array<{ id: string }>).some((x) => x.id === approvalId)).toBe(false);
    expect((await vol2.rpc('approval_get', { p_approval_id: approvalId })).error?.message).toBe('approval_not_found');
    const { data: mine } = await vol1.rpc('approval_get', { p_approval_id: approvalId });
    expect((mine as Array<{ status: string; submitted_by: string }>)[0]).toMatchObject({
      status: 'approved',
      submitted_by: vol1Id,
    });
  });

  it('confirmações concorrentes: só uma adoção ativa; decisões concorrentes da mesma pendência: um único efeito', async () => {
    const id = await createAnimal(manager, 'Concorrência de adoção');
    const results = await Promise.all(
      [1, 2].map((n) =>
        manager.rpc('adoption_confirm', {
          p_animal_id: id,
          p_payload: adoptionPayload({ adopter_name: `Adotante ${n}` }),
          p_request_version: null,
          p_request_key: key(),
        }),
      ),
    );
    expect(results.filter((r) => r.error === null)).toHaveLength(1);
    expect(localSql(`select count(*) from app_private.adoptions where animal_id = '${id}'`)).toBe('1');

    const id2 = await createAnimal(manager, 'Decisão concorrente');
    const { data: approvalId } = await vol1.rpc('approval_submit', {
      p_operation_type: 'adoption',
      p_animal_id: id2,
      p_payload: adoptionPayload(),
      p_request_key: key(),
    });
    const decisions = await Promise.all(
      [1, 2].map(() => manager.rpc('approval_decide', { p_approval_id: approvalId, p_approve: true })),
    );
    expect(decisions.every((d) => d.error === null)).toBe(true);
    expect(localSql(`select count(*) from app_private.adoptions where animal_id = '${id2}'`)).toBe('1');
  });

  it('auditoria registra as operações sem dados pessoais de interessados e adotantes', async () => {
    const { data } = await manager.rpc('audit_list', {
      p_from: new Date(Date.now() - 3_600_000).toISOString(),
      p_limit: 200,
    });
    const text = JSON.stringify(data);
    expect(text).toContain('adoption.confirmed');
    expect(text).toContain('approval.approved');
    for (const pii of [
      'Adotante Fictício',
      'adotante@exemplo.test',
      'interessado@exemplo.test',
      'Interessado Fictício',
      '5511999990000',
    ]) {
      expect(text).not.toContain(pii);
    }
  });
});
