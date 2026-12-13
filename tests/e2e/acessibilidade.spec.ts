import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { readLocalEnv, signedInClient } from '../support/local-supabase';

// A-05 (RNF-05, T11): verificações automáticas de acessibilidade e responsividade nas telas principais.
// O axe cobre parte dos critérios WCAG 2.2 A/AA (nomes, papéis, contraste de texto, estrutura); teclado,
// foco, título da aba e rolagem lateral são conferidos à parte. Não substitui o teste com leitor de tela.

const managerEmail = () => process.env.E2E_MANAGER_EMAIL ?? '';
const managerPassword = () => process.env.E2E_MANAGER_PASSWORD ?? '';
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const PAINEL = [
  ['/app', 'Visão geral'],
  ['/app/animais', 'Animais'],
  ['/app/animais/novo', 'Cadastrar animal'],
  ['/app/pendencias', 'Pendências'],
  ['/app/adocoes', 'Adoções'],
  ['/app/financeiro', 'Financeiro'],
  ['/app/relatorios', 'Relatórios'],
  ['/app/equipe', 'Equipe'],
  ['/app/auditoria', 'Auditoria'],
  ['/app/configuracoes', 'Configurações'],
  ['/app/sobre', 'Sobre o aplicativo'],
  ['/app/ajuda', 'Manual de uso'],
] as const;

const TAMANHOS = [
  { nome: 'celular', width: 390, height: 844 },
  { nome: 'computador', width: 1366, height: 900 },
  { nome: '400% de zoom (320 px)', width: 320, height: 720 },
] as const;

async function login(page: Page) {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(managerEmail());
  await page.getByLabel('Senha').fill(managerPassword());
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: 'Visão geral', level: 1 })).toBeVisible();
}

async function semViolacoes(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
}

async function semRolagemLateral(page: Page) {
  const sobra = await page.evaluate<number>(
    'document.documentElement.scrollWidth - document.documentElement.clientWidth',
  );
  expect(sobra).toBeLessThanOrEqual(1);
}

test.describe.configure({ mode: 'serial' });

for (const tamanho of TAMANHOS) {
  test(`painel da gestora sem violações WCAG A/AA nem rolagem lateral — ${tamanho.nome}`, async ({ page }) => {
    await page.setViewportSize({ width: tamanho.width, height: tamanho.height });
    await login(page);
    for (const [rota, titulo] of PAINEL) {
      await page.goto(rota);
      await expect(page.getByRole('heading', { name: titulo, level: 1 })).toBeVisible();
      await page.waitForLoadState('networkidle');
      await semViolacoes(page);
      await semRolagemLateral(page);
      // Título da aba = título da tela (WCAG 2.4.2).
      await expect(page).toHaveTitle(`${titulo} · CampusPet`);
    }
  });
}

test('entrada e recuperação de senha sem violações WCAG A/AA', async ({ page }) => {
  for (const [rota, titulo] of [
    ['/login', 'Entrar'],
    ['/recuperar-senha', 'Recuperar senha'],
  ] as const) {
    await page.goto(rota);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await semViolacoes(page);
    await expect(page).toHaveTitle(new RegExp(`^${titulo}`));
  }
});

test('teclado: atalho para o conteúdo é a primeira parada e leva o foco ao conteúdo', async ({ page }) => {
  await login(page);
  await page.goto('/app/financeiro');
  await expect(page.getByRole('heading', { name: 'Financeiro', level: 1 })).toBeVisible();
  await page.keyboard.press('Tab');
  const atalho = page.getByRole('link', { name: 'Pular para o conteúdo' });
  await expect(atalho).toBeFocused();
  await expect(atalho).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.locator('main#conteudo')).toBeFocused();
  // O próximo Tab já está dentro do conteúdo, não no menu.
  await page.keyboard.press('Tab');
  expect(await page.evaluate<boolean>("!!document.activeElement?.closest('main')")).toBe(true);
});

test('diálogo: foco entra, fica preso, Esc fecha e o foco volta ao botão que abriu', async ({ page }) => {
  await login(page);
  await page.goto('/app/financeiro');
  const abrir = page.getByRole('button', { name: 'Novo lançamento' });
  await abrir.focus();
  await page.keyboard.press('Enter');
  const dialogo = page.getByRole('dialog', { name: 'Novo lançamento' });
  await expect(dialogo).toBeVisible();
  expect(await page.evaluate<boolean>("!!document.activeElement?.closest('dialog[open]')")).toBe(true);
  await semViolacoes(page);
  for (let i = 0; i < 25; i++) {
    await page.keyboard.press('Tab');
    const dentro = await page.evaluate<boolean>(
      "(() => { const el = document.activeElement; return !el || el === document.body || !!el.closest('dialog[open]'); })()",
    );
    expect(dentro).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(dialogo).toBeHidden();
  await expect(abrir).toBeFocused();
});

test('formulário embutido: o foco vai ao título ao abrir e volta ao botão ao cancelar', async ({ page }) => {
  // Achado no teste com TalkBack (08/12/2026): ao cancelar "Comunicar óbito", o foco caía na raiz da
  // página e o leitor anunciava só a página. Animal fictício criado pelo próprio teste.
  const { client } = await signedInClient(readLocalEnv(), managerEmail(), managerPassword());
  const nome = `Foco A-05 ${Date.now().toString(36)}`;
  const { data: id, error } = await client.rpc('animal_create', { p_name: nome, p_species: 'dog' });
  if (error) throw error;
  await login(page);
  await page.goto(`/app/animais/${id as string}`);
  await page.getByRole('tab', { name: 'Situação' }).click();

  const abrir = page.getByRole('button', { name: 'Registrar óbito' });
  await abrir.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Registrar óbito', level: 3 })).toBeFocused();
  await page.getByRole('button', { name: 'Cancelar' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Registrar óbito', level: 3 })).toBeHidden();
  await expect(abrir).toBeFocused();

  // Publicação: o botão some enquanto o formulário está aberto e volta como outro elemento.
  await page.getByRole('tab', { name: 'Publicação' }).click();
  const editar = page.getByRole('button', { name: 'Editar publicação' });
  await editar.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Editar publicação', level: 3 })).toBeFocused();
  await page.getByRole('button', { name: 'Cancelar' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Editar publicação' })).toBeFocused();
});
