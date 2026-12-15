import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import {
  createAuthUser,
  readLocalEnv,
  signedInClient,
  syntheticEmail,
  syntheticPassword,
} from '../support/local-supabase';
import { localSql } from '../support/local-sql';

// Relatórios (E6, RF-15): exclusivos do gestor; totais iguais a `finance_summary` e ao painel no
// mesmo recorte; CSV com as mesmas linhas da tela e células de texto protegidas contra fórmulas.
// Dados fictícios criados pelo próprio teste.

const env = readLocalEnv();
const managerEmail = () => process.env.E2E_MANAGER_EMAIL ?? '';
const managerPassword = () => process.env.E2E_MANAGER_PASSWORD ?? '';
const volunteer = { email: syntheticEmail('vol.rel.e2e'), password: syntheticPassword() };
const suffix = Date.now().toString(36);
// Categoria cujo nome começa com "=": no CSV precisa chegar como texto, não como fórmula.
const category = { donation: `Doações Relatório ${suffix}`, expense: `=Ração Relatório ${suffix}` };

test.describe.configure({ mode: 'serial' });

async function login(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible();
}

/** "1234.50" → "R$ 1.234,50" (mesmo formato da tela), para comparar com o banco. */
function brl(value: string) {
  const [int = '0', frac = '00'] = value.replace('-', '').split('.');
  return `${value.startsWith('-') ? '-' : ''}R$ ${int.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${frac}`;
}
const csvMoney = (value: string) => value.replace('.', ',');

test.beforeAll(async () => {
  const volunteerId = await createAuthUser(env, volunteer.email, volunteer.password);
  const { client } = await signedInClient(env, managerEmail(), managerPassword());
  const member = await client.rpc('team_register_member', {
    p_user_id: volunteerId,
    p_display_name: 'Voluntário Relatórios E2E',
    p_role: 'volunteer',
  });
  if (member.error) throw member.error;
  const ids: Record<string, string> = {};
  for (const [kind, name] of [
    ['donation', category.donation],
    ['expense', category.expense],
  ] as const) {
    const created = await client.rpc('finance_category_create', { p_kind: kind, p_name: name });
    if (created.error) throw created.error;
    ids[kind] = localSql(`select id from app_private.financial_categories where name = '${name.replace(/'/g, "''")}';`);
  }
  const today = localSql(`select app_private.institution_today()::text;`);
  for (const [kind, categoryId, amount] of [
    // B-34: doação em dinheiro sem categoria.
    ['monetary_donation', null, '300.00'],
    ['expense', ids.expense, '120.00'],
  ] as const) {
    const { error } = await client.rpc('finance_entry_create', {
      p_payload: {
        kind,
        ...(categoryId ? { category_id: categoryId } : {}),
        effective_on: today,
        description: `Movimento de relatório ${suffix} (fictício)`,
        amount,
        method: 'pix',
      },
      p_request_key: crypto.randomUUID(),
    });
    if (error) throw error;
  }
});

test('gestor: receitas e despesas do mês coincidem com o Resumo e o CSV repete a tela', async ({ page }) => {
  const { client } = await signedInClient(env, managerEmail(), managerPassword());
  const today = localSql(`select app_private.institution_today()::text;`);
  const monthStart = `${today.slice(0, 7)}-01`;
  const { data, error } = await client.rpc('finance_summary', { p_from: monthStart, p_to: today });
  if (error) throw error;
  const summary = data![0]!;

  await login(page, managerEmail(), managerPassword());
  await page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Relatórios' }).click();
  await expect(page.getByRole('heading', { name: 'Relatórios' })).toBeVisible();
  await expect(page.getByLabel('Início do período')).toHaveValue(monthStart);
  await expect(page.getByLabel(/Fim do período/)).toHaveValue(today);

  const table = page.getByRole('table', { name: 'Receitas e despesas por categoria' });
  const totalRow = (label: string) => table.getByRole('row').filter({ hasText: label });
  await expect(totalRow('Total de entradas')).toContainText(brl(summary.income));
  await expect(totalRow('Total de saídas')).toContainText(brl(summary.expenses));
  await expect(totalRow('Resultado do período')).toContainText(brl(summary.result));
  await expect(table.getByRole('row').filter({ hasText: category.expense })).toContainText('R$ 120,00');
  // B-34: todas as doações em dinheiro numa linha só, com o mesmo líquido das entradas do Resumo.
  const money = table.getByRole('row').filter({ hasText: 'Doações em dinheiro' });
  await expect(money).toHaveCount(1);
  await expect(money).toContainText(brl(summary.income));

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exportar CSV' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe(`relatorio-receitas-despesas-${monthStart}-a-${today}.csv`);
  const content = await readFile((await file.path())!, 'utf8');
  expect(content.charCodeAt(0)).toBe(0xfeff);
  const lines = content.slice(1).trimEnd().split('\r\n');
  expect(lines[0]).toBe('Tipo;Categoria;Lançamentos;Lançado;Estornado;Líquido');
  expect(lines).toContain(`Saída;'${category.expense};1;120,00;0,00;120,00`);
  expect(lines.filter((l) => l.startsWith('Entrada;Doações em dinheiro;'))).toHaveLength(1);
  expect(
    lines.find((l) => l.startsWith('Entrada;Doações em dinheiro;'))!.endsWith(`;${csvMoney(summary.income)}`),
  ).toBe(true);
  expect(lines).toContain(`Total de entradas;;;;;${csvMoney(summary.income)}`);
  expect(lines).toContain(`Total de saídas;;;;;${csvMoney(summary.expenses)}`);
  expect(lines.at(-1)).toBe(`Resultado do período;;;;;${csvMoney(summary.result)}`);
  // Uma linha de dados por linha da tabela, mais cabeçalho.
  expect(lines.length).toBe(await table.getByRole('row').count());
});

test('gestor: animais em acompanhamento e disponíveis coincidem com o painel', async ({ page }) => {
  const { client } = await signedInClient(env, managerEmail(), managerPassword());
  const today = localSql(`select app_private.institution_today()::text;`);
  const { data, error } = await client.rpc('dashboard_overview', { p_from: today, p_to: today });
  if (error) throw error;
  const overview = data![0]!;

  await login(page, managerEmail(), managerPassword());
  await page.goto('/app/relatorios?relatorio=animais');
  const total = page
    .getByRole('table', { name: 'Animais por situação e espécie' })
    .getByRole('row', { name: /^Total/ });
  await expect(total.getByRole('cell').nth(1)).toHaveText(String(overview.animals_in_care));
  await expect(total.getByRole('cell').nth(2)).toHaveText(String(overview.animals_available));
});

test('voluntário: sem item de menu, rota negada e consulta direta recusada', async ({ page }) => {
  await login(page, volunteer.email, volunteer.password);
  await expect(
    page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Relatórios' }),
  ).toHaveCount(0);
  await page.goto('/app/relatorios');
  await expect(page.getByText('Você não tem permissão para acessar esta página.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Exportar CSV' })).toHaveCount(0);

  const { client: vol } = await signedInClient(env, volunteer.email, volunteer.password);
  for (const [fn, args] of [
    ['report_finance_categories', { p_from: '2026-01-01', p_to: '2026-01-31' }],
    ['report_animal_expenses', { p_from: '2026-01-01', p_to: '2026-01-31' }],
    ['report_adoptions', { p_from: '2026-01-01', p_to: '2026-01-31' }],
    ['report_material_donations', { p_from: '2026-01-01', p_to: '2026-01-31' }],
    ['report_animals', {}],
  ] as const) {
    const denied = await vol.rpc(fn, args);
    expect(denied.error?.message, fn).toBe('not_authorized');
    expect(denied.data, fn).toBeNull();
  }
});
