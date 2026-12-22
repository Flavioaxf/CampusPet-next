<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/banner-escuro.png">
    <img src="docs/assets/banner-claro.png" alt="CampusPet: logo de um cão envolvendo um gato que dorme, ao lado do nome e da frase «Gestão de abrigos e adoção responsável, em uma aplicação web aberta e instalável»" width="800">
  </picture>
</p>

<p align="center">
  <b>Para ONGs, abrigos e projetos de proteção animal</b> organizarem o cuidado dos animais, as adoções e as contas,<br>
  com um portal público próprio para divulgar quem espera por um lar.
</p>

<p align="center">
  <a href="#o-que-o-campuspet-faz">O que faz</a> ·
  <a href="#andamento-do-projeto">Andamento</a> ·
  <a href="docs/README.md">Documentação</a> ·
  <a href="docs/08-guia-instalacao.md">Instalação</a>
</p>

> [!WARNING]
> **Sistema em desenvolvimento, ainda incompleto.** Pode ser demonstrado e testado com dados fictícios, mas **não deve ser usado com dados reais** nem por uma instituição no dia a dia. O nome CampusPet é provisório.
>
> Antes disso, ainda falta:
> - implementar a anonimização de dados pessoais, a correção de óbito registrado por engano e o retorno de adoção;
> - conferir o instalador corrigido num computador novo;
> - definir a licença do código e a política de privacidade (LGPD) com a instituição;
> - validar o sistema com uma instituição.
>
> A lista completa, em ordem, está nos [próximos passos](docs/registro-continuidade.md#próximos-passos-do-sistema-atual-ao-uso-por-uma-instituição-real).

## O que o CampusPet faz

Cada instituição tem a própria instalação, com seu nome, logotipo e cores, e decide o que mostrar ao público. Abaixo está o escopo da primeira versão; o que já está pronto aparece no [andamento do projeto](#andamento-do-projeto).

| 🏠 Painel da equipe | 🐾 Voluntários | 🌐 Portal público |
|---|---|---|
| Visão geral com animais em acompanhamento, adoções, finanças e pendências. | Registram o dia a dia (saúde, pesagens, despesas) pelo celular. | Vitrine de animais para adoção, com filtros e perfil de cada um. |
| Aprova o que é crítico, como adoções, óbitos e lançamentos. | O que precisa de decisão vai para o gestor aprovar. | Formulário de interesse sem criar conta, ou contato pelo WhatsApp. |
| Relatórios por período com exportação CSV. | Acesso só ao que o perfil permite. | Transparência financeira, quando a instituição quiser publicar. |

**Feito para proteger quem é cuidado e quem cuida**

- **Privacidade:** endereço de acolhimento, dados de adotantes e comprovantes ficam restritos à equipe autorizada. Um animal pode ser divulgado sem revelar onde está.
- **Histórico que não se apaga:** toda decisão fica registrada com autor e data. Correções viram estornos e cancelamentos justificados, não exclusões.
- **Regras no servidor:** as permissões são verificadas no banco de dados, não só na tela.
- **Em qualquer aparelho:** uma única aplicação web que pode ser instalada no celular ou no computador.

**Tecnologias:** React, TypeScript, Vite e Tailwind CSS no front-end, Supabase (PostgreSQL) no back-end e PWA para a instalação.

## De onde veio

O CampusPet nasceu para apoiar o cuidado de animais em campi universitários, a partir de um projeto de extensão da UERN. Daí veio o nome, que continuamos usando enquanto definimos a identidade da nova versão.

A versão anterior, o [CampusPet-mobile](https://github.com/Flavioaxf/CampusPet-mobile) (versão arquivada), foi o ponto de partida. Ela reunia três aplicativos separados, para o público, a gestão e os voluntários, ligados ao Firebase, com as permissões verificadas no próprio aplicativo. Ao ampliar a proposta para ONGs, abrigos e outras instituições, percebemos que cada equipe precisaria ter a própria instalação, usar a sua identidade visual e escolher o que divulgar ao público.

Por isso, redesenhamos a arquitetura. A nova versão é uma única aplicação web responsiva e instalável (PWA) que separa o portal público do painel da equipe e concentra no banco de dados (Supabase/PostgreSQL) as regras de acesso e aprovação. Assim, por exemplo, um abrigo pode divulgar um animal para adoção sem publicar o endereço onde ele está acolhido. O [diagnóstico da versão anterior](docs/09-diagnostico-do-legado.md) registra o que foi avaliado e reaproveitado.

## Andamento do projeto

Atualizado em 22/12/2026.

| Etapa | Entrega | Situação |
|---|---|---|
| E0 | Revisão da documentação e diagnóstico das versões anteriores | Concluída, na `main` |
| E1 | Fundação: contas, perfis, permissões e CI | Concluída, na `main` |
| E2 | Cadastro de animais e registros de saúde | Concluída, na `main` |
| E3 | Aprovações e adoções | Concluída, na `main` |
| E4 | Gestão financeira | Concluída, na `main` |
| E5 | Portal público e personalização institucional | Na `main`, aguardando validação final do responsável |
| Pré-E6 | Ajustes de interface, aparência do portal, melhorias no financeiro e validação de imagens | **Concluída e validada pelo responsável (15/12/2026)**, na `main` |
| E6 | Indicadores, relatórios e PWA | **Concluída e validada pelo responsável (08/12/2026).** Visão geral por perfil, relatórios com CSV, PWA e as correções de fechamento (acessibilidade e responsividade, central de pendências com valores, envio sem duplicidade nas propostas de óbito, adoção e publicação, foco dos formulários embutidos, proteção do banco nos testes) na `develop` desde 08/12/2026 e na `main` desde 15/12/2026 |
| E7 | Integração, correções e entrega | Em andamento desde 09/12/2026. Depois do piloto, o responsável validou a `develop` como versão de referência e ela foi levada para a `main` em 15/12/2026, com o instalador e os manuais. Piloto no Supabase Cloud com dados sintéticos executado em 11 e 12/12/2026, com backup e restauração aprovados; correções encontradas nele (B-37 a B-40) e retirada auditada de foto (B-36) integradas e publicadas no piloto. Medição em volume no celular feita com a semente sintética (nenhuma tela acima de 1 s); T12 coberto, e a matriz fica com 11 critérios cobertos e 2 parciais (T10 e T13). Segunda simulação de limpeza de arquivos sem órfãos. Revisão visual de todas as telas (B-42, com B-35 e B-04), com textos enxutos, e manual de uso dentro do sistema, em "Ajuda" (B-43), integrados na `develop` e publicados no piloto em 13/12/2026. Manual por dispositivo, com uma imagem da tela por passo (B-44), integrado na `develop` e publicado no piloto em 13/12/2026. Manual mais detalhado, com uma ação por passo e Configurações em partes (B-45), marca do CampusPet com cor fixa e menção no rodapé do portal (B-46) e modo escuro do painel (B-47), integrados na `develop` e publicados no piloto em 13/12/2026. Correção da troca de tema sem piscar sob a CSP da hospedagem integrada na `develop` e publicada no piloto em 13/12/2026. Doação em dinheiro sem categoria (B-34; as categorias passam a ser só de doações materiais e de despesas) integrada na `develop` e publicada no piloto em 13/12/2026. Manual de instalação, atualização e backup para quem não é técnico (B-41, [docs/19](docs/19-manual-instalacao.md)), com 53 imagens das telas do Supabase, integrado na `develop` em 13/12/2026. Instalador, atualizador e backup em dois cliques, com janela (`Instalar.cmd`, `Atualizar.cmd` e `Backup.cmd`), e manual de backup separado ([docs/20](docs/20-manual-backup.md)) integrados na `develop` em 14/12/2026 (#33): testados com dublês e por um robô que clica nas janelas; atualização e backup testados de verdade pelo responsável no projeto de teste; 9 ciclos de revisão do Codex, sem apontamento aberto (docs/16, P15.26). Roteiro do teste de usabilidade da instalação, com uma pessoa de fora instalando do zero pelo Meet, pré e pós-questionário (B-52, [docs/22](docs/22-teste-de-usabilidade-instalacao.md)). Testes de instalação com participantes feitos em 17 e 18/12/2026; as correções deles e o desinstalador com escolha do que remover (`Desinstalar.cmd`) estão integrados na `develop`, de onde seguem para a `main` (B-53, 19/12/2026). Falta: conferir o instalador corrigido numa instalação do zero, entregar o relatório final e fechar os ambientes do piloto |

- **Apresentação do repositório:** nova abertura do README, com banner e logo provisória (cão envolvendo gato) e resumo do produto, na `main` desde 08/12/2026. Os ícones da PWA já usam a nova logo; o nome segue provisório.
- **Validação com uma instituição:** pendente. Até lá, o sistema usa somente dados fictícios.
- **Continuidade:** o que falta para uso por uma instituição real está, em ordem, nos [próximos passos](docs/registro-continuidade.md#próximos-passos-do-sistema-atual-ao-uso-por-uma-instituição-real).
- **Primeira entrega:** relatório final à professora até 28/12/2026. A entrega é de uma versão demonstrável, não de uma versão pronta para uso institucional.
- Pendências e limitações conhecidas estão no [registro de continuidade](docs/registro-continuidade.md).

Esta seção é o único resumo de andamento do projeto e é atualizada a cada entrega e quando mudanças entram na `main`.

## Documentação

O [índice da documentação](docs/README.md) reúne visão e escopo, requisitos, regras de negócio, modelagem, arquitetura e segurança, interface, plano de implementação, relatórios das etapas e o histórico das revisões.

- **Instalação e operação:** [guia de instalação](docs/08-guia-instalacao.md), para quem mantém o código. Requer Git, Node.js, Supabase CLI e Docker para o ambiente local.
- **Instalação para quem não é técnico:** `Instalar.cmd`, `Atualizar.cmd`, `Backup.cmd` e `Desinstalar.cmd`, na pasta do sistema, com o [manual de instalação e atualização](docs/19-manual-instalacao.md) e o [manual de backup e restauração](docs/20-manual-backup.md). Só no Windows. A atualização e o backup foram testados de verdade num projeto de teste; a instalação do zero foi testada com participantes em 17 e 18/12/2026, com ajuda na etapa da Cloudflare, e as correções ainda não foram conferidas numa máquina limpa.
- **Contribuição:** [guia de contribuição](.github/CONTRIBUTING.md), com o fluxo de tarefas, branches, commits e revisões.

## Uso e licença

Não há versão pronta para uso institucional. Nenhum dado pessoal real deve integrar o repositório.

Licença MIT pretendida, ainda não efetivada, sujeita à verificação dos direitos sobre o código e à autorização de publicação.
