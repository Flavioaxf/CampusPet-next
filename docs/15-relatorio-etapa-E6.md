# Relatório da etapa E6 — Parte 1: Visão geral (painel)

Data: 07/12/2026. Responsável pela execução: Claude Code. Revisor independente: Codex (somente leitura).
Situação: **parte 1 aprovada pelo responsável.** Ele aprovou a versão responsiva da Visão geral para gestor e voluntário e autorizou o commit local na branch `feat/e6-painel-gestor`, sem push. Relatórios/CSV e PWA (restante da E6, 07 §4) não foram iniciados e dependem de nova autorização.

Restrições observadas:
- **Dados:** só dados fictícios. Os testes e as capturas usaram o stack Supabase isolado (`.claude/iso`, API 55321).
- **Demonstração:** a conferência de proteção da demonstração (39 animais, 17 contas, 23 objetos, 23 lançamentos) foi executada antes e depois de cada bateria destrutiva e ficou intacta em todas.
- **Ambiente:** nenhum acesso a ambiente remoto ou de produção.
- **Legados:** nenhuma alteração.
- **Base:** a branch parte de `503c42d`, que contém o pré-E6 completo (equivalente a `7527269`; a diferença é só `docs/14`).

## 1. Funcionalidades implementadas (07 §4, E6; RF-14; RN-06, RN-07, RN-12, RN-16)

### Banco: migração `supabase/migrations/20261207000100_dashboard.sql`

| Função | Devolve | Autorização |
|---|---|---|
| `dashboard_overview(de, até)` | Pendências de aprovação por tipo, pedidos de adoção por situação, animais em cuidado (cães, gatos, outros), disponíveis, visíveis no portal (só com portal e vitrine ligados), em condição grave, suspensões a revisar (só gestor), entradas, adoções e pedidos no período | Usuário ativo. O voluntário vê só as próprias propostas e nenhuma suspensão. Período validado (`invalid_period`, no máximo 1830 dias) |
| `dashboard_attention_animals(limite, motivo, cursor)` | Animais em condição grave e, para o gestor, com exposição suspensa; total por motivo; paginação por cursor (nome, id) e limite por motivo (1–50) | Usuário ativo; motivo `suspended` só para o gestor |

As duas funções são `security definer`, com execução revogada de `public`, `anon` e `service_role` e concedida a `authenticated`. Nenhum DML foi exposto.

Definições: a situação atual exclui animais arquivados. Os números do período usam datas de efeito no fuso institucional e incluem arquivados.

### Frontend: `src/features/dashboard/`
- **Precisa de atenção:**
  - uma linha por pendência, com a quantidade no texto e a cor por prioridade (urgente, decisão, acompanhamento);
  - atalho direto e já filtrado: `Pendências?tipo=…` ou `Adoções?status=…`;
  - nomes dos animais com link para a ficha, na aba Saúde ou Situação;
  - "Ver mais N nomes" e "Carregar mais (N restantes)" por cursor; uma página que falha pode ser repetida.
- **Resumo do mês:**
  - mês escolhido por setas no computador e pelo seletor "Dez/2026 ▾" no celular;
  - financeiro em 2 × 2 (Entradas, Saídas, Resultado do mês, Saldo acumulado), só para o gestor, pela mesma consulta e cache da aba Resumo (`finance_summary`);
  - entradas de animais, adoções e pedidos recebidos no mês.
- **Situação de hoje:** faixa separada, que não muda com o mês.
- **Leiaute:**
  - computador: atenção e resumo lado a lado, com a situação de hoje embaixo;
  - celular: atenção → situação de hoje → resumo.
  - Os blocos se ajustam ao espaço disponível por consultas de contêiner em rem, que também respondem à fonte ampliada.
- **Virada de dia e de mês:** a data institucional é conferida a cada minuto. Sem escolha explícita, o painel acompanha o mês atual; uma escolha de mês anterior é mantida.
- **Barra superior compartilhada** (`AppLayout`):
  - em telas estreitas, o nome da instituição e o do usuário encolhem com reticências, e "Sair" vira ícone com nome acessível;
  - a largura do conteúdo é ampliada só na Visão geral.
- **Telas ligadas ao painel:** Pendências e Adoções passaram a aceitar `?tipo=` e `?status=` (validados); a ficha do animal aceita abrir nas abas Saúde e Situação.

## 2. Arquivos

- **Novos:**
  - `supabase/migrations/20261207000100_dashboard.sql`;
  - `supabase/tests/database/07_dashboard.test.sql` (32 asserções);
  - `src/features/dashboard/` (`api.ts`, `period.ts`, `DashboardPage.tsx` e testes);
  - `tests/e2e/visao-geral.spec.ts`.
- **Alterados:**
  - `src/app/pages.tsx`, `src/app/router.tsx`;
  - `src/components/layout/AppLayout.tsx`;
  - `src/features/animals/AnimalDetailPage.tsx`;
  - `src/features/approvals/AdoptionsPage.tsx`, `src/features/approvals/ApprovalsPage.tsx`;
  - `src/types/database.ts` (regenerado do stack isolado);
  - `tests/e2e/identity.spec.ts` (o perfil agora é conferido na barra superior);
  - este relatório.

## 3. Testes executados

Bateria completa da versão revisada pelo Codex, com as correções do ciclo 3:

| Verificação | Resultado |
|---|---|
| Tipos (`tsc -b`) | sem erros |
| Lint | 0 erros, 3 avisos preexistentes |
| Formatação (prettier) | sem pendências |
| Unitários | 262/262 |
| Banco (pgTAP) | 268/268 |
| Integração | 106/106 |
| E2E (Chromium) | 41/41 |

Depois das alterações de leiaute (seção 5):

| Verificação | Resultado |
|---|---|
| Tipos, lint (0 erros) e formatação | OK |
| Unitários | 262/262 |
| E2E completo | 35 aprovados, 1 falha, 5 não executados por causa da falha |
| E2E `identity` e `visao-geral` reexecutados | 11/11 |

A falha foi em `identity.spec.ts` ("gestor convida voluntário…"): o teste esperava a tela "Ativar acesso" aberta pelo link do e-mail. A reexecução, que incluiu os 5 testes não executados, passou. A causa não foi investigada; a falha foi tratada como intermitente.

**Valores conferidos:** na prévia com dados fictícios, o painel e a aba Resumo mostram os mesmos totais (R$ 1.270,00 / 649,90 / 620,10 / 620,10). Os testes E2E conferem a igualdade com `finance_summary` no mês atual e no anterior.

**Leiaute:** conferido no Playwright, sem estouro horizontal:
- de 280 a 430 px de largura, com fonte base de 16, 18 e 20 px;
- iPhone 16 (393 px), Android de 360 px, Galaxy A54 (412 px), tablet de 768 px e computador de 1366 × 768;
- no celular, todos os botões e links têm pelo menos 44 px;
- no computador, em 1366 × 768, a primeira tela mostra pendências, resumo e situação de hoje sem rolar.

### Telas conferidas depois da mudança da barra superior

A barra é compartilhada por todas as telas internas. Depois da mudança, a bateria E2E completa passou por:
- entrada, rota protegida, convite e ativação, saída, desativação de conta, recuperação de senha e menu móvel (`identity`);
- Animais (`animals`);
- Pendências e Adoções (`approvals`);
- Financeiro, nas abas Lançamentos e Resumo (`finance`);
- Configurações (`settings-tabs`, inclusive no celular);
- portal e aparência (`portal`, `portal-appearance`);
- Visão geral (`visao-geral`).

A conferência visual (capturas) foi feita só na Visão geral. As demais telas foram conferidas pelos testes automatizados, sem inspeção visual.

## 4. Limitações conhecidas

- Os aparelhos foram simulados no Playwright; não houve teste num celular real.
- No tablet (768 px), alguns botões seguem com 36 px de altura, porque o tamanho de computador começa em `md`.
- Com a fonte ampliada, o nome da instituição fica bem abreviado na barra superior.
- "N itens" em Precisa de atenção soma as quantidades, não as linhas.
- A ordem das pendências é fixa por categoria. Não há ordenação pelo tempo de espera.

## 5. Revisão independente (Codex, `adversarial-review`)

### 5.1 Ciclos realizados: 3 de 3, com 7 apontamentos, todos pertinentes e corrigidos, nenhum descartado

| Ciclo | Apontamento | Ação |
|---|---|---|
| 1 | O painel contava animais visíveis com o portal ou a vitrine desligados | Contagem condicionada às duas flags; teste pgTAP com cada flag desligada |
| 1 | Muitos casos graves escondiam os atalhos das suspensões | Limite aplicado a cada motivo; teste pgTAP do limite por motivo |
| 2 | Depois de 50 animais, o atalho perdia o motivo | Paginação por motivo, com "Carregar mais" |
| 2 | Depois da virada, o painel mantinha o mês anterior | Só uma escolha explícita de mês anterior é guardada |
| 3 | O painel aberto não percebia a virada sem nova renderização | Data institucional conferida a cada minuto; teste com relógio falso, sem `rerender()` |
| 3 | Uma pendência resolvida entre páginas podia ocultar outro animal | Paginação por cursor (nome, id); teste pgTAP com resolução entre páginas |
| 3 | Uma página que falhava contava como carregada | Paginação por `useInfiniteQuery`; falha com "Tentar novamente"; teste unitário |

### 5.2 Alterações sem revisão independente

O limite de três ciclos foi atingido. O responsável aceitou explicitamente, no chat, as alterações abaixo sem nova revisão do Codex:
1. As correções do ciclo 3 (linhas do ciclo 3 da tabela 5.1).
2. Ajustes visuais finais da primeira versão do painel.
3. Reorganização da Visão geral: no computador, Precisa de atenção e Resumo do mês lado a lado, com a faixa Situação de hoje separada; pendências compactas com a quantidade no texto; financeiro 2 × 2 com rótulos curtos; remoção de atalhos duplicados; conteúdo mais largo só na Visão geral.
4. Proposta para o celular: ordem atenção → situação de hoje → resumo; cabeçalho compacto com botões em ícone; situação de hoje reduzida (portal agrupado com "Disponíveis", graves só nas pendências); seletor "Dez/2026 ▾"; valores do mês com rótulo embaixo.
5. Troca de rótulos: "Resultado do mês" e "Situação de hoje".
6. Barra superior compartilhada (`AppLayout`), que afeta todas as telas internas: nome da instituição e do usuário com reticências; "Sair" em ícone em telas estreitas; logotipo sem encolher.
7. Blocos que se ajustam ao espaço disponível (consultas de contêiner): linhas em vez de colunas quando falta espaço; botão de ação abaixo do texto; financeiro em uma coluna em espaço muito estreito.

Essas alterações foram verificadas só pelos testes e conferências da seção 3.

### 5.3 Divergências e pendências

Não houve divergência entre Claude e Codex nem contradição documental nesta parte. Não há apontamento pendente.
