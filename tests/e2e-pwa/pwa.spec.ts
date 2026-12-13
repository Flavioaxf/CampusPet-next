import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { readLocalEnv, signedInClient } from '../support/local-supabase';
import { localSql } from '../support/local-sql';

// PWA (E6; RNF-06; 05 §8; 07 T11) contra o build de produção servido pela prévia do Vite.
// Dados fictícios criados pelo próprio teste.

const env = readLocalEnv();
const managerEmail = () => process.env.E2E_MANAGER_EMAIL ?? '';
const managerPassword = () => process.env.E2E_MANAGER_PASSWORD ?? '';
const suffix = Date.now().toString(36);
// B-34: a doação em dinheiro não tem categoria; a linha do relatório é identificada por uma despesa.
const category = `Despesas PWA ${suffix}`;

test.describe.configure({ mode: 'serial' });

async function login(page: Page) {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(managerEmail());
  await page.getByLabel('Senha').fill(managerPassword());
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible();
}

// Os testes compilam sem a biblioteca DOM; tipos mínimos do que é lido dentro da página.
type BrowserGlobals = {
  navigator: { serviceWorker: { controller: unknown } };
  caches: {
    keys(): Promise<string[]>;
    open(name: string): Promise<{ keys(): Promise<Array<{ url: string }>> }>;
  };
};

/** Espera o service worker controlar a página (a função roda na página: sem referências externas). */
async function controlled(page: Page) {
  await page.waitForFunction(
    () => (globalThis as unknown as BrowserGlobals).navigator.serviceWorker.controller !== null,
    null,
    { timeout: 15_000 },
  );
}

/** Tudo o que a PWA guardou no aparelho (Cache Storage). */
function cachedEntries(page: Page) {
  return page.evaluate(async () => {
    const { caches } = globalThis as unknown as BrowserGlobals;
    const out: Array<{ cache: string; url: string }> = [];
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      for (const request of await cache.keys()) out.push({ cache: name, url: request.url });
    }
    return out;
  });
}

/** Só arquivos estáticos do build: shell, JS/CSS com hash e ícones genéricos. */
async function expectOnlyStatic(page: Page) {
  const origin = new URL(page.url()).origin;
  const entries = await cachedEntries(page);
  expect(entries.length).toBeGreaterThan(0);
  for (const { cache, url } of entries) {
    expect(cache).toMatch(/^campuspet-static-[0-9a-f]{16}$/);
    const parsed = new URL(url);
    expect(parsed.origin, url).toBe(origin);
    expect(parsed.search, url).toBe('');
    expect(parsed.pathname, url).toMatch(/^\/(index\.html|assets\/[\w-]+\.(js|css)|icons\/[\w-]+\.png)$/);
  }
  return entries;
}

test.beforeAll(async () => {
  const { client } = await signedInClient(env, managerEmail(), managerPassword());
  const created = await client.rpc('finance_category_create', { p_kind: 'expense', p_name: category });
  if (created.error) throw created.error;
  const today = localSql(`select app_private.institution_today()::text;`);
  const entry = await client.rpc('finance_entry_create', {
    p_payload: {
      kind: 'expense',
      category_id: created.data as string,
      effective_on: today,
      description: `Despesa PWA ${suffix} (fictícia)`,
      amount: '250.00',
      method: 'pix',
    },
    p_request_key: crypto.randomUUID(),
  });
  if (entry.error) throw entry.error;
});

test('manifest, ícones e service worker: instalável e sempre revalidado', async ({ page, request }) => {
  const manifest = await request.get('/manifest.webmanifest');
  expect(manifest.status()).toBe(200);
  expect(manifest.headers()['cache-control']).toBe('no-cache, must-revalidate');
  expect(manifest.headers()['content-type']).toContain('application/manifest+json');
  const body = (await manifest.json()) as {
    name: string;
    start_url: string;
    scope: string;
    display: string;
    icons: Array<{ src: string; sizes: string; purpose: string }>;
  };
  expect(body).toMatchObject({ name: 'CampusPet', start_url: '/app', scope: '/', display: 'standalone' });
  for (const size of ['192x192', '512x512']) expect(body.icons.some((i) => i.sizes === size)).toBe(true);
  expect(body.icons.some((i) => i.purpose === 'maskable')).toBe(true);
  for (const icon of body.icons) {
    const res = await request.get(icon.src);
    expect(res.status(), icon.src).toBe(200);
    expect(res.headers()['content-type']).toBe('image/png');
  }
  const sw = await request.get('/sw.js');
  expect(sw.headers()['cache-control']).toBe('no-cache, must-revalidate');

  await page.goto('/login');
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', '/manifest.webmanifest');
  await controlled(page);
  // O manifest nunca entra no cache da PWA.
  const entries = await expectOnlyStatic(page);
  expect(entries.map((e) => new URL(e.url).pathname)).not.toContain('/manifest.webmanifest');
});

test('depois de navegar pelo painel com dados, o aparelho guarda só arquivos estáticos', async ({ page }) => {
  await login(page);
  await controlled(page);
  for (const path of ['/app/animais', '/app/financeiro', '/app/relatorios', '/app/pendencias', '/app']) {
    await page.goto(path);
    await page.waitForLoadState('networkidle');
  }
  await expectOnlyStatic(page);
});

test('sem conexão: aviso aparece, relatório carregado continua legível e exportável, aviso some ao voltar', async ({
  page,
  context,
}) => {
  await login(page);
  await controlled(page);
  await page.goto('/app/relatorios');
  const table = page.getByRole('table', { name: 'Receitas e despesas por categoria' });
  await expect(table.getByRole('row').filter({ hasText: category })).toContainText('R$ 250,00');

  await context.setOffline(true);
  const notice = page.getByRole('status').filter({ hasText: 'Sem conexão.' });
  await expect(notice).toBeVisible();
  // Decisão do responsável (P2.5): os dados já carregados nesta sessão continuam disponíveis.
  await expect(table.getByRole('row').filter({ hasText: category })).toContainText('R$ 250,00');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exportar CSV' }).click();
  const csv = await readFile((await (await download).path())!, 'utf8');
  expect(csv).toContain(`Saída;${category};1;250,00;0,00;250,00`);

  await context.setOffline(false);
  await expect(notice).toHaveCount(0);
});

test('aberto sem conexão: shell sem dados com o aviso; volta sozinho quando a rede retorna', async ({
  page,
  context,
}) => {
  await login(page);
  await controlled(page);
  await context.setOffline(true);
  await page.goto('/app/financeiro');
  await expect(page.getByRole('status').filter({ hasText: 'Sem conexão.' }).first()).toBeVisible();
  // A verificação de acesso espera o servidor: no lugar de um carregamento sem fim, o motivo.
  await expect(page.getByText(/O acesso é conferido no servidor/)).toBeVisible();
  await expect(page.getByText('Verificando acesso…')).toHaveCount(0);
  // Nenhum dado do financeiro veio do aparelho.
  await expect(page.getByText(category)).toHaveCount(0);

  await context.setOffline(false);
  await expect(page.getByRole('status').filter({ hasText: 'Sem conexão.' })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Financeiro' })).toBeVisible({ timeout: 20_000 });
});

test('operação sem conexão não aparece como concluída nem é enviada depois', async ({ page, context }) => {
  const name = `PWA offline ${suffix}`;
  await login(page);
  await controlled(page);
  await page.goto('/app/animais/novo');
  await page.getByLabel('Nome ou identificação provisória').fill(name);
  await page.getByLabel('Espécie').selectOption('cat');

  await context.setOffline(true);
  await page.getByRole('button', { name: 'Cadastrar', exact: true }).click();
  await expect(page.getByText(/Sem conexão com o servidor\. A operação não foi confirmada/)).toBeVisible();
  await expect(page).toHaveURL(/\/app\/animais\/novo$/);

  await context.setOffline(false);
  await expect(page.getByRole('status').filter({ hasText: 'Sem conexão.' })).toHaveCount(0);
  // Nada ficou em fila: alguns segundos depois de reconectar, o animal continua inexistente.
  await page.waitForTimeout(3000);
  const count = localSql(`select count(*) from app_private.animals where name = '${name.replace(/'/g, "''")}';`);
  expect(count).toBe('0');
});

test('sair da conta: sessão e dados descartados; no aparelho só ficam arquivos estáticos', async ({ page }) => {
  await login(page);
  await controlled(page);
  await page.goto('/app/relatorios');
  await expect(page.getByRole('table', { name: 'Receitas e despesas por categoria' })).toBeVisible();
  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page).toHaveURL(/\/login/);

  const storage = await page.evaluate(() => ({
    local: Object.keys(localStorage),
    session: Object.keys(sessionStorage),
  }));
  expect(storage.local.filter((k) => k.startsWith('sb-'))).toEqual([]);
  expect(storage.session.filter((k) => k.startsWith('sb-'))).toEqual([]);
  await expectOnlyStatic(page);

  // Voltar pelo histórico não mostra o relatório anterior.
  await page.goBack();
  await expect(page.getByRole('table', { name: 'Receitas e despesas por categoria' })).toHaveCount(0);
});
