# Relatório da etapa E7 — Parte 1: B-24 (proposta de lançamento do voluntário)

Data: 09/12/2026. Responsável pela execução: Claude Code. Revisor independente: Codex (somente leitura).
Situação: **B-24 aprovada pelo responsável em 09/12/2026** (commit `b938dc8`), com integração na `develop` autorizada por PR (ver P1.6). Branch `feat/e7-b24-financeiro`, criada a partir da `develop` (`88ba280`).

Restrições observadas:
- **Dados:** só dados fictícios.
- **Testes:** só no Supabase isolado (`.claude/iso`, API 55321, banco 55322).
- **Demonstração:** conferida antes e depois de cada execução destrutiva e intacta em todas (9 animais, 3 contas, 16 objetos, 9 lançamentos).
- **Ambiente:** nenhum acesso remoto.
- **Legados:** nenhuma alteração.

## P1.1 Problema (registro de continuidade, B-24)

A proposta de lançamento do voluntário ainda usava `approval_submit`. Se a confirmação de um envio se perdesse e o gestor cancelasse ou rejeitasse a proposta antes do reenvio, a chave antiga devolvia a proposta encerrada. A tela anunciava o envio sem que houvesse pendência nova.

## P1.2 O que mudou

Sem migração nova: a RPC `approval_submit_intent` da B-18 já aceitava lançamentos.

- **Envio (`src/features/finance/api.ts`, `useCreateEntry`):**
  - a proposta usa `approval_submit_intent`, que informa na mesma transação se a chave criou a proposta ou a reencontrou, e em que situação;
  - proposta reencontrada **cancelada ou rejeitada**: o envio segue com uma chave nova;
  - proposta reencontrada **aprovada**: nada é reenviado, porque o lançamento já existe e um novo envio poderia virar um lançamento em dobro. O diálogo avisa "Este lançamento já tinha sido enviado e aprovado pelo gestor. Nada novo foi criado.";
  - a cadeia de chaves encerradas é seguida por no máximo 3 renovações, e cada resposta é avaliada.
- **Sessão de origem:**
  - capturada no início do envio, antes dos comprovantes (`originSession`);
  - comprovantes e todas as RPCs, inclusive a confirmação direta do gestor, usam essa credencial;
  - se a conta da aba mudar antes do envio ou antes de uma renovação, nada mais é enviado.
- **Registro de intenções (`src/lib/intent-keys.ts`, `src/features/finance/intents.ts`):**
  - cada chave encerrada tem uma única sucessora, a mesma para todas as retomadas;
  - uma resposta atrasada só encerra a intenção se ela ainda estiver na chave respondida;
  - a renovação mantém os mesmos comprovantes no cache;
  - uma geração, trocada a cada troca de usuário, impede que um envio antigo use ou repovoe o cache de comprovantes da conta atual.
- **Diálogo (`src/features/finance/EntryDialog.tsx`):** captura a geração e a sessão, passa a renovação com os comprovantes e encerra só a tentativa confirmada.

## P1.3 Testes executados

| Camada | Resultado |
|---|---|
| Unidade (`--project unit`) | 365/365. Numa das execuções intermediárias houve 1 falha que não se repetiu nas 12 seguintes; **o teste não foi identificado** e a falha fica registrada assim. |
| Lint e tipos | Sem erros (4 avisos anteriores, fora da B-24) |
| Integração (isolado) | 114/114, incluindo 4 casos novos: proposta rejeitada e cancelada reencontradas com a chave antiga, chave nova reutilizando o comprovante, proposta aprovada sem duplicar o lançamento, chave de outra pessoa |
| E2E (isolado): Financeiro, intenções, aprovações, Visão geral | 20/20 |
| pgTAP | Não executado: não há mudança no banco |

Antes da integração, o Docker foi reiniciado e o contêiner das funções do Supabase não voltou sozinho. A primeira execução falhou por isso (37 testes com 503). O isolado foi recriado sem perder dados, e a demonstração teve só esse contêiner religado.

## P1.4 Revisão independente (Codex, `adversarial-review`): 3 de 3 ciclos

| Ciclo | Apontamento | Severidade | Tratamento |
|---|---|---|---|
| 1 | Retomadas simultâneas renovavam a chave cada uma por conta própria | Alta | Corrigido: sucessora única por chave encerrada |
| 1 | Sessão capturada depois dos comprovantes | Alta | Corrigido: sessão capturada no início e usada em tudo |
| 2 | Resposta atrasada apagava a chave de uma proposta mais nova | Alta | Corrigido: encerramento só na chave respondida |
| 2 | Envio antigo repovoava o cache de comprovantes após troca de conta | Média | Corrigido: geração das intenções |
| 2 | Resposta da última renovação descartada | Média | Corrigido: cada resposta é avaliada |
| 3 | Retomada que renova depois de outra concluir perdia o comprovante e a chave sucessora | Alta | **Corrigido sem nova revisão** (limite de ciclos): a renovação mantém os comprovantes no cache; teste em `intents.test.ts` |

Não houve apontamento descartado.

## P1.5 Para decisão do responsável

1. **Correção do ciclo 3 sem revisão do Codex:** aceitar com os testes apresentados, ou pedir outra forma de revisão.
2. **B-25 (nova, proposta):** as propostas de óbito, adoção e publicação (B-18) têm a mesma fragilidade de retomadas simultâneas que a B-24 corrigiu no Financeiro. No backend, pendências críticas incompatíveis para o mesmo animal não coexistem, o que limita o efeito. Corrigir agora ou deixar registrada.
3. **Integração:** quando validada, a branch vai à `develop` por PR, como na E6.

## P1.6 Decisões do responsável (09/12/2026)

- **B-24 aprovada** no commit `b938dc8`.
- **Correção do ciclo 3 (preservação do comprovante) aceita** com base no teste específico e nas baterias executadas, com a ressalva de que ficou sem nova revisão independente.
- **Falha unitária intermediária:** mantida registrada como não identificada.
- **Integração:** push da `feat/e7-b24-financeiro`, PR para a `develop` e merge autorizados, depois de conferir o diff e as verificações do PR.
- **B-25:** registrada separadamente para avaliação na E7, antes do piloto. A avaliação deve mostrar o efeito para o voluntário: se as tentativas simultâneas preservam a proposta correta e qual mensagem aparece. A prioridade será decidida depois disso; a correção não está autorizada.

# Parte 2: avaliação da B-25 (09/12/2026)

Autorizada pelo responsável para decidir a prioridade. Nenhuma mudança no produto.

## P2.1 Como foi avaliado

- **Banco real (Supabase isolado):**
  - para óbito, adoção e publicação, a sequência de chaves que a tela gera hoje foi reproduzida com o token de uma voluntária;
  - as mensagens são as que a tela mostraria para cada resposta (`toAppError`).
- **Tela (teste de unidade):**
  - o registro de intenções e o envio reais (`useIntentKey` e `useSubmitApproval`), com dois formulários montados para o mesmo animal e o mesmo conteúdo;
  - as respostas do banco usadas são as observadas no isolado.
- **Testes de avaliação:** não foram versionados. Ficaram fora do repositório, como evidência local.
- **Demonstração:** intacta antes e depois (9 animais, 3 contas, 16 objetos, 9 lançamentos). O isolado foi repovoado ao final.

## P2.2 Cenário avaliado: duas retomadas simultâneas na mesma aba

Pré-condições, todas necessárias:
1. a confirmação de um envio se perde;
2. o gestor rejeita ou cancela a proposta;
3. o voluntário reenvia o mesmo conteúdo duas vezes ao mesmo tempo (por exemplo, sai da ficha com o envio em andamento, volta e envia de novo).

| | Óbito | Adoção | Publicação |
|---|---|---|---|
| Chaves que a tela gera | duas novas e diferentes | duas novas e diferentes | duas novas e diferentes |
| Propostas pendentes ao final | 1, com o conteúdo enviado | 1, com o conteúdo enviado | 1, com o conteúdo enviado |
| Tentativa que chega primeiro | "Comunicação enviada. A exposição pública foi suspensa até a decisão do gestor." | "Proposta de adoção enviada para aprovação do gestor." | "Proposta enviada para aprovação do gestor." |
| A outra tentativa | "Já existe uma pendência incompatível para este animal. Aguarde a decisão ou cancele-a." | a mesma mensagem | a mesma mensagem |

**Efeito para o voluntário:**
- **A proposta correta é preservada e não há duplicidade:** o banco recusa a segunda (RN-14).
- **A mensagem engana:** a pendência "incompatível" é a própria proposta que ele acabou de enviar.
- Se a tentativa bem-sucedida foi a do formulário que ele deixou para trás, ele pode ver **só** a mensagem de erro.
- Um novo envio do mesmo conteúdo mostra a mesma mensagem enquanto a proposta estiver pendente, porque a tela guarda a chave da tentativa recusada.

## P2.3 Observação ligada: confirmação perdida e proposta já aprovada

Este caso não exige simultaneidade: basta um reenvio depois da aprovação. A tela faz um novo envio com chave nova (na B-24, o Financeiro deixou de fazer isso).

| | Óbito | Adoção | Publicação |
|---|---|---|---|
| Resultado no banco | recusado, sem nova proposta | recusado, sem nova proposta | recusado, sem nova proposta |
| Mensagem | "O animal não está mais em acompanhamento." | "O animal não está mais em acompanhamento." | "Os dados foram alterados por outra pessoa. Recarregue e tente novamente." |

Também não há duplicidade, mas a mensagem não diz que a proposta do voluntário foi aprovada.

## P2.4 Leitura e proposta de prioridade

- **Integridade:** sem risco. Em todos os casos sobra no máximo uma proposta, com o conteúdo certo, e nenhum efeito é aplicado em dobro.
- **Experiência:** a mensagem pode enganar o voluntário em situações raras. Ele pode achar que algo deu errado, ou que outra pessoa abriu uma pendência.
- **Correção possível, pequena e já testada na B-24:**
  - aplicar a `useIntentKey` a sucessora única por chave encerrada e o encerramento condicionado à chave (`src/lib/intent-keys.ts`);
  - não reenviar quando a proposta reencontrada já estiver aprovada, mostrando que ela já foi aprovada.
- **Sugestão:** prioridade **baixa a média**. Não bloqueia o piloto. Pode entrar antes dele, se houver folga, junto com os acertos técnicos. A decisão é do responsável.

## P2.5 Ocorrência durante a avaliação

Numa execução da integração completa, rodada junto com os testes de avaliação, o teste existente "envios concorrentes com a mesma chave geram um único lançamento (gestor) e uma única pendência (voluntário)" estourou o tempo de 30 s. Repetido junto com o arquivo do Financeiro, passou (33/33). Fica registrado como ocorrência que passou na repetição, com a carga simultânea como hipótese (não confirmada), sem mudança no produto.

## P2.6 Decisão do responsável (09/12/2026)

- **Avaliação da B-25 aceita.**
- **Prioridade: média, de usabilidade.** Nos casos testados, a proposta correta foi preservada, mas a mensagem pode induzir o voluntário a cancelar um pedido válido.
- **Situação:** a B-25 permanece aberta e não bloqueia o piloto. Se houver folga antes do piloto, será retomada em alteração separada.
- **Timeout do Financeiro (P2.5):** registrado como ocorrência que passou na repetição, com a carga como hipótese.
- **Integração:** o registro da avaliação vai à `develop` por PR, depois de conferir que o diff contém só a documentação prevista.

# Parte 3: B-12 e B-13 (09/12/2026)

Branch `feat/e7-b12-b13`, criada a partir da `develop` (`001fc35`). Mesmas restrições da Parte 1: só dados fictícios, testes só no Supabase isolado, demonstração conferida antes e depois de cada execução destrutiva e intacta em todas, nenhum acesso remoto.

## P3.1 O que mudou

- **B-12 (origens CORS):**
  - `supabase/functions/_shared/origins.ts` deixa de aceitar o nome antigo `TEAM_ADMIN_ALLOWED_ORIGINS`; só `APP_ALLOWED_ORIGINS` é lida.
  - Sem a variável, valem só as origens locais de desenvolvimento, ou seja, quem usava o nome antigo passa a ter acesso negado fora do ambiente local até renomeá-lo.
  - `docs/08` §2.2 e nova §2.8 atualizadas.
- **B-13 (motivo fora da auditoria):** migração `20261209000100_team_status_history.sql`.
  - Cria `app_private.profile_status_history`, append-only, com RLS e sem acesso dos papéis da API.
  - `team_set_active` grava o motivo livre só nesse histórico; a auditoria guarda `{active, history_id}` e `reason` nulo, como na E2 (RN-15, 05 §7).
  - `audit_list` mostra ao gestor o motivo lido do histórico referenciado, só para eventos de ativação do mesmo perfil.
  - Eventos anteriores à migração conservam o motivo gravado na própria auditoria, que é append-only e não foi alterada.
  - Assinaturas, dono e permissões das funções mantidos; a tela de Auditoria não mudou.

## P3.2 Testes executados (Supabase isolado)

- **pgTAP:** 326/326, com 10 casos novos em `01_identity_security`:
  - motivo só no histórico, na desativação e na reativação;
  - histórico append-only e inacessível aos papéis da API;
  - evento no formato legado preservado;
  - lista sem duplicação.
- **Unitários:** 364/364. Os dois casos do nome antigo viraram um só, que confirma a recusa.
- **Integração:**
  - **Rodada completa final:** 114/115, com um caso novo em `identity.test.ts`. A falha foi um tempo esgotado (30 s) no caso de envios concorrentes do formulário público, em `portal.test.ts`, que não usa nada do que mudou.
  - **Rodadas anteriores, com a máquina sob carga:** tempos esgotados em `bundle` e `portal`, e uma falha do Auth local ao criar usuário de teste.
  - **Repetidos isoladamente:** `portal` e `bundle` com 20/20, e convite com 4/4.
- **E2E:** identidade e acessibilidade com 15/15 na rodada final. As anteriores falharam por espera esgotada, com a tela em "Carregando…", com 0,3 a 0,8 GB de memória livre.
- **Lint e tipos:** sem erros.

## P3.3 Revisão independente (Codex, `adversarial-review`): 2 ciclos

- **Ciclo 1:** um apontamento médio. Os testes cobriam só uma desativação nova: não protegiam o motivo legado nem a reativação. Corrigido com os casos de pgTAP acima.
- **Ciclo 2:** aprovado, sem apontamentos.

## P3.4 Para decisão do responsável

- **Ocorrência:** tempo esgotado no teste de concorrência do portal, na rodada completa, com a máquina com pouca memória livre. A hipótese é a carga. O mesmo arquivo passou isoladamente.
- **Efeito da B-12 numa instalação existente:** quem tiver só `TEAM_ADMIN_ALLOWED_ORIGINS` configurada precisa renomeá-la. Ainda não há ambiente configurado fora do local.

# Parte 4: A-07 e C-08, limpeza de arquivos órfãos (10/12/2026)

Branch `feat/e7-a07-orfaos`, criada a partir da `develop` (`c29f0eb`). Mesmas restrições das partes anteriores: só dados fictícios, testes só no Supabase isolado, demonstração conferida antes e depois de cada execução destrutiva e intacta em todas, nenhum acesso remoto.

## P4.1 O que mudou

- **Migração `20261210000100_storage_cleanup.sql`:**
  - **Registro da limpeza:** planos e itens em tabelas técnicas, sem dado pessoal, com RLS e sem acesso dos papéis da API. Nada é apagado delas.
  - **Funções do operador:** simular, listar em páginas, reservar em lotes, tentar de novo, relatar e encerrar. Só a chave de servidor executa.
  - **O que é órfão** (docs/08 §5.1):
    - foto sem registro;
    - comprovante sem registro, ou nunca vinculado e não citado por nenhuma pendência (C-08);
    - qualquer objeto da marca que não seja o logotipo atual.
  - **Corrida com envios:** trava por caminho compartilhada com o registro de foto, comprovante e logotipo. O caminho reservado é recusado pelo registro, e o comprovante reservado não pode ser vinculado nem citado.
  - **Funções substituídas:** as três de registro e a validação dos comprovantes. O corpo é o mesmo, só com a trava e a recusa acrescentadas.
- **Script do operador:** `scripts/admin/storage-cleanup.mjs` (`npm run admin:storage-cleanup`), com a biblioteca `storage-cleanup-lib.mjs`.
  - A simulação não remove nada.
  - A execução exige `--confirm` e remove pela API do Storage, nunca por DELETE direto.
- **Auditoria:** registra a simulação, cada reserva e cada encerramento, com rótulos em português na tela de Auditoria.
- **Guia de instalação:** nova §5.1 e acréscimo na §2.8.

## P4.2 Testes executados (Supabase isolado)

- **pgTAP:** 374/374, com 48 casos novos em `09_storage_cleanup`.
- **Unitários:** 365/365.
- **Integração:** 122/122, com 7 casos novos em `storage-cleanup.test.ts`:
  - remoção real pela API do Storage;
  - plano com 1.005 itens;
  - execução interrompida;
  - lote só de itens mantidos;
  - duas sessões travando em ordens inversas;
  - plano vencido com um executor anterior parado.

  O caso das ordens inversas falha com a ordem antiga das travas; isso foi conferido.
- **Comandos do operador:** simulação, recusa sem `--confirm`, recusa de carência inválida e execução, rodados no stack isolado.
- **Lint e tipos:** sem erros.
- **Ocorrência:** numa rodada intermediária, com o código do ciclo 1, o teste de envios simultâneos do portal esgotou o tempo de novo (o mesmo da Parte 3). As rodadas seguintes passaram.

## P4.3 Revisão independente (Codex, `adversarial-review`): 3 de 3 ciclos

- **Ciclo 1:** três apontamentos, todos corrigidos.
  - **Grave:** limite de 1.000 linhas da API na listagem e na execução. Corrigido com paginação e lotes.
  - **Médio:** execução sem auditoria se o processo caísse. Corrigido com auditoria na reserva e retomada.
  - **Médio:** ordem de travas diferente da dos envios financeiros. Corrigido com ordem crescente por id do comprovante.
- **Ciclo 2:** três apontamentos médios, todos corrigidos.
  - Lote só de itens mantidos encerrava a execução cedo.
  - Registro concorrente podia mudar a ordem das travas.
  - Retomada após o vencimento do plano.
- **Ciclo 3:** dois apontamentos, corrigidos **sem nova revisão** (limite atingido).
  - **Grave:** liberar reservas de plano vencido podia deixar um executor parado apagar um arquivo que voltou a ser referenciado. Correção: reservas nunca são liberadas. Seguem bloqueadas e removíveis, e o vencimento só impede reservas novas.
  - **Médio:** planos sobrepostos podiam travar caminhos em ordens diferentes. Correção: uma reserva por vez em toda a instalação (trava global).

## P4.4 Para decisão do responsável

- **Correções do ciclo 3 sem revisão do Codex:** o ciclo 3 foi o último. Pela regra de colaboração, a etapa só se encerra com decisão do responsável.
- **Divergência entre os ciclos 2 e 3:**
  - **Ciclo 2:** pediu que um plano vencido não removesse mais nada sem nova aprovação.
  - **Ciclo 3:** mostrou que liberar as reservas, como resultado disso, pode apagar um arquivo referenciado.
  - **Prevaleceu a segurança dos dados:** itens já reservados dentro do prazo, depois de revalidados, seguem para remoção mesmo após as 24 h. Ninguém pôde referenciá-los desde a reserva. Só itens ainda não reservados exigem nova simulação.
- **Propostas técnicas para validação:**
  - **Carência:** de 24 a 8.760 h, com padrão de 168 h (7 dias).
  - **Validade do plano:** 24 h para reservar.
  - **Comprovantes de pendências recusadas ou canceladas:** são mantidos, por fazerem parte do histórico.
  - **Agendamento:** manual, aceito pelo 08 §5.
- **Pendências do T12:** teste no piloto com backup e restauração, que depende da autorização própria do piloto.

## P4.5 Decisões do responsável (10/12/2026) e acréscimo pedido

- **Correções do ciclo 3 aceitas** (commit `a16a8bb`), com o registro de que ficaram sem nova revisão independente.
- **Aprovados:**
  - carência padrão de 7 dias, ajustável;
  - validade de 24 h para novas reservas;
  - preservação dos comprovantes de propostas recusadas ou canceladas.
- **Pedido: retomada após o vencimento coberta por teste.** Cobertura no pgTAP `09_storage_cleanup`, seção 7b, e na integração (`storage-cleanup.test.ts`, caso "plano vence com um executor anterior parado"):
  - arquivo com reserva válida e sem vínculo é processado;
  - item ainda não reservado fica de fora e só volta numa nova simulação.
- **Lacuna encontrada e corrigida: reserva com referência.** Um item reservado com referência ainda seria removido sem nova conferência.
  - **Correção:** todo item reservado, de plano válido ou vencido, é conferido de novo antes de ir à remoção (`storage_path_referenced`). Com referência, o arquivo é preservado, continua bloqueado, fica registrado como falha por referência (`reference_found`) e a preservação é auditada.
  - **Testes:** 6 casos novos no pgTAP (380/380 no total). Unitários 365/365 e integração 122/122, no isolado.
  - **Revisão:** este acréscimo também não passou por revisão do Codex, cujo limite de ciclos já tinha sido atingido.
- **Piloto:** a execução da limpeza fica para autorização própria, com simulação conferida e restauração testada dos arquivos e de seus vínculos.

# Parte 5 — Avaliação dos arquivos armazenados (B-21)

Autorizada pelo responsável em 10/12/2026 ("Pode seguir"), na branch `feat/e7-b21-avaliacao`, a partir da develop `cc33232`.

## P5.1 O que foi feito

- **Rotina somente leitura** (`scripts/admin/storage-audit-lib.mjs` e `scripts/admin/storage-audit.mjs`; comando `npm run admin:storage-audit`; docs/08 §2.6):
  - aplica aos objetos dos três buckets a mesma validação das funções de envio, com os mesmos limites e a mesma escolha entre PDF e imagem dos comprovantes;
  - confere também se a extensão do caminho bate com o tipo real;
  - não grava nada no Storage nem no banco.
- **Relatório:** traz só bucket, caminho, tamanho e código.
  - Caminhos fora do formato da aplicação viram referência opaca.
  - Erros da API viram mensagens fixas.
  - O arquivo JSON só é gravado fora do repositório, num arquivo novo.
- **`image.ts`:** o construtor de `BitReader` deixou de usar propriedades de parâmetro, para o Node carregar o arquivo direto do TypeScript. O comportamento é o mesmo: 95 testes da validação de imagem e as integrações de envio passaram.

## P5.2 Testes (Supabase isolado, dados fictícios, demonstração intacta)

- **Integração `tests/integration/storage-audit.test.ts`, 3 testes:**
  - os resultados por caso: válidos, metadado, extensão trocada, PDF com conteúdo ativo, tipo não suportado e caminho com aparência de dado pessoal mostrado só como referência opaca;
  - nenhuma escrita: mesmos objetos, tamanhos e datas, e nenhum evento novo de auditoria;
  - a paginação da própria rotina com remoção concorrente confirmada entre páginas;
  - a recusa sem a chave de servidor.
- **Comando no isolado:** saída na tela e relatório fora do repositório. Recusados:
  - bucket inválido;
  - arquivo existente;
  - junção do Windows para dentro do repositório;
  - nome iniciado por `..`;
  - destino no checkout principal;
  - Git fora do PATH;
  - chave publicável.
- **Bateria completa, depois das correções do ciclo 3:**
  - unitários 365/365;
  - integração 125/125;
  - lint e tipos sem erros (4 avisos anteriores).
  - Sem migração: o pgTAP não foi afetado e não foi reexecutado.

## P5.3 Revisão do Codex (adversarial-review), 3 de 3 ciclos

- **Ciclo 1, 4 apontamentos, corrigidos:**
  - caminhos arbitrários no relatório, resolvido com a referência opaca;
  - proteção textual do `--output`, resolvida com caminhos reais e criação exclusiva;
  - paginação por deslocamento podia pular objetos, resolvida com cursor;
  - chave sem acesso gerava relatório vazio, resolvido com a confirmação do acesso administrativo.
- **Ciclo 2, 2 apontamentos, corrigidos:**
  - destino no checkout principal quando a rotina roda numa worktree;
  - o teste de concorrência não passava pela rotina.
- **Ciclo 3, 2 apontamentos, corrigidos sem nova revisão independente** (limite de ciclos):
  - recusar o `--output` quando o Git não confirma a raiz do checkout;
  - o teste confirma que a remoção concorrente aconteceu.
- **Decisão do responsável (10/12/2026):** aceitou as duas correções do ciclo 3 sem nova revisão independente e autorizou publicar a branch.

# Parte 6 — Limite de pedidos das fotos do portal e do logotipo (B-19)

Decisão do responsável (10/12/2026): 120 chamadas de fotos e 60 de logotipo por endereço a cada 10 minutos, valores iniciais; contagens independentes entre si e do formulário; sem limite global nessas duas funções; valores ajustáveis por SQL. Branch `feat/e7-b19-limites`, a partir da develop `4f7bd31`.

## P6.1 O que foi feito

- **Migração `20261211000100_portal_asset_rate_limits.sql`:**
  - regras `photos_origin` e `logo_origin` na tabela de regras existente;
  - função `portal_asset_rate_hit(tipo, endereço)`, só para a chave de servidor, com o endereço pseudonimizado pelo mesmo HMAC; sem regra, o pedido é recusado;
  - `portal_rate_hit` (formulário) passa a ler só as próprias regras;
  - a retenção curta passou para `public_rate_limits_expire()`: lote de até 100 janelas vencidas, por índice, pulando linhas travadas, sem prender um fluxo à limpeza de outro.
- **Funções:**
  - `portal-photos` conta toda chamada antes de ler o corpo;
  - `institution-brand` conta só a leitura pública;
  - acima da cota, a resposta é 429; se a contagem falhar, 503;
  - sem endereço do proxy, um aviso de log sem dado pessoal ajuda a conferência do piloto.
- **Portal:** sem mudança. Com 429, os cards e a capa aparecem sem foto, o cabeçalho sem o logotipo, e a navegação segue (verificado no e2e).
- **Guia:** docs/08 §2.8 traz valores, comportamento e o comando de ajuste. O registro de continuidade (B-19 e A-08) traz a conferência do piloto.

## P6.2 Testes (Supabase isolado, dados fictícios, demonstração intacta)

- **pgTAP `10_portal_asset_rate_limit` (17 casos):**
  - valores iniciais e ausência de regra global;
  - permissões;
  - cota de fotos esgotada sem bloquear o logotipo nem o formulário;
  - endereços com cotas próprias;
  - período seguinte;
  - ajuste por SQL e ausência de regra;
  - limpeza em lote.
- **Integração (`portal.test.ts`, bloco B-19, 5 testes):**
  - fotos com 429 após a cota, logotipo e formulário seguem e as fotos voltam após o período;
  - cota própria do logotipo, que a leitura da equipe não consome;
  - pedido inválido conta;
  - só HMAC, sem contagem global;
  - linha vencida travada em outra sessão não segura nenhum dos três fluxos. Confirmado que esse teste falha com a limpeza antiga.
- **E2E (`portal.spec.ts`):** portal navegável com 429 nas fotos e no logotipo.
- **Bateria final:**
  - pgTAP 397/397;
  - unitários 365/365;
  - integração 130/130;
  - e2e do portal 8/8;
  - lint e tipos sem erros (4 avisos anteriores).
  - Antes da última correção de teste, o e2e completo passou 56/56 com as cotas padrão.

## P6.3 Revisão do Codex (adversarial-review), 3 de 3 ciclos

- **Ciclo 1:**
  - limpeza acoplada entre os fluxos, corrigida;
  - origem ausente vira cota compartilhada: não aplicado, ver P6.4.
- **Ciclo 2:** o teste de concorrência podia passar sem a trava. Corrigido, e conferido que o teste detecta a regressão.
- **Ciclo 3:** o teste não detectava se a leitura da equipe consumisse a cota pública. Corrigido (ordem das leituras), sem nova revisão independente por causa do limite de ciclos.

## P6.4 Divergência para decisão do responsável: origem ausente

- **Situação:** se o proxy não entregar o endereço do visitante, as chamadas sem endereço dividem uma única cota por recurso. Depois de 120 fotos ou 60 logotipos, os demais visitantes nessa condição recebem 429 até o período seguinte.
- **Posição do Codex:** isso contraria a ideia de cota por endereço, e a função deveria responder 503 nesse caso.
- **Posição adotada:**
  - manter o comportamento já registrado em C-12 para o formulário;
  - responder 503 tiraria fotos e logotipo de todos os visitantes sempre que o proxy falhasse;
  - a falha passa a gerar aviso no log;
  - a origem entregue pelo proxy é conferida no piloto (A-08) antes de liberar o portal.
- **Decisão do responsável (10/12/2026):** B-19 aprovada no commit `90c8b05`.
  - Sem endereço informado pelo proxy, mantém-se uma cota compartilhada para as fotos e outra para o logotipo.
  - No piloto, conferir com que frequência o endereço vem ausente e se visitantes no Wi-Fi da instituição recebem 429 durante o uso normal.
- **Correção do ciclo 3 aceita:** o teste confere que a leitura do logotipo pela equipe preserva a cota pública. Ele passou na bateria final (integração 130/130), e a alteração ficou sem nova revisão independente.

# Parte 7 — Conferência dos critérios de aceite T01–T13

- **Autorização:** dada pelo responsável em 10/12/2026 ("Pode seguir").
- **Matriz completa:** docs/17-matriz-de-aceite.md, com as evidências por cenário, as lacunas e o resultado das baterias no commit `98e0d69`.
- **Baterias** (todas passaram):
  - build;
  - unitários 365/365;
  - pgTAP 397/397;
  - integração 130/130;
  - e2e 56/56;
  - e2e da PWA 6/6.
- **Situação dos critérios:**
  - **cobertos:** T02, T03, T04, T05, T08 e T09;
  - **parciais:** T01, T06, T07, T10, T11, T12 e T13. As lacunas estão listadas na matriz.
- **T06:** a repetição depois de 24 h é requisito de aceite (07 §5).
- **T11:** os testes manuais da E6 (P4.10 e P4.11) estão vinculados à matriz.
- **Relato do responsável sobre o Android (10/12/2026):** registrado na matriz. O zoom do Chrome em 150% ampliou a Visão geral, com o menu e o seletor de mês utilizáveis. A fonte do sistema não teve efeito perceptível no app. A confirmação falada após o envio segue sem teste manual.
- **Testes:** nenhum foi alterado nesta parte. Os testes direcionados para as lacunas dependem de autorização do responsável.
- **Ajustes pedidos pelo responsável (10/12/2026), antes da publicação:**
  - T11 vinculado aos testes manuais P4.10 e P4.11 da E6, com o que foi observado no Android;
  - a confirmação falada depois do envio segue pendente de teste manual;
  - relato do responsável sobre fonte do sistema e zoom do Chrome no Android registrado na matriz (T11);
  - T06: a repetição depois de 24 h é requisito de aceite.

# Parte 8 — Testes das lacunas de aceite (branch `test/e7-lacunas-aceite`)

- **Autorização:** dada pelo responsável em 10/12/2026, para cinco testes no Supabase isolado, em branch separada. Nenhuma mudança de produto.

## P8.1 Testes escritos

- **T07, auditoria** (pgTAP `11_acceptance_gaps.test.sql`): falha da gravação da auditoria desfaz o cadastro (com controle); DELETE e TRUNCATE recusados, inclusive para o dono do banco.
- **T06, repetição depois de 24 h** (integração `finance.test.ts` e pgTAP 11):
  - o mesmo envio devolve o mesmo resultado, para lançamento direto, proposta, proposta aprovada e estorno;
  - um novo lançamento legítimo, com o mesmo valor e a mesma descrição, mas com chave nova, é aceito;
  - a limpeza real da janela pública apaga só a chave pública vencida.
- **T01, expiração do token** (integração `token-expiry.test.ts`): teste rápido com as declarações do token real reassinadas como vencidas, com controle válido; teste lento opcional que espera o token real vencer.
- **A-10, paginação:** unidade `pagination.test.tsx` e integração da lista financeira.
- **Apoio:** `tests/support/local-sql.ts` passou a usar sempre o contêiner do isolado e a recusar antes de abrir sessão se ele não publicar a porta 55322. `local-supabase.ts` expõe o segredo do stack local só para o teste de token, sem imprimi-lo.

## P8.2 Falha de produto encontrada (não corrigida)

- **O quê:** `institution-brand` responde 500 a token vencido ou inválido, em vez de 401.
- **Causa:** a função dispensa a verificação de JWT do gateway, porque também serve o logotipo público, e não mapeia a recusa do PostgREST (`PGRST303`, `PGRST301`).
- **Impacto:**
  - não há exposição de dados: o acesso continua negado;
  - no painel, o logotipo só deixa de aparecer;
  - ao enviar um logotipo com a sessão vencida, a pessoa vê "erro inesperado" em vez de "sessão expirada";
  - o servidor registra a recusa como falha de RPC (ruído no monitoramento);
  - na prática é raro, porque o cliente renova o token antes de vencer.
- **Correção possível:** mapear esses códigos para 401 na função. Não foi feita: aguarda decisão do responsável (B-26).
- **No teste:** o requisito 401 está como falha esperada (`it.fails`), e um teste normal confere a recusa atual com 500.

## P8.3 Execuções (isolado; demonstração intacta antes e depois de cada uma)

- **Unidade:** 372/372 (45 arquivos).
- **Lint:** sem erros (4 avisos anteriores).
- **Tipos:** sem erros.
- **Build:** sem erros (antes dos ciclos do Codex, que só alteraram testes).
- **pgTAP:** 411/411 (11 arquivos).
- **Integração, versão final:** 138 aprovados, 1 falha esperada e 1 pulado (o teste lento).
- **Teste lento do token** (`RUN_SLOW_TOKEN_EXPIRY=1`):
  - primeira execução reprovada por erro do teste: esperou só 5 s depois do vencimento, e o PostgREST 16 ainda aceitou o token (tolerância de cerca de 30 s);
  - a espera foi corrigida para 45 s, e a segunda execução passou (969 s).
- **E2E e e2e da PWA:** não reexecutados. Esta branch não altera o produto.
- **Interrupções intermitentes:** em 3 das 8 execuções da integração, testes não alterados por esta branch pararam por tempo (30 s). Foram casos de concorrência em `animals`, `portal` e `finance`, e o login de `reports`, cada vez em testes diferentes. A execução seguinte passou inteira. A causa não foi investigada.
  - Uma dessas execuções usava a primeira versão do `localSql`, que chamava `supabase status`.
  - Outra correu depois de a troca ter sido desfeita, com falhas em testes que não usam `localSql`.

## P8.4 Ciclos do Codex

- **Ciclo 1:** 5 apontamentos, todos corrigidos.
  - **[alto]** o SQL administrativo podia abrir sessão no contêiner da demonstração quando a pasta de execução diferia de `SUPABASE_WORKDIR`.
  - **[médio]** a repetição de 24 h não exercitava a limpeza real da janela pública e não conferia as linhas envelhecidas.
  - **[médio]** o teste do token aceitava qualquer falha como recusa.
  - **[médio]** a paginação usava a própria RPC como referência.
  - **[baixo]** o clique em Anterior podia passar sem disparar o retorno.
- **Ciclo 2:** 2 apontamentos, ambos corrigidos.
  - **[médio]** a paginação não exercitava as três chaves de ordenação nem o empate entre páginas.
  - **[médio]** o teste do logotipo deixava o arquivo no bucket.
  - O Codex confirmou as correções do ciclo 1 e a ausência de vazamento de estado no pgTAP.
- **Ciclo 3:** 1 apontamento, corrigido **sem nova revisão**, porque o limite de ciclos foi atingido.
  - **[médio]** a limpeza do logotipo podia ser interrompida por uma falha na preparação.
  - Correção: a limpeza fica registrada antes do envio e tenta desvincular e apagar o arquivo em etapas independentes.
  - A integração passou com a correção, e o bucket ficou vazio.
- **Descartados:** nenhum.

## P8.5 Decisões do responsável (10/12/2026)

- **Correção do ciclo 3 aceita**, com a ressalva de que ficou sem nova revisão do Codex.
- **Teste lento de expiração:** passou em execução separada (`RUN_SLOW_TOKEN_EXPIRY=1`, 969 s). Ele não faz parte da bateria nem do CI.
- **Timeouts intermitentes da integração:** a causa continua em aberto.
- **Publicação:** autorizados o push desta branch e o PR para a develop, depois da integração da branch de documentação.
- **B-26:** correção autorizada em PR separado.
- **Mantidos para esta rodada:**
  - T10: funcionalidade ausente, com decisão de escopo pendente;
  - T13: aguardando a confirmação de titularidade e a autorização específica para a MIT;
  - e-mail real, proxy, backup e restauração: no piloto.

# Parte 9 — Correção da B-26 (branch `fix/b26-institution-brand`)

- **Autorização:** dada pelo responsável em 10/12/2026, em PR separado.
- **Correção** (`supabase/functions/institution-brand/index.ts` e o novo `_shared/session.ts`):
  - chamadas com a sessão do usuário (`institution_logo_staff`, `institution_logo_check`, `institution_logo_set`): a recusa da sessão pelo PostgREST (`PGRST301`, `PGRST302`, `PGRST303`) vira 401 `not_authenticated`;
  - leitura pública com a credencial do servidor (`portal_logo`): mantém 5xx e registro no log;
  - sessão recusada no registro, depois do envio ao Storage: o arquivo novo é removido.
- **Testes:**
  - a falha esperada (`it.fails`) foi trocada por verificações de regressão em `token-expiry.test.ts`, bloco "institution-brand (B-26)";
  - unidade `session-rejection.test.ts`: reconhecimento dos códigos de sessão recusada.
- **Execuções (isolado; demonstração intacta):**
  - unidade 374/374;
  - integração 141 aprovados e 1 pulado (o teste lento);
  - build e lint sem erros.
- **Testes de mutação** (função alterada só no isolado, com o runtime de funções reiniciado):
  - sem o mapeamento para 401, os dois testes de 401 falham;
  - sem a remoção do arquivo, o teste do registro recusado falha.
- **Observação:** o runtime de funções local mantém a versão anterior em cache. Sem reiniciá-lo, a primeira mutação não teve efeito.
- **Ciclos do Codex:**
  - **Ciclo 1:** 3 apontamentos, corrigidos.
    - O 401 se aplicava também à credencial do servidor.
    - O arquivo ficava órfão quando a sessão era recusada no registro.
    - A limpeza do teste podia apagar um logotipo anterior.
  - **Ciclo 2:** 1 apontamento, corrigido. A unidade da compensação não provava o comportamento da função. Ela foi trocada por um teste do fluxo real, com um gatilho temporário no isolado.
  - **Ciclo 3:** 1 apontamento, corrigido **sem nova revisão**, porque o limite de ciclos foi atingido. A instalação do gatilho temporário passou a ser atômica e a ficar dentro do bloco de limpeza, que confere a remoção.
- **Decisão do responsável (10/12/2026):** aceitou a correção do ciclo 3 sem nova revisão do Codex. O PR #14 foi integrado à develop (merge `1c8a797`), e as branches das Partes 7 a 9 foram excluídas do GitHub depois da conferência de que suas pontas estavam na develop.
- **Limite:** as funções de fotos e de comprovantes não foram alteradas. A recusa da sessão no registro, depois do envio, continua tratada nelas como resultado ambíguo, e o arquivo fica para a limpeza de órfãos.

# Parte 10 — T12: paginação e medição em volume (branch `docs/e7-t12-volume`)

Só avaliação e medição. Nenhum código de produto ou teste foi alterado.

## P10.1 Listas: paginação no servidor ou carga completa

Levantamento feito no catálogo do banco isolado (funções que devolvem conjuntos e têm `p_limit`/`p_offset`) e nas chamadas do cliente (`src/features/**/api.ts`).

| Lista | Tela | Como carrega |
|---|---|---|
| `animal_list` | Animais | página de 20 no servidor |
| `finance_entry_list` | Financeiro | página de 20 no servidor |
| `approval_list` | Pendências | página de 20 no servidor |
| `adoption_request_list`, `adoption_list` | Adoções | página de 20 no servidor |
| `audit_list` | Auditoria | página no servidor |
| `portal_showcase` | Portal público (vitrine) | página no servidor |
| `dashboard_attention_animals` | Visão geral | limite de 6, com continuação por cursor |
| `health_event_list` | Ficha do animal, aba Saúde | **tudo do animal** |
| `animal_history_list` | Ficha do animal, aba Histórico | **tudo do animal** |
| `animal_photo_list` | Ficha do animal, fotos | tudo do animal |
| `team_list` | Equipe | **toda a equipe** |
| `finance_category_list` | Financeiro, Configurações | todas as categorias |
| `finance_attachment_list` | Comprovantes de um lançamento | todos, com teto de 5 por envio |
| `portal_cover_candidates` | Configurações do portal | todas as candidatas |
| `report_*` | Relatórios | tudo do período, com teto de 1.000 linhas (`report_too_large`) |

Os indicadores (`dashboard_overview`, `finance_summary`, `finance_animal_costs`, `portal_transparency`) devolvem uma linha agregada.

## P10.2 Volume fictício usado

- **Onde:** Supabase isolado (55321/55322), depois de `db reset` e das sementes da prévia, do financeiro e do painel. A demonstração ficou intacta antes e depois (9 animais, 3 contas, 16 objetos, 9 lançamentos).
- **Como:** carga SQL em massa com os gatilhos desligados só na sessão da carga (`session_replication_role = replica`), nomes sintéticos e e-mails `@exemplo.test`. O script e o medidor ficaram fora do repositório.
- **Volume total:**

| Tabela | Linhas |
|---|---|
| animais | 5.008 |
| histórico dos animais | 20.517 |
| eventos de saúde | 40.600 |
| lançamentos financeiros (5 anos) | 50.008 |
| pendências | 10.003 (200 abertas) |
| interesses de adoção | 10.003 |
| auditoria | 200.046 |
| equipe | 62 |
| publicações ativas | 304 |

- **Animal "pesado":** um animal com 608 eventos de saúde e 504 registros de histórico, para medir as abas sem paginação. O animal típico tem 8 eventos e 4 registros.
- **Escala:** o volume é proposital acima do esperado para uma instituição pequena. Não há meta numérica documentada (RNF-07).

## P10.3 Tempos observados

- **Método:** chamada HTTP à API local (PostgREST), com a sessão do gestor e o mesmo caminho do app; 1 aquecimento e 5 repetições; mediana e máximo.
- **Ressalva:** a máquina estava com 76–82% de CPU ocupada por outros processos durante a medição. Os números servem para comparar as listas entre si, não como tempo de produção. Não houve medição no navegador nem na rede do piloto.

| Tela | Chamada | Linhas | Tamanho | Mediana | Máx. |
|---|---|---|---|---|---|
| Animais | 1ª página | 20 | 6,9 KB | 77 ms | 124 ms |
| Animais | última página | 0 | — | 76 ms | 92 ms |
| Animais | busca por nome | 20 | 6,9 KB | 31 ms | 41 ms |
| Ficha | histórico, animal pesado | 504 | 150,8 KB | 75 ms | 101 ms |
| Ficha | histórico, típico | 4 | 0,9 KB | 35 ms | 66 ms |
| Ficha | saúde, animal pesado | 608 | 224,0 KB | 68 ms | 139 ms |
| Ficha | saúde, típico | 8 | 2,8 KB | 31 ms | 50 ms |
| Ficha | custos do animal | 1 | 0,1 KB | 24 ms | 30 ms |
| **Financeiro** | **1ª página, sem filtro** | 20 | 12,5 KB | **367 ms** | **3.686 ms** |
| Financeiro | mês atual | 20 | 12,5 KB | 138 ms | 181 ms |
| **Financeiro** | **última página** | 20 | 12,0 KB | **2.948 ms** | **3.777 ms** |
| Financeiro | resumo do mês | 1 | 0,2 KB | 23 ms | 52 ms |
| Financeiro | resumo de 5 anos | 1 | 0,2 KB | 91 ms | 111 ms |
| Pendências | abertas, 1ª página | 20 | 9,7 KB | 48 ms | 74 ms |
| Pendências | todas, última página | 20 | 11,2 KB | 79 ms | 102 ms |
| Adoções | interesses, 1ª página | 20 | 8,1 KB | 35 ms | 80 ms |
| Adoções | interesses, última página | 20 | 8,3 KB | 52 ms | 65 ms |
| **Auditoria** | **1ª página** | 50 | 23,2 KB | **572 ms** | 979 ms |
| **Auditoria** | **última página** | 50 | 17,4 KB | **612 ms** | 654 ms |
| Visão geral | indicadores do mês | 1 | 0,5 KB | 32 ms | 33 ms |
| Visão geral | precisa de atenção | 6 | 0,7 KB | 14 ms | 16 ms |
| Equipe | lista completa (62) | 62 | 14,9 KB | 13 ms | 14 ms |
| Relatórios | animais | 4 | 0,4 KB | 15 ms | 17 ms |
| Relatórios | categorias, 5 anos | 5 | 0,9 KB | 72 ms | 115 ms |
| Relatórios | despesas por animal, 1 ano | 990 | 165,6 KB | 49 ms | 76 ms |
| Configurações | candidatas à capa | 8 | 1,3 KB | 17 ms | 25 ms |
| Portal público | vitrine, 1ª página | 24 | 4,4 KB | 18 ms | 27 ms |
| Portal público | transparência | 1 | 0,3 KB | 48 ms | 53 ms |

- **Relatório de despesas por animal em 5 anos:** recusado com `report_too_large` (mais de 1.000 linhas), em cerca de 1 s. O app mostra a mensagem "O resultado passou de 1.000 linhas. Reduza o período ou use os filtros."

## P10.4 Causa provável das listas lentas

Medição direta no banco, com o papel `authenticated` e as claims do gestor:

- `finance_entry_list`, última página: 912 ms; 1ª página: 145 ms.
- `audit_list`, 1ª página: 724 ms na primeira chamada, 171 ms na seguinte.
- A mesma ordenação, só com os ids da página: 1 ms (1ª página) e 22 ms (última página) no financeiro; 0,4 ms na auditoria.

As duas funções calculam o total com `count(*) over ()`. Isso obriga a montar todas as linhas do filtro antes do `limit`, com as junções e as colunas calculadas (no financeiro, `money_text` e a contagem de comprovantes por linha). Com o deslocamento grande, o custo cresce mais. A causa não foi confirmada com `EXPLAIN ANALYZE`; a correção não foi feita nem testada.

## P10.5 Efeito nas telas

- **Financeiro (lista sem filtro de período):** a mais afetada. Com 50 mil lançamentos, a 1ª página levou de 0,4 s a 3,7 s e as últimas páginas cerca de 3 s. Com o filtro do mês, 0,14 s.
- **Auditoria:** cerca de 0,6 s por página com 200 mil eventos.
- **Ficha do animal (abas Saúde e Histórico):** sem paginação. O tempo do servidor ficou baixo (até 0,14 s), mas um animal com centenas de registros transfere 150–224 KB e a tela monta todos os itens de uma vez. A renderização no navegador e no celular não foi medida. No caso típico (8 eventos), o efeito é nulo.
- **Relatórios:** rápidos até o teto. Acima de 1.000 linhas, recusam com mensagem clara; o usuário precisa reduzir o período.
- **Equipe, categorias, comprovantes e candidatas à capa:** listas pequenas por natureza, sem efeito observado.
- **Animais, Pendências, Adoções, Visão geral e portal público:** abaixo de 0,1 s na mediana, com o volume acima.

## P10.6 Para decisão do responsável (sem correção aplicada)

- **Financeiro e auditoria:** separar o total da página ou calcular as colunas só nas linhas da página. A correção altera funções SQL e exigiria migração, testes e revisão.
- **Abas Saúde e Histórico da ficha:** paginar no servidor, ou aceitar a carga completa com o volume real esperado.
- **Escala do piloto:** se o volume real do piloto ficar muito abaixo do usado aqui, os tempos tendem a ficar menores. Isso não foi medido.
- **Não executados:** medição no navegador, em celular e na rede do piloto; teste próprio de paginação no servidor para pendências, interesses e adoções (A-10).

# Parte 11 — T12: correção do Financeiro e da Auditoria e testes de paginação (branch `perf/e7-t12-listas`)

- **Autorização:** dada pelo responsável em 10/12/2026: investigar o Financeiro em "Todo o histórico" e a Auditoria, corrigir se a causa se confirmasse, completar os testes de paginação no servidor e medir as abas Saúde e Histórico no navegador e no celular, sem alterá-las.
- **Ambiente:** Supabase isolado com o volume da Parte 10, mais 2.000 lançamentos fictícios de um voluntário, para comparar também a visão do voluntário (total de 52.008 lançamentos). Demonstração intacta antes e depois de cada execução.

## P11.1 Planos de execução (antes da correção)

`EXPLAIN ANALYZE` da consulta das funções, sem filtro, como gestor. A máquina estava sob carga de outros processos; vale a proporção entre as partes.

| Lista | Página | Consulta atual | Só a contagem | Só a página (ids) |
|---|---|---|---|---|
| Financeiro (50.008) | 1ª | 936 ms | 6 ms | 2 ms |
| Financeiro (50.008) | última | 4.581 ms | 14 ms | 52 ms |
| Auditoria (200.046) | 1ª | 3.206 ms | 144 ms | 5 ms |
| Auditoria (200.046) | última | 2.860 ms | 32 ms | 118 ms |

- **Onde vai o tempo:** quase todo em montar todas as linhas do filtro antes do `limit`. Isso inclui as junções com categoria, autores, animal e estorno, o `count(*) over ()` sobre 50 mil ou 200 mil linhas e as colunas calculadas. No financeiro, a contagem de comprovantes rodou 50.008 vezes e o `money_text` foi aplicado a todas as linhas puladas pelo deslocamento.
- **Causa confirmada.** A contagem e a página, isoladas, custam uma pequena fração do total.

## P11.2 Correção

Migração `20261211000200_t12_list_pagination.sql`, para `finance_entry_list` e `audit_list`:

- a página é escolhida só na tabela base, com o mesmo filtro e a mesma ordem;
- o total é contado à parte, com o mesmo filtro;
- junções e colunas calculadas passam a ser montadas só para as linhas da página.

**O que não mudou:** assinatura, retorno, autorização, filtros, campos ocultos ao voluntário, ordem e grants (`create or replace`).

**Por que o total não muda:**
- Financeiro: as junções internas não removem linhas, porque categoria, autor e confirmador são chaves estrangeiras obrigatórias. O estorno não duplica linhas, porque há no máximo um por lançamento.
- Auditoria: perfil e histórico são buscados pela chave primária, no máximo uma linha cada.

## P11.3 Antes e depois, com os mesmos dados e filtros

**Método:**
- chamada da função no banco, com o papel `authenticated` e as claims do gestor (ou do voluntário);
- 1 chamada de conferência e 5 medidas por caso; mediana e máximo;
- datas dos filtros fixas;
- a "impressão" é o md5 de todas as linhas devolvidas, na ordem.

**Resultado:** linhas, totais e impressões idênticos antes e depois nos 15 casos.

| Caso | Linhas | Total | Antes (mediana / máx.) | Depois (mediana / máx.) |
|---|---|---|---|---|
| Financeiro, todo o histórico, 1ª página | 20 | 52.008 | 196 / 1.565 ms | 10 / 16 ms |
| Financeiro, todo o histórico, 2ª página | 20 | 52.008 | 1.182 / 1.291 ms | 6 / 11 ms |
| Financeiro, todo o histórico, última página | 18 | 52.008 | 1.664 / 2.166 ms | 46 / 52 ms |
| Financeiro, depois do fim | 0 | — | 1.720 / 1.791 ms | 39 / 65 ms |
| Financeiro, mês atual | 20 | 347 | 17 / 24 ms | 6 / 11 ms |
| Financeiro, só despesas | 20 | 27.004 | 69 / 590 ms | 6 / 9 ms |
| Financeiro, filtro por animal | 10 | 10 | **8 / 9 ms** | **26 / 30 ms** |
| Financeiro, último ano, página 501 | 20 | 11.187 | 263 / 296 ms | 15 / 16 ms |
| Financeiro, voluntário, 1ª página | 20 | 2.000 | 37 / 41 ms | 6 / 9 ms |
| Financeiro, voluntário, última página | 10 | 2.000 | 40 / 43 ms | 23 / 28 ms |
| Auditoria, 1ª página | 50 | 200.046 | 275 / 303 ms | 11 / 12 ms |
| Auditoria, última página | 50 | 200.046 | 367 / 568 ms | 91 / 112 ms |
| Auditoria, tipo "animal", 3ª página | 50 | 50.013 | 83 / 113 ms | 6 / 10 ms |
| Auditoria, 30 dias | 50 | 3.323 | 23 / 31 ms | 18 / 24 ms |
| Auditoria, perfil (com motivo do histórico) | 2 | 2 | 22 / 28 ms | 0,5 / 0,5 ms |

- **Único caso mais lento depois:** o filtro por animal (10 lançamentos), de 8 para 26 ms. Continua abaixo de 0,1 s e não foi investigado.
- **Pela API** (mesmo medidor da Parte 10, sessão do gestor, CPU em 61–63%):

| Caso | Parte 10 (antes) | Depois |
|---|---|---|
| Financeiro, 1ª página sem filtro | 367 / 3.686 ms | 18 / 32 ms |
| Financeiro, mês atual | 138 / 181 ms | 13 / 15 ms |
| Financeiro, última página | 2.948 / 3.777 ms | 66 / 89 ms |
| Auditoria, 1ª página | 572 / 979 ms | 51 / 65 ms |
| Auditoria, última página | 612 / 654 ms | 134 / 266 ms |

A coluna "antes" vem da Parte 10, com 50.008 lançamentos; a coluna "depois", com 52.008.

## P11.4 Testes de paginação no servidor

Arquivo novo: `tests/integration/pagination.test.ts`.

- **Montagem:** cada lista recebe 7 registros de um animal (ou entidade) só do teste, criados por SQL.
- **Datas:** intercaladas, com um empate exato de ordenação nas posições 2 a 4, que atravessa a fronteira entre a 1ª e a 2ª página (páginas de 2).
- **Percurso:** até uma página vazia depois do fim.
- **Verificação:** em cada página, o total do filtro; no conjunto, a sequência exata da ordem do contrato, calculada sem a RPC.

| Lista | Verificação | Resultado |
|---|---|---|
| Pendências (`approval_list`) | gestor e voluntária autora veem as mesmas páginas; outro voluntário não vê nenhuma | aprovado |
| Interesses (`adoption_request_list`) | gestor; voluntária com filtro de situação | aprovado |
| Financeiro (`finance_entry_list`) | lançamentos de outro animal e sem animal nas mesmas datas; percurso com filtro de animal e com período combinado (as duas pontas inclusivas, com registros logo antes e logo depois) | aprovado |
| Auditoria (`audit_list`) | percurso completo e com período combinado (início inclusivo e fim exclusivo, com um evento exatamente no instante final) | aprovado |
| Adoções efetivadas (`adoption_list`) | nenhuma repetição ou omissão, com empate na fronteira | falhou (B-27); aprovado depois da correção (P11.11) |

- **Teste A-10 de `finance.test.ts` (Parte 8):** continua valendo. Na mutação descrita abaixo ele não detectou o erro, porque, rodando só ele, o banco tinha apenas os lançamentos do teste e o total coincidiu. Daí o caso novo do Financeiro, com lançamentos fora do filtro.
- **Mutação, só no isolado:** retirar o filtro da contagem fez falhar o teste da Auditoria (sem filtro de entidade) e o do Financeiro (sem filtro de animal). Com a versão correta, os dois passam.

## P11.5 Falha de produto encontrada: B-27 (corrigida na P11.11)

- **O que acontece:** `adoption_list` ordena por `effective_on desc, created_at desc`, sem desempate único; as demais listas paginadas terminam pelo `id`. Com duas ou mais adoções empatadas nas duas chaves, a ordem dos empates pode mudar entre chamadas. A página seguinte então repete uma adoção e omite outra.
- **Reprodução:**
  - no teste: 7 vistas, 6 distintas;
  - no banco: 10 rodadas da mesma paginação na mesma sessão. Na 2ª rodada, a página 2 repetiu uma adoção da página 1 e omitiu outra. Da 3ª em diante, os empates saíram em outra ordem, sem repetição. É compatível com a troca para o plano genérico do PL/pgSQL.
- **Impacto:**
  - o empate exige a mesma data de efeito e o mesmo instante de registro;
  - no uso normal, cada adoção é registrada em uma transação própria, com `created_at` distinto, então o caso é improvável;
  - ele pode surgir com cargas em massa, importação ou registros de mesmo instante;
  - não há exposição de dados nem efeito em fatos oficiais: só a listagem.
- **Correção:** autorizada em 11/12/2026 e aplicada na P11.11.

## P11.6 Abas Saúde e Histórico no navegador (implementação mantida)

**Método:**
- build da branch apontado para o isolado, servido localmente;
- Playwright com Chromium, logado como gestor;
- tempo do clique na aba até a lista desenhada, medido dentro da página;
- 3 repetições, com a ficha recarregada a cada uma.

**Perfis:**
- **Navegador de mesa:** 1366×768.
- **Celular emulado:** perfil Pixel 5, CPU 4× mais lenta e rede próxima de 4G (60 ms; 9 / 1,5 Mbit/s).
- **Ficha pesada:** "Animal Volume 0001", com 608 eventos de saúde e 504 registros de histórico. A ficha típica tem 8 e 4.

| Perfil | Ficha | Aba | Itens | Dados | Nós na página | Mediana | Máx. |
|---|---|---|---|---|---|---|---|
| Mesa | pesada | Saúde | 608 | 224,0 KB | 6.871 | 435 ms | 755 ms |
| Mesa | pesada | Histórico | 504 | 150,8 KB | 2.663 | 215 ms | 250 ms |
| Mesa | típica | Saúde | 8 | 2,8 KB | 255 | 104 ms | 250 ms |
| Mesa | típica | Histórico | 4 | 0,9 KB | 164 | 137 ms | 277 ms |
| Celular emulado | pesada | Saúde | 608 | 224,0 KB | 6.871 | **2.581 ms** | 3.168 ms |
| Celular emulado | pesada | Histórico | 504 | 150,8 KB | 2.663 | **1.413 ms** | 1.479 ms |
| Celular emulado | típica | Saúde | 8 | 2,8 KB | 255 | 296 ms | 309 ms |
| Celular emulado | típica | Histórico | 4 | 0,9 KB | 164 | 168 ms | 201 ms |

- **Rolagem da aba Saúde da ficha pesada** (cerca de 89 mil px, passos de 400 px):
  - mesa: quadro de 17 ms na mediana e 18 ms no p95, com um pico de 217 ms;
  - celular emulado: 17 ms na mediana, 23 ms no p95 e 36 ms no máximo.
- **Leitura:**
  - na ficha típica, o efeito é pequeno nos dois perfis;
  - na ficha pesada, abrir a aba Saúde leva cerca de 2,6 s no celular emulado e 0,4 s na mesa;
  - depois de aberta, a rolagem fica fluida.
- **Não medido:** aparelho real e rede real do piloto. A emulação só aproxima um celular intermediário.

## P11.7 Execuções

- **pgTAP:** 411/411 (11 arquivos).
- **Integração completa:**
  - primeira rodada, antes do caso do Financeiro: 144 aprovados e 2 pulados (o teste lento do token e o da B-27);
  - rodada depois das correções do ciclo 1 do Codex: 143 aprovados, 2 pulados e 2 falhas:
    - tempo esgotado em 30 s em `approvals.test.ts` (concorrência de óbito e adoção);
    - `fetch failed` em `storage-cleanup.test.ts` (plano com mais de 1.000 itens);
  - os arquivos desses dois testes não fazem parte do diff, mas eles rodaram no mesmo banco, com a migração desta etapa;
  - reexecutados isoladamente em seguida, os dois arquivos deram 29/29;
  - **causa indeterminada:** os resultados mostram que as falhas não se repetiram, não que não têm relação com a mudança. A Parte 8 registra tempos esgotados semelhantes, em outros testes, também sem causa investigada.
- **Mutação do limite superior (ciclo 1), só no isolado:** sem `p_to` no Financeiro e com `<=` no lugar de `<` na Auditoria, os dois testes falham. A versão correta passa.
- **Unidade:** 374/374.
- **Build:** sem erros.
- **Lint e tipos:** sem erros (4 avisos já existentes).

## P11.8 Situação do T12

**Parcial.** Faltam (a B-27, antes listada aqui, foi corrigida na P11.11):
- a medição em aparelho e rede reais do piloto;
- backup e restauração no piloto (A-08).

## P11.9 Revisão do Codex (adversarial-review), 3 de 3 ciclos

- **Ciclo 1:** 3 apontamentos, corrigidos.
  - Os testes aceitavam a perda do limite superior do período. Passaram a usar fronteiras exatas, conferidas por mutação.
  - A matriz atribuía à Auditoria um tempo não sustentado. Passou a registrar os tempos por lista e a diferença de volume.
  - O relatório remetia a uma bateria final inexistente. Passou a registrar as rodadas reais.
- **Ciclo 2:** 1 apontamento, corrigido. As falhas da rodada completa passaram a constar com a causa indeterminada.
- **Ciclo 3:** aprovado, sem apontamentos. Nenhuma correção ficou sem revisão.

## P11.10 Para decisão do responsável (situação ao fim do ciclo 3)

- B-27: decidida em 11/12/2026, corrigir nesta branch (P11.11).
- Falhas intermitentes da integração: causa indeterminada (P11.7).
- Publicação da branch `perf/e7-t12-listas`: aguarda autorização.

## P11.11 Correção da B-27

- **Autorização:** dada pelo responsável em 11/12/2026, nesta branch.
- **Migração `20261211000300_b27_adoption_list_order.sql`:** `adoption_list` passa a ordenar por `effective_on desc, created_at desc, id`. Assinatura, retorno, autorização, campos ocultos ao voluntário, filtro, total e grants ficam iguais (`create or replace`). A única linha alterada é a da ordem.
- **Teste reativado** em `pagination.test.ts`: confere a sequência exata do contrato (data de efeito desc, registro desc, id asc), em três percursos por papel (gestor e voluntária). O empate na fronteira das páginas foi mantido.
- **Mutação, só no isolado:** com a ordem antiga, sem o `id`, o teste falhou nas 3 rodadas. A falha pode vir da repetição de uma adoção ou só da ordem dos empates, que o contrato antigo não definia. Com a correção, passa.
- **Ciclo 1 do Codex (B-27):** os dados não distinguiam uma regressão na segunda chave, porque, onde a data de efeito empatava, o instante também empatava.
  - Correção: uma adoção na mesma data dos empatados, com registro mais antigo e o menor id possível (fixo).
  - Nova verificação: arquivo de paginação 5/5. As três mutações falham: sem a segunda chave, com ela invertida (`created_at asc`) e sem o `id`.
- **Ciclo 2 do Codex (B-27):** aprovado, sem apontamentos. Nenhuma correção da B-27 ficou sem revisão.
- **Execuções (isolado; demonstração intacta antes e depois):**
  - arquivo de paginação 5/5;
  - pgTAP 411/411;
  - integração completa: 146 aprovados e 1 pulado (o teste lento do token), sem falhas nesta rodada.
- **Não reexecutados:** unidade, build e lint, porque não houve mudança no código do cliente. Os tipos e o lint do arquivo de teste foram conferidos.

# Parte 12 — Roteiro local do piloto (branch `docs/e7-roteiro-piloto`)

- **Autorização:** dada pelo responsável em 11/12/2026, só para elaborar o documento local. A criação de recursos, os custos e as operações remotas ficam para aprovação posterior.
- **Nada foi executado no remoto.** Não houve teste nesta parte, além da conferência local dos arquivos citados.

## P12.1 Roteiro

Documento novo: `docs/18-roteiro-piloto.md`, com base no guia 08 (§3, §4, §5 e §7), na matriz (docs/17) e no código da `develop` (`3d99e75`).

- **Abertura:** o que o responsável precisa providenciar (P1–P9) e as decisões prévias (D1–D4).
- **Fases 0 a 9:** em cada passo, quem executa, o que precisa estar disponível, o resultado esperado e a evidência a registrar.
- **Conteúdo pedido:**
  - migrações;
  - SMTP e limites de e-mail;
  - Custom Access Token Hook;
  - proxy e troca de rede;
  - fotos do portal em HTTPS;
  - medição no celular pela rede do piloto;
  - backup, com restauração em ambiente separado e conferência prática (ficha, foto e comprovante com o perfil autorizado);
  - roteiro do Android com a confirmação falada do TalkBack.

**Achados do levantamento, registrados como decisões prévias:**
- **D1:** o app não define CSP nem cabeçalhos de segurança do shell; o guia pede validá-los no piloto (A-06).
- **D2:** não há semente sintética para o Cloud; `demo:seed` só aceita o stack local.
- **D3:** não há rotina de cópia dos bytes do Storage.
- **Testes no piloto:** os testes automatizados não rodam contra o piloto, porque resetam o banco e usam `docker exec`. No piloto, a conferência é manual ou por chamadas preparadas.

## P12.2 Divergência do T05, conferida antes da contagem

- **O que a matriz dizia:** "coberto", com uma lacuna: troca de rede real no reenvio de 24 h e proxy real, para o piloto.
- **O que o T05 exige (07 §5):** "testar reenvio público dentro de 24 h com troca de rede" e "confirmar proteção persistente contra abuso".
- **Definição da própria matriz (§1):** "coberto" exige que todos os cenários do critério tenham teste automatizado aprovado.
- **Evidência existente:** a independência da origem foi testada só de forma estrutural (pgTAP 05, "idempotência pública não depende da origem"). O stack local tem uma única origem efetiva.
- **Conclusão:** o T05 é parcial. A matriz foi corrigida. A divergência estava só na classificação da própria matriz; os documentos 01–08 não se contradizem.
- **Contagem:** de 8 cobertos e 5 parciais para 7 cobertos (T02–T04 e T06–T09) e 6 parciais (T01, T05 e T10–T13).

## P12.3 Decisões do responsável registradas (11/12/2026)

- **T10:** anonimização adiada para o piloto sintético; o critério continua parcial; retomar antes do uso com dados reais (registro A-12).
- **T11:** pendente de aceite só a confirmação falada após o envio, incluída no roteiro do Android (docs/18, 7.12). Zoom de 200%, fonte do sistema, atualização do app instalado e validação com pessoas ficam como limites registrados, sem pendência de aceite.
- **T12:** a matriz passa a separar o que foi medido no isolado do que falta no aparelho e na rede reais.
- **T13:** sem mudança; aguarda confirmação de titularidade e autorização para a MIT.

## P12.4 Revisão do Codex (adversarial-review), 3 de 3 ciclos

Ciclo 1: 5 apontamentos, todos pertinentes e corrigidos.

| Apontamento | Correção |
|---|---|
| Portal aberto antes de validar a origem do limite de abuso; aviso `origin unavailable` atribuído ao formulário, que não o emite | evidência do formulário pelas respostas; aviso só em `portal-photos` e `institution-brand` |
| `bundle.test.ts` só procura os segredos do stack local | novo passo 5.1a inspeciona o `dist/` exato do piloto; 5.2 publica o mesmo hash |
| Backup sem corte comum e com criptografia opcional | corte em 8.1.1 e 8.1.4; dump e cópia criptografados |
| Reenvio do T05 podia começar com a cota da rede A esgotada; faltava o limite de 24 h | ordem invertida; primeiro envio aceito e intervalo < 24 h registrados |
| T12 podia fechar sem volume representativo | volume, filtros e páginas definidos em D2 (b); pendência mantida com carga mínima |

Ciclo 2: 3 apontamentos, todos pertinentes e corrigidos.

| Apontamento | Correção |
|---|---|
| Portal ainda acessível antes do proxy | 7.8 roda com o portal desligado, porque os limites vêm antes das flags; 7.5 só liga depois |
| Corte do backup não impede gravações públicas | conferência de `pg_stat_activity` e das contagens de domínio, contas e objetos; parágrafo "Limite do corte" sobre os contadores do limite de abuso |
| Tabela final fechava o T12 com carga mínima | fechamento condicionado a D2 (b) |

Ciclo 3: 3 apontamentos, todos pertinentes.

| Apontamento | Correção |
|---|---|
| Dependência circular: 7.8 dependia de 7.10, que exigia o portal ligado | fotos e logotipo verificados em 7.8.4–7.8.6 com o portal desligado; 7.10 passa a ser a navegação depois da ativação |
| Backup aprovável com bytes corrompidos de mesmo tamanho | manifesto SHA-256 por caminho em 8.1.3, conferido em 8.1.4 e em todos os objetos restaurados (8.2.5) |
| T12 sem relatórios em volume | a medição de relatórios pela API no isolado já existia (P10.3) e foi citada; no aparelho, a geração do CSV no volume de D2 (b) entra em 7.13 |

**Correções do ciclo 3, sem revisão do Codex:** o limite de três ciclos foi atingido. Elas ficam para decisão do responsável (CLAUDE.md).

## P12.5 Decisões do responsável sobre o roteiro (11/12/2026)

- **Aceite:** o responsável aceitou as três correções do ciclo 3 com a ressalva de que ficaram sem nova revisão do Codex.
- **Decisões D1–D4:**
  - cabeçalhos configurados na hospedagem escolhida;
  - poucos dados fictícios pela interface; a medição do T12 em grande volume no celular continua pendente;
  - rclone para copiar o Storage;
  - restauração num stack local exclusivo.
- **Autorização desta rodada:** só a documentação e o PR.
- **Próximo passo, antes de criar recursos:** apresentar ao responsável as opções de hospedagem e SMTP, o custo previsto e o primeiro passo.

# Parte 13 — D1: cabeçalhos do Cloudflare Pages (branch `feat/e7-d1-cabecalhos`)

- **Autorização (11/12/2026):** preparação local da D1, numa branch local, com testes no Supabase isolado. Implantação e SMTP ficam para a próxima decisão. Escolhas do responsável: Cloudflare Pages, Supabase Free e Gmail exclusivo com senha de app; compra de domínio adiada.

## P13.1 Alterações

- **`vite.pwa.ts`:** o build gera `dist/_headers` a partir de `VITE_SUPABASE_URL`.
  - `Cache-Control` igual ao da prévia (`cacheControlFor`). Nas regras específicas, `! Cache-Control` retira o valor geral, que o Pages juntaria por vírgula.
  - CSP: só a própria origem e a do Supabase; `blob:` para imagens; sem `unsafe-inline` nem `unsafe-eval`; `frame-ancestors 'none'`.
  - `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy` e `Cross-Origin-Opener-Policy`.
  - O build falha sem uma `VITE_SUPABASE_URL` http(s) válida.
- **`src/pwa/sw-routing.ts`:** `/_headers` fora do precache.
- **`src/lib/zod-config.ts`, importado primeiro em `src/main.tsx`:** o Zod roda sem compilar validadores por `new Function`. Sem isso, a sonda do Zod gerava uma violação de CSP (`script-src eval`) a cada carregamento. A validação continua a mesma, pelo caminho sem compilação.
- **Roteamento:** o build não tem `404.html`, então o Pages devolve o shell para rotas sem arquivo. Não foi criado `_redirects`.

## P13.2 Testes executados

- **Unitários:** 377/377, com 3 casos novos do `_headers` (cache, CSP e recusa sem URL). Tipos, lint (0 erros, 4 avisos já existentes) e build padrão ok; `dist/_headers` gerado.
- **Simulador do Pages** (`wrangler pages dev` 4.173.1, instalado fora do projeto), com o build apontado ao isolado (55321):
  - `curl` em 15 caminhos. `/`, `/app`, `/app/`, `/app/animais`, `/app/animais/<id>`, `/adocao/<id>`, `/login`, `/convite` e uma rota inexistente devolvem o shell com 200 e `no-cache`. `/assets/*` sai imutável; `sw.js` e manifest com `no-cache, must-revalidate` (manifest com `application/manifest+json`); `/_headers` não é servido; `/index.html` responde 308 para `/`. CSP presente em todas as respostas.
  - Navegador (Playwright, Chromium): `/app` aberto direto leva ao login; login do gestor; recarregar `/app`; `/app/animais` e uma ficha abertas direto e recarregadas; foto interna carregada (`blob:`, pela função `animal-photos`); foto do portal carregada (URL assinada do Supabase); service worker no controle; precache só com shell, assets e ícones; sem erros de instalabilidade; **nenhuma violação de CSP**.
  - **Falhou:** abertura sem conexão (B-33, P13.3).
- **Controle na prévia do Vite** (mesmo build, sem o `_headers`): todos os passos passaram, inclusive a abertura sem conexão.
- **Falso negativo corrigido no roteiro:** uma sessão CDP aberta antes da etapa sem conexão fazia `navigator.onLine` continuar verdadeiro. A página ficava em "Encerrando sessão…". A checagem de instalabilidade passou para depois dessa etapa.
- A demonstração ficou intacta antes e depois: 9 animais, 3 contas, 16 objetos, 9 lançamentos.

## P13.3 Falha de produto encontrada: B-33 (corrigida na P13.5)

- O service worker guarda o shell buscando `/index.html`. O Pages responde 308 para `/`, e a resposta guardada fica marcada como redirecionada.
- Sem conexão, o Chrome recusa usá-la numa navegação (`net::ERR_FAILED`). A PWA instalada não abre o shell com o aviso "Sem conexão" (T11).
- Com rede, nada muda.

## P13.4 Não verificado

- Hospedagem real: HTTPS, HSTS, certificado e aplicação efetiva do `_headers` pelo Pages em produção (docs/18, 5.3).
- Fluxos com CSP fora do pedido: envio de comprovante e de logotipo, exportação de CSV e páginas de convite e recuperação com links reais.

## P13.5 Correção da B-33 (autorizada pelo responsável em 11/12/2026)

- **`src/pwa/sw-routing.ts` (`precacheVerified`):** depois de conferir o hash, uma resposta redirecionada é gravada como cópia com o mesmo conteúdo, status e cabeçalhos, sem a marca de redirecionamento. Conteúdo de outra versão continua recusado antes de qualquer gravação.
- **Testes unitários:** 2 casos novos em `sw-routing.test.ts`: shell redirecionado guardado sem a marca, e redirecionado com conteúdo de outra versão recusado. Unitários 379/379. Tipos, lint (0 erros) e build ok.
- **Mutação:** desligar a correção faz o caso novo falhar.
- **Navegador**, com o build refeito apontado ao isolado:
  - simulador do Pages: as 14 verificações aprovadas, inclusive a abertura sem conexão com o aviso e a volta da rede; nenhuma violação de CSP;
  - prévia do Vite: as mesmas 14 verificações aprovadas.
  - **Contagem corrigida em 11/12/2026:** este registro dizia "15 passos". O roteiro tem 14 verificações; a 15ª chamada de `check` só registra uma exceção inesperada e não roda numa execução normal. A contagem anterior incluía a linha informativa sobre a resposta do shell no cache.
- A demonstração ficou intacta (guarda depois dos testes).

## P13.6 Revisão do Codex (adversarial-review), ciclo 1

**Apontamento (médio), pertinente e corrigido:** a regra imutável `/assets/*` alcançava o shell que o Pages devolve para um arquivo ausente. Um chunk antigo pedido depois de uma troca de versão podia ficar guardado como HTML por um ano.

- **Confirmação no simulador:** `/assets/inexistente-abc.js` respondia 200 com `text/html` e `public, max-age=31536000, immutable`.
- **Correção (`vite.pwa.ts`):** `pagesHeaders` recebe os arquivos do build e gera uma regra imutável por arquivo de `assets/`, sem `/assets/*`. Nomes com espaço ou caracteres especiais são recusados, e o build falha acima de 100 regras.
- **Testes:**
  - unitários 381/381, com 2 casos novos;
  - no simulador: JS e CSS do build imutáveis; o asset ausente agora sai com `no-cache`; `/app/animais`, `sw.js` e manifest sem mudança;
  - roteiro de navegador no Pages repetido 3 vezes com o build final (código de `b992fab`; os commits seguintes são só documentação):
    - 1ª rodada, logo depois do build: a foto interna não carregou no prazo. Por isso a recarga da ficha não rodou, e foram 12 aprovadas e 1 falha. Causa não confirmada; a hipótese é a primeira chamada à função recém-iniciada.
    - 2ª e 3ª rodadas: as 14 verificações passaram. **A reabertura sem conexão passou nas três rodadas**, com o shell guardado sem a marca de redirecionamento.
  - lint 0 erros; build padrão ok.

## P13.7 Revisão do Codex, ciclo 2

- **Código:** a correção do cache de assets ausentes e a B-33 foram aprovadas. O Codex conferiu que o CSS é emitido antes da leitura do bundle e que nenhum plugin posterior emite arquivos em `assets/`.
- **Apontamento (médio), pertinente e corrigido:** o passo 5.3 do roteiro (docs/18) e a tabela do guia 08 §2.7 ainda exigiam `/assets/*` imutável.
  - Agora o critério exige `immutable` só para o JS e o CSS emitidos, e `no-cache` para um caminho inexistente sob `/assets/`, com evidência por `curl -I` dos dois casos.
  - Correção documental de critério de aceite; volta ao Codex no ciclo 3.


## P13.8 Revisão do Codex, ciclo 3

Aprovado, sem apontamentos. O guia 08 §2.7 e o roteiro 18 §5.3 concordam com as regras geradas. A B-33 preserva a conferência do hash antes de gravar a cópia do shell. Resta conferir a hospedagem real no passo 5.3 do piloto.

# Parte 14 — Passos do piloto já feitos pelo responsável e conferência local da CLI (11/12/2026)

## P14.1 Feito pelo responsável, no painel (relato dele; nenhum comando remoto)

Sem custo:
- Gmail exclusivo do piloto, com verificação em duas etapas e senha de app guardada no gerenciador de senhas do navegador;
- verificação em duas etapas no GitHub;
- projeto Supabase `campuspet-piloto` criado no plano Free, região São Paulo, sem integração com o GitHub;
- na criação do projeto: Data API ligada, acesso automático de novas tabelas à API desligado, RLS automático ligado;
- passo 1.2: cadastro público desligado, só o esquema `public` exposto (o `graphql_public` foi retirado) e Realtime desligado.

## P14.2 Passo 0.2: comandos da CLI conferidos localmente

- **Ajuda (`--help`) da CLI 3.5.0:** `login`, `link`, `db push`, `functions deploy`, `secrets set`, `secrets list`, `db dump` e `migration list`. O dump também foi simulado com `--dry-run` no isolado. Nada foi executado contra o piloto.
- **Achado:** sem `--remote`, `db push`, `db dump` e `migration list` atuam no banco local. O roteiro trazia `supabase db push --dry-run` e `supabase db push` sem `--remote`; seguidos ao pé da letra, agiriam no stack local da demonstração. O guia 08 §3 já trazia `--remote`.
- **Correções no roteiro (docs/18):**
  - 2.1–2.3: `--remote` explícito; sem `--include-seed`, `--include-all` nem `--yes`; conferência com `migration list --remote`;
  - 3.1: uma função por vez com `--use-api`, `--no-verify-jwt` só nas três públicas, nunca `--prune`;
  - 3.2: `secrets set` e `secrets list`;
  - 8.1.2: três dumps (papéis, esquema e dados) e o que cada um inclui.
- **Versão:** a CLI avisa que a 3.6.0 existe; o roteiro continua fixado na 3.5.0.

## P14.3 Revisão do Codex, ciclo 1

3 apontamentos, todos pertinentes e corrigidos no roteiro:

| Apontamento | Correção |
|---|---|
| A restauração local (8.2.4) remetia aos passos 3.1–3.2, que atuam no projeto vinculado: seguida na mesma cópia, podia reconfigurar o piloto | 3.1 e 3.2 com `--remote=<ref do piloto>` explícito e conferência com `projects list`; 8.2.1–8.2.4 num stack local em pasta própria, nunca vinculada, com `--workdir` e sem `--remote`; variáveis na configuração local, nunca `secrets set` nem `functions deploy` |
| Os dumps usavam caminhos relativos e podiam ser gravados dentro do repositório | `-f` com caminho absoluto numa pasta criptografada fora do repositório e do OneDrive (nova decisão D5) |
| O dump exclui o histórico de migrações, mas a restauração exigia o mesmo histórico | histórico registrado em 8.1.1 (`migration list --remote`) e recomposto em 8.2.2 com `migration repair --status applied`, conferido com `migration list` |

- A ajuda de `migration repair`, `projects list` e `start` foi conferida localmente.
- A ordem de importação, o modo réplica e os erros esperados ficam marcados como **procedimento a ensaiar**; a restauração não foi executada.

## P14.4 Revisão do Codex, ciclo 2

2 apontamentos, pertinentes e corrigidos:

| Apontamento | Correção |
|---|---|
| O `migration repair` da CLI 3.5.0 exige o arquivo de cada versão, mas 8.2.1 manda deixar `supabase/migrations` vazia | a pasta fica vazia na inicialização e na importação; depois da carga, copiam-se os 16 arquivos do commit do piloto, roda o `repair` local e o histórico é comparado com 8.1.1. Proibido `db reset` nesse stack |
| Sem `APP_PUBLIC_API_URL`, a `portal-photos` do stack de restauração assinaria URLs para a porta da demonstração (54321) | `APP_PUBLIC_API_URL` com a URL da API do stack de restauração em 8.2.4, conferida com uma foto do portal |

O Codex não conseguiu consultar a ajuda da CLI: a CLI tentou gravar telemetria, o que o modo somente leitura bloqueou. A conferência dele foi pelo código instalado da CLI.

## P14.5 Revisão do Codex, ciclo 3 (limite atingido)

- **Aprovado:** o pré-requisito do `migration repair`.
- **Apontamento (médio), pertinente e corrigido sem nova revisão do Codex:** a URL pública do stack de restauração era definida em 8.2.4, depois do primeiro `start`, sem reiniciar os serviços.
  - Agora todas as variáveis das funções são definidas na configuração da pasta antes do primeiro `start` (8.2.1) e só conferidas em 8.2.4.
  - Mudanças posteriores são reaplicadas com `stop` e `start`, sem `--no-backup` e sem `db reset`.
- **Pendente de decisão do responsável:** aceitar essa correção sem revisão do Codex (CLAUDE.md, limite de três ciclos).
- **Não ensaiado:** a restauração completa (fase 8).

## P14.6 Ciclo extra do Codex (autorizado pelo responsável, único)

- **Aprovado:** a correção do ciclo 3 (variáveis antes do primeiro `start`).
- **Apontamento (médio), pertinente e corrigido sem nova revisão:** o `config.jsonc` do projeto traz `storage.s3_protocol.enabled: false`; copiado para o stack de restauração, deixaria o rclone sem destino. Correção:
  - 8.2.1 liga o protocolo S3 na configuração da pasta de restauração antes do primeiro `start`;
  - 8.2.3 manda conferir que o destino do rclone é o stack local, e não o piloto.
- **Lembrete do Codex para o ensaio da fase 8:** depois de `stop`/`start`, repetir a conferência da URL assinada, do histórico de migrações e dos hashes dos objetos.

- **Aceite do responsável (11/12/2026):** aceitas as correções do ciclo 3 e do ciclo extra sem nova revisão do Codex; publicação autorizada.

# Parte 15 — Execução do piloto Supabase Cloud com dados sintéticos (11 e 12/12/2026)

Branch `docs/e7-piloto-registro`, a partir da `develop` (`bcde769`). Roteiro seguido: docs/18. Esta parte só registra resultados; nenhuma linha de código mudou.

**Condições:**
- **Dados:** sintéticos, com **uma exceção**: uma foto com o rosto de uma pessoa real foi enviada por engano como foto de animal durante 7.7–7.10 (incidente em P15.3). Fora isso, nomes fictícios, e-mails do próprio responsável (apelidos do Gmail) e telefones inventados.
- **Execução:** o responsável fez as operações de painel, conta, aparelho e e-mail, e digitou todos os segredos no painel ou no próprio terminal. O Claude preparou os comandos, executou os que foram autorizados e conferiu os resultados. Cada operação remota teve autorização própria, dada no chat.
- **Segredos:** nenhum valor de segredo foi lido, impresso ou gravado pelo Claude. As saídas da CLI que mostram variáveis de conexão foram filtradas para ocultar a senha.
- **Identificação do ambiente:** a ref do projeto e o endereço do site ficam fora deste relatório (roteiro, 1.1). Aqui aparecem como "projeto do piloto" e "subdomínio `pages.dev` do piloto".
- **Horários:** em UTC, salvo indicação. O responsável está em UTC−3.
- **Evidências:** capturas com rosto real ou e-mail real ficam com o responsável, fora do repositório. Este relatório registra só situações, horários e contagens.

## P15.1 Fases 1 a 5 — projeto, migrações, funções, Auth e hospedagem (11/12/2026)

| Passo | Resultado |
|---|---|
| 1.1–1.2 | Projeto Free, região São Paulo, sem integração com o GitHub. Cadastro público desligado, só `public` exposto (o `graphql_public` foi retirado) e Realtime desligado. |
| 2.1 | `login` e `link` feitos pelo responsável, no worktree do commit do piloto. |
| 2.2 | `db push --remote --dry-run` listou as 16 migrações da `develop`. |
| 2.3 | `db push --remote` aplicou as 16; `migration list --remote` mostrou 16 nos dois lados. |
| 2.4 | 3 buckets privados, 0 políticas do Storage, 0 tabelas em publicação Realtime, 0 permissões de DML para `anon` e `authenticated`, 2 segredos da instalação gerados. Funções executáveis: 4 por `anon` e 66 por `authenticated`, depois da correção abaixo. |
| 3.1 | As 6 funções publicadas com `--use-api`. `verify_jwt` ligado em `team-admin`, `animal-photos` e `financial-attachments`, e desligado só nas três públicas. |
| 3.2 | `APP_ALLOWED_ORIGINS` e `TEAM_ADMIN_SITE_URL` iguais à origem do site; `APP_TRUSTED_PROXY_HOPS=1` (depois trocado para 2; ver P15.3, 7.8). |
| 3.3 | CORS: preflight das 6 funções aceito (204) da origem do site e recusado (403) de uma origem estranha e de `localhost:5173`. |
| 4.1–4.5 | Site URL e redirecionamentos só para `/convite` e `/redefinir-senha`; JWT de 900 s; senha mínima de 10, com letras e números; hook `app_private.auth_access_token_hook` ativo e com permissões conferidas; SMTP próprio (Gmail com senha de app); limite de 20 e-mails por hora. |
| 5.1–5.4 | Hospedagem no Cloudflare Pages, publicada com `wrangler` 4.173.1 e permissões mínimas (`account:read`, `user:read`, `pages:write`). Cabeçalhos conferidos: rotas com `no-cache`; JS e CSS imutáveis; `/assets/inexistente.js` com `no-cache`; `sw.js` e manifest revalidados; `_headers` não servido; CSP e cabeçalhos de segurança presentes; http redireciona para https (301). No Chromium do Playwright: service worker ativo, 8 arquivos guardados, sem erro de instalabilidade, recarga sem conexão funcionando e console sem erros. |

**Ordem ajustada:** o painel do Auth e as funções foram configurados antes do site, e as variáveis das funções, as URLs do Auth e o SMTP depois, porque dependem da origem do site. O roteiro foi corrigido (P15.7).

## P15.2 Fase 6 — primeiro gestor e dados sintéticos

- **6.1:** o bootstrap respondeu `bootstrapped`. Na segunda execução, `already_bootstrapped` com `invite_sent: true`: o Auth reenviou o convite à conta ainda pendente e invalidou o link anterior. O roteiro esperava que a repetição não reenviasse nada (achado em P15.6).
- **6.2:** o gestor definiu a senha e entrou.
  - **Primeira tentativa de recuperação de senha:** falhou, porque a chave publicável do build tinha `<` e `>` em volta e um ponto no fim, copiados da instrução. O Auth recusava com 401, e a tela mostrava sucesso mesmo assim (achado em P15.6).
  - **Correção:** novo build, inspecionado contra a API com a chave exata e um controle negativo, e nova publicação, com autorização. Depois disso, a recuperação funcionou.
- **6.3:** identidade "Abrigo Piloto (fictício)", fuso de São Paulo, portal desligado. Categorias de despesa: Alimentação e Veterinário. Categorias de doação: Ração e Roupa.
- **6.4:** 3 contas (gestor e 2 voluntários convidados por e-mail), 5 animais com 6 fotos, 3 eventos de saúde, 1 publicação, 4 lançamentos com 2 comprovantes e 1 proposta de voluntário aprovada pelo gestor. Sem ficha pesada, conforme a decisão D2 (a).

## P15.3 Fase 7 — testes de aceite

| Passo | Resultado | Evidência registrada |
|---|---|---|
| 7.1 Convite e recuperação por SMTP real | **Aprovado.** Convite e recuperação chegaram e funcionaram uma vez cada; o link já usado foi recusado nos dois fluxos. A recuperação para um endereço inexistente mostrou a mesma mensagem genérica, e nenhum e-mail chegou a esse endereço, conferido pelo responsável na caixa do Gmail. | relato e capturas do responsável |
| 7.2 Conta desativada | **Aprovado.** O voluntário desativado durante o uso perdeu a sessão em cerca de 1 minuto; o novo login foi recusado com a mensagem genérica; a reativação restaurou o acesso. | relato e captura do responsável |
| 7.3 Expiração do token | **Parcial no piloto, aceito pelo responsável (12/12/2026).** JWT de 900 s conferido no painel (4.2); o 7.2 mostra a renovação bloqueada. A expiração natural de ponta a ponta foi testada só no isolado (`token-expiry.test.ts`, teste lento de 10/12/2026). | configuração e 7.2 |
| 7.4 Realtime | **Aprovado** (11/12, 23:51–23:52). WebSocket encerrado (1006); a tentativa de upgrade por HTTP recebeu 403 "Realtime was disabled for this tenant". A autorização era de uma tentativa; foram feitas duas (WebSocket e HTTP), o que foi informado ao responsável. | status das respostas |
| 7.5 Portal ligado | **Aprovado.** Ligado só depois de 7.1–7.4, da parte negativa de 7.6 e de 7.8; seções Sobre, Vitrine e Formulário; o horário ficou na Auditoria. | Auditoria do piloto |
| 7.6 Acessos negados | **Aprovado** (11/12, 23:54–23:55), como anônimo. Raiz REST 401; esquemas internos 406; GraphQL 406; cadastro 422; listagem do Storage vazia, download `NoSuchKey`, envio recusado pela RLS; funções que exigem sessão: sem credencial 401, e com a chave publicável no lugar da sessão 403 (recusa do banco); RPCs: 75 de 78 recusadas (42501 ou `portal_unavailable`); as outras 3, de limite e recepção pública (`portal_rate_hit`, `portal_asset_rate_hit`, `portal_interest_receive`), não foram chamadas, para não gravar contadores nem pedidos antes do 7.8. Das liberadas ao visitante, `portal_config` devolve só `portal_enabled: false`. Voluntário, por URL direta: sem acesso a Equipe, Auditoria, Configurações e Relatórios. | tabela de status (anônimo) e relato do responsável (voluntário) |
| 7.7 Fotos e despublicação | **Aprovado.** URLs assinadas no endereço HTTPS do projeto, válidas por 300 s; resposta da `portal-photos` com `no-store`; nenhum recurso HTTP nem aviso de conteúdo misto. Depois de despublicar a Patinha (12/12, 01:19): fotos vazias, `portal_animal_get` com 404 e vitrine vazia. | respostas, com os tokens cortados |
| 7.8 Limites públicos | **Reprovado com `APP_TRUSTED_PROXY_HOPS=1` e aprovado com 2** (12/12, 00:21–00:25). Com 1, nenhum limite chegou a 429: o banco registrou 6 origens diferentes vindas do mesmo computador, porque a última entrada do `X-Forwarded-For` no Cloud é um proxy interno que se reveza. Com 2: formulário 10 × 404 e depois 429; `X-Forwarded-For` forjado continuou com 429; fotos 120 × 200 e depois 429; logotipo 60 × 404 e depois 429. Pela rede B, nenhum 429 (formulário 404, fotos 200, logotipo 404). 7.8.6: nenhum aviso `origin unavailable` nos logs de `portal-photos` e `institution-brand`. | respostas e contagens por origem |
| 7.9 Reenvio com troca de rede | **Aprovado** (12/12, 01:04 e 01:08). Rede A: 200, recebido. Rede B, mesma chave e mesmo conteúdo: 200, sem duplicar. Rede B, mesma chave com conteúdo diferente: 409 `request_conflict`. O responsável confirmou exatamente um pedido ("Visitante Sintético 7.9"). | respostas e contagem |
| 7.10 Portal pelas duas redes | **Aprovado** pelo relato do responsável: portal aberto pelo Wi-Fi do computador e pelo 5G do Android. | captura sem dados pessoais |
| 7.11 Comprovante | **Aprovado.** O gestor e o autor abrem o comprovante; o outro voluntário não vê o lançamento nem o comprovante. | relato do responsável |
| 7.12 Android | **Aprovado.** App instalado e aberto; aberto sem conexão, mostra o aviso "Sem conexão" e nenhum dado; com o app aberto e a conexão perdida, os dados já na tela continuam com a faixa de aviso. TalkBack: o responsável relatou que cada passo foi anunciado e que a confirmação foi lida depois do envio de um evento de saúde, de um lançamento financeiro e do formulário de interesse. | relato do responsável; vídeo e capturas com ele |
| 7.13 Medição no celular | **Parcial**, carga mínima, Samsung A54. Medido quadro a quadro em gravação de tela, do toque no ícone até a Visão geral com os números: **1,45 s no Wi-Fi** (12/12, 01:09, UTC−3) e **2,80 s nos dados móveis** (01:11, UTC−3). Nos dados móveis, a diferença está quase toda na tela de abertura (cerca de 1,7 s contra 0,75 s); a causa não foi investigada. Ficha, Saúde, Histórico, Financeiro e portal: cerca de 1 s cada, pela percepção do responsável, sem cronômetro. A medição em volume (listas, ficha pesada e relatórios) continua pendente, porque o piloto usou só a carga mínima (D2 a). | tempos, aparelho, rede e horário |

**Incidente — foto com rosto real (7.7–7.10):** uma foto com o rosto de uma pessoa real foi usada como foto da Patinha e chegou à vitrine pública. Providências: despublicação (01:19, o que também serviu de evidência do 7.7), troca por foto de animal e nova publicação. O sistema não tem como retirar uma foto interna (B-36), e apagar o arquivo pelo SQL ou pelo painel violaria as restrições do projeto (mutação fora das funções auditadas). Por isso, a foto continua no Storage do projeto do piloto, visível só para a equipe, e entrou no pacote de backup (P15.4). As cópias abertas no computador (dump, cópia do Storage, stack restaurado e arquivos de conferência) foram apagadas. **Destino pendente de decisão do responsável:** excluir o projeto do piloto e o pacote de backup elimina as cópias restantes (P15.10). **Atualização (12/12/2026, 18:08):** com a B-36 publicada no piloto (P15.13), o responsável retirou a foto pelo próprio sistema, com o motivo "Foto enviada por engano". A auditoria registrou "Foto retirada" (a foto não era capa nem estava em publicação), e a mensagem "Foto retirada." confirmou que o arquivo foi apagado do Storage. Resta a cópia dentro do pacote de backup, que sai com a exclusão dele no fechamento.

**Pedidos de interesse:** além do pedido do 7.9, o responsável enviou 3 pelo portal durante 7.10 e 7.12 (o último no teste do TalkBack, só com telefone). Os 4 aparecem uma vez cada, com conteúdos diferentes; não houve duplicação.

## P15.4 Fase 8 — backup e restauração (12/12/2026)

**Decisões do responsável (12/12/2026):**
- **D5:** backup numa pasta fora do repositório e do OneDrive, com acesso restrito à conta do responsável, ao sistema e aos administradores. Depois, compactado com 7-Zip (AES-256, nomes também criptografados), com senha só do responsável. O roteiro registrava que ele preferia não instalar programas; ele decidiu instalar o 7-Zip e o rclone.
- **D3:** rclone 1.76.1 pelo protocolo S3 do Storage, com uma chave S3 temporária criada pelo responsável e usada só no terminal dele.

**8.1 Backup:**

| Passo | Resultado |
|---|---|
| 8.1.1 Corte | Portal desligado às 14:55; contas de voluntário e celular desconectados, só o gestor no computador; nenhuma outra sessão com transação aberta (`pg_stat_activity`); migrações 16/16 iguais; commit `bcde769`. Contagens de referência: 26 tabelas do `app_private`, 3 contas em `auth.users` e 8 objetos (6 em `animal-photos`, 2 em `financial-attachments`; `institution-brand` vazio). |
| 8.1.2 Dump | Os três `--dry-run` conferiram com o roteiro. A primeira execução falhou antes de ler o banco, porque o Docker Desktop estava fechado (a CLI roda o `pg_dump` em contêiner); os arquivos vazios foram apagados. A segunda gravou `roles.sql` (414 bytes, sem senhas), `schema.sql` (342 KB) e `data.sql` (61 KB) às 15:10, com SHA-256 registrado. As linhas de cada tabela no `data.sql` batem com as contagens. Aviso do `pg_dump`: referência circular de chave estrangeira em `health_events`, tratada pela carga em modo réplica. |
| 8.1.3 Storage | Cópia dos 3 buckets: 6 fotos (655.723 bytes) e 2 comprovantes (2.166.786 bytes), iguais ao `rclone size` do piloto. Os 8 caminhos batem com `storage.objects` do dump nos dois sentidos, e cada tamanho bate com o metadado. Manifesto SHA-256 por arquivo. |
| 8.1.4 Fim do corte | Contagens repetidas idênticas às de 8.1.1; hashes do dump e do Storage reconferidos; portal religado às 15:21. Pacote 7-Zip testado pelo responsável ("Everything is Ok", 15 arquivos, 8 pastas) e hash do pacote registrado. |

**8.2 Restauração** num stack local exclusivo (D4), numa pasta fora do repositório, sem vínculo com projeto remoto, nas portas 56320–56329 e com o protocolo S3 ligado. As variáveis das funções foram definidas antes do primeiro `start`.

| Passo | Resultado |
|---|---|
| 8.2.1 | Stack vazio, sem migrações aplicadas; nenhum comando com `--remote`. |
| 8.2.2 | Papéis, schema e dados importados sem erros, depois dos passos manuais de P15.5. As 29 contagens (tabelas, contas e buckets) batem com as do piloto. Os 16 arquivos de migração copiados do commit `bcde769`, `migration repair --status applied` local e `migration list` igual ao do piloto. |
| 8.2.3 | Os 8 arquivos enviados ao S3 local, depois de conferido que o destino era o stack local. Baixados de volta, os 8 hashes batem com o manifesto. Os identificadores dos objetos foram mantidos, sem registros duplicados. |
| 8.2.4 | As funções respondem no stack restaurado. App gerado numa pasta à parte, apontando só para o stack local, sem referência ao piloto (o `dist/` publicado não foi tocado). Com o portal ligado no app local, a `portal-photos` emitiu uma URL assinada com a base do stack restaurado (`127.0.0.1:56321`), válida por 300 s, e a foto entregue tem o mesmo hash do manifesto. |
| 8.2.5 | Contagens e hashes conferidos (acima); 0 políticas para clientes nos buckets restaurados. |
| 8.2.6 | **Aprovado** pelo responsável no app local: login de gestor e voluntários com as senhas originais; a ficha da Patinha com as 2 fotos; o gestor baixou o comprovante; o voluntário que não é autor não vê o lançamento nem o comprovante, e o autor vê o próprio lançamento. |
| 8.2.7 | Cerca de 1 h do início do corte à conferência prática, incluindo os recomeços do stack. Perdas: nenhum dado do domínio, conta ou arquivo. Ficaram de fora as sessões abertas (é preciso entrar de novo). Cada arquivo ganhou uma versão nova no Storage, o que é esperado no envio. |

**Limpeza (autorizada pelo responsável):** os dumps e a cópia aberta do Storage foram apagados depois do teste do pacote; ficaram só o pacote criptografado, os manifestos e as contagens. O stack de restauração e a pasta dele foram apagados, contêineres e volumes incluídos. A demonstração e o isolado continuaram intactos (guarda: 9 animais, 3 contas, 16 objetos, 9 lançamentos). A chave S3 temporária foi apagada pelo responsável em 12/12/2026.

**Dado pessoal no backup:** a foto com rosto real do incidente de P15.3 também está no pacote, protegida pela senha. O backup foi feito com a etapa em claro de D5, sem considerar o incidente; pelo critério corrigido no roteiro (D5), um backup com dado pessoal real, mesmo acidental, deve ser gravado direto em volume criptografado. Desvio registrado. Os arquivos abertos foram apagados depois do pacote testado, conferido pela listagem da pasta. Enquanto o pacote existir, ele guarda um dado pessoal; o destino dele está pendente (P15.10).

## P15.5 Passos manuais descobertos na restauração

O roteiro marcava a ordem de importação como procedimento a ensaiar. O ensaio mostrou quatro passos que não estavam escritos:

1. **Permissão do dono das funções:** o dump de papéis cria o `app_api_owner`, mas não leva o `grant app_api_owner to postgres` (a CLI descarta concessões de pertencimento). Sem ele, 165 comandos do schema falharam com "must be able to SET ROLE". O stack, ainda vazio, foi recriado.
2. **Ordem das permissões do schema:** o dump concede `usage, create` no `app_private` e no `public` ao `app_api_owner` só no fim, mas transfere a posse das funções antes. Antes do `schema.sql`, é preciso criar o `app_private` e conceder essas permissões, como faz a migração da fundação. O stack foi recriado de novo, ainda vazio.
3. **Carga dos dados:** o `data.sql` começa com `SET session_replication_role = replica`, que o `postgres` local não pode definir. A carga foi feita com o superusuário local `supabase_admin`, só no stack de restauração.
4. **Envio ao Storage:** como os metadados já vêm do dump, o rclone considerava os arquivos presentes e só tentava ajustar a data (404). O envio exigiu `--ignore-times --no-update-modtime`. Cada objeto ganhou uma versão nova, com o mesmo identificador.

## P15.6 Achados

**Configuração e plataforma (corrigidos durante o piloto):**
- **Função `public.rls_auto_enable()`:** criada pela opção de RLS automático do painel, ficava executável por `anon` e `authenticated`. Revogada pelo responsável depois de ensaio no isolado (o gatilho continua ligando a RLS). O guia passa a pedir essa revogação.
- **`APP_TRUSTED_PROXY_HOPS` no Cloud:** precisa ser 2, e não 1. Corrigido no piloto (7.8) e nos documentos 08 e 18.

**Falhas de produto, sem correção nesta etapa** (registradas para decisão; nenhuma expõe dados):
- **Recuperação de senha mostra sucesso em qualquer erro diferente de 429.** Isso escondeu o 401 da chave malformada (6.2). Registro: B-37.
- **O build aceita uma chave publicável com formato inválido** e só falha em uso. Registro: B-38.
- **`/convite` diz "inválido ou expirou" também para o link já usado** com a conta confirmada. Registro: B-39.
- **A repetição do bootstrap antes do aceite reenvia o convite** e invalida o link anterior; a saída informa `invite_sent: true`. Registro: B-40.

**Observações, sem falha:**
- Com o portal desligado, a `portal-photos` responde 200 com fotos vazias, por desenho (`portal_photo_paths` não devolve nada). O roteiro esperava "recurso indisponível" e foi corrigido.
- As funções com `verify_jwt` aceitam a chave publicável no gateway; a recusa vem do banco (403). A barreira efetiva é o banco, como no desenho de 05.
- As imagens servidas pelas URLs assinadas não trazem `Cache-Control`; a resposta da `portal-photos` traz `no-store`.
- O `pages.dev` não envia HSTS.
- Os e-mails do Auth saem em inglês (modelos padrão), e o login por link mágico está ligado no projeto.
- O diretório `.wrangler/`, criado pelo deploy, não está no `.gitignore`. Foi apagado.
- O navegador embutido do Claude não registra service worker; o teste da PWA usou o Playwright.

**Pedidos do responsável durante o piloto:** B-34 (categoria na doação em dinheiro), B-35 (revisão de interface, incluindo o botão "Ver o portal" com o portal desligado), B-36 (retirada auditada de foto) e B-41 (manual de instalação para leigos e, depois, um script de instalação). Ver o registro de continuidade.

## P15.7 Correções nos documentos

- **Guia 08:**
  - §2.5: `APP_TRUSTED_PROXY_HOPS` = 2 no Supabase Cloud, com o motivo;
  - §3: revogação do `rls_auto_enable`, ordem dos passos e referência ao resultado do piloto;
  - §7: procedimento de backup e restauração com os comandos ensaiados.
- **Roteiro 18:**
  - situação do documento e ordem usada no piloto;
  - D3 e D5 decididos;
  - 2.4: revogação do `rls_auto_enable`;
  - 3.2 com `APP_TRUSTED_PROXY_HOPS=2`;
  - 6.1: o reenvio do convite na repetição;
  - 5.1a: a chave exata testada contra a API;
  - 7.8.4: fotos respondem 200 vazio com o portal desligado;
  - 8.1.2: Docker aberto;
  - 8.2.2 e 8.2.3: os passos manuais de P15.5;
  - seção 3: resultado do piloto.
- **Guia 08, §4:** reenvio do convite na repetição do bootstrap; **§9:** situação atualizada.
- **Registro de continuidade:** A-08 parcial, A-09 resolvida, B-19 e C-12 com o resultado do piloto, B-37 a B-41 novas.
- **Matriz 17:** evidências do piloto em T01, T05, T09, T10, T11 e T12; regra de verificação manual registrada acrescentada a §1 (P15.8); T01, T05 e T11 cobertos.

## P15.8 Situação dos critérios

A matriz (docs/17, §1) definia "coberto" como todos os cenários com teste automatizado aprovado; por essa regra, nenhum critério mudaria, porque as lacunas fechadas no piloto foram verificadas manualmente. **Decisão do responsável (12/12/2026):** aceitar como cobertura a verificação manual registrada no piloto quando o cenário não pode ser automatizado sem credenciais pessoais ou ambiente real; ele não quer fornecer dados de e-mail para automatizar o T01. A regra foi acrescentada a §1.

| Critério | Regra anterior | Com a regra de 12/12/2026 | Motivo |
|---|---|---|---|
| T01 | parcial | coberto | a lacuna era o SMTP real, verificado em 7.1. A expiração natural conta pelo teste automatizado do isolado; o 7.3, confirmação adicional no Cloud, ficou parcial e foi aceito assim pelo responsável, sem entrar na cobertura |
| T05 | parcial | coberto | 7.8 e 7.9 aprovados no proxy real, com troca de rede |
| T09 | coberto | coberto | confirmado em 7.5 e 7.7 |
| T10 | parcial | parcial | confirmado em 7.6; a anonimização continua adiada |
| T11 | parcial | coberto | a confirmação falada do TalkBack, única pendência, foi relatada em 7.12 |
| T12 | parcial | parcial | backup e restauração aprovados; medição no aparelho só com carga mínima; volume pendente |
| T13 | parcial | parcial | sem mudança |

Antes: 7 cobertos e 6 parciais. Agora: 10 cobertos (T01–T09 e T11) e 3 parciais (T10, T12 e T13).

## P15.9 Não verificado e limitações

- Medição em volume no aparelho real (T12), por falta de semente sintética remota (D2 a). **Atualização (12/12/2026):** a semente foi implementada (P15.15); falta executá-la no piloto e medir.
- Expiração natural do token no Cloud (7.3).
- Outros navegadores além do Chrome (Android) e do Chromium (Playwright) e da conferência do responsável no navegador do computador.
- Limpeza de órfãos no piloto (8.3, opcional): não executada. **Atualização (12/12/2026):** simulação com zero itens (P15.14); a execução não foi exercitada.
- Atualização do app já instalado: o PWA mostrou "Nova versão disponível" depois da republicação, mas o fluxo não foi testado como passo de aceite.
- A restauração foi ensaiada uma vez, em stack local. Não houve restauração num segundo projeto Cloud (D4 b).

## P15.10 Pendências para o responsável

- `npx wrangler@4.173.1 logout`, se não houver nova publicação.
- Decidir o destino do projeto do piloto e do pacote de backup (roteiro, 9.2). Os dois guardam a foto com rosto real do incidente de P15.3; excluí-los é a única forma de eliminá-la, porque não há retirada de foto no sistema (B-36). **Atualização (12/12/2026):** a foto foi retirada do projeto pelo próprio sistema (P15.13); resta a cópia no pacote de backup.
- B-37 a B-40: correções aprovadas e implementadas em 12/12/2026 (branch `fix/e7-b37-b40`; registro de continuidade); falta publicá-las no piloto, se for usado de novo. **Atualização (12/12/2026):** integradas na develop (PR #21); as de tela (B-37 e B-39) foram para o site do piloto no build da B-36 (P15.13), e a conferência do formato da chave (B-38) rodou nesse build. A B-40 é do script de bootstrap, que não foi usado de novo.

## P15.11 Revisão do Codex (adversarial-review), 3 de 3 ciclos

| Ciclo | Apontamento | Tratamento |
|---|---|---|
| 1 | (médio) T01, T05 e T11 marcados como "coberto" contradizem a definição da matriz (§1 exige teste automatizado), porque as lacunas foram fechadas por verificação manual | Pertinente. Os três ficaram parciais pela regra de §1, com a lacuna marcada como verificada manualmente; a mudança da regra virou proposta ao responsável (P15.8) |
| 2 | (médio) O guia 08 ainda dizia que o hook do piloto não tinha sido habilitado | Pertinente. Corrigidos o §2 (hook), o §4 (bootstrap remoto executado) e a linha da versão |
| 3 | (médio) A tabela de fechamento do roteiro (seção 3) dava a entender que 7.13 fecharia o T12, embora o piloto tenha usado só a carga mínima | Pertinente. A linha do T12 agora diz que 8.1 e 8.2 foram aprovados e que o 7.13 com carga mínima não fecha o critério. **Correção sem revisão do Codex** (limite de três ciclos atingido) |

O Codex não encontrou ref do projeto nem valor de segredo no diff. Nenhum apontamento foi descartado.

**Ciclos extras (4 a 8), autorizados pelo responsável em 12/12/2026** para deixar a documentação rígida e bem estruturada:

| Ciclo | Apontamento | Tratamento |
|---|---|---|
| 4 | (alto) O relatório dizia "só dados sintéticos", mas a foto com rosto real está no projeto e no backup | Pertinente. Exceção declarada nas condições e incidente descrito em P15.3, com providências e cópias restantes |
| 5 | (médio) O guia 08 §1 afirmava que o piloto usa dados exclusivamente sintéticos | Pertinente. A regra foi separada do incidente no guia e no roteiro |
| 6 | (médio) Os dumps ficam em claro até a compactação, sem rotina para interrupção | Pertinente. Rotina de falha e volume criptografado (roteiro D5; guia §7.1) |
| 7 | (alto) O critério do volume criptografado dependia do rótulo "dados reais", e não do conteúdo; (médio) 8.1.2 e 8.1.3 chamavam de criptografados arquivos ainda em claro | Pertinentes. Critério pelo conteúdo (qualquer dado pessoal real, mesmo acidental), desvio do piloto registrado e critérios de 8.1.2 e 8.1.3 corrigidos |
| 8 | (alto) A foto com dado pessoal continua no projeto e no pacote, e a decisão de eliminá-las está pendente | Pertinente, mas não é defeito do documento: depende da decisão do responsável (P15.10). Ciclos encerrados aqui; as correções do ciclo 7 foram revisadas no ciclo 8 sem novo apontamento sobre elas |

**Revisão da regra de cobertura (P15.8), 4 ciclos, depois da decisão do responsável de 12/12/2026:**

| Ciclo | Apontamento | Tratamento |
|---|---|---|
| 1 | (médio) O bloco de pendências da matriz ainda listava como dependências do piloto itens já encerrados; (médio) a regra não exigia aprovação por cenário | Pertinentes. Pendências atualizadas para 12/12/2026, com o bloco anterior rotulado como histórico; regra por cenário em §1, com as linhas "manual, piloto" nas evidências de T01, T05 e T11 |
| 2 | (médio) T01 coberto com o 7.3 parcial no Cloud | Esclarecido: o cenário de expiração conta pelo teste automatizado aprovado (§1); o 7.3 é confirmação adicional, aceita como parcial, fora da cobertura. Texto explícito na matriz e em P15.8 |
| 3 | (médio) A seção 3 do roteiro ainda fechava o T01 com 7.1–7.4 | Pertinente. T01 fecha com 7.1, 7.2 e 7.4 |
| 4 | Nenhum | Aprovado, sem apontamentos materiais |

## P15.12 Correções B-37 a B-40 (12/12/2026)

Aprovadas pelo responsável em 12/12/2026 e implementadas no branch `fix/e7-b37-b40`, a partir da develop. Não publicadas no piloto. Detalhes e evidências no registro de continuidade (B-37 a B-40 e C-06).

| Item | Mudança |
|---|---|
| B-37 | A recuperação de senha mostra "Não foi possível enviar o pedido agora…" em falha técnica (rede, 401/403, 5xx). Os demais erros mantêm a mensagem genérica, igual para qualquer e-mail |
| B-38 | `vite build` recusa a chave publicável fora do formato `sb_publishable_…`, sem repetir o valor. O CI passou a usar um marcador no formato |
| B-39 | O link inválido, expirado ou já usado mostra o mesmo texto em qualquer caso, com **Entrar** e **Solicitar novo link** |
| B-40 | Repetir o bootstrap não reenvia o convite a conta pendente, salvo com `--reenviar-convite`, e nunca a quem já aceitou |

**Testes executados:**
- Unidade: 50 arquivos, 408 testes aprovados.
- Integração no isolado: 12 arquivos, 146 aprovados e 1 pulado. A primeira rodada falhou em 38 testes porque o contêiner das Edge Functions do isolado estava parado desde antes destas mudanças; religado o contêiner, a rodada passou.
- E2E de identidade no isolado: 8 aprovados.
- Build com chave malformada recusado (saída 1, sem arquivos gerados); com chave no formato, aceito.
- Bootstrap real no isolado, com e-mail sintético: a 1ª execução convidou; a 2ª devolveu `invite_sent: false`, sem e-mail novo; com `--reenviar-convite`, um e-mail novo; com a conta confirmada, nada reenviado.
- A demonstração ficou intacta antes e depois (guard: 9 animais, 3 contas, 16 objetos, 9 lançamentos).

**Revisão do Codex:**

| Ciclo | Apontamento | Tratamento |
|---|---|---|
| 1 | (médio) C-06 ainda descrevia como atual o reenvio corrigido pela B-40 | Pertinente. C-06 alinhada |
| 2 | Nenhum | Aprovado, sem apontamentos materiais |

**Publicação no piloto (12/12/2026, com autorização do responsável para cada operação):**
- **Migração:** `db push --remote --dry-run` listou só `20261212000100_b36_photo_retirement.sql`. A primeira execução foi recusada pela CLI 3.5.0, que em modo agente exige `--yes` e não alterou nada; repetida com `--yes`, aplicou sem erro. `migration list --remote`: as 17 migrações nos dois lados.
- **Função:** `animal-photos` publicada (versão 9), ativa e com verificação de JWT; as três funções públicas seguem sem ela. Um pedido de retirada sem sessão recebeu 401.
- **Site:** build com só a URL do piloto e a chave publicável (a mesma do build anterior, lida do `dist/` publicado, sem ser impressa nem gravada), numa pasta temporária; o `dist/` anterior ficou como cópia. Inspeção antes de publicar (5.1a): exatamente uma chave publicável; aceita pela API (200) e recusada quando alterada (401); nenhum `sb_secret_` nem JWT de `service_role`; o diálogo de retirada está no bundle. As buscas da chave de servidor e da senha do banco, que são do responsável, não foram refeitas; o build recebeu só as duas variáveis públicas. Publicado na produção do Pages (branch `main`); o JS servido é idêntico ao inspecionado; `Cache-Control` e CSP conferidos como em 5.3.
- **Uso:** o responsável retirou a foto com rosto real (P15.3, incidente). Com isso, o diálogo foi visto funcionando no piloto, o que cobre a conferência visual que tinha ficado pendente.

## P15.13 Retirada auditada de foto, B-36 (12/12/2026)

Mudança de escopo aprovada pelo responsável em 12/12/2026, inclusive a recusa quando a foto está na publicação vigente. Integrada na develop (PR #22). Regras em docs/03 (seção de arquivos); modelo em docs/04; segurança em docs/05 §6; tela em docs/06; evidências na matriz (T02).

**O que foi feito:**
- Migração `20261212000100_b36_photo_retirement.sql`: campos de retirada em `animal_photos`; trigger que só aceita a transição de retirada; RPC `animal_photo_retire`, que roda sob a mesma trava das decisões de publicação; saída da publicação fora da vitrine e da capa; auditoria com o motivo; foto retirada fora da listagem, do acesso, do envio e da decisão de publicação e da URL pública; limpeza com o motivo `retired_photo`.
- Função `animal-photos`: pedido de retirada (`POST` JSON). Remove o arquivo depois da transação e, na leitura, revalida o acesso depois do download.
- Aba Fotos: "Retirar foto" só para o gestor, com diálogo que avisa que a retirada é definitiva e pede só o motivo ("Informe só o motivo, sem descrever a foto. Exemplo: foto enviada por engano.").
- Auditoria legível ("Foto retirada"), mensagens de erro e tipos do banco regenerados.

**Testes executados no isolado:**
- Banco (pgTAP): 12 arquivos, 444 aprovados (33 novos).
- Unidade: 51 arquivos, 414 aprovados.
- Integração: 12 arquivos, 149 aprovados e 1 pulado.
- E2E: 56 aprovados.
- A demonstração ficou intacta antes e depois (9 animais, 3 contas, 16 objetos, 9 lançamentos).

**Não verificado:**
- A corrida entre uma leitura e a retirada não tem teste determinístico. A revalidação depois do download reduz a janela; uma resposta já enviada não pode ser revogada (docs/05 §6).
- A tela não foi conferida visualmente no navegador; o diálogo foi testado em teste de unidade. **Atualização:** conferida no piloto, no uso real pelo responsável (abaixo).

**Revisão do Codex:**

| Ciclo | Apontamento | Tratamento |
|---|---|---|
| 1 | (alto) Uma leitura que já passou pela checagem de acesso podia entregar a foto depois da retirada | Pertinente. Acesso revalidado depois do download; limitação registrada em docs/05 |
| 2 | Nenhum | Aprovado, sem apontamentos materiais |

## P15.14 Limpeza de órfãos no piloto, 8.3 (12/12/2026)

- **Simulação:** `admin:storage-cleanup plan --grace-hours 24 --details`, sem `--local`, rodada pelo responsável no próprio terminal, com a chave de servidor digitada às escondidas e apagada da sessão no fim. Resultado: plano `a6f2c093`, **zero itens**, "Nenhum objeto órfão."
- **Leitura:** nenhum arquivo enviado há mais de 24 h está sem referência; a foto retirada não deixou arquivo. Arquivos das últimas 24 h ficam fora pela carência.
- **Execução:** não houve o que remover, então a execução controlada não pôde ser exercitada no piloto; continua verificada só no isolado (08 §5.1).
- **Próximo passo, decidido pelo responsável:** nova simulação depois da semente do T12 e antes do fechamento.
- **Segunda simulação (12/12/2026, depois da semente e da medição do T12):** mesmo comando e mesmo procedimento, rodada pelo responsável. Resultado: plano `4df6a67f`, **zero itens**, "Nenhum objeto órfão." A semente não envia fotos nem arquivos, e nenhum envio deixou objeto sem referência. Nada foi removido; o 8.3 fica encerrado no piloto.

## P15.15 Semente sintética de volume para o T12 (12/12/2026)

O responsável decidiu fazer também a medição em volume no aparelho (D2 revisto, opção b). A definição prévia (volume, telas, método) está em docs/18, D2; o uso, em 08 §5.2.

**O que foi feito:**
- `scripts/admin/pilot-seed-lib.mjs` e `pilot-seed.mjs` (`npm run admin:pilot-seed`): entram com a conta de gestor e a chave publicável e criam o volume só pelas RPCs da interface (`animal_create`, `health_event_create`, `animal_update`, `finance_category_create`, `finance_entry_create`, `finance_entry_reverse`). Sem chave de servidor, sem gravação direta em tabela, sem fotos e sem publicação.
- Senha pedida sem eco; recusa URL sem HTTPS, chave fora do formato publicável e conta que não seja de gestor ativo.
- Etiqueta aleatória por execução (`T12-xxxxxx`), nos nomes dos animais e das categorias. Retomável sem duplicar, com `--etiqueta` e `--data-base` impressos na primeira execução: cada evento de saúde leva o próprio número na descrição, e só os ausentes são criados (correção do ciclo 3 do Codex); histórico da ficha pesada contado antes, com a versão do animal conferida a cada edição; lançamentos e estornos com chave de idempotência determinística.
- Uma execução por vez por etiqueta, com trava no diretório temporário da máquina (correção do ciclo 2 do Codex); a trava não alcança outra máquina, e o guia pede rodar de um só computador.
- Origem conferida: um animal com o nome da semente só é reaproveitado se tiver a marca dela nas observações internas e não estiver arquivado; senão, o script para antes de qualquer criação ou alteração (correção do ciclo 1 do Codex).

**Testes executados no isolado:**
- Unidade `pilot-seed-lib.test.ts` (7 testes, sem rede, com banco falso em memória): limite de concorrência respeitado (mais de uma chamada simultânea, nunca mais de 4); parada na primeira falha, sem iniciar a fase seguinte; chaves de idempotência determinísticas e únicas; datas no período e nunca no futuro; animal só em despesa; estornos sempre em despesas, com a data do próprio lançamento, também no volume do piloto; animal preexistente sem a marca, com a marca de outro número, arquivado ou na ficha pesada: recusa sem nenhuma chamada que crie ou altere; trava: segunda execução com a mesma etiqueta recusada até a primeira liberar, outra etiqueta livre e etiqueta com caminho recusada; retomada com os eventos 1 e 2 gravados e o 0 e o 3 ausentes cria exatamente o 0 e o 3.
- Integração `pilot-seed.test.ts` (4 testes, uma chamada por vez; aprovados sozinhos em 2 execuções nesta versão): volume reduzido criado exatamente, com auditoria do gestor e nenhuma publicação; repetição sem duplicar nem gerar auditoria; duas quedas simuladas (durante os eventos e no meio dos lançamentos) completadas na execução seguinte; sem sessão, nada é criado; animal real com o nome da semente (típico e ficha pesada): recusa, sem evento, histórico, versão, categoria, lançamento ou auditoria novos. Os lançamentos do teste ficam em julho a setembro de 2026, período que nenhuma outra suíte soma: na primeira versão, com datas do último ano, entravam no saldo acumulado conferido em `finance.test.ts`, que falhou.
- Execução completa pelo script, com um gestor sintético do isolado: 0,4 min na primeira versão e 0,5 min na final, seguida de retomada com a etiqueta e a data impressas (0,3 min), que não criou nada: as contagens abaixo são as mesmas depois das duas, e os 1.800 eventos são todos distintos (animal e descrição). Contagens no banco: 301 animais (300 e a ficha pesada), 1.800 eventos de saúde (300 × 4 + 600), 500 registros de histórico na ficha pesada, 5.000 lançamentos (de 14/12/2021 a 12/12/2026; 833 ligados a animais), 50 estornos, 7.407 registros de auditoria e nenhuma publicação.
- Recusas do script: voluntário ("a conta precisa ser de gestor ativo"), gestor inativo e senha errada ("não foi possível entrar com essa conta"); chave `sb_secret_` e URL sem HTTPS recusadas antes de qualquer acesso. Nada foi criado nessas tentativas.
- Unidade completa: 52 arquivos, 421 aprovados.
- Trava no script real: com a trava presente, recusa antes de pedir a senha; depois de uma falha de login, a trava foi liberada.
- `tsc` e lint sem erros; Prettier aplicado.
- **Suíte de integração completa:** nas rodadas com este arquivo, 1 ou 2 testes de outros arquivos travaram até o tempo-limite de 30 s (`storage-cleanup.test.ts`, com `fetch failed` numa chamada que não chegou a ser respondida pelo gateway, e, numa rodada, testes de concorrência de `finance.test.ts`); numa rodada passou inteira (152 aprovados e 1 pulado). Sem este arquivo, de duas rodadas, uma também travou (concorrência de `finance.test.ts`) e outra passou (149 e 1 pulado). Nenhuma consulta lenta apareceu no banco durante um travamento. Conclusão: travamento intermitente do stack local no Docker Desktop do Windows, que já existia; este arquivo pode aumentar a chance, por somar carga. O CI, no Linux, roda a mesma suíte. Para reduzir a carga, o teste de integração faz uma chamada por vez, e a concorrência fica no teste de unidade.

**Não verificado:** a execução no piloto, que depende de autorização própria, e o tempo pela internet; a medição no aparelho, que é feita pelo responsável. A causa exata do travamento intermitente local não foi isolada.

**Revisão do Codex:**

| Ciclo | Apontamento | Tratamento |
|---|---|---|
| 1 | (alto) A semente reaproveitava animais só pelo nome e podia acrescentar eventos e 500 alterações a um animal real com esse nome, inclusive arquivado | Pertinente. Etiqueta aleatória por execução e marca de origem nas observações internas, conferida antes de qualquer criação ou alteração; testes de colisão na unidade e na integração |
| 2 | Colisão resolvida. (médio) Duas retomadas simultâneas com a mesma etiqueta podiam contar os mesmos eventos e duplicá-los | Pertinente. Trava local por etiqueta; o histórico da ficha pesada já era protegido pela versão do animal. Trava entre máquinas não implementada (mudaria as RPCs, fora do escopo); o guia pede rodar de um só computador |
| 3 | Marca e trava confirmadas. (alto) A retomada completava eventos pela contagem: com quedas no meio, podia repetir um evento e deixar outro faltando (o total ficava certo) | Pertinente. Cada evento leva o próprio número na descrição, e a retomada cria só os ausentes; teste de unidade do caso apontado. **Correção não revisada pelo Codex** (limite de 3 ciclos atingido); aceita pelo responsável em 12/12/2026, sem quarta revisão |

## P15.16 Semente no piloto e medição em volume no aparelho, T12 (12/12/2026)

**Semente no piloto (autorizada pelo responsável):** `npm run admin:pilot-seed` executado pelo responsável no próprio terminal, com a conta de gestor do piloto e a chave publicável, senha digitada sem eco. Concluído em 3,5 min, sem erro e sem retomada: 300 animais e a ficha pesada (600 eventos de saúde, 500 registros de histórico), 5.000 lançamentos e 50 estornos. Nenhum dado publicado no portal. Os registros não podem ser apagados; somem com a exclusão do projeto no fechamento.

**Medição (7.13 com o volume de D2 b):** Samsung A54, app instalado (PWA), conta de gestor, em 12/12/2026 à noite. Duas rodadas gravadas na tela pelo responsável: Wi-Fi (7 min 06 s) e dados móveis (3 min 25 s). Tempos lidos por Claude Code quadro a quadro, a 10 quadros por segundo, do primeiro quadro em que a tela reage ao toque até o conteúdo aparecer; margem de cerca de 0,1 s, porque o vídeo não mostra o toque.

| Tela | Wi-Fi | Dados móveis |
|---|---|---|
| Animais, abrir a lista (306 animais) | 0,3 s | 0,3 s |
| Animais, "Próxima" | 0,1 a 0,2 s por página (até a 16ª) | 0,2 a 0,3 s |
| Busca "ficha pesada" | 0,2 s | 0,2 s |
| Abrir a ficha pesada | 0,3 s | 0,3 a 0,4 s |
| Aba Saúde (600 eventos) | até 0,2 s | até 0,2 s |
| Aba Histórico (500 registros) | 0,5 s | 0,5 s |
| Financeiro, "Todo o histórico" (totais de 5 anos) | 0,3 s | 0,2 a 0,3 s |
| Financeiro, "Próxima" | 0,1 a 0,2 s por página | 0,3 s |
| Financeiro, filtro por tipo (Despesa) | 0,2 s | 0,4 s |
| Auditoria, abrir | 0,3 s | 0,9 s |
| Auditoria, "Próxima" | 0,1 a 0,2 s por página | 0,1 a 0,2 s |
| Relatório Animais por situação e espécie | gerado em 0,1 s; CSV baixado em cerca de 1 s | gerado em 0,9 s; CSV em cerca de 1 s |
| Relatório Receitas e despesas por categoria | só no mês atual (0,3 s): o período de 5 anos não foi usado nesta rodada | 5 anos (12/12/2021 a 12/12/2026): gerado em 0,7 s; CSV de 0,55 KB em cerca de 1 s |
| Relatório Despesas por animal, 1 ano | gerado em 0,2 s; CSV de 2,86 KB em cerca de 1 s | gerado em 0,2 s; CSV de 2,86 KB em cerca de 1 s |

**Última página:** no Wi-Fi, o responsável foi até o fim das três listas, porque a paginação só tem Anterior e Próxima: Financeiro, 250 páginas (1 a 251) em 2 min, cerca de 0,5 s por página contando o toque; Auditoria, 149 páginas (1 a 150) em 49 s; Animais, 16 páginas. A última página carregou como a primeira. Nos dados móveis, cerca de 10 páginas por lista.

**Resultado:** nenhuma tela passou de 1 s, nenhum erro, tela em branco ou travamento. A mais lenta foi a abertura da Auditoria nos dados móveis (0,9 s). Sem meta numérica (RNF-07). No isolado, a aba Saúde da ficha pesada levou 2,6 s no celular emulado (P11.6); no aparelho real, menos de 0,2 s.

**Desvios do método definido em D2 b:**
- cada tela foi medida uma vez por rede, não três com mediana; nas páginas há dezenas de amostras;
- "última página" medida só no Wi-Fi;
- o relatório por categoria em 5 anos só foi medido nos dados móveis;
- o número de linhas dos CSV não foi contado no aparelho; registrou-se o tamanho do arquivo.

**Achados de interface:**
- sem como pular para a última página ou para uma página escolhida em listas longas (251 páginas no Financeiro); registrado como proposta dentro da B-42;
- cartões que mudam de forma conforme o texto (Financeiro e Auditoria); registrado como B-42, de prioridade alta, para depois da medição.

**Decisão do responsável (12/12/2026):** perguntado se refaria as medições que faltaram, decidiu manter como está, porque repetir não mudaria a conclusão, e marcar o T12 como coberto por verificação manual registrada, com os desvios acima. Matriz: 11 critérios cobertos (T01–T09, T11 e T12) e 2 parciais (T10 e T13).

## P15.17 Revisão visual: posição fixa e lugar previsível das ações, B-42 com B-35 e B-04 (12/12/2026)

Proposta mostrada ao responsável com capturas de 42 telas da gestora no isolado, com dados fictícios, no celular (390 px) e no computador (1280 px). O responsável aprovou tudo em 12/12/2026, inclusive as quatro decisões de lugar e de uso. Só apresentação: nenhuma regra, migração, função do servidor ou permissão mudou.

**Inventário antes:** o detector automático (linha flexível que quebrou e texto com " · " em mais de uma linha) marcou 17 padrões no celular. No computador as telas já ficavam alinhadas.

**O que foi feito:**
- Componentes compartilhados (`src/components/ui/`):
  - `PageHeader`: título e ação principal na mesma linha; a descrição vem abaixo;
  - `ItemHeader`: título à esquerda; valor, selo ou ação curta numa coluna própria à direita;
  - `DetailList`: rótulo e valor em colunas de largura fixa;
  - `ActionRow`: ações do cartão à direita;
  - `Pager`: Primeira, Anterior, escolha da página, Próxima e Última; no celular os botões mostram o símbolo e o nome acessível continua sendo a palavra;
  - `ScrollTabs`: abas numa linha que desliza, com a aba ativa trazida à vista e teclado (setas, Home e End);
  - `MoreActions`: botão "Mais" que mostra ações secundárias, fecha com Esc ou toque fora.
- Cartões com posição fixa: Financeiro (valor na coluna da direita, com o tipo abaixo), Auditoria (rótulo e valor em vez de " · "), Pendências, Adoções (pedidos e adoções efetivadas), Equipe, Categorias, Saúde (campos de cada tipo de evento), Histórico, Publicação, Fotos e lista de animais (selos curtos, "Estável" com "Saúde:" no nome acessível).
- Decisões aprovadas:
  1. Pedidos de interesse: ação principal destacada, "Rejeitar pedido" ao lado e as demais no menu "Mais".
  2. Abas da ficha, do Financeiro e das Adoções: uma linha deslizável no celular.
  3. Barra do topo no celular: conta do usuário num botão com as iniciais (nome, papel e Sair); o nome da instituição usa até duas linhas.
  4. Lugar das ações: "Novo lançamento" e "Cadastrar animal" fixos ao lado do título; "Editar dados" no topo da ficha e "Arquivar registro" no fim da aba Dados, em cor de alerta (arquivado, o topo mostra "Restaurar do arquivo" para o gestor); filtros de Animais e Auditoria aplicam ao escolher, sem "Filtrar", e a busca por nome aplica ao parar de digitar (Enter aplica na hora); "Limpar filtros" nessas listas; paginação completa em Animais, Auditoria, Pendências, Adoções e Financeiro; atalhos da Visão geral com rótulo curto no celular ("Novo", "Portal").
- B-35: botão "Adicionar" das Categorias alinhado ao campo mesmo com mensagem de erro; "Editar" curto, com o nome completo no nome acessível; máscara de moeda nos campos de valor ("R$ 1.234,56"), com centavos completados ao sair do campo e o mesmo texto decimal exato na gravação; a máscara não descarta dígitos: terceira casa decimal ou inteiro acima do limite ficam no campo e a validação recusa com mensagem; "Ver o portal" só com o portal ligado; texto em cada grupo de Categorias dizendo a quais lançamentos se aplica, conforme a regra atual (a mudança continua na B-34).
- Barra de salvar das Configurações e logotipo em grade fixa; botões do cadastro de animal empilhados no celular; cabeçalho dos relatórios com "Exportar CSV" em coluna própria.
- `docs/06` §2 registra o padrão.

**Inventário depois:** mesmo detector no celular (390 px). Primeira passada: 42 telas da gestora e 12 do voluntário, com uma ocorrência (botões do cadastro de animal), corrigida. Passada final, depois das correções da revisão: 35 telas da gestora (sem a ficha pesada do T12, porque o E2E reinicia o banco isolado e a semente de volume não foi refeita) e 12 do voluntário, com zero ocorrências e nenhuma rolagem lateral. Os selos da lista de animais podem ir para a linha de baixo em tela mais estreita que 390 px (decisão do ciclo 2 da revisão: melhor quebrar que esconder).

**Testes executados no isolado:**
- Unidade: 55 arquivos, 447 aprovados (componentes novos, ações do pedido, filtros da lista de animais, paginação, máscara de moeda e atalho do portal).
- E2E: 56 aprovados na rodada completa; depois da correção do ciclo 2, o arquivo do Financeiro de novo (10 aprovados).
- Tipos, lint (só os 4 avisos antigos) e build aprovados; formatação conferida no conteúdo commitado.
- Banco e integração não rodados: nada no servidor mudou.
- A demonstração ficou intacta (9 animais, 3 contas, 16 objetos, 9 lançamentos).

**Não verificado:**
- Conferência no aparelho do responsável: depende de publicar no piloto, com autorização.
- Largura de 320 px não passou pelo detector; só 390 e 1280 px.
- Leitor de tela real não foi usado; nomes acessíveis conferidos em teste de unidade e pelo axe do E2E.
- O campo de arquivo mostra o texto do navegador; nas capturas em inglês aparecia "Choose File", e em navegador em português aparece em português.

**Revisão do Codex (adversarial-review), 3 de 3 ciclos:**

| Ciclo | Apontamento | Tratamento |
|---|---|---|
| 1 | (alto) A máscara cortava casas decimais e dígitos além do limite e podia gravar outro valor sem aviso | Pertinente. Nada é descartado; o valor fica inválido e a validação recusa com mensagem |
| 1 | (E2E, achado nos testes) Botão de iniciais com nome acessível diferente do texto visível (axe) e painel fechado duplicando o papel na página | Corrigido: nome pelo conteúdo e painel só existe aberto (o menu "Mais" também) |
| 2 | (alto) Valor colado com ponto e casas a mais ("12.3456") virava outro valor válido | Pertinente. Texto colado inválido fica como veio, para a validação recusar |
| 2 | (médio) Selos da lista de animais podiam ficar cortados em tela estreita | Pertinente. Os selos passam para a linha de baixo em vez de sumir |
| 3 | Nenhum | Aprovado, sem apontamentos materiais |

Nenhum apontamento descartado nem pendente.

**Ajustes pedidos pelo responsável na conferência pelo celular (13/12/2026), depois dos 3 ciclos do Codex:**
- Título e ação principal centrados na mesma linha, com respiro antes da descrição (o botão encostava na descrição).
- "Voltar para animais" virou botão com seta e alvo de toque de 44 px, na ficha e no cadastro.
- Máscara de valor no estilo de caixa eletrônico: a vírgula fica fixa em duas casas e cada dígito entra pela direita ("1500" → "R$ 15,00"). Valor colado de uma vez continua lido em reais; colado inválido fica como veio. O valor gravado continua decimal exato.
- Textos enxutos em todas as telas internas: explicações de regra saíram da tela e foram para "Como funciona?", recolhido (Financeiro, Pendências, Adoções, Auditoria, Relatórios, cadastro de animal e Saúde). No Financeiro, o parágrafo e as dicas repetidas dos totais saíram, e o filtro Tipo foi para o cabeçalho da lista ("Lançamentos do período"), cuja posição já mostra que ele não muda os totais. Dicas de formulário reduzidas ao que evita erro; "Opcional." saiu, porque os obrigatórios já têm asterisco. Nenhuma regra mudou.

Testes desses ajustes: unidade 55 arquivos, 447 aprovados; tipos e lint aprovados; E2E completo no isolado, 56 aprovados (dois textos conferidos pelo E2E foram atualizados); build aprovado.

**Sem revisão do Codex:** esses ajustes vieram depois do terceiro ciclo, o limite da etapa. Entram por decisão explícita do responsável, que conferiu os três primeiros no celular e pediu o envio.

## P15.18 Manual de uso dentro do sistema, B-43 (13/12/2026)

Pedido do responsável na conferência da B-42 pelo celular, aprovado em 13/12/2026 com três decisões: o manual fica em "Ajuda", no menu do painel; cobre as tarefas do dia a dia e perguntas frequentes, detalhado e com imagens; e usa as cores e a logo do produto, fixas, para não precisar ser adaptado a cada instalação. Registrado como B-43 no registro de continuidade. Publicação no piloto junto com a B-42.

**O que foi feito:**
- Página `/app/ajuda` ("Manual de uso"), com item "Ajuda" no fim do menu, para gestor e voluntário. Cada perfil vê só as seções e os tópicos que usa: o voluntário não vê Relatórios, Equipe, Auditoria, Configurações, estorno, categorias nem decisão de pendências, e vê tópicos próprios (acompanhar as suas propostas, seus lançamentos).
- 14 seções com tópicos recolhíveis, passos numerados com os nomes exatos dos botões, dicas e 24 imagens da tela no celular; 9 perguntas frequentes. Busca sem acento ("estorno" acha "Estornar"), sumário com links e link direto para cada tópico (`/app/ajuda#estornar`).
- Cores do produto num escopo próprio (`.product-brand`), que prevalece sobre as cores configuradas pela instituição.
- Imagens em `public/ajuda/` (WebP, cerca de 1 MB no total), carregadas só ao abrir o tópico e fora da lista de precache da PWA; a instalação do aplicativo não fica mais pesada. Ficam sob a regra geral de cache do `_headers` (`no-cache`), sem acrescentar regras ao limite do Cloudflare Pages.
- Capturas feitas no ambiente isolado com a semente de demonstração (dados fictícios, domínio `exemplo.test`), em 390 px, com o Edge do Windows em português (o Chromium do Playwright mostrava o campo de arquivo em inglês). Cada nome de botão e comportamento citado foi conferido no código das telas.

**Testes executados no isolado:**
- Unidade: 57 arquivos, 455 aprovados (filtro por perfil, busca, tópico com passos, imagem e dica, cores do produto, identificadores únicos, imagens citadas e existentes, imagens fora do precache).
- E2E: novo `ajuda.spec.ts` (menu, busca, imagem carregada, link direto) e a página incluída na verificação de acessibilidade em celular, computador e 320 px; 8 aprovados nesses dois arquivos.
- Tipos e lint aprovados.

**Não verificado:** leitor de tela real; conferência no aparelho do responsável (depende da publicação no piloto); as imagens precisam ser refeitas se as telas mudarem (o script de captura não está versionado).

**Revisão do Codex (adversarial-review, base `feat/b42-revisao-visual`):**

| Ciclo | Apontamento | Tratamento |
|---|---|---|
| 1 | (alto) O tópico de adoção, visível ao voluntário, manda informar nome e contato do adotante, o que contrariaria a restrição de PII do adotante ao gestor (03 §4.2 e §4.8) | Descartado: o manual descreve o fluxo implementado desde a E3 e documentado. O 04 exige nome e contato na confirmação da adoção, e a proposta do voluntário é a forma de confirmação prevista para ele (03 §4.8). A restrição do 03 é de consulta: o banco retira nome e contato do que o voluntário vê nas pendências e nas adoções efetivadas. A dica do tópico passou a dizer isso com precisão |
| 2 | Nenhum | Aprovado, sem apontamentos materiais (dados do adotante esclarecidos; capturas com dados fictícios; imagens fora do cache da PWA) |

Nenhum apontamento pendente. Um descartado (ciclo 1), com o motivo acima.

**Publicação no piloto (13/12/2026):** com a B-42, depois da integração na `develop` (PR #25) e com autorização do responsável no chat. Conferido por `curl`: a página inicial serve o JavaScript novo; `/app/animais` e `/app/ajuda` respondem 200 com `no-cache`; as imagens de `/ajuda/` respondem 200 como `image/webp`; `sw.js` e o manifesto seguem com `no-cache, must-revalidate`, os assets com `immutable` e a CSP presente; o `sw.js` não cita `/ajuda/`.

## P15.19 Manual por dispositivo, uma imagem por passo, B-44 (13/12/2026)

Pedido do responsável depois de ver a B-43 no piloto: a Ajuda deve acompanhar o layout em uso (telas e instruções do computador no computador, do celular no celular) e mostrar a tela de cada passo, apontando onde tocar ou clicar. Registrado como B-44 no registro de continuidade.

**O que foi feito:**
- O dispositivo segue o mesmo ponto em que o painel troca o menu de três linhas pelo menu lateral (768 px). A chave "Ver telas de: Celular | Computador" permite ver a outra versão.
- Cada passo com ação tem a própria imagem: 90 passos, cada um capturado nos dois dispositivos (180 imagens WebP, cerca de 5,4 MB no total, cerca de 30 KB cada). O ponto a tocar ou clicar aparece destacado, com o resto da tela escurecido e um rótulo ("Toque aqui", "Clique aqui", "Preencha e confirme"). A imagem fica sob o texto do passo, num quadro de aparelho (celular) ou de janela (computador). O texto alternativo repete o passo.
- O texto é escrito para o celular e trocado para o computador ("toque" por "clique"). Onde a tela muda de fato, o passo tem as duas versões: menu, conta, instalação, resumo do mês, abas da ficha e envio de fotos.
- As imagens continuam carregando só ao abrir o tópico, agora em `/ajuda/celular/` e `/ajuda/computador/`, fora do precache da PWA e sob a regra geral de cache do `_headers`.
- Capturas no ambiente isolado com a semente de demonstração (dados fictícios), em 390×844 e 1280×800, com o Edge do Windows em português. Nenhum formulário foi enviado: os diálogos foram abertos e cancelados.

**Testes executados no isolado:**
- Unidade: 57 arquivos, 459 aprovados. Novos ou alterados: telas e texto do celular no layout de celular; do computador no layout de computador, com as versões próprias; a chave troca as telas; uma imagem por passo com ação; nos dois dispositivos, cada imagem citada existe e nenhuma sobra.
- E2E completo: 53 aprovados, 1 falha e 3 não executados na primeira rodada. A falha foi em `settings-tabs.spec.ts`: o aviso "A frase de abertura foi atualizada." não apareceu em 5 s, sem relação com o manual. Na reexecução de `settings-tabs`, `finance`, `ajuda` e `acessibilidade`, os 22 passaram, incluindo o teste que tinha falhado e os três não executados. `ajuda.spec.ts` passou a conferir as telas do celular e, ao mudar a janela para 1280 px, as do computador.
- Tipos, lint, Prettier e build aprovados: o `dist` traz 90 imagens por dispositivo, e o `sw.js` não cita `/ajuda/`.

**Não verificado:** conferência no aparelho do responsável (depende da publicação no piloto, que precisa de autorização própria); leitor de tela real. As imagens precisam ser refeitas se as telas mudarem, e o script de captura não está versionado.


**Revisão do Codex (adversarial-review, base `develop`):**

| Ciclo | Apontamento | Tratamento |
|---|---|---|
| 1 | Nenhum | Aprovado, sem apontamentos materiais (filtro por perfil, imagens por dispositivo, imagens fora do precache). O Codex não abriu as 180 capturas; elas foram conferidas uma a uma por quem implementou, em folhas de contato (destaque no lugar certo, só dados fictícios), e foram geradas sem metadados |

Nenhum apontamento pendente ou descartado.

**Publicação no piloto (13/12/2026):** depois da integração na `develop` (PR #26, `c5aaf21`) e com autorização do responsável no chat. Build com a URL do piloto e a mesma chave publicável da publicação anterior: uma só chave, idêntica à anterior, e só a origem do piloto. As menções a `localhost` no pacote são constantes internas das bibliotecas, iguais às da publicação anterior; nenhum endereço da rede local. A chave responde 200 em `/auth/v1/settings` (401 sem ela) e em `rpc/portal_config`. Conferido por `curl`: a página inicial serve o JavaScript novo; `/app/ajuda` e `/app/animais` respondem 200 com `no-cache`; as imagens de `/ajuda/celular/` e `/ajuda/computador/` respondem 200 como `image/webp`; `sw.js` e manifesto seguem com `no-cache, must-revalidate`, assets com `immutable`, asset inexistente devolve a página do app com `no-cache`, e a CSP está presente; o `sw.js` não cita `/ajuda/`. As imagens antigas da B-43, fora desta publicação, já não são servidas (a cópia em cache na rede da Cloudflare expira sozinha, e nenhuma página as cita).

## P15.20 Manual mais detalhado e cartões estáveis, B-45 (13/12/2026)

Pedido do responsável ao conferir a B-44 no piloto. Registrado como B-45 no registro de continuidade.

**O que foi feito:**
- Uma ação por passo, cada uma com a sua tela, inclusive os botões de salvar, confirmar e enviar. "Ajuste os campos, informe o motivo e toque em Salvar correção", por exemplo, virou três passos, cada um com a sua imagem. São 194 passos com imagem (eram 90), capturados no celular e no computador: 388 imagens WebP, cerca de 12 MB, carregadas só ao abrir o tópico e fora do precache da PWA.
- O destaque da imagem passou a incluir o rótulo do campo, e os campos aparecem preenchidos com exemplos fictícios (por exemplo, "Peso anotado errado (fictício)" no motivo da correção). Nenhum formulário foi enviado: os diálogos foram abertos e cancelados, e as alterações das Configurações foram descartadas.
- Configurações dividida em oito partes: como a tela funciona (abas e barra de salvar), nome, descrição e cores, logotipo (salvo na hora), contatos e doações, redes sociais, portal público, fuso horário, e modelo e capa. Cada parte que depende da barra termina no passo do botão de salvar da sua aba.
- Também ganharam passos próprios: senha esquecida, primeiro acesso por convite, categoria (tipo, nome, adicionar, editar e salvar), equipe (nome, e-mail, perfil, enviar, editar, desativar e confirmar), pendências (filtros, conferência, rejeição com motivo) e relatórios (período, filtros, resultado).
- Cartões recolhíveis (tópicos e perguntas frequentes): o destaque ao passar o mouse vale para o cartão inteiro (borda e cor do título) e só com o cartão fechado. Antes, o fundo do título mudava para a mesma cor do fundo das perguntas frequentes e, com o cartão aberto, coloria só a faixa de cima, separada do conteúdo.
- Capturas com movimento reduzido, porque a rolagem suave da página deixava algumas fotos no meio da rolagem.

**Testes executados no isolado:**
- Unidade: 57 arquivos, 460 aprovados. Novo: cada parte das Configurações que depende da barra termina no passo de salvar da aba. Atualizado: o tópico de lançamento tem 10 passos com imagem. Nos dois dispositivos, cada imagem citada existe e nenhuma sobra.
- E2E completo: 49 aprovados, 3 falhas e 5 não executados na primeira rodada. As falhas foram em `portal-appearance`, `portal` (com "fetch failed" da API local) e `settings-tabs`, sem relação com o manual. Na reexecução de `portal-appearance`, `portal`, `settings-tabs`, `finance`, `ajuda` e `acessibilidade`, os 30 passaram.
- Tipos, lint, Prettier e build aprovados: o `dist` traz 194 imagens por dispositivo, e o `sw.js` não cita `/ajuda/`.
- Conferência visual: as 388 capturas, uma a uma, em folhas de contato; o efeito do mouse, fotografado com o cartão fechado e aberto.

**Não verificado:** conferência no aparelho do responsável (depende da publicação no piloto, que precisa de autorização própria); leitor de tela real. As imagens precisam ser refeitas se as telas mudarem, e o script de captura não está versionado.

**Revisão do Codex (adversarial, base `develop`):**

| Ciclo | Apontamento | Decisão |
| --- | --- | --- |
| 1 | [médio] Ainda havia passos com duas ações: dois filtros, duas datas, duas cores, dois campos ou dois botões em um passo só. | Corrigido. Treze passos foram divididos: filtros de animais, pendências e auditoria; datas do financeiro, relatórios e auditoria; modalidade e condição; localização e observações; disponível e publicar; nome e contato do adotante; iniciar análise e aprovar pedido; cor principal e secundária; e-mail e telefone. As telas novas foram capturadas e conferidas (188 passos com imagem). Depois da correção: unitários 460 aprovados; E2E de `ajuda` e `acessibilidade` com 8 aprovados; tipos, lint e build aprovados. |
| 2 | [médio] "Rejeitar pedido" juntava o botão e o motivo, que fica na janela aberta pelo botão. | Corrigido, e o mesmo padrão foi procurado no manual inteiro. Em adoções, cada mudança de pedido ganhou o passo do "Confirmar" da janela; rejeitar e encerrar sem adoção ganharam os passos do motivo e da confirmação. No lançamento, o vínculo a um animal ganhou os passos da busca e da escolha. O cancelamento de pendência pelo voluntário ganhou os passos do motivo e de "Confirmar cancelamento". Os passos "Abra X e toque em Y" passaram a "Na tela X, toque em Y". Agora são 187 passos com imagem. |
| 3 | [médio] A reativação de integrante ainda é um passo só de texto, sem imagem, que junta tocar em "Reativar" e confirmar. Sugere também um teste que exija imagem em todo passo com ação. | Corrigido por decisão do responsável (14/12/2026), **sem revisão do Codex**, porque o limite de três ciclos já tinha sido atingido. A reativação virou dois passos com imagem; nas capturas, a Voluntária B foi desativada e reativada só na demonstração local. Um teste novo exige imagem em todo passo com ação, salvo exceções justificadas: e-mail e tela do link de convite, fora do painel ou dependentes de um convite real, e revisão de suspensão preventiva, estado que a demonstração não tem. O teste achou mais um passo sem imagem, "Restaurar do arquivo", que virou cinco passos com imagem (o restaurar foi cancelado nas capturas). Agora são 194 passos com imagem. Depois da correção: unitários 461 aprovados; E2E de `ajuda` e `acessibilidade` aprovados; tipos, lint e build aprovados. |

## P15.21 Marca do CampusPet com cor fixa e menção no portal, B-46 (13/12/2026)

Pedido do responsável ao conferir a B-45. Registrado como B-46 no registro de continuidade, em PR separado.

**O que foi feito:**
- A classe `product-brand`, criada na B-43 para o manual, repõe os tons `brand-*` do produto num escopo próprio. Agora ela também vale para a assinatura "CampusPet · Sobre" do menu do painel, a página "Sobre o aplicativo", o logotipo da entrada da equipe e a entrada neutra do portal desligado (que passou a usar o logotipo do produto).
- No rodapé do portal público, entre o nome da instituição e "Acesso da equipe", entrou o selo "Feito com CampusPet": logotipo e texto na cor do produto, sobre fundo branco, para manter o contraste com qualquer cor escolhida pela instituição. Ele não leva a nenhuma página, porque "Sobre o aplicativo" fica dentro do painel.
- Sem mudança no banco, nas permissões, nos dados exibidos ou nas cores da instituição no restante do portal e do painel.

**Testes executados no isolado:**
- Unitários: 57 arquivos, 462 aprovados. Novos: o rodapé do portal tem o selo nas cores do produto, e a página Sobre usa as cores do produto.
- E2E completo (57 testes): 55 aprovados, 1 falha e 1 não executado, ambos no arquivo `portal`. A falha foi em "portal continua navegável quando a vitrine e o logotipo recebem 429 (B-19)", com o título da instituição ausente, a mesma que já tinha aparecido na bateria completa da B-45. Rodado sozinho, o arquivo `portal` passou duas vezes seguidas (8 de 8); a falha parece depender do estado deixado pelos testes anteriores na bateria completa, e não do rodapé. Fica registrada como instabilidade a investigar.
- Tipos, lint e build aprovados.
- Conferência visual com a instituição em azul: menu do painel, página Sobre e rodapé do portal no computador e no celular.

**Revisão do Codex (adversarial, base `develop`):** ciclo 1 aprovado, sem apontamentos.

**Não verificado:** conferência no aparelho do responsável e publicação no piloto (autorização à parte).

**Ambiente:** ao religar o Docker, as funções do servidor do Supabase isolado não voltaram sozinhas, e a semente da demonstração falhou no envio do logotipo (503). Foram religadas, e a semente rodou até o fim.

## P15.22 Modo escuro do painel, B-47 (13/12/2026)

Pedido do responsável depois da B-46 e aprovado **só no painel**: 01 e 06 seguem excluindo o tema escuro do portal público. Registrado como B-47 no registro de continuidade, com a correção do 06 nesta branch.

**O que foi feito:**
- Na barra de cima, ao lado de quem está conectado (versão final: no mesmo bloco do "Sair", no computador, e no painel da conta, no celular; ver os ajustes abaixo), um botão pequeno mostra o ícone do tema atual e abre as opções Automático (segue o tema do aparelho), Claro e Escuro, como rádios acessíveis; fecha com Esc, com um toque fora ou ao escolher. A primeira versão ficava no menu lateral, como um grupo de três botões; o responsável achou que ocupava espaço demais, e ele foi trocado por esse botão. A escolha fica só no aparelho (`localStorage`), sem dado pessoal nem ida ao servidor.
- O `AppLayout` marca `data-theme="dark"` no documento enquanto o painel está aberto e retira a marca ao sair. Portal, entrada da equipe e páginas sem login continuam claros. A cor da barra do navegador acompanha o tema e volta ao normal na saída.
- Tokens novos: `surface` (fundo de cartões, campos e barras, no lugar de `bg-white`), `brand-solid` e `brand-solid-strong` (fundo da marca sob texto branco, no lugar de `bg-brand-700/800`) e `danger-solid` (botão destrutivo). No claro, os valores são os mesmos de antes.
- No escuro: a escala slate e as cores de estado (vermelho, verde, âmbar, azul) se invertem; fundo e cartões ficam azul-escuros; os tons de texto da marca clareiam a partir da cor da instituição, que `applyBrandTheme` passou a publicar crua em `--brand-primary` e `--brand-secondary`. Os fundos sólidos continuam na cor da instituição, já validada com texto branco. A classe `product-brand` (manual e marca do CampusPet) também tem a sua versão escura.
- Ficam com cor fixa nos dois temas: o fundo atrás das janelas, o aviso de atualização da PWA e a moldura de celular do manual.

**Testes executados no isolado:**
- Unitários: 58 arquivos, 467 aprovados. Novos (5): Automático segue o sistema; preferência salva e valor inválido; a escolha marca o documento, fica salva e some ao sair do painel; sistema escuro abre o painel no escuro; grupo acessível pelo nome.
- Tipos, lint e build aprovados.
- E2E completo (57 testes): 47 aprovados, 2 falhas e 8 não executados na 1ª rodada. As duas falhas foram do Supabase local: conexão interrompida ao abrir o link de convite em `identity` e "createUser falhou: sem usuário" em `intencoes`. Os não executados vinham depois delas nos mesmos arquivos. Na repetição de `identity` e `intencoes`, outro teste de `intencoes` falhou uma vez (aviso de erro que não apareceu) e depois passou duas vezes seguidas (4 de 4). Fica registrado como instabilidade do ambiente local.
- Conferência visual no escuro, no computador e no celular, com a instituição em azul: Visão geral, Animais, ficha e aba Saúde, Financeiro e a janela de novo lançamento, Pendências, Adoções, Configurações, Equipe, Ajuda, Auditoria e o menu do celular. Antes dos ajustes, a janela ficava cinza-preta, a opção escolhida quase não se destacava e os textos vermelhos ficavam escuros demais; tudo foi corrigido e fotografado de novo.
- Contraste no escuro com cores arbitrárias da instituição: calculado para todas as cores de uma grade RGB (passo 15) que têm contraste de pelo menos 4,5:1 com o branco, como exige a configuração. Sobre o fundo dos cartões, o pior caso foi 5,08:1 no texto da marca (tom 700), 6,36:1 no tom 800 e 3,58:1 nos contornos (tom 600), todos acima do mínimo (4,5:1 para texto e 3:1 para contornos).

**Revisão do Codex (adversarial, base `develop`):** ciclo 1 aprovado, sem apontamentos. O Codex lembrou que a revisão dele foi estática, sem navegador real nem cálculo de contraste; o cálculo acima e a conferência visual cobrem esses dois pontos.

**Ajuste pedido pelo responsável depois da revisão:** o botão de tema foi para a barra de cima, e o topo do manual, que terminava em branco no escuro (degradê `via-white`), passou a usar a cor dos cartões. Os testes do seletor foram refeitos: abrir, escolher, fechar com Esc e o foco voltar ao botão. Unitários: 467 aprovados. E2E completo depois do ajuste: 56 aprovados e 1 falha em `portal-appearance` (título da capa não apareceu a tempo); o arquivo passou duas vezes seguidas na repetição (3 de 3), e a mudança não toca o portal. Codex, ciclo 2: aprovado, sem apontamentos.

**Segundo ajuste pedido pelo responsável (depois do ciclo 3 do Codex):** o ícone sozinho na barra parecia solto. No computador, ele passou a formar um só bloco com borda junto com o "Sair", separados por um traço; no celular, as três opções ficam visíveis no painel da conta, aberto pelas iniciais, acima do "Sair". Novo teste unitário das opções do celular (468 aprovados); tipos, lint e build aprovados; E2E completo: 57 de 57 aprovados.

**Terceiro ajuste pedido pelo responsável (piscada na troca de tema):** botões e campos têm uma transição curta de cor; na troca, cada um animava no seu tempo e a tela parecia piscar. Agora as transições ficam desligadas só no instante da troca, e o tema é aplicado antes da pintura (`useLayoutEffect`), sem um quadro claro antes do escuro ao abrir o painel. Novo teste unitário (469 aprovados); build e E2E completo (57 de 57) aprovados. **Também sem revisão do Codex**, pelo mesmo limite de ciclos.

**Revisão final do Codex, autorizada pelo responsável no chat além do limite de três ciclos (13/12/2026):** cobriu toda a branch e, em especial, os dois ajustes que estavam sem revisão (tema junto do "Sair" e no painel da conta; troca sem piscar). Aprovada, sem apontamentos. Com isso, nenhuma correção da B-47 fica sem revisão.

**Não verificado:** conferência no aparelho do responsável e publicação no piloto (autorização à parte); leitor de tela real.

## P15.23 Publicação da B-45 a B-47 no piloto e correção da troca de tema sob a CSP (13/12/2026)

**Publicação (autorizada pelo responsável no chat, 13/12/2026):** build da `develop` em `789111f` com a URL do piloto e a mesma chave publicável da publicação anterior, lida do build anterior sem ser exibida. Conferências antes do envio: uma única chave no bundle, igual à anterior; só a origem do piloto, com `localhost` apenas como constantes de biblioteca, como no build anterior; `sb_secret_` só aparece como prefixo testado pela biblioteca do Supabase, também como antes; `/auth/v1/settings` respondeu 200 com a chave e 401 sem ela; `rpc/portal_config` respondeu 200. Deploy no Cloudflare Pages (`campuspet-piloto`, branch `main`). Depois do envio: `/`, `/app`, manifest e `sw.js` respondem 200, os cabeçalhos de segurança e cache estão como esperado, e o JS servido é o mesmo do build local.

**Problema achado na conferência dos cabeçalhos:** a CSP do shell (`style-src 'self'`, sem inline) bloqueia elementos `<style>` criados por script, e a troca de tema sem piscar (P15.22) dependia de um. No piloto, a troca continuava piscando, com um aviso de CSP no console, mas sem outro efeito. Os testes locais não pegaram o problema porque o servidor de desenvolvimento não aplica a CSP.

**Correção (branch `fix/b47-troca-sem-piscar-csp`):** o script passou a só pôr e tirar a classe `troca-de-tema` no documento; a regra que desliga as transições fica no CSS do app (`index.css`), que a CSP permite. O teste unitário agora confere a classe e que nenhum `<style>` é criado. Unitários: 58 arquivos, 469 aprovados.

**Prova sob a CSP do piloto:** dois builds contra o banco isolado, servidos com a mesma CSP do `_headers`, e três trocas de tema no painel como gestora, pelo navegador Edge. Com a `develop` (antes), houve 6 avisos de CSP nas trocas e a duração da transição do botão "Sair" não mudava durante a troca (0,15 s). Com a correção, não houve nenhum aviso e a transição ficou em 0 s durante a troca, voltando a 0,15 s depois.

**Demais testes:** unitários, 469 aprovados; E2E completo no isolado, 57 de 57 aprovados.

**Revisão do Codex (adversarial, base `develop`), ciclo 1:** um apontamento médio, **descartado com prova**. Segundo o Codex, a mesma CSP bloquearia as propriedades `style` do React no enquadramento da capa do portal (`hero.tsx`), na prévia do portal (`AppearanceCard.tsx`) e na amostra de cor (`SettingsPage.tsx`). A CSP sem `unsafe-inline` bloqueia elementos `<style>` e atributos `style` vindos do HTML, mas não estilos aplicados por script via CSSOM, que é como o React aplica `style` no navegador; o app não tem renderização no servidor. Prova com o build servido sob a mesma CSP: nas Configurações, a amostra de cor ficou com o fundo calculado igual ao valor dado (por exemplo `rgb(29, 78, 216)`), a prévia do portal com `scale(0.789333)` e a altura calculada aplicadas, e no portal as imagens da capa com `object-position` aplicado. Nenhum aviso de CSP nessas telas nem nas trocas de tema.


## P15.24 Doação em dinheiro sem categoria, B-34 (13/12/2026)

**Decisão do responsável (13/12/2026, alternativa a do registro de continuidade):** dinheiro doado é recurso geral da instituição; a finalidade ou a origem, quando houver (bazar, rifa, campanha), fica na descrição. Categorias passam a ser de dois grupos, "Doações materiais" e "Despesas". O formulário só não mostra o campo, sem texto explicativo. Receitas próprias (bazar, rifa) como tipo à parte ficaram como proposta futura, B-48. Documentos atualizados: 01 §6.3, 02 (RF-09, RF-10 e critérios), 03 (RN-10), 04 e 06.

**Banco (migração `20261213000100_b34_monetary_donation_without_category.sql`):**
- `category_id` passou a aceitar nulo, com duas restrições: doação material e despesa continuam exigindo categoria (validada em todas as linhas), e doação em dinheiro nova não aceita categoria (`NOT VALID`, para não reescrever lançamentos confirmados, que são imutáveis pela RN-11). Doações antigas conservam a categoria registrada.
- O gatilho de compatibilidade aceita a categoria nula e liga doação material ao grupo de doação e despesa ao grupo de despesa.
- A validação do payload recusa categoria em doação em dinheiro e a exige nos demais tipos, para gestor e voluntário. Na decisão, uma pendência antiga de doação em dinheiro com categoria é recusada (`invalid_category`); o gestor a rejeita e pede o reenvio, e nada é apagado.
- A lista de lançamentos passou a aceitar lançamento sem categoria; no relatório por categoria, todas as doações em dinheiro, antigas e novas, formam uma linha só. A efetivação não mudou.

**Interface:** o campo Categoria some com "Doação em dinheiro"; o card e o detalhe da pendência não mostram categoria nessa doação (se uma pendência antiga tiver, o detalhe avisa que a aprovação será recusada); a lista mostra a descrição como título; o relatório chama a linha de "Doações em dinheiro"; manual e aba Categorias explicam os dois grupos. Sementes de demonstração e do piloto sem categoria na doação em dinheiro; na do piloto, a etiqueta da execução passou para a descrição.

**Testes executados no isolado:**
- Migração aplicada **sobre a demonstração antiga**, com três doações em dinheiro já com categoria (o caso do piloto): aplicou sem erro; o relatório juntou as três numa linha de R$ 1.420,50, igual às entradas do resumo; despesas R$ 664,90, iguais ao resumo; a lista manteve a categoria das antigas.
- pgTAP completo depois do reset: 13 arquivos, 474 verificações aprovadas. Novo arquivo `13_monetary_donation_without_category` (30 verificações): restrições, validação, tabela, doação antiga preservada, criação direta e por pendência, pendência antiga recusada e rejeitada, autoria, lista, relatório, resumo e visão do voluntário.
- Integração: 13 arquivos; 151 aprovados, 1 pulado e 2 falhas em `portal.test.ts`, as duas porque o link assinado da foto saiu com o endereço da rede local (192.168.1.3), configurado no isolado para a prévia no celular, e o teste espera 127.0.0.1. Sem relação com a B-34; os arquivos de financeiro, relatórios, semente do piloto e portal (transparência) passaram.
- Unitários: 58 arquivos, 471 aprovados (novos: formulário de doação em dinheiro sem campo e sem `category_id`; doação material exige categoria; linha "Doações em dinheiro" na tela e no CSV). Tipos e lint sem erros.
- E2E completo: 58 de 58 aprovados, com o teste novo em que o voluntário envia doação em dinheiro, a gestora confere card e detalhe sem "Categoria" e aprova, e o lançamento fica sem categoria no banco.
- Conferência visual (computador e celular): formulário, card e detalhe da pendência e relatório.

**Revisão do Codex (adversarial, árvore de trabalho), ciclo 1:** aprovada, sem apontamentos. O Codex lembrou que a revisão foi estática, sem executar testes; os testes acima cobrem esse ponto.

**Achados fora do escopo, registrados:**
- Na prévia pela rede local (`http://192.168.1.3:5175`), o navegador não trata a página como contexto seguro, e o envio de lançamentos falha com "erro inesperado" antes de chegar ao servidor. Com o endereço tratado como seguro, o mesmo envio passa. Não afeta o piloto (`https`) nem o E2E (localhost).
- O manual repete o passo 'Toque em "Confirmar".' no mesmo tópico de adoção, e a lista usa o texto como chave (aviso do React no console). Existia antes da B-34.

**Integração e publicação no piloto (13/12/2026, com autorização do responsável para cada operação):**
- **Integração:** PR #31 na `develop` (`9c31303`), com o conteúdo idêntico ao do commit revisado.
- **Migração:** `db push --remote --dry-run` listou só `20261213000100_b34_monetary_donation_without_category.sql`, sem sementes; aplicada com `--yes`, sem erro. `migration list --remote`: as 18 migrações nos dois lados.
- **Site:** build da `develop` (`9c31303`) gerado e inspecionado **antes** da migração, para encurtar o intervalo entre banco e site. Inspeção (5.1a): exatamente uma chave publicável, igual à do build anterior; só a origem do piloto; `localhost` e `sb_secret_` só como constantes das bibliotecas; nenhum endereço da rede local; `/auth/v1/settings` com 200 com a chave e 401 sem ela; `portal_config` com 200; manifest fora do precache. Publicado na produção do Pages logo depois da migração; o JS servido, descomprimido, é idêntico ao inspecionado; CSP e `Cache-Control: no-cache` no shell.

## P15.25 Manual de instalação para quem não é técnico, B-41 (13/12/2026)

Branch `docs/b41-manual-instalacao`, a partir da `develop` (`9c31303`). Só documentação.

**Decisões do responsável (13/12/2026):** arquivo no repositório (`docs/19-manual-instalacao.md`); só o caminho testado no piloto (Supabase Free em São Paulo, Cloudflare Pages e Gmail com senha de app); cobertura de instalação, atualização e backup; imagens das telas, primeiro previstas para o responsável e depois (decisão dele, no mesmo dia) fotografadas pelo Claude no piloto.

**Conteúdo:** tabela dos segredos e dos valores públicos, com onde cada um vai; as lições do piloto (trocar `<…>` inteiro, senha do banco diferente da senha de app, segredo só quando o terminal pede, revogação do `rls_auto_enable`, `APP_TRUSTED_PROXY_HOPS=2`, login do wrangler com permissões mínimas); instalação em 8 partes, na ordem do piloto; atualização, como foi feita com a B-34; backup com corte, dumps, rclone e pacote 7-Zip; restauração como resumo, a fazer com apoio técnico pelo guia 08 §7.1, porque exige ajustes de configuração e comandos de banco; tabela de problemas comuns.

**Conferências:**
- Os comandos vêm do roteiro e do relato do piloto, ou do que foi executado na publicação da B-34. A consulta das funções executáveis foi rodada no isolado (`anon` 4, `authenticated` 67 na `develop` atual; no piloto eram 66, antes da B-36).
- O trecho que confere a chave do site antes de publicar foi executado no Windows PowerShell 5.1, com um build apontado para o isolado: 1 chave, igual à informada, 200 na API; com uma chave diferente da informada, `False`. A recusa de uma chave alterada pela API (401) só ocorre no Cloud, conferida no piloto (5.1a); o stack local aceita qualquer chave.
- **Não executados como estão escritos:** o 7-Zip pela linha de comando (no piloto, o pacote foi feito pelo responsável) e o `rclone copy` com o remoto chamado `backup` (no piloto, `piloto`, com as mesmas variáveis). Os nomes de menus do Supabase vêm das instruções usadas no piloto e podem mudar.

**Revisão do Codex (adversarial, árvore de trabalho), ciclo 1:** aprovada, sem apontamentos. Revisão estática; nenhum comando remoto foi executado para este manual.

**Imagens (13/12/2026, com autorização do responsável para abrir o painel do Supabase do piloto só para fotografar):**
- Numa janela separada do Edge, com perfil próprio, o responsável entrou na conta do Supabase; o Claude não viu nem guardou a senha. A sessão expirou duas vezes durante o trabalho, e o responsável entrou de novo.
- 14 telas de configuração do projeto do piloto, abertas só para leitura. Nenhum botão de salvar, ativar ou apagar foi clicado; para os requisitos de senha, o painel do provedor Email foi aberto e fechado sem salvar. O SQL Editor não foi usado, para não gravar consultas no histórico do projeto, e a imagem da conferência das funções saiu do manual.
- Antes de cada captura, o texto da página foi trocado no próprio navegador: a ref virou `<ref>`, os e-mails `e-mail@oculto`, as chaves só o prefixo, códigos longos `••••••••` e o nome `campuspet-piloto` virou `campuspet-exemplo`, porque ele forma o endereço do site, mantido fora do repositório. A foto de perfil, a faixa de manutenção e um aviso promocional foram escondidos. A captura era recusada se a ref, o nome do piloto, um e-mail ou o aviso de sessão expirada continuassem na página; cada imagem foi conferida visualmente.
- Primeira versão: 14 imagens de tela inteira, uma por tela. O responsável pediu que as imagens fossem direcionadas, apontando onde clicar ou digitar, como no manual de uso do sistema. Refeitas no mesmo dia, depois de novo login dele: 53 imagens, uma por ação, com o mesmo destaque do manual de uso (contorno vermelho, etiqueta como "Clique aqui", "Digite 900" ou "Deixe desligado", e o resto da tela escurecido). O ponto destacado é achado pelo texto da tela, não por coordenadas; cada imagem foi conferida.
- Imagens em `docs/assets/manual-instalacao/` (01 a 53, cerca de 2,4 MB no total, PNG com 256 cores). O texto do manual foi reescrito em passos curtos, um por imagem.
- Ajustes no texto pelo que as telas mostram: os esquemas expostos ficam em **Integrations → Data API → Settings** (não mais em Project Settings); expiração do token em **Sessions → Access Tokens**; requisitos de senha no painel do provedor **Email**; SMTP na aba **SMTP Settings** de **Emails**, com o aviso do Gmail explicado; no backup, conferir que a conexão S3 está ligada (no piloto, estava).
- Sem imagens do Google, da criação do projeto e do Cloudflare.

**Revisão do Codex, ciclo 2 (14 imagens e textos ajustados):** aprovada, sem apontamentos; o Codex abriu as imagens e não encontrou ref, e-mail, chave, foto de perfil nem o nome ou o endereço do piloto.

**Revisão do Codex, ciclo 3 (52 imagens direcionadas):** um apontamento, corrigido: o passo da Data API juntava desligar a chave e salvar, e a imagem só destacava a chave. Criada a imagem 14, só do botão **Save**, com as seguintes renumeradas (53 no total). A confirmação do Codex aprovou a correção, sem novos apontamentos; ele conferiu visualmente as imagens 12 a 19, não todas as 53. Limite de três ciclos atingido; a conferência de todas as imagens foi do Claude.


## P15.26 Instalador, atualizador e backup com janela, B-41 (13 e 14/12/2026)

Branch `feat/b41-script-instalacao`, a partir da `develop` (`87ac97f`, com o manual da P15.25 já integrado). O script de instalação estava fora do escopo na P15.25; o responsável pediu que ele fosse feito em 13/12/2026, junto com a atualização e, em 14/12/2026, o backup.

**O que foi feito:**
- **`Instalar.cmd`, `Atualizar.cmd` e `Backup.cmd`**, na pasta do sistema. Dois cliques abrem uma janela do Windows (Windows Forms) com as etapas, sem console visível (o `.cmd` chama o PowerShell pelo `conhost` com a janela escondida; no Windows 11, sem isso, o Terminal mostrava uma janela azul). Scripts em `scripts/instalacao/` (`comum.ps1`, `janela.ps1`, `instalar.ps1`, `atualizar.ps1`, `backup.ps1`).
- **Instalação:** programas que faltam pelo `winget`, bibliotecas, entrada no Supabase por token de acesso colado na janela (passos conferidos no painel real), projeto novo conferido (recusa projeto que já tem o sistema), migrações, revogação e conferência do `rls_auto_enable`, funções, site no Cloudflare Pages, configuração de login e e-mail, convite do primeiro gestor, arquivo `DADOS-DA-INSTALACAO.txt` e saída das contas ao terminar.
- **Atualização:** baixa a versão nova, aplica migrações, funções e site, e sai das contas.
- **Backup:** papéis, estrutura e dados do banco por `supabase db dump --remote` (o token basta; sem senha do banco), lista de migrações, cópia dos três buckets pelo S3 com conferência de quantidade e tamanho, e pacote 7-Zip com senha (nomes cifrados) testado antes de ser dado como pronto. A chave S3 é criada pela pessoa no painel e colada na janela.
- **Porto seguro:** o backup e a atualização instalam o programa que faltar (pedido do responsável em 14/12/2026), como o instalador.
- **Segredos:** o token só vai às chamadas do Supabase; as chaves S3, só ao rclone; a senha do pacote vai ao 7-Zip como argumento, sem registro. A área de transferência é limpa depois de colar.
- **Manuais:** [19](19-manual-instalacao.md) reescrito para o `Instalar.cmd` e o `Atualizar.cmd`; backup e restauração separados no [20](20-manual-backup.md) (pedido do responsável). Nomes de botões e campos conferidos no painel do Supabase, no Google e no 7-Zip em 14/12/2026.
- **Registro de continuidade:** B-50 (instalação a partir do macOS/Linux, para 2027) e B-51 (carta aos próximos bolsistas, [21](21-carta-ao-proximo-bolsista.md), escrita com o relato do responsável e aprovada por ele).

**Testes executados:**
- **15 cenários com dublês** (`node`, `npx`, `winget`, `rclone`), contra o stack isolado: instalação completa, retomada, projeto já instalado, token errado, atualização e outros. Última rodada: 46 conferências, 0 falhas, incluindo nenhum segredo na saída e o e-mail e o nome do gestor fora do registro e do estado.
- **Robô que clica nas janelas:** instalação (normal e com token errado), atualização e backup (normal, bucket vazio, chave S3 errada, rclone ausente e instalado na hora, cópia diferente da origem, dump sem as contas, pasta presa por outro processo, backups antigos com o mesmo nome). Cada um terminou como esperado; as telas foram fotografadas e conferidas.
- **Função do pacote isolada:** 7-Zip interrompido, teste que falha e caminho normal (o pacote só fica no normal); `.tmp` travado gera aviso.
- **Testes reais feitos pelo responsável, no projeto de teste do Supabase:**
  - **Atualização** (14/12/2026) com token restrito ao projeto, Full access, 24 horas: concluída, com saída das contas.
  - **Backup**, três execuções (uma interrompida por erro e duas concluídas). Na primeira, a janela ficou minimizada depois que o Docker Desktop abriu, e a conferência falhou com o bucket `animal-photos` vazio (o rclone não cria a pasta local de um bucket vazio). A conferência foi corrigida; a janela passou a voltar para a frente depois do Docker e nas páginas que pedem algo, sem teste real ainda (ver abaixo). Na segunda tentativa, pacote de 46 KB, aberto com a senha no 7-Zip ("Não há erros", 5 arquivos e 4 pastas; todos os buckets estavam vazios). Na terceira, com uma foto e um comprovante fictícios, pacote de 780 KB: 7 arquivos e 5 pastas, "Não há erros", e o responsável abriu a foto e o comprovante pelo 7-Zip.
- **Painel do Supabase (14/12/2026), com o responsável conectado:** os formulários de token, organização, projeto e chave S3 foram abertos e cancelados, sem criar nada. Os 2 tokens antigos da CLI foram apagados com a autorização dele. A chave S3 e os tokens dos testes foram apagados por ele.

**Revisão do Codex:**
- **Primeira fase (13 e 14/12/2026, madrugada):** ciclos sobre o instalador e o atualizador. Corrigidos: Esc não fechava a janela final; uma variável de teste esquecida podia apontar um site real para o banco local (agora só vale com URL local e o desvio dos dublês); a conferência do `rls_auto_enable` aceitava resposta vazia; quebra de linha no nome do remetente podia injetar configuração no TOML enviado ao Supabase. **Desvio:** o limite de três ciclos foi atingido nessa fase e o Claude rodou um quarto ciclo sem autorização; as correções seguintes (token na janela, revisão dos manuais, `Backup.cmd`, programas que faltam) ficaram sem revisão até a autorização abaixo.
- **Segunda fase (14/12/2026), autorizada pelo responsável no chat** ("gostaria que tudo isso passasse pela revisão do Codex", e depois "no mínimo mais 3"), sobre todo o diff contra a `develop`:

| Ciclo | Apontamento | Resultado |
|---|---|---|
| 1 | O backup não incluiria `auth.users` nem `storage.objects` | **Descartado nos fatos:** o dump de dados da CLI 3.5 traz os dois (conferido num dump local) e o piloto restaurou 3 contas e 8 objetos com esses comandos (P15.4). Reforço aplicado: o backup exige `COPY` de `app_private`, `auth.users` e `storage.objects` e para se faltar. Aceito pelo Codex no ciclo 2 |
| 2 | Dois backups no mesmo minuto reaproveitariam a pasta e o pacote | Corrigido: `_2`, `_3`…; a pasta é criada sem reaproveitar; o 7-Zip não acrescenta a um pacote existente |
| 3 | E-mail do gestor no registro que o "Copiar detalhes" copia | Corrigido: aparece "(e-mail do gestor)"; saída do bootstrap fora do registro |
| 4 | Falha ao apagar a pasta aberta, sem senha, era ignorada | Corrigido: 5 tentativas; o backup não começa nem termina com ela no disco; a tela mostra o caminho e como apagá-la |
| 4 | Nome e e-mail do gestor no `DADOS-DA-INSTALACAO.txt` | **Decisão do responsável:** e-mail mascarado (`ma***@exemplo.org`), nome retirado, e o `.instalacao.json` regravado sem o gestor depois do convite |
| 5 | Nenhum (aprovado; a carta 21 também foi conferida) | — |
| 6 | `.7z` parcial ao fechar a janela durante o 7-Zip | Corrigido: o pacote só fica depois do teste com a senha |
| 7 | `.tmp` do pacote não era conferido | Corrigido: cada caminho é conferido, com aviso |
| 8 | Nenhum (aprovado) | — |
| 9 | Retomada depois do convite poderia falhar ao recriar o gestor | **Descartado:** com o mesmo e-mail, o bootstrap reconcilia sem reenviar e termina com sucesso (B-40, `tests/unit/bootstrap-invite.test.ts`, 5 de 5 rodados em 14/12/2026) |

Uma tentativa de revisão comum (`review`) foi interrompida pelo serviço por um aviso automático de política de uso, sem resultado; o ciclo 6 foi refeito pela revisão adversarial. Ao fim, nenhum apontamento pertinente aberto e nenhuma correção pendente de revisão.

**Não verificado e limitações:**
- Instalação do zero numa máquina limpa: Docker Desktop instalado pelo `winget` (WSL, reinício, termos), login do GitHub no `git clone` e instalação com token restrito ao projeto.
- A janela voltar para a frente depois que o Docker Desktop abre por cima: não dá para simular com o Docker já aberto aqui; fica para o próximo backup real.
- Nomes da página de permissão da Cloudflare: vistos só durante a instalação.
- A restauração de um pacote gerado pelo `Backup.cmd` não foi ensaiada; o formato do dump é o mesmo do piloto, cuja restauração foi aprovada (P15.4).
- O instalador, a atualização e o backup funcionam só no Windows (B-50). Usar o sistema funciona em qualquer navegador.

**Pendências para o responsável:** autorizar o push e o PR para a `develop`; o teste do zero numa máquina limpa; as imagens das telas do instalador e do backup nos manuais.

## P15.27 Correções dos testes de instalação e desinstalador, B-53 (19/12/2026)

**Origem:** os testes de instalação com participantes de 17 e 18/12/2026 (B-52), em que a entrada na Cloudflare travou em computadores que nunca tinham usado a ferramenta dela, e pedidos do responsável: desinstalador com escolha (18/12) e contato da instituição em formato definido, com país (19/12). O responsável encerrou a rodada sem o terceiro teste.

**Causa da trava na Cloudflare, reproduzida:** com o cache do npm vazio, o `npx` pergunta se pode baixar o pacote. Num console escondido, ninguém vê a pergunta, e ele espera para sempre. O computador de desenvolvimento já tinha o pacote, por isso o defeito não aparecia.

**Entregas:**
- **Instalador:** `npm_config_yes` nos comandos; tempo-limite na Cloudflare e link para abrir a página à mão; fechar a janela a esconde na hora; atualização do Node.js antigo pelo `winget`, com confirmação; aviso sobre o pedido de permissão escondido na barra de tarefas.
- **`Desinstalar.cmd`:** caixas de seleção; vem marcado só o que o instalador registrou ter instalado (`.programas.json`, fora do Git); confirmação; saída das contas. Não apaga a pasta do sistema, o projeto no Supabase nem o site na Cloudflare.
- **Contatos:** país com bandeira (Brasil como padrão) e máscara no telefone geral e no WhatsApp de adoção. Migração `20261219000100`: o telefone geral conserva o `+`. Os telefones já salvos continuam válidos.
- **Configurações e Ajuda:** fusos com os estados; motivo da recusa de cor clara; **Ver o portal** ao lado da opção; mensagem do limite de recuperação de senha; 20 figuras da Ajuda refeitas.
- **Convite:** quem abre o convite e sai sem criar a senha volta para a página de senha, no mesmo navegador. É a explicação mais provável para um caso visto no teste, sem confirmação.
- **Documentos:** manual 19, com a Parte 7 (desinstalar); cartão de pausas (22); 04 e 06.

**Testes executados:**

| Conferência | Resultado |
|---|---|
| Unitários | 497 de 497 |
| Banco (pgTAP), na instância isolada | 476 de 476 |
| Integração, na instância isolada | 152 aprovados, 1 ignorado e 1 falha por queda de conexão (`fetch failed`); o arquivo dela, repetido, passou (7 de 7) |
| Navegador (E2E), na instância isolada | 59 de 59. Na primeira rodada, 3 falharam porque o contêiner das funções estava parado |
| Instalador com ferramentas simuladas | 46 conferências, sem falhas; instalar, backup e atualizar pela janela terminaram com código 0 |
| Desinstalador, atualização do Node.js e tempo-limite, com ferramentas simuladas | aprovados |

**Revisão do Codex (19/12/2026):** um ciclo, sobre todo o diff contra a `develop`; aprovado, sem apontamentos. Nenhuma correção pendente de revisão.

**Não verificado:**
- Instalação do zero numa máquina limpa com o instalador corrigido; login real na Cloudflare; instalação, atualização e remoção reais pelo `winget`.
- A migração nova não foi aplicada no piloto nem em outro ambiente remoto.

**Limitação:** o `winget` instala a versão LTS do Node.js, hoje a 26. Quando a LTS mudar, o instalador vai precisar de ajuste.
