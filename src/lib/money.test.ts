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
  it('cada dígito entra pela direita, com a vírgula fixa em duas casas', () => {
    expect(maskMoneyTyping('1')).toBe('R$ 0,01');
    expect(maskMoneyTyping('R$ 0,015')).toBe('R$ 0,15');
    expect(maskMoneyTyping('R$ 0,150')).toBe('R$ 1,50');
    expect(maskMoneyTyping('R$ 1,500')).toBe('R$ 15,00');
    expect(maskMoneyTyping('R$ 15,000')).toBe('R$ 150,00');
    expect(maskMoneyTyping('R$ 1.234,567')).toBe('R$ 12.345,67');
  });

  it('apagar tira o último dígito; apagar tudo esvazia o campo', () => {
    expect(maskMoneyTyping('R$ 150,0')).toBe('R$ 15,00');
    expect(maskMoneyTyping('R$ 0,0')).toBe('');
    expect(maskMoneyTyping('R$ ')).toBe('');
    expect(maskMoneyTyping('')).toBe('');
  });

  it('letras e pontuação digitadas são ignoradas sem mudar os dígitos', () => {
    expect(maskMoneyTyping('R$ 1,50a')).toBe('R$ 1,50');
    expect(maskMoneyTyping('R$ 1,50,')).toBe('R$ 1,50');
  });

  it('não descarta dígitos além do limite: o valor fica inválido para a validação recusar', () => {
    const big = maskMoneyTyping('R$ 123.456.789.012,345');
    expect(big).toBe('R$ 1.234.567.890.123,45');
    expect(parseMoneyInput(big)).toBeNull();
  });

  it('valor preenchido de uma vez é lido em reais; inválido fica como veio', () => {
    expect(maskMoneyTyping('150')).toBe('R$ 150,00');
    expect(maskMoneyTyping('150,00')).toBe('R$ 150,00');
    expect(maskMoneyTyping('1234.5')).toBe('R$ 1.234,50');
    expect(maskMoneyTyping('1.234,56')).toBe('R$ 1.234,56');
    expect(maskMoneyTyping('12,345')).toBe('12,345');
    expect(parseMoneyInput(maskMoneyTyping('12,345'))).toBeNull();
    expect(maskMoneyTyping('12.3456')).toBe('12.3456');
    expect(parseMoneyInput(maskMoneyTyping('12.3456'))).toBeNull();
  });

  it('o texto mascarado é gravado como decimal exato', () => {
    expect(parseMoneyInput(maskMoneyTyping('R$ 1.234,567'))).toBe('12345.67');
    expect(parseMoneyInput(maskMoneyTyping('5'))).toBe('0.05');
  });

  it('ao sair do campo, valor válido fica no formato de moeda', () => {
    expect(formatMoneyInput('R$ 1.234,5')).toBe('R$ 1.234,50');
    expect(formatMoneyInput('R$ 7')).toBe('R$ 7,00');
    expect(formatMoneyInput('abc')).toBe('abc');
  });
});
