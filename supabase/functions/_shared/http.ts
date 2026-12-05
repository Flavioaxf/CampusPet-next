// Utilitários HTTP das Edge Functions da E5 (portal e identidade). CORS restrito à allowlist
// (05 §7), respostas JSON sem cache e leitura de corpo com limite rígido.
import { parseAllowedOrigins } from './origins.ts';

export const allowedOrigins = parseAllowedOrigins((name) => Deno.env.get(name));

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function corsHeaders(origin: string | null, methods: string): Record<string, string> {
  const headers: Record<string, string> = {
    'Cache-Control': 'no-store',
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    Vary: 'Origin',
  };
  if (origin && allowedOrigins.includes(origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Headers'] = 'authorization, x-client-info, apikey, content-type';
    headers['Access-Control-Allow-Methods'] = methods;
  }
  return headers;
}

export function preflight(origin: string | null, methods: string): Response {
  return new Response(null, {
    status: origin && allowedOrigins.includes(origin) ? 204 : 403,
    headers: corsHeaders(origin, methods),
  });
}

export function jsonReply(origin: string | null, methods: string, status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders(origin, methods) });
}

/** Lê o corpo em partes e interrompe ao ultrapassar o limite (sem confiar em Content-Length). */
export async function readLimited(req: Request, limit: number): Promise<Uint8Array | 'too_large'> {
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

export type ServerConfig = { url: string; anonKey: string; serviceKey: string };

export function serverConfig(): ServerConfig | null {
  const url = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? Deno.env.get('SUPABASE_PUBLISHABLE_KEY');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? Deno.env.get('SUPABASE_SECRET_KEY');
  return url && anonKey && serviceKey ? { url, anonKey, serviceKey } : null;
}

export const noPersist = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };

/**
 * Origem do visitante para o rate limit, pseudonimizada no banco (nunca armazenada em claro nem
 * usada para idempotência). Entradas iniciais de `X-Forwarded-For` são enviadas pelo próprio
 * cliente e podem ser forjadas; vale a entrada acrescentada pelo proxy confiável mais externo,
 * contada a partir do fim (`APP_TRUSTED_PROXY_HOPS`, padrão 1: o gateway do Supabase). Origem
 * ausente compartilha um único balde, e o limite por instalação vale de qualquer forma (04 §4.1).
 */
export function clientOrigin(req: Request, hops = trustedProxyHops()): string {
  const entries = (req.headers.get('x-forwarded-for') ?? '')
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
  const picked = entries.length >= hops ? entries[entries.length - hops] : undefined;
  return (picked ?? '').slice(0, 100);
}

function trustedProxyHops(): number {
  const raw = Number(Deno.env.get('APP_TRUSTED_PROXY_HOPS') ?? '1');
  return Number.isInteger(raw) && raw >= 1 && raw <= 5 ? raw : 1;
}
