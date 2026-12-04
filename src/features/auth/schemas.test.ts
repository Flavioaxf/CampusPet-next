import { describe, expect, it } from 'vitest';
import { newPasswordSchema } from './schemas';

describe('newPasswordSchema', () => {
  it.each([
    ['curta1', 'pelo menos 10'],
    ['somenteletras', 'números'],
    ['1234567890', 'letras'],
  ])('rejeita %s', (password, message) => {
    const result = newPasswordSchema.safeParse({ password, confirm: password });
    expect(result.success).toBe(false);
    expect(JSON.stringify(result.error?.issues)).toContain(message);
  });

  it('exige confirmação igual', () => {
    const result = newPasswordSchema.safeParse({ password: 'senhaValida123', confirm: 'outraSenha123' });
    expect(result.success).toBe(false);
  });

  it('aceita senha com letras e números', () => {
    expect(newPasswordSchema.safeParse({ password: 'senhaValida123', confirm: 'senhaValida123' }).success).toBe(true);
  });
});
