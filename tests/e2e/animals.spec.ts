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
const volunteer = { email: syntheticEmail('vol.animais.e2e'), password: syntheticPassword() };
const animalName = `Animal E2E ${Date.now().toString(36)}`;

test.describe.configure({ mode: 'serial' });

/** Simula o retorno à aba depois de os dados ficarem obsoletos (staleTime de 30 s). */
async function refetchOnReturn(page: Page) {
  await page.clock.fastForward(31_000);
  await page.evaluate("window.dispatchEvent(new Event('visibilitychange'))");
}

async function loginAndWait(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible();
}

test.beforeAll(async () => {
  // Voluntário sintético registrado pelo gestor via RPC (mesmo caminho do convite, sem e-mail).
  const id = await createAuthUser(env, volunteer.email, volunteer.password);
  const { client } = await signedInClient(env, managerEmail(), managerPassword());
  const { error } = await client.rpc('team_register_member', {
    p_user_id: id,
    p_display_name: 'Voluntário Animais E2E',
    p_role: 'volunteer',
  });
  if (error) throw error;
});

test('gestor cadastra, edita, registra e corrige saúde, envia foto e consulta auditoria', async ({ page }) => {
  await loginAndWait(page, managerEmail(), managerPassword());
  await page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Animais' }).click();
  await page.getByRole('link', { name: 'Cadastrar animal' }).click();

  // Validação: nome obrigatório.
  await page.getByRole('button', { name: 'Cadastrar', exact: true }).click();
  await expect(page.getByLabel('Nome ou identificação provisória')).toHaveAttribute('aria-invalid', 'true');

  await page.getByLabel('Nome ou identificação provisória').fill(animalName);
  await page.getByLabel('Espécie').selectOption('cat');
  await page.getByRole('button', { name: 'Cadastrar', exact: true }).click();
  await expect(page.getByText('Animal cadastrado.')).toBeVisible();
  await expect(page.getByRole('heading', { name: animalName })).toBeVisible();
  await expect(page.getByText('Indisponível para adoção')).toBeVisible();

  // Edição com mudança de condição de saúde gera histórico.
  await page.getByRole('button', { name: 'Editar dados' }).click();
  await page.getByLabel('Condição de saúde').selectOption('treatment');
  await page.getByLabel('Pelagem').fill('Tigrada');
  await page.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(page.getByText('Dados atualizados.')).toBeVisible();
  await expect(page.getByText('Tigrada')).toBeVisible();
  await page.getByRole('tab', { name: 'Histórico' }).click();
  await expect(page.getByText('Em tratamento', { exact: false }).first()).toBeVisible();

  // Evento de saúde e correção com motivo, preservando a versão anterior.
  await page.getByRole('tab', { name: 'Saúde' }).click();
  await expect(page.getByText('Nenhum evento de saúde registrado.')).toBeVisible();
  await page.getByRole('button', { name: 'Registrar evento' }).click();
  let dialog = page.getByRole('dialog');
  await dialog.getByLabel('Tipo').selectOption('weight');
  await dialog.getByLabel(/^Data/).fill('2026-11-30');
  await dialog.getByLabel('Peso (kg)').fill('4,2');
  await dialog.getByRole('button', { name: 'Registrar' }).click();
  await expect(page.getByText('Evento de saúde registrado.')).toBeVisible();
  await expect(page.getByText('4,2 kg')).toBeVisible();

  await page.getByRole('button', { name: /Corrigir/ }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel('Peso (kg)').fill('4,5');
  await dialog.getByRole('button', { name: 'Salvar correção' }).click();
  await expect(dialog.getByText('Informe o motivo da correção.')).toBeVisible();
  await dialog.getByLabel('Motivo da correção').fill('Balança recalibrada');
  await dialog.getByRole('button', { name: 'Salvar correção' }).click();
  await expect(page.getByText('Correção registrada; a versão anterior foi preservada.')).toBeVisible();
  await expect(page.getByText('4,5 kg')).toBeVisible();
  await expect(page.getByText('Balança recalibrada', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Ver versões anteriores' }).click();
  await expect(page.getByText('4,2 kg', { exact: true })).toBeVisible();
  await expect(page.getByText('Registro original', { exact: true })).toBeVisible();

  // Foto interna: redimensionada no navegador, validada no servidor, exibida via sessão.
  await page.getByRole('tab', { name: 'Fotos' }).click();
  await page.getByLabel('Adicionar fotografia interna').setInputFiles({
    name: 'foto.png',
    mimeType: 'image/png',
    buffer: Buffer.from(makePng(64, 48)),
  });
  await expect(page.getByText('Foto adicionada.')).toBeVisible();
  const img = page.getByRole('img', { name: /Foto enviada por/ });
  await expect(img).toBeVisible();
  await expect(img).toHaveAttribute('src', /^blob:/);

  // Auditoria do gestor filtrada por tipo.
  await page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Auditoria' }).click();
  // B-42: o filtro aplica ao escolher.
  await page.getByLabel('Tipo de registro').selectOption('health_event');
  await expect(page.getByText('Evento de saúde corrigido')).toBeVisible();
  await expect(page.getByText('Evento de saúde registrado').first()).toBeVisible();
});

test('voluntário consulta e registra, mas não arquiva nem acessa auditoria', async ({ page }) => {
  await loginAndWait(page, volunteer.email, volunteer.password);
  await expect(
    page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Auditoria' }),
  ).toHaveCount(0);
  await page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Animais' }).click();
  await page.getByLabel('Nome ou identificação').fill(animalName);
  await page.getByLabel('Nome ou identificação').press('Enter');
  await page.getByRole('link', { name: new RegExp(animalName) }).click();
  await expect(page.getByRole('heading', { name: animalName })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Arquivar' })).toHaveCount(0);

  // Evento criado pelo gestor não pode ser corrigido pelo voluntário.
  await page.getByRole('tab', { name: 'Saúde' }).click();
  await expect(page.getByText('4,5 kg')).toBeVisible();
  await expect(page.getByRole('button', { name: /Corrigir/ })).toHaveCount(0);

  // Voluntário registra vacina com próxima dose futura e corrige o próprio registro.
  await page.getByRole('button', { name: 'Registrar evento' }).click();
  let dialog = page.getByRole('dialog');
  await dialog.getByLabel('Tipo').selectOption('vaccination');
  await dialog.getByLabel(/^Data/).fill('2026-11-20');
  await dialog.getByLabel(/^Vacina/).fill('Antirrábica');
  await dialog.getByLabel(/^Próxima dose/).fill('2027-11-20');
  await dialog.getByRole('button', { name: 'Registrar' }).click();
  await expect(page.getByText('Evento de saúde registrado.')).toBeVisible();
  await expect(page.getByText('20/11/2027', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Corrigir Vacinação' }).click();
  dialog = page.getByRole('dialog');
  await dialog.getByLabel(/^Próxima dose/).fill('2027-12-01');
  await dialog.getByLabel('Motivo da correção').fill('Data de reforço ajustada');
  await dialog.getByRole('button', { name: 'Salvar correção' }).click();
  await expect(page.getByText('01/12/2027', { exact: true })).toBeVisible();

  await page.goto('/app/auditoria');
  await expect(page.getByText('Você não tem permissão para acessar esta página.')).toBeVisible();
});

test('edição aberta não sobrescreve alteração concorrente', async ({ browser }) => {
  const first = await (await browser.newContext()).newPage();
  const second = await (await browser.newContext()).newPage();
  await second.clock.install();
  for (const p of [first, second]) {
    await loginAndWait(p, managerEmail(), managerPassword());
    await p.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Animais' }).click();
    await p.getByRole('link', { name: new RegExp(animalName) }).click();
    await p.getByRole('button', { name: 'Editar dados' }).click();
  }
  await first.getByLabel('Pelagem').fill('Preta');
  await first.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(first.getByText('Dados atualizados.')).toBeVisible();

  // A segunda aba recarrega os dados em segundo plano (retorno de foco) e recebe a versão nova,
  // mas o rascunho continua com os valores e a versão de quando a edição foi aberta.
  const refreshed = second.waitForResponse((r) => r.url().includes('/rest/v1/rpc/animal_get') && r.ok());
  await refetchOnReturn(second);
  const fresh = (await (await refreshed).json()) as Array<{ coat: string }>;
  expect(fresh[0]?.coat).toBe('Preta');
  await expect(second.getByLabel('Pelagem')).toHaveValue('Tigrada');
  await second.getByLabel('Localização descritiva').fill('Bloco B');
  await second.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(second.getByText('Os dados foram alterados por outra pessoa.', { exact: false })).toBeVisible();
  await second.reload();
  await expect(second.getByText('Preta')).toBeVisible();
  await expect(second.getByText('Bloco B')).toHaveCount(0);
});

test('diálogo de arquivamento não se inverte após arquivamento concorrente', async ({ browser }) => {
  const first = await (await browser.newContext()).newPage();
  const second = await (await browser.newContext()).newPage();
  await second.clock.install();
  for (const p of [first, second]) {
    await loginAndWait(p, managerEmail(), managerPassword());
    await p.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Animais' }).click();
    await p.getByRole('link', { name: new RegExp(animalName) }).click();
  }
  await second.getByRole('button', { name: 'Arquivar' }).click();
  await second.getByRole('dialog').getByLabel('Motivo').fill('Motivo do segundo gestor');

  await first.getByRole('button', { name: 'Arquivar' }).click();
  await first.getByRole('dialog').getByLabel('Motivo').fill('Encerramento concorrente');
  await first.getByRole('dialog').getByRole('button', { name: 'Confirmar arquivamento' }).click();
  await expect(first.getByText('Animal arquivado.')).toBeVisible();

  const refreshed = second.waitForResponse((r) => r.url().includes('/rest/v1/rpc/animal_get') && r.ok());
  await refetchOnReturn(second);
  await refreshed;
  const dialog = second.getByRole('dialog');
  await expect(dialog.getByRole('button', { name: 'Confirmar arquivamento' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Confirmar arquivamento' }).click();
  // Já arquivado: a operação é idempotente e não vira restauração.
  await expect(second.getByText('Animal arquivado.')).toBeVisible();
  await second.reload();
  await expect(second.getByText('Arquivado', { exact: true })).toBeVisible();

  // Restaura para o teste seguinte.
  await first.reload();
  await first.getByRole('button', { name: 'Restaurar' }).click();
  await first.getByRole('dialog').getByLabel('Motivo').fill('Retorno ao fluxo');
  await first.getByRole('dialog').getByRole('button', { name: 'Confirmar restauração' }).click();
  await expect(first.getByText('Animal restaurado.')).toBeVisible();
});

test('diálogo de arquivamento aberto recusa versão superada por edição concorrente', async ({ browser }) => {
  const first = await (await browser.newContext()).newPage();
  const second = await (await browser.newContext()).newPage();
  await second.clock.install();
  for (const p of [first, second]) {
    await loginAndWait(p, managerEmail(), managerPassword());
    await p.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Animais' }).click();
    await p.getByRole('link', { name: new RegExp(animalName) }).click();
  }
  await second.getByRole('button', { name: 'Arquivar' }).click();
  await second.getByRole('dialog').getByLabel('Motivo').fill('Motivo com versão antiga');

  await first.getByRole('button', { name: 'Editar dados' }).click();
  await first.getByLabel('Pelagem').fill('Branca');
  await first.getByRole('button', { name: 'Salvar alterações' }).click();
  await expect(first.getByText('Dados atualizados.')).toBeVisible();

  const refreshed = second.waitForResponse((r) => r.url().includes('/rest/v1/rpc/animal_get') && r.ok());
  await refetchOnReturn(second);
  const fresh = (await (await refreshed).json()) as Array<{ coat: string; archived_at: string | null }>;
  expect(fresh[0]).toMatchObject({ coat: 'Branca', archived_at: null });
  const dialog = second.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Confirmar arquivamento' }).click();
  await expect(dialog.getByText('Os dados foram alterados por outra pessoa.', { exact: false })).toBeVisible();
  await second.reload();
  await expect(second.getByRole('button', { name: 'Arquivar' })).toBeVisible();
  await expect(second.getByText('Arquivado', { exact: true })).toHaveCount(0);
});

test('gestor arquiva com motivo; registro fica somente leitura', async ({ page }) => {
  await loginAndWait(page, managerEmail(), managerPassword());
  await page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Animais' }).click();
  await page.getByRole('link', { name: new RegExp(animalName) }).click();
  await page.getByRole('button', { name: 'Arquivar' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Confirmar arquivamento' }).click();
  await expect(dialog.getByText('Informe o motivo.')).toBeVisible();
  await dialog.getByLabel('Motivo').fill('Cadastro de teste encerrado');
  await dialog.getByRole('button', { name: 'Confirmar arquivamento' }).click();
  await expect(page.getByText('Animal arquivado.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Editar dados' })).toHaveCount(0);
  await page.getByRole('tab', { name: 'Saúde' }).click();
  await expect(page.getByRole('button', { name: 'Registrar evento' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Corrigir/ })).toHaveCount(0);
});
