# Teste de usabilidade da instalação

Versão 0.4 — 19/12/2026. Roteiro para uma pessoa de fora instalar o CampusPet do zero, no próprio computador, seguindo só o [manual de instalação (19)](19-manual-instalacao.md). O responsável acompanha a distância, por uma chamada no Google Meet com a tela do participante compartilhada e gravada. Antes do dia, o participante responde um pré-questionário, com o perfil dele e as autorizações; no fim, um pós-questionário, com o que achou.

O teste mede se o manual e o instalador bastam para quem não conhece o sistema, quanto tempo leva, onde a pessoa trava e o que ela achou. Ele também cobre o que ainda não foi testado (docs/16, P15.26): instalação dos programas do zero, o Docker na primeira vez, o login do GitHub no `git clone` e o token restrito ao projeto.

Como o texto se refere a qualquer participante, ele usa o masculino genérico.

## 1. Como funciona

1. **Antes do dia:** o responsável confere os requisitos e as autorizações dele (seção 3) e envia ao participante o **pré-questionário** (seção 4), o manual 19 e o **cartão de pausas** (seção 6). O teste só é marcado depois que o pré-questionário volta respondido.
2. **Abertura da chamada, sem gravar:** o responsável explica como vai ser, tira dúvidas e confirma as respostas do pré-questionário (seção 7). Só então, e só se o participante autorizou, começa a gravação.
3. **Instalação:** o participante compartilha a tela e segue o manual sozinho, falando em voz alta o que pensa. O responsável observa em silêncio e preenche a folha de observação (seção 8). Nos momentos do cartão de pausas, o participante para de compartilhar a tela.
4. **Pós-questionário:** a gravação para, e o participante responde sozinho o que achou (seção 9).
5. **Encerramento:** limpeza das contas e dos acessos, cuidado com a gravação e registro dos resultados (seção 10).

## 2. Quem participa

- Uma pessoa maior de idade, de preferência **sem** experiência com programação. Se ele souber programar, anote isso: o resultado vale menos para medir a dificuldade.
- Ele participa por vontade própria, pode parar a qualquer momento e sabe que o teste avalia o manual, **não ele**. Depois do teste, ele pode retirar as autorizações por até 30 dias (seção 4.1).
- O nome dele não vai para o repositório nem para os relatórios. Use "Participante 1", "Participante 2".

## 3. Antes do teste (responsável)

**Computador do participante:**

- [ ] Windows 11, com acesso de administrador. É o sistema em que o manual 19 e o instalador foram conferidos; no Windows 10, o resultado misturaria falhas de compatibilidade com dificuldades de uso.
- [ ] Sem Node.js, Git, Docker Desktop, rclone e 7-Zip (confira em **Configurações → Aplicativos**). Se algum estiver instalado, anote qual: aquela parte não será testada.
- [ ] Virtualização ligada: **Gerenciador de Tarefas → Desempenho → CPU → Virtualização: Habilitado**. Se estiver desabilitada, o Docker não funciona; anote, porque isso também é um resultado.
- [ ] Pelo menos 20 GB livres e internet estável. De preferência, dois monitores ou o manual impresso, para ler o manual sem cobrir as janelas.
- [ ] De preferência, um computador que não seja de uso diário de outras pessoas: o teste instala programas.

**Autorização do responsável (antes de marcar a data):**

- [ ] O teste é um ambiente remoto novo: o projeto Supabase, o site na Cloudflare e o acesso ao repositório criados para o participante. Pelas regras do projeto (CLAUDE.md; docs/08 §1, 07 §3), cada operação remota precisa de autorização explícita do responsável pelo projeto para aquela operação e aquele ambiente. Antes do teste, o responsável dá essa autorização **por escrito, no chat do projeto**, uma para cada item: (1) convidar o participante ao repositório com leitura; (2) a instalação no projeto e na conta dele, com dados só fictícios; (3) se for fazer, o backup nesse projeto. O consentimento do participante **não** substitui essa autorização, e ela não se estende a outro projeto ou a outra operação.
- [ ] O teste é feito pelas pessoas, no computador e nas contas do participante. Nenhuma ferramenta de IA opera esse ambiente.

**Contas:**

- [ ] O participante cria **as próprias contas** (Gmail do sistema, Supabase, Cloudflare e GitHub), seguindo a Parte 1. É o que uma instituição faria, e assim ninguém precisa emprestar senha. Com uma conta nova no Supabase, ele também tem a própria vaga de projeto gratuito.
- [ ] **GitHub:** enquanto o repositório for privado, o participante só consegue baixar o sistema se tiver acesso. Depois que ele criar a conta, convide-o como colaborador **só com leitura** e retire o acesso no fim do teste. Anote esse passo: no repositório público, ele não existiria.
- [ ] Ele usa um gerenciador de senhas (pode ser o do navegador). Senhas **nunca** em papel, mensagem ou captura de tela.

**Chamada e gravação:**

- [ ] Chamada no Google Meet, com o participante compartilhando a **tela inteira**, não só uma janela: o instalador abre o navegador, o PowerShell e outras janelas.
- [ ] **Teste a gravação antes do dia.** A gravação do próprio Meet só existe em alguns planos do Google Workspace; numa conta Gmail comum, o botão não aparece. Se não houver, grave no computador do responsável a janela do Meet, por exemplo com a Ferramenta de Captura do Windows (gravação de tela) ou o OBS Studio. Grave a tela e o áudio da conversa; a câmera não é necessária.
- [ ] O participante liga o **Não incomodar** do Windows (**Configurações → Sistema → Notificações**) e fecha WhatsApp, e-mail pessoal e outras abas, para que mensagens e dados dele não apareçam no vídeo.
- [ ] Se o computador precisar reiniciar (pode acontecer com o Docker), o Meet cai. Combine antes que ele volta ao mesmo link da chamada.
- [ ] Envie ao participante, antes do dia, o **pré-questionário** (seção 4), o manual 19 e o **cartão de pausas** (seção 6), e peça que ele leia o cartão antes da chamada. Marque a data só depois de receber o pré-questionário respondido, com as concordâncias obrigatórias marcadas.

**Material do responsável:**

- [ ] Um relógio ou cronômetro e a **folha de observação** (seção 8).
- [ ] As respostas do **pré-questionário** à mão, e o **pós-questionário** (seção 9) pronto para enviar no fim.
- [ ] Reserve de **2 a 3 horas**. O backup (manual 20) é opcional e leva mais uns 30 minutos.

## 4. Pré-questionário (participante, antes do dia)

Enviado junto com o convite, para responder antes de marcar a data. Pode ser um Google Forms separado do pós-questionário; nesse caso, em **Configurações → Respostas**, deixe **desligado** "Coletar endereços de e-mail", não exija login e não crie campo de nome. O responsável anota, fora do Forms, qual número de participante corresponde a cada resposta.

### 4.1 Antes de concordar

> Este teste avalia o manual de instalação de um sistema para instituições que cuidam de animais. Você vai instalar o sistema no seu computador, seguindo o manual, numa chamada pelo Google Meet de 2 a 3 horas, com a sua tela compartilhada. O responsável pelo projeto vai observar em silêncio e anotar. O teste avalia o manual, não você.
>
> Você vai criar contas gratuitas no Gmail, no Supabase, na Cloudflare e no GitHub, e o sistema vai instalar alguns programas no seu computador. As senhas são só suas e ficam no seu gerenciador de senhas. Em alguns momentos, você vai parar de compartilhar a tela para que elas não apareçam.
>
> Seu nome não aparece em nenhum registro. Você pode desistir a qualquer momento, antes ou durante o teste, sem precisar explicar. Depois do teste, você pode retirar as autorizações abaixo **por até 30 dias**, avisando o responsável. Passado esse prazo, as respostas ficam sem nada que ligue a você, e não há mais como separá-las.

### 4.2 Concordâncias

Obrigatórias para participar:

1. ( ) Tenho 18 anos ou mais.
2. ( ) Entendi como o teste funciona e participo por vontade própria.
3. ( ) Concordo em usar só dados inventados no sistema (animais, pessoas e valores), sem nenhuma foto com rosto.
4. ( ) Concordo em pausar o compartilhamento da tela nos momentos do cartão de pausas e em não mostrar nenhuma senha ao responsável.
5. ( ) Concordo que o sistema e os programas necessários (Git, Node.js, Docker Desktop e outros) sejam instalados no computador que vou usar, e tenho permissão para isso.

Opcionais (você pode recusar e ainda assim participar, e retirar até 30 dias depois do teste):

6. Autorizo **gravar a tela e o áudio** da chamada, depois da conversa inicial. O vídeo fica só com o responsável, fora da internet, serve só para ele rever as anotações e é apagado quando o resultado do teste for registrado. ( ) Sim ( ) Não
7. Autorizo **usar as observações e as minhas respostas**, sem o meu nome, para melhorar o sistema e no relatório do projeto. ( ) Sim ( ) Não

### 4.3 Sobre você

1. Com que frequência você usa computador?
   ( ) Quase nunca ( ) Algumas vezes por semana ( ) Todo dia
2. Você já tinha usado o PowerShell, o Prompt de Comando ou outro terminal?
   ( ) Nunca ( ) Uma ou duas vezes ( ) Às vezes ( ) Com frequência
3. Você sabe programar?
   ( ) Não ( ) Um pouco ( ) Sim
4. Você já usou um gerenciador de senhas (do navegador ou outro)?
   ( ) Não ( ) Sim
5. Você já tem conta em algum destes serviços? ( ) Gmail ( ) GitHub ( ) Supabase ( ) Cloudflare ( ) Nenhum
6. Como você se sente em relação a instalar programas no computador?
   ( ) Inseguro ( ) Mais ou menos ( ) Tranquilo
7. Qual computador você vai usar? ( ) Windows 11 ( ) Windows 10 ( ) Outro ( ) Não sei

## 5. Regras para quem observa

1. **Não ajude.** Observe em silêncio, com o microfone fechado, e abra só quando precisar falar. O objetivo é ver onde o manual falha, e uma ajuda esconde exatamente isso.
2. **Peça que ele pense em voz alta:** o que está procurando, o que espera que aconteça, o que o deixou em dúvida. Se ele ficar em silêncio por muito tempo, pergunte só "o que você está pensando agora?". Anote as frases mais marcantes.
3. **Só ajude se** ele estiver parado há mais de 5 minutos sem saber o que fazer, se estiver prestes a fazer algo arriscado (colar uma senha no lugar errado, mandar uma senha por mensagem) ou se pedir para desistir daquela parte. Dê a menor ajuda possível e **anote exatamente qual foi**.
4. **Lembre a pausa.** Se ele chegar a um momento do cartão de pausas sem parar de compartilhar, diga só "pausa do cartão". Isso não conta como ajuda.
5. **Se um segredo aparecer na tela** (senha, token, chave, código de verificação ou de recuperação): avise na hora, sem ler o valor em voz alta. O participante troca o segredo no lugar onde ele nasceu (o manual 19 explica, em "As senhas: qual é qual") e o responsável **corta esse trecho da gravação** ou apaga o vídeo. Anote o momento na folha, sem o valor.
6. **Só dados fictícios** no sistema: animais, pessoas e valores inventados, e nenhuma foto com rosto.

## 6. Cartão de pausas (para o participante)

Envie este texto ao participante antes do teste. Ele o deixa aberto ao lado do manual durante a chamada.

> **Quando parar de compartilhar a tela**
>
> Em alguns momentos, aparecem na sua tela senhas, códigos e dados que só você pode ver. Mesmo que a chamada não seja gravada, ninguém além de você deve vê-los. Nesses momentos:
>
> 1. Diga "vou pausar" e **pare de compartilhar a tela** (no Meet, clique em **Parar apresentação**).
> 2. Faça o passo e guarde o que for preciso no gerenciador de senhas.
> 3. **Volte a compartilhar** (**Apresentar agora → Sua tela inteira**) e diga "voltei".
>
> | Momento | Parte do manual | Pause antes de | Volte depois de |
> |---|---|---|---|
> | 1. Criar o Gmail do sistema | 1.1, passo 1 | apontar o celular para o código QR do Google, ou digitar o seu telefone e o código que chega por SMS | entrar no Gmail novo |
> | 2. Verificação em duas etapas | 1.1, passo 2, e 1.2 (cada conta) | ligar a verificação | guardar os códigos de recuperação, se o site mostrar |
> | 3. Senha de app | 1.1, passos 4 a 6 | clicar em **Criar** | guardar as 16 letras e clicar em **Concluído** |
> | 4. Senha do banco | 2, passo 2 | clicar em **Generate a password** | clicar em **Copy** e guardar no gerenciador |
> | 5. Token de acesso | 4.2, passos 6 a 8 | clicar em **Create token** | colar o token na janela do instalador e clicar em **Continuar** |
> | 6. Gerenciador de senhas | a qualquer momento | abrir o gerenciador | fechar o gerenciador |
>
> Nos campos da janela do instalador, as senhas e o token aparecem como pontinhos: ali não é preciso pausar. Se você esquecer de pausar, não tem problema: avise, e o responsável explica como trocar o que apareceu.

## 7. Abertura da chamada (sem gravar)

**A gravação ainda não começou.** Com o pré-questionário em mãos, leia este texto:

> Obrigado por participar. Você vai instalar um sistema seguindo um manual, como faria uma pessoa de uma instituição que cuida de animais. **Quem está sendo testado é o manual, não você.** Se algo der errado ou ficar confuso, é exatamente isso que queremos descobrir.
>
> Siga o manual do começo da Parte 1 até o fim da Parte 5. Use só o que está escrito nele. Enquanto faz, fale em voz alta o que está pensando: o que procura, o que esperava ver, o que achou estranho.
>
> Eu vou ficar em silêncio, só observando e anotando. Se você travar por muito tempo, eu ajudo, mas tente sozinho primeiro.
>
> Suas senhas são só suas: guarde-as no gerenciador de senhas e não me mostre nenhuma. Nos momentos do cartão de pausas, pare de compartilhar a tela. Use só dados inventados no sistema.
>
> Você pode parar a qualquer momento. No fim, vou pedir que você responda um questionário curto.

Depois, confirme em voz alta as respostas do pré-questionário:

- [ ] As concordâncias obrigatórias (4.2, itens 1 a 5) continuam valendo. Se alguma mudou, o teste não acontece.
- [ ] Gravação (item 6): pergunte se ele mantém a resposta. **Só comece a gravar se ele autorizou no pré-questionário e confirmou agora.** Sem autorização, não grave; anote só na folha.
- [ ] Uso das observações (item 7): pergunte se ele mantém a resposta. **Sem autorização, a observação e os questionários servem só para corrigir o manual e o instalador; nada dele vai para o relatório.**
- [ ] Ele está com o cartão de pausas aberto, o Não incomodar ligado e as outras janelas fechadas.
- [ ] Ele compartilhou a **tela inteira**. Só então, se autorizado, **inicie a gravação** e anote a hora.

## 8. Folha de observação (responsável)

Participante: \_\_\_\_\_\_ (número, sem nome) Data: \_\_\_\_\_\_ Computador: Windows 11, versão \_\_\_\_\_\_

| Parte do manual | Início | Fim | Pausas | Ajudas (quais) | Erros e travadas (onde, por quê) | Frases marcantes |
|---|---|---|---|---|---|---|
| 1.1 Gmail e senha de app | | | | | | |
| 1.2 Contas nos serviços | | | | | | |
| 2 Projeto no Supabase | | | | | | |
| 3 Baixar o sistema (Git, `git clone`, login do GitHub) | | | | | | |
| 4.1–4.2 Instalador: programas, reinício, Docker | | | | | | |
| 4.2 Instalador: token, dados, etapas | | | | | | |
| 4.3 Fim e arquivo de dados | | | | | | |
| 5 Primeiro acesso (convite, configuração) | | | | | | |
| Opcional: backup (manual 20) | | | | | | |

Marque também:

- [ ] O computador pediu para reiniciar. Em qual momento? \_\_\_\_\_\_
- [ ] O Docker Desktop pediu algo na primeira vez (termos, WSL, conta, pesquisa)? O quê? \_\_\_\_\_\_
- [ ] O navegador pediu login no GitHub durante o `git clone`? Como foi? \_\_\_\_\_\_
- [ ] Apareceu alguma janela, pergunta ou aviso que o manual não menciona? Qual? \_\_\_\_\_\_
- [ ] A janela do instalador sumiu ou ficou atrás de outra em algum momento? Quando? \_\_\_\_\_\_
- [ ] Algum nome de botão ou campo no manual estava diferente da tela? Qual? \_\_\_\_\_\_
- [ ] Ele esqueceu alguma pausa do cartão? Qual? \_\_\_\_\_\_
- [ ] Algum segredo apareceu na tela compartilhada? Em qual momento (sem o valor)? Foi trocado e o trecho, cortado? \_\_\_\_\_\_

## 9. Pós-questionário (participante, depois da instalação)

**Pare a gravação antes.** O pós-questionário pode ser aplicado pelo Google Forms. Nesse caso, em **Configurações → Respostas**, deixe **desligado** "Coletar endereços de e-mail", não exija login e não crie campo de nome; use um campo "Número do participante", preenchido pelo responsável no link, para ligar as respostas ao pré-questionário; a pergunta da seção 9.4 é obrigatória. As perguntas abaixo são a referência: o Forms deve ter as mesmas, na mesma ordem.

Responda sozinho, sem o responsável olhando. Não existe resposta certa.

### 9.1 Cada parte

Para cada parte, marque de **1 (muito difícil)** a **7 (muito fácil)**:

| Parte | 1 | 2 | 3 | 4 | 5 | 6 | 7 |
|---|---|---|---|---|---|---|---|
| Criar o Gmail e a senha de app (1.1) | | | | | | | |
| Criar as contas nos serviços (1.2) | | | | | | | |
| Criar o projeto no Supabase (Parte 2) | | | | | | | |
| Baixar o sistema (Parte 3) | | | | | | | |
| Usar a janela do instalador (Parte 4) | | | | | | | |
| Criar e colar o token de acesso (Parte 4) | | | | | | | |
| Primeiro acesso ao sistema (Parte 5) | | | | | | | |
| Pausar o compartilhamento nos momentos do cartão | | | | | | | |

### 9.2 Sua opinião sobre o manual e o instalador

Marque de **1 (discordo totalmente)** a **5 (concordo totalmente)**. As frases alternam entre positivas e negativas de propósito; leia cada uma com calma.

| Frase | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|
| 1. Eu usaria este manual e este instalador de novo para instalar o sistema. | | | | | |
| 2. Achei o processo mais complicado do que precisava ser. | | | | | |
| 3. Achei o processo fácil de seguir. | | | | | |
| 4. Eu precisaria da ajuda de uma pessoa técnica para conseguir instalar. | | | | | |
| 5. As partes do processo se encaixam bem umas nas outras. | | | | | |
| 6. Achei o processo confuso ou inconsistente em vários pontos. | | | | | |
| 7. Imagino que a maioria das pessoas aprenderia a fazer isso rapidamente. | | | | | |
| 8. Achei o processo cansativo ou trabalhoso demais. | | | | | |
| 9. Eu me senti seguro durante a instalação. | | | | | |
| 10. Precisei aprender muita coisa antes de conseguir avançar. | | | | | |

### 9.3 Perguntas abertas

1. Qual foi o momento mais difícil ou confuso? Por quê?
2. Em algum momento você teve medo de errar ou de estragar algo? Quando?
3. Alguma palavra, botão ou instrução do manual você não entendeu?
4. O que você mudaria no manual ou no instalador?
5. Teve alguma parte que você achou boa ou mais fácil do que esperava?
6. Você conseguiria instalar de novo sozinho, sem ninguém acompanhando? ( ) Sim ( ) Talvez ( ) Não. Por quê?
7. Ser observado atrapalhou você? ( ) Não ( ) Um pouco ( ) Muito. Como?
8. Só se a chamada foi gravada: a gravação atrapalhou você? ( ) Não ( ) Um pouco ( ) Muito ( ) Não fui gravado. Como?
9. Qualquer outro comentário:

### 9.4 Autorização

Você autorizou no pré-questionário que as observações e as suas respostas fossem usadas, sem o seu nome, no relatório do projeto?

( ) Sim, e mantenho ( ) Sim, mas agora retiro ( ) Não autorizei

Só a primeira opção permite usar as respostas no relatório.

## 10. Depois do teste

**Limpeza** (o participante, ainda na chamada, pausando o compartilhamento nos passos com segredo):

- [ ] Apagar o token de acesso do Supabase usado na instalação (Parte 4.3 do manual).
- [ ] Se fez o backup: revogar a chave S3 (manual 20) e decidir o que fazer com o pacote.
- [ ] Responsável: retirar o acesso dele ao repositório no GitHub.
- [ ] O participante decide se apaga as contas e o projeto criados para o teste. Se mantiver, eles ficam só com dados fictícios.

**Gravação** (responsável):

- [ ] Guardar o vídeo só no computador do responsável, fora do repositório e de pastas sincronizadas (OneDrive, Google Drive), sem enviar a ninguém. Se o Meet gravar sozinho, o vídeo vai para o Google Drive do organizador: baixe-o e apague-o do Drive e da lixeira.
- [ ] Rever o vídeo para completar a folha de observação. Se algum segredo aparecer, confirmar que ele foi trocado e cortar o trecho.
- [ ] **Apagar o vídeo** quando o resultado do teste for registrado, até 30 dias depois do teste, ou antes, se o participante retirar a autorização. Nenhuma imagem do vídeo vai para o repositório ou para o relatório.

**Resultados** (responsável):

- [ ] Calcular a nota da seção 9.2 (escala SUS, de 0 a 100): nas frases ímpares, some (nota − 1); nas pares, some (5 − nota); multiplique o total por 2,5. Como as frases foram adaptadas, a nota é só uma medida interna: serve para comparar um participante com outro e uma versão do manual com a seguinte, sem dizer se o resultado é bom ou ruim.
- [ ] Só se o participante autorizou (seções 4.2, 7 e 9.4) e não retirou a autorização em 30 dias: registrar no relatório (docs/16, ou no relatório da etapa seguinte), sem nomes: o perfil (seção 4.3), o tempo de cada parte, as pausas, as ajudas, as notas, os pontos de travamento e as sugestões.
- [ ] Cada problema encontrado vira um item no [registro de continuidade](registro-continuidade.md) ou uma correção no manual e no instalador, com a referência ao teste.
- [ ] Guardar os questionários, as planilhas do Forms e a folha de observação fora do repositório. A lista que liga o número do participante ao nome fica separada deles e serve para combinar o teste e para atender uma retirada; **apague-a 30 dias depois do teste**, fim do prazo de retirada. Até lá, não registre no relatório nada que dependa da autorização dele; depois, as respostas ficam sem vínculo com o nome.
- [ ] **Se o participante não autorizou o uso** (item 7 do pré-questionário) **ou retirou a autorização** (na abertura, no item 9.4 ou nos 30 dias seguintes): tire da folha e das respostas só as correções do manual e do instalador, escritas sem nada que o identifique, e **apague** as respostas dele nos dois Forms, a folha de observação, a lista com o nome dele e o vídeo, se houver.

A seção 9.2 adapta a **System Usability Scale** (SUS, John Brooke, 1996), um questionário de usabilidade de uso livre, trocando "sistema" por "manual e instalador". A seção 9.1 segue a ideia da **Single Ease Question** (uma nota de 1 a 7 por tarefa). Por ser uma adaptação, as notas servem para comparar testes deste projeto entre si, não com estudos publicados.
