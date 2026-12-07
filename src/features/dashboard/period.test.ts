import { describe, expect, it } from 'vitest';
import { longDate, monthLabel, monthPeriod, monthShort, shiftMonth } from './period';

describe('períodos do painel', () => {
  it('mês atual vai do dia 1 até hoje', () => {
    expect(monthPeriod('2026-12', '2026-12-07')).toEqual({ from: '2026-12-01', to: '2026-12-07' });
  });

  it('mês anterior vai até o último dia, inclusive em fevereiro bissexto', () => {
    expect(monthPeriod('2026-11', '2026-12-07')).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(monthPeriod('2028-02', '2028-03-10')).toEqual({ from: '2028-02-01', to: '2028-02-29' });
  });

  it('navega entre meses atravessando o ano', () => {
    expect(shiftMonth('2027-01', -1)).toBe('2026-12');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
  });

  it('formata nomes em português sem depender do fuso do navegador', () => {
    expect(monthLabel('2026-12')).toBe('Dezembro de 2026');
    expect(monthShort('2026-11')).toBe('Nov');
    expect(longDate('2026-12-07')).toBe('Segunda-feira, 7 de dezembro');
  });
});
