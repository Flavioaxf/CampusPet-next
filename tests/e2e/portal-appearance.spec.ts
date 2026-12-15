import { expect, test, type Page } from '@playwright/test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { readLocalEnv, signedInClient } from '../support/local-supabase';
import { makePng } from '../support/images';

// Fase B (B-23): o gestor escolhe modelo, frase, foto de capa e enquadramento, confere a prévia e
// publica. Publicar não liga o portal desligado; com o portal ativo o visitante vê a capa escolhida;
// uma nova publicação do animal faz a capa voltar à padrão até nova escolha (regra da E3).
const env = readLocalEnv();
const managerEmail = () => process.env.E2E_MANAGER_EMAIL ?? '';
const managerPassword = () => process.env.E2E_MANAGER_PASSWORD ?? '';
const suffix = Date.now().toString(36);
const animalName = `Capitu ${suffix}`;
const headline = 'Todo encontro pode virar lar.';

test.describe.configure({ mode: 'serial' });

let client: SupabaseClient;
let animalId = '';
let publicationId = '';
const photoIds: string[] = [];
/** Nome do arquivo de cada foto no armazenamento, na ordem da publicação (o link leva o arquivo, não o id). */
let objectNames: string[] = [];

async function login(page: Page) {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(managerEmail());
  await page.getByLabel('Senha').fill(managerPassword());
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible();
}

async function publish(published: boolean) {
  const current = await client.rpc('publication_get', { p_animal_id: animalId });
  if (current.error) throw current.error;
  const res = await client.rpc('publication_set', {
    p_animal_id: animalId,
    p_payload: {
      adoption_available: true,
      published,
      public_name: animalName,
      species: 'dog',
      sex: 'female',
      age_group: 'adult',
      coat: null,
      description: 'Cadela tranquila (descrição fictícia).',
      photo_ids: photoIds,
    },
    p_expected_version: Number(current.data[0].animal_version),
    p_request_key: crypto.randomUUID(),
  });
  if (res.error) throw res.error;
  const after = await client.rpc('publication_get', { p_animal_id: animalId });
  publicationId = after.data[0].publication_id as string;
}

async function setPortal(enabled: boolean) {
  const current = await client.rpc('institution_settings_get');
  if (current.error) throw current.error;
  const s = current.data[0];
  const res = await client.rpc('institution_settings_update', {
    p_expected_version: s.version,
    p_settings: {
      name: s.name,
      description: s.description,
      primary_color: s.primary_color,
      secondary_color: s.secondary_color,
      general_contacts: s.general_contacts,
      whatsapp_number: s.whatsapp_number,
      social_links: s.social_links,
      donation_info: s.donation_info,
      timezone: s.timezone,
      portal_enabled: enabled,
      institution_enabled: s.institution_enabled,
      donations_enabled: s.donations_enabled,
      showcase_enabled: enabled,
      form_enabled: s.form_enabled,
      whatsapp_enabled: s.whatsapp_enabled,
      transparency_enabled: s.transparency_enabled,
      public_indicators_enabled: s.public_indicators_enabled,
    },
  });
  if (res.error) throw res.error;
}

/** Fotos da publicação como o visitante as recebe (exige vitrine ativa). */
async function publicObjectNames() {
  const res = await fetch(`${env.apiUrl}/functions/v1/portal-photos`, {
    method: 'POST',
    headers: { apikey: env.publishableKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ publication_ids: [publicationId], all: true }),
  });
  const body = (await res.json()) as { photos: Record<string, Array<{ url: string }>> };
  return (body.photos[publicationId] ?? []).map((p) => new URL(p.url).pathname.split('/').pop()!);
}

test.beforeAll(async () => {
  const signed = await signedInClient(env, managerEmail(), managerPassword());
  client = signed.client;
  const created = await client.rpc('animal_create', { p_name: animalName, p_species: 'dog' });
  if (created.error) throw created.error;
  animalId = created.data as string;
  for (const [w, h] of [
    [40, 30],
    [30, 40],
  ]) {
    const form = new FormData();
    form.set('animal_id', animalId);
    form.set('file', new Blob([Buffer.from(makePng(w!, h!))], { type: 'image/png' }), 'foto.png');
    const res = await fetch(`${env.apiUrl}/functions/v1/animal-photos`, {
      method: 'POST',
      headers: { apikey: env.publishableKey, Authorization: `Bearer ${signed.session.access_token}` },
      body: form,
    });
    photoIds.push(((await res.json()) as { photo_id: string }).photo_id);
  }
  await publish(true);
});

// As demais especificações esperam o portal desligado e a aparência padrão.
test.afterAll(async () => {
  await setPortal(false);
  const current = await client.rpc('portal_appearance_get');
  await client.rpc('portal_appearance_update', {
    p_expected_version: current.data?.[0]?.version,
    p_appearance: { model: 'classic', headline: null, focus_y: 50, cover_mode: 'default' },
  });
});

test('gestor escolhe a aparência, confere a prévia e salva sem ligar o portal', async ({ page, browser }) => {
  await login(page);
  await page
    .getByRole('navigation', { name: 'Navegação principal' })
    .getByRole('link', { name: 'Configurações' })
    .click();
  await page.getByRole('tab', { name: 'Modelo e capa' }).click();
  await expect(page.getByRole('heading', { name: 'Modelo e frase de abertura' })).toBeVisible();
  const card = page.getByRole('tabpanel', { name: 'Modelo e capa' });
  await expect(card.getByText('O portal está desligado.', { exact: false })).toBeVisible();

  await card.getByRole('radio', { name: /Foto em destaque/ }).check();
  await card.getByLabel('Frase de abertura').fill(headline);
  await card.getByRole('radio', { name: /Escolher uma foto/ }).check();
  // Radio visualmente oculto: a pessoa clica na miniatura, dentro do rótulo.
  const second = card.getByRole('radio', { name: `Foto 2 de 2 de ${animalName}` });
  // `has` procura dentro do rótulo: o seletor interno não pode partir do painel.
  await card.locator('label', { has: page.getByRole('radio', { name: `Foto 2 de 2 de ${animalName}` }) }).click();
  await expect(second).toBeChecked();
  await card.getByLabel('Enquadramento vertical').fill('30');
  // Prévia montada com o que está na tela, antes de publicar.
  await expect(card.getByRole('figure').filter({ hasText: 'Computador' }).getByText(headline)).toBeAttached();
  await card.getByRole('button', { name: 'Salvar modelo e capa' }).click();
  await expect(
    card.getByText('Modelo e capa salvos (4 alterações). O portal continua desligado para visitantes.'),
  ).toBeVisible();

  const visitor = await browser.newPage();
  await visitor.goto('/');
  await expect(visitor.getByRole('link', { name: 'Acesso da equipe' })).toBeVisible();
  await expect(visitor.getByText(headline)).toHaveCount(0);
  await visitor.close();
});

test('com o portal ativo, o visitante vê a frase e a foto escolhida', async ({ page }) => {
  await setPortal(true);
  objectNames = await publicObjectNames();
  expect(objectNames).toHaveLength(2);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: headline })).toBeVisible();
  const cover = page.getByRole('img', { name: `Foto de ${animalName}` }).first();
  await expect(cover).toBeVisible();
  await expect(cover).toHaveAttribute('src', new RegExp(objectNames[1]!));
  await expect(cover).toHaveCSS('object-position', '50% 30%');
  await expect(page.getByRole('link', { name: new RegExp(`Conhecer ${animalName}`) }).first()).toHaveAttribute(
    'href',
    `/adocao/${publicationId}`,
  );
});

test('nova publicação do animal faz a capa voltar à padrão até nova escolha', async ({ page }) => {
  await publish(false);
  await publish(true);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: headline })).toBeVisible();
  // Capa padrão: primeira foto do destaque mais recente, não a foto escolhida antes.
  const cover = page.getByRole('img', { name: `Foto de ${animalName}` }).first();
  await expect(cover).toHaveAttribute('src', new RegExp(objectNames[0]!));
  await expect(page.locator(`img[src*="${objectNames[1]}"]`)).toHaveCount(0);

  await login(page);
  await page
    .getByRole('navigation', { name: 'Navegação principal' })
    .getByRole('link', { name: 'Configurações' })
    .click();
  await page.getByRole('tab', { name: 'Modelo e capa' }).click();
  await expect(page.getByText('A foto de capa escolhida deixou de estar pública', { exact: false })).toBeVisible();
  await expect(page.getByRole('radio', { name: /Capa padrão/ })).toBeChecked();
});
