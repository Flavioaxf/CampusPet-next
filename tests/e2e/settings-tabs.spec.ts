import { expect, test, type Page } from '@playwright/test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { readLocalEnv, signedInClient } from '../support/local-supabase';

// Configurações em duas abas: cada aba salva só o que é dela; trocar de aba guarda o que foi
// preenchido; Descartar volta só a aba aberta; barra de alterações não cobre campos no celular.
const env = readLocalEnv();
const managerEmail = () => process.env.E2E_MANAGER_EMAIL ?? '';
const managerPassword = () => process.env.E2E_MANAGER_PASSWORD ?? '';
const headline = `Frase fictícia ${Date.now().toString(36)}`;

test.describe.configure({ mode: 'serial' });

let client: SupabaseClient;
type Settings = Record<string, unknown> & { version: number };
let original: Settings;

const SETTING_KEYS = [
  'name',
  'description',
  'primary_color',
  'secondary_color',
  'general_contacts',
  'whatsapp_number',
  'social_links',
  'donation_info',
  'timezone',
  'portal_enabled',
  'institution_enabled',
  'donations_enabled',
  'showcase_enabled',
  'form_enabled',
  'whatsapp_enabled',
  'transparency_enabled',
  'public_indicators_enabled',
];

async function getSettings(): Promise<Settings> {
  const res = await client.rpc('institution_settings_get');
  if (res.error) throw res.error;
  return res.data[0] as Settings;
}

async function putSettings(changes: Record<string, unknown>) {
  const s = await getSettings();
  const base = Object.fromEntries(SETTING_KEYS.map((k) => [k, s[k]]));
  const res = await client.rpc('institution_settings_update', {
    p_expected_version: s.version,
    p_settings: { ...base, ...changes },
  });
  if (res.error) throw res.error;
}

async function appearanceVersion() {
  const res = await client.rpc('portal_appearance_get');
  if (res.error) throw res.error;
  return Number(res.data[0].version);
}

async function openSettings(page: Page) {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(managerEmail());
  await page.getByLabel('Senha').fill(managerPassword());
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible();
  // Endereço direto: no celular o menu fica recolhido.
  await page.goto('/app/configuracoes');
  await expect(page.getByRole('tab', { name: 'Configurações gerais' })).toHaveAttribute('aria-selected', 'true');
}

test.beforeAll(async () => {
  client = (await signedInClient(env, managerEmail(), managerPassword())).client;
  original = await getSettings();
  // Portal aberto com Como ajudar visível para o visitante.
  await putSettings({
    portal_enabled: true,
    donations_enabled: true,
    donation_info: 'Doações por transferência (texto fictício).',
  });
});

// Devolve as configurações e a aparência ao estado anterior (outras especificações dependem dele).
test.afterAll(async () => {
  await putSettings(Object.fromEntries(SETTING_KEYS.map((k) => [k, original[k]])));
  const current = await client.rpc('portal_appearance_get');
  await client.rpc('portal_appearance_update', {
    p_expected_version: current.data?.[0]?.version,
    p_appearance: { model: 'classic', headline: null, focus_y: 50, cover_mode: 'default' },
  });
});

test('cada aba salva só o que é dela; a pendência da outra aba continua guardada', async ({ page, browser }) => {
  await openSettings(page);
  const geral = page.getByRole('tabpanel', { name: 'Configurações gerais' });
  // 1. Desmarca Como ajudar sem salvar.
  await geral.getByRole('checkbox', { name: 'Como ajudar' }).uncheck();
  await expect(geral.getByText('Alterações não salvas')).toBeVisible();

  // 2. Na outra aba, muda a frase e salva só o modelo e a capa.
  await page.getByRole('tab', { name: /Modelo e capa/ }).click();
  await expect(page.getByRole('tab', { name: /Configurações gerais/ })).toContainText('Alterações pendentes');
  const capa = page.getByRole('tabpanel', { name: 'Modelo e capa' });
  await capa.getByLabel('Frase de abertura').fill(headline);
  await capa.getByRole('button', { name: 'Salvar modelo e capa' }).click();
  await expect(capa.getByText('A frase de abertura foi atualizada.')).toBeVisible();
  const coverVersion = await appearanceVersion();

  // 3. O visitante vê a nova frase, e Como ajudar continua no portal.
  const visitor = await browser.newPage();
  await visitor.goto('/');
  await expect(visitor.getByRole('heading', { level: 1, name: headline })).toBeVisible();
  await expect(visitor.getByRole('link', { name: 'Quero ajudar' })).toBeVisible();
  await expect(visitor.locator('#ajudar')).toBeVisible();

  // 4. De volta, a opção continua desmarcada e pendente; salva as configurações gerais.
  await page.getByRole('tab', { name: /Configurações gerais/ }).click();
  await expect(geral.getByRole('checkbox', { name: 'Como ajudar' })).not.toBeChecked();
  await expect(geral.getByText('Alterações não salvas')).toBeVisible();
  await geral.getByRole('button', { name: 'Salvar configurações gerais' }).click();
  await expect(geral.getByText('A seção Como ajudar foi ocultada do portal.')).toBeVisible();
  await expect(page.getByRole('tab', { name: /Configurações gerais/ })).not.toContainText('Alterações pendentes');

  // 5. A seção e o botão Quero ajudar somem, sem salvar a capa de novo.
  expect(await appearanceVersion()).toBe(coverVersion);
  expect((await getSettings()).donations_enabled).toBe(false);
  await visitor.reload();
  await expect(visitor.getByRole('heading', { level: 1, name: headline })).toBeVisible();
  await expect(visitor.getByRole('link', { name: 'Quero ajudar' })).toHaveCount(0);
  await expect(visitor.locator('#ajudar')).toHaveCount(0);
  await visitor.close();
});

test('caminho inverso e Descartar: só a aba aberta volta ao que está salvo', async ({ page }) => {
  const before = { settings: (await getSettings()).version, cover: await appearanceVersion() };
  await openSettings(page);
  const geral = page.getByRole('tabpanel', { name: 'Configurações gerais' });
  const capa = page.getByRole('tabpanel', { name: 'Modelo e capa' });

  await page.getByRole('tab', { name: /Modelo e capa/ }).click();
  await capa.getByLabel('Frase de abertura').fill('Frase que será descartada');
  await page.getByRole('tab', { name: /Configurações gerais/ }).click();
  const name = geral.getByLabel('Nome da instituição');
  const savedName = await name.inputValue();
  await name.fill('Nome que será descartado');
  await expect(page.getByRole('tab', { name: /Modelo e capa/ })).toContainText('Alterações pendentes');
  await expect(page.getByRole('tab', { name: /Configurações gerais/ })).toContainText('Alterações pendentes');

  await geral.getByRole('button', { name: 'Descartar' }).click();
  await expect(name).toHaveValue(savedName);
  await expect(geral.getByRole('button', { name: 'Salvar configurações gerais' })).toBeFocused();
  await expect(page.getByRole('tab', { name: /Configurações gerais/ })).not.toContainText('Alterações pendentes');
  await expect(page.getByRole('tab', { name: /Modelo e capa/ })).toContainText('Alterações pendentes');

  await page.getByRole('tab', { name: /Modelo e capa/ }).click();
  await expect(capa.getByLabel('Frase de abertura')).toHaveValue('Frase que será descartada');
  await capa.getByRole('button', { name: 'Descartar' }).click();
  await expect(capa.getByLabel('Frase de abertura')).toHaveValue(headline);
  await expect(page.getByRole('tab', { name: /Modelo e capa/ })).not.toContainText('Alterações pendentes');

  // Nada foi gravado.
  expect((await getSettings()).version).toBe(before.settings);
  expect(await appearanceVersion()).toBe(before.cover);
});

test('navegação pelo teclado entre as abas e até a barra de salvamento', async ({ page }) => {
  await openSettings(page);
  const geral = page.getByRole('tab', { name: /Configurações gerais/ });
  await geral.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: /Modelo e capa/ })).toBeFocused();
  await expect(page.getByRole('tab', { name: /Modelo e capa/ })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', { name: 'Modelo e frase de abertura' })).toBeVisible();
  await page.keyboard.press('Home');
  await expect(geral).toBeFocused();
  await expect(page.getByRole('heading', { name: 'Identidade e cores' })).toBeVisible();
  // Tab sai da lista de abas para o conteúdo da aba ativa (não para a outra aba).
  await page.keyboard.press('Tab');
  await expect(page.getByRole('tab', { name: /Modelo e capa/ })).not.toBeFocused();
  await expect(page.getByRole('tabpanel', { name: 'Configurações gerais' }).locator(':focus')).toHaveCount(1);
  // Alteração e salvamento só pelo teclado.
  const name = page.getByLabel('Nome da instituição');
  await name.focus();
  await page.keyboard.press('End');
  await page.keyboard.type('X');
  await expect(page.getByText('Alterações não salvas', { exact: true })).toBeVisible();
  await page.keyboard.press('Backspace');
  await expect(page.getByText('Alterações não salvas', { exact: true })).toHaveCount(0);
});

test('no celular, a barra fica visível ao rolar e não cobre os campos em foco', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 });
  await openSettings(page);
  const geral = page.getByRole('tabpanel', { name: 'Configurações gerais' });
  await geral.getByLabel('Descrição', { exact: true }).fill('Descrição fictícia alterada na tela.');
  const bar = geral.getByText('Alterações não salvas');
  await expect(bar).toBeVisible();

  const barTop = async () => (await geral.locator('.sticky').boundingBox())!.y;
  for (const y of [0, 600, 1400]) {
    await page.evaluate(`scrollTo(0, ${y})`);
    const box = await geral.getByRole('button', { name: 'Salvar configurações gerais' }).boundingBox();
    expect(box!.y + box!.height).toBeLessThanOrEqual(740);
  }
  // Campos alcançados com a tecla Tab (o navegador rola até eles) param acima da barra.
  for (const [previous, field] of [
    [
      geral.getByRole('textbox', { name: 'WhatsApp de adoção' }),
      geral.getByRole('textbox', { name: 'Informações para doações' }),
    ],
    [
      geral.getByRole('checkbox', { name: 'Transparência financeira' }),
      geral.getByRole('checkbox', { name: 'Indicadores institucionais' }),
    ],
  ] as const) {
    await page.evaluate('scrollTo(0, 0)');
    await previous.focus();
    await page.keyboard.press('Tab');
    await expect(field).toBeFocused();
    // O navegador rola até o campo no quadro seguinte.
    await expect
      .poll(async () => {
        const box = (await field.boundingBox())!;
        return box.y >= 0 && box.y + box.height <= (await barTop());
      })
      .toBe(true);
  }
  await geral.getByRole('button', { name: 'Descartar' }).click();
  await expect(bar).toHaveCount(0);
});
