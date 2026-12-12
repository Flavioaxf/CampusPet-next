// T12 (docs/18, D2 b): regras da semente sintética sem rede, com um banco falso em memória.
// Cobre o limite de concorrência, a parada na primeira falha, as chaves determinísticas e as datas.
// O comportamento contra o banco real fica em tests/integration/pilot-seed.test.ts.
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import {
  acquireRunLock,
  animalName,
  eventLabel,
  reversalIndexes,
  seedMarker,
  seedVolume,
  stableUuid,
} from '../../scripts/admin/pilot-seed-lib.mjs';

type Call = { fn: string; args: Record<string, unknown> };

function fakeClient(
  options: {
    failAt?: number;
    events?: Record<string, string[]>;
    existing?: { name: string; notes: string; archived?: boolean };
  } = {},
) {
  const calls: Call[] = [];
  let inFlight = 0;
  let maxInFlight = 0;
  const animals = new Map<string, { id: string; version: number; care_mode: string; health_condition: string }>();
  const events = new Map<string, string[]>(options.events ? Object.entries(options.events) : []);
  const history = new Map<string, number>();
  let seq = 0;
  const id = () => `00000000-0000-4000-8000-${String(++seq).padStart(12, '0')}`;

  async function rpc(fn: string, args: Record<string, unknown> = {}) {
    calls.push({ fn, args });
    if (options.failAt !== undefined && calls.length > options.failAt) {
      return { data: null, error: { message: 'queda simulada' } };
    }
    inFlight += 1;
    maxInFlight = Math.max(maxInFlight, inFlight);
    await new Promise((r) => setTimeout(r, 1));
    inFlight -= 1;
    switch (fn) {
      case 'finance_category_list':
        return { data: [], error: null };
      case 'animal_list':
        return { data: options.existing ? [{ id: 'pre', name: options.existing.name }] : [], error: null };
      case 'finance_category_create':
      case 'finance_entry_create':
      case 'finance_entry_reverse':
        return { data: id(), error: null };
      case 'animal_create': {
        const a = { id: id(), version: 1, care_mode: String(args.p_care_mode), health_condition: 'stable' };
        animals.set(a.id, a);
        return { data: a.id, error: null };
      }
      case 'health_event_create':
        events.set(String(args.p_animal_id), [
          ...(events.get(String(args.p_animal_id)) ?? []),
          String(args.p_description),
        ]);
        return { data: id(), error: null };
      case 'health_event_list':
        return {
          data: (events.get(String(args.p_animal_id)) ?? []).map((description) => ({ description })),
          error: null,
        };
      case 'animal_history_list':
        return {
          data: [
            { event_type: 'created' },
            ...Array.from({ length: history.get(String(args.p_animal_id)) ?? 0 }, () => ({
              event_type: 'care_mode_changed',
            })),
          ],
          error: null,
        };
      case 'animal_get': {
        if (args.p_animal_id === 'pre' && options.existing) {
          const e = options.existing;
          return {
            data: [{ id: 'pre', internal_notes: e.notes, archived_at: e.archived ? '2026-01-01' : null }],
            error: null,
          };
        }
        const a = animals.get(String(args.p_animal_id))!;
        return { data: [{ ...a, name: 'x', species: 'cat' }], error: null };
      }
      case 'animal_update': {
        const a = animals.get(String(args.p_animal_id))!;
        if (args.p_expected_version !== a.version) return { data: null, error: { message: 'version_conflict' } };
        let changes = 0;
        if (args.p_care_mode !== a.care_mode) changes += 1;
        if (args.p_health_condition !== a.health_condition) changes += 1;
        a.care_mode = String(args.p_care_mode);
        a.health_condition = String(args.p_health_condition);
        a.version += 1;
        history.set(a.id, (history.get(a.id) ?? 0) + changes);
        return { data: a.version, error: null };
      }
      default:
        return { data: null, error: { message: `rpc inesperada: ${fn}` } };
    }
  }
  return { client: { rpc } as unknown as SupabaseClient, calls, stats: () => ({ maxInFlight }) };
}

const VOLUME = {
  animals: 12,
  eventsPerAnimal: 2,
  heavyEvents: 7,
  heavyHistory: 5,
  entries: 40,
  reversals: 3,
  years: 2,
};

describe('semente sintética: regras sem rede', () => {
  it('respeita o limite de concorrência e cria o volume pedido', async () => {
    const fake = fakeClient();
    const result = await seedVolume(fake.client, { tag: 'U', today: '2026-06-30', volume: VOLUME, concurrency: 4 });
    expect(result).toMatchObject({ animals: 12, heavyEvents: 7, heavyHistory: 5, entries: 40, reversals: 3 });
    expect(fake.stats().maxInFlight).toBeGreaterThan(1);
    expect(fake.stats().maxInFlight).toBeLessThanOrEqual(4);
  });

  it('para de iniciar chamadas depois da primeira falha', async () => {
    const fake = fakeClient({ failAt: 30 });
    await expect(
      seedVolume(fake.client, { tag: 'U', today: '2026-06-30', volume: VOLUME, concurrency: 4 }),
    ).rejects.toThrow('queda simulada');
    // Só as chamadas já em andamento terminam; nenhuma fase seguinte começa.
    expect(fake.calls.length).toBeLessThanOrEqual(30 + 4);
    expect(fake.calls.some((c) => c.fn === 'finance_entry_create')).toBe(false);
  });

  it('chaves de idempotência determinísticas e únicas; datas no período, nunca no futuro', async () => {
    const fake = fakeClient();
    await seedVolume(fake.client, { tag: 'U', today: '2026-06-30', volume: VOLUME, concurrency: 4 });
    const entries = fake.calls.filter((c) => c.fn === 'finance_entry_create');
    const keys = entries.map((c) => c.args.p_request_key as string);
    expect(new Set(keys).size).toBe(40);
    expect(keys).toContain(stableUuid('campuspet-seed:U:entry:0'));
    expect(stableUuid('campuspet-seed:U:entry:0')).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
    const dates = entries.map((c) => (c.args.p_payload as { effective_on: string }).effective_on).sort();
    expect(dates.at(-1)! <= '2026-06-30').toBe(true);
    expect(dates[0]! >= '2024-06-30').toBe(true);
    // Só despesas podem ter animal; o estorno usa a data do próprio lançamento.
    for (const c of entries) {
      const p = c.args.p_payload as { kind: string; animal_id?: string };
      if (p.animal_id) expect(p.kind).toBe('expense');
    }
    const reversals = fake.calls.filter((c) => c.fn === 'finance_entry_reverse');
    expect(reversals).toHaveLength(3);
    reversalIndexes(40, 3).forEach((i) => {
      const entry = entries.find((c) => c.args.p_request_key === stableUuid(`campuspet-seed:U:entry:${i}`))!;
      const reversal = reversals.find((c) => c.args.p_request_key === stableUuid(`campuspet-seed:U:reversal:${i}`))!;
      expect(reversal.args.p_effective_on).toBe((entry.args.p_payload as { effective_on: string }).effective_on);
      expect((entry.args.p_payload as { kind: string }).kind).toBe('expense');
    });
  });

  it('reaproveita um animal só com a marca da semente e sem arquivamento', async () => {
    const mutating = [
      'animal_create',
      'animal_update',
      'health_event_create',
      'finance_category_create',
      'finance_entry_create',
    ];
    for (const existing of [
      { name: animalName('U', 1), notes: 'Animal cadastrado pela equipe.' },
      { name: animalName('U', 1), notes: `x ${seedMarker('U', 2)}` },
      { name: animalName('U', 1), notes: `x ${seedMarker('U', 1)}`, archived: true },
      { name: 'U sintético ficha pesada', notes: `x ${seedMarker('U', 1)}` },
    ]) {
      const fake = fakeClient({ existing });
      await expect(seedVolume(fake.client, { tag: 'U', today: '2026-06-30', volume: VOLUME })).rejects.toThrow(
        'sem a marca desta semente',
      );
      expect(fake.calls.filter((c) => mutating.includes(c.fn))).toHaveLength(0);
    }
    const ok = fakeClient({ existing: { name: animalName('U', 1), notes: `x ${seedMarker('U', 1)}` } });
    await expect(seedVolume(ok.client, { tag: 'U', today: '2026-06-30', volume: VOLUME })).resolves.toBeTruthy();
  });

  it('a escolha dos estornos cai sempre em despesas, também no volume do piloto', () => {
    const idx = reversalIndexes(5000, 50);
    expect(idx).toHaveLength(50);
    expect(idx.every((i) => i % 10 >= 4 && i % 10 <= 8)).toBe(true);
    expect(new Set(idx).size).toBe(50);
  });

  it('trava por etiqueta: a segunda execução simultânea é recusada até a primeira liberar', () => {
    const dir = mkdtempSync(join(tmpdir(), 'seed-lock-'));
    try {
      const release = acquireRunLock(dir, 'T12-abc123');
      expect(existsSync(join(dir, 'campuspet-seed-T12-abc123.lock'))).toBe(true);
      expect(() => acquireRunLock(dir, 'T12-abc123')).toThrow('parece em andamento');
      // Outra etiqueta não é afetada.
      acquireRunLock(dir, 'T12-def456')();
      release();
      expect(existsSync(join(dir, 'campuspet-seed-T12-abc123.lock'))).toBe(false);
      acquireRunLock(dir, 'T12-abc123')();
      expect(() => acquireRunLock(dir, '../fora')).toThrow('etiqueta inválida');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('retomada completa só os eventos ausentes, pelo número, sem repetir os já gravados', async () => {
    // Queda anterior: só os eventos 1 e 2 da ficha "pre" ficaram gravados (o 0 e o 3 faltam).
    const fake = fakeClient({
      existing: { name: animalName('U', 1), notes: `x ${seedMarker('U', 1)}` },
      events: { pre: [eventLabel(1), eventLabel(2), 'Evento da equipe, sem número'] },
    });
    await seedVolume(fake.client, { tag: 'U', today: '2026-06-30', volume: { ...VOLUME, eventsPerAnimal: 4 } });
    const created = fake.calls
      .filter((c) => c.fn === 'health_event_create' && c.args.p_animal_id === 'pre')
      .map((c) => c.args.p_description)
      .sort();
    expect(created).toEqual([eventLabel(0), eventLabel(3)]);
  });
});
