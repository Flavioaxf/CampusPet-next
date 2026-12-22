import { expect, test, type Page } from '@playwright/test';
import { latestAuthLink, readLocalEnv, syntheticEmail, syntheticPassword } from '../support/local-supabase';

const env = readLocalEnv();
const managerEmail = () => process.env.E2E_MANAGER_EMAIL ?? '';
const managerPassword = () => process.env.E2E_MANAGER_PASSWORD ?? '';
const volunteerEmail = syntheticEmail('voluntario.e2e');
const volunteerPassword = syntheticPassword();

test.describe.configure({ mode: 'serial' });

async function login(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
}

async function loginAndWait(page: Page, email: string, password: string) {
  await login(page, email, password);
  await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible();
}

async function setPassword(page: Page, password: string) {
  await page.getByLabel('Nova senha').fill(password);
  await page.getByLabel('Confirmar senha').fill(password);
  await page.getByRole('button', { name: 'Salvar senha' }).click();
}

test('credenciais inválidas recebem mensagem genérica', async ({ page }) => {
  await login(page, 'inexistente@exemplo.test', 'SenhaErrada123');
  await expect(page.getByRole('alert')).toHaveText('E-mail ou senha inválidos.');
  await expect(page).toHaveURL(/\/login$/);
});

test('rota interna exige sessão', async ({ page }) => {
  await page.goto('/app/equipe');
  await expect(page).toHaveURL(/\/login$/);
});

test('gestor convida voluntário, que ativa o acesso com perfil restrito', async ({ browser }) => {
  const managerPage = await (await browser.newContext()).newPage();
  await loginAndWait(managerPage, managerEmail(), managerPassword());
  await expect(managerPage.getByRole('heading', { name: 'Visão geral' })).toBeVisible();
  await managerPage
    .getByRole('navigation', { name: 'Navegação principal' })
    .getByRole('link', { name: 'Equipe' })
    .click();
  await managerPage.getByRole('button', { name: 'Convidar integrante' }).click();
  const dialog = managerPage.getByRole('dialog');
  await dialog.getByLabel('Nome').fill('Voluntária E2E');
  await dialog.getByLabel('E-mail').fill(volunteerEmail);
  await dialog.getByRole('button', { name: 'Enviar convite' }).click();
  await expect(managerPage.getByText('Convite enviado.')).toBeVisible();
  await expect(
    managerPage.getByRole('listitem').filter({ hasText: volunteerEmail }).getByText('Pendente', { exact: true }),
  ).toBeVisible();

  const link = await latestAuthLink(env, volunteerEmail, 'invite');
  const volunteerPage = await (await browser.newContext()).newPage();
  await volunteerPage.goto(link);
  await expect(volunteerPage.getByRole('heading', { name: 'Ativar acesso' })).toBeVisible();
  // B-53: sair da página sem criar a senha não abre o painel; a pessoa volta para ela.
  await volunteerPage.goto('/app');
  await expect(volunteerPage.getByRole('heading', { name: 'Ativar acesso' })).toBeVisible();
  await setPassword(volunteerPage, volunteerPassword);
  await expect(volunteerPage.getByRole('banner').getByText('Voluntário', { exact: true })).toBeVisible();
  await expect(
    volunteerPage.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Equipe' }),
  ).toHaveCount(0);

  await volunteerPage.goto('/app/equipe');
  await expect(volunteerPage.getByText('Você não tem permissão para acessar esta página.')).toBeVisible();
});

test('convite que volta para a página inicial abre a página de senha (B-53)', async ({ browser }) => {
  const email = syntheticEmail('convite.inicial');
  const managerPage = await (await browser.newContext()).newPage();
  await loginAndWait(managerPage, managerEmail(), managerPassword());
  await managerPage.goto('/app/equipe');
  await managerPage.getByRole('button', { name: 'Convidar integrante' }).click();
  const dialog = managerPage.getByRole('dialog');
  await dialog.getByLabel('Nome').fill('Convite Inicial');
  await dialog.getByLabel('E-mail').fill(email);
  await dialog.getByRole('button', { name: 'Enviar convite' }).click();
  await expect(managerPage.getByText('Convite enviado.')).toBeVisible();

  // O Auth cai no endereço base quando não reconhece o retorno pedido.
  const link = new URL(await latestAuthLink(env, email, 'invite'));
  link.searchParams.set('redirect_to', new URL('/', managerPage.url()).href);
  const guest = await (await browser.newContext()).newPage();
  await guest.goto(link.href);
  await expect(guest.getByRole('heading', { name: 'Ativar acesso' })).toBeVisible();
  await expect(guest).toHaveURL(/\/convite/);
  await setPassword(guest, syntheticPassword());
  await expect(guest.getByRole('banner').getByText('Voluntário', { exact: true })).toBeVisible();
});

test('logout encerra a sessão e não reexibe dados internos', async ({ page }) => {
  await login(page, volunteerEmail, volunteerPassword);
  await expect(page.getByRole('banner').getByText('Voluntário', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByText('Você saiu da sua conta.')).toBeVisible();
  await page.goto('/app');
  await expect(page).toHaveURL(/\/login$/);
  const stored = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.includes('auth-token')));
  expect(stored).toHaveLength(0);
});

test('desativação durante o uso encerra a sessão aberta do voluntário', async ({ browser }) => {
  const volunteerPage = await (await browser.newContext()).newPage();
  await loginAndWait(volunteerPage, volunteerEmail, volunteerPassword);
  await expect(volunteerPage.getByRole('banner').getByText('Voluntário', { exact: true })).toBeVisible();

  const managerPage = await (await browser.newContext()).newPage();
  await loginAndWait(managerPage, managerEmail(), managerPassword());
  await managerPage.goto('/app/equipe');
  await managerPage.getByRole('button', { name: 'Desativar Voluntária E2E' }).click();
  await managerPage.getByRole('dialog').getByRole('button', { name: 'Confirmar desativação' }).click();
  await expect(managerPage.getByText(/foi desativado\(a\)/)).toBeVisible();

  await volunteerPage.reload();
  await expect(volunteerPage).toHaveURL(/\/login$/);
  await expect(volunteerPage.getByText(/não tem acesso ativo/)).toBeVisible();

  await managerPage.getByRole('button', { name: 'Reativar Voluntária E2E' }).click();
  await managerPage.getByRole('dialog').getByRole('button', { name: 'Confirmar reativação' }).click();
  await expect(managerPage.getByText(/foi reativado\(a\)/)).toBeVisible();
});

test('recuperação de senha não revela contas e redefine a senha pelo link', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('link', { name: 'Esqueci minha senha' }).click();
  await expect(page.getByRole('heading', { name: 'Recuperar senha' })).toBeVisible();
  await page.getByLabel('E-mail').fill(volunteerEmail);
  await page.getByRole('button', { name: 'Enviar instruções' }).click();
  await expect(page.getByText(/Se o e-mail estiver cadastrado/)).toBeVisible();

  const link = await latestAuthLink(env, volunteerEmail, 'recovery');
  await page.goto(link);
  await expect(page.getByRole('heading', { name: 'Redefinir senha' })).toBeVisible();
  await setPassword(page, syntheticPassword());
  await expect(page.getByRole('banner').getByText('Voluntário', { exact: true })).toBeVisible();
});

test('link ausente ou expirado não libera troca de senha da sessão já aberta', async ({ page }) => {
  await loginAndWait(page, managerEmail(), managerPassword());
  // Token da própria sessão aberta, em retorno incompleto (sem refresh token): o SDK o rejeita.
  const ownToken = await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => /^sb-.+-auth-token$/.test(k));
    return key ? (JSON.parse(localStorage.getItem(key) ?? '{}') as { access_token?: string }).access_token : undefined;
  });
  expect(ownToken).toBeTruthy();
  for (const url of [
    '/redefinir-senha',
    '/convite',
    '/redefinir-senha#error=access_denied&error_code=otp_expired',
    // Token forjado: o SDK o rejeita e mantém a sessão anterior, que não pode trocar a senha.
    '/redefinir-senha#access_token=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.x&refresh_token=r&expires_in=900&token_type=bearer&type=recovery',
    `/redefinir-senha#access_token=${ownToken}&type=recovery`,
  ]) {
    await page.goto('about:blank');
    await page.goto(url);
    await expect(page.getByText('Este link é inválido, expirou ou já foi usado')).toBeVisible();
    await expect(page.getByLabel('Nova senha')).toHaveCount(0);
  }
});

test('layout móvel oferece menu acessível', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 375, height: 812 } });
  const page = await context.newPage();
  await loginAndWait(page, managerEmail(), managerPassword());
  const toggle = page.getByRole('button', { name: 'Abrir menu' });
  await expect(toggle).toBeVisible();
  await toggle.click();
  await expect(
    page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Equipe' }),
  ).toBeVisible();
});
