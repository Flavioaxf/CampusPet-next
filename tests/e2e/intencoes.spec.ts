import { expect, test, type Page } from '@playwright/test';
import {
  createAuthUser,
  readLocalEnv,
  signedInClient,
  syntheticEmail,
  syntheticPassword,
} from '../support/local-supabase';
import { localSql } from '../support/local-sql';

// B-18 (04 §4.1): nos diálogos de óbito, adoção e publicação a chave de idempotência pertence à
// intenção, não ao componente. Caso principal: o servidor recebe o primeiro envio, a confirmação se
// perde, a pessoa fecha o formulário, volta, preenche o mesmo conteúdo e tenta de novo. Deve existir
// uma única proposta. Depois que a proposta é encerrada, uma nova proposta legítima é aceita.
// Dados fictícios criados pelo próprio teste.

const env = readLocalEnv();
const managerEmail = () => process.env.E2E_MANAGER_EMAIL ?? '';
const managerPassword = () => process.env.E2E_MANAGER_PASSWORD ?? '';
const volunteer = { email: syntheticEmail('vol.b18.e2e'), password: syntheticPassword() };
const suffix = Date.now().toString(36);
const animals = {
  death: `Óbito B-18 ${suffix}`,
  adoption: `Adoção B-18 ${suffix}`,
  publication: `Vitrine B-18 ${suffix}`,
};
const ids: Record<keyof typeof animals, string> = { death: '', adoption: '', publication: '' };

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  const id = await createAuthUser(env, volunteer.email, volunteer.password);
  const { client } = await signedInClient(env, managerEmail(), managerPassword());
  const { error } = await client.rpc('team_register_member', {
    p_user_id: id,
    p_display_name: 'Voluntária Intenções B-18',
    p_role: 'volunteer',
  });
  if (error) throw error;
  for (const key of Object.keys(animals) as Array<keyof typeof animals>) {
    const { data, error: createError } = await client.rpc('animal_create', { p_name: animals[key], p_species: 'cat' });
    if (createError) throw createError;
    ids[key] = data as string;
  }
});

async function login(page: Page) {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(volunteer.email);
  await page.getByLabel('Senha').fill(volunteer.password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: 'Visão geral' })).toBeVisible();
}

/** O primeiro envio chega ao servidor e é gravado; a resposta é descartada (conexão caiu). */
async function loseFirstConfirmation(page: Page) {
  let calls = 0;
  await page.route('**/rest/v1/rpc/approval_submit', async (route) => {
    calls += 1;
    if (calls === 1) {
      const response = await route.fetch();
      expect(response.status()).toBe(200);
      await route.abort('failed');
    } else {
      await route.continue();
    }
  });
  return () => calls;
}

function proposals(animalId: string, type: string) {
  return localSql(
    `select coalesce(string_agg(status, ',' order by submitted_at), '') from app_private.approvals
      where animal_id = '${animalId}' and operation_type = '${type}';`,
  );
}

async function cancelProposal(page: Page, animalName: string) {
  await page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Pendências' }).click();
  await page
    .getByRole('listitem')
    .filter({ hasText: animalName })
    .getByRole('button', { name: 'Ver detalhes' })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Detalhe da pendência' });
  await dialog.getByRole('button', { name: 'Cancelar pendência' }).click();
  await dialog.getByLabel('Motivo do cancelamento').fill('Encerrada para o teste B-18 (fictício)');
  await dialog.getByRole('button', { name: 'Confirmar cancelamento' }).click();
  await expect(page.getByText('Pendência cancelada.')).toBeVisible();
}

/**
 * Abre a ficha pela navegação do próprio aplicativo (menu → lista → animal), sem recarregar a página:
 * a ficha anterior é desmontada, mas a aba do navegador continua a mesma (recarregar é o caso C-10).
 */
async function openTab(page: Page, animalId: string, tab: string) {
  const name = Object.entries(ids).find(([, id]) => id === animalId)![0] as keyof typeof animals;
  await page.getByRole('navigation', { name: 'Navegação principal' }).getByRole('link', { name: 'Animais' }).click();
  await page.getByLabel('Nome ou identificação').fill(animals[name]);
  await page.getByRole('button', { name: 'Filtrar' }).click();
  await page.getByRole('link', { name: new RegExp(animals[name]) }).click();
  await expect(page.getByRole('heading', { name: animals[name] })).toBeVisible();
  await page.getByRole('tab', { name: tab }).click();
}

async function fillDeath(page: Page) {
  await openTab(page, ids.death, 'Situação e adoção');
  await page.getByRole('button', { name: 'Comunicar óbito' }).click();
  await page.getByLabel('Data desconhecida').check();
  await page.getByLabel('Causa (se conhecida)').fill('Causa fictícia B-18');
}

async function fillAdoption(page: Page) {
  await openTab(page, ids.adoption, 'Situação e adoção');
  await page.getByRole('button', { name: 'Propor adoção' }).click();
  await page.getByLabel('Origem').selectOption('external');
  await page.getByLabel('Nome do adotante').fill('Adotante Fictícia B-18');
  await page.getByLabel('Contato do adotante').fill('adotante.b18@exemplo.test');
}

async function fillPublication(page: Page) {
  await openTab(page, ids.publication, 'Publicação');
  await page.getByRole('button', { name: 'Propor publicação' }).click();
  await page.getByLabel('Nome público').fill(`Mimi B-18 ${suffix}`);
  await page.getByLabel('Descrição pública').fill('Gata calma, texto fictício para o teste B-18.');
}

// Publicação: a central já mostra a proposta recebida e não oferece outra até a decisão; o reenvio
// pelo mesmo conteúdo, se a tela ainda o permitisse, usaria a mesma chave (teste unitário do hook).
const cases = [
  { name: 'óbito', key: 'death', type: 'death', fill: fillDeath, done: 'Comunicação enviada.', reopen: true },
  {
    name: 'adoção',
    key: 'adoption',
    type: 'adoption',
    fill: fillAdoption,
    done: 'Proposta de adoção enviada',
    reopen: true,
  },
  {
    name: 'publicação',
    key: 'publication',
    type: 'publication',
    fill: fillPublication,
    done: 'Proposta enviada para aprovação do gestor.',
    reopen: false,
  },
] as const;

for (const c of cases) {
  test(`${c.name}: confirmação perdida, fechar, voltar e reenviar gera uma única proposta; depois, nova proposta legítima`, async ({
    page,
  }) => {
    await login(page);
    const submitCalls = await loseFirstConfirmation(page);
    const animalId = ids[c.key];

    // 1º envio: gravado no servidor, mas a confirmação não chega à tela.
    await c.fill(page);
    await page.getByRole('button', { name: 'Enviar para aprovação' }).click();
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(page.getByText(c.done, { exact: false })).toHaveCount(0);
    expect(proposals(animalId, c.type)).toBe('pending');

    // A pessoa fecha o formulário (o componente é desmontado), sai da ficha pelo menu, volta e tenta
    // de novo com o mesmo conteúdo.
    await page.getByRole('button', { name: 'Cancelar', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Enviar para aprovação' })).toHaveCount(0);
    if (c.reopen) {
      await page
        .getByRole('navigation', { name: 'Navegação principal' })
        .getByRole('link', { name: 'Pendências' })
        .click();
      await expect(page.getByRole('heading', { name: 'Pendências' })).toBeVisible();
      await c.fill(page);
      await page.getByRole('button', { name: 'Enviar para aprovação' }).click();
      await expect(page.getByText(c.done, { exact: false })).toBeVisible();
      expect(submitCalls()).toBe(2);
    } else {
      await page.reload();
      await page.getByRole('tab', { name: 'Publicação' }).click();
      await expect(page.getByText('Há uma proposta de publicação aguardando decisão')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Propor publicação' })).toHaveCount(0);
    }
    // O reenvio devolveu o resultado original: continua existindo uma única proposta.
    expect(proposals(animalId, c.type)).toBe('pending');

    // Encerrada a proposta, o mesmo conteúdo é uma intenção nova, aceita como nova proposta.
    await cancelProposal(page, animals[c.key]);
    await c.fill(page);
    await page.getByRole('button', { name: 'Enviar para aprovação' }).click();
    await expect(page.getByText(c.done, { exact: false })).toBeVisible();
    expect(proposals(animalId, c.type)).toBe('cancelled,pending');
  });
}
