# 17 — Conferência dos critérios de aceite T01–T13 (E7)

Documento de trabalho da E7. A conferência foi autorizada pelo responsável em 10/12/2026.

## 1. Como foi feita

- **Base conferida:** `develop` no commit `98e0d69`.
- **Critérios:** os da matriz de 07 §5.
- **Ligação com os testes:** cada critério foi ligado aos testes automatizados que já existem. O nome de cada teste aparece entre aspas, como está no arquivo.
- **Ambiente:** todas as baterias rodaram no Supabase isolado, com dados fictícios. A demonstração foi conferida antes e depois de cada rodada.
- **Situações usadas:**
  - **Coberto:** todos os cenários do critério têm teste automatizado que passou nesta rodada. **Regra acrescentada em 12/12/2026 (decisão do responsável, docs/16, P15.8):** um cenário que não pode ser automatizado sem credenciais pessoais ou ambiente real (e-mail real, rede real, leitor de tela num aparelho real) conta como coberto quando foi **aprovado em verificação manual registrada** no piloto, com data, condições, quem executou e resultado. A regra vale **por cenário**: cada cenário não automatizável precisa de registro aprovado próprio, ligado ao critério na tabela de evidências (linhas marcadas "manual, piloto"), e o critério só é coberto quando todos os seus cenários, automatizados ou manuais, estão aprovados. A situação indica "por verificação manual registrada".
  - **Parcial:** parte dos cenários tem teste; o que falta está em "Lacunas".
  - **Depende do piloto:** só pode ser verificado no ambiente Cloud, com autorização própria (07 §3; A-08, A-09).
- **Fora de escopo:** o que foi adiado por decisão registrada (por exemplo, A-01) não conta como lacuna. Aparece apenas como "fora de escopo".

## 2. Baterias executadas

Rodada de 10/12/2026, no commit `98e0d69`:

| Bateria | Resultado |
|---|---|
| Build de produção | sem erros |
| Lint e tipos | sem erros (4 avisos anteriores) |
| Unitários | 365/365 (44 arquivos) |
| Banco (pgTAP) | 397/397 (10 arquivos) |
| Integração | 130/130 (10 arquivos) |
| E2E | 56/56 |
| E2E da PWA | 6/6 |

Rodada dos testes das lacunas (10/12/2026, branch `test/e7-lacunas-aceite`, só testes):

| Bateria | Resultado |
|---|---|
| Unitários | 372/372 (45 arquivos) |
| Banco (pgTAP) | 411/411 (11 arquivos) |
| Integração | 138 aprovados, 1 falha esperada (`institution-brand`, T01), 1 pulado (teste lento) |
| Teste lento do token | aprovado (969 s), na segunda execução; a primeira falhou por erro do teste (relatório da E7, P8.3) |

A demonstração ficou intacta em todas as rodadas (9 animais, 3 contas, 16 objetos, 9 lançamentos).

Os unitários, o build, o lint e os tipos foram rodados antes de o Docker ser religado. As baterias que dependem do Supabase foram rodadas depois.

A primeira tentativa do e2e da PWA não executou nenhum teste ("No tests found"): o Playwright foi carregado de duas pastas diferentes. Com a configuração copiada para a worktree, os 6 testes rodaram e passaram.

## 3. Matriz

### T01 — Autenticação, sessão e equipe (RF-01/02; RNF-01/02)

**Situação:** coberto, com o e-mail real por verificação manual registrada no piloto (regra de §1, 12/12/2026). Os demais cenários estão cobertos por testes automatizados aprovados, inclusive a expiração natural do token (`token-expiry.test.ts`, com o token real vencido pelo prazo do stack). **A expiração no Cloud (roteiro 7.3) não é um cenário a mais do T01:** é uma confirmação adicional no ambiente implantado, que ficou parcial e foi aceita assim pelo responsável (12/12/2026). Ela não entra na cobertura: o cenário de expiração conta pelo teste automatizado, como manda §1.

**Piloto (docs/16, P15.3):** 7.1 (convite e recuperação por SMTP real, link usado recusado, resposta que não revela conta), 7.2 (conta desativada perde a sessão, não entra, reativação restaura) e 7.4 (Realtime recusado) aprovados; 7.3 parcial no piloto, aceito pelo responsável: JWT de 900 s configurado e renovação bloqueada no 7.2, com a expiração natural coberta no isolado.

| Cenário | Evidência |
|---|---|
| Login válido e inválido, rota interna exige sessão | e2e `identity.spec.ts`: "credenciais inválidas recebem mensagem genérica", "rota interna exige sessão" |
| Convite | integração `identity.test.ts`: "cria conta sem senha compartilhada, registra perfil e envia e-mail de convite"; e2e: "gestor convida voluntário, que ativa o acesso com perfil restrito" |
| Recuperação de senha | e2e: "recuperação de senha não revela contas e redefine a senha pelo link", "link ausente ou expirado não libera troca de senha da sessão já aberta" |
| Logout | e2e: "logout encerra a sessão e não reexibe dados internos"; e2e PWA: "sair da conta: sessão e dados descartados" |
| Perfil desativado com token existente | integração: "bloqueia RPC com JWT ainda válido, impede renovação e novo login; reativação restaura"; e2e: "desativação durante o uso encerra a sessão aberta do voluntário" |
| Download autenticado com JWT de conta desativada | integração `animals.test.ts`: "conta desativada com JWT válido e sessão anterior à reativação não leem fotos" |
| Promover voluntário falha | integração: "não lista equipe, não se promove e não usa RPC administrativa" |
| Realtime desativado | integração: bloco "Realtime" ("não permite inscrição em canais"); pgTAP 01: "nenhuma tabela do projeto em publicação Realtime" |
| Duas desativações concorrentes preservam um gestor | integração: "duas desativações cruzadas simultâneas preservam ao menos um gestor ativo" |
| Expiração natural do token de acesso (E7) | integração `token-expiry.test.ts`: "token vencido é recusado na RPC, no Storage e na função; a mesma sessão renova e volta a funcionar" (mesmas declarações do token real, reassinadas com validade vencida, com controle válido); e "lento: o próprio token real vence pelo prazo do stack e é recusado; a renovação funciona" (`RUN_SLOW_TOKEN_EXPIRY=1`; executado uma vez em 10/12/2026, 969 s, aprovado) |
| E-mail real de convite (manual, piloto) | 7.1, 11/12/2026, responsável: convite recebido pelo SMTP próprio e aceito uma vez; o mesmo link reaberto foi recusado (docs/16, P15.3). Aprovado |
| E-mail real de recuperação, link usado e resposta que não revela conta (manual, piloto) | 7.1, 11/12/2026, responsável: recuperação recebida e usada uma vez; link reaberto recusado; endereço inexistente com a mesma mensagem e nenhum e-mail recebido, conferido na caixa em 12/12/2026. Aprovado |
| Conta desativada no Cloud, com hook real (manual, piloto) | 7.2, 11/12/2026, responsável: sessão aberta perdida em cerca de 1 min, novo login recusado, reativação restaura. Aprovado |
| Realtime no Cloud (piloto) | 7.4, 11/12/2026, Claude, com autorização: inscrição recusada (1006 e 403). Aprovado |

**Lacunas:**
- ~~E-mails de convite e recuperação por SMTP real, no piloto (A-09).~~ Verificados no piloto em 11/12/2026 (7.1).
- **Falha de produto encontrada na E7 e corrigida (B-26, PR separado):** `institution-brand` (logotipo) respondia **500** a token vencido ou inválido, em vez de 401. A função dispensa a verificação do gateway (`verify_jwt: false`, porque também atende o logotipo público) e não mapeava a recusa do PostgREST (`PGRST301`, `PGRST302`, `PGRST303`). Agora, nas chamadas feitas com a sessão do usuário, ela responde 401 (`not_authenticated`, que a interface mostra como "Sua sessão expirou"); a leitura pública com a credencial do servidor mantém 5xx e registro no log. Se a sessão for recusada no registro, depois de o arquivo ter sido gravado, o arquivo é removido.
  - Verificação de regressão (integração, bloco "institution-brand (B-26)"): sessão válida envia e lê; token vencido, malformado ou com assinatura inválida recebe 401 na leitura e no envio, sem trocar o logotipo nem deixar arquivo; sessão recusada no registro (simulada no isolado) recebe 401 e o arquivo é removido; o visitante vê o logotipo só com o portal habilitado, mesmo com sessão vencida no navegador.
  - Teste de mutação: sem a correção, os testes de 401 e de remoção do arquivo falham.
- **Tolerância de relógio:** o PostgREST 16 aceita o token até cerca de 30 s depois do vencimento (diferença de relógio). Observado no teste lento: 5 s depois de `exp`, o token ainda era aceito; o teste espera 45 s.
- **Cobertura no CI:** o teste lento não roda no CI (15 min); o teste rápido roda.

### T02 — Cadastro e saúde (RF-03/04; RN-03/05)

**Situação:** coberto.

Evidências (integração `animals.test.ts`):
- "cadastro mínimo não inventa dados desconhecidos e registra autoria e histórico";
- "rejeita domínio inválido, data futura e idade sem precisão";
- "edição interna versionada: situação no histórico, conflito e reenvio idempotente";
- "recusa arquivo inválido, com metadados, acima do limite, sem sessão ou de papel inválido";
- "registra todos os tipos e lista em ordem cronológica";
- "rejeita peso não positivo, campos incompatíveis, datas inválidas e tratamento sem início";
- "correção exige motivo, preserva o original e só o autor voluntário corrige o próprio registro";
- "correções concorrentes do mesmo registro: exatamente uma vence".

E2E: "gestor cadastra, edita, registra e corrige saúde, envia foto e consulta auditoria".

Retirada de foto (B-36, acrescentada em 12/12/2026 ao RF-03): pgTAP `12_photo_retirement.test.sql` (papel e justificativa, recusa com publicação vigente, saída da publicação fora da vitrine e da capa, foto retirada fora da listagem, do acesso e da publicação, repetição sem efeito, registro preservado, limpeza com o motivo `retired_photo`); integração `animals.test.ts`, "retirada de foto (B-36)" (arquivo removido do Storage pela função, recusas por papel, sessão e pedido malformado, repetição sem nova auditoria); unidade `PhotosTab.test.tsx` (botão só para o gestor, motivo obrigatório, aviso definitivo, mensagens). No piloto (12/12/2026): migração, função e site publicados, e retirada real pelo responsável, com auditoria "Foto retirada" e arquivo apagado (docs/16, P15.13).

### T03 — Estados críticos e pendências (RF-05/06; RN-04/06/07)

**Situação:** coberto, exceto a retificação excepcional de óbito e adoção, adiada (A-01, fora de escopo).

| Cenário | Evidência |
|---|---|
| Estado grave suspende a vitrine | integração `approvals.test.ts`: "snapshot não muda com edição interna; condição grave despublica e impede republicar" |
| Óbito pendente não confirma óbito; rejeição e cancelamento mantêm a suspensão | "proposta suspende exposição sem confirmar; rejeição e cancelamento mantêm a suspensão"; "suspensão não é removida com pendência de óbito; aprovação confirma óbito e encerra interesses" |
| Pendências incompatíveis | "submissões concorrentes de óbito e adoção: exatamente uma é registrada"; "óbito pendente bloqueia adoção e publicação, inclusive comandos diretos do gestor" |
| Arquivamento bloqueado com adoção ativa | integração `approvals.test.ts` (erro `active_adoption` em `animal_set_archived`) |
| Arquivar preserva a história | `animals.test.ts`: "voluntário não arquiva; gestor arquiva com motivo; arquivado fica só leitura e restaura" |
| Gestor remove a suspensão sem republicar | e2e `approvals.spec.ts`: "gestor rejeita o óbito (suspensão permanece), remove a suspensão e aprova a adoção" |
| INSERT/UPDATE nunca conserva disponibilidade em estado final | pgTAP: "INSERT de animal adotado nunca grava disponibilidade verdadeira", "UPDATE para falecido força indisponibilidade", restrição `animals_available_only_active` |

### T04 — Snapshot público e URLs (RF-06/17)

**Situação:** coberto.

- "snapshot não muda com edição interna; condição grave despublica e impede republicar" e "gestor efetiva por solicitação aprovada: animal adotado, interesses encerrados, snapshot despublicado" (`approvals.test.ts`).
- "perfil e lista mostram só campos autorizados, com filtros" e "URL assinada válida por 300 s, sem cache; retirada impede novas URLs, a anterior expira sozinha" (`portal.test.ts`).
- Domínio da faixa etária: pgTAP "faixa etária fora do domínio recusada" (`invalid_age_group`).

### T05 — Formulário público e adoção (RF-07/08)

**Situação:** coberto, com a troca de rede e o proxy real por verificação manual registrada no piloto (regra de §1, 12/12/2026). Piloto: 7.8 (limites no proxy real, com `APP_TRUSTED_PROXY_HOPS=2`; cabeçalho forjado não muda a origem; outra rede não é afetada) e 7.9 (mesma chave pela outra rede sem duplicar; conteúdo diferente com 409) aprovados (docs/16, P15.3).

Histórico: parcial (corrigido em 11/12/2026; antes constava "coberto"). Os cenários locais estão cobertos. O reenvio dentro de 24 h com troca de rede e a proteção contra abuso no proxy real, exigidos pelo texto do T05 (07 §5), dependem do piloto (A-08; roteiro, docs/18, passos 7.8 e 7.9). Pela definição de "coberto" (§1), o critério não podia constar como coberto com essa lacuna.

| Cenário | Evidência |
|---|---|
| Sem conta, dados mínimos, resposta sem PII | `portal.test.ts`: "envio sem conta: resposta genérica sem PII; reenvio idempotente; conteúdo diferente recusado"; "validação no servidor e campos extras recusados" |
| Spam e entrada direta bloqueados | "honeypot preenchido: mesma resposta, nada gravado"; "rate limit persistente conta tentativas inválidas e não depende de cabeçalho do cliente"; pgTAP 05 (independência da origem) |
| Concorrência, expiração e limpeza da idempotência pública | "envios concorrentes com a mesma chave produzem uma única solicitação"; "recepção em andamento segura o lock da própria chave; a limpeza de outra recepção não a remove" |
| Interesse aprovado não é adoção; adoção externa e por solicitação | `approvals.test.ts`: "gestor efetiva por solicitação aprovada…"; "transições permitidas, motivo obrigatório, reabertura só pelo gestor, versão conferida" |
| Duas adoções concorrentes, só uma efetiva | "confirmações concorrentes: só uma adoção ativa; decisões concorrentes da mesma pendência: um único efeito" |
| request_key igual e diferente | "reenvio da mesma submissão não duplica; mesma chave com outro conteúdo é recusada" |
| Versão da solicitação alterada | "versão da solicitação alterada após a submissão gera conflito sem efeito" |
| Autor original e confirmador distintos | "proposta do voluntário aprovada preserva autor original e gestor confirmador; voluntário não vê o adotante" |
| Limite no proxy real (manual, piloto) | 7.8, 12/12/2026, Claude com o responsável trocando de rede: 429 depois de 10 formulários, 120 fotos e 60 logotipos; cabeçalho forjado não muda a origem; a rede B não é afetada (docs/16, P15.3). Aprovado com `APP_TRUSTED_PROXY_HOPS=2` |
| Reenvio com troca de rede real (manual, piloto) | 7.9, 12/12/2026: mesma chave e conteúdo pela rede B sem duplicar (um único pedido, conferido pelo responsável); conteúdo diferente com 409. Aprovado |

**Lacuna (fechada no piloto, 7.8 e 7.9):** a troca de rede real no reenvio de 24 h foi coberta só de forma estrutural (pgTAP 05, "idempotência pública não depende da origem"). No stack local há uma única origem efetiva, então a conferência com o proxy real e com duas redes fica para o piloto (A-08; docs/18, 7.8 e 7.9).

### T06 — Financeiro (RF-09/10/11)

**Situação:** coberto, inclusive a repetição depois de 24 h (E7).

Evidências (integração `finance.test.ts`):
- categoria: "categoria inativada depois do envio impede a aprovação…", "voluntário vê só ativas…";
- valores e datas: "recusa número JSON, sinal, zero, mais de duas casas…", "recusa campos incompatíveis, chave desconhecida e data futura no fuso institucional";
- idempotência: "reenvio com a mesma chave devolve o mesmo lançamento…", "envios concorrentes com a mesma chave geram um único lançamento…";
- estorno: "somente gestor; único; data não futura e não anterior ao lançamento; original preservado", "estornos concorrentes do mesmo lançamento: somente um prevalece";
- autoria: "proposta do voluntário fica fora dos totais; aprovação preserva autor original e gestor confirmador";
- comprovantes: "acesso só do gestor e do autor; sempre como anexo; sem leitura direta do bucket", "outra pessoa não reencontra a proposta pela chave";
- retomada após o encerramento da pendência: "rejeitada…", "cancelada…", "aprovada: a chave antiga a reencontra aprovada e o lançamento não é duplicado".

Também cobrem o critério:
- pgTAP "valor estimado só em doação material (fora do caixa)";
- e2e `finance.spec.ts` (fluxo de despesa com comprovante, aprovação, estorno e totais sem materiais).

**Saldo inicial:** ausente por decisão, e nenhuma função o aceita.

**Repetição depois de 24 h (requisito de aceite):** o texto do T06 em 07 §5 inclui "repetir operação financeira após janela pública de 24 h sem duplicar". O cenário faz parte do critério de aceite, não é cobertura complementar. Reforça isso a restrição do CLAUDE.md: "proteção durável para adoção efetivada e operações financeiras". Testes da E7:

Testes integrados à develop no PR #13 (merge `bfc8107`, CI aprovado). Integração `finance.test.ts`, bloco "repetição depois da janela pública de 24 h (T06, 07 §5)". Em cada caso, a chave e os registros são envelhecidos em 25 h no isolado, e o teste confere as linhas atingidas.

| Caso aprovado | Teste | O que comprova |
|---|---|---|
| Lançamento direto do gestor | "gestor: o mesmo envio depois de 24 h devolve o mesmo lançamento; um novo lançamento igual é aceito" | o reenvio devolve o mesmo lançamento; a mesma chave com outro valor é recusada; um único lançamento |
| Proposta do voluntário | "voluntário: a mesma proposta depois de 24 h devolve a mesma pendência; uma proposta igual nova cria outra" | o reenvio devolve a mesma pendência; a mesma chave com outro valor é recusada |
| Proposta já aprovada | "pendência aprovada há mais de 24 h: o reenvio não gera segundo lançamento" | o reenvio devolve a pendência aprovada; um único lançamento |
| Estorno direto | "estorno direto repetido depois de 24 h não gera segundo estorno" | o reenvio devolve o mesmo estorno; um único estorno, e outra chave também não estorna de novo |

**Novo lançamento legítimo continua aceito:** nos dois primeiros testes, um envio com o mesmo valor e a mesma descrição, mas com chave própria, é aceito. Ele gera um segundo lançamento (gestor) ou uma segunda pendência (voluntário). A deduplicação depende da chave da solicitação, não do conteúdo.

**Limpeza da janela pública:** pgTAP `11_acceptance_gaps.test.sql`, seção 3.
- A recepção de interesse do portal apaga a chave pública vencida e preserva a chave financeira de 2 dias.
- O reenvio depois da limpeza devolve o mesmo lançamento.
- A mesma chave com outro conteúdo continua recusada.

### T07 — Aprovações e auditoria (RF-12/13; RN-13/14/15)

**Situação:** coberto (E7).

**Evidências:**
- `approvals.test.ts`:
  - "voluntário não executa comandos diretos nem decide; gestor não submete para si";
  - rejeição, cancelamento e aprovação;
  - "proposta obsoleta é recusada" (conflito de versão);
  - "decisões concorrentes da mesma pendência: um único efeito";
  - "submissões concorrentes de óbito e adoção: exatamente uma é registrada";
  - "anônimo não alcança as RPCs; cliente não faz DML nas tabelas novas".
- pgTAP 01: "auditoria não aceita UPDATE".
- `animals.test.ts`: "integrante autenticado não faz DML direto nas tabelas de domínio".
- pgTAP 11 (E7):
  - "falha ao gravar a auditoria interrompe o cadastro" e "nenhum animal nem histórico fica gravado quando a auditoria falha" (falha provocada só na transação do teste), com controle sem a falha;
  - "auditoria não aceita DELETE, nem pelo dono do banco", "auditoria não aceita TRUNCATE", "nenhum papel da API tem permissão de DELETE na auditoria" e "o evento continua lá depois das tentativas de remoção".

**Limite:** a falha de auditoria foi provocada em uma operação (cadastro de animal). As demais seguem o mesmo padrão (auditoria na mesma transação), conferido por leitura, não por teste de cada uma.

### T08 — Relatórios e transparência (RF-14/15/18)

**Situação:** coberto.

- Exemplo da RN-12: `finance.test.ts`, "exemplo da RN-12: novembro 350, dezembro 150, saldo acumulado 500".
- Recorte e CSV coincidentes: e2e `relatorios.spec.ts`, "gestor: receitas e despesas do mês coincidem com o Resumo e o CSV repete a tela".
- Fórmula neutralizada: unitário `csv.test.ts`, "neutraliza texto que a planilha leria como fórmula".
- Voluntário não lê totais: "voluntário não confirma diretamente nem consulta totais ou custos"; e2e "voluntário: sem item de menu, rota negada e consulta direta recusada".
- Público só vê agregados: `portal.test.ts`, "usa o mesmo cálculo do resumo interno, sem pendências nem estimativas; desligada some na origem".

### T09 — Personalização e portal (RF-16/17/18)

**Situação:** coberto. Confirmado no piloto (docs/16, P15.3): 7.5 (portal ligado pelo gestor, com registro na Auditoria) e 7.7 (URLs de 300 s no endereço HTTPS do projeto; despublicação sem foto, ficha nem vitrine).

- `portal.test.ts`:
  - "somente o gestor lê e altera; voluntário vê só a identidade do painel";
  - "portal desligado: nenhuma seção pública, inclusive para integrante autenticado";
  - "formulário, vitrine e WhatsApp: habilitação independente e efeito na origem";
  - "público só com portal ativo; equipe sempre; sem cache", que inclui o logotipo com a seção institucional desligada.
- E2E:
  - `portal.spec.ts`: "portal desligado por padrão…", "gestor configura identidade e seções públicas", com a cor recusada por contraste insuficiente;
  - `settings-tabs.spec.ts` e `portal-appearance.spec.ts`.
- Login com o portal desligado: e2e `identity.spec.ts`. O portal nasce desligado.

### T10 — Matriz de acesso (RNF-01/04)

**Situação:** parcial.

**Evidências:**
- **Por papel:** anônimo, voluntário, gestor e desativado, com token real, em `identity.test.ts`, `animals.test.ts`, `approvals.test.ts`, `finance.test.ts` e `portal.test.ts`.
- **Superfícies:** REST, RPC, GraphQL, Storage e Edge Functions.
- **Projeções de adoção sem PII para o voluntário:** "…voluntário não vê o adotante".
- **Custos só para o gestor:** "voluntário não confirma diretamente nem consulta totais ou custos".
- **Auditoria sem PII:** "auditoria registra as operações sem dados pessoais de interessados e adotantes".
- **Bundle sem segredos:** `bundle.test.ts`.
- **Banco:** pgTAP 01 a 10 (RLS, grants e funções da chave de servidor).

**Piloto (7.6, docs/16, P15.3):** as recusas do anônimo no Cloud foram as mesmas do stack local (REST, esquemas internos, GraphQL, cadastro, Storage, funções e RPCs), e o voluntário não abriu Equipe, Auditoria, Configurações nem Relatórios por URL direta. Observação: as funções com `verify_jwt` aceitam a chave publicável no gateway, e a recusa vem do banco.

**Lacuna:** "anonimização autorizada sem duplicar PII em auditoria/idempotência" (07 §5). Não há função de anonimização implementada. **Decisão do responsável (11/12/2026):** a implementação fica adiada para o piloto sintético. O T10 continua parcial, e a decisão deve ser retomada antes de qualquer uso com dados reais.

### T11 — Telas, acessibilidade e PWA (RNF-05/06)

**Situação:** coberto, com a confirmação falada do TalkBack por verificação manual registrada no piloto (regra de §1, 12/12/2026). Piloto, 7.12 (docs/16, P15.3): app instalado no Android; sem conexão, mostra o aviso e nenhum dado; pelo relato do responsável, o TalkBack anunciou cada passo e leu a confirmação depois do envio de um evento de saúde, de um lançamento financeiro e do formulário de interesse.

**Evidências:**
- e2e `acessibilidade.spec.ts`: axe WCAG A/AA, teclado, foco em diálogos e formulários;
- `settings-tabs.spec.ts`: teclado e celular;
- `identity.spec.ts`: "layout móvel oferece menu acessível";
- e2e PWA, `pwa.spec.ts`:
  - manifest e service worker sempre revalidados;
  - só arquivos estáticos no aparelho;
  - funcionamento sem conexão;
  - logout sem cache privado;
- unitários `sw-routing` e `pwa-cache-headers`.

**Confirmação falada do TalkBack depois de um envio (manual, piloto):** 7.12, 12/12/2026, responsável, Android real com o app instalado do piloto: confirmação lida depois do envio de um evento de saúde, de um lançamento financeiro e do formulário de interesse (relato do responsável; docs/16, P15.3). Aprovado. Era o único cenário pendente do T11.

**Testes manuais já feitos pelo responsável** (Android real, 08/12/2026; relatório da E6, docs/15):
- **P4.10, TalkBack no Chrome** (prévia http 5175, isolado):
  - **Primeiro teste:** na ficha da Luna, "Comunicar óbito" foi aberto e cancelado em "Cancelar, botão". O TalkBack anunciou "Luna, CampusPet, visualização da web", e não o botão de origem.
  - **Correção:** o foco dos formulários embutidos foi corrigido (`use-inline-form-focus`).
  - **Reteste:** aprovado. Ao cancelar, o TalkBack voltou ao botão "Comunicar óbito".
- **P4.11, instalação e uso sem conexão** (build de produção em HTTPS na rede local, com autoridade de teste instalada no aparelho, Chrome com os avisos de segurança ativos): aprovado.
  - A página abriu sem o aviso "Sua conexão não é particular".
  - O app foi instalado sem opções de teste do Chrome e abre em tela própria.
  - Em modo avião, aberto pelo ícone, mostra a faixa "Sem conexão" e nenhum dado.
- **Fonte do sistema e zoom do Chrome** (Android real; relato do responsável registrado em 10/12/2026, com as palavras dele): "Aumentei o tamanho da fonte nas configurações do celular e não percebi mudança dentro do CampusPet. Com o zoom do Chrome em 150%, as letras e os números da Visão geral aumentaram. Consegui abrir o menu e trocar o mês do resumo."
  - **Zoom do Chrome em 150%:** aprovado. O conteúdo ampliou, e o menu e o seletor de mês continuaram utilizáveis.
  - **Fonte do sistema:** não teve efeito perceptível dentro do app. A causa não foi investigada (configuração do Chrome no aparelho ou comportamento da página). Registrado como observação, sem conclusão de defeito.

**Pendência de aceite (fechada no piloto, 7.12, pelo relato do responsável):** só a **confirmação falada pelo TalkBack depois de um envio** (P4.10, P4.11 e P4.13 da E6). Incluída no roteiro do Android do piloto (docs/18, passo 7.12). Decisão do responsável, 11/12/2026.

**Limites registrados, sem pendência de aceite** (mantidos para conhecimento):
- **Zoom de 200%:** o teste no aparelho foi feito a 150%. A cobertura automática é de reflow em 320 px e de fonte base de 16, 18 e 20 px em navegador com tela simulada (docs/15, seção 3, Leiaute).
- **Fonte do sistema sem efeito no app:** observação em aberto, sem investigação.
- **Atualização do app já instalado:** não testada no aparelho. O e2e da PWA cobre a revalidação do service worker.
- **Validação com pessoas:** A-11, que pode ocorrer depois do marco (07 §3).

### T12 — Operação (RNF-07/08/09/10)

**Situação:** coberto, por verificação manual registrada (decisão do responsável em 12/12/2026, docs/16, P15.16). Os cenários automatizáveis passaram nos testes listados abaixo; a medição em volume no aparelho real e o backup e a restauração foram aprovados no piloto.

**Evidências:**
- **Migrações do zero:** todo `db reset` desta rodada, mais o CI.
- **Dados fictícios:** `supabase/seed.sql` e `scripts/demo/seed-demo.mjs`.
- **Build:** nesta rodada e no CI.
- **Erros de rede:**
  - e2e PWA: sem conexão, a operação não aparece como concluída;
  - e2e `finance.spec.ts`: "falha na preparação: formulário preservado…".
- **Limpeza de órfãos:** `storage-cleanup.test.ts` e pgTAP 09, que cobrem simulação e execução sem remover arquivos referenciados.
- **Relatórios em volume:** `reports.test.ts`, com 1.000 linhas inteiras e 1.001 recusadas.
- **Paginação (A-10, E7):**
  - unidade `pagination.test.tsx`: volta automática de página quando a atual fica vazia (`useClampPage`) e paginador (posição, limites de Anterior e Próxima, tamanho de página do financeiro);
  - integração `finance.test.ts`: "as páginas trazem exatamente os lançamentos criados, na ordem do contrato, sem sobreposição" (datas intercaladas e empate de confirmação na fronteira entre páginas).

**Lacunas:**
- **Paginação no servidor das outras listas:** testes de Pendências, Interesses e Auditoria em `pagination.test.ts` (docs/16, P11.4), com empate na fronteira entre páginas. O de Adoções efetivadas encontrou a B-27 (repetição e omissão com empate), corrigida e com o teste valendo como regressão (docs/16, P11.11).
- **Medição em volume:** feita no isolado (docs/16, Partes 10 e 11), sem metas numéricas.
  - Financeiro e Auditoria corrigidos, com totais, filtros e ordem idênticos antes e depois (docs/16, P11.3). Pela API, em mediana e máximo:
    - Financeiro, "Todo o histórico", 1ª página: de 367 / 3.686 ms para 18 / 32 ms;
    - Financeiro, última página: de 2.948 / 3.777 ms para 66 / 89 ms;
    - Auditoria, 1ª página: de 572 / 979 ms para 51 / 65 ms;
    - Auditoria, última página: de 612 / 654 ms para 134 / 266 ms.
  - O "antes" foi medido com 50.008 lançamentos e o "depois" com 52.008; a auditoria tinha 200.046 eventos nas duas medições.
  - Abas Saúde e Histórico mantidas: na ficha com 608 eventos, a aba Saúde abre em cerca de 0,4 s no navegador de mesa e 2,6 s no celular emulado.
  - Aparelho e rede reais do piloto não medidos.
- **Medido no isolado x pendente no piloto** (roteiro, docs/18, passo 7.13):
  - feito no isolado: listas do Financeiro e da Auditoria pela API, antes e depois da correção; abas Saúde e Histórico no navegador de mesa e no celular **emulado** (Pixel 5, CPU 4×, rede próxima de 4G);
  - pendente no piloto: as mesmas telas no aparelho real, por Wi-Fi e por dados móveis, com a latência real até o projeto Cloud. A ficha pesada no piloto depende de semente sintética remota (docs/18, decisão D2).
- ~~Backup e restauração coerentes de banco e Storage, no piloto (A-08).~~ Aprovados em 12/12/2026 (docs/16, P15.4): corte com contagens iguais antes e depois, dump e cópia do Storage com hashes, restauração em stack local com contagens, histórico de migrações e hashes iguais, e conferência prática de ficha, foto e comprovante pelo responsável. Quatro passos manuais foram incorporados ao guia (08 §7.1).
- **Aparelho e rede reais (7.13), só com carga mínima:** no Samsung A54, da abertura do app até a Visão geral, 1,45 s no Wi-Fi e 2,80 s nos dados móveis (gravação de tela, quadro a quadro); as outras telas em cerca de 1 s, pela percepção do responsável. **Continua pendente:** a medição em volume no aparelho (listas, ficha pesada e relatórios), que depende de semente sintética remota (D2 b). **Atualização (12/12/2026):** o responsável decidiu fazer a medição; volume, telas e método definidos em docs/18 (D2 revisto) e semente implementada e testada no isolado (`admin:pilot-seed`, docs/16, P15.15). **Feita em 12/12/2026 (docs/16, P15.16):** semente executada no piloto (3,5 min) e medição no Samsung A54, Wi-Fi e dados móveis, quadro a quadro: nenhuma tela passou de 1 s (a mais lenta, a abertura da Auditoria nos dados móveis, 0,9 s); a aba Saúde da ficha pesada abriu em menos de 0,2 s; o responsável foi até a última página do Financeiro (251) e da Auditoria (150) no Wi-Fi. Desvios: uma medição por tela e rede, não três; categorias em 5 anos só nos dados móveis; linhas dos CSV não contadas no aparelho. **T12 reclassificado para coberto pelo responsável em 12/12/2026**, com esses desvios registrados: repetir não mudaria a conclusão, com todas as telas abaixo de 1 s.

### T13 — Publicação (RNF-11)

**Situação:** parcial. A revisão foi feita; o licenciamento não está efetivado.

**Evidências desta conferência:**
- **Histórico:** busca em todo o histórico do Git por padrões de chave secreta, JWT completo, chave privada e tokens de serviços. Resultado: zero ocorrências.
- **Arquivos de ambiente:** o único versionado é o `.env.example`, só com valores fictícios.
- **E-mails nos arquivos:** só domínios de exemplo (`exemplo.test`) e o modelo comentado do Supabase.
- **Bundle:** `bundle.test.ts`, "não contém chave service_role/secret nem segredo JWT".
- **Licenças das dependências de produção:** 25 pacotes, diretos e transitivos, lidos da árvore instalada:
  - MIT: 22;
  - Apache-2.0: 1;
  - ISC: 1;
  - 0BSD: 1.

  Todas são permissivas e compatíveis com MIT.

**Lacunas:**
- **Licença do projeto:** MIT pretendida e não efetivada. Não há arquivo `LICENSE`, e `package.json` está como `private`. Fica pendente da confirmação de titularidade e de autorização específica (responsável, 10/12/2026).
- **Titularidade do reaproveitamento do legado:** registrada no inventário da E0 (09), sem nova conferência nesta etapa.
- **Licenças das dependências de desenvolvimento:** não fazem parte do que é distribuído e não foram levantadas.

O repositório está público por decisão do responsável, para a avaliação da bolsa.

## 4. Resumo

| Critério | Situação |
|---|---|
| T01 | coberto (verificação manual registrada no piloto, §1): SMTP real, desativação e Realtime verificados no piloto; expiração natural testada no isolado; `institution-brand` corrigido para 401 (B-26) |
| T02 | coberto |
| T03 | coberto (retificação excepcional adiada, A-01, fora de escopo) |
| T04 | coberto |
| T05 | coberto (verificação manual registrada no piloto, §1): reenvio com troca de rede e limites no proxy real verificados no piloto (7.8 e 7.9) |
| T06 | coberto: repetição depois de 24 h testada (requisito de aceite), distinguindo reenvio de novo lançamento legítimo |
| T07 | coberto: falha da auditoria desfaz a operação; DELETE e TRUNCATE recusados |
| T08 | coberto |
| T09 | coberto; confirmado no piloto (7.5 e 7.7) |
| T10 | parcial: anonimização adiada para o piloto sintético (decisão de 11/12/2026); retomar antes do uso com dados reais |
| T11 | coberto (verificação manual registrada no piloto, §1): no Android, aprovados o retorno do foco ao cancelar (TalkBack), a instalação, o uso sem conexão, o zoom do Chrome em 150% e, no piloto, a confirmação falada após o envio (relato do responsável) |
| T12 | coberto (manual, piloto): paginação no servidor testada (B-27 corrigida); volume medido no isolado; backup e restauração aprovados no piloto; medição em volume no aparelho feita em 12/12/2026 (docs/16, P15.16), com desvios de método registrados; **coberto** por decisão do responsável (12/12/2026) |
| T13 | parcial: licença MIT não efetivada; aguarda confirmação de titularidade e autorização |

**Lacunas fechadas na E7 com testes no isolado, sem mudar o produto** (branch `test/e7-lacunas-aceite`):
1. Falha da auditoria reverte o efeito (T07).
2. DELETE na auditoria recusado (T07).
3. Repetição de operação financeira depois de 24 h sem duplicar (T06).
4. Expiração natural do token de acesso (T01). O teste revelou a falha do `institution-brand`, corrigida na B-26.
5. Paginação (A-10, T12): interface e lista financeira.

**Contagem (12/12/2026, depois do piloto e da regra acrescentada a §1):** 11 critérios cobertos (T01–T09, T11 e T12) e 2 parciais (T10 e T13). O T12 passou a coberto depois da medição em volume no aparelho (docs/16, P15.16); antes dela, 10 cobertos e 3 parciais. T01, T05 e T11 são cobertos por verificação manual registrada no piloto; antes da regra, constavam 7 cobertos e 6 parciais.

**Contagem (11/12/2026):** 7 critérios cobertos (T02–T04 e T06–T09) e 6 parciais (T01, T05 e T10–T13). Antes da correção do T05, constavam 8 cobertos (T02–T09) e 5 parciais.

**Pendentes depois do piloto (situação em 12/12/2026):**
- anonimização autorizada (T10): adiada; retomar antes do uso com dados reais;
- ~~medição em volume no aparelho real (T12)~~: feita em 12/12/2026 (docs/16, P15.16); T12 coberto por decisão do responsável;
- outros navegadores (A-08);
- validação com pessoas (A-11), que pode ocorrer depois do marco;
- licença MIT (T13): confirmação de titularidade e autorização específica.

**Histórico — dependências antes do piloto (situação em 11/12/2026; encerradas no piloto: e-mail real, proxy e troca de rede, confirmação do TalkBack, backup e restauração):**
- anonimização autorizada (T10): adiada para o piloto sintético; retomar antes do uso com dados reais;
- piloto (roteiro em docs/18): e-mail real (T01), proxy e troca de rede (T05), aparelho e rede reais, backup e restauração (T12), confirmação falada do TalkBack (T11), com autorização própria para cada operação remota;
- validação com pessoas (A-11), que pode ocorrer depois do marco;
- licença MIT (T13): confirmação de titularidade e autorização específica.
