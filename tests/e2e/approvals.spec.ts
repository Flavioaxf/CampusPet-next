import { expect, test, type Page } from '@playwright/test';
import { makePng } from '../support/images';
import {
  createAuthUser,
  readLocalEnv,
  signedInClient,
  syntheticEmail,
  syntheticPassword,
} from '../support/local-supabase';

const env = readLocalEnv();
const managerEmail = () => process.env.E2E_MANAGER_EMAIL ?? '';
const managerPassword = () => process.env.E2E_MANAGER_PASSWORD ?? '';
const volunteer = { email: syntheticEmail('vol.e3.e2e'), password: syntheticPassword() };
const suffix = Date.now().toString(36);
const animals = {
  death: `Óbito E2E ${suffix}`,
  adoption: `Adoção E2E ${suffix}`,
  publication: `Vitrine E2E ${suffix}`,
};
const ids: Record<keyof typeof animals, string> = { death: '', adoption: '', publication: '' };

test.describe.configure({ mode: 'serial' });

async function login(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible();
}

async function openTab(page: Page, animalId: string, tab: string) {
  await page.goto(`/app/animais/${animalId}`);
  await page.getByRole('tab', { name: tab }).click();
}

async function openPending(page: Page, animalName: string) {
  await page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Pendências' }).click();
  const item = page.getByRole('listitem').filter({ hasText: animalName });
  await item.getByRole('button', { name: 'Ver detalhes' }).click();
  return page.getByRole('dialog', { name: 'Detalhe da pendência' });
}

test.beforeAll(async () => {
  const id = await createAuthUser(env, volunteer.email, volunteer.password);
  const { client, session } = await signedInClient(env, managerEmail(), managerPassword());
  const { error } = await client.rpc('team_register_member', {
    p_user_id: id,
    p_display_name: 'Voluntário Pendências E2E',
    p_role: 'volunteer',
  });
  if (error) throw error;
  for (const key of Object.keys(animals) as Array<keyof typeof animals>) {
    const { data, error: createError } = await client.rpc('animal_create', { p_name: animals[key], p_species: 'dog' });
    if (createError) throw createError;
    ids[key] = data as string;
  }
  // Foto interna pelo proxy autenticado (mesmo caminho da interface).
  const form = new FormData();
  form.set('animal_id', ids.publication);
  form.set('file', new Blob([Buffer.from(makePng(16, 12))], { type: 'image/png' }), 'foto.png');
  const res = await fetch(`${env.apiUrl}/functions/v1/animal-photos`, {
    method: 'POST',
    headers: { apikey: env.publishableKey, Authorization: `Bearer ${session.access_token}` },
    body: form,
  });
  if (!res.ok) throw new Error(`upload ${res.status}`);
});

test('voluntário comunica óbito e propõe adoção sem efetivar', async ({ page }) => {
  await login(page, volunteer.email, volunteer.password);

  await openTab(page, ids.death, 'Situação e adoção');
  await page.getByRole('button', { name: 'Comunicar óbito' }).click();
  await page.getByLabel('Data desconhecida').check();
  await page.getByLabel('Causa (se conhecida)').fill('Causa fictícia');
  await page.getByRole('button', { name: 'Enviar para aprovação' }).click();
  await expect(page.getByText('A exposição pública foi suspensa até a decisão do gestor.')).toBeVisible();
  await expect(page.getByText('Exposição suspensa', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Situação atual').getByText('Em acompanhamento', { exact: true })).toBeVisible();

  await openTab(page, ids.adoption, 'Situação e adoção');
  await page.getByRole('button', { name: 'Propor adoção' }).click();
  await page.getByRole('button', { name: 'Enviar para aprovação' }).click();
  await expect(page.getByText('Escolha a origem da adoção.')).toBeVisible();
  await page.getByLabel('Origem').selectOption('external');
  await page.getByLabel('Nome do adotante').fill('Adotante Fictício E2E');
  await page.getByLabel('Contato do adotante').fill('adotante.e2e@exemplo.test');
  await page.getByRole('button', { name: 'Enviar para aprovação' }).click();
  await expect(page.getByText('Proposta de adoção enviada para aprovação do gestor.')).toBeVisible();
  await expect(page.getByLabel('Situação atual').getByText('Em acompanhamento', { exact: true })).toBeVisible();

  // O voluntário vê as próprias propostas, sem botões de decisão.
  const dialog = await openPending(page, animals.adoption);
  await expect(dialog.getByText('Adotante Fictício E2E')).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Aprovar' })).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: 'Cancelar pendência' })).toBeVisible();
});

test('gestor rejeita o óbito (suspensão permanece), remove a suspensão e aprova a adoção', async ({ page }) => {
  await login(page, managerEmail(), managerPassword());

  let dialog = await openPending(page, animals.death);
  await dialog.getByRole('button', { name: 'Rejeitar' }).click();
  await dialog.getByRole('button', { name: 'Confirmar rejeição' }).click();
  await expect(dialog.getByText('Informe o motivo.')).toBeVisible();
  await dialog.getByLabel('Motivo da rejeição').fill('Animal localizado vivo');
  await dialog.getByRole('button', { name: 'Confirmar rejeição' }).click();
  await expect(page.getByText('Pendência rejeitada.')).toBeVisible();

  await openTab(page, ids.death, 'Situação e adoção');
  await expect(page.getByText('A suspensão permanece até revisão explícita do gestor.')).toBeVisible();
  await page.getByRole('button', { name: 'Remover suspensão preventiva' }).click();
  await page.getByLabel('Motivo').fill('Elegibilidade revalidada');
  await page.getByRole('button', { name: 'Confirmar remoção' }).click();
  await expect(page.getByText('Suspensão removida.', { exact: false })).toBeVisible();
  await expect(page.getByText('Exposição suspensa', { exact: true })).toHaveCount(0);

  dialog = await openPending(page, animals.adoption);
  await expect(dialog.getByText('Adoção externa ao portal')).toBeVisible();
  await dialog.getByRole('button', { name: 'Aprovar' }).click();
  await expect(page.getByText('Pendência aprovada e efetivada.')).toBeVisible();

  await page.goto(`/app/animais/${ids.adoption}`);
  await expect(page.getByLabel('Situação atual').getByText('Adotado', { exact: true })).toBeVisible();
  await page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Adoções' }).click();
  await page.getByRole('tab', { name: 'Adoções efetivadas' }).click();
  const adoption = page.getByRole('listitem').filter({ hasText: animals.adoption });
  await expect(adoption.getByText('Adotante: Adotante Fictício E2E', { exact: false })).toBeVisible();
  await expect(adoption.getByText('Registrada por Voluntário Pendências E2E', { exact: false })).toBeVisible();
});

test('gestor publica snapshot com foto selecionada', async ({ page }) => {
  await login(page, managerEmail(), managerPassword());
  await openTab(page, ids.publication, 'Publicação');
  await expect(page.getByRole('tabpanel').getByText('Não publicado', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Editar publicação' }).click();
  await page.getByLabel('Disponível para adoção').check();
  await page.getByLabel('Publicar no portal', { exact: false }).check();
  await page.getByLabel('Descrição pública').fill('Cão dócil, procura um lar (texto fictício).');
  await page.getByRole('button', { name: 'Salvar publicação' }).click();
  await expect(page.getByText('Selecione ao menos uma foto para publicar.')).toBeVisible();
  await page.getByLabel('Usar foto 1').check();
  await page.getByRole('button', { name: 'Salvar publicação' }).click();
  await expect(page.getByText('Publicação atualizada.')).toBeVisible();
  await expect(page.getByText('Publicado', { exact: true })).toBeVisible();
  await expect(page.getByText('Elegível para exposição')).toBeVisible();
});
