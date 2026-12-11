import { describe, expect, it } from 'vitest';
import { cacheControlFor, contentSecurityPolicy, PAGES_MAX_RULES, pagesHeaders, supabaseOrigin } from '../../vite.pwa';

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

describe('_headers do Cloudflare Pages (D1)', () => {
  const built = ['index.html', 'assets/index-abc.js', 'assets/index-def.css', 'sw.js', 'assets/index-abc.js.map'];
  const file = pagesHeaders('https://abcdefgh.supabase.co/', built);
  const rules: Record<string, string[]> = Object.fromEntries(
    file
      .split(/\n(?=\/)/)
      .filter((block) => block.startsWith('/'))
      .map((block) => {
        const [path = '', ...lines] = block.trim().split('\n');
        return [path, lines.map((l) => l.trim())];
      }),
  );

  it('repete o Cache-Control da prévia e retira o geral antes de cada valor específico', () => {
    expect(rules['/*']).toContain('Cache-Control: no-cache');
    const cases: Array<[string, string]> = [
      ['/assets/index-abc.js', 'public, max-age=31536000, immutable'],
      ['/assets/index-def.css', 'public, max-age=31536000, immutable'],
      ['/sw.js', 'no-cache, must-revalidate'],
      ['/manifest.webmanifest', 'no-cache, must-revalidate'],
    ];
    for (const [path, value] of cases) {
      expect(rules[path]?.slice(0, 2)).toEqual(['! Cache-Control', `Cache-Control: ${value}`]);
    }
    expect(rules['/manifest.webmanifest']).toContain('Content-Type: application/manifest+json; charset=utf-8');
  });

  it('só os arquivos de assets/ deste build são imutáveis: um chunk ausente cai na regra geral (no-cache)', () => {
    expect(Object.keys(rules).sort()).toEqual(
      ['/*', '/assets/index-abc.js', '/assets/index-def.css', '/manifest.webmanifest', '/sw.js'].sort(),
    );
    expect(file).not.toContain('/assets/*');
    expect(file).not.toContain('.map');
  });

  it('recusa nomes que quebrariam o arquivo e builds com regras acima do limite do Pages', () => {
    expect(() => pagesHeaders('https://a.supabase.co', ['assets/a b.js'])).toThrow(/nome de arquivo/);
    const many = Array.from({ length: PAGES_MAX_RULES - 2 }, (_, i) => `assets/chunk-${i}.js`);
    expect(() => pagesHeaders('https://a.supabase.co', many)).toThrow(/limite do Pages/);
    expect(() => pagesHeaders('https://a.supabase.co', many.slice(1))).not.toThrow();
  });

  it('CSP só libera a própria origem e a origem do Supabase, sem inline nem eval', () => {
    const csp = contentSecurityPolicy('https://abcdefgh.supabase.co/rest/v1');
    expect(rules['/*']).toContain(`Content-Security-Policy: ${csp}`);
    expect(csp).toContain("connect-src 'self' https://abcdefgh.supabase.co;");
    expect(csp).toContain("img-src 'self' blob: https://abcdefgh.supabase.co;");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toMatch(/unsafe-inline|unsafe-eval|\*|data:/);
    expect(rules['/*']).toEqual(
      expect.arrayContaining([
        'X-Content-Type-Options: nosniff',
        'X-Frame-Options: DENY',
        'Referrer-Policy: strict-origin-when-cross-origin',
      ]),
    );
  });

  it('recusa build sem URL do Supabase válida', () => {
    expect(() => pagesHeaders('', [])).toThrow(/VITE_SUPABASE_URL/);
    expect(() => supabaseOrigin(undefined)).toThrow(/VITE_SUPABASE_URL/);
    expect(() => supabaseOrigin('ftp://exemplo.test')).toThrow(/http/);
  });
});
