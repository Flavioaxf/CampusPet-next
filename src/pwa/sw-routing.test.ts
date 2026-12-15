import { describe, expect, it } from 'vitest';
import { precacheList, precacheVerified, routeFor } from './sw-routing';

const text = (body: ArrayBuffer) => new TextDecoder().decode(body);
// "Hash" de teste: o próprio conteúdo, para o caso ficar legível.
const digest = async (body: ArrayBuffer) => `h(${text(body)})`;

describe('precache conferido', () => {
  const entries = [
    { path: '/index.html', sha256: 'h(shell A)' },
    { path: '/assets/index-a.js', sha256: 'h(script A)' },
  ];

  it('mesma versão: guarda todos os arquivos', async () => {
    const files: Record<string, string> = { '/index.html': 'shell A', '/assets/index-a.js': 'script A' };
    const stored: string[] = [];
    await precacheVerified(
      entries,
      { put: async (path) => void stored.push(path) },
      async (path) => new Response(files[path]),
      digest,
    );
    expect(stored).toEqual(['/index.html', '/assets/index-a.js']);
  });

  it('publicação trocada no meio da instalação: falha sem guardar nada', async () => {
    // O worker é da versão A, mas o shell já veio da versão B.
    const files: Record<string, string> = { '/index.html': 'shell B', '/assets/index-a.js': 'script A' };
    const stored: string[] = [];
    await expect(
      precacheVerified(
        entries,
        { put: async (path) => void stored.push(path) },
        async (path) => new Response(files[path]),
        digest,
      ),
    ).rejects.toThrow('precache: /index.html é de outra versão');
    expect(stored).toEqual([]);
  });

  it('shell redirecionado pela hospedagem (B-33): guarda uma cópia conferida, sem a marca de redirecionamento', async () => {
    const files: Record<string, string> = { '/index.html': 'shell A', '/assets/index-a.js': 'script A' };
    const stored = new Map<string, Response>();
    const redirected = (body: string) =>
      Object.defineProperty(
        new Response(body, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }),
        'redirected',
        {
          value: true,
        },
      );
    await precacheVerified(
      entries,
      { put: async (path, response) => void stored.set(path, response) },
      async (path) => (path === '/index.html' ? redirected(files[path]!) : new Response(files[path])),
      digest,
    );
    const shell = stored.get('/index.html')!;
    expect(shell.redirected).toBe(false);
    expect(shell.status).toBe(200);
    expect(shell.headers.get('Content-Type')).toBe('text/html; charset=utf-8');
    expect(await shell.text()).toBe('shell A');
    expect(await stored.get('/assets/index-a.js')!.text()).toBe('script A');
  });

  it('redirecionado para conteúdo de outra versão: falha sem guardar nada', async () => {
    const stored: string[] = [];
    await expect(
      precacheVerified(
        entries,
        { put: async (path) => void stored.push(path) },
        async (path) =>
          Object.defineProperty(new Response(path === '/index.html' ? 'shell B' : 'script A'), 'redirected', {
            value: true,
          }),
        digest,
      ),
    ).rejects.toThrow('precache: /index.html é de outra versão');
    expect(stored).toEqual([]);
  });

  it('arquivo ausente (404): falha sem guardar nada', async () => {
    const stored: string[] = [];
    await expect(
      precacheVerified(
        entries,
        { put: async (path) => void stored.push(path) },
        async (path) => (path === '/index.html' ? new Response('shell A') : new Response('', { status: 404 })),
        digest,
      ),
    ).rejects.toThrow('respondeu 404');
    expect(stored).toEqual([]);
  });
});

const origin = 'https://painel.exemplo.test';
const precached = new Set(['/index.html', '/assets/index-abc.js', '/icons/icon-192.png']);
const get = (url: string, mode = 'no-cors') => ({ method: 'GET', url, mode });

describe('rotas do service worker', () => {
  it('arquivos estáticos do build vêm do cache', () => {
    expect(routeFor(get(`${origin}/assets/index-abc.js`), origin, precached)).toBe('precache');
    expect(routeFor(get(`${origin}/icons/icon-192.png`), origin, precached)).toBe('precache');
  });

  it('navegação vai à rede (shell guardado só como alternativa sem rede)', () => {
    expect(routeFor(get(`${origin}/app/relatorios`, 'navigate'), origin, precached)).toBe('shell');
  });

  it('API, Auth, Storage, Edge Functions e links assinados nunca passam pelo cache', () => {
    const api = 'https://projeto.supabase.co';
    for (const url of [
      `${api}/rest/v1/rpc/report_finance_categories`,
      `${api}/auth/v1/token?grant_type=refresh_token`,
      `${api}/storage/v1/object/sign/fotos/a.jpg?token=x`,
      `${api}/functions/v1/receipt-proxy?id=1`,
    ]) {
      expect(routeFor(get(url), origin, precached)).toBe('network');
    }
  });

  it('manifest, service worker, outros métodos e caminhos fora da lista vão à rede', () => {
    expect(routeFor(get(`${origin}/manifest.webmanifest`), origin, precached)).toBe('network');
    expect(routeFor(get(`${origin}/sw.js`), origin, precached)).toBe('network');
    expect(routeFor({ method: 'POST', url: `${origin}/assets/index-abc.js`, mode: 'cors' }, origin, precached)).toBe(
      'network',
    );
    expect(routeFor(get(`${origin}/assets/index-abc.js?v=2`), origin, precached)).toBe('network');
    expect(routeFor(get(`${origin}/assets/outro.js`), origin, precached)).toBe('network');
  });

  it('lista de precache: sem manifest, sem o service worker e sem mapas de código', () => {
    expect(
      precacheList([
        'index.html',
        'manifest.webmanifest',
        'sw.js',
        'assets/index-abc.js',
        'assets/index-abc.js.map',
        'icons/icon-192.png',
        'icons/icon-192.png',
      ]),
    ).toEqual(['/assets/index-abc.js', '/icons/icon-192.png', '/index.html']);
  });

  it('lista de precache: imagens do manual de uso ficam fora (B-43)', () => {
    expect(precacheList(['index.html', 'ajuda/celular/login-email.webp', 'ajuda/computador/fin-novo.webp'])).toEqual([
      '/index.html',
    ]);
  });
});
