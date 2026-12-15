// Logotipo institucional (RF-16, RN-17/18; docs/05 §6). Bucket privado `institution-brand`.
// - GET ?audience=public: sem conta; só com `portal_enabled = true` (independe da seção
//   institucional). Com o portal desativado não há novo acesso público à marca. Limite de pedidos
//   (B-19): cota própria de logotipo por endereço, independente das fotos e do formulário, sem
//   limite global; excedida, 429. A leitura da equipe não entra nessa cota.
// - GET ?audience=staff: integrante ativo (JWT próprio, revalidado no banco); independe do portal.
// - POST (multipart `file`): somente gestor ativo, autorizado ANTES de ler o corpo; leitura com
//   limite rígido; validação no servidor (JPEG/PNG até 5 MB, sem metadados); caminho aleatório
//   versionado; vínculo por RPC que confere o objeto armazenado.
// Bytes servidos com `no-store`, `nosniff` e CSP restritiva; nunca SVG/HTML.
import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import { shouldRemoveAfterRegisterError } from '../_shared/compensation.ts';
import { isSessionRejected } from '../_shared/session.ts';
import {
  clientOrigin,
  corsHeaders,
  jsonReply,
  noPersist,
  preflight,
  readLimited,
  serverConfig,
} from '../_shared/http.ts';
import { MAX_IMAGE_BYTES, validateImage } from '../_shared/image.ts';

const METHODS = 'GET, POST, OPTIONS';
const BUCKET = 'institution-brand';
const MAX_REQUEST_BYTES = MAX_IMAGE_BYTES + 64 * 1024;
const STATUS_BY_SQLSTATE: Record<string, number> = { '42501': 403, '22023': 400, PT404: 404, PT409: 409 };

Deno.serve(async (req) => {
  const origin = req.headers.get('Origin');
  const reply = (status: number, body: Record<string, unknown>) => jsonReply(origin, METHODS, status, body);
  const rpcFailure = (error: { code?: string; message?: string }) => {
    const status = STATUS_BY_SQLSTATE[error.code ?? ''] ?? 500;
    if (status === 500) console.error('institution-brand rpc failure', error.code);
    return reply(status, { error: status === 500 ? 'unexpected' : (error.message ?? 'unexpected') });
  };
  // Chamadas com o token do usuário: esta função dispensa a verificação de JWT do gateway (também
  // serve o logotipo público), então a recusa da sessão pelo PostgREST chega aqui e vira 401 (B-26).
  const userRpcFailure = (error: { code?: string; message?: string }) =>
    isSessionRejected(error.code) ? reply(401, { error: 'not_authenticated' }) : rpcFailure(error);
  if (req.method === 'OPTIONS') return preflight(origin, METHODS);
  if (req.method !== 'GET' && req.method !== 'POST') return reply(405, { error: 'invalid_request' });

  const config = serverConfig();
  if (!config) {
    console.error('institution-brand missing configuration');
    return reply(500, { error: 'unexpected' });
  }
  const server = createClient(config.url, config.serviceKey, { auth: noPersist });
  const authorization = req.headers.get('Authorization') ?? '';
  const userClient = () =>
    createClient(config.url, config.anonKey, {
      global: { headers: { Authorization: authorization } },
      auth: noPersist,
    });

  if (req.method === 'GET') {
    const audience = new URL(req.url).searchParams.get('audience');
    let rows: Array<{ object_path: string; mime_type: string }> | null;
    if (audience === 'public') {
      const address = clientOrigin(req);
      // Sem endereço do proxy confiável, as chamadas dividem uma cota (C-12): aviso sem dado pessoal (A-08).
      if (!address) console.warn('institution-brand origin unavailable');
      const hit = await server.rpc('portal_asset_rate_hit', { p_kind: 'logo', p_origin: address });
      if (hit.error) {
        console.error('institution-brand rate limit failure', hit.error.code);
        return reply(503, { error: 'unavailable' });
      }
      if (hit.data !== true) return reply(429, { error: 'rate_limited' });
      const res = await server.rpc('portal_logo');
      if (res.error) return rpcFailure(res.error);
      rows = res.data as typeof rows;
    } else if (audience === 'staff') {
      if (!authorization.startsWith('Bearer ')) return reply(401, { error: 'not_authenticated' });
      const res = await userClient().rpc('institution_logo_staff');
      if (res.error) return userRpcFailure(res.error);
      rows = res.data as typeof rows;
    } else {
      return reply(400, { error: 'invalid_request' });
    }
    const row = rows?.[0];
    if (!row || (row.mime_type !== 'image/jpeg' && row.mime_type !== 'image/png')) {
      return reply(404, { error: 'logo_not_found' });
    }
    const file = await server.storage.from(BUCKET).download(row.object_path);
    if (file.error || !file.data) {
      console.error('institution-brand download failure');
      return reply(502, { error: 'logo_unavailable' });
    }
    const headers = corsHeaders(origin, METHODS);
    headers['Content-Type'] = row.mime_type;
    headers['Cache-Control'] = 'no-store';
    headers['Content-Security-Policy'] = "default-src 'none'; sandbox";
    headers['Content-Disposition'] = 'inline';
    return new Response(file.data, { status: 200, headers });
  }

  // POST: autorização atual antes de ler qualquer byte do arquivo.
  if (!authorization.startsWith('Bearer ')) return reply(401, { error: 'not_authenticated' });
  const declared = Number(req.headers.get('Content-Length') ?? '0');
  if (declared > MAX_REQUEST_BYTES) return reply(413, { error: 'photo_too_large' });
  const user = userClient();
  const allowed = await user.rpc('institution_logo_check');
  if (allowed.error) return userRpcFailure(allowed.error);

  const raw = await readLimited(req, MAX_REQUEST_BYTES);
  if (raw === 'too_large') return reply(413, { error: 'photo_too_large' });
  let file: File;
  try {
    const form = await new Request('http://local/', {
      method: 'POST',
      headers: { 'Content-Type': req.headers.get('Content-Type') ?? '' },
      body: raw,
    }).formData();
    const value = form.get('file');
    if (!(value instanceof File)) return reply(400, { error: 'invalid_request' });
    file = value;
  } catch {
    return reply(400, { error: 'invalid_request' });
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  // Contêiner e dados da imagem (sem bytes livres), antes de armazenar qualquer coisa.
  const check = await validateImage(bytes);
  if (!check.ok) {
    return reply(check.error === 'too_large' ? 413 : 400, {
      error: check.error === 'too_large' ? 'photo_too_large' : `photo_${check.error}`,
    });
  }

  const path = `logo/${crypto.randomUUID()}.${check.info.ext}`;
  const upload = await server.storage.from(BUCKET).upload(path, bytes, {
    contentType: check.info.mime,
    cacheControl: '0',
    upsert: false,
  });
  if (upload.error) {
    console.error('institution-brand upload failure');
    return reply(502, { error: 'photo_upload_failed' });
  }
  const registered = await user.rpc('institution_logo_set', {
    p_object_path: path,
    p_mime_type: check.info.mime,
    p_size_bytes: bytes.length,
  });
  if (registered.error) {
    // Sessão recusada no registro (por exemplo, vencida durante o envio): nada foi executado no
    // banco, então o objeto recém-gravado é removido (B-26).
    if (shouldRemoveAfterRegisterError(registered.error.code) || isSessionRejected(registered.error.code)) {
      const cleanup = await server.storage.from(BUCKET).remove([path]);
      if (cleanup.error) console.error('institution-brand orphan cleanup failure');
    } else {
      console.error('institution-brand ambiguous register result');
    }
    return userRpcFailure(registered.error);
  }
  return reply(200, { status: 'updated' });
});
