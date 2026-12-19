import { describe, expect, it } from 'vitest';
import { COUNTRIES, formatNational, formatPhone, parsePhone, phoneError, toInternational } from './phone';

describe('telefone com país (B-53)', () => {
  it('lê o DDI explícito, com o código mais longo primeiro', () => {
    expect(parsePhone('+5584999990000')).toEqual({ country: 'BR', national: '84999990000' });
    expect(parsePhone('+595981123456')).toEqual({ country: 'PY', national: '981123456' });
    expect(parsePhone('+244923123456')).toEqual({ country: 'other', national: '244923123456' });
    expect(parsePhone('')).toEqual({ country: 'BR', national: '' });
  });

  it('telefone antigo, sem "+": só reconhece o formato brasileiro', () => {
    expect(parsePhone('8433330000')).toEqual({ country: 'BR', national: '8433330000' });
    expect(parsePhone('55999990000')).toEqual({ country: 'BR', national: '55999990000' });
    expect(parsePhone('5584999990000')).toEqual({ country: 'BR', national: '84999990000' });
    expect(parsePhone('351912345678')).toEqual({ country: 'other', national: '351912345678' });
  });

  it('cada país da lista vai e volta', () => {
    for (const { code } of COUNTRIES) {
      const phone = { country: code, national: '923456789' };
      expect(parsePhone(toInternational(phone))).toEqual(phone);
    }
  });

  it('máscara brasileira acompanha a digitação', () => {
    expect(formatNational('BR', '84')).toBe('84');
    expect(formatNational('BR', '849')).toBe('(84) 9');
    expect(formatNational('BR', '8433330000')).toBe('(84) 3333-0000');
    expect(formatNational('BR', '84999990000')).toBe('(84) 99999-0000');
    expect(formatNational('BR', '08001234567')).toBe('0800 123 4567');
  });

  it('mostra aos visitantes o número legível', () => {
    expect(formatPhone('+5584999990000')).toBe('(84) 99999-0000');
    expect(formatPhone('8433330000')).toBe('(84) 3333-0000');
    expect(formatPhone('+351912345678')).toBe('+351 912345678');
    expect(formatPhone('+244923123456')).toBe('+244923123456');
    expect(formatPhone('351912345678')).toBe('351912345678');
  });

  it('confere o número e aceita vazio', () => {
    expect(phoneError('')).toBeNull();
    expect(phoneError('+5584999990000')).toBeNull();
    expect(phoneError('+5508001234567')).toBeNull();
    expect(phoneError('+5508001234567', { mobileApp: true })).not.toBeNull();
    expect(phoneError('+558499999')).toMatch(/DDD/);
    expect(phoneError('+5505999990000')).toMatch(/DDD/);
    expect(phoneError('+351912345678')).toBeNull();
    expect(phoneError('+3519')).toMatch(/incompleto/);
  });
});
