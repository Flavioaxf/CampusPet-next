import { expect, test, type Page } from '@playwright/test';
import {
  createAuthUser,
  readLocalEnv,
  signedInClient,
  syntheticEmail,
  syntheticPassword,
} from '../support/local-supabase';
import { makePdfText } from '../support/pdf';

const env = readLocalEnv();
const managerEmail = () => process.env.E2E_MANAGER_EMAIL ?? '';
const managerPassword = () => process.env.E2E_MANAGER_PASSWORD ?? '';
const volunteer = { email: syntheticEmail('vol.e4.e2e'), password: syntheticPassword() };
const volunteerName = 'Voluntária Financeiro E2E';
const suffix = Date.now().toString(36);
const categories = { expense: `Veterinário E2E ${suffix}`, donation: `Campanhas E2E ${suffix}` };

const receipt = Buffer.from(makePdfText());

test.describe.configure({ mode: 'serial' });

async function login(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible();
}

test.beforeAll(async () => {
  const id = await createAuthUser(env, volunteer.email, volunteer.password);
  const { client } = await signedInClient(env, managerEmail(), managerPassword());
  const { error } = await client.rpc('team_register_member', {
    p_user_id: id,
    p_display_name: volunteerName,
    p_role: 'volunteer',
  });
  if (error) throw error;
  for (const [kind, name] of [
    ['expense', categories.expense],
    ['donation', categories.donation],
  ] as const) {
    const created = await client.rpc('finance_category_create', { p_kind: kind, p_name: name });
    if (created.error) throw created.error;
  }
});

test('voluntário propõe despesa com comprovante; valor validado no cliente', async ({ page }) => {
  await login(page, volunteer.email, volunteer.password);
  await page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Financeiro' }).click();
  await expect(page.getByRole('heading', { name: 'Financeiro' })).toBeVisible();
  // Voluntário não vê totais nem categorias.
  await expect(page.getByRole('tab', { name: 'Resumo' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Novo lançamento' }).click();
  const dialog = page.getByRole('dialog', { name: 'Novo lançamento' });
  await dialog.getByLabel('Categoria').selectOption({ label: categories.expense });
  await dialog.getByLabel('Descrição').fill('Consulta veterinária (fictícia)');
  await dialog.getByLabel('Valor (R$)').fill('12,345');
  await dialog.getByLabel('Forma de pagamento').selectOption('pix');
  await dialog.getByRole('button', { name: 'Enviar para aprovação' }).click();
  await expect(
    dialog.getByText('Informe um valor positivo, com até duas casas decimais', { exact: false }),
  ).toBeVisible();

  await dialog.getByLabel('Valor (R$)').fill('1.234,56');
  await dialog
    .getByLabel('Comprovantes')
    .setInputFiles({ name: 'recibo.pdf', mimeType: 'application/pdf', buffer: receipt });
  await dialog.getByRole('button', { name: 'Enviar para aprovação' }).click();
  await expect(page.getByText('Lançamento enviado para aprovação do gestor.')).toBeVisible();
  // Ainda não confirmado: fora da lista oficial.
  await expect(page.getByText('Nenhum lançamento confirmado encontrado.')).toBeVisible();
});

test('gestor confere comprovante, aprova, estorna e vê totais sem materiais', async ({ page }) => {
  await login(page, managerEmail(), managerPassword());
  await page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Pendências' }).click();
  const item = page.getByRole('listitem').filter({ hasText: `Enviada por ${volunteerName}` });
  await item.getByRole('button', { name: 'Ver detalhes' }).click();
  const dialog = page.getByRole('dialog', { name: 'Detalhe da pendência' });
  await expect(dialog.getByText('Lançamento financeiro')).toBeVisible();
  await expect(dialog.getByText('R$ 1.234,56')).toBeVisible();
  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Baixar comprovante 1' }).click();
  expect((await download).suggestedFilename()).toMatch(/^comprovante-.*\.pdf$/);
  await dialog.getByRole('button', { name: 'Aprovar' }).click();
  await expect(page.getByText('Pendência aprovada e efetivada.')).toBeVisible();

  await page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Financeiro' }).click();
  const entry = page.getByRole('listitem').filter({ hasText: 'Consulta veterinária (fictícia)' });
  await expect(entry.getByText('R$ 1.234,56')).toBeVisible();
  await expect(entry.getByText(`Registrado por ${volunteerName}, confirmado por`, { exact: false })).toBeVisible();

  // Doação material: fora do saldo.
  await page.getByRole('button', { name: 'Novo lançamento' }).click();
  let form = page.getByRole('dialog', { name: 'Novo lançamento' });
  await form.getByLabel('Tipo').selectOption('material_donation');
  await form.getByLabel('Categoria').selectOption({ label: categories.donation });
  await form.getByLabel('Descrição').fill('Sacos de ração (fictício)');
  await form.getByLabel('Quantidade').fill('3');
  await form.getByLabel('Unidade').fill('saco');
  await form.getByLabel('Valor estimado (R$)').fill('300,00');
  await form.getByRole('button', { name: 'Confirmar lançamento' }).click();
  await expect(page.getByText('Lançamento confirmado.')).toBeVisible();

  // Doação em dinheiro confirmada diretamente.
  await page.getByRole('button', { name: 'Novo lançamento' }).click();
  form = page.getByRole('dialog', { name: 'Novo lançamento' });
  await form.getByLabel('Tipo').selectOption('monetary_donation');
  await form.getByLabel('Categoria').selectOption({ label: categories.donation });
  await form.getByLabel('Descrição').fill('Doação avulsa (fictícia)');
  await form.getByLabel('Valor (R$)').fill('50');
  await form.getByLabel('Forma de pagamento').selectOption('cash');
  await form.getByRole('button', { name: 'Confirmar lançamento' }).click();
  await expect(page.getByText('Lançamento confirmado.')).toBeVisible();

  await entry.getByRole('button', { name: 'Estornar' }).click();
  const reverse = page.getByRole('dialog', { name: 'Estornar lançamento' });
  await reverse.getByRole('button', { name: 'Confirmar estorno' }).click();
  await expect(reverse.getByText('Informe o motivo do estorno.')).toBeVisible();
  await reverse.getByLabel('Motivo do estorno').fill('Valor lançado em duplicidade');
  await reverse.getByRole('button', { name: 'Confirmar estorno' }).click();
  await expect(page.getByText('Estorno registrado.', { exact: false })).toBeVisible();
  await expect(entry.getByText('Estornado')).toBeVisible();
  await expect(entry.getByRole('button', { name: 'Estornar' })).toHaveCount(0);

  await page.getByRole('tab', { name: 'Resumo' }).click();
  const metric = (label: string) => page.locator('div', { has: page.getByText(label, { exact: true }) }).last();
  await expect(metric('Entradas do período')).toContainText('R$ 50,00');
  // Despesa e estorno no mesmo período se anulam.
  await expect(metric('Saídas do período')).toContainText('R$ 0,00');
  await expect(page.getByText('valor estimado R$ 300,00 (informativo)', { exact: false })).toBeVisible();
});
