// E7 (T12, A-10): paginação no servidor de Pendências, Interesses, Adoções efetivadas e Auditoria.
// Com dados estáveis, percorrer as páginas não repete nem omite registro, o total é o do filtro e a
// ordem é a do contrato de cada lista. O conjunto de cada lista é isolado por um animal (ou entidade)
// só deste teste, montado por SQL: o que está em teste é a leitura paginada, não a criação. As datas
// são intercaladas e há um empate exato de ordenação na fronteira entre a 1ª e a 2ª página.
import type { SupabaseClient } from '@supabase/supabase-js';
import { beforeAll, describe, expect, inject, it } from 'vitest';
import { localSql } from '../support/local-sql';
import { createAuthUser, signedInClient, syntheticEmail, syntheticPassword } from '../support/local-supabase';

const env = inject('localEnv');
const managerCreds = inject('manager');

let manager: SupabaseClient;
let managerId: string;
let vol1: SupabaseClient;
let vol1Id: string;
let vol2: SupabaseClient;

const SIZE = 2;
const N = 7;
// Posições 1, 2 e 3 (0-based) empatam em todas as chaves de tempo e atravessam a fronteira da 1ª página.
const TIE = '2026-03-01 10:00:00+00';
const stamps = ['2026-03-02 08:00:00+00', TIE, TIE, TIE, '2026-02-27 08:00:00+00', '2026-02-28 08:00:00+00', '2026-02-26 08:00:00+00'];

async function newVolunteer(name: string) {
  const email = syntheticEmail('vol.t12');
  const password = syntheticPassword();
  const id = await createAuthUser(env, email, password);
  const { error } = await manager.rpc('team_register_member', { p_user_id: id, p_display_name: name, p_role: 'volunteer' });
  if (error) throw error;
  return { id, client: (await signedInClient(env, email, password)).client };
}

async function newAnimal(name: string) {
  const { data, error } = await manager.rpc('animal_create', { p_name: name, p_species: 'cat' });
  if (error) throw error;
  return data as string;
}

/** Ids inseridos, na ordem de `values`. */
function insertIds(sql: string): string[] {
  return localSql(`set session_replication_role = replica;\n${sql}`).split('\n').filter(Boolean);
}

/** Percorre as páginas até uma página vazia depois do fim; confere o total em cada linha. */
async function walk(client: SupabaseClient, fn: string, args: Record<string, unknown>, expectedTotal: number) {
  const pages: string[][] = [];
  for (let offset = 0; offset <= expectedTotal; offset += SIZE) {
    const { data, error } = await client.rpc(fn, { ...args, p_limit: SIZE, p_offset: offset });
    expect(error).toBeNull();
    const rows = data as Array<{ id: string; total_count: number }>;
    expect(rows.every((r) => Number(r.total_count) === expectedTotal)).toBe(true);
    pages.push(rows.map((r) => r.id));
  }
  return pages;
}

const byIdAsc = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
/** Ordem de contrato "carimbo desc, id asc", calculada sem a RPC. */
function expectedOrder(fixtures: Array<{ id: string; at: string }>) {
  return [...fixtures].sort((a, b) => b.at.localeCompare(a.at) || byIdAsc(a.id, b.id)).map((f) => f.id);
}
const chunk = (ids: string[]) => Array.from({ length: Math.ceil(ids.length / SIZE) + (ids.length % SIZE === 0 ? 1 : 0) }, (_, i) => ids.slice(i * SIZE, i * SIZE + SIZE));

beforeAll(async () => {
  const m = await signedInClient(env, managerCreds.email, managerCreds.password);
  manager = m.client;
  managerId = m.session.user.id;
  const v1 = await newVolunteer('Voluntária Paginação');
  vol1 = v1.client;
  vol1Id = v1.id;
  vol2 = (await newVolunteer('Voluntário Paginação B')).client;
});

describe('paginação no servidor (T12, A-10)', () => {
  it('Pendências: páginas na ordem do contrato, sem repetição nem omissão; voluntário vê só as suas', async () => {
    const animalId = await newAnimal('Paginação Pendências');
    const ids = insertIds(
      `insert into app_private.approvals (operation_type, animal_id, payload, status, submitted_by, submitted_at,
         decided_by, decided_at, decision_reason, request_key, request_fingerprint)
       select 'death', '${animalId}', '{}', 'cancelled', '${vol1Id}', s.at::timestamptz, '${vol1Id}', s.at::timestamptz,
              'Cancelada (fixture de paginação)', gen_random_uuid(), md5(s.n::text) || md5(s.at)
       from unnest(array['${stamps.join("','")}']) with ordinality s(at, n)
       order by s.n
       returning id;`,
    );
    expect(ids).toHaveLength(N);
    const expected = expectedOrder(ids.map((id, i) => ({ id, at: stamps[i]! })));
    const args = { p_animal_id: animalId };

    expect(await walk(manager, 'approval_list', args, N)).toEqual(chunk(expected));
    // A autora vê as mesmas páginas; outro voluntário não vê nenhuma.
    expect(await walk(vol1, 'approval_list', args, N)).toEqual(chunk(expected));
    const { data, error } = await vol2.rpc('approval_list', { ...args, p_limit: SIZE, p_offset: 0 });
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });

  it('Interesses: páginas na ordem do contrato, sem repetição nem omissão, também com filtro de situação', async () => {
    const animalId = await newAnimal('Paginação Interesses');
    const ids = insertIds(
      `insert into app_private.adoption_requests (animal_id, contact_name, email, message, status, decision_reason,
         privacy_notice_version, created_at, updated_at)
       select '${animalId}', 'Pessoa Paginação ' || s.n, 'paginacao' || s.n || '@exemplo.test', 'Mensagem fictícia',
              'received', null, '2026-12-v1', s.at::timestamptz, s.at::timestamptz
       from unnest(array['${stamps.join("','")}']) with ordinality s(at, n)
       order by s.n
       returning id;`,
    );
    const expected = expectedOrder(ids.map((id, i) => ({ id, at: stamps[i]! })));

    expect(await walk(manager, 'adoption_request_list', { p_animal_id: animalId }, N)).toEqual(chunk(expected));
    expect(await walk(vol1, 'adoption_request_list', { p_animal_id: animalId, p_status: 'received' }, N)).toEqual(
      chunk(expected),
    );
  });

  // B-27 (corrigida): antes, sem desempate único, a página seguinte podia repetir uma adoção e omitir
  // outra quando o plano mudava entre chamadas (plano genérico do PL/pgSQL a partir da 2ª rodada).
  it('Adoções efetivadas: com empate de data e de registro, nenhuma adoção se repete ou fica de fora (B-27)', async () => {
    const animalId = await newAnimal('Paginação Adoções');
    // Data de efeito intercalada; o empate (mesma data e mesmo registro) atravessa a fronteira. A 5ª adoção
    // tem a mesma data de efeito dos empatados, registro mais antigo e o menor id possível: sem a segunda
    // chave, ou com ela invertida, ela subiria para antes dos empatados.
    const effective = ['2026-03-02', '2026-03-01', '2026-03-01', '2026-03-01', '2026-03-01', '2026-02-28', '2026-02-26'];
    const fixedIds = ['', '', '', '', '00000000-0000-4000-8000-000000000b27', '', ''];
    const ids = insertIds(
      `insert into app_private.adoptions (id, animal_id, adopter_name, adopter_contact, effective_on, status, closed_on,
         closure_reason, created_at, created_by, confirmed_by)
       select coalesce(nullif(s.fid, '')::uuid, gen_random_uuid()), '${animalId}', 'Adotante Paginação ' || s.n,
              'adotante' || s.n || '@exemplo.test', s.eff::date, 'returned',
              s.eff::date, 'Retorno (fixture de paginação)', s.at::timestamptz, '${managerId}', '${managerId}'
       from unnest(array['${effective.join("','")}'], array['${stamps.join("','")}'], array['${fixedIds.join("','")}'])
            with ordinality s(eff, at, fid, n)
       order by s.n
       returning id;`,
    );
    expect(ids).toHaveLength(N);

    // Contrato: data de efeito desc, registro desc, id asc.
    const expected = ids
      .map((id, i) => ({ id, eff: effective[i]!, at: stamps[i]! }))
      .sort((a, b) => b.eff.localeCompare(a.eff) || b.at.localeCompare(a.at) || byIdAsc(a.id, b.id))
      .map((f) => f.id);
    // Três percursos por papel: a troca para o plano genérico acontece depois de algumas chamadas.
    for (const client of [manager, manager, manager, vol1, vol1, vol1]) {
      const pages = await walk(client, 'adoption_list', { p_animal_id: animalId }, N);
      const seen = pages.flat();
      expect(new Set(seen).size).toBe(seen.length);
      expect(pages).toEqual(chunk(expected));
    }
  });

  it('Financeiro: total do filtro (não da tabela), ordem do contrato e lançamentos fora do filtro ausentes', async () => {
    const animalId = await newAnimal('Paginação Financeiro');
    const otherId = await newAnimal('Paginação Financeiro (outro)');
    // Mesma data de efeito nas posições do empate: o desempate fica com confirmação e id.
    const effective = ['2026-03-02', '2026-03-01', '2026-03-01', '2026-03-01', '2026-02-27', '2026-02-28', '2026-02-26'];
    const categoryId = insertIds(
      `insert into app_private.financial_categories (kind, name, created_by, updated_by)
       values ('expense', 'Paginação T12 ${crypto.randomUUID().slice(0, 8)}', '${managerId}', '${managerId}') returning id;`,
    )[0]!;
    const insert = (target: string | null, eff: string[], at: string[]) =>
      insertIds(
        `insert into app_private.financial_entries (kind, category_id, animal_id, effective_on, description, amount, method,
           confirmed_at, created_by, confirmed_by)
         select 'expense', '${categoryId}',
                ${target === null ? 'null' : `'${target}'`}, s.eff::date, 'Paginação T12 ' || s.n, 10.5, 'pix',
                s.at::timestamptz, '${managerId}', '${managerId}'
         from unnest(array['${eff.join("','")}'], array['${at.join("','")}']) with ordinality s(eff, at, n)
         order by s.n
         returning id;`,
      );
    const ids = insert(animalId, effective, stamps);
    // Fora do filtro, nas mesmas datas: outro animal e despesa geral.
    insert(otherId, effective.slice(0, 3), stamps.slice(0, 3));
    insert(null, effective.slice(0, 2), stamps.slice(0, 2));
    const expected = ids
      .map((id, i) => ({ id, eff: effective[i]!, at: stamps[i]! }))
      .sort((a, b) => b.eff.localeCompare(a.eff) || b.at.localeCompare(a.at) || byIdAsc(a.id, b.id))
      .map((f) => f.id);

    expect(await walk(manager, 'finance_entry_list', { p_animal_id: animalId }, N)).toEqual(chunk(expected));
    // Período combinado com fronteiras exatas: 28/02 a 01/03, inclusive nas duas pontas. Ficam de fora 02/03
    // (depois do fim) e 27/02 e 26/02 (antes do início); entram os 3 empatados em 01/03 e o de 28/02.
    const inPeriod = expected.filter((id) => {
      const d = effective[ids.indexOf(id)]!;
      return d >= '2026-02-28' && d <= '2026-03-01';
    });
    expect(inPeriod).toHaveLength(4);
    expect(
      await walk(manager, 'finance_entry_list', { p_animal_id: animalId, p_from: '2026-02-28', p_to: '2026-03-01' }, 4),
    ).toEqual(chunk(inPeriod));
  });

  it('Auditoria: páginas na ordem do contrato, sem repetição nem omissão, e total do filtro', async () => {
    const entityId = crypto.randomUUID();
    const ids = insertIds(
      `insert into app_private.audit_events (actor_id, action, entity_type, entity_id, occurred_at, outcome, changes)
       select '${managerId}', 'animal.updated', 'animal', '${entityId}', s.at::timestamptz, 'success', '{}'
       from unnest(array['${stamps.join("','")}']) with ordinality s(at, n)
       order by s.n
       returning id;`,
    );
    const expected = expectedOrder(ids.map((id, i) => ({ id, at: stamps[i]! })));

    expect(await walk(manager, 'audit_list', { p_entity_id: entityId }, N)).toEqual(chunk(expected));
    // Período combinado com fronteiras exatas: início inclusivo no evento de 28/02 08:00 e fim exclusivo
    // no evento de 02/03 08:00, que fica de fora. Entram os 3 empatados e o de 28/02.
    const from = '2026-02-28 08:00:00+00';
    const to = '2026-03-02 08:00:00+00';
    const inPeriod = expected.filter((id) => {
      const at = stamps[ids.indexOf(id)]!;
      return at >= from && at < to;
    });
    expect(inPeriod).toHaveLength(4);
    expect(await walk(manager, 'audit_list', { p_entity_id: entityId, p_from: from, p_to: to }, 4)).toEqual(chunk(inPeriod));
  });
});
