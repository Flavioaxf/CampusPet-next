import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  createAuthUser,
  readLocalEnv,
  signedInClient,
  syntheticEmail,
  syntheticPassword,
} from '../support/local-supabase';
import { localSql } from '../support/local-sql';

// Painel (E6, RF-14): pendências com atalhos filtrados, indicadores do mês e totais financeiros
// iguais aos da aba Resumo para o mesmo período. Dados fictícios criados pelos próprios testes. O nome
// do arquivo o põe por último na ordem alfabética: os lançamentos daqui não alteram os totais
// esperados pelos demais testes.

const env = readLocalEnv();
const managerEmail = () => process.env.E2E_MANAGER_EMAIL ?? '';
const managerPassword = () => process.env.E2E_MANAGER_PASSWORD ?? '';
const volunteer = { email: syntheticEmail('vol.e6.e2e'), password: syntheticPassword() };
const suffix = Date.now().toString(36);
const criticalName = `Grave E2E ${suffix}`;
const deathName = `Óbito E2E ${suffix}`;
const category = { donation: `Doações E6 ${suffix}`, expense: `Despesas E6 ${suffix}` };

test.describe.configure({ mode: 'serial' });

async function login(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible();
}

/** Valor em centavos de um texto monetário ("R$ 1.234,56", "-R$ 12,50" ou "1234.56"). */
function cents(value: string): number {
  const negative = value.trim().startsWith('-');
  return (negative ? -1 : 1) * Number(value.replace(/\D/g, ''));
}

/** Valor do indicador cujo rótulo é exatamente `label`, dentro de `scope`. */
async function moneyOf(scope: Page | Locator, label: string) {
  const text = await scope.getByText(label, { exact: true }).locator('..').innerText();
  const value = /-?R\$\s?[\d.]+,\d{2}/.exec(text)?.[0];
  // Ainda carregando (traço): NaN faz o expect.poll tentar de novo.
  return value ? cents(value) : Number.NaN;
}

const LABELS = [
  'Entradas do período',
  'Saídas do período',
  'Resultado do período',
  'Saldo das movimentações registradas',
] as const;
// Rótulos curtos no painel; os mesmos quatro valores, na ordem da aba Resumo.
const DASHBOARD_LABELS = ['Entradas', 'Saídas', 'Resultado do mês', 'Saldo acumulado'] as const;
const readTotals = async (scope: Page | Locator, labels: readonly string[] = LABELS) => ({
  income: await moneyOf(scope, labels[0]!),
  expenses: await moneyOf(scope, labels[1]!),
  result: await moneyOf(scope, labels[2]!),
  balance: await moneyOf(scope, labels[3]!),
});

test.beforeAll(async () => {
  const volunteerId = await createAuthUser(env, volunteer.email, volunteer.password);
  const { client } = await signedInClient(env, managerEmail(), managerPassword());
  const member = await client.rpc('team_register_member', {
    p_user_id: volunteerId,
    p_display_name: 'Voluntária Painel E2E',
    p_role: 'volunteer',
  });
  if (member.error) throw member.error;
  for (const [kind, name] of [
    ['donation', category.donation],
    ['expense', category.expense],
  ] as const) {
    const created = await client.rpc('finance_category_create', { p_kind: kind, p_name: name });
    if (created.error) throw created.error;
  }
  const critical = await client.rpc('animal_create', {
    p_name: criticalName,
    p_species: 'cat',
    p_health_condition: 'critical',
  });
  if (critical.error) throw critical.error;
  const death = await client.rpc('animal_create', { p_name: deathName, p_species: 'dog' });
  if (death.error) throw death.error;

  // Proposta de óbito da voluntária: pendência que exige decisão do gestor.
  const { client: vol } = await signedInClient(env, volunteer.email, volunteer.password);
  const submitted = await vol.rpc('approval_submit', {
    p_operation_type: 'death',
    p_animal_id: death.data as string,
    p_payload: { occurred_on: localSql(`select app_private.institution_today()::text;`), notes: 'Proposta fictícia' },
    p_request_key: crypto.randomUUID(),
  });
  if (submitted.error) throw submitted.error;
});

test('gestor: pendências no topo, com atalhos para resolver', async ({ page }) => {
  await login(page, managerEmail(), managerPassword());
  const attention = page.getByRole('region', { name: 'Precisa de atenção' });
  await expect(attention.getByText(/registros? de óbito para confirmar/)).toBeVisible();
  await expect(attention.getByRole('link', { name: criticalName })).toBeVisible();

  // Atalho do óbito: abre Pendências já filtrada pelo tipo, com a proposta da voluntária.
  await attention.getByRole('link', { name: /^Revisar:/ }).click();
  await expect(page.getByRole('heading', { name: 'Pendências' })).toBeVisible();
  await expect(page.getByLabel('Tipo de operação')).toHaveValue('death');
  await expect(page.getByText(deathName).first()).toBeVisible();

  // Nome do animal em condição grave: abre a ficha na aba Saúde.
  await page
    .getByRole('navigation', { name: 'Navegação principal' })
    .getByRole('link', { name: 'Visão geral' })
    .click();
  await page.getByRole('region', { name: 'Precisa de atenção' }).getByRole('link', { name: criticalName }).click();
  await expect(page.getByRole('heading', { name: criticalName })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Saúde' })).toHaveAttribute('aria-selected', 'true');
});

test('gestor: totais do mês e do mês anterior coincidem com a aba Resumo', async ({ page }) => {
  const { client } = await signedInClient(env, managerEmail(), managerPassword());
  const today = localSql(`select app_private.institution_today()::text;`);
  const monthStart = `${today.slice(0, 7)}-01`;
  const prevStart = localSql(`select (date '${monthStart}' - interval '1 month')::date::text;`);
  const prevEnd = localSql(`select (date '${monthStart}' - interval '1 day')::date::text;`);
  const categoryId = (name: string) =>
    localSql(`select id from app_private.financial_categories where name = '${name.replace(/'/g, "''")}';`);
  const create = async (kind: string, effectiveOn: string, amount: string) => {
    const { error } = await client.rpc('finance_entry_create', {
      p_payload: {
        kind,
        // B-34: doação em dinheiro sem categoria.
        ...(kind === 'expense' ? { category_id: categoryId(category.expense) } : {}),
        effective_on: effectiveOn,
        description: `Movimento do painel ${suffix} (fictício)`,
        amount,
        method: 'pix',
      },
      p_request_key: crypto.randomUUID(),
    });
    if (error) throw error;
  };
  await create('monetary_donation', `${prevStart.slice(0, 8)}12`, '400.00');
  await create('expense', `${prevStart.slice(0, 8)}15`, '150.00');
  await create('monetary_donation', today, '250.00');
  await create('expense', today, '80.00');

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
  const expectedNow = await summary(monthStart, today);
  const expectedPrev = await summary(prevStart, prevEnd);
  // Caso que distingue os conceitos: o saldo leva o mês anterior, o resultado não.
  expect(expectedNow.balance).not.toBe(expectedNow.result);

  await login(page, managerEmail(), managerPassword());
  const finance = page.getByRole('region', { name: 'Financeiro' });
  const br = (iso: string) => iso.split('-').reverse().join('/');
  await expect(page.getByText(`De ${br(monthStart)} a ${br(today)} (até hoje)`)).toBeVisible();
  await expect.poll(() => readTotals(finance, DASHBOARD_LABELS)).toEqual(expectedNow);

  await page.getByRole('button', { name: /^Mês anterior/ }).click();
  await expect(page.getByText(`De ${br(prevStart)} a ${br(prevEnd)}`, { exact: true })).toBeVisible();
  await expect.poll(() => readTotals(finance, DASHBOARD_LABELS)).toEqual(expectedPrev);
  // Pendências não dependem do mês escolhido.
  await expect(
    page.getByRole('region', { name: 'Precisa de atenção' }).getByText(/óbito para confirmar/),
  ).toBeVisible();

  // Aba Resumo, mesmos períodos.
  await page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Financeiro' }).click();
  await page.getByRole('tab', { name: 'Resumo' }).click();
  await expect.poll(() => readTotals(page)).toEqual(expectedNow);
  await page.getByLabel('Início do período').fill(prevStart);
  await page.getByLabel('Fim do período').fill(prevEnd);
  await expect.poll(() => readTotals(page)).toEqual(expectedPrev);
});

test('voluntário: indicadores operacionais e propostas próprias, sem valores financeiros', async ({ page }) => {
  await login(page, volunteer.email, volunteer.password);
  const attention = page.getByRole('region', { name: 'Precisa de atenção' });
  await expect(attention.getByText(/propostas? suas? aguarda/)).toBeVisible();
  await expect(attention.getByText(/óbito para confirmar/)).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Situação de hoje' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Financeiro' })).toHaveCount(0);
  await expect(page.getByRole('main')).not.toContainText('R$');

  // Também por chamada direta ao backend.
  const { client: vol } = await signedInClient(env, volunteer.email, volunteer.password);
  const denied = await vol.rpc('finance_summary', { p_from: '2026-01-01', p_to: '2026-01-31' });
  expect(denied.error?.message).toBe('not_authorized');
  const own = await vol.rpc('dashboard_overview', { p_from: '2026-01-01', p_to: '2026-01-31' });
  expect(own.error).toBeNull();
  expect(own.data![0]!.animals_suspended).toBe(0);
});
