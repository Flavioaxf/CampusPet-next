// Fotos públicas da vitrine (RF-17, RN-18; docs/05 §6). Decisão confirmada: bucket privado e URLs
// assinadas válidas por exatamente 300 segundos.
// - Não aceita caminho do cliente: recebe identificadores públicos de publicação e obtém do banco
//   (função dedicada, chave de servidor) somente as fotos aprovadas de publicações elegíveis com
//   portal e vitrine ativos.
// - Assina e, antes de responder, consulta a elegibilidade de novo. Só entrega a URL se a foto
//   continuar elegível com a MESMA revisão (versões da publicação, do animal e da configuração):
//   uma retirada durante a emissão, mesmo seguida de republicação, descarta a URL.
// - URLs já emitidas continuam válidas até expirar (sem revogação imediata; RF-17). Nada é
//   gravado em banco, log ou cache; a resposta usa `no-store`.
// - `{ "cover": true }` (aparência do portal, B-23): mesma regra para a foto de capa escolhida pelo
//   gestor. O banco só devolve o caminho se a escolha ainda for pública (mesma versão da
//   publicação, animal elegível, portal e vitrine ativos); senão a resposta traz `cover: null` e o
//   portal usa a capa padrão.
// - Limite de pedidos (B-19): toda chamada conta, antes de ler o corpo, na cota própria de fotos
//   por endereço (independente do logotipo e do formulário; sem limite global). Excedida, 429.
import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import { clientOrigin, jsonReply, noPersist, preflight, readLimited, serverConfig, UUID_RE } from '../_shared/http.ts';

const METHODS = 'POST, OPTIONS';
const BUCKET = 'animal-photos';
export const SIGNED_URL_TTL_SECONDS = 300;
const MAX_IDS = 48;

type PathRow = { publication_id: string; sort_order: number; object_path: string; revision: string };
type CoverRow = { publication_id: string; object_path: string; revision: string; appearance_version: number };

const rowKey = (r: PathRow) => `${r.publication_id}|${r.object_path}|${r.revision}`;

/** Base pública da API para as URLs (no stack local, a função enxerga o gateway interno). */
function publicApiBase(internalUrl: string): string {
  const configured = Deno.env.get('APP_PUBLIC_API_URL');
  if (configured) return configured.replace(/\/+$/, '');
  return new URL(internalUrl).hostname === 'kong' ? 'http://127.0.0.1:54321' : internalUrl.replace(/\/+$/, '');
}

Deno.serve(async (req) => {
  const origin = req.headers.get('Origin');
  const reply = (status: number, body: Record<string, unknown>) => jsonReply(origin, METHODS, status, body);
  if (req.method === 'OPTIONS') return preflight(origin, METHODS);
  if (req.method !== 'POST') return reply(405, { error: 'invalid_request' });

  const config = serverConfig();
  if (!config) {
    console.error('portal-photos missing configuration');
    return reply(500, { error: 'unexpected' });
  }
  const server = createClient(config.url, config.serviceKey, { auth: noPersist });
  const address = clientOrigin(req);
  // Sem endereço do proxy confiável, as chamadas dividem uma cota (C-12): aviso sem dado pessoal,
  // para a conferência do proxy no piloto (A-08).
  if (!address) console.warn('portal-photos origin unavailable');
  const hit = await server.rpc('portal_asset_rate_hit', { p_kind: 'photos', p_origin: address });
  if (hit.error) {
    console.error('portal-photos rate limit failure', hit.error.code);
    return reply(503, { error: 'unavailable' });
  }
  if (hit.data !== true) return reply(429, { error: 'rate_limited' });

  const raw = await readLimited(req, 8 * 1024);
  if (raw === 'too_large') return reply(413, { error: 'invalid_request' });
  let ids: string[] = [];
  let all = false;
  let cover = false;
  try {
    const data = JSON.parse(new TextDecoder().decode(raw)) as {
      publication_ids?: unknown;
      all?: unknown;
      cover?: unknown;
    };
    if (data.cover !== undefined) {
      if (data.cover !== true || data.publication_ids !== undefined || data.all !== undefined) throw new Error();
      cover = true;
    } else {
      if (!Array.isArray(data.publication_ids) || typeof (data.all ?? false) !== 'boolean') throw new Error();
      ids = [...new Set(data.publication_ids.map((v) => String(v).toLowerCase()))];
      all = Boolean(data.all);
    }
  } catch {
    return reply(400, { error: 'invalid_request' });
  }
  if (
    !cover &&
    (ids.length < 1 || ids.length > MAX_IDS || ids.some((id) => !UUID_RE.test(id)) || (all && ids.length !== 1))
  ) {
    return reply(400, { error: 'invalid_request' });
  }

  if (cover) return coverReply(server, publicApiBase(config.url), reply);
  const args = { p_publication_ids: ids, p_all: all };

  const first = await server.rpc('portal_photo_paths', args);
  if (first.error) {
    console.error('portal-photos paths failure', first.error.code);
    return reply(500, { error: 'unexpected' });
  }
  const rows = (first.data ?? []) as PathRow[];
  if (rows.length === 0) return reply(200, { photos: {}, expires_in: SIGNED_URL_TTL_SECONDS });

  const issuedAt = Date.now();
  const signed = await server.storage.from(BUCKET).createSignedUrls(
    rows.map((r) => r.object_path),
    SIGNED_URL_TTL_SECONDS,
  );
  if (signed.error || !signed.data) {
    console.error('portal-photos signing failure');
    return reply(502, { error: 'unavailable' });
  }

  // Revalidação após a emissão: o que perdeu elegibilidade no intervalo não é entregue.
  const second = await server.rpc('portal_photo_paths', args);
  if (second.error) {
    console.error('portal-photos recheck failure', second.error.code);
    return reply(500, { error: 'unexpected' });
  }
  const stillEligible = new Set(((second.data ?? []) as PathRow[]).map(rowKey));

  const base = publicApiBase(config.url);
  const expiresAt = new Date(issuedAt + SIGNED_URL_TTL_SECONDS * 1000).toISOString();
  const photos: Record<string, Array<{ url: string; expires_at: string }>> = {};
  rows.forEach((row, i) => {
    const item = signed.data[i];
    if (!item || item.error || !item.signedUrl || !stillEligible.has(rowKey(row))) return;
    const u = new URL(item.signedUrl);
    const url = `${base}${u.pathname}${u.search}`;
    (photos[row.publication_id] ??= []).push({ url, expires_at: expiresAt });
  });
  return reply(200, { photos, expires_in: SIGNED_URL_TTL_SECONDS });
});

/** Capa escolhida: assina e só entrega se a escolha continuar pública com a mesma revisão. */
async function coverReply(
  server: ReturnType<typeof createClient>,
  base: string,
  reply: (status: number, body: Record<string, unknown>) => Response,
) {
  const first = await server.rpc('portal_cover_path');
  if (first.error) {
    console.error('portal-photos cover failure', first.error.code);
    return reply(500, { error: 'unexpected' });
  }
  const row = ((first.data ?? []) as CoverRow[])[0];
  if (!row) return reply(200, { cover: null, expires_in: SIGNED_URL_TTL_SECONDS });

  const issuedAt = Date.now();
  const signed = await server.storage.from(BUCKET).createSignedUrl(row.object_path, SIGNED_URL_TTL_SECONDS);
  if (signed.error || !signed.data?.signedUrl) {
    console.error('portal-photos cover signing failure');
    return reply(502, { error: 'unavailable' });
  }
  const second = await server.rpc('portal_cover_path');
  if (second.error) {
    console.error('portal-photos cover recheck failure', second.error.code);
    return reply(500, { error: 'unexpected' });
  }
  const again = ((second.data ?? []) as CoverRow[])[0];
  if (!again || again.object_path !== row.object_path || again.revision !== row.revision) {
    return reply(200, { cover: null, expires_in: SIGNED_URL_TTL_SECONDS });
  }
  const u = new URL(signed.data.signedUrl);
  return reply(200, {
    cover: {
      publication_id: row.publication_id,
      // Mesma revisão que `portal_config` informa: o portal só usa o link da aparência que leu.
      revision: row.appearance_version,
      url: `${base}${u.pathname}${u.search}`,
      expires_at: new Date(issuedAt + SIGNED_URL_TTL_SECONDS * 1000).toISOString(),
    },
    expires_in: SIGNED_URL_TTL_SECONDS,
  });
}
