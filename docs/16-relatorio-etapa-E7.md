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

