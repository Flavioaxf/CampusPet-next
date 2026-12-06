# Relatório da etapa E3 — Aprovações e adoções

Data: 04/12/2026. Responsável pela execução: Claude Code. Revisor independente: Codex (somente leitura).
Situação: **encerrada em 04/12/2026 por decisão do responsável**, que aprovou as interpretações da §5 (detalhes em `docs/revisoes/REVISAO-v0.3.md`, "Encerramento da E3"), manteve a participação dos voluntários na análise de interesses, aceitou as correções do ciclo 3 sem nova revisão do Codex, autorizou o commit local (sem push) e a E4. Os identificadores LT-xx citados aqui foram reclassificados em `docs/registro-continuidade.md`.

Restrições observadas:
- nenhum dado real (usuários, animais, interessados, adotantes, imagens e textos de teste são sintéticos, com domínios `exemplo.test`);
- nenhum acesso a ambiente remoto ou de produção; somente stack Supabase local;
- nenhuma alteração nos legados (`../CampusPet` em `249529d` e `../CampusPet-mobile` em `e2ec7bf`, sem alterações, conferidos ao final);
- nenhum commit ou push; E4 não iniciada;
- nenhuma dependência nova (`package.json` e `package-lock.json` inalterados).

Observação: os dados de demonstração criados para a avaliação manual da E2 (contas `@demo.campuspet.test` e animais Mel, Thor, Pipoca, Bigode, Coelho e Nina) **foram apagados** pelos `db reset` dos testes da E3. O script sintético que os recria continua fora do repositório e pode ser executado de novo sob pedido.

## 1. Funcionalidades implementadas (07 §4, E3)

### Banco: migração `supabase/migrations/20261204000400_approvals_adoptions.sql`

Tabelas novas no schema privado `app_private`, com RLS, sem grants para papéis da API e sem DELETE:

- **`approvals`:** central de pendências genérica (RF-12).
  - Tipos `death`, `adoption` e `publication`; a E4 amplia a lista com operações financeiras.
  - Guarda o payload validado, as versões esperadas, autor, decisor e motivo.
  - Chave de idempotência (`request_key`) e impressão digital HMAC do payload, com `unique(submitted_by, request_key)`.
  - Índice único parcial impede duas pendências do mesmo tipo para o mesmo animal.
  - A proposta é imutável enquanto pendente; a decisão é terminal (trigger).
- **`adoptions`:**
  - uma única adoção ativa por animal (índice único parcial);
  - `created_by` registra o autor original e `confirmed_by` o gestor confirmador;
  - origem (`request_id`, `source_approval_id`);
  - nenhuma alteração ordinária, porque retorno e correção foram adiados (§5).
- **`adoption_requests`:** solicitações de interesse.
  - Contato mínimo, versão do aviso de finalidade e estados de RN-08.
  - Motivo obrigatório para recusa e encerramento.
- **`animal_publications` e `publication_photos`:** snapshot público aprovado, separado do cadastro interno (RN-07).
- **`idempotency_keys`:** chaves duráveis dos comandos diretos do gestor, sem PII bruta.
- **`installation_secrets`:** segredo HMAC gerado no banco de cada instalação. Só a função de impressão digital o lê.
- **`animal_history`:** novos eventos `suspended`, `suspension_lifted`, `deceased`, `adopted`, `availability_changed`, `published` e `unpublished`. A remoção de suspensão exige motivo.

Regras centrais:

- **Pendências incompatíveis (RN-13/RN-14, 04 §4.1):**
  - óbito exclui qualquer outra pendência;
  - adoção exclui adoção e óbito;
  - publicação exclui publicação e óbito.
  - A verificação ocorre sob o lock do animal, tanto na submissão quanto nos comandos diretos do gestor. A submissão conflitante é recusada (`pending_conflict`) e nenhuma pendência é apagada.
- **Mesma função de efetivação:**
  - `apply_death`, `apply_adoption` e `apply_publication` servem ao comando direto do gestor e à aprovação de proposta (05 §5);
  - as precondições e versões são revalidadas sob lock;
  - uma proposta obsoleta não é efetivada: retorna `approval_stale` e continua pendente.
- **Óbito (RN-06):**
  - a submissão do voluntário não altera a situação oficial;
  - ativa a suspensão preventiva auditada, despublica e bloqueia novos interesses;
  - rejeição ou cancelamento mantêm a suspensão;
  - só o gestor a remove (`animal_lift_suspension`), com motivo, sem pendência de óbito, com o animal em acompanhamento, não arquivado e sem condição grave. A remoção não republica.
  - A confirmação encerra as solicitações abertas.
- **Adoção (RN-09):**
  - efetivação por solicitação aprovada (com conferência da versão) ou de origem externa ao portal;
  - encerra a solicitação vinculada e as demais com o mesmo motivo;
  - despublica o animal;
  - a auditoria não contém dados do adotante.
- **Publicação (RN-07):**
  - o snapshot exige nome público, descrição e ao menos uma foto do próprio animal para publicar;
  - publicar exige elegibilidade atual;
  - o trigger `animals_unpublish_ineligible` despublica na origem quando o animal deixa de ser exponível, inclusive por DML administrativo, e nunca republica;
  - o token de concorrência é a versão do animal.
- **Solicitações (RN-08):**
  - transições conforme a tabela de RN-08;
  - reabertura e correção de aprovada só pelo gestor, com motivo;
  - versão conferida;
  - novos interesses exigem animal publicado e elegível.
- **Arquivamento:** `animal_set_archived` foi substituída.
  - O arquivamento é bloqueado com adoção ativa (`active_adoption`).
  - Arquivar encerra as solicitações abertas com motivo.
- **Funções internas para a E5, sem grant:**
  - `app_private.public_showcase()`: projeção pública, só campos autorizados;
  - `app_private.adoption_request_receive(...)`: recepção de interesse.

RPCs públicas (EXECUTE apenas para `authenticated`; autorização atual pelo perfil ativo):
- `approval_submit`, `approval_decide`, `approval_cancel`, `approval_list`, `approval_get`;
- `animal_confirm_death`, `adoption_confirm`, `publication_set`, `animal_lift_suspension`, `animal_set_archived`;
- `publication_get`;
- `adoption_request_transition`, `adoption_request_list`;
- `adoption_list`.

Restrições de papel:
- O voluntário só submete propostas e consulta as próprias.
- O gestor não submete propostas para si; executa diretamente.
- O gestor não decide proposta própria (não existe proposta de gestor).

### Edge Functions

- `_shared/origins.ts`: allowlist CORS padronizada como `APP_ALLOWED_ORIGINS`, usada por `team-admin` e `animal-photos`.
  - `TEAM_ADMIN_ALLOWED_ORIGINS` continua aceita só como alternativa de compatibilidade.
  - Sem nenhuma das duas, valem as origens locais.
  - `docs/08` foi atualizado.
- Nenhuma função nova. O Storage continua sem política para clientes. URLs assinadas de 300 s **não** foram implementadas: são da E5 (portal).

### Frontend

- `/app/pendencias` (gestor e voluntário): central com filtros por situação e tipo, e detalhe da proposta comparado à situação vigente.
  - A publicação mostra as fotos exatas da proposta e da publicação vigente.
  - Gestor: aprovar e rejeitar com motivo. Autor ou gestor: cancelar com motivo.
- `/app/adocoes`: solicitações de interesse (transições por papel, motivo quando exigido) e adoções efetivadas.
  - O voluntário não recebe dados do adotante nem a origem da adoção.
- Novas abas no detalhe do animal:
  - **Publicação:** situação de exposição, snapshot aprovado e formulário com seleção de fotos. O gestor salva; o voluntário envia para aprovação.
  - **Situação e adoção:** registrar/propor adoção (origem escolhida explicitamente) e registrar/comunicar óbito (data ou "desconhecida", causa, observações). Inclui a remoção da suspensão pelo gestor e as listas de solicitações e adoções do animal.
- Indicador "Exposição suspensa" no cabeçalho do animal; rótulos dos novos eventos do histórico.
- Menu: "Adoções" e "Pendências".
- Idempotência no cliente (`useIntentKey`):
  - uma chave `crypto.randomUUID()` por intenção, mantida enquanto o conteúdo enviado não muda;
  - por isso o reenvio após falha de rede não duplica a operação;
  - a chave é descartada após o sucesso.
- Versão observada:
  - a publicação envia a `animal_version` lida ao abrir o formulário;
  - a adoção vinculada envia a versão da solicitação fixada no momento da escolha.
- Mensagens de erro novas em `src/lib/errors.ts`.

### Documentação

- `docs/08`: §2.2 atualizada (`APP_ALLOWED_ORIGINS`) e nova §2.3 (migração, segredo HMAC por instalação, helper de SQL local dos testes, regeneração de tipos).
- `docs/registro-continuidade.md`: limitações novas.
- Este relatório.

## 2. Arquivos

Novos:
- `supabase/migrations/20261204000400_approvals_adoptions.sql`
- `supabase/tests/database/03_approvals_adoptions.test.sql`
- `supabase/functions/_shared/origins.ts`
- `src/features/approvals/api.ts`, `labels.ts`, `ApprovalsPage.tsx`, `AdoptionsPage.tsx`
- `src/features/animals/PublicationTab.tsx`, `SituationTab.tsx`
- `tests/integration/approvals.test.ts`
- `tests/e2e/approvals.spec.ts`
- `tests/unit/origins.test.ts`
- `tests/support/local-sql.ts`
- `docs/12-relatorio-etapa-E3.md`

Alterados:
- `src/app/router.tsx`, `src/components/layout/AppLayout.tsx`
- `src/features/animals/AnimalDetailPage.tsx`, `PhotosTab.tsx` (exporta `PrivatePhoto`), `labels.ts`
- `src/lib/errors.ts`
- `src/types/database.ts` (regenerado)
- `supabase/functions/team-admin/index.ts`, `supabase/functions/animal-photos/index.ts`
- `docs/08-guia-instalacao.md`, `docs/registro-continuidade.md`

## 3. Testes executados (resultado final, stack local, 04/12/2026)

| Suíte | Comando | Resultado | Antes da E3 |
|---|---|---|---|
| Formatação | `npm run format:check` | OK | OK |
| Tipos | `npm run typecheck` | OK | OK |
| Lint | `npm run lint` | 0 erros, 3 avisos preexistentes (fast refresh) | idem |
| Unitários | `npm test` | **30/30** | 27 |
| pgTAP | `npm run test:db` | **95/95** (3 arquivos) | 69 |
| Integração | `npx vitest run --project integration` | **60/60** (4 arquivos) | 40 |
| E2E (Chromium) | `npx playwright test` | **17/17** | 14 |
| Build | `npm run build` | OK; aviso de chunk > 500 kB (LT-07) | idem |

O que os novos testes cobrem:

- **pgTAP (26):**
  - RLS e ausência de DML para os papéis da API nas 7 tabelas;
  - segredo HMAC ilegível, inclusive pelo dono das RPCs;
  - funções internas sem grant;
  - nenhuma RPC executável por PUBLIC ou anon;
  - vitrine interna só com campos autorizados;
  - despublicação por condição grave e por suspensão, mesmo em DML administrativo, sem republicação automática;
  - recepção de interesse bloqueada para arquivado e auditada sem contato;
  - barreira de pendência única, imutabilidade da proposta e da decisão, ausência de DELETE;
  - adoção ativa única e sem alteração ordinária;
  - motivo obrigatório na remoção de suspensão.
- **Integração (20, com token real de cada papel):**
  - superfície por papel;
  - óbito proposto, rejeitado e cancelado com a suspensão mantida;
  - remoção da suspensão recusada com condição grave;
  - óbito aprovado e direto, com idempotência e data futura recusada;
  - pendências incompatíveis, inclusive em comandos diretos;
  - **submissões concorrentes de óbito e adoção** (exatamente uma registrada);
  - reenvio idempotente e chave reutilizada com outro conteúdo;
  - versão observada (publicação, solicitação e arquivamento/restauração);
  - replay após arquivamento;
  - snapshot independente do cadastro, validações de publicação, proposta de publicação e proposta obsoleta;
  - transições de solicitação;
  - adoção direta por solicitação aprovada, com encerramento das demais, despublicação e bloqueio de arquivamento;
  - versão de solicitação alterada;
  - autoria preservada (autor voluntário e gestor confirmador);
  - **confirmações e decisões concorrentes** com um único efeito;
  - visibilidade restrita do voluntário (próprias pendências; sem adotante, vínculo ou origem; payload sem PII após a decisão);
  - auditoria sem PII de interessados e adotantes.
- **E2E (3):**
  - o voluntário comunica óbito e propõe adoção sem efetivar;
  - o gestor rejeita o óbito, a suspensão permanece, ele a remove e aprova a adoção, que aparece com autor e gestor;
  - o gestor publica o snapshot com foto selecionada.
- **Unitários (3):** precedência e compatibilidade de `APP_ALLOWED_ORIGINS`.

### 3.1 Execução final

Depois da última correção (ciclo 3), foram executados:
- `format:check`, `typecheck`, `lint`, `npm test` e `build`;
- `test:db`, a integração completa e o E2E completo.

Todos passaram. Também foram conferidos:
- ausência de chaves (`sb_secret_`, JWT) e de CRLF nos arquivos alterados;
- legados inalterados.

## 4. Limitações conhecidas

- **Endpoint público de interesse e projeção pública ficam para a E5:** honeypot, rate limit persistente, idempotência pública de 24 h, flags de portal/vitrine e URLs assinadas de 300 s. Nesta etapa, as funções internas são testadas pelo banco local (`tests/support/local-sql.ts`).
- **Retificação de óbito e retorno/correção de adoção não foram implementados** (§5, item 1). Nenhuma operação incompleta é oferecida: a tabela de adoções recusa alterações.
- **Inferência residual por voluntários:** o voluntário participa da análise de interesses (RN-08), por isso vê nome e contato dos interessados. Mesmo sem o vínculo e sem a origem, quem acompanhou uma única solicitação aprovada pode deduzir o adotante por contexto. Evitar isso exigiria restringir a análise de interesses ao gestor, o que é decisão de produto (§7).
- **Token de concorrência da publicação** é a versão do animal: qualquer edição do cadastro torna obsoletas as propostas de publicação pendentes, que retornam `approval_stale` e precisam ser reenviadas. A escolha é conservadora (RN-14).
- **Volta automática de página** (`useClampPage`) nas listas paginadas da E3 não tem teste automatizado; foi verificada só por tipagem e análise.
- **Pendência em animal arquivado:** arquivar não cancela pendências abertas. A decisão posterior falha com `approval_stale` (a proposta continua pendente até rejeição ou cancelamento com motivo).
- Os novos fluxos foram testados só no Chromium desktop; o layout móvel e a acessibilidade das telas novas não foram verificados manualmente (LT-12).

## 5. Decisões pendentes e interpretações para validação do responsável

1. **Adiamento das exceções de RN-06/RN-09:** retificação de óbito pelo gestor e retorno/correção de adoção. Previstas na documentação e adiáveis com decisão registrada (CLAUDE.md). Proposta: implementar na E7, ou após o marco, com transição auditada que preserve o registro original. Nada foi implementado parcialmente.
2. **Escopo dividido com a E5:**
   - o endpoint público de interesse e a vitrine pública ficam na E5;
   - a E3 entrega as regras internas (elegibilidade, bloqueio de novos interesses, despublicação) e as funções internas que a E5 vai envolver.
3. **Versões esperadas:**
   - adoção vinculada: versão da solicitação;
   - publicação: versão do animal (ver §4);
   - óbito: sem versão; a situação do animal é revalidada na decisão.
   - A versão observada pelo autor é conferida na submissão e de novo na decisão.
4. **Gestor não submete propostas;** executa diretamente, pela mesma função de efetivação. Não existe autoaprovação.
5. **Matriz de incompatibilidade:**
   - óbito × qualquer;
   - adoção × adoção/óbito;
   - publicação × publicação/óbito.
   - Uma adoção pendente não impede uma proposta de publicação: a adoção efetivada despublica.
6. **Arquivamento encerra as solicitações abertas** com motivo "Registro arquivado". Ele mantém as pendências (§4).
7. **Remoção de suspensão:**
   - exige animal em acompanhamento, não arquivado, sem condição grave e sem óbito pendente;
   - **não** exige disponibilidade, porque é uma autorização separada e a remoção não republica.
8. **Visibilidade do voluntário:**
   - vê os contatos dos interessados, para a análise (RN-08);
   - não vê nome, contato, vínculo ou origem da adoção;
   - nas próprias propostas, vê os dados do adotante só enquanto a proposta está pendente.
9. **`APP_ALLOWED_ORIGINS`:** padronizada, com compatibilidade para `TEAM_ADMIN_ALLOWED_ORIGINS`. Proposta: remover o nome antigo na E7.
10. **Fuso institucional** provisório `America/Sao_Paulo` (LT-11), usado nas datas de óbito e adoção e no histórico.

## 6. Revisão independente (Codex, `adversarial-review`, três ciclos)

### 6.1 Ciclo 1: 5 apontamentos, todos pertinentes e corrigidos

| Gravidade | Apontamento | Correção |
|---|---|---|
| alta | A adoção vinculada podia ser enviada como externa, ou com versão nova e dados antigos, porque o vínculo era resolvido de novo na lista em cache. | Origem escolhida explicitamente; solicitação fixada (id e versão) na escolha; versão enviada também na submissão do voluntário. |
| alta | Uma proposta de publicação podia sobrescrever uma edição feita enquanto o formulário estava aberto, porque a versão era lida no envio. | `approval_submit` ganhou `p_expected_version` (obrigatória para publicação e adoção vinculada; incluída no HMAC; conferida sob lock). |
| média | A central só mostrava a quantidade de fotos. | Exibição das fotos exatas da proposta e da publicação vigente. |
| média | O replay de uma submissão falhava após o arquivamento do animal. | A chave é consultada antes do lock. |
| média | A suspensão podia ser removida com condição grave (RN-06: "elegibilidade atual"). | Condição grave recusada. |

### 6.2 Ciclo 2: 4 apontamentos, todos pertinentes e corrigidos

| Gravidade | Apontamento | Correção |
|---|---|---|
| alta | O voluntário identificava o adotante pelo `request_id` da adoção e pelo motivo específico "Adoção efetivada". | `request_id` nulo para o voluntário; mesmo motivo e mesmo comando para todas as solicitações encerradas. |
| alta | `approval_get` devolvia os dados do adotante ao autor voluntário após a efetivação. | Nome e contato removidos para quem não é gestor depois da decisão. |
| média | A versão do snapshot não detectava disponibilidade forçada por arquivamento e restauração. | O token passou a ser a versão do animal; `apply_publication` sempre toca a linha do animal. |
| média | No replay concorrente, o lock podia recusar o arquivado antes da segunda consulta. | Lock aceitando arquivado, segunda conferência da chave e só então a restrição para novas submissões. |

### 6.3 Ciclo 3 (último): 2 apontamentos, corrigidos **sem revisão do Codex**

| Gravidade | Apontamento | Correção (não revisada) |
|---|---|---|
| alta | O indicador `from_request` ainda permitia correlacionar a adoção à única solicitação aprovada. | `from_request` nulo para o voluntário; a interface omite a origem. Teste de integração ajustado. |
| média | Encerrar o último item de uma página posterior deixava a lista vazia, sem navegação. | `useClampPage` volta para a página anterior nas três listas da E3. Sem teste automatizado (§4). |

Depois dessas correções a suíte completa foi reexecutada (§3.1). Pela regra de três ciclos, essas correções **não voltaram ao Codex**. O encerramento da etapa depende da decisão do responsável.

### 6.4 Divergências Claude × Codex

Nenhuma. Todos os 11 apontamentos foram considerados pertinentes e corrigidos. Nenhum foi descartado.

O Codex não executou testes: a revisão dele foi estática, por definição do fluxo. A inferência residual descrita em §4 não foi apontada como pendente após o ciclo 3, mas fica registrada para decisão.

## 7. Pendências para decisão do responsável

1. Aprovar ou ajustar as interpretações da §5, em especial o adiamento das exceções de RN-06/RN-09 (item 1) e o escopo dividido com a E5 (item 2).
2. Aceitar as duas correções do ciclo 3 sem nova revisão do Codex (§6.3).
3. Decidir se a análise de interesses continua aberta aos voluntários, com a inferência residual da §4, ou se fica restrita ao gestor. A segunda opção muda a regra de produto e não foi aplicada.
4. Autorizar, se for o caso, o commit local da E3 (sem push) e o início da E4.

## 8. Seção didática: como a E3 funciona e por quê

**O que a etapa entrega.** Até a E2, quem tinha permissão alterava o registro do animal diretamente. Na E3 surgem operações com consequências sérias e às vezes irreversíveis:
- declarar um óbito;
- efetivar uma adoção;
- publicar um animal para o público.

Nelas, o voluntário **propõe** e o gestor **decide**. A "central de pendências" é a fila dessas propostas. As solicitações de interesse registram quem quer adotar; a adoção efetivada registra quem adotou.

**Conceitos de programação usados:**

- **Transação e atomicidade.** Cada operação crítica roda numa única função do banco (RPC). Ou tudo acontece (adoção criada, animal marcado como adotado, solicitações encerradas, histórico e auditoria gravados) ou nada acontece. Não existe estado "pela metade".
- **Lock pessimista (`SELECT … FOR UPDATE`).** Antes de decidir, a função bloqueia a linha do animal. Duas pessoas agindo ao mesmo tempo sobre o mesmo animal entram numa fila: a segunda só lê o animal depois que a primeira terminou. É por isso que, nos testes, duas adoções simultâneas produzem exatamente uma. A **ordem fixa dos locks** (animal → publicação → solicitação → adoção → pendência) evita impasses (*deadlocks*).
- **Controle otimista de versão.** Cada registro tem um número de versão que o banco incrementa a cada mudança. Quem preenche um formulário envia a versão que viu. Se outra pessoa alterou o registro nesse intervalo, as versões não batem e a operação é recusada (`version_conflict`, `approval_stale`). Assim, um dado antigo nunca sobrescreve um novo em silêncio.
- **Idempotência.** Uma rede instável pode fazer o mesmo pedido chegar duas vezes. O cliente gera uma chave única por intenção e o banco guarda essa chave com uma impressão digital (HMAC) do conteúdo. A mesma chave com o mesmo conteúdo devolve o resultado já gravado; a mesma chave com outro conteúdo é recusada. O HMAC usa um segredo gerado em cada instalação, para que dados pessoais do payload não fiquem expostos por um simples hash.
- **Invariantes no banco (triggers, CHECK, índices únicos parciais).** Algumas regras valem "sempre", mesmo que alguém altere o banco por fora da aplicação:
  - um animal tem no máximo uma adoção ativa;
  - não há duas pendências do mesmo tipo para o mesmo animal;
  - um animal que deixa de ser elegível é despublicado.
  
  O banco garante essas regras, não só a interface.
- **Menor privilégio e defesa em profundidade.** As tabelas ficam num schema privado, sem acesso direto do navegador. Só funções específicas, que validam papel, conta ativa e dados, podem alterá-las. A interface esconde botões por conveniência, mas quem decide é o backend; os testes chamam as funções diretamente com o token de cada papel para provar isso.
- **Minimização de dados pessoais.** Cada consulta devolve só o necessário a cada papel:
  - o voluntário não recebe nome e contato do adotante, nem pistas que permitam deduzi-los;
  - a auditoria registra *quem fez o quê* sem copiar dados pessoais.

**Por que estas decisões:**

- **Mesma função para comando direto e aprovação:** o gestor que adota diretamente e a proposta aprovada de um voluntário passam exatamente pelas mesmas regras. Isso evita uma "porta dos fundos" com validação diferente.
- **Suspensão preventiva no óbito:** enquanto se confirma a notícia, o animal sai do ar. A suspensão só é removida por decisão explícita do gestor, que confere a elegibilidade antes. Isso evita expor ao público um animal que talvez tenha morrido.
- **Snapshot de publicação:** o texto público é uma cópia aprovada, separada das anotações internas. Editar dados internos não vaza nada para o público sem nova aprovação.
- **Central genérica:** o campo `operation_type` e as funções de efetivação por tipo permitem que a E4 (doações e despesas) use a mesma central, com novos tipos e as mesmas garantias.
