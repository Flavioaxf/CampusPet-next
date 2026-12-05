import { beforeEach, describe, expect, it } from 'vitest';
import { interestKeyFor, resetInterestIntentsForTests, settleInterest } from './intents';

const payload = { publication_id: 'p1', contact_name: 'Ana', email: 'ana@exemplo.test', phone: null, message: null };

describe('intenções do formulário público', () => {
  beforeEach(() => resetInterestIntentsForTests());

  it('reutiliza a chave para o mesmo conteúdo até a resposta', () => {
    const first = interestKeyFor(payload);
    expect(interestKeyFor({ ...payload })).toBe(first);
    expect(first).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('conteúdo diferente gera outra chave; resolvida, nova intenção', () => {
    const first = interestKeyFor(payload);
    expect(interestKeyFor({ ...payload, message: 'Oi' })).not.toBe(first);
    settleInterest(payload);
    expect(interestKeyFor(payload)).not.toBe(first);
  });

  it('a chave não deriva dos dados pessoais', () => {
    const a = interestKeyFor(payload);
    resetInterestIntentsForTests();
    expect(interestKeyFor(payload)).not.toBe(a);
  });
});
