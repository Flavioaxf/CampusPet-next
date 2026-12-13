// Semente sintética de volume para a medição do T12 no aparelho real (docs/18, D2 b; docs/17, T12).
// Usada pelo script do operador (pilot-seed.mjs) e pelos testes de integração. Recebe um cliente
// autenticado como GESTOR com a chave publicável: tudo passa pelas mesmas RPCs da interface, com
// validação, auditoria e idempotência; nada é gravado direto nas tabelas.
//
// Retomável: rodar de novo com o mesmo gestor e a mesma etiqueta completa o que faltou, sem duplicar.
// - animais: localizados pelo nome (etiqueta + número) e só reaproveitados se tiverem a marca da semente
//   nas observações internas e não estiverem arquivados; sem a marca, nada é criado nem alterado;
// - eventos de saúde: cada um leva o próprio número na descrição, e só os ausentes são criados;
// - histórico da ficha pesada: contado antes de completar (cada edição confere a versão do animal);
// - lançamentos e estornos: chave de idempotência determinística (etiqueta + número), que o banco
//   guarda de forma durável por gestor.
import { createHash } from 'node:crypto';
import { closeSync, openSync, unlinkSync, writeSync } from 'node:fs';
import { join } from 'node:path';

/** Volume definido por escrito antes da execução (docs/18, D2 b). */
export const DEFAULT_VOLUME = Object.freeze({
  animals: 300,
  eventsPerAnimal: 4,
  heavyEvents: 600,
  heavyHistory: 500,
  entries: 5000,
  reversals: 50,
  years: 5,
});

const TZ = 'America/Fortaleza';
const SPECIES = ['dog', 'cat', 'dog', 'cat', 'other'];
const SEXES = ['male', 'female', 'unknown'];
const CARE = ['shelter', 'community', 'foster'];
const CATEGORIES = [
  // B-34: categoria de doação só para a doação material; a doação em dinheiro não tem categoria.
  ['donation', 'Doações materiais'],
  ['expense', 'Veterinário'],
  ['expense', 'Ração'],
  ['expense', 'Transporte'],
];
const METHODS = ['pix', 'cash', 'card', 'bank_transfer'];

export function institutionToday(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(now);
}

function daysBefore(today, n) {
  const [y, m, d] = today.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d - n)).toISOString().slice(0, 10);
}

/** UUID determinístico (formato v4) a partir de um texto: mesma etiqueta e número, mesma chave. */
export function stableUuid(text) {
  const h = createHash('sha256').update(text).digest('hex');
  const variant = ((parseInt(h[16], 16) & 0x3) | 0x8).toString(16);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${variant}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

export function animalName(tag, n) {
  return `${tag} sintético ${String(n).padStart(3, '0')}`;
}

export function heavyName(tag) {
  return `${tag} sintético ficha pesada`;
}

/** Marca de origem gravada nas observações internas: prova que o animal foi criado por esta semente. */
export function seedMarker(tag, n) {
  return `[semente ${stableUuid(`campuspet-seed:${tag}:animal:${n === 0 ? 'heavy' : n}`)}]`;
}

const TAG_PATTERN = /^[A-Za-z0-9-]{1,24}$/;

/**
 * Trava local por etiqueta: impede duas execuções simultâneas na mesma máquina, que poderiam contar os
 * mesmos eventos antes de criar e duplicá-los. Devolve a função que libera a trava, ou lança erro se
 * outra execução já a detém. Uma trava deixada por queda precisa ser apagada pelo operador.
 */
export function acquireRunLock(dir, tag) {
  if (!TAG_PATTERN.test(tag)) throw new Error('etiqueta inválida (letras, números e hífen, até 24).');
  const file = join(dir, `campuspet-seed-${tag}.lock`);
  let fd;
  try {
    fd = openSync(file, 'wx');
  } catch (e) {
    if (e.code === 'EEXIST') {
      throw new Error(
        `outra execução com a etiqueta ${tag} parece em andamento (trava ${file}). Se tiver certeza de que não, apague esse arquivo e repita.`,
      );
    }
    throw e;
  }
  writeSync(fd, `${process.pid}\n`);
  closeSync(fd);
  return () => {
    try {
      unlinkSync(file);
    } catch {
      // já removida
    }
  };
}

async function call(client, fn, args, what) {
  const { data, error } = await client.rpc(fn, args);
  if (error) throw new Error(`${what}: ${error.message}`);
  return data;
}

/** Executa tarefas com concorrência limitada; a primeira falha interrompe as demais. */
async function pool(tasks, concurrency) {
  let next = 0;
  let failure = null;
  async function worker() {
    while (failure === null && next < tasks.length) {
      const i = next++;
      try {
        await tasks[i]();
      } catch (e) {
        failure ??= e;
      }
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, concurrency) }, worker));
  if (failure) throw failure;
}

async function listByPrefix(client, prefix) {
  const found = new Map();
  for (let offset = 0; ; offset += 100) {
    const rows = await call(
      client,
      'animal_list',
      { p_search: prefix, p_archived: 'all', p_limit: 100, p_offset: offset },
      'listar animais',
    );
    for (const r of rows ?? []) if (r.name.startsWith(prefix)) found.set(r.name, r.id);
    if (!rows || rows.length < 100) return found;
  }
}

async function createAnimal(client, name, i, today, marker) {
  return call(
    client,
    'animal_create',
    {
      p_name: name,
      p_species: SPECIES[i % SPECIES.length],
      p_sex: SEXES[i % SEXES.length],
      p_coat: 'Pelagem fictícia',
      p_intake_date: daysBefore(today, 30 + (i % 900)),
      p_care_mode: CARE[i % CARE.length],
      p_health_condition: 'stable',
      p_location_notes: 'Setor fictício do campus.',
      p_internal_notes: `Registro sintético para medição de volume (T12). ${marker}`,
    },
    `cadastrar ${name}`,
  );
}

/** Descrição com o número do evento: identifica cada evento esperado na retomada. */
export function eventLabel(k) {
  return `Evento sintético ${k} (T12).`;
}
const EVENT_LABEL = /^Evento sintético (\d+) \(T12\)\.$/;

function healthEvent(animalId, k, today) {
  const base = {
    p_animal_id: animalId,
    p_occurred_on: daysBefore(today, 1 + ((k * 3) % 700)),
    p_description: eventLabel(k),
  };
  switch (k % 4) {
    case 0:
      return { ...base, p_event_type: 'vaccination', p_details: { vaccine_name: 'Vacina fictícia' } };
    case 1:
      return { ...base, p_event_type: 'deworming', p_details: { product_or_procedure: 'Vermífugo fictício' } };
    case 2:
      return { ...base, p_event_type: 'weight', p_details: { weight_kg: 3 + (k % 20) } };
    default:
      return { ...base, p_event_type: 'consultation', p_details: { reason: 'Rotina (fictícia)' } };
  }
}

/** Cria só os eventos esperados (0 a target-1) cujo número ainda não aparece na ficha. */
async function topUpEvents(client, animalId, target, today) {
  const existing = (await call(client, 'health_event_list', { p_animal_id: animalId }, 'listar eventos')) ?? [];
  const present = new Set();
  for (const e of existing) {
    const m = EVENT_LABEL.exec(e.description ?? '');
    if (m) present.add(Number(m[1]));
  }
  const tasks = [];
  for (let k = 0; k < target; k++) {
    if (!present.has(k)) {
      tasks.push(() => call(client, 'health_event_create', healthEvent(animalId, k, today), 'evento de saúde'));
    }
  }
  return tasks;
}

function entryPayload(tag, i, n, years, today, categories, animalIds) {
  const span = Math.round(years * 365);
  const effectiveOn = daysBefore(today, Math.floor(((n - 1 - i) * span) / n));
  const slot = i % 10;
  // A etiqueta na descrição identifica os lançamentos da execução, inclusive a doação em dinheiro, sem categoria (B-34).
  const base = { effective_on: effectiveOn, description: `${tag} lançamento sintético ${i + 1}` };
  if (slot <= 3) {
    return {
      ...base,
      kind: 'monetary_donation',
      amount: (20 + ((i * 37) % 480)).toFixed(2),
      method: METHODS[i % METHODS.length],
    };
  }
  if (slot <= 8) {
    const expenseCategory = ['Veterinário', 'Ração', 'Transporte'][i % 3];
    const payload = {
      ...base,
      kind: 'expense',
      category_id: categories[expenseCategory],
      amount: (15 + ((i * 53) % 385) + 0.9).toFixed(2),
      method: METHODS[(i + 1) % METHODS.length],
    };
    if (i % 3 === 0 && animalIds.length > 0) payload.animal_id = animalIds[i % animalIds.length];
    return payload;
  }
  return {
    ...base,
    kind: 'material_donation',
    category_id: categories['Doações materiais'],
    material_quantity: String(1 + (i % 9)),
    material_unit: 'saco',
    estimated_value: (40 + ((i * 11) % 160)).toFixed(2),
  };
}

/** Índices dos lançamentos estornados: despesas espalhadas pelo período, uma a cada `step`. */
export function reversalIndexes(entries, reversals) {
  if (reversals <= 0) return [];
  const step = Math.max(10, Math.floor(entries / reversals / 10) * 10);
  const out = [];
  for (let i = 5; i < entries && out.length < reversals; i += step) out.push(i);
  return out;
}

/**
 * Cria (ou completa) o volume sintético. `log` recebe mensagens curtas de andamento, sem dados
 * pessoais. Devolve as contagens do que existe ao final, para a evidência.
 */
export async function seedVolume(client, options = {}) {
  const tag = options.tag ?? 'T12';
  const volume = { ...DEFAULT_VOLUME, ...(options.volume ?? {}) };
  const concurrency = options.concurrency ?? 4;
  const log = options.log ?? (() => {});
  const today = options.today ?? institutionToday();
  if (!TAG_PATTERN.test(tag)) throw new Error('etiqueta inválida (letras, números e hífen, até 24).');
  const prefix = `${tag} sintético`;

  // Animais já existentes com os nomes da semente: só seguem se forem desta semente. A conferência vem
  // antes de qualquer criação ou alteração.
  const known = await listByPrefix(client, prefix);
  const expected = new Map([[heavyName(tag), 0]]);
  for (let n = 1; n <= volume.animals; n++) expected.set(animalName(tag, n), n);
  for (const [name, animalId] of known) {
    if (!expected.has(name)) continue;
    const rows = await call(client, 'animal_get', { p_animal_id: animalId }, `conferir ${name}`);
    const a = Array.isArray(rows) ? rows[0] : rows;
    if (!a || a.archived_at || !String(a.internal_notes ?? '').includes(seedMarker(tag, expected.get(name)))) {
      throw new Error(
        `já existe "${name}" sem a marca desta semente (ou arquivado); nada foi criado nem alterado. Use outra etiqueta.`,
      );
    }
  }

  // Categorias (reaproveitadas se já existirem com o mesmo nome; o nome leva a etiqueta da execução).
  const existingCats = (await call(client, 'finance_category_list', {}, 'listar categorias')) ?? [];
  const categories = {};
  for (const [kind, label] of CATEGORIES) {
    const name = `${tag} ${label}`;
    const found = existingCats.find((c) => c.name === name && c.kind === kind);
    categories[label] = found
      ? found.id
      : await call(client, 'finance_category_create', { p_kind: kind, p_name: name }, `categoria ${name}`);
  }

  // Animais típicos e ficha pesada.
  const animalIds = new Array(volume.animals);
  const fresh = new Set();
  const createTasks = [];
  for (let n = 1; n <= volume.animals; n++) {
    const name = animalName(tag, n);
    if (known.has(name)) {
      animalIds[n - 1] = known.get(name);
    } else {
      createTasks.push(async () => {
        animalIds[n - 1] = await createAnimal(client, name, n, today, seedMarker(tag, n));
        fresh.add(n - 1);
      });
    }
  }
  log(`animais: ${known.size} já existentes, ${createTasks.length} a criar`);
  await pool(createTasks, concurrency);

  let heavyId = known.get(heavyName(tag));
  if (!heavyId) heavyId = await createAnimal(client, heavyName(tag), 0, today, seedMarker(tag, 0));

  // Eventos de saúde: animais recém-criados começam do zero; os já existentes são conferidos.
  const eventTasks = [];
  for (let i = 0; i < volume.animals; i++) {
    if (fresh.has(i)) {
      for (let k = 0; k < volume.eventsPerAnimal; k++) {
        eventTasks.push(() =>
          call(client, 'health_event_create', healthEvent(animalIds[i], k, today), 'evento de saúde'),
        );
      }
    } else {
      eventTasks.push(...(await topUpEvents(client, animalIds[i], volume.eventsPerAnimal, today)));
    }
  }
  eventTasks.push(...(await topUpEvents(client, heavyId, volume.heavyEvents, today)));
  log(`eventos de saúde a criar: ${eventTasks.length}`);
  await pool(eventTasks, concurrency);

  // Histórico da ficha pesada: cada edição troca cuidado e condição (2 registros por edição).
  const history = (await call(client, 'animal_history_list', { p_animal_id: heavyId }, 'listar histórico')) ?? [];
  let changes = history.filter((h) => h.event_type !== 'created').length;
  log(`histórico da ficha pesada: ${changes} de ${volume.heavyHistory}`);
  while (changes < volume.heavyHistory) {
    const rows = await call(client, 'animal_get', { p_animal_id: heavyId }, 'ler ficha pesada');
    const a = Array.isArray(rows) ? rows[0] : rows;
    const both = volume.heavyHistory - changes >= 2;
    await call(
      client,
      'animal_update',
      {
        p_animal_id: heavyId,
        p_expected_version: a.version,
        p_name: a.name,
        p_species: a.species,
        p_sex: a.sex,
        p_coat: a.coat,
        p_estimated_birth_date: a.estimated_birth_date,
        p_age_precision: a.age_precision,
        p_intake_date: a.intake_date,
        p_care_mode: a.care_mode === 'shelter' ? 'foster' : 'shelter',
        p_health_condition: both ? (a.health_condition === 'stable' ? 'treatment' : 'stable') : a.health_condition,
        p_location_notes: a.location_notes,
        p_internal_notes: a.internal_notes,
        p_reason: 'Mudança sintética (T12)',
      },
      'editar ficha pesada',
    );
    changes += both ? 2 : 1;
  }

  // Lançamentos financeiros: chaves determinísticas tornam a repetição inofensiva.
  const entryIds = new Array(volume.entries);
  const entryTasks = [];
  for (let i = 0; i < volume.entries; i++) {
    entryTasks.push(async () => {
      entryIds[i] = await call(
        client,
        'finance_entry_create',
        {
          p_payload: entryPayload(tag, i, volume.entries, volume.years, today, categories, animalIds),
          p_request_key: stableUuid(`campuspet-seed:${tag}:entry:${i}`),
        },
        `lançamento ${i + 1}`,
      );
    });
  }
  log(`lançamentos: ${volume.entries} (repetidos não duplicam)`);
  await pool(entryTasks, concurrency);

  const reversalTasks = reversalIndexes(volume.entries, volume.reversals).map((i) => async () => {
    const payload = entryPayload(tag, i, volume.entries, volume.years, today, categories, animalIds);
    await call(
      client,
      'finance_entry_reverse',
      {
        p_entry_id: entryIds[i],
        p_effective_on: payload.effective_on,
        p_reason: 'Estorno sintético (T12)',
        p_request_key: stableUuid(`campuspet-seed:${tag}:reversal:${i}`),
      },
      `estorno do lançamento ${i + 1}`,
    );
  });
  log(`estornos: ${reversalTasks.length}`);
  await pool(reversalTasks, concurrency);

  const finalHistory = (await call(client, 'animal_history_list', { p_animal_id: heavyId }, 'listar histórico')) ?? [];
  const finalEvents = (await call(client, 'health_event_list', { p_animal_id: heavyId }, 'listar eventos')) ?? [];
  return {
    animals: animalIds.filter(Boolean).length,
    heavyAnimalId: heavyId,
    heavyEvents: finalEvents.length,
    heavyHistory: finalHistory.filter((h) => h.event_type !== 'created').length,
    entries: entryIds.filter(Boolean).length,
    reversals: reversalTasks.length,
  };
}
