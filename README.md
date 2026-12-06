# CampusPet

> **Nome provisório.** Este repositório reúne o desenvolvimento da versão atual do CampusPet.

O CampusPet nasceu para apoiar o cuidado de animais em campi universitários, a partir de um projeto de extensão da UERN. Daí veio o nome, que continuamos usando enquanto definimos a identidade da nova versão.

A versão anterior, o [CampusPet-mobile](https://github.com/Flavioaxf/CampusPet-mobile) (o acesso pode ser restrito), foi o ponto de partida. Ela reunia três aplicativos separados, para o público, a gestão e os voluntários, ligados ao Firebase, com as permissões verificadas no próprio aplicativo. Ao ampliar a proposta para ONGs, abrigos e outras instituições, percebemos que cada equipe precisaria ter a própria instalação, usar a sua identidade visual e escolher o que divulgar ao público.

Por isso, redesenhamos a arquitetura. A nova versão é uma única aplicação web responsiva e instalável (PWA) que separa o portal público do painel da equipe e concentra no banco de dados (Supabase/PostgreSQL) as regras de acesso e aprovação. Assim, por exemplo, um abrigo pode divulgar um animal para adoção sem publicar o endereço onde ele está acolhido. O [diagnóstico da versão anterior](docs/09-diagnostico-do-legado.md) registra o que foi avaliado e reaproveitado.

## Andamento do projeto

Atualizado em 06/12/2026.

| Etapa | Entrega | Situação |
|---|---|---|
| E0 | Revisão da documentação e diagnóstico das versões anteriores | Concluída, na `main` |
| E1 | Fundação: contas, perfis, permissões e CI | Concluída, na `main` |
| E2 | Cadastro de animais e registros de saúde | Concluída, na `main` |
| E3 | Aprovações e adoções | Concluída, na `main` |
| E4 | Gestão financeira | Concluída, na `main` |
| E5 | Portal público e personalização institucional | Na `main`, aguardando validação final do responsável |
| Pré-E6 | Ajustes de interface, aparência do portal, melhorias no financeiro e validação de imagens | Em outra branch (`feat/financeiro-pre-e6`), ainda fora da `main` |
| E6 | Indicadores, relatórios e PWA | Planejada |
| E7 | Integração, correções e entrega | Planejada |

- **Validação com uma instituição:** pendente. Até lá, o sistema usa somente dados fictícios.
- **Primeira entrega:** prevista para 20/12/2026, sujeita à confirmação da professora.
- Pendências e limitações conhecidas estão no [registro de continuidade](docs/registro-continuidade.md).

Esta seção é o único resumo de andamento do projeto e é atualizada a cada entrega e quando mudanças entram na `main`.

## Documentação

O [índice da documentação](docs/README.md) reúne visão e escopo, requisitos, regras de negócio, modelagem, arquitetura e segurança, interface, plano de implementação, relatórios das etapas e o histórico das revisões.

- **Instalação e operação:** [guia de instalação](docs/08-guia-instalacao.md). Requer Git, Node.js, Supabase CLI e Docker para o ambiente local.
- **Contribuição:** [guia de contribuição](CONTRIBUTING.md), com o fluxo de tarefas, branches, commits e revisões.

## Uso e licença

Não há versão pronta para uso institucional. Nenhum dado pessoal real deve integrar o repositório.

Licença MIT pretendida, ainda não efetivada, sujeita à verificação dos direitos sobre o código e à autorização de publicação.
