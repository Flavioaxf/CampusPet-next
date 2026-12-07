// E6 (RF-15): relatórios pela API real. A API corta respostas acima de `max_rows` (1000) sem avisar;
// o relatório precisa chegar inteiro ou ser recusado, nunca truncado. Definições e totais ficam no
// pgTAP (supabase/tests/database/08_reports.test.sql).
import { beforeAll, describe, expect, inject, it } from 'vitest';
import { localSql } from '../support/local-sql';
import { signedInClient } from '../support/local-supabase';
import type { SupabaseClient } from '@supabase/supabase-js';

const env = inject('localEnv');
const managerCreds = inject('manager');

let manager: SupabaseClient;
let managerId = '';
let categoryId = '';
// Dia antigo e sorteado: cada execução usa um recorte só seu, sem afetar os demais testes.
const day = (() => {
  const d = new Date(Date.UTC(1990, 0, 1) + Math.floor(Math.random() * 3650) * 86_400_000);
  return d.toISOString().slice(0, 10);
})();

function insertMaterials(count: number, offset = 0) {
  localSql(
    `insert into app_private.financial_entries (kind, category_id, effective_on, description, material_quantity,
       material_unit, created_by, confirmed_by)
     select 'material_donation', '${categoryId}', '${day}', 'Item de teste ' || (g + ${offset}), 1, 'un',
       '${managerId}', '${managerId}'
     from generate_series(1, ${count}) g;`,
  );
}

beforeAll(async () => {
  const m = await signedInClient(env, managerCreds.email, managerCreds.password);
  manager = m.client;
  managerId = m.session.user.id;
  const created = await manager.rpc('finance_category_create', {
    p_kind: 'donation',
    p_name: `Materiais relatório ${crypto.randomUUID().slice(0, 8)}`,
  });
  if (created.error) throw created.error;
  categoryId = created.data as string;
});

describe('relatórios pela API', () => {
  it('no limite chega inteiro; acima dele é recusado em vez de cortado', async () => {
    insertMaterials(1000);
    const full = await manager.rpc('report_material_donations', { p_from: day, p_to: day });
    expect(full.error).toBeNull();
    expect(full.data).toHaveLength(1000);

    insertMaterials(1, 1000);
    const over = await manager.rpc('report_material_donations', { p_from: day, p_to: day });
    expect(over.error?.message).toBe('report_too_large');
    expect(over.data).toBeNull();
  });
});
