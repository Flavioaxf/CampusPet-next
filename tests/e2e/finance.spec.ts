import { mkdir, utimes, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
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
  await page.getByRole('link', { name: 'Financeiro' }).click();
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

// Regressão: fechar o seletor de arquivos sem escolher fechava o formulário inteiro. O diálogo
// nativo do sistema não é automatizável; simula-se o evento que o navegador dispara ao cancelá-lo
// (`cancel` no campo de arquivo, com propagação, conforme a especificação HTML). A conferência com
// o seletor real do Windows/Edge fica no roteiro manual.
test('cancelar o seletor de arquivos mantém o formulário, os campos e os anexos', async ({ page }, testInfo) => {
  // Arquivos em disco: como no seletor real, o mesmo arquivo mantém nome, tamanho e data.
  const fileA = testInfo.outputPath('recibo-a.pdf');
  const fileB = testInfo.outputPath('recibo-b.pdf');
  await mkdir(dirname(fileA), { recursive: true });
  await writeFile(fileA, receipt);
  await writeFile(fileB, Buffer.from(makePdfText('/Lang(pt-BR)')));
  const uploads: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().includes('/functions/v1/financial-attachments')) {
      uploads.push(request.url());
    }
  });
  await login(page, volunteer.email, volunteer.password);
  await page.getByRole('link', { name: 'Financeiro' }).click();
  await page.getByRole('button', { name: 'Novo lançamento' }).click();
  const dialog = page.getByRole('dialog', { name: 'Novo lançamento' });
  await dialog.getByLabel('Categoria').selectOption({ label: categories.expense });
  await dialog.getByLabel('Descrição').fill('Rascunho que não pode se perder (fictício)');
  await dialog.getByLabel('Valor (R$)').fill('80,00');
  const files = dialog.getByLabel('Comprovantes', { exact: true });
  const cancelPicker = () =>
    files.evaluate((input) => input.dispatchEvent(new Event('cancel', { bubbles: true, cancelable: true })));
  const chosen = dialog.getByRole('list', { name: 'Comprovantes escolhidos' });

  // 1. Cancelar sem seleção prévia.
  await cancelPicker();
  await expect(dialog).toBeVisible();
  await expect(files).toBeFocused();
  await expect(dialog.getByLabel('Descrição')).toHaveValue('Rascunho que não pode se perder (fictício)');

  // 2. Cancelar com anexo anterior: o anexo continua na lista.
  await files.setInputFiles(fileA);
  await expect(chosen.getByRole('listitem')).toHaveCount(1);
  await cancelPicker();
  await expect(dialog).toBeVisible();
  await expect(chosen.getByText('recibo-a.pdf', { exact: false })).toBeVisible();
  await expect(dialog.getByLabel('Valor (R$)')).toHaveValue('80,00');

  // 3. Escolher de novo o mesmo arquivo não duplica; outro arquivo é acrescentado.
  await files.setInputFiles(fileA);
  await expect(dialog.getByText('Já estava na lista: recibo-a.pdf.')).toBeVisible();
  await files.setInputFiles(fileB);
  await expect(chosen.getByRole('listitem')).toHaveCount(2);

  // 4. Remoção explícita de um anexo, com o foco de volta ao campo.
  await dialog.getByRole('button', { name: 'Remover recibo-a.pdf' }).click();
  await expect(chosen.getByRole('listitem')).toHaveCount(1);
  await expect(chosen.getByText('recibo-b.pdf', { exact: false })).toBeVisible();
  await expect(files).toBeFocused();

  // 5. Esc no formulário continua sendo o cancelamento intencional; nada foi enviado.
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  expect(uploads).toEqual([]);
});

// Regressão: enquanto a escolha está em comparação (leitura assíncrona do conteúdo), o lançamento
// não pode ser enviado sem o novo comprovante; e a inclusão decide sobre a lista atual mesmo se um
// item for removido nesse intervalo. A leitura do conteúdo é suspensa sob comando do teste.
test('inclusão em andamento bloqueia o envio e decide sobre a lista atual', async ({ page }, testInfo) => {
  await page.addInitScript(`(() => {
    const read = Blob.prototype.arrayBuffer;
    window.__holdReads = false;
    window.__held = [];
    Blob.prototype.arrayBuffer = function () {
      if (!window.__holdReads) return read.call(this);
      return new Promise((resolve) => window.__held.push(() => resolve(read.call(this))));
    };
  })()`);
  const uploads: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().includes('/functions/v1/financial-attachments')) {
      uploads.push(request.url());
    }
  });
  // Dois comprovantes diferentes com o mesmo nome, tamanho e data, em pastas distintas.
  const notaA = testInfo.outputPath('pasta-a', 'nota.pdf');
  const notaB = testInfo.outputPath('pasta-b', 'nota.pdf');
  await mkdir(dirname(notaA), { recursive: true });
  await mkdir(dirname(notaB), { recursive: true });
  await writeFile(notaA, Buffer.from(makePdfText('/Lang(aa)')));
  await writeFile(notaB, Buffer.from(makePdfText('/Lang(bb)')));
  const sameTime = new Date('2026-12-01T10:00:00Z');
  await utimes(notaA, sameTime, sameTime);
  await utimes(notaB, sameTime, sameTime);
  const others = [1, 2, 3, 4].map((n) => ({
    name: `outro-${n}.pdf`,
    mimeType: 'application/pdf',
    buffer: Buffer.from(makePdfText(`/Lang(o${n})`)),
  }));

  await login(page, volunteer.email, volunteer.password);
  await page.getByRole('link', { name: 'Financeiro' }).click();
  await page.getByRole('button', { name: 'Novo lançamento' }).click();
  const dialog = page.getByRole('dialog', { name: 'Novo lançamento' });
  await dialog.getByLabel('Categoria').selectOption({ label: categories.expense });
  await dialog.getByLabel('Descrição').fill('Despesa com cinco notas (fictícia)');
  await dialog.getByLabel('Valor (R$)').fill('10,00');
  await dialog.getByLabel('Forma de pagamento').selectOption('pix');
  const files = dialog.getByLabel('Comprovantes', { exact: true });
  const chosen = dialog.getByRole('list', { name: 'Comprovantes escolhidos' });
  await files.setInputFiles(notaA);
  await expect(chosen.getByRole('listitem')).toHaveCount(1);
  await files.setInputFiles(others);
  await expect(chosen.getByRole('listitem')).toHaveCount(5);
  await expect(dialog.getByText('Preparando cópia sem metadados…')).toHaveCount(0);

  // Lista cheia; a nova nota tem os mesmos atributos da primeira e entra em comparação.
  await page.evaluate('window.__holdReads = true');
  await files.setInputFiles(notaB);
  await expect(dialog.getByText('Incluindo comprovantes escolhidos…')).toBeVisible();
  await dialog.getByRole('button', { name: 'Enviar para aprovação' }).click();
  await expect(dialog.getByText('Aguarde a inclusão dos comprovantes escolhidos', { exact: false })).toBeVisible();
  // Um item sai durante a comparação: a vaga aberta recebe a nova nota.
  await dialog.getByRole('button', { name: 'Remover outro-1.pdf' }).click();
  await expect(chosen.getByRole('listitem')).toHaveCount(4);
  await page.evaluate('window.__holdReads = false; window.__held.splice(0).forEach((release) => release())');

  await expect(dialog.getByText('Incluindo comprovantes escolhidos…')).toHaveCount(0);
  await expect(chosen.getByRole('listitem')).toHaveCount(5);
  await expect(chosen.getByText('nota.pdf', { exact: false })).toHaveCount(2);
  await expect(dialog.getByText('Limite de', { exact: false })).toHaveCount(0);
  await expect(dialog.getByText('Preparando cópia sem metadados…')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  expect(uploads).toEqual([]);
});

test('escolhas sobrepostas do mesmo arquivo incluem uma cópia só', async ({ page }, testInfo) => {
  await page.addInitScript(`(() => {
    const read = Blob.prototype.arrayBuffer;
    window.__holdReads = false;
    window.__held = [];
    Blob.prototype.arrayBuffer = function () {
      if (!window.__holdReads) return read.call(this);
      return new Promise((resolve) => window.__held.push(() => resolve(read.call(this))));
    };
  })()`);
  // Mesmos nome, tamanho e data: a segunda nota exige comparar o conteúdo, que fica suspenso.
  const notaA = testInfo.outputPath('pasta-a', 'nota.pdf');
  const notaB = testInfo.outputPath('pasta-b', 'nota.pdf');
  await mkdir(dirname(notaA), { recursive: true });
  await mkdir(dirname(notaB), { recursive: true });
  await writeFile(notaA, Buffer.from(makePdfText('/Lang(aa)')));
  await writeFile(notaB, Buffer.from(makePdfText('/Lang(bb)')));
  const sameTime = new Date('2026-12-01T10:00:00Z');
  await utimes(notaA, sameTime, sameTime);
  await utimes(notaB, sameTime, sameTime);

  await login(page, volunteer.email, volunteer.password);
  await page.getByRole('link', { name: 'Financeiro' }).click();
  await page.getByRole('button', { name: 'Novo lançamento' }).click();
  const dialog = page.getByRole('dialog', { name: 'Novo lançamento' });
  const files = dialog.getByLabel('Comprovantes', { exact: true });
  const chosen = dialog.getByRole('list', { name: 'Comprovantes escolhidos' });
  await files.setInputFiles(notaA);
  await expect(chosen.getByRole('listitem')).toHaveCount(1);
  await expect(dialog.getByText('Preparando cópia sem metadados…')).toHaveCount(0);

  await page.evaluate('window.__holdReads = true');
  await files.setInputFiles(notaB);
  await expect(dialog.getByText('Incluindo comprovantes escolhidos…')).toBeVisible();
  // A mesma nota escolhida de novo antes de a primeira inclusão terminar.
  await files.setInputFiles(notaB);
  await page.evaluate('window.__holdReads = false; window.__held.splice(0).forEach((release) => release())');

  await expect(dialog.getByText('Incluindo comprovantes escolhidos…')).toHaveCount(0);
  await expect(chosen.getByRole('listitem')).toHaveCount(2);
  await expect(dialog.getByText('Já estava na lista: nota.pdf.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});

test('gestor confere comprovante, aprova, estorna e vê totais sem materiais', async ({ page }) => {
  await login(page, managerEmail(), managerPassword());
  await page.getByRole('link', { name: 'Pendências' }).click();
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

  await page.getByRole('link', { name: 'Financeiro' }).click();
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
