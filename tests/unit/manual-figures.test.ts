import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FIGURES } from '../../src/features/help/figures';
import { shotsFor } from '../../src/features/help/manual';

// Manual de uso (B-43, B-44): uma imagem por passo em public/ajuda/<dispositivo>, geradas junto com
// src/features/help/figures.ts.
const names = (dir: string) =>
  new Set(
    readdirSync(dir)
      .filter((f) => f.endsWith('.webp'))
      .map((f) => f.replace(/\.webp$/, '')),
  );

describe('imagens do manual de uso', () => {
  it.each(['celular', 'computador'] as const)(
    '%s: cada passo tem a sua imagem, e não sobra imagem sem uso',
    (device) => {
      const used = new Set([...shotsFor('manager'), ...shotsFor('volunteer')]);
      expect(names(`public/ajuda/${device}`)).toEqual(new Set(Object.keys(FIGURES[device])));
      expect(used).toEqual(new Set(Object.keys(FIGURES[device])));
    },
  );

  it('não há imagens soltas fora das pastas de dispositivo', () => {
    expect(names('public/ajuda').size).toBe(0);
  });
});
