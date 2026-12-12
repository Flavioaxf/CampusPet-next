// Fotografias internas de animal (RF-03, RN-18, docs/05 §6): proxy autenticado de envio e leitura.
// - Autoriza a cada requisição pelo perfil ativo e corte de sessão no banco, com o JWT do próprio
//   chamador (RPCs animal_photo_*). Clientes não têm política no bucket: nem leitura direta nem
//   emissão de URL assinada; a revogação é imediata na desativação.
// - POST: valida o arquivo no servidor (assinatura, tamanho, dimensões, sem EXIF/XMP/texto) e
//   grava com a chave de servidor SOMENTE aqui.
// - GET ?photo_id=: devolve os bytes de foto registrada, sem cache (no-store).
// - POST JSON { photo_id, reason }: retirada pelo gestor (B-36). A RPC efetiva a retirada e a
//   auditoria numa transação; depois o arquivo é removido do Storage. Se a remoção falhar, a foto já
//   está inacessível e o arquivo fica para a limpeza (motivo `retired_photo`); repetir o pedido
//   refaz a remoção sem nova auditoria.
// - Storage e banco não são uma transação: recusa conhecida do registro remove o objeto; em
//   resultado ambíguo (transporte, resolução desconhecida, código não reconhecido) o objeto fica
//   para a limpeza de órfãos, pois o registro pode ter sido efetivado. Órfãos nunca são servidos (a leitura exige registro).
import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import { shouldRemoveAfterRegisterError } from '../_shared/compensation.ts';
import { MAX_IMAGE_BYTES, validateImage } from '../_shared/image.ts';
import { parseAllowedOrigins } from '../_shared/origins.ts';

const BUCKET = 'animal-photos';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Folga para o envelope multipart além do arquivo.
const MAX_REQUEST_BYTES = MAX_IMAGE_BYTES + 64 * 1024;
// Pedido de retirada: id e justificativa (até 500 caracteres), com folga.
const MAX_RETIRE_BYTES = 4 * 1024;

const allowedOrigins = parseAllowedOrigins((name) => Deno.env.get(name));

function corsHeaders(origin: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    'Cache-Control': 'no-store',
    'Content-Type': 'application/json; charset=utf-8',
    Vary: 'Origin',
  };
  if (origin && allowedOrigins.includes(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Headers'] = 'authorization, x-client-info, apikey, content-type';
    headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
  }
  return headers;
}

function reply(origin: string | null, status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders(origin) });
}

const STATUS_BY_SQLSTATE: Record<string, number> = { '42501': 403, '22023': 400, PT404: 404, PT409: 409 };

function rpcFailure(origin: string | null, error: { code?: string; message?: string }) {
  const status = STATUS_BY_SQLSTATE[error.code ?? ''] ?? 500;
  if (status === 500) console.error('animal-photos rpc failure', error.code);
  return reply(origin, status, { error: status === 500 ? 'unexpected' : (error.message ?? 'unexpected') });
}

Deno.serve(async (req) => {
  const origin = req.headers.get('Origin');
  if (req.method === 'OPTIONS') {
    return new Response(null, {
      status: origin && allowedOrigins.includes(origin) ? 204 : 403,
      headers: corsHeaders(origin),
    });
  }
  if (req.method !== 'POST' && req.method !== 'GET') return reply(origin, 405, { error: 'invalid_request' });
  if (origin && !allowedOrigins.includes(origin)) return reply(origin, 403, { error: 'not_authorized' });

  const authorization = req.headers.get('Authorization') ?? '';
  if (!authorization.startsWith('Bearer ')) return reply(origin, 401, { error: 'not_authenticated' });

  const isRetire = req.method === 'POST' && (req.headers.get('Content-Type') ?? '').startsWith('application/json');
  if (isRetire) {
    const declaredLength = Number(req.headers.get('Content-Length') ?? '0');
    if (declaredLength > MAX_RETIRE_BYTES) return reply(origin, 413, { error: 'invalid_request' });
  } else if (req.method === 'POST') {
    const declaredLength = Number(req.headers.get('Content-Length') ?? '0');
    if (declaredLength > MAX_REQUEST_BYTES) return reply(origin, 413, { error: 'photo_too_large' });
  }

  const url = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? Deno.env.get('SUPABASE_PUBLISHABLE_KEY');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_SECRET_KEY');
  if (!url || !anonKey || !serviceKey) {
    console.error('animal-photos missing configuration');
    return reply(origin, 500, { error: 'unexpected' });
  }
  const authOptions = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };
  const userClient = createClient(url, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: authOptions,
  });

  const adminClient = createClient(url, serviceKey, { auth: authOptions });

  if (req.method === 'GET') {
    const photoId = new URL(req.url).searchParams.get('photo_id') ?? '';
    if (!UUID_RE.test(photoId)) return reply(origin, 400, { error: 'invalid_request' });
    const access = await userClient.rpc('animal_photo_access', { p_photo_id: photoId });
    if (access.error) return rpcFailure(origin, access.error);
    const row = (access.data as Array<{ object_path: string; mime_type: string }> | null)?.[0];
    if (!row || (row.mime_type !== 'image/jpeg' && row.mime_type !== 'image/png')) {
      return reply(origin, 404, { error: 'photo_not_found' });
    }
    const file = await adminClient.storage.from(BUCKET).download(row.object_path);
    if (file.error || !file.data) {
      console.error('animal-photos download failure');
      return reply(origin, 502, { error: 'photo_unavailable' });
    }
    // B-36: uma retirada confirmada durante o download não deixa a resposta sair. Revalida o acesso
    // depois de baixar e descarta os bytes se a foto foi retirada (ou a conta perdeu o acesso). Uma
    // resposta que já começou a ser enviada antes da retirada não pode ser revogada.
    const recheck = await userClient.rpc('animal_photo_access', { p_photo_id: photoId });
    if (recheck.error) return rpcFailure(origin, recheck.error);
    const headers = corsHeaders(origin);
    headers['Content-Type'] = row.mime_type;
    headers['Cache-Control'] = 'no-store, private';
    headers['X-Content-Type-Options'] = 'nosniff';
    headers['Content-Disposition'] = 'inline';
    return new Response(file.data, { status: 200, headers });
  }

  if (isRetire) {
    let body: unknown;
    try {
      const text = await req.text();
      if (text.length > MAX_RETIRE_BYTES) return reply(origin, 413, { error: 'invalid_request' });
      body = JSON.parse(text);
    } catch {
      return reply(origin, 400, { error: 'invalid_request' });
    }
    const { photo_id: photoId, reason } = (body ?? {}) as { photo_id?: unknown; reason?: unknown };
    if (typeof photoId !== 'string' || !UUID_RE.test(photoId) || typeof reason !== 'string') {
      return reply(origin, 400, { error: 'invalid_request' });
    }
    const retired = await userClient.rpc('animal_photo_retire', { p_photo_id: photoId, p_reason: reason });
    if (retired.error) return rpcFailure(origin, retired.error);
    const row = (retired.data as Array<{ object_path: string; already_retired: boolean }> | null)?.[0];
    if (!row) return reply(origin, 500, { error: 'unexpected' });
    const removal = await adminClient.storage.from(BUCKET).remove([row.object_path]);
    if (removal.error) console.error('animal-photos retired file removal failure');
    return reply(origin, 200, {
      retired: true,
      already_retired: row.already_retired,
      file_removed: !removal.error,
    });
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return reply(origin, 400, { error: 'invalid_request' });
  }
  const animalId = form.get('animal_id');
  const file = form.get('file');
  if (typeof animalId !== 'string' || !UUID_RE.test(animalId) || !(file instanceof File)) {
    return reply(origin, 400, { error: 'invalid_request' });
  }

  // Autorização atual antes de processar ou armazenar qualquer byte.
  const allowed = await userClient.rpc('animal_photo_check', { p_animal_id: animalId });
  if (allowed.error) return rpcFailure(origin, allowed.error);

  if (file.size > MAX_IMAGE_BYTES) return reply(origin, 413, { error: 'photo_too_large' });
  const bytes = new Uint8Array(await file.arrayBuffer());
  // Contêiner e dados da imagem (sem bytes livres), antes de armazenar qualquer coisa.
  const check = await validateImage(bytes);
  if (!check.ok) {
    return reply(origin, check.error === 'too_large' ? 413 : 400, {
      error: check.error === 'too_large' ? 'photo_too_large' : `photo_${check.error}`,
    });
  }

  const path = `${animalId.toLowerCase()}/${crypto.randomUUID()}.${check.info.ext}`;
  const upload = await adminClient.storage.from(BUCKET).upload(path, bytes, {
    contentType: check.info.mime,
    // E5: as fotos aprovadas são servidas ao público por URL assinada de 300 s; sem cache do
    // navegador além da validade (docs/05 §6). A leitura interna segue pelo proxy, com no-store.
    cacheControl: '0',
    upsert: false,
  });
  if (upload.error) {
    console.error('animal-photos upload failure');
    return reply(origin, 502, { error: 'photo_upload_failed' });
  }

  const registered = await userClient.rpc('animal_photo_register', {
    p_animal_id: animalId,
    p_object_path: path,
    p_mime_type: check.info.mime,
    p_size_bytes: bytes.length,
    p_width: check.info.width,
    p_height: check.info.height,
  });
  if (registered.error) {
    // Só uma recusa conhecida do banco garante que nada foi registrado; qualquer outro resultado é
    // ambíguo e o objeto não é removido, para não quebrar um registro já efetivado.
    if (shouldRemoveAfterRegisterError(registered.error.code)) {
      const cleanup = await adminClient.storage.from(BUCKET).remove([path]);
      if (cleanup.error) console.error('animal-photos orphan cleanup failure');
    } else {
      console.error('animal-photos ambiguous register result');
    }
    return rpcFailure(origin, registered.error);
  }
  return reply(origin, 200, { photo_id: registered.data });
});
