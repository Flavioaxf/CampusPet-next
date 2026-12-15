// T12 (docs/18, D2 b): semente sintética de volume, com volume reduzido. O script do operador usa a
// mesma função (scripts/admin/pilot-seed.mjs). Confere que tudo passa pelas RPCs com a sessão do
// gestor, que o volume pedido é o criado, que repetir não duplica nada nem gera nova auditoria e que
// uma execução interrompida é completada. Nenhum animal sintético é publicado.
import type { SupabaseClient } from '@supabase/supabase-js';
import { beforeAll, describe, expect, inject, it } from 'vitest';
import { animalName, heavyName, seedVolume } from '../../scripts/admin/pilot-seed-lib.mjs';
import { localSql } from '../support/local-sql';
import { anonClient, signedInClient } from '../support/local-supabase';

const env = inject('localEnv');
const managerCreds = inject('manager');

let manager: SupabaseClient;

// Lançamentos só de julho a setembro de 2026: nenhuma outra suíte soma esse período, e o saldo
// acumulado conferido em finance.test.ts (até 2025) não é afetado.
const TODAY = '2026-09-30';
// Uma chamada por vez, para não somar carga ao stack local, onde travamentos intermitentes de 30 s
// já aparecem sem este arquivo (docs/16, P15.15). A concorrência da semente é testada sem rede em
// tests/unit/pilot-seed-lib.test.ts.
const SMALL = {
  animals: 6,
  eventsPerAnimal: 2,
  heavyEvents: 9,
  heavyHistory: 5,
  entries: 30,
  reversals: 2,
  years: 0.25,
};

const count = (sql: string) => Number(localSql(sql));

/** Cliente que passa a falhar depois de `limit` chamadas de RPC (queda de rede simulada). */
function failingAfter(client: SupabaseClient, limit: number): SupabaseClient {
  let calls = 0;
  return new Proxy(client, {
    get(target, prop, receiver) {
      if (prop !== 'rpc') return Reflect.get(target, prop, receiver);
      return (...args: Parameters<SupabaseClient['rpc']>) => {
        calls += 1;
        if (calls > limit) return Promise.resolve({ data: null, error: { message: 'queda simulada' } });
        return target.rpc(...args);
      };
    },
  });
}

// Lançamentos desta semente: a descrição leva a etiqueta da execução (a doação em dinheiro não tem
// categoria desde a B-34, então a categoria não serve mais para reconhecê-los).
function ofTag(tag: string) {
  return `e.description like '${tag.replaceAll("'", "''")} lançamento sintético %'`;
}

function counts(tag: string) {
  const prefix = `${tag} sintético`.replaceAll("'", "''");
  const heavy = heavyName(tag).replaceAll("'", "''");
  return {
    animals: count(`select count(*) from app_private.animals where name like '${prefix}%';`),
    events: count(`select count(*) from app_private.health_events e join app_private.animals a on a.id = e.animal_id
                   where a.name like '${prefix}%';`),
    heavyEvents:
      count(`select count(*) from app_private.health_events e join app_private.animals a on a.id = e.animal_id
                        where a.name = '${heavy}';`),
    heavyHistory:
      count(`select count(*) from app_private.animal_history h join app_private.animals a on a.id = h.animal_id
                         where a.name = '${heavy}' and h.event_type <> 'created';`),
    entries: count(`select count(*) from app_private.financial_entries e where ${ofTag(tag)};`),
    reversals: count(`select count(*) from app_private.financial_reversals r join app_private.financial_entries e
                      on e.id = r.entry_id where ${ofTag(tag)};`),
    published:
      count(`select count(*) from app_private.animal_publications p join app_private.animals a on a.id = p.animal_id
                      where a.name like '${prefix}%';`),
    audit: count('select count(*) from app_private.audit_events;'),
  };
}

beforeAll(async () => {
  manager = (await signedInClient(env, managerCreds.email, managerCreds.password)).client;
});

describe('semente sintética do T12 (volume reduzido)', () => {
  it('cria exatamente o volume pedido, pelas RPCs, sem publicar nada', async () => {
    const tag = `S${Date.now().toString(36)}`;
    const result = await seedVolume(manager, { tag, today: TODAY, volume: SMALL, concurrency: 1 });
    expect(result).toMatchObject({ animals: 6, heavyEvents: 9, heavyHistory: 5, entries: 30, reversals: 2 });
    const c = counts(tag);
    expect(c).toMatchObject({
      animals: 7,
      events: 6 * 2 + 9,
      heavyEvents: 9,
      heavyHistory: 5,
      entries: 30,
      reversals: 2,
      published: 0,
    });
    // Toda criação passou pelas RPCs, com o gestor como autor e auditoria.
    expect(
      count(`select count(*) from app_private.audit_events where actor_id = '${managerCreds.id}'
             and action = 'financial_entry.confirmed' and entity_id in (select e.id from app_private.financial_entries e
             where ${ofTag(tag)});`),
    ).toBe(30);

    // Repetir não duplica nada nem gera nova auditoria.
    const again = await seedVolume(manager, { tag, today: TODAY, volume: SMALL, concurrency: 1 });
    expect(again).toMatchObject({ animals: 6, heavyEvents: 9, heavyHistory: 5, entries: 30 });
    expect(counts(tag)).toEqual(c);
  });

  it('completa execuções interrompidas sem duplicar', async () => {
    const tag = `R${Date.now().toString(36)}`;
    // Quedas simuladas em fases diferentes: durante os eventos de saúde e no meio dos lançamentos.
    await expect(
      seedVolume(failingAfter(manager, 25), { tag, today: TODAY, volume: SMALL, concurrency: 1 }),
    ).rejects.toThrow('queda simulada');
    const afterFirst = counts(tag);
    expect(afterFirst.events).toBeLessThan(6 * 2 + 9);
    expect(afterFirst.entries).toBe(0);
    await expect(
      seedVolume(failingAfter(manager, 45), { tag, today: TODAY, volume: SMALL, concurrency: 1 }),
    ).rejects.toThrow('queda simulada');
    const afterSecond = counts(tag);
    expect(afterSecond.entries).toBeGreaterThan(0);
    expect(afterSecond.entries).toBeLessThan(30);

    const result = await seedVolume(manager, { tag, today: TODAY, volume: SMALL, concurrency: 1 });
    expect(result).toMatchObject({ animals: 6, heavyEvents: 9, heavyHistory: 5, entries: 30, reversals: 2 });
    expect(counts(tag)).toMatchObject({
      animals: 7,
      events: 6 * 2 + 9,
      heavyEvents: 9,
      heavyHistory: 5,
      entries: 30,
      reversals: 2,
    });
  });

  it('animal preexistente com o nome da semente, sem a marca: para sem criar nem alterar nada', async () => {
    for (const [i, nameOf] of [(t: string) => animalName(t, 1), heavyName].entries()) {
      const tag = `C${i}${Date.now().toString(36)}`;
      const { data: realId, error } = await manager.rpc('animal_create', {
        p_name: nameOf(tag),
        p_species: 'cat',
        p_care_mode: 'shelter',
        p_health_condition: 'stable',
      });
      if (error) throw error;
      const auditBefore = count('select count(*) from app_private.audit_events;');
      await expect(seedVolume(manager, { tag, today: TODAY, volume: SMALL, concurrency: 1 })).rejects.toThrow(
        'sem a marca desta semente',
      );
      expect(count(`select count(*) from app_private.health_events where animal_id = '${realId}';`)).toBe(0);
      expect(count(`select count(*) from app_private.animal_history where animal_id = '${realId}';`)).toBe(1);
      expect(count(`select version from app_private.animals where id = '${realId}';`)).toBe(1);
      expect(counts(tag)).toMatchObject({ animals: 1, entries: 0 });
      expect(count(`select count(*) from app_private.financial_categories where name like '${tag} %';`)).toBe(0);
      expect(count('select count(*) from app_private.audit_events;')).toBe(auditBefore);
    }
  });

  it('sem sessão de gestor, nada é criado', async () => {
    const tag = `N${Date.now().toString(36)}`;
    await expect(seedVolume(anonClient(env), { tag, today: TODAY, volume: SMALL, concurrency: 1 })).rejects.toThrow();
    expect(counts(tag)).toMatchObject({ animals: 0, entries: 0 });
  });
});
