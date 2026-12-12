import { describe, expect, it } from 'vitest';
import { publishableKeyProblem } from './publishable-key';

describe('publishableKeyProblem (B-38)', () => {
  it('aceita o formato sb_publishable_', () => {
    expect(publishableKeyProblem('sb_publishable_AbC123_x-Y')).toBeNull();
  });

  it.each([
    ['ausente', undefined],
    ['vazia', ''],
    ['placeholder antigo', 'ci-placeholder'],
    ['com < e >', '<sb_publishable_AbC123>'],
    ['com ponto final', 'sb_publishable_AbC123.'],
    ['com espaço', 'sb_publishable_AbC 123'],
    ['só o prefixo', 'sb_publishable_'],
    ['chave secreta', 'sb_secret_AbC123'],
  ])('recusa chave %s', (_caso, key) => {
    expect(publishableKeyProblem(key)).toMatch(/VITE_SUPABASE_PUBLISHABLE_KEY/);
  });

  it('a mensagem não repete o valor recusado', () => {
    expect(publishableKeyProblem('sb_publishable_VALOR.')).not.toContain('VALOR');
  });
});
