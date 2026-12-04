# Relatório da etapa E4 — Gestão financeira

Data: 04/12/2026. Responsável pela execução: Claude Code. Revisor independente: Codex (somente leitura).
Situação: **aguardando validação do responsável.** A etapa não foi encerrada, o commit não foi feito e a E5 não foi iniciada.

Restrições observadas:
- nenhum dado real: usuários, categorias, valores, doadores, descrições e comprovantes de teste são sintéticos (domínios `exemplo.test`, PDFs e PNGs gerados nos testes);
- nenhum acesso a ambiente remoto ou de produção; somente o stack Supabase local, que foi reiniciado localmente (`stop`/`start`) para carregar a nova Edge Function;
- nenhuma alteração nos legados (`../CampusPet` em `249529d` e `../CampusPet-mobile` em `e2ec7bf`, conferidos ao final);
- nenhum commit ou push;
- nenhuma dependência nova (`package.json` e `package-lock.json` inalterados).

## 1. Funcionalidades implementadas (07 §4, E4; RF-09; RN-10, RN-11, RN-12)

### Banco: migração `supabase/migrations/20261204000500_finance.sql`

**Tabelas** (todas em `app_private`, com RLS, sem grants para `anon`, `authenticated`, `service_role` ou `PUBLIC`):

- `financial_categories`: categorias de doação ou despesa.
  - Nome único por tipo, sem diferenciar maiúsculas nem espaços repetidos.
  - O tipo é imutável e a versão incrementa a cada alteração.
  - Categoria nunca é excluída: a desativação preserva os vínculos (RN-10).
- `financial_entries`: lançamentos oficiais confirmados.
  - Tipos: doação em dinheiro, doação material e despesa.
  - Valor `numeric(14,2)` positivo, obrigatório no caixa e proibido em doação material.
  - Quantidade, unidade e valor estimado somente em doação material.
  - Animal somente em despesa; doador somente em doação.
  - Autor original (`created_by`) e gestor confirmador (`confirmed_by`) em colunas separadas; `source_approval_id` único liga o lançamento à pendência de origem.
  - Sem `UPDATE` nem `DELETE`, nem para o dono das RPCs; um gatilho impede alterações até em DML administrativo.
- `financial_reversals`: estorno integral, um por lançamento (índice único), com data e motivo próprios.
  - Imutável.
  - Um gatilho defensivo impede data anterior à do lançamento.
- `financial_attachments`: comprovantes, com caminho restrito a `<uuid>.(jpg|png|pdf)`, tipo, tamanho de até 10 MB e autor do envio.
  - Enviados antes da submissão, ficam reservados ao autor e são vinculados ao lançamento uma única vez na efetivação.
  - O vínculo não pode ser trocado nem desfeito; o comprovante nunca é excluído.
- Bucket privado `financial-attachments` (10 MB; JPEG, PNG e PDF), **sem política em `storage.objects` para clientes**.

**Integração com a central de pendências da E3:**

- Novo `operation_type` `financial_entry`.
  - A pendência financeira tem `animal_id` nulo: o animal, quando houver, vai no conteúdo da proposta.
  - Assim, um lançamento não ocupa a vaga de pendência crítica do animal (óbito, adoção, publicação) nem esbarra no bloqueio de animal arquivado em `approval_decide`.
  - A restrição `approvals_financial_no_animal` garante essa separação.
- O índice de pendência única por animal foi recriado restrito às três operações de estado do animal.
- `check_pending_compatible` ignora o tipo financeiro.
- `validate_approval_payload`, `apply_operation`, `approval_submit` e `approval_get` foram estendidos com o novo tipo:
  - a mesma função `apply_financial_entry` efetiva o comando direto do gestor e a proposta aprovada;
  - `approval_get` oculta o nome do doador a não gestores depois da decisão e apresenta a situação atual da categoria e do animal.

**Validação e efetivação:**

- `validate_financial_payload` aceita somente chaves conhecidas.
  - **Valores monetários só como texto JSON** no formato `^[0-9]{1,12}(\.[0-9]{1,2})?$`, maiores que zero; número JSON é recusado, para não passar por ponto flutuante.
  - O conteúdo é canonizado (`"10.5"` → `"10.50"`) antes da impressão digital de idempotência.
  - Até 5 comprovantes, sem repetição.
- `check_financial_preconditions` é executada **na submissão e de novo na efetivação**:
  - data não futura no fuso institucional;
  - categoria existente, do tipo certo e ativa;
  - animal existente, sem nenhuma restrição de estado (custos podem ser registrados depois de adoção, óbito ou arquivamento);
  - comprovantes do próprio autor, sem vínculo e não reservados por outra pendência, bloqueados com `FOR UPDATE`.
- `apply_financial_entry` insere o lançamento, vincula os comprovantes e audita `financial_entry.confirmed` **sem o nome do doador e sem a descrição livre**.

**RPCs públicas** (`SECURITY DEFINER`, `search_path` vazio, dono `app_api_owner`, `EXECUTE` só para `authenticated`; autorização atual com `require_actor` em todas):

| RPC | Quem | Função |
|---|---|---|
| `approval_submit('financial_entry', null, …)` | gestor e voluntário | Proposta à central (idempotente; lock consultivo por autor serializa envios concorrentes). |
| `finance_entry_create(payload, key)` | gestor | Confirmação direta, idempotente (escopo `user:<id>`). |
| `finance_entry_reverse(id, data, motivo, key)` | gestor | Estorno integral único, idempotente, data não futura e não anterior ao original. |
| `finance_category_create/update/list` | gestor; listagem também para voluntário (só ativas) | Categorias com controle de versão. |
| `finance_entry_list(...)` | gestor: todos; voluntário: só os de sua autoria, sem doador | Lançamentos com estorno, autor, confirmador e número de comprovantes; valores como texto. |
| `finance_summary(de, até)` | gestor | Entradas, saídas e resultado do período; saldo acumulado das movimentações registradas; doações materiais e pendências informadas à parte. |
| `finance_animal_costs(animal)` | gestor | Despesas vinculadas, estornadas e custo líquido. |
| `finance_attachment_check/register/access/list` | gestor e autor do envio | Autorização do proxy de comprovantes. |

**Regra de totais (RN-12):** o lançamento entra no período pela própria data; o estorno entra pela data do estorno, com sinal inverso. O saldo acumulado até a data final considera todas as movimentações registradas: não há saldo inicial nem contas múltiplas. Doações materiais e pendências nunca entram no caixa.

### Edge Function `financial-attachments`

Proxy autenticado no mesmo padrão de `animal-photos` (E2):

- A autorização é revalidada no banco com o JWT do próprio chamador antes de ler qualquer byte. A chave de servidor é usada somente depois.
- **POST:**
  - identifica o tipo real pelo conteúdo, ignorando o tipo declarado;
  - imagens: validação estrutural da E2, agora com limite configurável (`inspectImage(bytes, maxBytes)`);
  - PDF: novo `_shared/pdf.ts` (assinatura, terminador `%%EOF` e recusa de nomes de conteúdo ativo, anexos e cifragem, com decodificação de escapes `#xx`);
  - grava em `<uuid>.<ext>` e registra;
  - compensação: só uma recusa conhecida do registro remove o objeto.
- **GET ?attachment_id=:** somente gestor ativo ou o autor do envio.
  - Resposta com `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: sandbox; default-src 'none'` e `Cache-Control: no-store, private`.
  - O arquivo nunca é exibido pela aplicação.

### Frontend

- `src/lib/money.ts`: conversão da digitação em pt-BR para o texto canônico e formatação em reais, **somente com operações de texto**, sem `number`.
- `/app/financeiro` (item "Financeiro" no menu):
  - **gestor:** abas Lançamentos (filtros, paginação, comprovantes, estorno), Resumo (cards com "Saldo das movimentações registradas", doações materiais e pendências à parte) e Categorias (criação, renomeação, ativação);
  - **voluntário:** "Meus lançamentos" confirmados.
- Diálogo "Novo lançamento":
  - tipo, categoria ativa, data com máximo hoje, descrição;
  - valor e forma de pagamento, ou quantidade, unidade e valor estimado;
  - doador (doações); animal opcional (despesas, inclusive arquivados);
  - até 5 comprovantes.
  - O gestor confirma e o voluntário envia para aprovação.
  - A chave de intenção (`useIntentKey`) torna o reenvio idempotente. Comprovantes já enviados não são reenviados se a confirmação falhar.
- Central de pendências: visualização do lançamento proposto (valor exato, categoria, animal), download dos comprovantes e situação atual da categoria e do animal.
- Aba "Custos" no detalhe do animal (somente gestor).
- Novas mensagens de erro em `src/lib/errors.ts`.

### Documentação

- `docs/08` §2.4: comandos verificados da E4, com reinício do stack para a função nova.
- `docs/registro-continuidade.md`: A-05, A-07 e A-10 ampliados; B-15, B-16, C-07, C-08 e C-09 propostos.
- Este relatório.

## 2. Arquivos

Novos:
- `supabase/migrations/20261204000500_finance.sql`
- `supabase/functions/financial-attachments/index.ts`, `supabase/functions/_shared/pdf.ts`
- `supabase/tests/database/04_finance.test.sql`
- `src/lib/money.ts`, `src/lib/money.test.ts`
- `src/features/finance/intents.ts`, `src/features/finance/intents.test.ts`, `tests/support/pdf.ts`
- `src/features/finance/{api.ts, labels.ts, FinancePage.tsx, EntryDialog.tsx, AttachmentList.tsx, AnimalCostsTab.tsx}`
- `tests/integration/finance.test.ts`, `tests/e2e/finance.spec.ts`, `tests/unit/pdf-validation.test.ts`
- `docs/13-relatorio-etapa-E4.md`

Alterados:
- `supabase/functions/_shared/image.ts` (limite configurável) e `tests/unit/image-validation.test.ts`
- `src/app/router.tsx`, `src/components/layout/AppLayout.tsx`, `src/features/animals/AnimalDetailPage.tsx`
- `src/features/approvals/{api.ts, labels.ts, ApprovalsPage.tsx}`, `src/lib/errors.ts`
- `src/types/database.ts` (gerado)
- `docs/08-guia-instalacao.md`, `docs/registro-continuidade.md`

## 3. Testes executados (resultado final, stack local, 04/12/2026)

Os números são da regressão completa executada **depois** da correção do ciclo 3 do Codex.

| Suíte | Antes (fim da E3) | Final da E4 | Novos na E4 |
|---|---|---|---|
| Unitários (Vitest `unit`) | 30 | **48** | `money.test.ts` (5), `pdf-validation.test.ts` (7), `intents.test.ts` (5), limite configurável em `image-validation.test.ts` (1) |
| pgTAP (`npm run test:db`) | 95 | **125** | `04_finance.test.sql` (30) |
| Integração (`npm run test:integration`) | 60 | **80** | `finance.test.ts` (20) |
| E2E (`npx playwright test`) | 17 | **19** | `finance.spec.ts` (2) |
| Formatação, lint, build | OK | OK | lint: 0 erros, 3 avisos preexistentes; build com o aviso preexistente de chunk > 500 kB (B-10) |

**O que os testes novos cobrem:**

- **Precisão monetária:**
  - 0,10 + 0,20 = 0,30 exatos;
  - valor máximo de um lançamento (999.999.999.999,99) e total acima dele (1.999.999.999.999,98);
  - resultado e saldo negativos com sinal à esquerda; período só com estorno;
  - recusa de número JSON, sinal, zero, três casas, separador inválido, notação científica e excesso de dígitos.
- **Validação:**
  - data futura no fuso institucional, campos incompatíveis por tipo, chave desconhecida;
  - categoria inativa ou de tipo errado, animal inexistente.
- **Permissões por papel com token real:**
  - o voluntário não cria categoria, não confirma diretamente, não estorna e não consulta totais nem custos;
  - o voluntário vê só os próprios lançamentos, sem doador;
  - o comprovante é acessível ao gestor e ao autor e negado a outro voluntário;
  - o bucket não permite download direto nem URL assinada.
- **Idempotência e concorrência:**
  - reenvio com a mesma chave; conteúdo diferente com a mesma chave é recusado;
  - 8 confirmações diretas paralelas geram 1 lançamento; 8 propostas paralelas geram 1 pendência;
  - 4 aprovações paralelas efetivam uma vez; 6 estornos paralelos resultam em 1 estorno.
- **Central de pendências:**
  - proposta fora dos totais (contada como pendente);
  - aprovação preserva o autor original e registra o gestor confirmador;
  - doador oculto ao voluntário após a decisão e ausente da auditoria;
  - categoria inativada impede a aprovação sem apagar a pendência;
  - pendência financeira coexiste com óbito pendente; argumento de animal recusado;
  - despesa de animal arquivado aceita.
- **Estorno e totais:**
  - estorno único, só do gestor, com data entre o lançamento e hoje; original preservado;
  - o estorno entra no mês do estorno;
  - o exemplo da RN-12 (novembro 350, dezembro 150, acumulado 500) ignora a doação material de R$ 900 estimados e a pendência de R$ 1.000.
- **Comprovantes:**
  - PDF com `/OpenAction`, `/J#61vaScript` ou `/Encrypt`;
  - PDF sem estrutura;
  - texto simples, JPEG com EXIF, 10 MB + 1 byte (413);
  - cabeçalhos de download (`attachment`, `nosniff`, `sandbox`, `no-store`);
  - reserva por pendência e vínculo único e imutável.
- **E2E:**
  - o voluntário propõe uma despesa com comprovante (com recusa de valor inválido no formulário);
  - o gestor baixa o comprovante, aprova, lança doação material e em dinheiro, estorna e confere os totais (entradas R$ 50,00; saídas R$ 0,00; material informado à parte).
- **Unitários de cliente:** retomada de A depois de B com a mesma chave, comprovante reconhecido pelo conteúdo, envio em andamento compartilhado, falha liberando nova tentativa.

**Não executado:**
- viewport móvel e acessibilidade das telas novas (A-05);
- paginação com mais de 20 lançamentos (A-10);
- qualquer teste fora do stack local (A-08);
- a correção do ciclo 3 não foi revista pelo Codex.

## 4. Limitações conhecidas

Todas estão no `docs/registro-continuidade.md`, com prioridade e etapa-alvo:

- **C-07:** a validação de PDF é estrutural mínima. Não resolve `/Root` pela entrada efetiva da tabela ou fluxo XRef e não inspeciona fluxos comprimidos. A mitigação é o download sempre como anexo, `nosniff`, CSP `sandbox` e acesso restrito.
- **C-08:** um comprovante enviado e nunca usado fica sem vínculo, reservado ao autor, até a rotina de limpeza (A-07).
- **C-09:** uma categoria inativada depois do envio impede a aprovação (`approval_stale`); a pendência continua aberta para rejeição ou cancelamento.
- **C-10:** intenções incertas ficam só na memória da aba. Recarregar a página as descarta, e um reenvio após a recarga pode duplicar um lançamento cuja confirmação se perdeu (corrigível por estorno).
- **B-15:** não há anexação de comprovante a um lançamento já confirmado.
- **B-16:** o valor do lançamento não aparece na lista da central, só no detalhe.
- **Acumuladas e ampliadas para a E4:**
  - responsividade e acessibilidade das telas novas não verificadas (A-05);
  - sem teste automatizado de paginação, inclusive da lista de lançamentos (A-10);
  - apresentação de pendências obsoletas só na tentativa de decisão (B-07);
  - limpeza de órfãos nos dois buckets (A-07).
- **Encontradas na E4 em código de etapas anteriores, não corrigidas por estarem fora do escopo:**
  - B-17: o proxy `animal-photos` lê o corpo antes da autorização;
  - B-18: os diálogos da E3 mantêm a chave de intenção no componente.
- **Somente stack local:** nada foi validado no Cloud (A-08). O fuso institucional continua fixo (A-04).

## 5. Interpretações para validação do responsável

1. **Pendência financeira sem coluna de animal.**
   - O animal de uma despesa vai no conteúdo da proposta, e a pendência não ocupa a vaga única de pendência crítica do animal.
   - Lançamentos não participam das incompatibilidades da RN-14 e podem coexistir com óbito, adoção ou publicação pendentes.
   - Nenhuma restrição de estado do animal foi criada: despesas de animais adotados, falecidos ou arquivados são aceitas.
2. **Totais (RN-12):**
   - o lançamento conta na própria data; o estorno conta na data do estorno, com sinal inverso;
   - o "saldo" exibido é o das movimentações registradas até a data final, sem saldo inicial;
   - as doações materiais aparecem à parte, como quantidade e valor estimado informativo, e a quantidade de pendências financeiras é informada sem entrar em nenhum total.
3. **Visibilidade:**
   - o voluntário vê apenas os lançamentos confirmados de sua autoria, sem o nome do doador, e não acessa totais nem custos por animal;
   - os comprovantes são acessíveis só ao gestor e a quem os enviou (o autor original);
   - o nome do doador nunca vai para a auditoria;
   - depois da decisão, o voluntário não vê mais o doador no detalhe da própria proposta (mesma regra da E3 para o adotante).
4. **Categorias:** são exclusivas do gestor, com nome único por tipo e desativação em vez de exclusão. O voluntário vê só as ativas. A seed não cria categorias.
5. **Comprovantes:**
   - até 5 por lançamento, JPEG, PNG ou PDF de até 10 MB;
   - são enviados antes da submissão e reservados ao autor;
   - a vinculação ao lançamento é única e definitiva na efetivação;
   - um comprovante reservado por uma pendência não pode ser usado em outra.
6. **Estorno:** exclusivo do gestor (inclusive de lançamentos propostos por voluntários), integral, único e com motivo. A data não pode ser futura nem anterior à do lançamento.

## 6. Revisão independente (Codex, `adversarial-review`, três ciclos)

### 6.1 Ciclo 1: 4 apontamentos, todos pertinentes e corrigidos

1. **[alto] Retomada de lançamento podia duplicar a movimentação.** O diálogo fechava durante o envio e a chave se perdia.
   - Correção: o diálogo não fecha durante o envio, e a chave ficou na página (aprimorada nos ciclos 2 e 3).
2. **[médio] Agregados com máscara de largura fixa.** O estouro aparecia acima de 12 dígitos, e `MI` colocava o sinal no fim.
   - Correção: `app_private.money_text` (`round(v, 2)::text`) em todas as serializações.
   - Testes novos: total de 1.999.999.999.999,98, saldo negativo e período só com estorno.
3. **[médio] O proxy interpretava o multipart antes da autorização e confiava no `Content-Length`.**
   - Correção: `finance_attachment_check` antes de ler o corpo e leitura com limite rígido (`readLimited`).
4. **[médio] O PDF era aceito só pelos marcadores.**
   - Correção: validação de estrutura (`startxref` → tabela `xref` com `trailer`); gerador de PDF válido em `tests/support/pdf.ts`; casos negativos.

### 6.2 Ciclo 2: 3 apontamentos, todos pertinentes e corrigidos

1. **[alto] Chave única na página.** Enviar B antes de retomar A, ou trocar de rota, perdia a chave de A.
   - Correção: registro de intenções incertas em memória na aba (`src/features/finance/intents.ts`), por conteúdo exato, removidas só após o resultado.
   - Não foi persistido no armazenamento do navegador para não gravar dados de doadores (C-10).
2. **[médio] Comprovantes reconhecidos por metadados.**
   - Correção: hash SHA-256 do conteúdo e recusa de arquivo repetido na seleção.
3. **[médio] O ramo de fluxo XRef aceitava objeto sem fluxo nem catálogo.**
   - Correção: exige `stream`/`endstream`, e `/Root` precisa resolver para um objeto `/Catalog` nos dois ramos.
   - O teste positivo passou a usar um PDF 1.5 válido, com fluxo XRef e offsets corretos.

### 6.3 Ciclo 3 (último): 2 apontamentos

1. **[alto] Retomada durante um envio de comprovante em andamento**, após troca de rota, podia gerar outro comprovante e outra chave.
   - **Corrigido sem revisão do Codex:** o envio é compartilhado por hash do conteúdo (`uploadOnce`), inclusive quando ainda está em andamento.
   - Uma falha libera o conteúdo para nova tentativa.
   - Testes unitários de envio concorrente e de falha.
2. **[médio] `/Root` deveria ser resolvido pela entrada efetiva da tabela ou fluxo XRef**, com conferência de `/Length`.
   - **Não aplicado; pendente de decisão do responsável:** exigiria um analisador de PDF (descompressão FlateDecode, *object streams*). Ver §7 e C-07.

O Codex recomendou ainda registrar que a recarga da aba descarta as intenções (registrado em C-10).

### 6.4 Divergências Claude × Codex

- **Ciclo 3, item 2:** profundidade da validação de PDF. A posição do Claude é que a validação estrutural mínima, somada à entrega só como anexo com `sandbox`, é proporcional ao MVP. O Codex considera incompleta a validação de conteúdo da RN-18.
- **Persistência de intenções:** o Codex pediu retomada inclusive após recarga. O Claude manteve as intenções só em memória para não gravar dados de doadores no navegador (C-10).

## 7. Pendências para decisão do responsável

1. **Validação de PDF (ciclo 3, item 2):** aceitar a validação estrutural mínima com as mitigações (C-07), ou exigir resolução completa das referências cruzadas, o que implica um analisador de PDF e possivelmente uma dependência nova.
2. **Correção do ciclo 3, item 1, sem revisão do Codex:** compartilhamento do envio de comprovantes em andamento (`src/features/finance/intents.ts`, `EntryDialog.tsx`), coberto por testes unitários e pela regressão final.
3. **Intenções só em memória (C-10):** aceitar a limitação, ou definir persistência segura (por exemplo, com a PWA na E6).
4. **Itens fora do escopo encontrados na E4:** B-17 (proxy de fotos da E2) e B-18 (chave de intenção nos diálogos da E3). Decidir se entram na E6.
5. **Validação das interpretações da §5** e autorização do commit local da E4. A E5 não foi iniciada.

## 8. Seção didática: como a E4 funciona e por quê

**Dinheiro nunca vira número de ponto flutuante.** Em JavaScript, `0.1 + 0.2` dá `0.30000000000000004`. Por isso, o valor digitado ("1.234,56") é convertido no navegador, só com operações de texto, para "1234.56". Ele trafega como texto JSON, o banco recusa número JSON, e é guardado em `numeric(14,2)`, um decimal exato. Os totais voltam como texto produzido pelo próprio PostgreSQL (`round(v, 2)::text`), e a tela os formata sem fazer contas. O teste `0,10 + 0,20 = 0,30` e o total acima de um trilhão comprovam isso de ponta a ponta.

**Um caminho só para efetivar.** Quando o gestor lança direto e quando aprova a proposta de um voluntário, o banco chama a mesma função, `apply_financial_entry`. As mesmas checagens (data não futura, categoria ativa do tipo certo, comprovantes do autor e ainda livres) rodam no envio e de novo na efetivação, porque o mundo pode ter mudado entre um e outro. O lançamento guarda duas pessoas: quem registrou (autor original) e quem confirmou.

**Fatos não se editam; corrigem-se.** Lançamentos e estornos não aceitam `UPDATE` nem `DELETE`, nem do dono das funções, e um gatilho bloqueia até o administrador. Errou? Faz-se um estorno integral, único (índice único), com data e motivo próprios. O original continua lá, e o relatório de cada mês mostra o que de fato aconteceu naquele mês.

**Repetir não duplica.** Cada envio leva uma chave de idempotência. Se a rede falhar depois de o banco gravar, reenviar o mesmo conteúdo com a mesma chave devolve o resultado original. Na E4, a chave fica num registro em memória por aba, fora do diálogo, e os comprovantes são reconhecidos pelo hash do conteúdo. Assim, fechar o diálogo, trocar de página ou lançar outra coisa antes de tentar de novo não gera um segundo lançamento. Do lado do banco, um *lock* consultivo por autor e o índice único resolvem envios simultâneos; os testes disparam 8 envios e 6 estornos em paralelo e conferem que só um efeito acontece.

**Comprovantes: privados por construção.** O bucket não tem nenhuma política para clientes. Tudo passa pela função `financial-attachments`, que:
- pergunta ao banco, com o token de quem chamou, se a conta está ativa, antes de ler qualquer byte;
- lê o corpo com limite rígido;
- descobre o tipo real pelo conteúdo;
- grava com a chave de servidor.

Na leitura, só o gestor ou quem enviou recebe o arquivo, e sempre como download (`attachment`, `nosniff`, `sandbox`). Assim, um PDF malicioso não roda dentro da aplicação.

**Pendências financeiras convivem com as do animal.** A vaga de "uma pendência crítica por animal" (RN-14) protege decisões incompatíveis sobre o estado do animal. Um gasto com ração não é incompatível com um óbito comunicado. Por isso, a pendência financeira não usa a coluna de animal (o animal vai no conteúdo), e o índice único passou a valer só para óbito, adoção e publicação.
