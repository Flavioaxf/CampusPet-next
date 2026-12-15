import { mkdir, utimes, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import {
  adminClient,
  createAuthUser,
  readLocalEnv,
  signedInClient,
  syntheticEmail,
  syntheticPassword,
} from '../support/local-supabase';
import { inspectImage } from '../../supabase/functions/_shared/image';
import { makeIndexedPng, makeJpeg, makePng } from '../support/images';
import { localSql } from '../support/local-sql';
import { makePdfText } from '../support/pdf';

const env = readLocalEnv();
const managerEmail = () => process.env.E2E_MANAGER_EMAIL ?? '';
const managerPassword = () => process.env.E2E_MANAGER_PASSWORD ?? '';
const volunteer = { email: syntheticEmail('vol.e4.e2e'), password: syntheticPassword() };
const volunteerName = 'Voluntária Financeiro E2E';
const suffix = Date.now().toString(36);
const categories = { expense: `Veterinário E2E ${suffix}`, donation: `Campanhas E2E ${suffix}` };
const animalName = `Bidu E2E ${suffix}`;
let animalId = '';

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
  const animal = await client.rpc('animal_create', { p_name: animalName, p_species: 'dog' });
  if (animal.error) throw animal.error;
  animalId = animal.data as string;
});

/** Valor em reais exibido no cartão de um total (o rótulo é o texto exato do cartão). */
async function totalOf(scope: Page | ReturnType<Page['locator']>, label: string) {
  const text = await scope.getByText(label, { exact: true }).locator('..').innerText();
  const value = /-?R\$\s?[\d.]+,\d{2}/.exec(text)?.[0]; // \s também cobre o espaço não separável do formato pt-BR.
  if (!value) throw new Error(`total sem valor: ${label}`);
  return value;
}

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
  // B-35: valor inválido preenchido de uma vez fica como veio (a máscara não o transforma) e é recusado.
  await dialog.getByLabel('Valor (R$)').fill('12,345');
  await expect(dialog.getByLabel('Valor (R$)')).toHaveValue('12,345');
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
  await page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Financeiro' }).click();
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
  await expect(dialog.getByLabel('Valor (R$)')).toHaveValue('R$ 80,00');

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
  await page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Financeiro' }).click();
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
  await page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Financeiro' }).click();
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
  await page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Pendências' }).click();
  const item = page.getByRole('listitem').filter({ hasText: volunteerName });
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
  await expect(entry.getByText(volunteerName, { exact: true })).toBeVisible();
  await expect(entry.getByText('Confirmado por', { exact: true })).toBeVisible();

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
  // B-34: a doação em dinheiro não tem categoria; o campo nem aparece.
  await expect(form.getByLabel('Categoria')).toHaveCount(0);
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
  await expect(entry.getByText('Estornado', { exact: true })).toBeVisible();
  await expect(entry.getByRole('button', { name: 'Estornar' })).toHaveCount(0);

  // Totais acima da lista: mesmo período e mesmos valores do Resumo, inclusive com o estorno.
  const totals = page.getByRole('region', { name: /^Totais de/ });
  await expect(totals).toBeVisible();
  // A regra dos totais fica recolhida em "Como funciona?" (B-42).
  await page.getByRole('button', { name: 'Como funciona?' }).click();
  await expect(page.getByText(/doações materiais não entram no saldo/)).toBeVisible();
  const today = await page.getByLabel('Fim do período').inputValue();
  const [y, m, d] = today.split('-');
  const balanceLabel = `Saldo das movimentações até ${d}/${m}/${y}`;
  // Despesa e estorno no mesmo período se anulam (a despesa estornada continua na lista).
  await expect(totals.getByText('Despesas líquidas', { exact: true }).locator('..')).toContainText('R$ 0,00');
  const above = {
    income: await totalOf(totals, 'Entradas'),
    expenses: await totalOf(totals, 'Despesas líquidas'),
    result: await totalOf(totals, 'Resultado do período'),
    balance: await totalOf(totals, balanceLabel),
  };
  // O filtro Tipo muda só a lista.
  await page.getByLabel('Tipo', { exact: true }).selectOption('monetary_donation');
  await expect(
    page.getByRole('list', { name: 'Lançamentos' }).getByText('Consulta veterinária (fictícia)'),
  ).toHaveCount(0);
  expect(await totalOf(totals, 'Despesas líquidas')).toBe(above.expenses);
  expect(await totalOf(totals, 'Entradas')).toBe(above.income);
  await page.getByLabel('Tipo', { exact: true }).selectOption('');

  await page.getByRole('tab', { name: 'Resumo' }).click();
  expect(await totalOf(page, 'Entradas do período')).toBe(above.income);
  expect(await totalOf(page, 'Saídas do período')).toBe(above.expenses);
  expect(await totalOf(page, 'Resultado do período')).toBe(above.result);
  expect(await totalOf(page, 'Saldo das movimentações registradas')).toBe(above.balance);
  const metric = (label: string) => page.locator('div', { has: page.getByText(label, { exact: true }) }).last();
  await expect(metric('Entradas do período')).toContainText('R$ 50,00');
  // Despesa e estorno no mesmo período se anulam.
  await expect(metric('Saídas do período')).toContainText('R$ 0,00');
  await expect(page.getByText('valor estimado R$ 300,00 (informativo)', { exact: false })).toBeVisible();
});

test('gestor: despesa geral por padrão; desmarcar o vínculo descarta o animal escolhido', async ({ page }) => {
  await login(page, managerEmail(), managerPassword());
  await page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Financeiro' }).click();
  const general = `Despesa geral ${suffix} (fictícia)`;
  const linked = `Despesa do Bidu ${suffix} (fictícia)`;

  async function fill(description: string) {
    await page.getByRole('button', { name: 'Novo lançamento' }).click();
    const form = page.getByRole('dialog', { name: 'Novo lançamento' });
    await form.getByLabel('Categoria').selectOption({ label: categories.expense });
    await form.getByLabel('Descrição').fill(description);
    await form.getByLabel('Valor (R$)').fill('21,00');
    await form.getByLabel('Forma de pagamento').selectOption('pix');
    return form;
  }

  // 1. Escolhe um animal, desmarca e confirma: a despesa fica sem vínculo.
  let form = await fill(general);
  const link = form.getByRole('checkbox', { name: 'Vincular a um animal' });
  await expect(link).not.toBeChecked();
  await expect(form.getByRole('combobox', { name: /^Animal/ })).toHaveCount(0);
  await link.check();
  const search = form.getByRole('combobox', { name: /^Animal/ });
  await search.fill('Bidu E2E');
  await form.getByRole('option', { name: new RegExp(animalName) }).click();
  await expect(form.getByText(`Despesa vinculada a ${animalName}.`)).toBeVisible();
  await link.uncheck();
  await expect(search).toHaveCount(0);
  await form.getByRole('button', { name: 'Confirmar lançamento' }).click();
  await expect(page.getByText('Lançamento confirmado.')).toBeVisible();
  expect(
    localSql(
      `select coalesce(animal_id::text, 'sem vínculo') from app_private.financial_entries where description = '${general}';`,
    ),
  ).toBe('sem vínculo');

  // 2. Vínculo escolhido pelo teclado: aparece no lançamento e na base.
  form = await fill(linked);
  await form.getByRole('checkbox', { name: 'Vincular a um animal' }).check();
  const box = form.getByRole('combobox', { name: /^Animal/ });
  await box.fill('Bidu E2E');
  await expect(form.getByRole('option', { name: new RegExp(animalName) })).toBeVisible();
  await box.press('ArrowDown');
  await box.press('Enter');
  await expect(box).toHaveValue(animalName);
  await expect(form).toBeVisible();
  await form.getByRole('button', { name: 'Confirmar lançamento' }).click();
  await expect(page.getByText('Lançamento confirmado.')).toBeVisible();
  const card = page.getByRole('listitem').filter({ hasText: linked });
  await expect(card.getByRole('link', { name: animalName })).toBeVisible();
  expect(localSql(`select animal_id from app_private.financial_entries where description = '${linked}';`)).toBe(
    animalId,
  );
  await expect(page.getByRole('listitem').filter({ hasText: general }).getByText('Animal:')).toHaveCount(0);

  // 3. No diálogo modal nativo: o primeiro Esc fecha só a lista; o segundo fecha o formulário.
  form = await fill(`Rascunho ${suffix} (fictício)`);
  await form.getByRole('checkbox', { name: 'Vincular a um animal' }).check();
  const again = form.getByRole('combobox', { name: /^Animal/ });
  await again.fill('Bidu E2E');
  await expect(again).toHaveAttribute('aria-expanded', 'true');
  await again.press('Escape');
  await expect(again).toHaveAttribute('aria-expanded', 'false');
  await expect(form).toBeVisible();
  await again.press('Escape');
  await expect(form).toHaveCount(0);
});

/** Valor em centavos de um texto monetário ("R$ 1.234,56", "-R$ 12,50" ou "1234.56"). */
function cents(value: string): number {
  const negative = value.trim().startsWith('-');
  const digits = value.replace(/\D/g, '');
  return (negative ? -1 : 1) * Number(digits);
}

test('gestor: mês anterior e estorno no mês seguinte conferem nas abas Lançamentos e Resumo', async ({ page }) => {
  const { client } = await signedInClient(env, managerEmail(), managerPassword());
  const today = localSql(`select app_private.institution_today()::text;`);
  const [y, m] = today.split('-').map(Number) as [number, number];
  const prevYear = m === 1 ? y - 1 : y;
  const prevMonth = m === 1 ? 12 : m - 1;
  const pad = (n: number) => String(n).padStart(2, '0');
  const prevStart = `${prevYear}-${pad(prevMonth)}-01`;
  const prevEnd = localSql(`select (date '${prevStart}' + interval '1 month' - interval '1 day')::date::text;`);
  const prevDay = `${prevYear}-${pad(prevMonth)}-10`;
  const monthStart = `${y}-${pad(m)}-01`;
  const br = (iso: string) => iso.split('-').reverse().join('/');

  const categoryOf = (name: string) =>
    localSql(`select id from app_private.financial_categories where name = '${name.replace(/'/g, "''")}';`);
  const summary = async (from: string, to: string) => {
    const { data, error } = await client.rpc('finance_summary', { p_from: from, p_to: to });
    if (error) throw error;
    const row = data![0]!;
    return {
      income: cents(row.income),
      expenses: cents(row.expenses),
      result: cents(row.result),
      balance: cents(row.balance_until_to),
    };
  };
  // Situação antes deste teste (outros testes também lançam): os valores esperados são somados a ela.
  const basePrev = await summary(prevStart, prevEnd);
  const baseNow = await summary(monthStart, today);

  const create = async (payload: Record<string, unknown>) => {
    const { data, error } = await client.rpc('finance_entry_create', {
      p_payload: payload,
      p_request_key: crypto.randomUUID(),
    });
    if (error) throw error;
    return data as string;
  };
  const tag = `mês anterior ${suffix}`;
  await create({
    kind: 'monetary_donation',
    effective_on: prevDay,
    description: `Doação do ${tag} (fictícia)`,
    amount: '1000.00',
    method: 'pix',
  });
  await create({
    kind: 'expense',
    category_id: categoryOf(categories.expense),
    effective_on: prevDay,
    description: `Despesa do ${tag} (fictícia)`,
    amount: '300.00',
    method: 'pix',
  });
  const reversed = await create({
    kind: 'expense',
    category_id: categoryOf(categories.expense),
    effective_on: prevDay,
    description: `Despesa estornada no mês seguinte ${suffix} (fictícia)`,
    amount: '200.00',
    method: 'pix',
  });
  const reversal = await client.rpc('finance_entry_reverse', {
    p_entry_id: reversed,
    p_effective_on: today,
    p_reason: 'Cobrança cancelada (fictícia)',
    p_request_key: crypto.randomUUID(),
  });
  if (reversal.error) throw reversal.error;

  // Esperado: no mês anterior, entradas 1.000 e despesas 500 (o estorno ainda não existia).
  // No mês atual, o estorno de 200 reduz as despesas; o saldo acumulado leva o mês anterior.
  const expectedPrev = {
    income: basePrev.income + 100000,
    expenses: basePrev.expenses + 50000,
    result: basePrev.result + 50000,
    balance: basePrev.balance + 50000,
  };
  const expectedNow = {
    income: baseNow.income,
    expenses: baseNow.expenses - 20000,
    result: baseNow.result + 20000,
    balance: baseNow.balance + 70000,
  };
  expect(expectedNow.result).not.toBe(expectedNow.balance);

  await login(page, managerEmail(), managerPassword());
  await page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Financeiro' }).click();
  const totals = page.getByRole('region', { name: /^Totais de/ });
  const read = async (scope: Page | ReturnType<Page['locator']>, labels: [string, string, string, string]) => ({
    income: cents(await totalOf(scope, labels[0])),
    expenses: cents(await totalOf(scope, labels[1])),
    result: cents(await totalOf(scope, labels[2])),
    balance: cents(await totalOf(scope, labels[3])),
  });
  const above = (to: string) =>
    read(totals, ['Entradas', 'Despesas líquidas', 'Resultado do período', `Saldo das movimentações até ${br(to)}`]);
  const resumo = () =>
    read(page, [
      'Entradas do período',
      'Saídas do período',
      'Resultado do período',
      'Saldo das movimentações registradas',
    ]);

  // Lançamentos, mês atual (padrão).
  await expect(page.getByRole('heading', { name: `Totais de ${br(monthStart)} a ${br(today)}` })).toBeVisible();
  await expect.poll(above.bind(null, today)).toEqual(expectedNow);

  // Lançamentos, mês anterior: a despesa estornada aparece com a marca de estorno.
  await page.getByLabel('Início do período').fill(prevStart);
  await page.getByLabel('Fim do período').fill(prevEnd);
  await expect(page.getByRole('heading', { name: `Totais de ${br(prevStart)} a ${br(prevEnd)}` })).toBeVisible();
  await expect.poll(above.bind(null, prevEnd)).toEqual(expectedPrev);
  const reversedCard = page
    .getByRole('list', { name: 'Lançamentos' })
    .getByRole('listitem')
    .filter({ hasText: `Despesa estornada no mês seguinte ${suffix}` });
  await expect(reversedCard.getByText('Estornado', { exact: true })).toBeVisible();

  // Todo o histórico: resultado e saldo coincidem.
  await page.getByRole('button', { name: 'Todo o histórico' }).click();
  await expect(page.getByLabel('Início do período')).toHaveValue('');
  await expect(page.getByRole('heading', { name: `Totais de todo o histórico até ${br(today)}` })).toBeVisible();
  const all = await above(today);
  expect(all.result).toBe(all.balance);
  expect(all.balance).toBe(expectedNow.balance);
  await page.getByRole('button', { name: 'Mês atual' }).click();
  await expect(page.getByLabel('Início do período')).toHaveValue(monthStart);

  // Resumo: mesmos valores para os dois períodos.
  await page.getByRole('tab', { name: 'Resumo' }).click();
  await expect.poll(resumo).toEqual(expectedNow);
  await page.getByLabel('Início do período').fill(prevStart);
  await page.getByLabel('Fim do período').fill(prevEnd);
  await expect.poll(resumo).toEqual(expectedPrev);
});

// ---- Comprovantes em imagem: cópia sem metadados preparada no navegador ----------------------

/** Bloco EXIF fictício (big-endian): aparelho, orientação e GPS. */
function exifSegment(orientation: number): Buffer {
  const tiff = Buffer.alloc(84);
  tiff.write('MM', 0, 'latin1');
  tiff.writeUInt16BE(42, 2);
  tiff.writeUInt32BE(8, 4);
  tiff.writeUInt16BE(3, 8);
  const entry = (at: number, tag: number, type: number, count: number, value: number) => {
    tiff.writeUInt16BE(tag, at);
    tiff.writeUInt16BE(type, at + 2);
    tiff.writeUInt32BE(count, at + 4);
    tiff.writeUInt32BE(value, at + 8);
  };
  entry(10, 0x010f, 2, 15, 50); // Make
  entry(22, 0x0112, 3, 1, orientation << 16); // Orientation (SHORT nos 2 primeiros bytes)
  entry(34, 0x8825, 4, 1, 66); // GPSInfo
  tiff.write('CameraFicticia\0', 50, 'latin1');
  tiff.writeUInt16BE(1, 66);
  entry(68, 0x0001, 2, 2, 0x53000000); // GPSLatitudeRef = "S"
  const payload = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]);
  const header = Buffer.from([0xff, 0xe1, 0, 0]);
  header.writeUInt16BE(payload.length + 2, 2);
  return Buffer.concat([header, payload]);
}

/** Foto JPEG real (decodificável) gerada pelo navegador: metade esquerda vermelha, direita azul. */
async function realJpeg(page: Page): Promise<Buffer> {
  // Código executado no navegador (texto: a configuração dos testes não inclui tipos do DOM).
  const base64 = await page.evaluate<string>(`(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 40;
    canvas.height = 20;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ff0000';
    ctx.fillRect(0, 0, 20, 20);
    ctx.fillStyle = '#0000ff';
    ctx.fillRect(20, 0, 20, 20);
    return canvas.toDataURL('image/jpeg', 0.95).split(',')[1];
  })()`);
  return Buffer.from(base64, 'base64');
}

/** Cor do pixel central da borda superior da imagem enviada, decodificada pelo navegador. */
async function topCenterColor(page: Page, bytes: Buffer, mime: string) {
  return page.evaluate<string>(`(async () => {
    const blob = await (await fetch('data:${mime};base64,${bytes.toString('base64')}')).blob();
    const bitmap = await createImageBitmap(blob);
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(bitmap, 0, 0);
    const [r, g, b] = ctx.getImageData(Math.floor(bitmap.width / 2), 1, 1, 1).data;
    return r > 150 && b < 100 ? 'vermelho' : b > 150 && r < 100 ? 'azul' : 'outro(' + r + ',' + g + ',' + b + ')';
  })()`);
}

/**
 * Registra, dentro da página, cada arquivo que a aplicação entrega ao `fetch` da função de
 * comprovantes e o identificador devolvido (o Playwright não expõe corpos montados com Blob).
 */
async function trackUploads(page: Page) {
  await page.addInitScript(`(() => {
    const sent = (window.__sentReceipts = []);
    const original = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input.url;
      const body = init && init.body;
      if (url.includes('/functions/v1/financial-attachments') && body instanceof FormData) {
        const file = body.get('file');
        const bytes = new Uint8Array(await file.arrayBuffer());
        let bin = '';
        for (const b of bytes) bin += String.fromCharCode(b);
        const item = { b64: btoa(bin), id: '' };
        sent.push(item);
        const response = await original(input, init);
        response.clone().json().then((j) => { item.id = j.attachment_id || ''; }, () => {});
        return response;
      }
      return original(input, init);
    };
  })()`);
  return async () => {
    const raw = await page.evaluate<Array<{ b64: string; id: string }>>('window.__sentReceipts');
    return raw.map((item) => ({ bytes: Buffer.from(item.b64, 'base64'), id: item.id }));
  };
}

async function storedCopy(attachmentId: string): Promise<Buffer> {
  const path = localSql(`select object_path from app_private.financial_attachments where id = '${attachmentId}';`);
  const { data, error } = await adminClient(env).storage.from('financial-attachments').download(path);
  if (error || !data) throw new Error('cópia armazenada indisponível');
  return Buffer.from(await data.arrayBuffer());
}

test('voluntário: JPEG com orientação e GPS e PNG com textos são enviados como cópia limpa; PDF sem alteração', async ({
  page,
}) => {
  const uploaded = await trackUploads(page);
  await login(page, volunteer.email, volunteer.password);
  const original = await realJpeg(page);
  // EXIF logo após o SOI: orientação 6 (girar 90° no sentido horário) e GPS fictício.
  const jpeg = Buffer.concat([original.subarray(0, 2), exifSegment(6), original.subarray(2)]);
  const png = Buffer.from(
    makePng(6, 4, [
      ['tEXt', new TextEncoder().encode('Comment\0local ficticio')],
      ['tIME', new Uint8Array([7, 234, 12, 5, 10, 0, 0])],
      // Paleta opcional em PNG de cor verdadeira: não altera os pixels e é descartada.
      ['PLTE', new TextEncoder().encode('paleta ficticia!!!')],
    ]),
  );
  // PNG indexado (a paleta é indispensável) com texto fictício.
  const indexed = Buffer.from(makeIndexedPng(6, 4, [['tEXt', new TextEncoder().encode('Author\0pessoa ficticia')]]));

  await page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Financeiro' }).click();
  await page.getByRole('button', { name: 'Novo lançamento' }).click();
  const dialog = page.getByRole('dialog', { name: 'Novo lançamento' });
  await dialog.getByLabel('Categoria').selectOption({ label: categories.expense });
  await dialog.getByLabel('Descrição').fill('Compra com nota fotografada (fictícia)');
  await dialog.getByLabel('Valor (R$)').fill('45,90');
  await dialog.getByLabel('Forma de pagamento').selectOption('pix');
  await expect(dialog.getByText('o que aparece nelas continua visível', { exact: false })).toBeVisible();
  await dialog.getByLabel('Comprovantes', { exact: true }).setInputFiles([
    { name: 'nota.jpg', mimeType: 'image/jpeg', buffer: jpeg },
    { name: 'print.png', mimeType: 'image/png', buffer: png },
    { name: 'recibo.pdf', mimeType: 'application/pdf', buffer: receipt },
    { name: 'indexado.png', mimeType: 'image/png', buffer: indexed },
  ]);
  const chosen = dialog.getByRole('list', { name: 'Comprovantes escolhidos' });
  await expect(chosen.getByText('Cópia sem metadados pronta para envio.')).toHaveCount(3);
  await expect(chosen.getByText('Pronto para envio, sem alteração.')).toHaveCount(1);
  await dialog.getByRole('button', { name: 'Enviar para aprovação' }).click();
  await expect(page.getByText('Lançamento enviado para aprovação do gestor.')).toBeVisible();

  const sent = await uploaded();
  expect(sent).toHaveLength(4);
  const [sentJpeg, sentPng, sentPdf, sentIndexed] = sent.map((s) => s.bytes);
  // JPEG: sem EXIF/GPS/aparelho, já na orientação correta (40×20 girada para 20×40), tamanho integral.
  expect(inspectImage(sentJpeg!, 10 * 1024 * 1024)).toMatchObject({ ok: true, info: { width: 20, height: 40 } });
  expect(sentJpeg!.includes('CameraFicticia')).toBe(false);
  expect(sentJpeg!.includes('Exif')).toBe(false);
  expect(await topCenterColor(page, sentJpeg!, 'image/jpeg')).toBe('vermelho');
  // PNG: sem textos nem data, dados da imagem intactos.
  expect(sentPng!.equals(Buffer.from(makePng(6, 4)))).toBe(true);
  // PDF: exatamente o arquivo escolhido.
  expect(sentPdf!.equals(receipt)).toBe(true);
  // PNG indexado: paleta preservada, texto removido, e o navegador decodifica a cópia.
  expect(sentIndexed!.equals(Buffer.from(makeIndexedPng(6, 4)))).toBe(true);
  expect(await topCenterColor(page, sentIndexed!, 'image/png')).toBe('vermelho');
  // A cópia armazenada (bucket privado) é a que foi enviada.
  for (const item of sent) expect((await storedCopy(item.id)).equals(item.bytes)).toBe(true);
});

test('falha na preparação: formulário preservado, nada enviado e lançamento não confirmado sem o anexo', async ({
  page,
}) => {
  const uploaded = await trackUploads(page);
  await login(page, volunteer.email, volunteer.password);
  await page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Financeiro' }).click();
  await page.getByRole('button', { name: 'Novo lançamento' }).click();
  const dialog = page.getByRole('dialog', { name: 'Novo lançamento' });
  await dialog.getByLabel('Categoria').selectOption({ label: categories.expense });
  await dialog.getByLabel('Descrição').fill('Nota com arquivo danificado (fictícia)');
  await dialog.getByLabel('Valor (R$)').fill('12,00');
  await dialog.getByLabel('Forma de pagamento').selectOption('pix');
  const files = dialog.getByLabel('Comprovantes', { exact: true });
  await files.setInputFiles([
    { name: 'cortada.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(makeJpeg(4, 3, true)).subarray(0, 30) },
    { name: 'enorme.png', mimeType: 'image/png', buffer: Buffer.from(makePng(9000, 1)) },
    // Estrutura aceita pelo servidor, mas pixels corrompidos: o navegador não consegue lê-la.
    {
      name: 'ilegivel.png',
      mimeType: 'image/png',
      buffer: Buffer.from(makePng(4, 3, [['IDAT', new TextEncoder().encode('dados corrompidos')]])),
    },
  ]);
  const chosen = dialog.getByRole('list', { name: 'Comprovantes escolhidos' });
  await expect(chosen.getByText('Nada foi enviado.', { exact: false })).toHaveCount(3);
  await expect(chosen.getByText('grande demais', { exact: false })).toBeVisible();
  await expect(chosen.getByText('Não foi possível ler esta imagem.', { exact: false })).toBeVisible();
  await dialog.getByRole('button', { name: 'Enviar para aprovação' }).click();
  await expect(dialog.getByText('Há comprovante com problema.', { exact: false })).toBeVisible();
  await expect(dialog.getByLabel('Descrição')).toHaveValue('Nota com arquivo danificado (fictícia)');
  // Nova tentativa de preparo mantém a recusa; o original nunca é enviado.
  await dialog.getByRole('button', { name: 'Tentar preparar cortada.jpg de novo' }).click();
  await expect(chosen.getByText('Nada foi enviado.', { exact: false })).toHaveCount(3);
  expect(await uploaded()).toHaveLength(0);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});

test('gestor: cópia limpa e nova tentativa após falha não duplica anexo nem lançamento', async ({ page }) => {
  const uploaded = await trackUploads(page);
  await login(page, managerEmail(), managerPassword());
  const png = Buffer.from(makePng(5, 5, [['tEXt', new TextEncoder().encode('Author\0pessoa ficticia')]]));
  const description = `Nota do gestor ${suffix} (fictícia)`;
  // A primeira gravação do lançamento falha na rede; a segunda passa.
  let blocked = false;
  await page.route('**/rest/v1/rpc/finance_entry_create', async (route) => {
    if (!blocked) {
      blocked = true;
      await route.abort('failed');
    } else {
      await route.continue();
    }
  });
  await page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Financeiro' }).click();
  await page.getByRole('button', { name: 'Novo lançamento' }).click();
  const dialog = page.getByRole('dialog', { name: 'Novo lançamento' });
  await dialog.getByLabel('Categoria').selectOption({ label: categories.expense });
  await dialog.getByLabel('Descrição').fill(description);
  await dialog.getByLabel('Valor (R$)').fill('33,30');
  await dialog.getByLabel('Forma de pagamento').selectOption('cash');
  await dialog.getByLabel('Comprovantes', { exact: true }).setInputFiles({
    name: 'nota.png',
    mimeType: 'image/png',
    buffer: png,
  });
  await expect(dialog.getByText('Cópia sem metadados pronta para envio.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Confirmar lançamento' }).click();
  await expect(dialog.getByRole('alert')).toBeVisible();
  await expect(dialog.getByLabel('Descrição')).toHaveValue(description);
  await dialog.getByRole('button', { name: 'Confirmar lançamento' }).click();
  await expect(page.getByText('Lançamento confirmado.')).toBeVisible();

  const sent = await uploaded();
  expect(sent).toHaveLength(1);
  expect(sent[0]!.bytes.equals(Buffer.from(makePng(5, 5)))).toBe(true);
  const counts = localSql(
    `select count(distinct e.id) || ',' || count(a.id) from app_private.financial_entries e
       left join app_private.financial_attachments a on a.entry_id = e.id
      where e.description = '${description}';`,
  );
  expect(counts).toBe('1,1');
  expect((await storedCopy(sent[0]!.id)).equals(sent[0]!.bytes)).toBe(true);
});

test('B-34: doação em dinheiro do voluntário sem categoria no formulário, no card e no detalhe da pendência', async ({
  page,
  browser,
}) => {
  const description = `Doação de bazar ${suffix} (fictícia)`;
  await login(page, volunteer.email, volunteer.password);
  await page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Financeiro' }).click();
  await page.getByRole('button', { name: 'Novo lançamento' }).click();
  const form = page.getByRole('dialog', { name: 'Novo lançamento' });
  await form.getByLabel('Tipo').selectOption('monetary_donation');
  await expect(form.getByLabel('Categoria')).toHaveCount(0);
  await form.getByLabel('Descrição').fill(description);
  await form.getByLabel('Valor (R$)').fill('75,40');
  await form.getByLabel('Forma de pagamento').selectOption('cash');
  await form.getByRole('button', { name: 'Enviar para aprovação' }).click();
  await expect(page.getByText('Lançamento enviado para aprovação do gestor.')).toBeVisible();

  // O gestor numa sessão separada do navegador.
  const managerContext = await browser.newContext();
  const managerPage = await managerContext.newPage();
  await login(managerPage, managerEmail(), managerPassword());
  await managerPage
    .getByRole('navigation', { name: 'Navegação principal' })
    .getByRole('link', { name: 'Pendências' })
    .click();
  const item = managerPage.getByRole('listitem').filter({ hasText: 'R$ 75,40' });
  await expect(item).toHaveCount(1);
  await expect(item).not.toContainText('Categoria');
  await item.getByRole('button', { name: 'Ver detalhes' }).click();
  const detail = managerPage.getByRole('dialog', { name: 'Detalhe da pendência' });
  await expect(detail.getByText(description)).toBeVisible();
  await expect(detail).not.toContainText('Categoria');
  // Nada a revalidar numa doação em dinheiro nova: a seção de situação vigente nem aparece.
  await expect(detail.getByRole('region', { name: 'Situação vigente' })).toHaveCount(0);
  await detail.getByRole('button', { name: 'Aprovar' }).click();
  await expect(managerPage.getByText('Pendência aprovada e efetivada.')).toBeVisible();
  expect(
    localSql(
      `select coalesce(category_id::text, 'sem') from app_private.financial_entries where description = '${description}';`,
    ),
  ).toBe('sem');
  await managerContext.close();
});
