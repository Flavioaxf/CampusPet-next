// Comprovantes financeiros (RF-09, docs/05 §6): proxy autenticado de envio e leitura.
// - Autoriza a cada requisição pelo perfil ativo e corte de sessão no banco, com o JWT do próprio
//   chamador (RPCs finance_attachment_*). O bucket é privado e não tem política para clientes:
//   nem leitura direta nem URL reutilizável; a revogação é imediata na desativação.
// - POST: valida o arquivo no servidor (JPEG/PNG sem metadados ou PDF sem conteúdo ativo, até
//   10 MB) e grava com a chave de servidor SOMENTE aqui. A autorização é conferida antes de ler o
//   corpo, que é lido com limite rígido. O comprovante fica reservado ao autor até
//   ser vinculado a um lançamento ou a uma pendência financeira.
// - GET ?attachment_id=: somente gestor ativo ou o autor do envio. Sempre como anexo para
//   download (nunca exibido), `nosniff`, CSP `sandbox` e sem cache.
// - Compensação igual à das fotos: só recusa conhecida do registro remove o objeto enviado.
import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import { shouldRemoveAfterRegisterError } from '../_shared/compensation.ts';
import { validateImage } from '../_shared/image.ts';
import { inspectPdf, MAX_PDF_BYTES } from '../_shared/pdf.ts';
import { parseAllowedOrigins } from '../_shared/origins.ts';

const BUCKET = 'financial-attachments';
const MAX_ATTACHMENT_BYTES = MAX_PDF_BYTES;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_REQUEST_BYTES = MAX_ATTACHMENT_BYTES + 64 * 1024;
const EXT_BY_MIME: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'application/pdf': 'pdf' };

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
    headers['Access-Control-Expose-Headers'] = 'Content-Disposition';
  }
  return headers;
}

function reply(origin: string | null, status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders(origin) });
}

const STATUS_BY_SQLSTATE: Record<string, number> = { '42501': 403, '22023': 400, PT404: 404, PT409: 409 };

function rpcFailure(origin: string | null, error: { code?: string; message?: string }) {
  const status = STATUS_BY_SQLSTATE[error.code ?? ''] ?? 500;
  if (status === 500) console.error('financial-attachments rpc failure', error.code);
  return reply(origin, status, { error: status === 500 ? 'unexpected' : (error.message ?? 'unexpected') });
}

/** Lê o corpo em partes e interrompe ao ultrapassar o limite (sem confiar em Content-Length). */
async function readLimited(req: Request, limit: number): Promise<Uint8Array | 'too_large'> {
  const reader = req.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > limit) {
      await reader.cancel().catch(() => undefined);
      return 'too_large';
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

type Checked = { ok: true; mime: string; ext: string } | { ok: false; error: string; status: number };

async function checkFile(bytes: Uint8Array): Promise<Checked> {
  if (bytes.length > MAX_ATTACHMENT_BYTES) return { ok: false, error: 'attachment_too_large', status: 413 };
  if (bytes.length >= 5 && new TextDecoder('latin1').decode(bytes.subarray(0, 5)) === '%PDF-') {
    const pdf = inspectPdf(bytes, MAX_ATTACHMENT_BYTES);
    return pdf.ok
      ? { ok: true, mime: 'application/pdf', ext: 'pdf' }
      : { ok: false, error: `attachment_${pdf.error}`, status: pdf.error === 'too_large' ? 413 : 400 };
  }
  // Contêiner e dados da imagem (sem bytes livres), antes de armazenar qualquer coisa.
  const image = await validateImage(bytes, MAX_ATTACHMENT_BYTES);
  return image.ok
    ? { ok: true, mime: image.info.mime, ext: image.info.ext }
    : { ok: false, error: `attachment_${image.error}`, status: image.error === 'too_large' ? 413 : 400 };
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

  if (req.method === 'POST') {
    const declaredLength = Number(req.headers.get('Content-Length') ?? '0');
    if (declaredLength > MAX_REQUEST_BYTES) return reply(origin, 413, { error: 'attachment_too_large' });
  }

  const url = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? Deno.env.get('SUPABASE_PUBLISHABLE_KEY');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_SECRET_KEY');
  if (!url || !anonKey || !serviceKey) {
    console.error('financial-attachments missing configuration');
    return reply(origin, 500, { error: 'unexpected' });
  }
  const authOptions = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };
  const userClient = createClient(url, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: authOptions,
  });
  const adminClient = createClient(url, serviceKey, { auth: authOptions });

  if (req.method === 'GET') {
    const attachmentId = new URL(req.url).searchParams.get('attachment_id') ?? '';
    if (!UUID_RE.test(attachmentId)) return reply(origin, 400, { error: 'invalid_request' });
    const access = await userClient.rpc('finance_attachment_access', { p_attachment_id: attachmentId });
    if (access.error) return rpcFailure(origin, access.error);
    const row = (access.data as Array<{ object_path: string; mime_type: string }> | null)?.[0];
    const ext = row ? EXT_BY_MIME[row.mime_type] : undefined;
    if (!row || !ext) return reply(origin, 404, { error: 'attachment_not_found' });
    const file = await adminClient.storage.from(BUCKET).download(row.object_path);
    if (file.error || !file.data) {
      console.error('financial-attachments download failure');
      return reply(origin, 502, { error: 'attachment_unavailable' });
    }
    const headers = corsHeaders(origin);
    headers['Content-Type'] = row.mime_type;
    headers['Cache-Control'] = 'no-store, private';
    headers['X-Content-Type-Options'] = 'nosniff';
    headers['Content-Security-Policy'] = "sandbox; default-src 'none'";
    headers['Content-Disposition'] = `attachment; filename="comprovante-${attachmentId.slice(0, 8)}.${ext}"`;
    return new Response(file.data, { status: 200, headers });
  }

  // Autorização atual (perfil ativo e corte de sessão) antes de ler ou interpretar o corpo.
  const allowed = await userClient.rpc('finance_attachment_check');
  if (allowed.error) return rpcFailure(origin, allowed.error);

  // Limite imposto ao corpo inteiro durante a leitura, mesmo sem Content-Length.
  const body = await readLimited(req, MAX_REQUEST_BYTES);
  if (body === 'too_large') return reply(origin, 413, { error: 'attachment_too_large' });
  let form: FormData;
  try {
    form = await new Response(body, {
      headers: { 'Content-Type': req.headers.get('Content-Type') ?? '' },
    }).formData();
  } catch {
    return reply(origin, 400, { error: 'invalid_request' });
  }
  const file = form.get('file');
  if (!(file instanceof File)) return reply(origin, 400, { error: 'invalid_request' });
  if (file.size > MAX_ATTACHMENT_BYTES) return reply(origin, 413, { error: 'attachment_too_large' });
  const bytes = new Uint8Array(await file.arrayBuffer());
  const check = await checkFile(bytes);
  if (!check.ok) return reply(origin, check.status, { error: check.error });

  const path = `${crypto.randomUUID()}.${check.ext}`;
  const upload = await adminClient.storage.from(BUCKET).upload(path, bytes, {
    contentType: check.mime,
    upsert: false,
  });
  if (upload.error) {
    console.error('financial-attachments upload failure');
    return reply(origin, 502, { error: 'attachment_upload_failed' });
  }

  const registered = await userClient.rpc('finance_attachment_register', {
    p_object_path: path,
    p_mime_type: check.mime,
    p_size_bytes: bytes.length,
  });
  if (registered.error) {
    if (shouldRemoveAfterRegisterError(registered.error.code)) {
      const cleanup = await adminClient.storage.from(BUCKET).remove([path]);
      if (cleanup.error) console.error('financial-attachments orphan cleanup failure');
    } else {
      console.error('financial-attachments ambiguous register result');
    }
    return rpcFailure(origin, registered.error);
  }
  return reply(origin, 200, { attachment_id: registered.data });
});
