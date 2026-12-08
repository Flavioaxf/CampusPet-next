import { describe, expect, it } from 'vitest';
import { cacheControlFor } from '../../vite.pwa';

describe('cabeçalhos de cache da PWA', () => {
  it('manifest e service worker são sempre revalidados', () => {
    expect(cacheControlFor('/manifest.webmanifest')).toBe('no-cache, must-revalidate');
    expect(cacheControlFor('/sw.js')).toBe('no-cache, must-revalidate');
  });

  it('shell e ícones revalidam; arquivos com hash são imutáveis', () => {
    expect(cacheControlFor('/')).toBe('no-cache');
    expect(cacheControlFor('/index.html')).toBe('no-cache');
    expect(cacheControlFor('/app/relatorios')).toBe('no-cache');
    expect(cacheControlFor('/icons/icon-192.png')).toBe('no-cache');
    expect(cacheControlFor('/assets/index-abc.js')).toBe('public, max-age=31536000, immutable');
  });
});
