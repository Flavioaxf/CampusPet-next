// PWA no build (05 §8, RNF-06): gera /sw.js com a lista exata de arquivos estáticos do build e
// aplica os cabeçalhos de cache nos servidores de desenvolvimento e de prévia do Vite.
// Em produção, a hospedagem precisa repetir os mesmos cabeçalhos (docs/08-guia-instalacao.md).
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { fileURLToPath, URL } from 'node:url';
import type { Plugin } from 'vite';
import { precacheList } from './src/pwa/sw-routing';

const root = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/** Cabeçalhos de cache por caminho; vale para o Vite (dev e prévia) e documenta o que a hospedagem deve fazer. */
export function cacheControlFor(pathname: string): string {
  // Arquivos com hash no nome nunca mudam.
  if (pathname.startsWith('/assets/')) return 'public, max-age=31536000, immutable';
  // Manifest, service worker, ícones e o shell: sempre revalidados na rede.
  if (pathname === '/manifest.webmanifest' || pathname === '/sw.js') return 'no-cache, must-revalidate';
  return 'no-cache';
}

/**
 * Arquivo `_headers` do Cloudflare Pages (D1, A-06), gerado no build a partir de `VITE_SUPABASE_URL`:
 * a origem do Supabase muda em cada instalação e precisa constar na CSP (API, funções e fotos).
 * Repete o `Cache-Control` de `cacheControlFor` e acrescenta os cabeçalhos de segurança do shell.
 */
export function contentSecurityPolicy(supabaseUrl: string): string {
  const supabase = supabaseOrigin(supabaseUrl);
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    // Fotos internas e logotipo chegam como blob:; fotos do portal, como URL assinada do Supabase.
    `img-src 'self' blob: ${supabase}`,
    `connect-src 'self' ${supabase}`,
    "font-src 'self'",
    "manifest-src 'self'",
    "worker-src 'self'",
    "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

export function supabaseOrigin(supabaseUrl: string | undefined): string {
  let url: URL;
  try {
    url = new URL(supabaseUrl ?? '');
  } catch {
    throw new Error('Cabeçalhos: VITE_SUPABASE_URL ausente ou inválida; ela entra na CSP do _headers.');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:')
    throw new Error('Cabeçalhos: VITE_SUPABASE_URL precisa ser http(s).');
  return url.origin;
}

/** Limite de regras do `_headers` no Cloudflare Pages. */
export const PAGES_MAX_RULES = 100;

/**
 * `assetFiles`: arquivos de `assets/` gerados neste build. Cada um ganha a sua regra imutável; não há
 * regra `/assets/*`, porque o Pages devolve o shell (HTML) para um arquivo ausente, e um chunk antigo
 * pedido depois de uma troca de versão ficaria guardado como HTML por um ano. Ausentes caem em `/*`.
 */
export function pagesHeaders(supabaseUrl: string, assetFiles: string[]): string {
  // No Pages, várias regras podem casar com o mesmo caminho; `! Cache-Control` retira o valor da regra
  // geral antes de aplicar o específico (sem isso, os valores seriam juntados por vírgula).
  const specific = (path: string, extra: string[] = []) => [
    path,
    '  ! Cache-Control',
    `  Cache-Control: ${cacheControlFor(path)}`,
    ...extra.map((line) => `  ${line}`),
  ];
  const assets = [...new Set(assetFiles.map((f) => (f.startsWith('/') ? f : `/${f}`)))]
    .filter((f) => f.startsWith('/assets/') && !f.endsWith('.map'))
    .sort();
  if (assets.some((f) => /[\s*!:#]/.test(f))) throw new Error('Cabeçalhos: nome de arquivo inválido em assets/.');
  const rules = 3 + assets.length;
  if (rules > PAGES_MAX_RULES)
    throw new Error(`Cabeçalhos: ${rules} regras passam do limite do Pages (${PAGES_MAX_RULES}).`);
  return [
    '# Gerado pelo build (vite.pwa.ts). Cloudflare Pages: cabeçalhos por caminho (docs/08 §2.7).',
    '/*',
    `  Cache-Control: ${cacheControlFor('/')}`,
    `  Content-Security-Policy: ${contentSecurityPolicy(supabaseUrl)}`,
    '  X-Content-Type-Options: nosniff',
    '  X-Frame-Options: DENY',
    '  Referrer-Policy: strict-origin-when-cross-origin',
    '  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    '  Cross-Origin-Opener-Policy: same-origin',
    ...assets.flatMap((path) => specific(path)),
    ...specific('/sw.js'),
    ...specific('/manifest.webmanifest', ['Content-Type: application/manifest+json; charset=utf-8']),
    '',
  ].join('\n');
}

function headers(req: IncomingMessage, res: ServerResponse, next: () => void) {
  const pathname = new URL(req.url ?? '/', 'http://local').pathname;
  res.setHeader('Cache-Control', cacheControlFor(pathname));
  if (pathname === '/manifest.webmanifest') res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
  next();
}

export function pwaPlugin(): Plugin[] {
  let supabaseUrl: string | undefined;
  return [
    {
      name: 'campuspet-pages-headers',
      apply: 'build',
      configResolved: (config) => void (supabaseUrl = config.env.VITE_SUPABASE_URL as string | undefined),
      generateBundle(_options, bundle) {
        const source = pagesHeaders(supabaseOrigin(supabaseUrl), Object.keys(bundle));
        this.emitFile({ type: 'asset', fileName: '_headers', source });
      },
    },
    {
      name: 'campuspet-pwa-headers',
      configureServer: (server) => void server.middlewares.use(headers),
      configurePreviewServer: (server) => void server.middlewares.use(headers),
    },
    {
      name: 'campuspet-pwa-sw',
      apply: 'build',
      // Depois do plugin de HTML do Vite, para o index.html (shell) já estar no bundle.
      enforce: 'post',
      config: () => ({
        build: {
          rolldownOptions: {
            input: { index: root('./index.html'), sw: root('./src/pwa/sw.ts') },
            output: {
              entryFileNames: (chunk: { name: string }) => (chunk.name === 'sw' ? 'sw.js' : 'assets/[name]-[hash].js'),
            },
          },
        },
      }),
      generateBundle(_options, bundle) {
        const sw = bundle['sw.js'];
        if (!sw || sw.type !== 'chunk') throw new Error('PWA: sw.js não foi gerado.');
        if (/^\s*(import|export)\b/m.test(sw.code)) throw new Error('PWA: sw.js precisa ser um script único.');
        const icons = readdirSync(root('./public/icons')).map((name) => `icons/${name}`);
        const list = precacheList([...Object.keys(bundle).filter((name) => name !== 'sw.js'), ...icons]);
        if (!list.includes('/index.html')) throw new Error('PWA: o shell (index.html) não está no bundle.');
        // SHA-256 de cada arquivo: o service worker confere o conteúdo antes de guardar.
        const sha = (data: string | Uint8Array) => createHash('sha256').update(data).digest('hex');
        const entries = list.map((path) => {
          const item = bundle[path.slice(1)];
          const content = item
            ? item.type === 'chunk'
              ? item.code
              : item.source
            : readFileSync(root(`./public${path}`));
          return { path, sha256: sha(content) };
        });
        // Versão do cache: muda quando qualquer arquivo guardado ou o próprio service worker muda.
        const version = sha(JSON.stringify(entries) + sw.code).slice(0, 16);
        sw.code = sw.code
          .replaceAll('__PWA_PRECACHE__', JSON.stringify(entries))
          .replaceAll('__PWA_VERSION__', JSON.stringify(version));
      },
    },
  ];
}
