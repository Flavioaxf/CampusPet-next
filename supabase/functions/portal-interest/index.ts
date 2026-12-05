// Formulário público de interesse em adoção (RF-07, RN-08; docs/04 §4.1; docs/05 §7).
// Sem conta. Ordem de proteção:
//   1. rate limit persistente ANTES de ler/validar o corpo (contam tentativas inválidas, honeypot e
//      recusas), por origem pseudonimizada no banco e por instalação; resposta 429 genérica;
//   2. leitura do corpo com limite rígido e validação de esquema;
//   3. honeypot: preenchido => resposta de sucesso genérica, nada é gravado;
//   4. função dedicada `portal_interest_receive` (chave de servidor; escopo mínimo): flags e
//      elegibilidade atuais, idempotência pública de 24 h (escopo fixo, independente de rede),
//      validação dos campos e registro "recebida".
// A resposta nunca contém PII nem identificador consultável. O corpo nunca é registrado em log.
import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import { clientOrigin, jsonReply, noPersist, preflight, readLimited, serverConfig, UUID_RE } from '../_shared/http.ts';

const METHODS = 'POST, OPTIONS';
const MAX_BODY_BYTES = 16 * 1024;
const RECEIVED = { status: 'received' };

type Body = {
  publication_id: string;
  request_key: string;
  contact_name: string;
  email: string | null;
  phone: string | null;
  message: string | null;
  notice_version: string;
  website: string;
};

const LIMITS: Record<string, number> = {
  contact_name: 200,
  email: 300,
  phone: 40,
  message: 2000,
  notice_version: 40,
  website: 300,
};

function parseBody(raw: Uint8Array): Body | null {
  let data: unknown;
  try {
    data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw));
  } catch {
    return null;
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
  const o = data as Record<string, unknown>;
  const allowed = new Set(['publication_id', 'request_key', ...Object.keys(LIMITS)]);
  if (Object.keys(o).some((k) => !allowed.has(k))) return null;
  if (typeof o.publication_id !== 'string' || !UUID_RE.test(o.publication_id)) return null;
  if (typeof o.request_key !== 'string' || !UUID_RE.test(o.request_key)) return null;
  for (const [key, max] of Object.entries(LIMITS)) {
    const v = o[key];
    if (v === undefined || v === null) continue;
    if (typeof v !== 'string' || v.length > max) return null;
  }
  if (typeof o.contact_name !== 'string' || typeof o.notice_version !== 'string') return null;
  return {
    publication_id: o.publication_id.toLowerCase(),
    request_key: o.request_key.toLowerCase(),
    contact_name: o.contact_name,
    email: (o.email as string | null | undefined) ?? null,
    phone: (o.phone as string | null | undefined) ?? null,
    message: (o.message as string | null | undefined) ?? null,
    notice_version: o.notice_version,
    website: (o.website as string | undefined) ?? '',
  };
}

Deno.serve(async (req) => {
  const origin = req.headers.get('Origin');
  const reply = (status: number, body: Record<string, unknown>) => jsonReply(origin, METHODS, status, body);
  if (req.method === 'OPTIONS') return preflight(origin, METHODS);
  if (req.method !== 'POST') return reply(405, { error: 'invalid_request' });

  const config = serverConfig();
  if (!config) {
    console.error('portal-interest missing configuration');
    return reply(500, { error: 'unexpected' });
  }
  const server = createClient(config.url, config.serviceKey, { auth: noPersist });

  // 1. Toda tentativa conta, inclusive de origem não permitida, malformada ou com honeypot.
  const hit = await server.rpc('portal_rate_hit', { p_origin: clientOrigin(req) });
  if (hit.error) {
    console.error('portal-interest rate limit failure', hit.error.code);
    return reply(503, { error: 'unavailable' });
  }
  if (hit.data !== true) return reply(429, { error: 'rate_limited' });

  // 2. Corpo limitado e esquema.
  const raw = await readLimited(req, MAX_BODY_BYTES);
  if (raw === 'too_large') return reply(413, { error: 'invalid_request' });
  const body = parseBody(raw);
  if (!body) return reply(400, { error: 'invalid_request' });

  // 3. Honeypot: robôs recebem a mesma resposta de sucesso, sem gravação.
  if (body.website.trim() !== '') return reply(200, RECEIVED);

  // 4. Recepção transacional.
  const result = await server.rpc('portal_interest_receive', {
    p_publication_id: body.publication_id,
    p_request_key: body.request_key,
    p_contact_name: body.contact_name,
    p_email: body.email,
    p_phone: body.phone,
    p_message: body.message,
    p_notice_version: body.notice_version,
  });
  if (result.error) {
    const { code, message } = result.error;
    if (code === '22023') return reply(400, { error: message ?? 'invalid_request' });
    if (code === 'PT404' || (code === 'PT409' && message === 'animal_not_eligible')) {
      return reply(404, { error: 'portal_unavailable' });
    }
    if (code === 'PT409' && message === 'idempotency_key_reused') return reply(409, { error: 'request_conflict' });
    console.error('portal-interest receive failure', code);
    return reply(500, { error: 'unexpected' });
  }
  return reply(200, RECEIVED);
});
