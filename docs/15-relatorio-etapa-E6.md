# Relatório da etapa E6 — Parte 1: Visão geral (painel)

Data: 07/12/2026. Responsável pela execução: Claude Code. Revisor independente: Codex (somente leitura).
Situação: **parte 1 aprovada pelo responsável.** Ele aprovou a versão responsiva da Visão geral para gestor e voluntário e autorizou o commit local na branch `feat/e6-painel-gestor`, sem push. Relatórios/CSV foram autorizados depois e estão na **Parte 2**, ao fim deste documento, aguardando avaliação. A PWA ainda não foi iniciada e depende de nova autorização.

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

---

# Parte 2: Relatórios internos e exportação CSV (RF-15)

Data: 07/12/2026. Situação: **parte 2 aprovada pelo responsável**, com as duas decisões registradas em P2.5. Ele autorizou o commit local na branch `feat/e6-painel-gestor`, sem push. A PWA depende de nova autorização. As restrições da parte 1 continuam valendo: dados fictícios, Supabase isolado e conferência da demonstração antes e depois de cada bateria (ficou intacta).

## P2.1 Funcionalidades (RF-15; RN-12, RN-16; 04 §6; 06 §2)

### Banco: migração `supabase/migrations/20261208000100_reports.sql`
- **Funções:** cinco funções `security definer`, de propriedade de `app_api_owner`, executáveis só por `authenticated` e restritas ao gestor ativo (`require_actor(['manager'])`):
  - `report_animals(espécie, incluir arquivados)`: situação atual por espécie.
  - `report_adoptions(de, até, espécie, situação)`: adoções efetivadas no período, com a situação atual e a origem (pedido ou registro direto).
  - `report_finance_categories(de, até, tipo)`: receitas e despesas por categoria.
  - `report_animal_expenses(de, até, espécie)`: despesas por animal, com as despesas gerais numa linha própria, sem rateio.
  - `report_material_donations(de, até)`: doações materiais, fora do saldo.
- **Período:** é obrigatório, não pode ter fim anterior ao início e vai até 1.830 dias.
- **Definições:** são as mesmas de `finance_summary` e do painel. Lançamentos e estornos entram pela própria data de efeito. A situação atual não inclui arquivados. Contagens de período usam as datas de efeito.
- **Limite de 1.000 linhas por relatório**, igual ao `max_rows` da API. Acima disso a consulta inteira é recusada com `report_too_large`, inclusive nos relatórios agrupados, porque a API cortaria a resposta sem avisar.
- **Dados pessoais:** nenhum nome ou contato de adotante ou doador.

### Frontend: `src/features/reports/` e rota `/app/relatorios`
- **Acesso:** a rota e o item de menu existem só para o gestor.
- **Tela:** filtros de período, espécie, situação, tipo e arquivados; tabela com totais exatos (somados em centavos, sem ponto flutuante); estados de carregamento, erro e vazio.
- **Tabela ou cartões:** a tela mede a própria tabela. Quando ela não cabe no espaço disponível (celular, tablet com barra lateral, fonte ampliada), cada linha vira um cartão: o título é o campo principal (categoria, animal ou descrição) e cada valor aparece com o rótulo acima. Os totais ficam num quadro final; total de um valor só aparece numa linha. Quando volta a caber (janela alargada), a tabela volta. O CSV é o mesmo nos dois modos.
- **CSV:**
  - O arquivo é montado com as mesmas células e filtros da tela.
  - Formato: `;` como separador, vírgula decimal, datas dd/mm/aaaa, BOM UTF-8, quebra de linha CRLF e aspas conforme RFC 4180.
  - Texto que começa com `= + - @`, tab ou CR recebe `'` na frente, para não ser lido como fórmula.
- **Network-only:** as consultas usam `staleTime` 0, `gcTime` 0 e `refetchOnMount: 'always'`. Ao voltar à tela, o relatório é consultado de novo. O CSV fica bloqueado durante a consulta. Sem conexão, aparece o aviso, sem tabela e sem CSV.

## P2.2 Testes executados (Supabase isolado)

| Verificação | Resultado |
|---|---|
| Bateria completa após o ciclo 1 do Codex: tipos, lint, prettier | ok (prettier apontou 2 arquivos novos, formatados e reconferidos) |
| Unidade | 277/277 |
| pgTAP | 315/315 (`08_reports`: 47 asserções) |
| Integração | 107/107 (inclui o teste HTTP de 1.000 linhas inteiras e 1.001 recusadas) |
| E2E | 44/44 (`relatorios.spec.ts`: totais iguais a `finance_summary`, CSV igual à tela com célula neutralizada, animais iguais ao painel, voluntário sem menu, rota negada e RPCs recusadas) |
| Após a correção do ciclo 2: tipos, lint, prettier e unidade | ok; 279/279 |

O E2E e a integração não foram reexecutados após a correção do ciclo 2, que só altera o estado de tela sem conexão e tem testes de unidade.

**Ajuste do celular (cartões), pedido pelo responsável após a avaliação das capturas:**
- tipos, lint e prettier: ok;
- unidade: 282/282 (3 casos novos: tabela que não cabe vira cartões, totais e link no título, tabela que cabe continua tabela);
- bateria completa repetida no isolado: ver P2.2a.

### P2.2a Bateria completa final (após os cartões, mesmo código do commit)

| Verificação | Resultado |
|---|---|
| Tipos, lint, prettier | ok (0 erros) |
| Unidade | 282/282 (30 arquivos) |
| pgTAP | 315/315 (8 arquivos) |
| Integração | 107/107 (8 arquivos) |
| E2E | 44/44 |
| Demonstração (antes e depois) | intacta: 39 animais, 17 contas, 23 objetos, 23 lançamentos |

**Capturas e medições após o ajuste** (prévia no isolado, cinco relatórios):
- **Telas medidas:** iPhone 16 (393×852), Android de 360×780, iPhone 16 com fonte de 20 px e tablet de 768×1024.
- **No celular e no tablet:** todas em cartões, sem rolagem horizontal e sem texto cortado. O tablet entra em cartões porque, com a barra lateral, a tabela não cabe.
- **No computador (1366×768):** os quatro relatórios com dados ficaram em tabela.
- **Janela redimensionada** 1366 → 1024 → 900 → 600 → 1366: tabela, tabela, cartões, cartões e tabela de novo.
- **Adoções:** a captura não tem linhas, porque não há adoção fictícia no período padrão.

## P2.3 Limitações conhecidas
- Com cartões na tela, a volta para a tabela é avaliada quando a largura do espaço muda. Se só o tamanho da fonte diminuir, sem mudar a largura, os cartões continuam até o próximo redimensionamento ou a próxima consulta.
- Os campos de data seguem o idioma do navegador. Nas capturas eles aparecem como mm/dd porque o navegador de teste está em inglês.
- Limite de 1.000 linhas por relatório. Acima dele, é preciso reduzir o período ou usar filtros.

## P2.4 Revisão independente (Codex, `adversarial-review`): 3 de 3 ciclos

| Ciclo | Apontamento | Tratamento |
|---|---|---|
| 1 | [alto] A API corta respostas acima de 1.000 linhas, abaixo do limite de 5.000 então usado | Corrigido: limite de 1.000 em todos os relatórios, verificado depois da geração; testes pgTAP e HTTP. Revisado no ciclo 2. |
| 1 | [médio] Relatório reaberto dentro de 30 s poderia exportar dados antigos | Corrigido: network-only e CSV bloqueado durante a consulta; testes de unidade. Revisado no ciclo 2. |
| 2 | [médio] Consulta pausada por falta de rede deixava o CSV anterior disponível | Corrigido: estado pausado mostra aviso, sem tabela e sem CSV; testes de unidade. Revisado no ciclo 3, que confirmou o tratamento do estado pausado. |
| 3 | [médio] Relatório já carregado continua visível e exportável se a conexão cair depois | Aceito pelo responsável (P2.5, decisão 1); aviso geral de conexão registrado como pendência da PWA. |

**Análise do pendente.** O mesmo acontece com conexão. Um relatório aberto retrata o momento da consulta: se outra sessão confirma um estorno depois, a tela e o CSV continuam com os dados da consulta até ela ser refeita. A indicação de "sem conexão" para o aplicativo todo faz parte da PWA (05 §8, "Offline mostra indisponibilidade"; 07 T11), que ainda não foi autorizada.

**Alterações sem revisão independente:** o ajuste dos cartões no celular foi feito depois do terceiro ciclo, a pedido do responsável, e não passou pelo Codex (limite de ciclos). Ele altera só a apresentação em `src/features/reports/ReportsPage.tsx` (`ReportView`, `ReportCards`, `cardTitle`) e os testes em `ReportsPage.test.tsx`. Consultas, totais e CSV não mudaram. **Ressalva:** aceito explicitamente pelo responsável sem nova revisão independente (P2.5, decisão 2).

## P2.5 Decisões do responsável (07/12/2026)

1. **Relatório já carregado:** se a conexão cair, a gestora continua vendo e pode exportar os dados da última consulta bem-sucedida, com os mesmos filtros e valores exibidos. Vale só para o relatório já aberto na sessão da gestora.
   - As regras de limpeza ao sair da conta ou trocar de usuário continuam valendo: `resetQueryCache` remove todo o cache, e os relatórios usam `gcTime` 0. Nada foi alterado nesse ponto.
   - **Pendência da PWA:** o aviso geral de conexão (05 §8, "Offline mostra indisponibilidade"; 07 T11) fica para a PWA.
2. **Cartões:** o ajuste visual feito após o terceiro ciclo foi aceito explicitamente, sem nova revisão independente do Codex.
