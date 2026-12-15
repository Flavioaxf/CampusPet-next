import { expect, test } from '@playwright/test';

// B-43, B-44: manual de uso no painel, com as telas do layout em uso (celular ou computador). A acessibilidade da página é conferida em acessibilidade.spec.ts.

const managerEmail = () => process.env.E2E_MANAGER_EMAIL ?? '';
const managerPassword = () => process.env.E2E_MANAGER_PASSWORD ?? '';

test('gestora abre a Ajuda pelo menu, busca um tópico e vê a imagem da tela', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(managerEmail());
  await page.getByLabel('Senha').fill(managerPassword());
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: 'Visão geral', level: 1 })).toBeVisible();

  await page.getByRole('button', { name: 'Abrir menu' }).click();
  await page.getByRole('link', { name: 'Ajuda' }).click();
  await expect(page.getByRole('heading', { name: 'Manual de uso', level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Equipe', level: 2 })).toBeVisible();

  await page.getByRole('searchbox', { name: 'Buscar no manual' }).fill('estorno');
  const topic = page.locator('details#estornar');
  await expect(topic).toHaveAttribute('open', '');

  // No celular, as telas do celular. A imagem vem de /ajuda, fora do cache da PWA, e carrega ao
  // abrir o tópico.
  await page.getByRole('searchbox', { name: 'Buscar no manual' }).fill('');
  await expect(page.getByRole('radio', { name: 'Celular' })).toBeChecked();
  await page.getByText('Registrar um lançamento').click();
  const img = page.getByRole('img', { name: /R\$ 150,00/ });
  await img.scrollIntoViewIfNeeded();
  await expect(img).toHaveAttribute('src', '/ajuda/celular/fin-valor.webp');
  await expect
    .poll(() => img.evaluate((el) => (el as unknown as { naturalWidth: number }).naturalWidth))
    .toBeGreaterThan(0);

  // Com o layout de computador, as telas e o texto passam a ser os do computador.
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.getByRole('radio', { name: 'Computador' })).toBeChecked();
  await expect(img).toHaveAttribute('src', '/ajuda/computador/fin-valor.webp');
  await expect
    .poll(() => img.evaluate((el) => (el as unknown as { naturalWidth: number }).naturalWidth))
    .toBeGreaterThan(0);
  await expect(page.locator('details#novo-lancamento')).toContainText('clique em "Novo lançamento"');

  // Link direto para um tópico abre o tópico.
  await page.goto('/app/ajuda#convidar');
  await expect(page.locator('details#convidar')).toHaveAttribute('open', '');
});
