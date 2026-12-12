import { describe, expect, it } from 'vitest';
import { ACTION_LABEL, ENTITY_LABEL, describeChanges } from './describe';

// Migrações versionadas lidas como texto pelo Vite (sem APIs do Node no código do aplicativo).
const migrations = Object.values(
  import.meta.glob<string>('/supabase/migrations/*.sql', { query: '?raw', import: 'default', eager: true }),
).join('\n');

describe('auditoria legível (B-03)', () => {
  it('toda ação e todo tipo de registro gravados pelo banco têm rótulo em português', () => {
    const actions = new Set<string>();
    const pattern =
      /'((?:team|animal|animal_photo|health_event|approval|adoption|adoption_request|portal|publication|financial_entry|financial_category|financial_attachment|institution_settings|portal_appearance|storage_cleanup)\.[a-z_]+)'/g;
    for (const m of migrations.matchAll(pattern)) actions.add(m[1]!);
    expect(actions.size).toBeGreaterThan(20);
    expect([...actions].filter((a) => !ACTION_LABEL[a])).toEqual([]);
    const calls = [...migrations.matchAll(/write_audit\(\s*[\w.]+,\s*(?:case[\s\S]*?end|'[\w.]+')\s*,\s*'(\w+)'/g)];
    const entities = new Set(calls.map((c) => c[1]!));
    expect(entities.size).toBeGreaterThan(5);
    expect([...entities].filter((e) => !ENTITY_LABEL[e])).toEqual([]);
  });

  it('traduz campos e valores e esconde identificadores internos', () => {
    const text = describeChanges('financial_entry.confirmed', {
      kind: 'expense',
      amount: 95,
      animal_id: null,
      author_id: 'd70e4bce-b76f-4f30-91a9-07f0744c4771',
      attachments: 0,
      category_id: 'c9521ebd-4a2a-48be-b8f7-ea4605cb8b9c',
      effective_on: '2026-12-04',
      estimated_value: null,
    });
    expect(text.replace(/\s/g, ' ')).toBe('Tipo: Despesa · Valor: R$ 95,00 · Comprovantes: 0 · Data: 04/12/2026');
    expect(text).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}/);
  });

  it('pedido de adoção: situação de origem e destino', () => {
    expect(
      describeChanges('adoption_request.status_changed', { to: 'approved', from: 'in_review', animal_id: 'x' }),
    ).toBe('Para: Aprovada · De: Em análise');
  });

  it('configurações: campos alterados e seções ligadas/desligadas, sem JSON', () => {
    const text = describeChanges('institution_settings.updated', {
      fields: ['name', 'description', 'portal_enabled'],
      flags: { portal_enabled: true, showcase_enabled: false },
      timezone: null,
    });
    expect(text).toBe('Campos alterados: Nome, descrição, portal · Seções: portal ligado, vitrine desligado');
    expect(text).not.toContain('{');
  });

  it('pendência, suspensão e foto', () => {
    expect(describeChanges('approval.submitted', { operation_type: 'death', animal_id: 'x' })).toBe(
      'Operação: Registro de óbito',
    );
    expect(describeChanges('animal.suspended', { approval_id: 'x', cause: 'pending_death' })).toBe(
      'Motivo: óbito em análise',
    );
    expect(describeChanges('animal_photo.added', { animal_id: 'x', mime_type: 'image/jpeg', size_bytes: 40153 })).toBe(
      'Formato: JPEG · Tamanho: 39 KB',
    );
    expect(
      describeChanges('animal_photo.retired', { animal_id: 'x', removed_from_publication: true, cover_cleared: false }),
    ).toBe('Retirada da publicação: sim · Capa voltou à padrão: não');
  });

  it('limpeza de arquivos (A-07): carência e contagens legíveis, sem JSON', () => {
    expect(describeChanges('storage_cleanup.planned', { grace_hours: 168, groups: [{}, {}] })).toBe(
      'Carência (horas): 168 · Grupos de arquivos: 2',
    );
    const text = describeChanges('storage_cleanup.executed', {
      counts: { removed: 3, skipped: 1, failed: 1 },
      complete: false,
    });
    expect(text).toBe('Arquivos: 3 removidos, 1 mantidos, 1 com falha · Concluída: não');
    expect(describeChanges('storage_cleanup.claimed', { claimed: 4, skipped: 2 })).toBe(
      'Reservados para remoção: 4 · Mantidos: 2',
    );
    expect(text).not.toContain('{');
  });
});
