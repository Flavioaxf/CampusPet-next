# Relatório da etapa E5 — Portal e personalização

Data: 05/12/2026. Responsável pela execução: Claude Code. Revisor independente: Codex (somente leitura).
Situação: **aguardando validação do responsável.** A etapa não foi encerrada, o commit não foi feito e a E6 não foi iniciada.

Restrições observadas:
- **Dados:** nenhum dado real. Instituição, pessoas, contatos, animais, valores, imagens e comprovantes são sintéticos, com domínios `exemplo.test`, PNGs e PDFs gerados por código.
- **Ambiente:** nenhum acesso a ambiente remoto ou de produção. Só o stack Supabase local foi usado; ele foi reiniciado localmente para carregar as novas Edge Functions.
- **Legados:** nenhuma alteração. `../CampusPet` está em `249529d` e `../CampusPet-mobile` em `e2ec7bf`, conferidos ao final.
- **Git:** nenhum commit nem push da E5. O commit da E4 (`6caafd6`) foi feito antes, com autorização.
- **Dependências:** nenhuma nova. O `package.json` só ganhou o script `demo:seed`.

## 1. Funcionalidades implementadas (07 §4, E5; RF-06, RF-07, RF-17, RF-18; RN-08, RN-12, RN-17, RN-18)

### Banco: migração `supabase/migrations/20261204000600_portal.sql`

**Configuração institucional (singleton `app_private.institution_settings`):**
- **Campos:**
  - nome, descrição e logotipo (caminho, tipo e data);
  - cores principal e secundária;
  - contatos gerais (e-mail, telefone, endereço);
  - número de WhatsApp, redes sociais (até 6, só `https`) e informações de doação;
  - fuso horário.
- **Oito chaves de habilitação independentes, todas desligadas na instalação:**
  - portal, instituição, doações, vitrine;
  - formulário de interesse, WhatsApp;
  - transparência financeira, indicadores públicos.
- **Restrições no banco:**
  - WhatsApp ligado exige número;
  - doações ligadas exigem informações;
  - logotipo com caminho e tipo juntos;
  - linha única, que não pode ser apagada nem truncada.
- **Validações no servidor:**
  - contraste WCAG ≥ 4,5:1 com o branco para as duas cores (mesma fórmula no SQL e no TypeScript);
  - fuso existente em `pg_timezone_names`;
  - URLs `https`;
  - chaves desconhecidas recusadas.
- **Alteração:** só o gestor altera, por `institution_settings_update`.
  - Substituição completa com versão esperada (concorrência otimista).
  - A auditoria registra campos alterados, chaves e fuso, nunca contatos ou textos livres.
- **Logotipo:** bucket privado `institution-brand` (5 MB, JPEG/PNG), sem política para clientes.
  - O envio passa pela função `institution-brand`, que autoriza o gestor antes de ler o corpo.
  - `institution_logo_set` confere o objeto no bucket e audita.

**Fuso institucional:** `app_private.institution_today()` passa a ler o fuso configurado, com padrão `America/Fortaleza` (03 RN-12).
- Substitui o fuso provisório `America/Sao_Paulo` em todas as validações de data das etapas anteriores, que já chamavam essa função.
- No cliente, `institutionToday()` (`src/lib/institution.ts`) usa o fuso recebido do banco. O painel só renderiza suas telas depois de carregar a identidade institucional.

**Projeções públicas (únicas funções executáveis por `anon`):**

| Função | Devolve | Condição |
|---|---|---|
| `portal_config()` | `{portal_enabled:false}` ou identidade + seções efetivas; contatos e descrição só com "instituição"; doações só com "doações"; **nunca** o número de WhatsApp | — |
| `portal_showcase(espécie, sexo, faixa, limite ≤ 48, deslocamento)` | id público da publicação, nome público, espécie, sexo, faixa etária, pelagem, nº de fotos, total | portal + vitrine |
| `portal_animal_get(id)` | campos aprovados da publicação, `form_available`, e número de WhatsApp **só** com a seção WhatsApp ligada | portal + vitrine, animal elegível |
| `portal_transparency(de, até)` | bloco `financial` (entradas, despesas, resultado, saldo das movimentações até a data, nº de doações materiais) e/ou bloco `indicators` (animais sob cuidado, publicados, adoções no período) | portal + transparência e/ou indicadores |

- Seção desligada ou animal inelegível: erro `portal_unavailable` (PT404), sem distinguir os casos.
- As projeções **não** expõem prontuário, observações internas, local, condição de saúde, adotantes, doadores, voluntários, autores, pendências nem estimativas de doações materiais.
- A transparência limita a data final à data institucional de hoje e o período a 1830 dias.
- O cálculo financeiro é o mesmo do resumo interno: `app_private.finance_period_totals`, agora usado também por `finance_summary`, com assinatura e permissões inalteradas.

**Funções da chave de servidor** (`require_service_role`; só as Edge Functions as chamam):
- `portal_rate_hit(origem)`: rate limit persistente.
  - Conta por origem pseudonimizada (HMAC com segredo da instalação, `rate_limit_hmac`) e por instalação.
  - Regras em `public_rate_limit_rules`: 10 por origem e 300 por instalação a cada 600 s.
  - Janelas com mais de um dia são removidas.
- `portal_interest_receive(...)`:
  - relê as chaves sob bloqueio compartilhado e exige portal + vitrine + formulário;
  - exige publicação publicada e versão do aviso de privacidade (`2026-12-v1`);
  - aplica idempotência pública de 24 h, com escopo fixo da instalação e impressão HMAC do conteúdo;
  - chama a regra interna da E3 (`adoption_request_receive`), que revalida a elegibilidade sob lock;
  - responde só `{"status":"received"}`.
- `portal_photo_paths(ids, todas)`: caminhos das fotos aprovadas de publicações elegíveis (capa, ou todas para um único animal), com a revisão de elegibilidade.
- `portal_logo()`: caminho do logotipo **somente com o portal ativo**.

### Edge Functions

- **`_shared/http.ts`:** CORS pela allowlist (`APP_ALLOWED_ORIGINS`), respostas `no-store` e `nosniff`, leitura do corpo com limite rígido.
  - `clientOrigin()` usa a entrada de `X-Forwarded-For` acrescentada pelo proxy confiável, contada do fim (`APP_TRUSTED_PROXY_HOPS`, padrão 1). As entradas iniciais podem ser forjadas pelo cliente.
- **`portal-interest`** (sem conta), na ordem:
  1. rate limit antes de ler o corpo, para que toda tentativa conte, inclusive inválida ou com honeypot;
  2. corpo de até 16 KB;
  3. esquema estrito, com chaves conhecidas, UUIDs e tamanhos;
  4. honeypot `website`: se preenchido, devolve a mesma resposta de sucesso sem gravar nada;
  5. `portal_interest_receive`.
  - Erros genéricos: 400, 404 `portal_unavailable`, 409 `request_conflict`, 429 `rate_limited`.
  - O corpo nunca vai para log.
- **`portal-photos`** (sem conta): recebe ids públicos de publicação, nunca caminhos.
  - Assina por **300 s** e consulta de novo a elegibilidade.
  - Só entrega a URL se publicação, caminho e revisão continuarem iguais.
  - Reescreve a URL para a base pública (`APP_PUBLIC_API_URL`).
- **`institution-brand`:**
  - `GET ?audience=public` serve o logotipo só com o portal ativo.
  - `GET ?audience=staff` atende integrantes ativos.
  - `POST` aceita só o gestor: autoriza antes de ler o corpo, valida a imagem estruturalmente, grava com `cache-control: max-age=0` e remove o objeto se o registro for recusado.
  - Os bytes saem com `no-store`, `nosniff` e CSP `sandbox`.
- **`animal-photos`** (E2): uploads novos com `cache-control: max-age=0`.
- **`supabase/config.jsonc`:** `verify_jwt = false` somente nas três funções públicas, que fazem a própria autorização.

### Frontend

- **Configurações** (`/app/configuracoes`, só gestor; `src/features/settings`):
  - identidade, com aviso de contraste;
  - fuso;
  - contatos, WhatsApp, doações e redes;
  - seções públicas com dependências explicadas e alerta de impacto imediato;
  - logotipo (envio e remoção).
- **Painel:** nome, logotipo e cores da instituição na barra lateral; item "Configurações" para o gestor.
- **Portal público** (`src/features/portal`; rotas `/`, `/adocao`, `/adocao/:id`, `/transparencia`, `/sobre`, `/ajudar`):
  - **Portal desligado:** `/` mostra uma entrada neutra com "Acesso da equipe", sem nome nem logotipo; as demais rotas mostram "Página não encontrada".
  - **Vitrine:** filtros de espécie, sexo e faixa etária; paginação de 12 por página.
  - **Fotos:** URLs renovadas a cada 240 s e descartadas da memória do React Query (`gcTime 0`).
  - **Perfil:**
    - link de WhatsApp (`wa.me`, mensagem sem dados do visitante) só se a seção estiver ligada;
    - formulário com validação, honeypot oculto e aviso de privacidade versionado;
    - chave de intenção em memória.
  - **Transparência:** período ajustável e explicação de que o saldo é só das movimentações registradas.
  - Páginas "Sobre" e "Como ajudar".

### Dados de demonstração e documentação

- **`scripts/demo/seed-demo.mjs`** (`npm run demo:seed`): só no stack local, que é resetado. Usa as RPCs e funções da aplicação.
  - Cria uma gestora e dois voluntários, com senhas aleatórias gravadas só em `.demo-credentials.local`, arquivo ignorado pelo Git.
  - Configura a instituição completa e cria 9 animais: 5 publicados, 1 adotado, 1 com óbito, 1 arquivado e 1 com proposta de publicação.
  - Registra interesses pelo formulário público, com transições.
  - Deixa pendências de voluntário: publicação, relato de óbito (que suspende Luna, RN-06) e despesa com comprovante PDF.
  - Cria categorias, lançamentos, doação material e estorno.
- **`docs/08-guia-instalacao.md` §2.5:** funções novas, variáveis, rate limit, portal desligado por padrão e roteiro da demonstração.
- **`docs/registro-continuidade.md`:** decisões da E4 aplicadas, A-02/A-03/A-04 resolvidas na E5 (aguardando validação) e itens novos B-19, B-20, C-11, C-12 e C-13.
- **`docs/revisoes/REVISAO-v0.3.md`:** registro do encerramento da E4 e da autorização da E5.

## 2. Arquivos

**Novos:**
- `supabase/migrations/20261204000600_portal.sql`;
- `supabase/functions/_shared/http.ts`;
- `supabase/functions/portal-interest/index.ts`, `portal-photos/index.ts` e `institution-brand/index.ts`;
- `src/lib/institution.ts` e `institution.test.ts`;
- `src/features/settings/api.ts` e `SettingsPage.tsx`;
- `src/features/portal/` (`api.ts`, `context.ts`, `intents.ts`, `intents.test.ts`, `PortalLayout.tsx`, `PortalPages.tsx`, `ShowcasePages.tsx`);
- `supabase/tests/database/05_portal.test.sql`, `tests/integration/portal.test.ts` e `tests/e2e/portal.spec.ts`;
- `scripts/demo/seed-demo.mjs`;
- este relatório.

**Alterados:**
- `supabase/config.jsonc` e `supabase/functions/animal-photos/index.ts`;
- `src/app/router.tsx`, `src/app/pages.tsx` (entrada pública provisória removida), `src/components/layout/AppLayout.tsx`;
- `src/features/animals/labels.ts` (`institutionToday` reexportado), `src/lib/errors.ts` (mensagens) e `src/types/database.ts` (gerado);
- `supabase/tests/database/01_identity_security.test.sql` (ver §5, item 11);
- `package.json` (script `demo:seed`) e `.gitignore` (`.demo-credentials.local`);
- `docs/08-guia-instalacao.md`, `docs/registro-continuidade.md` e `docs/revisoes/REVISAO-v0.3.md`.

## 3. Testes executados

Regressão final executada em 05/12/2026, depois do ciclo 3, no stack local, com todos os resultados abaixo obtidos nesta execução:

| Verificação | Comando | Resultado E5 | Referência E4 |
|---|---|---|---|
| Formatação | `npx prettier --check .` | sem pendências | sem pendências |
| Lint | `npx eslint .` | 0 erros, 3 avisos preexistentes (`react-refresh` em `button.tsx`, `AnimalForm.tsx`, `AuthProvider.tsx`) | 0 erros, 3 avisos |
| Tipos | `npx tsc -b --noEmit` | sem erros | — |
| Build | `npm run build` | concluído; chunk único de 903 kB (aviso do Vite, ver B-10) | concluído |
| Unitários | `npx vitest run --project unit` | 13 arquivos, **55 testes** aprovados | 11 arquivos, 48 testes |
| Banco (pgTAP) | `npm run test:db` | 5 arquivos, **190 testes**, PASS | 4 arquivos, 125 testes |
| Integração | `npx vitest run --project integration` | 6 arquivos, **97 testes** aprovados | 5 arquivos, 80 testes |
| E2E (Chromium) | `npx playwright test` | **23 testes** aprovados | 19 testes |

**Testes novos da E5:**
- **`supabase/tests/database/05_portal.test.sql`** (65 testes):
  - permissões: `anon` só nas quatro projeções; funções de servidor só com `service_role`; tabelas privadas sem grants;
  - validações de configuração: contraste, fuso, URLs, dependências, chaves desconhecidas e versão;
  - auditoria sem PII;
  - fuso institucional aplicado a `institution_today()`;
  - projeções com seções desligadas e animais inelegíveis;
  - transparência agregada, limite de data e período padrão;
  - rate limit por origem e por instalação, com a origem guardada só como HMAC;
  - recepção: idempotência, conflito, expiração e janela contada da confirmação, independência de origem;
  - caminhos de fotos e revisão de emissão;
  - logotipo só com portal ativo.
- **`src/lib/institution.test.ts`** (4) e **`src/features/portal/intents.test.ts`** (3):
  - contraste com a mesma fórmula do banco;
  - troca de fuso (Tóquio × Fortaleza) e fuso inválido ignorado;
  - link de WhatsApp sem dados do visitante;
  - chave de intenção reutilizada para o mesmo conteúdo e não derivada dos dados pessoais.
- **`tests/integration/portal.test.ts`** (17), com tokens reais por papel e HTTP real às funções:
  - permissões de configuração por papel e tabelas privadas inacessíveis;
  - portal desligado também para integrante autenticado;
  - envio e validação do logotipo; público só com portal ativo, sem cache;
  - campos autorizados e filtros;
  - URLs de 300 s com `Expires` coerente, sem cache longo, e sem novas URLs após retirada;
  - formulário sem PII na resposta, idempotente e com conflito;
  - concorrência com a mesma chave, honeypot, validação e campos extras;
  - habilitação independente de formulário, vitrine e WhatsApp;
  - perda de elegibilidade;
  - rate limit que conta tentativas inválidas e ignora `X-Forwarded-For` forjado;
  - corrida da limpeza de chaves, com teste de mutação (§6.3);
  - transparência igual ao resumo interno, sem pendências nem estimativas.
- **`tests/e2e/portal.spec.ts`** (4):
  - portal desligado por padrão;
  - gestor configura identidade e seções, com erro de contraste;
  - visitante sem conta filtra, abre o perfil, confere o WhatsApp, envia interesse e vê a transparência;
  - a equipe recebe a solicitação, e o desligamento do portal retira as seções.

**Verificações manuais executadas:**
- **XFF forjado:** no stack local, com depuração temporária (já removida), um `X-Forwarded-For` forjado não criou balde novo.
- **Dados de demonstração** (`npm run demo:seed`, executado com sucesso), conferidos pela API anônima:
  - 4 animais na vitrine; Luna fica oculta pelo relato de óbito pendente;
  - transparência com entradas de R$ 1.420,50 e despesas de R$ 664,90 (estorno compensado, proposta pendente fora), resultado de R$ 755,60, 1 doação material;
  - 6 animais em acompanhamento e 1 adoção no período;
  - logotipo público servido com o portal ativo.

**Não executado:**
- outros navegadores e viewport móvel (A-05);
- ambiente Cloud ou proxy real (A-08);
- CI (A-08);
- teste com leitores de tela.

## 4. Limitações conhecidas

1. **URLs já emitidas continuam válidas até expirar** (no máximo 300 s), mesmo após despublicação, adoção ou desligamento do portal; nenhuma nova é emitida (C-11).
2. **Rate limit só no formulário.** A emissão de URLs e o logotipo público não têm rate limit próprio (B-19). As funções emitem apenas para fotos elegíveis, até 48 publicações por chamada.
3. **Origem do rate limit** depende da posição do proxy confiável em `X-Forwarded-For`. No stack local, isso foi verificado: o cabeçalho forjado pelo cliente não cria baldes novos. No Cloud ainda precisa ser conferido (A-08, C-12). Sem origem identificável, as tentativas compartilham um balde, e redes com NAT compartilham o limite.
4. **Intenção do formulário em memória:** recarregar a página descarta a chave, e reenviar após resposta perdida pode duplicar a solicitação (C-13, para decisão).
5. **Logotipos substituídos** permanecem no bucket privado, nunca servidos, até a limpeza de A-07.
6. **Aviso de privacidade** é texto fixo versionado (`2026-12-v1`), não editável pela instituição (B-20).
7. **Período da transparência.** O período padrão (início do ano até hoje) é calculado no servidor, no fuso institucional. Datas escolhidas pelo visitante têm o fim limitado a hoje.
8. **Responsividade e acessibilidade** das telas novas não foram verificadas em viewport móvel (A-05, E6).
9. **Identidade na PWA:** manifest, ícone e cache do service worker para a identidade institucional e as URLs assinadas ficam para a E6 (A-06).

## 5. Interpretações para validação do responsável

1. **Blocos da transparência:**
   - "Transparência financeira" libera o bloco financeiro, e "indicadores públicos" o de indicadores;
   - cada um é independente e depende do portal;
   - doações materiais aparecem só como contagem, sem valor estimado.
2. **Dependência das chaves.** Formulário e WhatsApp podem ficar gravados como ligados, mas só têm efeito com portal + vitrine; a tela explica a dependência.
3. **Contraste.** As duas cores precisam de contraste ≥ 4,5:1 com o branco, porque ambas recebem texto branco na interface.
4. **Aviso de privacidade** fixo e versionado; a versão aceita é gravada com o interesse.
5. **Logotipo:**
   - trocar o logotipo não altera a versão da configuração; é operação própria, auditada;
   - o anônimo só o vê com o portal ativo, mesmo com a seção institucional desligada (RN-17);
   - a equipe sempre o vê.
6. **Data final da transparência** limitada a hoje (fuso institucional), em vez de recusar períodos futuros. Sem datas, o servidor usa do início do ano institucional até hoje.
7. **Identificador público** do animal é o id da publicação, não o do cadastro interno.
8. **Número de WhatsApp** só sai no perfil do animal com a seção ligada; `portal_config` nunca o devolve.
9. **Entrada neutra:** com o portal desligado, `/` mostra só o acesso da equipe, e as demais rotas públicas, "Página não encontrada".
10. **Fuso padrão** `America/Fortaleza`, conforme a proposta de 03 RN-12, ajustável em Configurações.
11. **Regressão da E1 alterada de propósito.** O teste 9 de `01_identity_security.test.sql` dizia "anon não executa nenhuma RPC". Agora confere que `anon` executa **exatamente** as quatro projeções públicas.

## 6. Revisão independente (Codex, `adversarial-review`)

Três ciclos, no limite de CLAUDE.md. Cada pedido delimitou a etapa e os arquivos alterados. As saídas completas ficaram no diretório temporário da sessão e não são versionadas.

### 6.1 Ciclo 1: 5 apontamentos (4 corrigidos, 1 não aplicado e levado à decisão)

| # | Severidade | Apontamento | Análise e ação |
|---|---|---|---|
| 1 | Média | A foto podia ser retirada e republicada entre as duas consultas de `portal-photos`. A URL assinada no intervalo seria entregue. | **Pertinente, corrigido.** `portal_photo_paths` devolve `revision` (versões da publicação, do animal e da configuração). A função só entrega a URL se a segunda consulta trouxer o mesmo trio publicação/caminho/revisão. Teste pgTAP: a revisão muda com o estado do animal. |
| 2 | Média | A janela de 24 h contava do início da transação (`created_at = now()`), não do commit. Com espera por lock, a chave poderia expirar antes de 24 h após a confirmação (04 §4.1). | **Pertinente, corrigido.** No escopo público, `created_at` é regravado com `clock_timestamp()` no fim da recepção, e a limpeza só remove chaves com mais de 24 h + 5 min. Testes pgTAP: a janela começa na confirmação, e a chave no limite ainda deduplica. |
| 3 | Média | Recarregar a página perde a chave de um envio incerto do formulário público. | **Não aplicado; registrado como C-13 para decisão.** Persistir a intenção exigiria associar no navegador a chave ao conteúdo, que contém dados pessoais. Isso contraria a decisão do encerramento da E4 (C-10) e o cuidado com cache e sessões da PWA. A duplicata possível é visível à equipe e encerrável (RN-08). |
| 4 | Média | O painel podia inicializar datas antes de aplicar o fuso configurado. | **Pertinente, corrigido.** O fuso é aplicado dentro da consulta da identidade, e `AppLayout` só monta as telas depois dela. |
| 5 | Média | O teste de idempotência trocava só o `X-Forwarded-For`, que a própria suíte prova ser ignorado. Não comprovava independência da origem. | **Pertinente, corrigido em parte.** O stack local tem uma única origem efetiva, então duas origens reais não podem ser simuladas. A independência foi provada por estrutura no pgTAP: a recepção não tem parâmetro de rede e o escopo da chave é fixo. O teste HTTP deixou de afirmar o que não prova. A conferência com proxies reais fica em A-08. |

### 6.2 Ciclo 2: 3 apontamentos, todos pertinentes e corrigidos

| # | Severidade | Apontamento | Análise e ação |
|---|---|---|---|
| 1 | Alta | Corrida na limpeza. A recepção A conflita no `INSERT` da chave expirada; a recepção B a apaga e confirma antes da leitura de A. `idempotency_begin` então trata a chave como nova, e a solicitação fica sem chave. | **Corrigido sem alterar o helper da E3.** Cada recepção obtém um lock consultivo de transação da própria chave (`app_private.public_key_lock`). A limpeza só remove a própria chave ou chaves cujo lock consegue obter (`pg_try_advisory_xact_lock`). Teste de integração: uma segunda sessão segura o lock, a limpeza de outra recepção não apaga a chave, e a seguinte a remove. |
| 2 | Média | Uma falha ao revalidar a identidade (por exemplo, ao voltar o foco) substituía a tela pelo alerta e perdia formulários abertos. | **Corrigido.** Só a primeira carga bloqueia. Com identidade já carregada, as telas permanecem montadas. |
| 3 | Média | Na virada do ano, com o navegador em 1º de janeiro e a instituição ainda em 31 de dezembro, o período padrão da transparência ficava invertido (`invalid_period`). | **Corrigido.** Sem datas, `portal_transparency` calcula o padrão no fuso institucional. A página começa sem período e mostra o período efetivo devolvido. Teste pgTAP do padrão. |

### 6.3 Ciclo 3 (último): 1 apontamento, pertinente e corrigido sem nova revisão

| # | Severidade | Apontamento | Análise e ação |
|---|---|---|---|
| 1 | Média | O teste da corrida segurava o lock manualmente e chamava a recepção de outra chave. Ele passaria mesmo sem o `pg_advisory_xact_lock` da recepção. O `pg_sleep(3)` também tornava o resultado dependente do tempo. | **Corrigido.** O novo teste pausa uma recepção real (HTTP → `portal_interest_receive`) depois da reserva: outra sessão trava a linha do animal. O teste confere em `pg_locks` que a recepção pausada detém o lock da própria chave. Depois verifica que a limpeza de outra recepção pula uma chave expirada com lock ocupado. As sessões auxiliares são liberadas por `pg_cancel_backend`, em `finally`, sem depender de tempo. **Teste de mutação:** com o lock da recepção removido da migração, o teste falha (verificado no stack local); com o lock restaurado, passa. |

Esta correção altera só o teste (`tests/integration/portal.test.ts`), não o comportamento. Ela **não passou por nova revisão do Codex**, porque o limite de três ciclos foi atingido.

### 6.4 Divergências Claude × Codex

- **C-13**: chave de intenção do formulário público em memória. O Codex recomenda preservá-la após recarga. Não foi aplicado, por coerência com a decisão da E4 sobre dados pessoais no navegador. Fica para decisão (§7).
- **Ciclo 1, item 5**: o Codex pediu duas origens efetivas reais. No stack local isso não é reproduzível, e a prova ficou estrutural (pgTAP). A conferência com proxies reais fica em A-08.
- **Escopo da revisão**: o Codex fez revisão estática e declarou não ter executado testes. Os testes citados neste relatório foram executados pelo Claude.

## 7. Pendências para decisão do responsável

1. **C-13 (decisão):** manter em memória a chave de intenção do formulário público, aceitando a duplicidade possível após recarga, como em C-10, ou pedir outra solução.
2. **Correção do ciclo 3 sem nova revisão do Codex:** reescrita do teste de concorrência da limpeza (§6.3); só teste, comportamento inalterado.
3. **Interpretações da §5** (itens 1 a 11), em especial:
   - transparência e indicadores como blocos independentes;
   - contraste exigido nas duas cores;
   - aviso de privacidade fixo e versionado;
   - alteração intencional do teste 9 da E1.
4. **Itens novos do registro de continuidade, propostos na E5:**
   - B-19: rate limit da emissão de URLs e do logotipo;
   - B-20: aviso de privacidade editável;
   - C-11: URLs válidas até expirar;
   - C-12: origem do rate limit e NAT;
   - C-13.
5. **Pendências da E4 ainda na situação "Proposta (E4)"** (B-15, B-16, C-08, C-09): o encerramento da E4 preservou todas as pendências sem decidir cada uma; confirmar se passam a "Aceita".
6. **Encerramento da E5 e commit local**, após conferência, e eventual autorização da E6. Nada foi commitado; nenhuma etapa nova foi iniciada.

## 8. Seção didática: como a E5 funciona e por quê

**O que liga e desliga é o banco, não a tela.** A interface esconde menus, mas quem decide é o PostgreSQL.
- Toda projeção pública relê as chaves de habilitação a cada chamada e recusa com `portal_unavailable` quando a seção está desligada.
- Um visitante que chame a API diretamente, sem passar pelas páginas, recebe o mesmo "não".
- O teste de integração faz exatamente isso, inclusive com um integrante autenticado.

**Projeção é uma janela, não uma porta.** O visitante nunca lê tabelas. Ele executa quatro funções que montam uma resposta com campos escolhidos um a um a partir do "instantâneo" aprovado da publicação (RN-07). Observações internas, saúde, local, adotantes e doadores simplesmente não estão no `select`. Não dependem de um filtro que alguém possa esquecer.

**Fotos públicas sem bucket público.** O bucket de fotos continua privado. Para mostrar uma foto, a função `portal-photos`:
1. pergunta ao banco quais fotos estão elegíveis agora;
2. pede ao Storage uma URL assinada que vale 300 s;
3. pergunta de novo antes de responder.

Se algo mudou no meio, a URL não sai: o banco devolve uma "revisão" que muda com qualquer alteração da publicação, do animal ou da configuração. A página renova as URLs a cada 4 minutos. Quem guardou uma URL antiga perde o acesso em no máximo 5 minutos. Esse é o preço, documentado, de não ter revogação imediata.

**Proteções do formulário público, cada uma contra um problema:**
- **Rate limit persistente**, contra força bruta. Fica no banco, não na memória da função, e conta **antes** de ler o corpo. Assim, até tentativas malformadas gastam a cota. A origem vem do proxy confiável, não do que o cliente escreve, e é guardada como HMAC, nunca como IP.
- **Honeypot**, contra robôs simples. Um campo invisível que humanos deixam vazio. Preenchido, o robô recebe "sucesso" e nada é gravado, então ele não aprende que foi barrado.
- **Idempotência de 24 h**, contra cliques duplos e redes instáveis. O navegador gera uma chave aleatória por intenção. Reenviar o mesmo conteúdo com a mesma chave não duplica, e a janela conta a partir da confirmação. A chave não depende de IP: quem troca de Wi-Fi para 4G no meio do envio continua protegido.
- **Resposta sem PII.** A resposta é sempre `{"status":"received"}`. Ninguém consegue usar o formulário para descobrir se um e-mail já foi cadastrado.

**Fuso institucional: "hoje" é da instituição, não do navegador.** Datas de efeito ("não futuras") dependem de qual é o dia de hoje. Às 23h30 em Fortaleza já é o dia seguinte em Lisboa. Por isso o banco calcula "hoje" no fuso configurado, e o painel só abre as telas depois de saber esse fuso. Assim, o valor sugerido nos formulários coincide com a regra que o servidor vai aplicar.

**Personalização sem rebuild.** Nome, cores e logotipo ficam no banco, não no código. Trocar a identidade não exige nova versão do sistema. As cores viram variáveis CSS aplicadas na hora, e o contraste mínimo é conferido no servidor para não produzir uma interface ilegível.
