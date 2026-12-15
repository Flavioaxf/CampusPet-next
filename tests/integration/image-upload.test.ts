// Envio direto de imagens às três funções (sem a preparação do navegador): comprovantes
// financeiros, fotos de animais e logotipo usam a mesma validação (supabase/functions/_shared/
// image.ts). Recusas não deixam objeto nem registro; imagens válidas são guardadas e devolvidas
// byte a byte iguais (e continuam válidas).
import type { SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { validateImage } from '../../supabase/functions/_shared/image';
import { uploadCases, type UploadCase } from '../support/image-cases';
import { localSql } from '../support/local-sql';
import { signedInClient } from '../support/local-supabase';

const env = inject('localEnv');
const managerCreds = inject('manager');
const FN = `${env.apiUrl}/functions/v1`;
let token = '';
let manager: SupabaseClient;
let animalId = '';

type Use = {
  name: string;
  prefix: 'photo' | 'attachment';
  limit: number;
  count: () => string;
  post: (c: UploadCase) => Promise<Response>;
  /** Lê de volta, pela própria função, o arquivo aceito. */
  read: (body: Record<string, string>) => Promise<Response>;
};

const auth = () => ({ apikey: env.publishableKey, Authorization: `Bearer ${token}` });
const form = (c: UploadCase, fields: Record<string, string> = {}) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  data.set('file', new Blob([Buffer.from(c.bytes)], { type: c.type }), 'arquivo');
  return data;
};
const objects = (bucket: string) => `(select count(*) from storage.objects where bucket_id = '${bucket}')`;

const uses: Use[] = [
  {
    name: 'comprovantes financeiros',
    prefix: 'attachment',
    limit: 10 * 1024 * 1024,
    count: () =>
      localSql(
        `select (select count(*) from app_private.financial_attachments) || ',' || ${objects('financial-attachments')};`,
      ),
    post: (c) => fetch(`${FN}/financial-attachments`, { method: 'POST', headers: auth(), body: form(c) }),
    read: (body) => fetch(`${FN}/financial-attachments?attachment_id=${body.attachment_id}`, { headers: auth() }),
  },
  {
    name: 'fotos de animais',
    prefix: 'photo',
    limit: 5 * 1024 * 1024,
    count: () =>
      localSql(`select (select count(*) from app_private.animal_photos) || ',' || ${objects('animal-photos')};`),
    post: (c) =>
      fetch(`${FN}/animal-photos`, { method: 'POST', headers: auth(), body: form(c, { animal_id: animalId }) }),
    read: (body) => fetch(`${FN}/animal-photos?photo_id=${body.photo_id}`, { headers: auth() }),
  },
  {
    name: 'logotipo',
    prefix: 'photo',
    limit: 5 * 1024 * 1024,
    count: () => localSql(`select ${objects('institution-brand')};`),
    post: (c) => fetch(`${FN}/institution-brand`, { method: 'POST', headers: auth(), body: form(c) }),
    read: () => fetch(`${FN}/institution-brand?audience=staff`, { headers: auth() }),
  },
];

beforeAll(async () => {
  const m = await signedInClient(env, managerCreds.email, managerCreds.password);
  token = m.session.access_token;
  manager = m.client;
  const { data, error } = await m.client.rpc('animal_create', {
    p_name: 'Animal das imagens (fictício)',
    p_species: 'cat',
  });
  if (error) throw error;
  animalId = data as string;
});

// O logotipo enviado aqui é retirado no fim (pela operação normal), como os demais testes esperam.
afterAll(async () => {
  const { error } = await manager.rpc('institution_logo_remove');
  if (error) throw error;
});

const cases = uploadCases();

describe.each(uses)('envio direto: $name', (use) => {
  it('recusa metadados, blocos inválidos e dados com sobras sem guardar nada', async () => {
    const refused = cases.filter((c) => c.expect !== 'ok');
    expect(refused.length).toBeGreaterThan(30);
    const before = use.count();
    const outcome: string[] = [];
    for (const c of refused) {
      const res = await use.post(c);
      const body = (await res.json()) as { error?: string };
      outcome.push(`${c.id}: ${res.status} ${body.error}`);
    }
    expect(outcome).toEqual(refused.map((c) => `${c.id}: 400 ${use.prefix}_${c.expect}`));
    expect(use.count()).toBe(before);
  });

  it('aceita imagens válidas e devolve exatamente o que foi guardado', { timeout: 120_000 }, async () => {
    const accepted = cases.filter((c) => c.expect === 'ok');
    expect(accepted.length).toBeGreaterThan(20);
    for (const c of accepted) {
      const res = await use.post(c);
      const body = (await res.json()) as Record<string, string>;
      expect(`${c.id}: ${res.status}`).toBe(`${c.id}: 200`);
      const stored = await use.read(body);
      expect(stored.status).toBe(200);
      expect(stored.headers.get('content-type')).toBe(c.type);
      const bytes = new Uint8Array(await stored.arrayBuffer());
      expect(Buffer.from(bytes).equals(Buffer.from(c.bytes))).toBe(true);
      expect((await validateImage(bytes, use.limit)).ok).toBe(true);
    }
  });
});
