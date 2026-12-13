// Decisão de rota do service worker (05 §8, RNF-06). Função pura, testada à parte.
//   * 'precache': arquivo estático público do build (JS/CSS com hash, ícones genéricos, shell).
//   * 'shell': navegação; vai à rede e, só se a rede falhar, abre o shell sem dados guardado.
//   * 'network': todo o resto (API, Auth, Storage, Edge Functions, fotos, comprovantes, links
//     assinados, manifest, o próprio service worker). O service worker não responde; o navegador
//     busca na rede e nada é gravado pela PWA.

export type SwRoute = 'precache' | 'shell' | 'network';

export type SwRequest = { method: string; url: string; mode: string };

/** Nunca entram no precache nem são atendidos do cache. */
// `_headers` é configuração da hospedagem (Cloudflare Pages), não servida ao navegador.
export const NEVER_CACHED = new Set(['/sw.js', '/manifest.webmanifest', '/_headers']);

export function routeFor(request: SwRequest, origin: string, precached: ReadonlySet<string>): SwRoute {
  if (request.method !== 'GET') return 'network';
  const url = new URL(request.url);
  if (url.origin !== origin) return 'network';
  if (NEVER_CACHED.has(url.pathname)) return 'network';
  if (request.mode === 'navigate') return 'shell';
  if (!url.search && precached.has(url.pathname)) return 'precache';
  return 'network';
}

/** Arquivo do precache com o SHA-256 (hex) do conteúdo gerado no mesmo build. */
export type PrecacheEntry = { path: string; sha256: string };

type CacheLike = { put(path: string, response: Response): Promise<void> };

/**
 * Baixa e confere cada arquivo antes de guardar. Se a hospedagem trocar de versão no meio da
 * instalação (por exemplo, o shell novo com os scripts antigos), o conteúdo não bate com o build
 * deste service worker: a instalação falha sem gravar nada e o navegador tenta de novo depois,
 * já com o service worker da versão nova. Assim o shell guardado sempre abre com os seus scripts.
 */
export async function precacheVerified(
  entries: PrecacheEntry[],
  cache: CacheLike,
  load: (path: string) => Promise<Response>,
  digest: (data: ArrayBuffer) => Promise<string>,
) {
  const verified = await Promise.all(
    entries.map(async ({ path, sha256 }) => {
      const response = await load(path);
      if (!response.ok) throw new Error(`precache: ${path} respondeu ${response.status}`);
      const body = await response.clone().arrayBuffer();
      if ((await digest(body)) !== sha256) throw new Error(`precache: ${path} é de outra versão`);
      // Hospedagens como o Cloudflare Pages redirecionam `/index.html` para `/` (B-33). Uma resposta
      // marcada como redirecionada é recusada pelo navegador quando usada numa navegação: guarda-se
      // uma cópia com o mesmo conteúdo já conferido, sem essa marca.
      if (response.redirected) {
        const { status, statusText, headers } = response;
        return { path, response: new Response(body, { status, statusText, headers }) };
      }
      return { path, response };
    }),
  );
  // Só grava depois de todos conferidos: nunca fica meia versão no cache.
  for (const { path, response } of verified) await cache.put(path, response);
}

/** Lista de precache: só arquivos estáticos públicos; o manifest e o service worker ficam fora. */
export function precacheList(files: string[]): string[] {
  return [
    ...new Set(
      files
        .map((f) => (f.startsWith('/') ? f : `/${f}`))
        // Imagens do manual (B-43) carregam só quando o tópico é aberto, sem pesar na instalação.
        .filter((f) => !NEVER_CACHED.has(f) && !f.endsWith('.map') && !f.startsWith('/.') && !f.startsWith('/ajuda/')),
    ),
  ].sort();
}
