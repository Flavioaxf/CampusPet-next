import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FIGURES } from '../../src/features/help/figures';
import { figuresFor } from '../../src/features/help/manual';

// Manual de uso (B-43): imagens em public/ajuda, geradas junto com src/features/help/figures.ts.
describe('imagens do manual de uso', () => {
  it('cada imagem citada existe em public/ajuda, e não sobra imagem sem uso', () => {
    const files = readdirSync('public/ajuda').filter((f) => f.endsWith('.webp'));
    const used = new Set([...figuresFor('manager'), ...figuresFor('volunteer')]);
    expect(new Set(files.map((f) => f.replace(/\.webp$/, '')))).toEqual(new Set(Object.keys(FIGURES)));
    expect(used).toEqual(new Set(Object.keys(FIGURES)));
  });
});
