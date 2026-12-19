import { expect, test, type Page } from '@playwright/test';
import { readLocalEnv, signedInClient } from '../support/local-supabase';
import { makePng } from '../support/images';

// E5: gestor configura identidade e seções; visitante sem conta navega pela vitrine, filtra, abre o
// perfil e envia interesse; a equipe recebe a solicitação; portal desligado volta à entrada neutra.
const env = readLocalEnv();
const managerEmail = () => process.env.E2E_MANAGER_EMAIL ?? '';
const managerPassword = () => process.env.E2E_MANAGER_PASSWORD ?? '';
const suffix = Date.now().toString(36);
const institution = `Abrigo Fictício ${suffix}`;
const animalName = `Pipoca ${suffix}`;
const visitorName = `Visitante Fictício ${suffix}`;

test.describe.configure({ mode: 'serial' });

async function login(page: Page) {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(managerEmail());
  await page.getByLabel('Senha').fill(managerPassword());
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible();
}

test.beforeAll(async () => {
  const { client, session } = await signedInClient(env, managerEmail(), managerPassword());
  const created = await client.rpc('animal_create', { p_name: animalName, p_species: 'cat' });
  if (created.error) throw created.error;
  const id = created.data as string;
  const form = new FormData();
  form.set('animal_id', id);
  form.set('file', new Blob([Buffer.from(makePng(40, 30))], { type: 'image/png' }), 'foto.png');
  const res = await fetch(`${env.apiUrl}/functions/v1/animal-photos`, {
    method: 'POST',
    headers: { apikey: env.publishableKey, Authorization: `Bearer ${session.access_token}` },
    body: form,
  });
  const photo = ((await res.json()) as { photo_id: string }).photo_id;
  const pub = await client.rpc('publication_set', {
    p_animal_id: id,
    p_payload: {
      adoption_available: true,
      published: true,
      public_name: animalName,
      species: 'cat',
      sex: 'female',
      age_group: 'juvenile',
      coat: 'Tricolor',
      description: 'Gatinha brincalhona (descrição fictícia).',
      photo_ids: [photo],
    },
    p_expected_version: 1,
    p_request_key: crypto.randomUUID(),
  });
  if (pub.error) throw pub.error;
});

test('portal desligado por padrão: entrada neutra e rotas públicas indisponíveis', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Acesso da equipe' })).toBeVisible();
  await expect(page.getByText(institution)).toHaveCount(0);
  await page.goto('/adocao');
  await expect(page.getByRole('heading', { name: 'Página não encontrada' })).toBeVisible();
});

test('gestor configura identidade e seções públicas', async ({ page }) => {
  await login(page);
  await page
    .getByRole('navigation', { name: 'Navegação principal' })
    .getByRole('link', { name: 'Configurações' })
    .click();
  await expect(page.getByRole('heading', { name: 'Configurações' })).toBeVisible();
  await page.getByLabel('Nome da instituição').fill(institution);
  await page.getByLabel('Cor principal', { exact: true }).fill('#ffff00');
  await page.getByRole('button', { name: 'Salvar configurações gerais' }).click();
  await expect(page.getByText('Escolha um tom mais escuro', { exact: false })).toBeVisible();
  await page.getByLabel('Cor principal', { exact: true }).fill('#1d4ed8');

  await page.getByLabel('WhatsApp de adoção', { exact: true }).fill('84999990000');
  await expect(page.getByLabel('WhatsApp de adoção', { exact: true })).toHaveValue('(84) 99999-0000');
  for (const label of [
    'Portal público',
    'Sobre a instituição',
    'Vitrine de adoção',
    'Formulário de interesse',
    'WhatsApp de adoção',
    'Transparência financeira',
  ]) {
    await page.getByRole('checkbox', { name: label }).check();
  }
  await expect(
    page.getByText('Ao salvar, o que visitantes podem ver muda imediatamente.', { exact: false }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Salvar configurações gerais' }).click();
  await expect(page.getByText(/Configurações gerais salvas: \d+ alterações/)).toBeVisible();
  // Identidade aplicada ao painel.
  await expect(page.getByRole('complementary').getByText(institution)).toBeVisible();
  // Carregamento completo do portal com a sessão da equipe aberta (a leitura da sessão salva limpa o
  // cache; o portal não pode ficar carregando para sempre).
  await page.goto('/');
  await expect(page.getByRole('heading', { name: institution, level: 1 })).toBeVisible();
});

test('visitante sem conta filtra a vitrine, abre o perfil e envia interesse', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: institution, level: 1 })).toBeVisible();
  // Menu por seção: "Adoção" leva aos destaques da página inicial; a vitrine completa vem do botão.
  await page.getByRole('navigation', { name: 'Navegação do portal' }).getByRole('link', { name: 'Adoção' }).click();
  await expect(page.getByRole('heading', { name: 'À procura de um lar' })).toBeFocused();
  await page.getByRole('link', { name: 'Ver todos os animais' }).click();
  await expect(page.getByRole('heading', { name: 'Animais para adoção' })).toBeVisible();
  // Combinação que nenhuma outra especificação publica (a suíte compartilha o banco).
  await page.getByLabel('Espécie').selectOption('other');
  await expect(page.getByText('Nenhum animal encontrado com esses filtros.')).toBeVisible();
  await page.getByLabel('Espécie').selectOption('cat');
  // A faixa etária fica em "Mais filtros" e começa em "Todas".
  await page.getByText('Mais filtros').click();
  await expect(page.getByLabel('Faixa etária')).toHaveValue('');
  await page.getByLabel('Faixa etária').selectOption('juvenile');
  const card = page.getByRole('link', { name: new RegExp(animalName) });
  await expect(card).toBeVisible();
  await expect(card.getByRole('img', { name: `Foto de ${animalName}` })).toBeVisible();
  await card.click();

  await expect(page.getByRole('heading', { name: animalName })).toBeVisible();
  await expect(page.getByText('Gatinha brincalhona (descrição fictícia).')).toBeVisible();
  const whatsapp = page.getByRole('link', { name: 'Conversar pelo WhatsApp' });
  await expect(whatsapp).toHaveAttribute('href', /^https:\/\/wa\.me\/5584999990000\?text=/);

  await page.getByRole('button', { name: 'Enviar interesse' }).click();
  await expect(page.getByText('Informe seu nome.')).toBeVisible();
  await page.getByLabel('Seu nome').fill(visitorName);
  await page.getByLabel('E-mail').fill('visitante@exemplo.test');
  await page.getByLabel('Mensagem (opcional)').fill('Tenho experiência com gatos.');
  await page.getByRole('button', { name: 'Enviar interesse' }).click();
  await expect(page.getByText('Interesse recebido.', { exact: false })).toBeVisible();
  await expect(page.getByText(visitorName)).toHaveCount(0);

  await page
    .getByRole('navigation', { name: 'Navegação do portal' })
    .getByRole('link', { name: 'Transparência' })
    .click();
  await expect(page.getByRole('heading', { name: 'Transparência', level: 2 })).toBeFocused();
  await page.getByRole('link', { name: 'Ver detalhes e escolher o período' }).click();
  await expect(page.getByRole('heading', { name: 'Transparência', level: 1 })).toBeVisible();
  await expect(page.getByText('Saldo das movimentações registradas')).toBeVisible();
});

test('portal continua navegável quando fotos e logotipo recebem 429 (B-19)', async ({ page }) => {
  // Logotipo cadastrado, para o portal pedir a versão pública.
  const { session } = await signedInClient(env, managerEmail(), managerPassword());
  const form = new FormData();
  form.set('file', new Blob([Buffer.from(makePng(32, 32))], { type: 'image/png' }), 'logo');
  const up = await fetch(`${env.apiUrl}/functions/v1/institution-brand`, {
    method: 'POST',
    headers: { apikey: env.publishableKey, Authorization: `Bearer ${session.access_token}` },
    body: form,
  });
  expect(up.status).toBe(200);

  // As duas funções respondem como quando a cota do endereço se esgota.
  const limited = { status: 429, contentType: 'application/json', body: JSON.stringify({ error: 'rate_limited' }) };
  let photoCalls = 0;
  let logoCalls = 0;
  await page.route('**/functions/v1/portal-photos', (route) => {
    photoCalls += 1;
    return route.fulfill(limited);
  });
  await page.route('**/functions/v1/institution-brand?audience=public', (route) => {
    logoCalls += 1;
    return route.fulfill(limited);
  });

  await page.goto('/');
  await expect(page.getByRole('heading', { name: institution, level: 1 })).toBeVisible();
  await expect(page.locator('header img')).toHaveCount(0);
  await page.getByRole('navigation', { name: 'Navegação do portal' }).getByRole('link', { name: 'Adoção' }).click();
  await page.getByRole('link', { name: 'Ver todos os animais' }).click();
  await expect(page.getByRole('heading', { name: 'Animais para adoção' })).toBeVisible();
  const card = page.getByRole('link', { name: new RegExp(animalName) });
  await expect(card).toBeVisible();
  await expect(card.getByRole('img', { name: `Foto de ${animalName}` })).toHaveCount(0);
  await card.click();
  await expect(page.getByRole('heading', { name: animalName })).toBeVisible();
  await expect(page.getByText('Gatinha brincalhona (descrição fictícia).')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Enviar interesse' })).toBeVisible();
  await page
    .getByRole('navigation', { name: 'Navegação do portal' })
    .getByRole('link', { name: 'Transparência' })
    .click();
  await expect(page.getByRole('heading', { name: 'Transparência', level: 2 })).toBeFocused();
  expect(photoCalls).toBeGreaterThan(0);
  expect(logoCalls).toBeGreaterThan(0);
});

test('equipe recebe a solicitação; portal desligado retira as seções públicas', async ({ page, browser }) => {
  await login(page);
  await page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Adoções' }).click();
  await expect(page.getByRole('list', { name: 'Solicitações de interesse' }).getByText(visitorName)).toBeVisible();

  await page
    .getByRole('navigation', { name: 'Navegação principal' })
    .getByRole('link', { name: 'Configurações' })
    .click();
  await page.getByRole('checkbox', { name: 'Portal público' }).uncheck();
  await page.getByRole('button', { name: 'Salvar configurações gerais' }).click();
  // Desligar o portal inteiro pede confirmação antes de gravar.
  const confirm = page.getByRole('dialog', { name: 'Desligar o portal público?' });
  await expect(confirm.getByText('visitantes perdem o acesso', { exact: false })).toBeVisible();
  await expect(confirm.getByText('A equipe continua acessando o painel', { exact: false })).toBeVisible();
  await confirm.getByRole('button', { name: 'Desligar o portal e salvar' }).click();
  await expect(page.getByText('O portal público foi desligado.', { exact: false })).toBeVisible();

  const visitor = await browser.newPage();
  await visitor.goto('/');
  await expect(visitor.getByRole('link', { name: 'Acesso da equipe' })).toBeVisible();
  await expect(visitor.getByText(institution)).toHaveCount(0);
  await visitor.goto('/adocao');
  await expect(visitor.getByRole('heading', { name: 'Página não encontrada' })).toBeVisible();
  await visitor.close();

  // A ficha não indica "Na vitrine" quando o portal está desligado, mesmo com o animal publicado.
  await page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Animais' }).click();
  await page.getByLabel('Nome ou identificação').fill(animalName);
  await page.getByLabel('Nome ou identificação').press('Enter');
  await page.getByRole('link', { name: new RegExp(animalName) }).click();
  const status = page.getByLabel('Situação atual');
  await expect(status.getByText('Publicado, mas o portal ou a vitrine está desligado.')).toBeVisible();
  await expect(status.getByText('Fora da vitrine', { exact: true })).toBeVisible();
  await expect(status.getByText('Na vitrine', { exact: true })).toHaveCount(0);
});
