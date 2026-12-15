// E4 (RF-09, RN-11, RN-12; T06, T10 parcial): gestão financeira com o token real de cada papel —
// precisão monetária, idempotência e concorrência, estornos, pendências financeiras na central da
// E3, totais oficiais e comprovantes pelo proxy autenticado. Invariantes internos (grants, imutabilidade,
// gatilhos) ficam no pgTAP (supabase/tests/database/04_finance.test.sql).
import type { SupabaseClient } from '@supabase/supabase-js';
import { beforeAll, describe, expect, inject, it } from 'vitest';
import { makeJpeg, makePng } from '../support/images';
import { cleanReceiptImage } from '../../src/lib/receipt-image';
import { localSql } from '../support/local-sql';
import { makePdf } from '../support/pdf';
import {
  anonClient,
  createAuthUser,
  signedInClient,
  syntheticEmail,
  syntheticPassword,
} from '../support/local-supabase';

const env = inject('localEnv');
const managerCreds = inject('manager');

type Actor = { id: string; client: SupabaseClient; token: string };
let manager: Actor;
let vol1: Actor;
let vol2: Actor;
const categories = { expense: '', donation: '', spare: '' };

const key = () => crypto.randomUUID();
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
const tomorrow = (() => {
  const [y, m, d] = today.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
})();

async function newVolunteer(name: string): Promise<Actor> {
  const email = syntheticEmail('vol.e4');
  const password = syntheticPassword();
  const id = await createAuthUser(env, email, password);
  const { error } = await manager.client.rpc('team_register_member', {
    p_user_id: id,
    p_display_name: name,
    p_role: 'volunteer',
  });
  if (error) throw error;
  const { client, session } = await signedInClient(env, email, password);
  return { id, client, token: session.access_token };
}

async function createCategory(kind: 'donation' | 'expense', name: string) {
  const { data, error } = await manager.client.rpc('finance_category_create', { p_kind: kind, p_name: name });
  if (error) throw error;
  return data as string;
}

const expense = (extra: Record<string, unknown> = {}) => ({
  kind: 'expense',
  category_id: categories.expense,
  effective_on: today,
  description: 'Ração (lançamento fictício)',
  amount: '10.00',
  method: 'pix',
  ...extra,
});

// B-34: a doação em dinheiro não tem categoria; `categories.donation` é de doação material.
const donation = (extra: Record<string, unknown> = {}) => ({
  kind: 'monetary_donation',
  effective_on: today,
  description: 'Doação fictícia',
  amount: '10.00',
  method: 'cash',
  ...extra,
});

async function direct(payload: Record<string, unknown>, requestKey = key()) {
  return manager.client.rpc('finance_entry_create', { p_payload: payload, p_request_key: requestKey });
}

async function directOk(payload: Record<string, unknown>) {
  const { data, error } = await direct(payload);
  if (error) throw error;
  return data as string;
}

async function submit(actor: Actor, payload: Record<string, unknown>, requestKey = key()) {
  return actor.client.rpc('approval_submit', {
    p_operation_type: 'financial_entry',
    p_animal_id: null as unknown as string,
    p_payload: payload,
    p_request_key: requestKey,
  });
}

type Entry = {
  id: string;
  kind: string;
  category_name: string | null;
  amount: string | null;
  donor_name: string | null;
  created_by_name: string;
  confirmed_by_name: string;
  from_approval: boolean;
  attachment_count: number;
  reversal_id: string | null;
};

async function entries(actor: Actor, filters: Record<string, unknown> = {}) {
  const { data, error } = await actor.client.rpc('finance_entry_list', { p_limit: 200, ...filters });
  if (error) throw error;
  return data as Entry[];
}

async function summary(from: string, to: string) {
  const { data, error } = await manager.client.rpc('finance_summary', { p_from: from, p_to: to });
  if (error) throw error;
  return (data as Array<Record<string, string | number>>)[0]!;
}

async function reverse(entryId: string, on = today, client = manager.client, requestKey = key()) {
  return client.rpc('finance_entry_reverse', {
    p_entry_id: entryId,
    p_effective_on: on,
    p_reason: 'Lançamento em duplicidade (fictício)',
    p_request_key: requestKey,
  });
}

function pdf(extra = '') {
  return makePdf(extra);
}

async function upload(actor: Actor, bytes: Uint8Array, type = 'application/pdf') {
  const form = new FormData();
  form.set('file', new Blob([Buffer.from(bytes)], { type }), 'arquivo');
  const res = await fetch(`${env.apiUrl}/functions/v1/financial-attachments`, {
    method: 'POST',
    headers: { apikey: env.publishableKey, Authorization: `Bearer ${actor.token}` },
    body: form,
  });
  return { status: res.status, body: (await res.json()) as { attachment_id?: string; error?: string } };
}

async function uploadOk(actor: Actor, bytes: Uint8Array = pdf()) {
  const r = await upload(actor, bytes);
  if (r.status !== 200 || !r.body.attachment_id) throw new Error(`upload ${r.status} ${r.body.error}`);
  return r.body.attachment_id;
}

function download(actor: Actor, attachmentId: string) {
  return fetch(`${env.apiUrl}/functions/v1/financial-attachments?attachment_id=${attachmentId}`, {
    headers: { apikey: env.publishableKey, Authorization: `Bearer ${actor.token}` },
  });
}

async function createAnimal(name: string) {
  const { data, error } = await manager.client.rpc('animal_create', { p_name: name, p_species: 'cat' });
  if (error) throw error;
  return data as string;
}

beforeAll(async () => {
  const m = await signedInClient(env, managerCreds.email, managerCreds.password);
  manager = { id: m.session.user.id, client: m.client, token: m.session.access_token };
  vol1 = await newVolunteer('Voluntária Financeiro E4');
  vol2 = await newVolunteer('Voluntário Financeiro E4 B');
  categories.expense = await createCategory('expense', 'Alimentação');
  categories.donation = await createCategory('donation', 'Doações avulsas');
  categories.spare = await createCategory('expense', 'Categoria a inativar');
});

describe('categorias', () => {
  it('somente o gestor cria/edita; nome único por tipo, sem diferenciar caixa e espaços', async () => {
    const byVolunteer = await vol1.client.rpc('finance_category_create', { p_kind: 'expense', p_name: 'Outra' });
    expect(byVolunteer.error?.code).toBe('42501');
    const dup = await manager.client.rpc('finance_category_create', { p_kind: 'expense', p_name: '  ALIMENTAÇÃO ' });
    expect(dup.error?.message).toBe('category_exists');
    // Mesmo nome em outro tipo é permitido.
    expect(
      (await manager.client.rpc('finance_category_create', { p_kind: 'donation', p_name: 'Alimentação' })).error,
    ).toBeNull();
    const badKind = await manager.client.rpc('finance_category_create', { p_kind: 'income', p_name: 'X' });
    expect(badKind.error?.message).toBe('invalid_kind');
  });

  it('voluntário vê só ativas; versão protege a edição concorrente', async () => {
    const id = await createCategory('expense', 'Temporária');
    const list = await manager.client.rpc('finance_category_list', { p_include_inactive: true });
    const cat = (list.data as Array<{ id: string; version: number }>).find((c) => c.id === id)!;
    const off = await manager.client.rpc('finance_category_update', {
      p_category_id: id,
      p_name: 'Temporária',
      p_active: false,
      p_expected_version: cat.version,
    });
    expect(off.error).toBeNull();
    const stale = await manager.client.rpc('finance_category_update', {
      p_category_id: id,
      p_name: 'Temporária 2',
      p_active: true,
      p_expected_version: cat.version,
    });
    expect(stale.error?.message).toBe('version_conflict');
    const forVolunteer = await vol1.client.rpc('finance_category_list', { p_include_inactive: true });
    expect((forVolunteer.data as Array<{ id: string }>).some((c) => c.id === id)).toBe(false);
    const inactiveUse = await direct(expense({ category_id: id }));
    expect(inactiveUse.error?.message).toBe('category_inactive');
    const wrongKind = await direct(expense({ category_id: categories.donation }));
    expect(wrongKind.error?.message).toBe('invalid_category');
    // B-34: doação em dinheiro não aceita categoria, nem do gestor nem do voluntário.
    expect((await direct(donation({ category_id: categories.donation }))).error?.message).toBe('invalid_category');
    expect((await submit(vol1, donation({ category_id: categories.donation }))).error?.message).toBe(
      'invalid_category',
    );
  });
});

describe('precisão monetária e validação', () => {
  it('guarda e devolve valores exatos como texto decimal', async () => {
    const a = await directOk(expense({ amount: '0.10', effective_on: '2026-06-10' }));
    const b = await directOk(expense({ amount: '0.20', effective_on: '2026-06-11' }));
    const big = await directOk(donation({ amount: '999999999999.99', effective_on: '2026-06-12' }));
    const rows = await entries(manager, { p_from: '2026-06-01', p_to: '2026-06-30' });
    const byId = new Map(rows.map((r) => [r.id, r]));
    expect(byId.get(a)!.amount).toBe('0.10');
    expect(byId.get(b)!.amount).toBe('0.20');
    expect(byId.get(big)!.amount).toBe('999999999999.99');
    const s = await summary('2026-06-01', '2026-06-30');
    expect(s.expenses).toBe('0.30');
    expect(s.income).toBe('999999999999.99');
    expect(s.result).toBe('999999999999.69');
  });

  it('recusa número JSON, sinal, zero, mais de duas casas e excesso de dígitos', async () => {
    for (const amount of [0.1, '0.1.0', '-1.00', '0', '0.00', '1.234', '1,50', '1e3', '1000000000000.00', ' 1.00']) {
      const { error } = await direct(expense({ amount }));
      expect(error?.message, String(amount)).toBe('invalid_amount');
    }
  });

  it('recusa campos incompatíveis, chave desconhecida e data futura no fuso institucional', async () => {
    expect((await direct(expense({ effective_on: tomorrow }))).error?.message).toBe('invalid_effective_on');
    expect((await direct(expense({ method: 'boleto' }))).error?.message).toBe('invalid_method');
    expect((await direct(expense({ donor_name: 'Fulano' }))).error?.message).toBe('invalid_donor_name');
    expect((await direct(donation({ animal_id: crypto.randomUUID() }))).error?.message).toBe('invalid_animal');
    expect((await direct(expense({ extra: 1 }))).error?.message).toBe('invalid_payload');
    expect((await direct(expense({ material_quantity: '1' }))).error?.message).toBe('invalid_payload');
    expect((await direct(expense({ animal_id: crypto.randomUUID() }))).error?.message).toBe('animal_not_found');
    const material = {
      kind: 'material_donation',
      category_id: categories.donation,
      effective_on: today,
      description: 'Ração',
    };
    expect((await direct({ ...material, amount: '5.00' })).error?.message).toBe('invalid_payload');
    expect((await direct({ ...material, material_unit: 'kg' })).error?.message).toBe('invalid_material_quantity');
  });

  it('voluntário não confirma diretamente nem consulta totais ou custos', async () => {
    expect(
      (await vol1.client.rpc('finance_entry_create', { p_payload: expense(), p_request_key: key() })).error?.code,
    ).toBe('42501');
    expect((await vol1.client.rpc('finance_summary', { p_from: today, p_to: today })).error?.code).toBe('42501');
    const animalId = await createAnimal('Custos restritos');
    expect((await vol1.client.rpc('finance_animal_costs', { p_animal_id: animalId })).error?.code).toBe('42501');
  });
});

describe('idempotência e concorrência', () => {
  it('reenvio com a mesma chave devolve o mesmo lançamento; conteúdo diferente é recusado', async () => {
    const k = key();
    const payload = expense({ amount: '33.33', description: 'Idempotente' });
    const first = await direct(payload, k);
    const second = await direct(payload, k);
    expect(first.error).toBeNull();
    expect(second.data).toBe(first.data);
    const other = await direct({ ...payload, amount: '33.34' }, k);
    expect(other.error?.message).toBe('idempotency_key_reused');
    const rows = (await entries(manager)).filter((r) => r.amount === '33.33');
    expect(rows).toHaveLength(1);
  });

  it('envios concorrentes com a mesma chave geram um único lançamento (gestor) e uma única pendência (voluntário)', async () => {
    const k = key();
    const payload = expense({ amount: '44.44', description: 'Concorrente' });
    const results = await Promise.all(Array.from({ length: 8 }, () => direct(payload, k)));
    expect(results.every((r) => r.error === null)).toBe(true);
    expect(new Set(results.map((r) => r.data)).size).toBe(1);
    expect((await entries(manager)).filter((r) => r.amount === '44.44')).toHaveLength(1);

    const vk = key();
    const vPayload = expense({ amount: '55.55', description: 'Concorrente voluntário' });
    const vResults = await Promise.all(Array.from({ length: 8 }, () => submit(vol1, vPayload, vk)));
    expect(vResults.every((r) => r.error === null)).toBe(true);
    expect(new Set(vResults.map((r) => r.data)).size).toBe(1);
  });

  it('decisões concorrentes sobre a mesma pendência efetivam uma única vez', async () => {
    const { data: approvalId } = await submit(vol1, expense({ amount: '66.66', description: 'Decisão dupla' }));
    const decisions = await Promise.all(
      Array.from({ length: 4 }, () =>
        manager.client.rpc('approval_decide', { p_approval_id: approvalId, p_approve: true }),
      ),
    );
    // Reenvio da mesma decisão é idempotente (E3): todas devolvem o mesmo resultado, um só efeito.
    expect(decisions.every((d) => d.error === null)).toBe(true);
    expect(new Set(decisions.map((d) => d.data)).size).toBe(1);
    expect((await entries(manager)).filter((r) => r.amount === '66.66')).toHaveLength(1);
  });

  it('estornos concorrentes do mesmo lançamento: somente um prevalece', async () => {
    const id = await directOk(expense({ amount: '77.77', description: 'Estorno concorrente' }));
    const results = await Promise.all(Array.from({ length: 6 }, () => reverse(id)));
    expect(results.filter((r) => r.error === null)).toHaveLength(1);
    expect(results.filter((r) => r.error?.message === 'already_reversed')).toHaveLength(5);
  });
});

describe('pendências financeiras (central da E3)', () => {
  it('proposta do voluntário fica fora dos totais; aprovação preserva autor original e gestor confirmador', async () => {
    const before = await summary(today, today);
    const { data: approvalId, error } = await submit(
      vol1,
      donation({ amount: '120.50', description: 'Rifa fictícia', donor_name: 'Doador Fictício E4' }),
    );
    expect(error).toBeNull();
    const pending = await summary(today, today);
    expect(pending.income).toBe(before.income);
    expect(Number(pending.pending_entries)).toBe(Number(before.pending_entries) + 1);
    expect((await entries(vol1)).some((r) => r.amount === '120.50')).toBe(false);

    const decided = await manager.client.rpc('approval_decide', { p_approval_id: approvalId, p_approve: true });
    expect(decided.error).toBeNull();
    const after = await summary(today, today);
    expect(Number(after.income) * 100 - Number(before.income) * 100).toBeCloseTo(12050, 5);

    const mine = (await entries(vol1)).find((r) => r.amount === '120.50')!;
    expect(mine.created_by_name).toBe('Voluntária Financeiro E4');
    expect(mine.from_approval).toBe(true);
    // B-34: a doação em dinheiro aprovada não tem categoria e aparece na lista mesmo assim.
    expect(mine.category_name).toBeNull();
    // Doador é dado do gestor (05 §2.1): oculto na listagem e no detalhe já decidido do voluntário.
    expect(mine.donor_name).toBeNull();
    const asManager = (await entries(manager)).find((r) => r.id === mine.id)!;
    expect(asManager.donor_name).toBe('Doador Fictício E4');
    expect(asManager.confirmed_by_name).not.toBe(asManager.created_by_name);
    const detail = await vol1.client.rpc('approval_get', { p_approval_id: approvalId });
    expect((detail.data as Array<{ payload: Record<string, unknown> }>)[0]!.payload).not.toHaveProperty('donor_name');
    // Voluntário vê somente os próprios lançamentos.
    expect((await entries(vol2)).some((r) => r.id === mine.id)).toBe(false);
    // Nenhuma trilha de auditoria guarda o nome do doador.
    expect(
      localSql("select count(*) from app_private.audit_events where changes::text like '%Doador Fictício E4%';"),
    ).toBe('0');
  });

  it('lista da central traz tipo, valor e categoria só para quem já vê o detalhe (B-16)', async () => {
    const { data: approvalId, error } = await submit(
      vol1,
      expense({ amount: '1234567890.12', description: 'Consulta fictícia B-16' }),
    );
    expect(error).toBeNull();
    type Row = {
      id: string;
      entry_kind: string | null;
      entry_amount: string | null;
      entry_estimated_value: string | null;
      entry_category_name: string | null;
    };
    const list = async (actor: Actor) => {
      const r = await actor.client.rpc('approval_list', { p_operation_type: 'financial_entry', p_limit: 200 });
      if (r.error) throw r.error;
      return r.data as Row[];
    };
    const expected = {
      entry_kind: 'expense',
      entry_amount: '1234567890.12',
      entry_estimated_value: null,
      entry_category_name: 'Alimentação',
    };
    expect((await list(manager)).find((r) => r.id === approvalId)).toMatchObject(expected);
    expect((await list(vol1)).find((r) => r.id === approvalId)).toMatchObject(expected);
    // Outro voluntário não vê a linha (nem, portanto, o valor); anônimo não executa a função.
    expect((await list(vol2)).some((r) => r.id === approvalId)).toBe(false);
    expect((await anonClient(env).rpc('approval_list', {})).error).not.toBeNull();
    // Pendências que não são financeiras não trazem esses campos.
    const others = await manager.client.rpc('approval_list', { p_operation_type: 'death', p_limit: 200 });
    expect((others.data as Row[]).every((r) => r.entry_kind === null && r.entry_amount === null)).toBe(true);
    await manager.client.rpc('approval_cancel', { p_approval_id: approvalId, p_reason: 'Teste B-16 (fictício)' });
  });

  it('categoria inativada depois do envio impede a aprovação, sem efetivar nem apagar a pendência', async () => {
    const { data: approvalId } = await submit(vol1, expense({ category_id: categories.spare, amount: '88.88' }));
    const list = await manager.client.rpc('finance_category_list', { p_include_inactive: true });
    const cat = (list.data as Array<{ id: string; version: number }>).find((c) => c.id === categories.spare)!;
    await manager.client.rpc('finance_category_update', {
      p_category_id: categories.spare,
      p_name: 'Categoria a inativar',
      p_active: false,
      p_expected_version: cat.version,
    });
    const decided = await manager.client.rpc('approval_decide', { p_approval_id: approvalId, p_approve: true });
    expect(['approval_stale', 'category_inactive']).toContain(decided.error?.message);
    const detail = await manager.client.rpc('approval_get', { p_approval_id: approvalId });
    expect((detail.data as Array<{ status: string }>)[0]!.status).toBe('pending');
    expect((await entries(manager)).some((r) => r.amount === '88.88')).toBe(false);
    // Rejeição continua possível e preserva a pendência.
    const rejected = await manager.client.rpc('approval_decide', {
      p_approval_id: approvalId,
      p_approve: false,
      p_reason: 'Categoria descontinuada',
    });
    expect(rejected.error).toBeNull();
  });

  it('não ocupa a vaga de pendência crítica do animal e não restringe por estado do animal', async () => {
    const animalId = await createAnimal('Animal com custos E4');
    const fin = await submit(vol1, expense({ animal_id: animalId, amount: '15.00' }));
    expect(fin.error).toBeNull();
    const death = await vol1.client.rpc('approval_submit', {
      p_operation_type: 'death',
      p_animal_id: animalId,
      p_payload: {},
      p_request_key: key(),
    });
    expect(death.error).toBeNull();
    // Animal no payload, não na coluna; o argumento de animal é recusado para lançamentos.
    const withColumn = await vol1.client.rpc('approval_submit', {
      p_operation_type: 'financial_entry',
      p_animal_id: animalId,
      p_payload: expense(),
      p_request_key: key(),
    });
    expect(withColumn.error?.message).toBe('invalid_payload');
    // Arquivado: despesa vinculada continua registrável (custos tardios); aprovação idem.
    const { data: a } = await manager.client.rpc('animal_get', { p_animal_id: animalId });
    const archived = await manager.client.rpc('animal_set_archived', {
      p_animal_id: animalId,
      p_archived: true,
      p_expected_version: (a as Array<{ version: number }>)[0]!.version,
      p_reason: 'Arquivamento fictício',
    });
    expect(archived.error).toBeNull();
    expect((await direct(expense({ animal_id: animalId, amount: '5.00' }))).error).toBeNull();
    expect(
      (await manager.client.rpc('approval_decide', { p_approval_id: fin.data, p_approve: true })).error,
    ).toBeNull();
    const costs = await manager.client.rpc('finance_animal_costs', { p_animal_id: animalId });
    expect((costs.data as Array<{ net: string; entries: number }>)[0]).toMatchObject({ net: '20.00', entries: 2 });
  });
});

describe('estorno integral (RN-11) e totais (RN-12)', () => {
  it('somente gestor; único; data não futura e não anterior ao lançamento; original preservado', async () => {
    const id = await directOk(expense({ amount: '100.00', effective_on: '2026-10-10', description: 'Estornável' }));
    expect((await reverse(id, today, vol1.client)).error?.code).toBe('42501');
    expect((await reverse(id, '2026-10-09')).error?.message).toBe('invalid_reversal_date');
    expect((await reverse(id, tomorrow)).error?.message).toBe('invalid_reversal_date');
    expect((await reverse(crypto.randomUUID())).error?.message).toBe('entry_not_found');
    expect((await reverse(id, '2026-11-05')).error).toBeNull();
    expect((await reverse(id, '2026-11-06')).error?.message).toBe('already_reversed');
    const row = (await entries(manager, { p_from: '2026-10-01', p_to: '2026-10-31' })).find((r) => r.id === id)!;
    expect(row.amount).toBe('100.00');
    expect(row.reversal_id).not.toBeNull();
    // O lançamento conta no mês dele; o estorno, com sinal inverso, no mês do estorno.
    expect((await summary('2026-10-01', '2026-10-31')).expenses).toBe('100.00');
    expect((await summary('2026-11-01', '2026-11-30')).expenses).toBe('-100.00');
    // Tabelas de fato imutáveis mesmo para DML administrativo.
    expect(() => localSql(`update app_private.financial_entries set amount = 1 where id = '${id}';`)).toThrow();
    expect(() => localSql(`delete from app_private.financial_reversals where entry_id = '${id}';`)).toThrow();
  });

  it('exemplo da RN-12: novembro 350, dezembro 150, saldo acumulado 500', async () => {
    await directOk(donation({ amount: '400.00', effective_on: '2025-11-03' }));
    await directOk(expense({ amount: '50.00', effective_on: '2025-11-20' }));
    await directOk(donation({ amount: '200.00', effective_on: '2025-12-02' }));
    await directOk(expense({ amount: '50.00', effective_on: '2025-12-15' }));
    // Doação material com valor estimado e pendência não entram no caixa.
    await directOk({
      kind: 'material_donation',
      category_id: categories.donation,
      effective_on: '2025-12-10',
      description: 'Sacos de ração (fictício)',
      material_quantity: '3',
      material_unit: 'saco',
      estimated_value: '900.00',
    });
    await submit(vol1, donation({ amount: '1000.00', effective_on: '2025-12-20' }));
    const nov = await summary('2025-11-01', '2025-11-30');
    expect(nov).toMatchObject({ income: '400.00', expenses: '50.00', result: '350.00', balance_until_to: '350.00' });
    const dec = await summary('2025-12-01', '2025-12-31');
    expect(dec).toMatchObject({
      income: '200.00',
      expenses: '50.00',
      result: '150.00',
      balance_until_to: '500.00',
      material_in_period: 1,
      material_estimated_active: '900.00',
    });
  });

  it('agregados acima do limite de um lançamento e saldo negativo saem como decimal exato', async () => {
    await directOk(donation({ amount: '999999999999.99', effective_on: '2024-03-01' }));
    await directOk(donation({ amount: '999999999999.99', effective_on: '2024-03-02' }));
    expect(await summary('2024-03-01', '2024-03-31')).toMatchObject({
      income: '1999999999999.98',
      result: '1999999999999.98',
      balance_until_to: '1999999999999.98',
    });
    const exp = await directOk(expense({ amount: '10.05', effective_on: '2024-01-10' }));
    expect(await summary('2024-01-01', '2024-01-31')).toMatchObject({
      income: '0.00',
      expenses: '10.05',
      result: '-10.05',
      balance_until_to: '-10.05',
    });
    // Período só com o estorno.
    expect((await reverse(exp, '2024-02-15')).error).toBeNull();
    expect(await summary('2024-02-01', '2024-02-29')).toMatchObject({
      income: '0.00',
      expenses: '-10.05',
      result: '10.05',
      balance_until_to: '0.00',
    });
  });

  it('período inválido é recusado', async () => {
    const { error } = await manager.client.rpc('finance_summary', { p_from: '2026-02-01', p_to: '2026-01-01' });
    expect(error?.message).toBe('invalid_period');
  });
});

describe('comprovantes', () => {
  it('valida o arquivo no servidor: PDF ativo, tipo, metadados e tamanho', async () => {
    expect((await upload(vol1, pdf('/OpenAction 3 0 R'))).body.error).toBe('attachment_active_content');
    expect((await upload(vol1, pdf('/Names<</J#61vaScript 4 0 R>>'))).body.error).toBe('attachment_active_content');
    expect((await upload(vol1, pdf('/Encrypt 5 0 R'))).body.error).toBe('attachment_active_content');
    expect((await upload(vol1, new TextEncoder().encode('texto simples'), 'text/plain')).body.error).toBe(
      'attachment_unsupported_type',
    );
    expect((await upload(vol1, makeJpeg(4, 3, true), 'image/jpeg')).body.error).toBe('attachment_metadata_present');
    expect((await upload(vol1, new TextEncoder().encode('%PDF-1.4\nlixo\n%%EOF\n'))).body.error).toBe(
      'attachment_malformed',
    );
    const big = new Uint8Array(10 * 1024 * 1024 + 1);
    expect((await upload(vol1, big)).status).toBe(413);
    expect((await upload(vol1, makePng(4, 3), 'image/png')).status).toBe(200);
  });

  it('envio direto com metadados é recusado sem deixar registro; a cópia limpa é aceita e armazenada igual', async () => {
    const count = () =>
      localSql(
        "select (select count(*) from app_private.financial_attachments) || ',' || (select count(*) from storage.objects where bucket_id = 'financial-attachments');",
      );
    const exif = new Uint8Array([0x45, 0x78, 0x69, 0x66, 0, 0, 0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 0]);
    const text = new TextEncoder().encode('Comment\0local ficticio');
    const dirty = [
      { bytes: makeJpeg(4, 3, true), type: 'image/jpeg' },
      { bytes: makePng(4, 3, [['tEXt', text]]), type: 'image/png' },
      { bytes: makePng(4, 3, [['eXIf', exif]]), type: 'image/png' },
    ];
    const before = count();
    for (const item of dirty) {
      const r = await upload(vol1, item.bytes, item.type);
      expect(r.status).toBe(400);
      expect(r.body.error).toBe('attachment_metadata_present');
    }
    expect(count()).toBe(before);
    // Nova tentativa com a cópia preparada pelo navegador (caminho sem perdas da limpeza).
    for (const item of dirty) {
      // Caminho sem perdas; a leitura pelo navegador é simulada pelas dimensões do cabeçalho.
      const cleaned = await cleanReceiptImage(new Blob([Buffer.from(item.bytes)], { type: item.type }), {
        decode: async () => ({ width: 4, height: 3 }),
        reencode: () => Promise.reject(new Error('sem redesenho: caminho sem perdas')),
      });
      const bytes = new Uint8Array(await cleaned.blob.arrayBuffer());
      const id = await uploadOk(vol1, bytes);
      const stored = new Uint8Array(await (await download(vol1, id)).arrayBuffer());
      expect(stored).toEqual(bytes);
    }
    const [rows, objects] = before.split(',').map(Number);
    expect(count()).toBe(`${rows! + 3},${objects! + 3}`);
  });

  it('acesso só do gestor e do autor; sempre como anexo; sem leitura direta do bucket', async () => {
    const id = await uploadOk(vol1);
    const own = await download(vol1, id);
    expect(own.status).toBe(200);
    expect(own.headers.get('content-disposition')).toMatch(/^attachment;/);
    expect(own.headers.get('x-content-type-options')).toBe('nosniff');
    expect(own.headers.get('content-security-policy')).toContain('sandbox');
    expect(own.headers.get('cache-control')).toContain('no-store');
    expect(new TextDecoder().decode(new Uint8Array(await own.arrayBuffer())).startsWith('%PDF-')).toBe(true);
    expect((await download(manager, id)).status).toBe(200);
    expect((await download(vol2, id)).status).toBe(404);
    const path = localSql(`select object_path from app_private.financial_attachments where id = '${id}';`);
    const direct = await vol1.client.storage.from('financial-attachments').download(path);
    expect(direct.error).not.toBeNull();
    const signed = await vol1.client.storage.from('financial-attachments').createSignedUrl(path, 60);
    expect(signed.error).not.toBeNull();
  });

  it('reserva por pendência, vínculo único ao efetivar e listagem com as mesmas permissões', async () => {
    const a1 = await uploadOk(vol1);
    const a2 = await uploadOk(vol1, makePng(4, 3));
    // Comprovante alheio não pode ser usado (sem revelar se existe).
    expect((await submit(vol2, expense({ attachment_ids: [a1] }))).error?.message).toBe('invalid_attachment_ids');
    expect((await direct(expense({ attachment_ids: [a1] }))).error?.message).toBe('invalid_attachment_ids');
    const { data: approvalId, error } = await submit(vol1, expense({ amount: '21.00', attachment_ids: [a1, a2] }));
    expect(error).toBeNull();
    // Já reservado por outra pendência do mesmo autor.
    expect((await submit(vol1, expense({ amount: '22.00', attachment_ids: [a1] }))).error?.message).toBe(
      'attachment_in_use',
    );
    const pendingList = await manager.client.rpc('finance_attachment_list', { p_approval_id: approvalId });
    expect((pendingList.data as unknown[]).length).toBe(2);
    expect((await vol2.client.rpc('finance_attachment_list', { p_approval_id: approvalId })).error?.message).toBe(
      'approval_not_found',
    );
    expect(
      (await manager.client.rpc('approval_decide', { p_approval_id: approvalId, p_approve: true })).error,
    ).toBeNull();
    const entry = (await entries(vol1)).find((r) => r.amount === '21.00')!;
    expect(entry.attachment_count).toBe(2);
    const byEntry = await vol1.client.rpc('finance_attachment_list', { p_entry_id: entry.id });
    expect((byEntry.data as unknown[]).length).toBe(2);
    expect((await vol2.client.rpc('finance_attachment_list', { p_entry_id: entry.id })).error?.message).toBe(
      'entry_not_found',
    );
    // Já vinculado: não pode ir para outro lançamento.
    expect((await submit(vol1, expense({ amount: '23.00', attachment_ids: [a1] }))).error?.message).toBe(
      'attachment_in_use',
    );
    expect(() =>
      localSql(`update app_private.financial_attachments set entry_id = null where id = '${a1}';`),
    ).toThrow();
  });
});

describe('envio com intenção da proposta financeira (B-24)', () => {
  type Intent = { approval_id: string; replayed: boolean; status: string };
  async function intent(actor: Actor, payload: Record<string, unknown>, requestKey: string) {
    const { data, error } = await actor.client.rpc('approval_submit_intent', {
      p_operation_type: 'financial_entry',
      p_animal_id: null as unknown as string,
      p_payload: payload,
      p_request_key: requestKey,
    });
    if (error) throw error;
    return (data as Intent[])[0]!;
  }

  it('rejeitada: a chave antiga a reencontra encerrada; chave nova com o mesmo comprovante cria nova pendência', async () => {
    const a1 = await uploadOk(vol1);
    const payload = expense({ amount: '31.00', description: 'B-24 rejeitada (fictícia)', attachment_ids: [a1] });
    const k1 = key();
    const first = await intent(vol1, payload, k1);
    expect(first).toMatchObject({ replayed: false, status: 'pending' });
    expect(await intent(vol1, payload, k1)).toEqual({ ...first, replayed: true });
    const rejected = await manager.client.rpc('approval_decide', {
      p_approval_id: first.approval_id,
      p_approve: false,
      p_reason: 'Comprovante ilegível (fictício)',
    });
    expect(rejected.error).toBeNull();
    // Confirmação perdida e reenvio depois da rejeição: a resposta diz que a proposta está encerrada.
    expect(await intent(vol1, payload, k1)).toEqual({
      approval_id: first.approval_id,
      replayed: true,
      status: 'rejected',
    });
    // Chave nova: o comprovante, liberado pela rejeição, vai para a nova pendência.
    const second = await intent(vol1, payload, key());
    expect(second).toMatchObject({ replayed: false, status: 'pending' });
    expect(second.approval_id).not.toBe(first.approval_id);
    const files = await manager.client.rpc('finance_attachment_list', { p_approval_id: second.approval_id });
    expect((files.data as unknown[]).length).toBe(1);
  });

  it('cancelada: a chave antiga a reencontra encerrada, sem criar pendência', async () => {
    const payload = expense({ amount: '32.00', description: 'B-24 cancelada (fictícia)' });
    const k = key();
    const first = await intent(vol1, payload, k);
    const cancelled = await manager.client.rpc('approval_cancel', {
      p_approval_id: first.approval_id,
      p_reason: 'Teste B-24 (fictício)',
    });
    expect(cancelled.error).toBeNull();
    const before = localSql(
      `select count(*) from app_private.approvals where submitted_by = '${vol1.id}' and payload ->> 'amount' = '32.00';`,
    ).trim();
    expect(await intent(vol1, payload, k)).toEqual({
      approval_id: first.approval_id,
      replayed: true,
      status: 'cancelled',
    });
    const after = localSql(
      `select count(*) from app_private.approvals where submitted_by = '${vol1.id}' and payload ->> 'amount' = '32.00';`,
    ).trim();
    expect(after).toBe(before);
  });

  it('aprovada: a chave antiga a reencontra aprovada e o lançamento não é duplicado', async () => {
    const payload = expense({ amount: '33.00', description: 'B-24 aprovada (fictícia)' });
    const k = key();
    const first = await intent(vol1, payload, k);
    expect(
      (await manager.client.rpc('approval_decide', { p_approval_id: first.approval_id, p_approve: true })).error,
    ).toBeNull();
    expect(await intent(vol1, payload, k)).toEqual({
      approval_id: first.approval_id,
      replayed: true,
      status: 'approved',
    });
    expect((await entries(manager)).filter((r) => r.amount === '33.00')).toHaveLength(1);
  });

  it('outra pessoa não reencontra a proposta pela chave', async () => {
    const payload = expense({ amount: '34.00', description: 'B-24 chave de outra pessoa (fictícia)' });
    const k = key();
    const mine = await intent(vol1, payload, k);
    const theirs = await intent(vol2, payload, k);
    expect(theirs.approval_id).not.toBe(mine.approval_id);
    expect(theirs.replayed).toBe(false);
  });
});

describe('repetição depois da janela pública de 24 h (T06, 07 §5)', () => {
  /**
   * Envelhece em 25 h a chave e os registros desta operação, como se a janela pública já tivesse
   * passado. Os gatilhos de imutabilidade recusam essa alteração (append_only, immutable_field);
   * por isso ela roda só nesta sessão de teste do isolado, com `session_replication_role = replica`.
   */
  function ageBy25h(requestKey: string, extra = '') {
    // Devolve "chaves/pendências" envelhecidas (e, em seguida, o resultado de `extra`): o teste
    // confere que as linhas certas mudaram, e não um UPDATE que não atingiu nada.
    return localSql(`set session_replication_role = replica;
              with k as (update app_private.idempotency_keys set created_at = created_at - interval '25 hours'
                           where request_key = '${requestKey}' returning 1),
                   a as (update app_private.approvals set submitted_at = submitted_at - interval '25 hours',
                           decided_at = decided_at - interval '25 hours'
                           where request_key = '${requestKey}' returning 1)
              select (select count(*) from k) || '/' || (select count(*) from a);
              ${extra}`);
  }

  it('gestor: o mesmo envio depois de 24 h devolve o mesmo lançamento; um novo lançamento igual é aceito', async () => {
    const k = key();
    const payload = expense({ amount: '71.71', description: 'Repetição após 24 h' });
    const first = await direct(payload, k);
    expect(first.error).toBeNull();
    expect(
      ageBy25h(
        k,
        `with e as (update app_private.financial_entries set confirmed_at = confirmed_at - interval '25 hours'
                      where id = '${first.data}' returning 1) select count(*) from e;`,
      ),
    ).toBe('1/0\n1');

    // Reenvio da mesma solicitação: mesma chave e mesmo conteúdo.
    const again = await direct(payload, k);
    expect(again.error).toBeNull();
    expect(again.data).toBe(first.data);
    // Mesma chave com outro conteúdo continua recusada.
    expect((await direct({ ...payload, amount: '71.72' }, k)).error?.message).toBe('idempotency_key_reused');
    expect((await entries(manager)).filter((r) => r.amount === '71.71')).toHaveLength(1);

    // Novo lançamento legítimo, com valor e descrição iguais: chave nova, lançamento novo.
    const legit = await direct(payload, key());
    expect(legit.error).toBeNull();
    expect(legit.data).not.toBe(first.data);
    expect((await entries(manager)).filter((r) => r.amount === '71.71')).toHaveLength(2);
  });

  it('voluntário: a mesma proposta depois de 24 h devolve a mesma pendência; uma proposta igual nova cria outra', async () => {
    const k = key();
    const payload = expense({ amount: '72.72', description: 'Proposta repetida após 24 h' });
    const first = await submit(vol1, payload, k);
    expect(first.error).toBeNull();
    expect(ageBy25h(k)).toBe('0/1');

    const again = await submit(vol1, payload, k);
    expect(again.error).toBeNull();
    expect(again.data).toBe(first.data);
    expect((await submit(vol1, { ...payload, amount: '72.73' }, k)).error?.message).toBe('idempotency_key_reused');

    const legit = await submit(vol1, payload, key());
    expect(legit.error).toBeNull();
    expect(legit.data).not.toBe(first.data);
    expect(
      localSql(`select count(*) from app_private.approvals
                where operation_type = 'financial_entry' and payload ->> 'amount' = '72.72'`),
    ).toBe('2');
  });

  it('pendência aprovada há mais de 24 h: o reenvio não gera segundo lançamento', async () => {
    const k = key();
    const payload = expense({ amount: '73.73', description: 'Aprovada e repetida após 24 h' });
    const { data: approvalId, error } = await submit(vol1, payload, k);
    expect(error).toBeNull();
    const decided = await manager.client.rpc('approval_decide', {
      p_approval_id: approvalId as string,
      p_approve: true,
    });
    expect(decided.error).toBeNull();
    expect(ageBy25h(k)).toBe('0/1');

    const again = await submit(vol1, payload, k);
    expect(again.error).toBeNull();
    expect(again.data).toBe(approvalId);
    expect((await entries(manager)).filter((r) => r.amount === '73.73')).toHaveLength(1);
  });

  it('estorno direto repetido depois de 24 h não gera segundo estorno', async () => {
    const entryId = await directOk(expense({ amount: '74.74', description: 'Estorno repetido após 24 h' }));
    const k = key();
    const first = await reverse(entryId, today, manager.client, k);
    expect(first.error).toBeNull();
    expect(
      ageBy25h(
        k,
        `with r as (update app_private.financial_reversals set created_at = created_at - interval '25 hours'
                      where id = '${first.data}' returning 1) select count(*) from r;`,
      ),
    ).toBe('1/0\n1');

    const again = await reverse(entryId, today, manager.client, k);
    expect(again.error).toBeNull();
    expect(again.data).toBe(first.data);
    expect(localSql(`select count(*) from app_private.financial_reversals where entry_id = '${entryId}'`)).toBe('1');
    // Outra chave para o mesmo lançamento: o estorno é único.
    expect((await reverse(entryId, today, manager.client, key())).error).not.toBeNull();
  });
});

describe('paginação da lista de lançamentos (A-10)', () => {
  it('as páginas trazem exatamente os lançamentos criados, na ordem do contrato, sem sobreposição', async () => {
    // Animal só deste teste: o filtro isola um conjunto conhecido, montado sem depender da RPC.
    const animalId = await createAnimal('Paginação A-10');
    const daysAgo = (n: number) => {
      const d = new Date(`${today}T12:00:00Z`);
      d.setUTCDate(d.getUTCDate() - n);
      return d.toISOString().slice(0, 10);
    };
    // Datas de efeito fora da ordem de criação, para exercitar as três chaves do contrato.
    const offsets = [0, 2, 1, 0, 1, 2, 0];
    const fixtures: Array<{ id: string; effectiveOn: string; confirmedAt: string }> = [];
    for (const [i, n] of offsets.entries()) {
      const id = await directOk(
        expense({ amount: '81.81', description: `Paginação ${i}`, animal_id: animalId, effective_on: daysAgo(n) }),
      );
      // Confirmação controlada: crescente na criação, mas os três lançamentos de hoje empatam
      // (desempate só pelo id), e o empate cai na fronteira entre a 1ª e a 2ª página.
      fixtures.push({
        id,
        effectiveOn: daysAgo(n),
        confirmedAt: n === 0 ? '2026-01-01 10:00:00+00' : `2026-01-01 09:0${i}:00+00`,
      });
    }
    localSql(`set session_replication_role = replica;
      ${fixtures.map((f) => `update app_private.financial_entries set confirmed_at = '${f.confirmedAt}' where id = '${f.id}';`).join('\n')}`);

    // Contrato: data de efeito desc, confirmação desc, id asc.
    const expected = [...fixtures]
      .sort(
        (a, b) =>
          b.effectiveOn.localeCompare(a.effectiveOn) ||
          b.confirmedAt.localeCompare(a.confirmedAt) ||
          (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
      )
      .map((f) => f.id);
    const size = 2;
    const pages: string[][] = [];
    for (let offset = 0; offset < expected.length + size; offset += size) {
      const { data, error } = await manager.client.rpc('finance_entry_list', {
        p_animal_id: animalId,
        p_limit: size,
        p_offset: offset,
      });
      expect(error).toBeNull();
      const rows = data as Array<{ id: string; total_count: number }>;
      expect(rows.every((r) => Number(r.total_count) === expected.length)).toBe(true);
      pages.push(rows.map((r) => r.id));
    }
    expect(pages).toEqual([expected.slice(0, 2), expected.slice(2, 4), expected.slice(4, 6), expected.slice(6, 7), []]);
  });
});
