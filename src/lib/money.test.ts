import { describe, expect, it } from 'vitest';
import { formatBRL, parseMoneyInput, parseQuantityInput } from './money';

describe('parseMoneyInput', () => {
  it('converte formatos pt-BR para texto canônico exato', () => {
    expect(parseMoneyInput('1.234,56')).toBe('1234.56');
    expect(parseMoneyInput('R$ 10,5')).toBe('10.50');
    expect(parseMoneyInput('0,10')).toBe('0.10');
    expect(parseMoneyInput('1234')).toBe('1234.00');
    expect(parseMoneyInput('1234.5')).toBe('1234.50');
    expect(parseMoneyInput('1.234')).toBe('1234.00');
    expect(parseMoneyInput('999999999999,99')).toBe('999999999999.99');
  });

  it('recusa sinal, zero, mais de duas casas, agrupamento errado e excesso de dígitos', () => {
    for (const bad of ['', '-5', '0', '0,00', '1,234', '1,2,3', '12.34.56', '1.23,4', 'abc', '1000000000000', '1e3']) {
      expect(parseMoneyInput(bad), bad).toBeNull();
    }
  });

  it('não sofre erro de ponto flutuante (0,1 + 0,2 continua exato no texto)', () => {
    expect(parseMoneyInput('0,30')).toBe('0.30');
    expect(formatBRL('0.30')).toBe('R$ 0,30');
  });
});

describe('formatBRL', () => {
  it('formata texto decimal com milhar e sinal', () => {
    expect(formatBRL('1234567.8')).toBe('R$ 1.234.567,80');
    expect(formatBRL('-150.00')).toBe('-R$ 150,00');
    expect(formatBRL('0.00')).toBe('R$ 0,00');
    expect(formatBRL('-0.00')).toBe('R$ 0,00');
    expect(formatBRL('999999999999.99')).toBe('R$ 999.999.999.999,99');
    expect(formatBRL(null)).toBe('—');
  });
});

describe('parseQuantityInput', () => {
  it('aceita até três casas e recusa zero', () => {
    expect(parseQuantityInput('2,5')).toBe('2.5');
    expect(parseQuantityInput('10')).toBe('10');
    expect(parseQuantityInput('0')).toBeNull();
    expect(parseQuantityInput('1,2345')).toBeNull();
  });
});
