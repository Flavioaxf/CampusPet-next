# Carta ao próximo bolsista

Olá, futuro bolsista (ou futura bolsista, ou quem mais chegar a este projeto para continuar o que começamos).

Eu sou o Flávio. Escrevo esta carta em dezembro de 2026, no 6º período de Ciência da Computação na UERN, perto de terminar a primeira versão do CampusPet. Os outros documentos desta pasta dizem **o que** o sistema faz e **o que** ainda falta. Esta carta conta **como** foi fazê-lo e **por onde** você pode começar. Ela é mais pessoal, e é de propósito.

## Como o projeto chegou até mim

Todo ano, um pouco antes do fim do semestre, abrem as vagas das bolsas de extensão. Fui conversando com cada professor para saber o que cada um pretendia fazer no seu projeto. Eu me identifiquei com o da professora Bartira: o bolsista desenvolveria um sistema para gerenciar os animais dentro dos campi. Com o tempo, o escopo cresceu e ficou mais abrangente: hoje o sistema serve para qualquer instituição que cuida de animais, com adoções, saúde, finanças, portal público e aprovações.

Eu tenho uma convicção: existe um Flávio antes do 4º período e um Flávio depois. Depois do 4º período eu evoluí muito rápido em fazer projetos de verdade, trabalhar com GitHub e, principalmente, trabalhar em grupo, cada um fazendo a sua parte, em paralelo. Se você ainda está antes desse ponto, não se preocupe: ele chega.

## Como o sistema foi feito

Vou ser honesto: eu não escrevi o código à mão. Quem escreveu foi a IA. O meu trabalho foi outro, e não foi pequeno:

- **Decidir o que fazer.** Antes de qualquer código, escrevemos os documentos 01 a 08: visão, requisitos, regras de negócio, dados, arquitetura, interface, plano e instalação. Eles são o mapa. A IA segue o mapa; quem desenha o mapa é você.
- **Conduzir por etapas.** O trabalho foi dividido em etapas (E0 a E7), cada uma com testes e um relatório (documentos 10 a 16). Nenhuma etapa começava sem eu aprovar a anterior.
- **Conferir.** Uma IA (o Claude) implementava e rodava os testes; outra (o Codex) revisava, só lendo, sem mudar nada. Eu lia os dois, decidia o que fazia sentido e testava no sistema de verdade: no computador, no celular e num piloto na nuvem, sempre com dados inventados.
- **Pedir correções.** Muita coisa só aparece quando você usa. Um passo a passo de token estava totalmente errado e só descobri porque fui seguir o manual com as minhas próprias mãos. Teste tudo como se fosse a pessoa que vai usar.

Hoje, programar é cada vez mais isso: você não digita cada linha, você conduz, explica, confere e decide. Usar IA no desenvolvimento deixou de ser opção e passou a ser quase uma obrigação. Sem ela, eu teria passado muito mais tempo do que passei, e já foram muitos dias aqui.

## Ainda é preciso estudar

Isso não quer dizer que dá para não entender nada. A IA erra, e erra com confiança. Quem percebe o erro é quem entende o que está acontecendo. Então estude o que ela faz: leia o código, pergunte por que ela escolheu aquele caminho, peça que explique uma parte que você não entendeu. Vai ter muita coisa aqui que foge do que você viu nas disciplinas: segurança de banco (RLS), funções no servidor, PWA, backup. Não se desespere com o tamanho. Ninguém entende tudo de uma vez. Vá uma parte de cada vez.

## Sobre o medo, e o conselho que eu gostaria de ter recebido

Isso é difícil de dizer, mas é verdade: o meu maior medo, até hoje, é acreditar em mim mesmo. Eu sou muito ruim nisso. E muitas vezes a gente deixa de fazer as coisas porque acha que não é capaz, ou que não vai dar conta.

O conselho que eu queria ter recebido no primeiro dia é este: **insista**. Vá em frente, mesmo com medo. Vai dar errado várias vezes antes de dar certo, e isso é normal. O importante é persistir e não desistir tão fácil. Tente, e persista.

## Por que eu continuei

Eu queria ter algo para mostrar, de fato, que eu fiz: um sistema de verdade, registrado no meu Lattes e no meu GitHub. Mas, principalmente, eu queria contribuir de alguma forma para a sociedade: saber que existe um sistema capaz de ajudar a cuidar de animais e que fui eu que o desenvolvi. Eu modelei tudo isso com muito carinho, suor e esforço. Espero que você cuide dele com o mesmo carinho.

## Sobre as ferramentas (e o dinheiro)

Eu usei uma assinatura paga de IA durante o projeto. Sei que você talvez não tenha isso: a bolsa é pequena, e nem sempre sobra para assinatura. Algumas ideias:

- **Use o que estiver ao seu alcance.** Existem planos gratuitos e baratos de várias IAs, e alguns têm benefícios para estudantes (vale procurar, por exemplo, o GitHub Student Developer Pack). Os modelos mudam rápido, e um plano simples de hoje pode ser melhor que o melhor de ontem. Confira as condições atuais antes de escolher.
- **As regras do projeto funcionam com qualquer IA.** O `.claude/CLAUDE.md` e o `AGENTS.md` são texto comum: dizem o que pode e o que não pode, como trabalhar por etapas e como revisar. Entregue esses arquivos, e o documento da parte em que você vai mexer, para a IA que você estiver usando, antes de pedir qualquer coisa.
- **Peça pouco de cada vez.** Uma tela, uma função, uma correção. Pedidos menores cabem em ferramentas mais simples, e são mais fáceis de conferir.
- **Os testes são seus.** Rode-os você mesmo e leia o resultado. Não aceite "está funcionando" sem ver.
- **Se não houver uma segunda IA para revisar,** peça a mesma IA para revisar numa conversa nova, sem o histórico, ou peça a um colega. O importante é ter um segundo olhar.

## Por onde começar

1. **O [README](../README.md)**, seção "Andamento do projeto": onde o sistema parou.
2. **Os documentos [01](01-visao-e-escopo.md), [02](02-requisitos.md) e [03](03-regras-de-negocio.md)**: o que o sistema é e as regras que ele não pode quebrar.
3. **O [registro de continuidade](registro-continuidade.md)**: tudo o que ficou pendente, as melhorias propostas e as limitações conhecidas. É a sua lista de tarefas possíveis. Comece pela seção "Próximos passos", que está em ordem.
4. **O [plano de implementação (07)](07-plano-de-implementacao.md)** e o **[guia de instalação (08)](08-guia-instalacao.md)**: como trabalhar e como rodar o sistema no seu computador.
5. **O [guia de contribuição](../.github/CONTRIBUTING.md)**, o **`.claude/CLAUDE.md`** e o **`AGENTS.md`**: o fluxo de branches, os pull requests e as regras para a IA.
6. **Os relatórios das etapas (10 a 16)**, quando quiser entender por que algo foi feito de um jeito e não de outro.

E algumas coisas que você **nunca** deve fazer, nem se a IA sugerir:

- colocar senhas, tokens ou chaves em arquivos do repositório, em mensagens ou em capturas de tela;
- usar dados reais de pessoas para testar;
- apagar ou "resetar" o banco de uma instalação em uso;
- mandar mudanças direto para a `main`, sem revisão.

## Para terminar

Se você chegou até aqui, já começou bem. Este sistema foi feito por alguém que também tinha medo de não dar conta. Deu. Com você também vai dar.

Boa sorte, e cuide bem dos bichinhos.

Flávio
Dezembro de 2026
