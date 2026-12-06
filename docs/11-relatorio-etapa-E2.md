# Relatório da etapa E2 — Domínio animal e saúde

Data: 04/12/2026. Responsável pela execução: Claude Code. Revisor independente: Codex (somente leitura).
Situação: **encerrada em 04/12/2026 por decisão do responsável**, que aprovou as decisões da §5 (detalhes em `docs/revisoes/REVISAO-v0.3.md`, "Encerramento da E2"), aceitou as correções do ciclo 3 sem nova revisão do Codex, autorizou o commit local (sem push) e a E3.

Restrições observadas:
- nenhum dado real (todos os usuários, animais, imagens e textos de teste são sintéticos);
- nenhum acesso a ambiente remoto ou de produção; somente stack Supabase local;
- nenhuma alteração nos legados (`../CampusPet` em `249529d` e `../CampusPet-mobile` em `e2ec7bf`, sem alterações, conferidos ao final);
- nenhum commit ou push da E2; E3 não iniciada;
- nenhuma dependência nova (o `package.json` e o `package-lock.json` não mudaram).

## 1. Funcionalidades implementadas (07 §4, E2)

### Banco: migração `supabase/migrations/20261204000300_animals_health.sql`

Tabelas no schema privado `app_private`, com RLS, sem grants para papéis da API e sem DELETE:

- `animals`:
  - cadastro mínimo: nome ou identificação provisória e espécie (`dog`, `cat`, `other`, `unknown`); demais campos opcionais, sem valores fictícios;
  - dimensões de estado separadas: situação (`in_care`, `adopted`, `deceased`), modalidade de acolhimento, condição de saúde, disponibilidade e suspensão de publicação;
  - arquivamento (`archived_at`, `archived_by`), autoria (`created_by`, `updated_by`) e `version`;
  - invariante de disponibilidade em trigger e CHECK: adotado, falecido ou arquivado nunca fica disponível, inclusive em DML administrativo;
  - campos de autoria imutáveis; versão incrementada pelo banco.
- `animal_history` (append-only): criação, mudança de modalidade, mudança de condição de saúde, arquivamento e restauração; motivo obrigatório para arquivar e restaurar.
- `health_events` (append-only): vacinação, vermifugação, pesagem, castração, consulta e tratamento.
  - Detalhes por tipo validados no servidor (04 §3.1). Chaves desconhecidas são recusadas.
  - Correção cria uma nova versão encadeada (`root_id`, `supersedes_id`) com motivo obrigatório; o original é preservado.
  - Um índice único parcial impede bifurcação. O lock do animal serializa as correções.
- `animal_photos` (append-only): caminho aleatório `<animal_id>/<uuid>.(jpg|png)`, tamanho e dimensões verificados contra o objeto armazenado.

RPCs tipadas em `public`, `SECURITY DEFINER`, `search_path=''`, com `EXECUTE` só para `authenticated`. Todas chamam `require_actor`, que verifica perfil ativo, papel e corte de sessão (`sessions_valid_after`).

| RPC | Papéis | Observações |
|---|---|---|
| `animal_create` | gestor, voluntário | auditada; histórico `created` |
| `animal_update` | gestor, voluntário | versão esperada; reenvio idêntico sem efeito; mudanças de situação vão ao histórico; não altera estado final, disponibilidade nem publicação |
| `animal_set_archived` | gestor | motivo obrigatório; arquivado fica somente leitura |
| `animal_list`, `animal_get`, `animal_history_list` | gestor, voluntário | busca escapada, filtros, paginação |
| `health_event_create`, `health_event_revise`, `health_event_list` | gestor, voluntário | voluntário corrige só cadeias que ele iniciou; gestor corrige qualquer uma |
| `animal_photo_check`, `animal_photo_register`, `animal_photo_list`, `animal_photo_access` | gestor, voluntário | usadas pela Edge Function com o JWT do chamador |
| `audit_list` | gestor | período, autor, tipo e id de entidade; limite 1–200 |

A auditoria registra nomes de campos, transições e referências. Não copia observações, localização nem as justificativas livres, que ficam no registro de domínio append-only (§5, item 9).

### Storage e Edge Function `animal-photos`

- Bucket privado `animal-photos` (5 MB, JPEG/PNG), **sem nenhuma política em `storage.objects` para clientes**. Sem política não há download direto, escrita nem emissão de URL assinada.
- **POST** (envio):
  1. autorização atual via RPC;
  2. validação dos bytes no servidor (`supabase/functions/_shared/image.ts`);
  3. gravação com a chave de servidor;
  4. registro via RPC com o JWT do chamador.
- **Validação do arquivo**: tipo real pela assinatura, limites de tamanho e dimensões, e o contêiner inteiro percorrido até o terminador.
  - PNG: lista de permissão de chunks.
  - JPEG: só APP0 JFIF sem miniatura e APP14 Adobe; recusa APP1 (EXIF/XMP/GPS), APP2 (ICC), APP13, COM e qualquer byte após EOI/IEND.
- **Compensação**: se o registro falhar com uma recusa conhecida do banco, o objeto é removido. Em resultado ambíguo, o objeto fica para a limpeza de órfãos (`_shared/compensation.ts`). Órfãos nunca são servidos.
- **GET `?photo_id=`** (leitura): proxy que revalida conta e sessão a cada requisição e responde com `Cache-Control: no-store, private` e `nosniff`. O cliente informa o id da foto, nunca o caminho.
- **Revogação**: conta desativada com JWT ainda válido perde o acesso imediatamente, e a sessão anterior à reativação continua negada.
- **No navegador**: a imagem é redimensionada (até 1600 px), reexportada em JPEG e tem os segmentos APPn/COM do cabeçalho removidos. Isso inclui o perfil ICC sRGB que o próprio Chromium insere. A foto é exibida por object URL temporária, revogada ao desmontar o componente.
- URLs assinadas de 300 s para fotos públicas elegíveis **não** foram implementadas: pertencem à etapa do portal.

### Frontend

- `/app/animais`: lista com busca, filtros (espécie, situação, ativos/arquivados/todos) e paginação.
- `/app/animais/novo`: cadastro mínimo.
- `/app/animais/:id`, com abas:
  - **Dados**: edição versionada. O rascunho e a versão são capturados ao abrir a edição, de modo que uma alteração concorrente gera conflito em vez de ser sobrescrita.
  - **Saúde**: formulário condicional por tipo; correção com motivo; versões anteriores visíveis.
  - **Fotos**.
  - **Histórico**.
- Gestor arquiva ou restaura com motivo. Ação e versão são capturadas ao abrir o diálogo.
- Saúde, situação e disponibilidade aparecem em indicadores separados (06 §4).
- `/app/auditoria` (somente gestor): filtros por período, autor e tipo de registro; paginação.
- Navegação: itens Animais e Auditoria (este só para o gestor). As permissões reais continuam no backend.

### Documentação

- `docs/08` §2.2: comandos e cuidados verificados em E2 (reinício do stack após nova função; bucket sem políticas; deploy de `animal-photos` no piloto).
- O checklist obrigatório da E7 para habilitar o *Custom Access Token Hook* foi mantido em 08 §3 item 4.

## 2. Arquivos

**Novos**
- `supabase/migrations/20261204000300_animals_health.sql`
- `supabase/functions/animal-photos/index.ts`
- `supabase/functions/_shared/image.ts`
- `supabase/functions/_shared/compensation.ts`
- `supabase/tests/database/02_animals_health.test.sql`
- `src/features/animals/*`
- `src/features/audit/*`
- `src/lib/image-resize.ts`
- `src/lib/image-resize.test.ts`
- `tests/integration/animals.test.ts`
- `tests/e2e/animals.spec.ts`
- `tests/unit/image-validation.test.ts`
- `tests/support/images.ts`
- este relatório

**Alterados**
- `src/app/router.tsx`, `src/components/layout/AppLayout.tsx`
- `src/components/ui/form.tsx`: `Textarea`; `Input` aceita `ref`.
- `src/lib/errors.ts`
- `src/types/database.ts`: regenerado.
- `vite.config.ts`: inclui `tests/unit` no projeto unitário.
- `docs/08-guia-instalacao.md`
- Testes da E1, só para robustez (sem mudança de comportamento):
  - `tests/e2e/identity.spec.ts`: localizador restrito à linha do convidado; espera da página de recuperação antes de preencher, o que corrige uma intermitência pré-existente;
  - `tests/integration/identity.test.ts`: reativa o gestor principal após o teste de concorrência.

## 3. Testes executados (resultado final, stack local, 04/12/2026)

| Suíte | Comando | Resultado |
|---|---|---|
| Formatação | `npm run format:check` | OK |
| Tipos | `npm run typecheck` | 0 erros |
| Lint | `npm run lint` | 0 erros; 3 avisos `react-refresh/only-export-components`: 2 pré-existentes da E1 (`button.tsx`, `AuthProvider.tsx`) e 1 da E2 (`AnimalForm.tsx` exporta `EMPTY_ANIMAL`; só afeta o recarregamento a quente em desenvolvimento) |
| Unitários | `npm test` | **27/27** (19 E1 + 8 E2) |
| Banco (pgTAP) | `npm run test:db` | **69/69** (45 E1 + 24 E2) |
| Integração | `npm run test:integration` | **40/40** (21 E1 + 19 E2) |
| E2E (Chromium) | `npm run test:e2e` | **14/14** (8 E1 + 6 E2) |
| Build | `npm run build` | OK; aviso de chunk acima de 500 kB (§4) |
| Bundle | busca por chaves administrativas em `dist/` | só o código da biblioteca que reconhece prefixos; nenhuma chave |

A última alteração de código foi uma anotação de tipo de retorno em `stripJpegHeaderMetadata`, sem efeito em execução. Depois dela foram repetidos os tipos, os testes unitários, pgTAP, integração e build. A E2E completa (14/14) foi repetida ao final (§3.1).

Cobertura de E2 pelos testes:
- **Acesso direto e superfície**:
  - anônimo sem RPCs nem tabelas;
  - DML direto negado;
  - RLS e grants;
  - bucket sem políticas;
  - `animal_photo_access` sem `anon`/`PUBLIC`.
- **Estados**:
  - invariante de disponibilidade em INSERT e UPDATE administrativos;
  - edição genérica não altera estado final, disponibilidade nem publicação;
  - arquivado somente leitura, com restauração.
- **Saúde**:
  - seis tipos;
  - validações por tipo;
  - correção com motivo e original preservado;
  - voluntário limitado à própria cadeia;
  - recusa de bifurcação;
  - correções concorrentes com exatamente um vencedor;
  - próxima dose futura (E2E).
- **Concorrência na interface**: as E2E provocam a atualização real da consulta e confirmam que a versão nova chegou antes de verificar o conflito. A eficácia do teste de edição foi conferida reintroduzindo temporariamente o defeito: o teste falhou e voltou a passar com a correção.
- **Fotos**:
  - envio e leitura pelo proxy com `no-store`;
  - download direto e `createSignedUrl(s)` negados a integrante ativo;
  - arquivo inválido, EXIF e mais de 5 MB recusados;
  - 401 sem token, 403 com chave publicável e 404 para animal ou foto inexistente;
  - órfão inacessível;
  - JWT válido de conta desativada negado;
  - sessão anterior à reativação negada e sessão nova liberada;
  - validação do contêiner e decisão de compensação (unitários).
- **Auditoria**:
  - filtros;
  - voluntário negado;
  - observações, localização e justificativas sintéticas com "contato fictício" ausentes da auditoria;
  - presentes no histórico.

### 3.1 Execução final

Após a anotação de tipo foram repetidos: `npm run typecheck`, `npm test` (27/27), `npm run test:db` (69/69), `npm run test:integration` (40/40), `npm run build`, `npm run format:check` e, por último, `npm run test:e2e` (14/14). Ao final também foram conferidos os legados (sem alterações) e a ausência de chaves nos arquivos alterados.

## 4. Limitações conhecidas

- **Validação de imagem estrutural**: não decodifica os pixels; percorre o contêiner e recusa metadados (§5, item 1).
- **Limpeza de órfãos não automatizada**: rotina prevista em 08 §5, para etapa posterior. Órfãos nunca são servidos.
- **Bundle único de ~790 kB**: divisão de código não aplicada; avaliar na E7, junto com a PWA.
- **Layout móvel das novas telas**: não coberto por E2E nem por verificação manual de acessibilidade; a cobertura E2E móvel continua sendo a da E1.
- **Nome da variável CORS**: `animal-photos` reutiliza `TEAM_ADMIN_ALLOWED_ORIGINS`; o nome ficou específico da E1.
- **Nada foi testado em Supabase Cloud**.

## 5. Decisões pendentes e interpretações para validação do responsável

1. **Decodificação e recodificação no servidor** (apontamento 3 do ciclo 1, descartado).
   - Fundamento do descarte: o 05 §6 exige confirmar tipo real, assinatura, tamanho, dimensões e ausência de metadados, "reprocessando ou rejeitando". A implementação rejeita.
   - Decodificar exigiria uma biblioteca de imagem nova no Edge Runtime.
   - Decisão pedida: manter a rejeição estrutural ou aprovar a introdução de decodificador e recodificação.
2. **Fuso institucional provisório**: `America/Sao_Paulo` fixo em `institution_today()` até a configuração institucional da E5.
3. **Antecipações evitadas**, deixadas para as etapas previstas:
   - óbito e retorno de adoção, com suspensão preventiva;
   - disponibilidade e publicação;
   - verificação de adoção ativa antes de arquivar (E3).
   - Nesta etapa a disponibilidade só pode ficar falsa, e nenhuma RPC a liga.
4. **Sem chave de idempotência em `animal_create`**: o cadastro não consta entre os comandos críticos de 05 §5; um reenvio após falha de rede pode duplicar o cadastro. Proposta: aceitar e, se desejado, tratar com chave por intenção numa etapa futura.
5. **Animais arquivados**: consulta permitida a gestor e voluntário; alteração bloqueada para ambos até a restauração pelo gestor.
6. **Domínio de espécie**: `dog`, `cat`, `other`, `unknown`.
7. **Correção de saúde pelo voluntário**: limitada a cadeias que ele iniciou, inclusive versões corrigidas depois pelo gestor; o gestor corrige qualquer cadeia. O tipo do evento não muda na correção.
8. **Perfil ICC removido no cliente**: o servidor recusa APP2, por isso o cliente remove o perfil sRGB que o navegador insere. Imagens com outros perfis de cor enviadas diretamente à API serão recusadas.
9. **Justificativa fora da auditoria**: nas operações da E2, a auditoria referencia o histórico ou a revisão (onde a justificativa é preservada) sem copiá-la. Na E1, `team_set_active` ainda copia o motivo para `audit_events`, pois não há outro registro. Decisão pedida: manter essa diferença ou alinhar a E1 numa etapa posterior.
10. **Commit da E2**: depende de autorização.

## 6. Revisão independente (Codex, `adversarial-review`, três ciclos)

### 6.1 Ciclo 1: 6 apontamentos; 5 corrigidos e 1 descartado

1. **[alto] SELECT no Storage permitia emitir URL assinada reutilizável.**
   - Política e schema `app_policy` removidos.
   - Leitura passou a ser feita só pelo proxy autenticado, via `animal_photo_access`.
   - Testes de recusa de `createSignedUrl(s)` adicionados.
2. **[alto] Edição enviava valores antigos com a versão nova.** Rascunho e versão passaram a ser capturados juntos ao abrir a edição; E2E de concorrência adicionada.
3. **[médio] Decodificar e recodificar imagem.** Descartado (§5, item 1).
4. **[médio] Compensação podia apagar foto registrada em resultado ambíguo.** Remoção restrita a erros definitivos; refinada no ciclo 2.
5. **[médio] Regex de `nextOn` (`d` literal) rejeitava qualquer data.** Corrigida; coberta por E2E de vacina com próxima dose, inclusive na correção.
6. **[médio] Justificativas livres copiadas para a auditoria.** A auditoria passou a guardar referências (`history_ids`, `history_id`, id da revisão); teste com contato fictício adicionado.

### 6.2 Ciclo 2: 4 apontamentos, todos pertinentes e corrigidos

1. **[alto] Metadados após o primeiro SOS ou após o terminador.** O validador percorre o contêiner inteiro com lista de permissão e recusa bytes após EOI/IEND; casos negativos unitários adicionados.
2. **[alto] A regex de SQLSTATE aceitava códigos ambíguos (p. ex. 08007).** Lista fechada de recusas conhecidas; teste unitário da decisão.
3. **[médio] Diálogo de arquivamento podia inverter a ação após atualização.** Ação e versão capturadas ao abrir; E2E adicionada.
4. **[médio] E2E não provocava atualização real.** O teste passou a usar o relógio do Playwright e `visibilitychange` em `window`, e a confirmar a resposta nova de `animal_get`. A eficácia foi conferida reintroduzindo o defeito.

### 6.3 Ciclo 3 (último): 2 apontamentos, corrigidos **sem revisão do Codex**

1. **[alto] APP2 e APP0/APP14 aceitos sem inspeção do conteúdo.**
   - O servidor passou a exigir APP0 JFIF de 16 bytes sem miniatura e APP14 Adobe de 14 bytes, e a recusar APP2.
   - Consequência: o JPEG do canvas do Chromium, que contém um ICC sRGB, passou a ser recusado. Por isso foi acrescentada no cliente a remoção dos segmentos APPn/COM antes do envio (`stripJpegHeaderMetadata`), com testes unitários; a E2E de envio voltou a passar.
2. **[médio] E2E de arquivamento não detectava versão errada.** Novo cenário: edição concorrente sem arquivar, seguida de confirmação do diálogo antigo, que exige conflito; o animal permanece ativo.

**Sem revisão do Codex**, por ter sido atingido o limite:
- as mudanças em `supabase/functions/_shared/image.ts` (`allowedAppSegment`);
- a função nova `stripJpegHeaderMetadata` em `src/lib/image-resize.ts` e seu teste;
- os testes novos em `tests/unit/image-validation.test.ts` e `tests/e2e/animals.spec.ts`.

O encerramento da etapa depende da decisão do responsável.

### 6.4 Divergências Claude × Codex

- Apenas o apontamento 3 do ciclo 1 (decodificação). O Codex o reiterou indiretamente no ciclo 3 como alternativa ("ou recodificar"); a correção adotada foi a rejeição.

## 7. Pendências para decisão do responsável

1. Encerrar a E2, ciente de que as correções do ciclo 3 (§6.3) não foram revisadas pelo Codex.
2. Decidir os itens 1, 4, 8 e 9 da §5, e confirmar as interpretações dos itens 2, 3, 5, 6 e 7.
3. Autorizar ou não o commit local da E2 (sem push).
4. Autorizar ou não o início da E3.
