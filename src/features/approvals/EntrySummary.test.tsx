import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ApprovalRow } from './api';

vi.mock('@/lib/supabase', () => ({ supabase: {} }));
const { EntrySummary } = await import('./ApprovalsPage');

const base = {
  id: 'a',
  operation_type: 'financial_entry',
  entry_kind: 'expense',
  entry_amount: '1234.5',
  entry_estimated_value: null,
  entry_category_name: 'Alimentação',
} as unknown as ApprovalRow;

const text = (node: HTMLElement) => node.textContent!.replace(/\s/g, ' ');

describe('resumo do lançamento na lista de pendências (B-16)', () => {
  it('despesa: tipo, valor em reais e categoria', () => {
    const { container } = render(<EntrySummary row={base} />);
    expect(text(container)).toBe('Despesa · R$ 1.234,50 · Alimentação');
  });

  it('doação material: valor estimado, fora do saldo', () => {
    const row = {
      ...base,
      entry_kind: 'material_donation',
      entry_amount: null,
      entry_estimated_value: '80.00',
    } as unknown as ApprovalRow;
    const { container } = render(<EntrySummary row={row} />);
    expect(text(container)).toContain('valor estimado R$ 80,00 (fora do saldo)');
  });

  it('outras operações não mostram nada', () => {
    render(<EntrySummary row={{ ...base, operation_type: 'death', entry_kind: null } as unknown as ApprovalRow} />);
    expect(screen.queryByText(/Despesa/)).toBeNull();
  });
});
