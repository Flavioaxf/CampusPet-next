#!/usr/bin/env node
// Dados SINTÉTICOS de demonstração das etapas E3–E5, SOMENTE no stack Supabase LOCAL (docs/08 §2.5).
//
// Uso: npm run demo:seed
//
// - Recusa qualquer destino que não seja 127.0.0.1/localhost e RESETA o banco local descartável.
// - Cria contas fictícias (@exemplo.test) com senhas aleatórias desta execução. As credenciais são
//   gravadas apenas em `.demo-credentials.local` (ignorado pelo Git) e nunca impressas no terminal.
// - Usa as mesmas RPCs e Edge Functions da aplicação (nenhum INSERT direto em tabelas de domínio).
// - Nenhum dado real: nomes, contatos, valores e imagens são gerados.
import { execSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';
import { createClient } from '@supabase/supabase-js';

const CREDENTIALS_FILE = '.demo-credentials.local';
const noPersist = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };

function step(message) {
  console.log(`• ${message}`);
}

function fail(message) {
  console.error(`Erro: ${message}`);
  process.exit(1);
}

function localStatus() {
  const out = execSync('npx supabase status -o env', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const env = Object.fromEntries(
    out
      .split(/\r?\n/)
      .map((line) => line.match(/^([A-Z_]+)="?(.*?)"?$/))
      .filter(Boolean)
      .map((m) => [m[1], m[2]]),
  );
  const url = env.API_URL;
  const publishable = env.PUBLISHABLE_KEY ?? env.ANON_KEY;
  const service = env.SERVICE_ROLE_KEY ?? env.SECRET_KEY;
  if (!url || !publishable || !service) fail('stack local do Supabase indisponível (rode `npx supabase start`).');
  const host = new URL(url).hostname;
  if (host !== '127.0.0.1' && host !== 'localhost') fail('este script só roda contra o stack local.');
  return { url, publishable, service };
}

// ---------- Arquivos sintéticos ----------

function pngChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body) >>> 0);
  return Buffer.concat([length, body, crc]);
}

/** PNG RGB com faixas de cor (ilustração abstrata, sem fotografia real). */
function makePng(width, height, [r, g, b], [r2, g2, b2]) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const rows = [];
  for (let y = 0; y < height; y++) {
    const row = Buffer.alloc(1 + width * 3);
    for (let x = 0; x < width; x++) {
      const stripe = Math.floor((x + y) / 24) % 2 === 0;
      const cx = x - width / 2;
      const cy = y - height / 2;
      const inCircle = cx * cx + cy * cy < (Math.min(width, height) / 3) ** 2;
      const [pr, pg, pb] = inCircle ? [250, 245, 235] : stripe ? [r, g, b] : [r2, g2, b2];
      row[1 + x * 3] = pr;
      row[2 + x * 3] = pg;
      row[3 + x * 3] = pb;
    }
    rows.push(row);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(Buffer.concat(rows))),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

/** PDF mínimo com tabela de referências cruzadas correta (comprovante fictício). */
function makePdf() {
  const objects = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[]/Count 0>>'];
  let out = '%PDF-1.4\n';
  const offsets = [];
  objects.forEach((body, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj${body}endobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) out += `${String(o).padStart(10, '0')} 00000 n \n`;
  out += `trailer<</Size ${objects.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

// ---------- Datas no fuso institucional ----------

const TZ = 'America/Fortaleza';
const today = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
function daysAgo(n) {
  const [y, m, d] = today.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d - n)).toISOString().slice(0, 10);
}

// ---------- Execução ----------

const env = localStatus();
const admin = createClient(env.url, env.service, { auth: noPersist });
const FN = `${env.url}/functions/v1`;

async function must(promise, what) {
  const { data, error } = await promise;
  if (error) fail(`${what}: ${error.message ?? error.code ?? 'falha'}`);
  return data;
}

async function createUser(email, password) {
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error || !data.user) fail(`criar conta fictícia: ${error?.code ?? 'sem usuário'}`);
  return data.user.id;
}

async function signIn(email, password) {
  const client = createClient(env.url, env.publishable, { auth: noPersist });
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error || !data.session) fail(`login fictício: ${error?.code ?? 'sem sessão'}`);
  return { client, token: data.session.access_token };
}

async function postFile(fn, token, fields, file, type, filename) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.set(k, v);
  form.set('file', new Blob([file], { type }), filename);
  const res = await fetch(`${FN}/${fn}`, {
    method: 'POST',
    headers: { apikey: env.publishable, Authorization: `Bearer ${token}` },
    body: form,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) fail(`${fn}: ${body.error ?? res.status}`);
  return body;
}

const password = () => `Demo${randomBytes(12).toString('base64url')}9a`;
const key = () => randomUUID();

step('Resetando o banco LOCAL descartável…');
execSync('npx supabase db reset --local', { stdio: ['ignore', 'ignore', 'inherit'] });

step('Contas fictícias (gestora e dois voluntários)…');
const people = {
  manager: { name: 'Gestora Demonstração', email: 'gestora.demo@exemplo.test', password: password() },
  vol1: { name: 'Voluntário Demonstração A', email: 'voluntario.a.demo@exemplo.test', password: password() },
  vol2: { name: 'Voluntária Demonstração B', email: 'voluntaria.b.demo@exemplo.test', password: password() },
};
const managerId = await createUser(people.manager.email, people.manager.password);
const boot = await must(
  admin.rpc('admin_bootstrap_first_manager', { p_user_id: managerId, p_display_name: people.manager.name }),
  'bootstrap da gestora',
);
if (boot !== 'bootstrapped') fail('bootstrap da gestora não concluído.');
const m = await signIn(people.manager.email, people.manager.password);
for (const k of ['vol1', 'vol2']) {
  const id = await createUser(people[k].email, people[k].password);
  await must(
    m.client.rpc('team_register_member', { p_user_id: id, p_display_name: people[k].name, p_role: 'volunteer' }),
    'registrar voluntário',
  );
}
const v1 = await signIn(people.vol1.email, people.vol1.password);
const v2 = await signIn(people.vol2.email, people.vol2.password);

step('Configuração institucional e logotipo…');
await must(
  m.client.rpc('institution_settings_update', {
    p_expected_version: 1,
    p_settings: {
      name: 'Abrigo Patas Amigas (fictício)',
      description:
        'Instituição fictícia criada para demonstração do CampusPet.\nAcolhemos cães e gatos comunitários, cuidamos da saúde deles e buscamos lares responsáveis.',
      primary_color: '#1d4ed8',
      secondary_color: '#1e3a8a',
      general_contacts: {
        email: 'contato@exemplo.test',
        phone: '8433330000',
        address: 'Campus universitário (fictício)',
      },
      whatsapp_number: '5584999990000',
      social_links: [{ label: 'Site fictício', url: 'https://exemplo.test' }],
      donation_info:
        'Doações em dinheiro: Pix fictício contato@exemplo.test.\nDoações de ração e medicamentos: entregar na sede (endereço fictício).',
      timezone: TZ,
      portal_enabled: true,
      institution_enabled: true,
      donations_enabled: true,
      showcase_enabled: true,
      form_enabled: true,
      whatsapp_enabled: true,
      transparency_enabled: true,
      public_indicators_enabled: true,
    },
  }),
  'configuração institucional',
);
await postFile(
  'institution-brand',
  m.token,
  {},
  makePng(128, 128, [29, 78, 216], [30, 58, 138]),
  'image/png',
  'logo.png',
);

step('Animais, fotos, saúde e publicações…');
const palette = [
  [
    [214, 137, 16],
    [180, 100, 20],
  ],
  [
    [90, 90, 90],
    [140, 140, 140],
  ],
  [
    [160, 82, 45],
    [205, 133, 63],
  ],
  [
    [40, 40, 40],
    [80, 80, 80],
  ],
  [
    [218, 165, 32],
    [238, 214, 175],
  ],
  [
    [112, 128, 144],
    [176, 196, 222],
  ],
  [
    [139, 69, 19],
    [222, 184, 135],
  ],
  [
    [47, 79, 79],
    [95, 158, 160],
  ],
];
const animalsSpec = [
  {
    name: 'Caramelo',
    species: 'dog',
    sex: 'male',
    age: 'adult',
    coat: 'Caramelo',
    publish: true,
    health: 'stable',
    desc: 'Cão dócil e companheiro, adora passeios. Castrado e vacinado.',
  },
  {
    name: 'Mimi',
    species: 'cat',
    sex: 'female',
    age: 'juvenile',
    coat: 'Tricolor',
    publish: true,
    health: 'stable',
    desc: 'Filhote curiosa e brincalhona. Convive bem com outros gatos.',
  },
  {
    name: 'Tobias',
    species: 'dog',
    sex: 'male',
    age: 'senior',
    coat: 'Preto',
    publish: true,
    health: 'treatment',
    desc: 'Idoso tranquilo, procura um lar calmo para aproveitar a melhor idade.',
  },
  {
    name: 'Luna',
    species: 'cat',
    sex: 'female',
    age: 'young',
    coat: 'Cinza',
    publish: true,
    health: 'stable',
    desc: 'Jovem independente e carinhosa no seu tempo.',
  },
  {
    name: 'Pipoca',
    species: 'dog',
    sex: 'female',
    age: 'young',
    coat: 'Branco e marrom',
    publish: true,
    health: 'stable',
    desc: 'Cheia de energia, ideal para famílias ativas.',
  },
  {
    name: 'Frajola',
    species: 'cat',
    sex: 'male',
    age: 'adult',
    coat: 'Preto e branco',
    publish: false,
    health: 'stable',
    desc: '',
  },
  {
    name: 'Bolt',
    species: 'dog',
    sex: 'male',
    age: 'adult',
    coat: 'Tigrado',
    publish: false,
    health: 'stable',
    desc: '',
  },
  {
    name: 'Nina',
    species: 'cat',
    sex: 'female',
    age: 'adult',
    coat: 'Siamês',
    publish: false,
    health: 'stable',
    desc: '',
  },
  {
    name: 'Bolinha',
    species: 'dog',
    sex: 'female',
    age: 'senior',
    coat: 'Bege',
    publish: false,
    health: 'stable',
    desc: '',
  },
];
const animals = {};
const animalVersion = async (client, id) =>
  (await must(client.rpc('publication_get', { p_animal_id: id }), 'publicação'))[0]?.animal_version ?? 1;
for (const [i, a] of animalsSpec.entries()) {
  const id = await must(
    m.client.rpc('animal_create', {
      p_name: a.name,
      p_species: a.species,
      p_sex: a.sex,
      p_coat: a.coat,
      p_intake_date: daysAgo(60 + i * 7),
      p_care_mode: i % 2 === 0 ? 'shelter' : 'community',
      p_health_condition: a.health,
      p_location_notes: 'Setor fictício do campus (observação interna).',
      p_internal_notes: 'Observação interna fictícia; não aparece no portal.',
    }),
    `cadastrar ${a.name}`,
  );
  const photos = [];
  for (let p = 0; p < (a.publish ? 2 : 1); p++) {
    const [c1, c2] = palette[(i + p) % palette.length];
    const res = await postFile(
      'animal-photos',
      m.token,
      { animal_id: id },
      makePng(480, 360, c1, c2),
      'image/png',
      'foto.png',
    );
    photos.push(res.photo_id);
  }
  await must(
    m.client.rpc('health_event_create', {
      p_animal_id: id,
      p_event_type: 'vaccination',
      p_occurred_on: daysAgo(40 + i),
      p_details: { vaccine_name: a.species === 'dog' ? 'V10 (fictícia)' : 'V4 (fictícia)' },
    }),
    'vacinação',
  );
  await must(
    m.client.rpc('health_event_create', {
      p_animal_id: id,
      p_event_type: 'weight',
      p_occurred_on: daysAgo(10 + i),
      p_details: { weight_kg: a.species === 'dog' ? 12.5 + i : 3.2 + i / 10 },
    }),
    'pesagem',
  );
  if (a.publish) {
    await must(
      m.client.rpc('publication_set', {
        p_animal_id: id,
        p_payload: {
          adoption_available: true,
          published: true,
          public_name: a.name,
          species: a.species,
          sex: a.sex,
          age_group: a.age,
          coat: a.coat,
          description: a.desc,
          photo_ids: photos,
        },
        p_expected_version: await animalVersion(m.client, id),
        p_request_key: key(),
      }),
      `publicar ${a.name}`,
    );
  }
  animals[a.name] = { id, photos };
}

step('Interesses pelo formulário público (Edge Function)…');
const publicationOf = async (name) =>
  (await must(m.client.rpc('publication_get', { p_animal_id: animals[name].id }), 'publicação'))[0].publication_id;
const interests = [
  ['Caramelo', 'Interessada Fictícia Um', 'interessada.um@exemplo.test', null, 'Moro em casa com quintal.'],
  ['Caramelo', 'Interessado Fictício Dois', null, '84988887777', null],
  ['Mimi', 'Interessada Fictícia Três', 'interessada.tres@exemplo.test', null, 'Já tenho uma gata castrada.'],
  ['Pipoca', 'Interessado Fictício Quatro', 'interessado.quatro@exemplo.test', null, null],
];
for (const [name, contact, email, phone, message] of interests) {
  const res = await fetch(`${FN}/portal-interest`, {
    method: 'POST',
    headers: { apikey: env.publishable, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      publication_id: await publicationOf(name),
      request_key: key(),
      contact_name: contact,
      email,
      phone,
      message,
      notice_version: '2026-12-v1',
      website: '',
    }),
  });
  if (!res.ok) fail(`interesse público: ${res.status}`);
}
const requests = await must(m.client.rpc('adoption_request_list', {}), 'listar solicitações');
const byName = (n) => requests.find((r) => r.contact_name === n);
const r1 = byName('Interessada Fictícia Um');
await must(
  m.client.rpc('adoption_request_transition', {
    p_request_id: r1.id,
    p_expected_version: r1.version,
    p_status: 'in_review',
  }),
  'análise',
);
const r3 = byName('Interessada Fictícia Três');
let v = await must(
  v1.client.rpc('adoption_request_transition', {
    p_request_id: r3.id,
    p_expected_version: r3.version,
    p_status: 'in_review',
  }),
  'análise (voluntário)',
);
await must(
  m.client.rpc('adoption_request_transition', { p_request_id: r3.id, p_expected_version: v, p_status: 'approved' }),
  'aprovar interesse',
);

step('Adoção efetivada, óbito confirmado e arquivamento…');
await must(
  m.client.rpc('adoption_confirm', {
    p_animal_id: animals.Bolt.id,
    p_payload: {
      adopter_name: 'Adotante Fictício',
      adopter_contact: 'adotante@exemplo.test',
      effective_on: daysAgo(5),
    },
    p_request_version: null,
    p_request_key: key(),
  }),
  'adoção externa',
);
await must(
  m.client.rpc('animal_confirm_death', {
    p_animal_id: animals.Nina.id,
    p_payload: { occurred_on: daysAgo(3), cause: 'Causa fictícia para demonstração' },
    p_request_key: key(),
  }),
  'óbito',
);

await must(
  m.client.rpc('animal_set_archived', {
    p_animal_id: animals.Bolinha.id,
    p_archived: true,
    p_expected_version: await animalVersion(m.client, animals.Bolinha.id),
    p_reason: 'Transferida para outra instituição (fictício)',
  }),
  'arquivamento',
);

step('Pendências enviadas por voluntários…');
await must(
  v1.client.rpc('approval_submit', {
    p_operation_type: 'publication',
    p_animal_id: animals.Frajola.id,
    p_payload: {
      adoption_available: true,
      published: true,
      public_name: 'Frajola',
      species: 'cat',
      sex: 'male',
      age_group: 'adult',
      coat: 'Preto e branco',
      description: 'Gato adulto calmo, ótimo para apartamento.',
      photo_ids: animals.Frajola.photos,
    },
    p_expected_version: await animalVersion(v1.client, animals.Frajola.id),
    p_request_key: key(),
  }),
  'proposta de publicação',
);
// Relato de óbito pendente: suspende preventivamente a exposição pública de Luna (RN-06) até a decisão.
await must(
  v2.client.rpc('approval_submit', {
    p_operation_type: 'death',
    p_animal_id: animals.Luna.id,
    p_payload: { occurred_on: daysAgo(1), cause: 'Relato fictício para demonstração' },
    p_request_key: key(),
  }),
  'relato de óbito',
);

step('Financeiro: categorias, lançamentos, estorno, comprovante e proposta…');
const cat = {};
for (const [kind, name] of [
  ['donation', 'Doações gerais'],
  ['donation', 'Campanha de castração'],
  ['expense', 'Veterinário'],
  ['expense', 'Ração'],
  ['expense', 'Transporte'],
]) {
  cat[name] = await must(m.client.rpc('finance_category_create', { p_kind: kind, p_name: name }), 'categoria');
}
const entry = (payload) =>
  must(m.client.rpc('finance_entry_create', { p_payload: payload, p_request_key: key() }), 'lançamento');
const entries = [
  {
    kind: 'monetary_donation',
    category_id: cat['Doações gerais'],
    effective_on: daysAgo(95),
    description: 'Doação avulsa (fictícia)',
    amount: '500.00',
    method: 'pix',
    donor_name: 'Doador Fictício',
  },
  {
    kind: 'expense',
    category_id: cat['Veterinário'],
    effective_on: daysAgo(90),
    description: 'Consulta de rotina (fictícia)',
    amount: '150.00',
    method: 'pix',
  },
  {
    kind: 'monetary_donation',
    category_id: cat['Campanha de castração'],
    effective_on: daysAgo(60),
    description: 'Rifa solidária (fictícia)',
    amount: '820.50',
    method: 'cash',
  },
  {
    kind: 'expense',
    category_id: cat['Veterinário'],
    effective_on: daysAgo(55),
    description: 'Castração de Caramelo (fictícia)',
    amount: '280.00',
    method: 'card',
    animal_id: animals.Caramelo.id,
  },
  {
    kind: 'expense',
    category_id: cat['Ração'],
    effective_on: daysAgo(30),
    description: 'Ração 15 kg (fictícia)',
    amount: '189.90',
    method: 'pix',
  },
  {
    kind: 'monetary_donation',
    category_id: cat['Doações gerais'],
    effective_on: daysAgo(20),
    description: 'Doação mensal (fictícia)',
    amount: '100.00',
    method: 'bank_transfer',
  },
  {
    kind: 'material_donation',
    category_id: cat['Doações gerais'],
    effective_on: daysAgo(15),
    description: 'Sacos de ração (fictícios)',
    material_quantity: '4',
    material_unit: 'saco',
    estimated_value: '320.00',
  },
  {
    kind: 'expense',
    category_id: cat['Transporte'],
    effective_on: daysAgo(8),
    description: 'Transporte ao veterinário (fictício)',
    amount: '45.00',
    method: 'cash',
    animal_id: animals.Tobias.id,
  },
];
const created = [];
for (const e of entries) created.push(await entry(e));
// Estorno integral de um lançamento lançado em duplicidade (demonstra o efeito compensatório).
const duplicated = await entry({
  kind: 'expense',
  category_id: cat['Ração'],
  effective_on: daysAgo(30),
  description: 'Ração 15 kg (lançada em duplicidade)',
  amount: '189.90',
  method: 'pix',
});
await must(
  m.client.rpc('finance_entry_reverse', {
    p_entry_id: duplicated,
    p_effective_on: daysAgo(29),
    p_reason: 'Lançamento em duplicidade',
    p_request_key: key(),
  }),
  'estorno',
);
const receipt = await postFile('financial-attachments', v2.token, {}, makePdf(), 'application/pdf', 'comprovante.pdf');
await must(
  v2.client.rpc('approval_submit', {
    p_operation_type: 'financial_entry',
    p_animal_id: null,
    p_payload: {
      kind: 'expense',
      category_id: cat['Veterinário'],
      effective_on: daysAgo(1),
      description: 'Vermífugo para Mimi (fictício)',
      amount: '62.40',
      method: 'pix',
      animal_id: animals.Mimi.id,
      attachment_ids: [receipt.attachment_id],
    },
    p_request_key: key(),
  }),
  'proposta financeira',
);

const lines = [
  '# Credenciais FICTÍCIAS do ambiente LOCAL de demonstração (geradas por npm run demo:seed).',
  '# Arquivo ignorado pelo Git. Válidas só neste banco local; um novo `demo:seed` ou reset as invalida.',
  '',
  ...Object.values(people).map((p) => `${p.name}\n  e-mail: ${p.email}\n  senha:  ${p.password}\n`),
];
writeFileSync(CREDENTIALS_FILE, lines.join('\n'), { encoding: 'utf8', mode: 0o600 });

console.log('\nDemonstração pronta (dados fictícios, banco local).');
console.log(`Credenciais da gestora e dos voluntários: ${CREDENTIALS_FILE} (não versionado).`);
console.log('Portal: http://127.0.0.1:5173/   Painel: http://127.0.0.1:5173/login');
