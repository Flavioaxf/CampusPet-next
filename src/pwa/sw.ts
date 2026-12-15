// Service worker mínimo da PWA (05 §8, RNF-06). Gerado no build como /sw.js; a lista de arquivos
// e a versão são preenchidas pelo plugin `pwaPlugin` (vite.config.ts) depois que o bundle existe.
//
// Guarda no aparelho SOMENTE os arquivos estáticos públicos necessários para abrir a interface.
// Consultas, relatórios, fotos, comprovantes, links temporários e o manifest nunca passam pelo
// cache da PWA: o service worker não responde a eles, e eles vão direto à rede.
import { NEVER_CACHED, precacheVerified, routeFor, type PrecacheEntry } from './sw-routing';

declare const __PWA_PRECACHE__: PrecacheEntry[];
declare const __PWA_VERSION__: string;

// Tipos mínimos do escopo do service worker (o projeto compila com a biblioteca DOM).
type ExtendableEvent = Event & { waitUntil(promise: Promise<unknown>): void };
type FetchEvent = ExtendableEvent & { request: Request; respondWith(response: Promise<Response>): void };
type MessageEvent = ExtendableEvent & { data: unknown };
type SwScope = {
  location: Location;
  clients: { claim(): Promise<void> };
  skipWaiting(): Promise<void>;
  addEventListener(type: 'install' | 'activate', listener: (event: ExtendableEvent) => void): void;
  addEventListener(type: 'fetch', listener: (event: FetchEvent) => void): void;
  addEventListener(type: 'message', listener: (event: MessageEvent) => void): void;
};

const sw = self as unknown as SwScope;
const PREFIX = 'campuspet-static-';
const CACHE = `${PREFIX}${__PWA_VERSION__}`;
const PRECACHE = __PWA_PRECACHE__.filter((entry) => !NEVER_CACHED.has(entry.path));
const PRECACHED = new Set(PRECACHE.map((entry) => entry.path));
const SHELL = '/index.html';

const hex = async (data: ArrayBuffer) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)), (b) => b.toString(16).padStart(2, '0')).join(
    '',
  );

sw.addEventListener('install', (event) => {
  // `cache: 'reload'` ignora o cache HTTP; o hash garante que tudo é do mesmo build deste worker.
  // Uma falha não apaga nada: o mesmo nome de cache pode estar em uso pela versão ativa (reinstalação
  // da mesma versão, por exemplo num rollback). A conferência termina antes de qualquer gravação, e
  // o que for gravado tem o conteúdo exato desta versão. Caches de tentativas que não ativaram são
  // removidos na próxima ativação.
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => precacheVerified(PRECACHE, cache, (path) => fetch(new Request(path, { cache: 'reload' })), hex)),
  );
});

sw.addEventListener('activate', (event) => {
  // Remove versões anteriores e qualquer cache que não seja o estático atual.
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => sw.clients.claim()),
  );
});

// A nova versão só assume quando a pessoa escolhe "Atualizar" (sem recarregar no meio de um envio).
sw.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') void sw.skipWaiting();
});

sw.addEventListener('fetch', (event) => {
  const route = routeFor(event.request, sw.location.origin, PRECACHED);
  if (route === 'network') return;
  if (route === 'precache') {
    event.respondWith(
      caches
        .match(new URL(event.request.url).pathname, { cacheName: CACHE })
        .then((hit) => hit ?? fetch(event.request)),
    );
    return;
  }
  // Navegação: sempre a rede; sem rede, o shell estático (sem dados), que mostra "Sem conexão".
  // A resposta da rede não é guardada.
  event.respondWith(
    fetch(event.request).catch(async () => (await caches.match(SHELL, { cacheName: CACHE })) ?? Response.error()),
  );
});
