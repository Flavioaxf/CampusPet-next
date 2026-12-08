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

function headers(req: IncomingMessage, res: ServerResponse, next: () => void) {
  const pathname = new URL(req.url ?? '/', 'http://local').pathname;
  res.setHeader('Cache-Control', cacheControlFor(pathname));
  if (pathname === '/manifest.webmanifest') res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
  next();
}

export function pwaPlugin(): Plugin[] {
  return [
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
