import { describe, expect, it } from 'vitest';
import { formatBRL, formatMoneyInput, maskMoneyTyping, parseMoneyInput, parseQuantityInput } from './money';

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

describe('maskMoneyTyping (B-35)', () => {
  it('agrupa o milhar e prefixa R$ a cada dígito', () => {
    expect(maskMoneyTyping('1')).toBe('R$ 1');
    expect(maskMoneyTyping('R$ 12')).toBe('R$ 12');
    expect(maskMoneyTyping('R$ 1.2345')).toBe('R$ 12.345');
    expect(maskMoneyTyping('R$ 12.345,')).toBe('R$ 12.345,');
  });

  it('apagar um dígito refaz o agrupamento sem virar decimal', () => {
    expect(maskMoneyTyping('R$ 1.23')).toBe('R$ 123');
    expect(maskMoneyTyping('R$ ')).toBe('');
    expect(maskMoneyTyping('')).toBe('');
  });

  it('ponto digitado no fim vira vírgula decimal', () => {
    expect(maskMoneyTyping('R$ 12.')).toBe('R$ 12,');
    expect(maskMoneyTyping('R$ 1.234.')).toBe('R$ 1.234,');
  });

  it('não descarta casas nem dígitos além do limite: o valor fica inválido para a validação recusar', () => {
    expect(maskMoneyTyping('R$ 12.345,678')).toBe('R$ 12.345,678');
    expect(parseMoneyInput(maskMoneyTyping('R$ 12.345,678'))).toBeNull();
    expect(maskMoneyTyping('12,345')).toBe('12,345');
    expect(parseMoneyInput(maskMoneyTyping('12,345'))).toBeNull();
    // Colado com ponto e casas a mais: não vira outro número válido.
    expect(maskMoneyTyping('12.3456')).toBe('12.3456');
    expect(parseMoneyInput(maskMoneyTyping('12.3456'))).toBeNull();
    expect(maskMoneyTyping('1.2.3')).toBe('1.2.3');
    expect(parseMoneyInput(maskMoneyTyping('1.2.3'))).toBeNull();
    const big = maskMoneyTyping('R$ 1.234.567.890.1234');
    expect(big).toBe('R$ 12.345.678.901.234');
    expect(parseMoneyInput(big)).toBeNull();
  });

  it('valor colado de uma vez é lido inteiro', () => {
    expect(maskMoneyTyping('150,00')).toBe('R$ 150,00');
    expect(maskMoneyTyping('1234.5')).toBe('R$ 1.234,50');
    expect(maskMoneyTyping('1.234,56')).toBe('R$ 1.234,56');
  });

  it('o texto mascarado continua válido para gravação', () => {
    expect(parseMoneyInput('R$ 12.345,6')).toBe('12345.60');
    expect(parseMoneyInput(maskMoneyTyping('R$ 0,05'))).toBe('0.05');
  });

  it('ao sair do campo completa os centavos', () => {
    expect(formatMoneyInput('R$ 1.234,5')).toBe('R$ 1.234,50');
    expect(formatMoneyInput('R$ 7')).toBe('R$ 7,00');
    expect(formatMoneyInput('abc')).toBe('abc');
  });
});
