import { afterEach, describe, expect, it } from 'vitest';
import {
  contrastWithWhite,
  DEFAULT_TIMEZONE,
  getInstitutionTimezone,
  institutionToday,
  setInstitutionTimezone,
  whatsappLink,
} from './institution';

describe('contraste institucional', () => {
  it('usa a mesma fórmula WCAG do banco', () => {
    expect(contrastWithWhite('#185a42')).toBe(8.14);
    expect(contrastWithWhite('#767676')).toBe(4.54);
    expect(contrastWithWhite('#ffffff')).toBe(1);
    expect(contrastWithWhite('#FFFF00')).toBeLessThan(4.5);
    expect(contrastWithWhite('vermelho')).toBe(0);
  });
});

describe('fuso institucional', () => {
  afterEach(() => setInstitutionTimezone(null));

  it('usa o padrão documentado e troca pelo configurado', () => {
    expect(getInstitutionTimezone()).toBe(DEFAULT_TIMEZONE);
    // 02:30 UTC de 1º/1 ainda é 31/12 em Fortaleza (UTC-3) e já é 1º/1 em Tóquio (UTC+9).
    const instant = new Date('2027-01-01T02:30:00Z');
    expect(institutionToday(instant)).toBe('2026-12-31');
    setInstitutionTimezone('Asia/Tokyo');
    expect(institutionToday(instant)).toBe('2027-01-01');
  });

  it('ignora fuso inválido', () => {
    setInstitutionTimezone('Lua/Base');
    expect(getInstitutionTimezone()).toBe(DEFAULT_TIMEZONE);
  });
});

describe('WhatsApp de adoção', () => {
  it('usa só dígitos e mensagem sem dados do visitante', () => {
    const link = whatsappLink('+55 (84) 99999-0000', 'Bolinha');
    expect(link.startsWith('https://wa.me/5584999990000?text=')).toBe(true);
    expect(decodeURIComponent(link.split('text=')[1] ?? '')).toBe(
      'Olá! Vi Bolinha no portal de adoção e gostaria de saber mais.',
    );
  });
});
