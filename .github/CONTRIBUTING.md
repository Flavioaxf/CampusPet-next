# Como contribuir com o CampusPet

Fluxo de trabalho para contribuições individuais e em equipe.

## Branches do projeto

| Branch | Papel |
|---|---|
| `main` | Versão de referência, validada pelo responsável para entrega. |
| `develop` | Reúne e testa as mudanças aprovadas antes da próxima entrega. |
| `fix/…`, `feat/…`, `docs/…` | Uma branch curta por tarefa, criada a partir da `develop`. |

Cada tarefa começa em uma branch criada a partir da `develop`. Depois de revisada e aprovada, a mudança volta à `develop`. A `main` recebe somente a versão validada para entrega. Ninguém trabalha diretamente na `main` ou na `develop`.

## 1. Registrar a tarefa

Use uma issue ou uma nota local em Markdown. Informe o problema, os passos para reproduzir, o resultado esperado e como conferir a mudança. Use apenas dados fictícios. Remova contatos, segredos e links privados das capturas.

Durante o trabalho, mantenha o registro atualizado com o modelo do fim deste guia: testes executados, commits e decisão de quem revisou.

## 2. Começar de uma versão conhecida

Na pasta do projeto, confira o estado local.

```sh
git status --short --branch
git branch -avv
git log --oneline --decorate --graph --all -25
```

Esses comandos mostram o histórico disponível localmente. As referências remotas podem estar desatualizadas. Confira os arquivos de cada etapa com `git show --stat HASH`, substituindo HASH pelo identificador do commit. Amplie a consulta se necessário.

Se houver alterações pendentes, identifique a origem, revise os arquivos e combine com o responsável como salvá-los. Preserve o histórico real. Se várias etapas estiverem misturadas, documente isso no registro da versão. Nunca invente datas ou revisões anteriores. Um commit local não é um backup externo e não guarda os dados do banco.

## 3. Abrir uma branch por mudança

Com a pasta sem alterações pendentes, parta da `develop` atualizada.

```sh
git switch develop
git switch -c fix/comprovantes-financeiros
```

Use `fix/` para correções, `feat/` para funcionalidades e `docs/` para documentação. Uma mudança independente, como o painel, merece outra branch. Evite manter várias branches longas sem necessidade.

Para trabalhar em duas tarefas ao mesmo tempo sem misturar arquivos, use uma pasta de trabalho separada (`git worktree add CAMINHO -b docs/minha-tarefa develop`).

## 4. Salvar mudanças pequenas e testáveis

Inclua o teste junto da correção. Selecione os arquivos específicos com `git add` e revise `git diff --cached` localmente antes de cada commit. Exclua credenciais, arquivos de ambiente privados, comprovantes, dados reais e saídas geradas.

### Mensagens de commit

O projeto segue [Conventional Commits](https://www.conventionalcommits.org/pt-br/v1.0.0/): tipo em inglês, área entre parênteses quando ajudar a identificar a mudança e descrição curta em português, no imperativo e sem ponto final.

```text
tipo(área): descrição curta
```

| Tipo | Uso |
|---|---|
| `feat` | Nova funcionalidade |
| `fix` | Correção de defeito |
| `docs` | Somente documentação |
| `test` | Somente testes |
| `refactor` | Mudança interna sem alterar comportamento |
| `chore` | Manutenção, dependências e configuração |

Exemplos:

- `docs: adicionar guia de contribuição e atualizar README`
- `fix(financeiro): manter o formulário aberto ao cancelar a seleção de arquivos`
- `fix(financeiro): remover metadados das imagens de comprovantes antes do envio`

Commits anteriores à adoção do padrão permanecem como estão; o histórico não é reescrito para padronizá-los.

## 5. Testar sem apagar dados de outra pessoa

Execute os testes documentados no [guia de instalação](../docs/08-guia-instalacao.md). Os testes de banco, integração e ponta a ponta apagam e recriam o banco local. Se houver uma demonstração ou dados de teste manual que precisem ser preservados, rode esses testes em uma instância isolada do Supabase, com projeto, portas e armazenamento próprios. Registre os testes que não puderam ser executados.

## 6. Revisar antes de integrar

Compare a branch com a `develop` (`git diff develop...HEAD`) e confira o comportamento no navegador. Registre revisões automáticas e humanas separadamente, inclusive ajustes ainda sem revisão.

### Revisão pelo Codex (prática da equipe atual)

Na equipe atual, o Claude Code implementa e executa os testes, e o Codex atua como revisor independente, somente leitura, conforme o [`.claude/CLAUDE.md`](../.claude/CLAUDE.md) e o [`AGENTS.md`](../AGENTS.md):

1. Com os testes executados, a mudança é enviada ao Codex para revisão, delimitando a tarefa e os arquivos alterados.
2. Cada apontamento é analisado contra a documentação do projeto: os pertinentes são corrigidos e testados de novo; os descartados são registrados com o motivo; os que ampliam escopo ou reabrem decisões confirmadas ficam como divergência para o responsável.
3. Toda correção feita no ciclo volta ao Codex no ciclo seguinte. São no máximo três ciclos. Ajustes feitos depois da última revisão são registrados como "sem nova revisão".

A revisão automática não substitui a aprovação humana. O responsável pelo projeto decide sobre os commits, a integração à `develop` e a entrega na `main`.

Colaboradores externos podem contribuir sem usar ferramentas de IA: basta seguir o mesmo fluxo de branch, testes e registro, e pedir a revisão de outra pessoa da equipe. Quem trabalha sozinho pode fazer a própria revisão e registrar seus limites.

### Integração

Com autorização para enviar ao repositório privado, faça push da branch e abra um pull request (pedido de revisão e integração) para a `develop`. Enquanto o trabalho for local, use o modelo de registro abaixo em Markdown. Integre à `develop` após os testes e a aprovação do responsável, e à `main` somente a versão validada para entrega. Verifique a versão integrada. Não reescreva o histórico compartilhado.

## Modelo de registro da mudança

- Tarefa e etapa
- Branch e commit de partida
- Problema observado e causa confirmada (ou hipótese, se não confirmada)
- Alterações e impacto em permissões, dados ou instalação
- Testes executados e resultados
- Testes pendentes e limitações
- Revisores, ciclos de revisão e correções posteriores à última revisão
- Commits revisados e decisão do responsável
- Como reverter a mudança sem perder dados
