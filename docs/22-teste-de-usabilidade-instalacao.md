# Teste de usabilidade da instalação

Versão 0.2 — 14/12/2026. Roteiro para uma pessoa de fora instalar o CampusPet do zero, no próprio computador, seguindo só o [manual de instalação (19)](19-manual-instalacao.md). O responsável acompanha a distância, por uma chamada no Google Meet com a tela do participante compartilhada e gravada. No fim, o participante responde um formulário.

O teste mede se o manual e o instalador bastam para quem não conhece o sistema, quanto tempo leva, onde a pessoa trava e o que ela achou. Ele também cobre o que ainda não foi testado (docs/16, P15.26): instalação dos programas do zero, o Docker na primeira vez, o login do GitHub no `git clone` e o token restrito ao projeto.

Como o texto se refere a qualquer participante, ele usa o masculino genérico.

## 1. Como funciona

1. **Antes:** o responsável confere os requisitos e as autorizações (seção 3) e envia ao participante o manual 19 e o **cartão de pausas** (seção 5).
2. **Abertura da chamada:** o responsável lê as instruções (seção 6) e pede as duas autorizações do participante: gravar a tela e usar as observações.
3. **Instalação:** o participante compartilha a tela e segue o manual sozinho, falando em voz alta o que pensa. O responsável observa em silêncio e preenche a folha de observação (seção 7). Nos momentos do cartão de pausas, o participante para de compartilhar a tela.
4. **Formulário:** o participante responde o formulário final (seção 8) sozinho.
5. **Encerramento:** limpeza das contas e dos acessos, cuidado com a gravação e registro dos resultados (seção 9).

## 2. Quem participa

- Uma pessoa maior de idade, de preferência **sem** experiência com programação. Se ele souber programar, anote isso: o resultado vale menos para medir a dificuldade.
- Ele participa por vontade própria, pode parar a qualquer momento e sabe que o teste avalia o manual, **não ele**.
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
- [ ] Envie ao participante, antes do dia, o manual 19 e o **cartão de pausas** (seção 5), e peça que ele leia o cartão antes da chamada.

**Material do responsável:**

- [ ] Um relógio ou cronômetro e a **folha de observação** (seção 7).
- [ ] O **formulário final** (seção 8), pronto para enviar no fim.
- [ ] Reserve de **2 a 3 horas**. O backup (manual 20) é opcional e leva mais uns 30 minutos.

## 4. Regras para quem observa

1. **Não ajude.** Observe em silêncio, com o microfone fechado, e abra só quando precisar falar. O objetivo é ver onde o manual falha, e uma ajuda esconde exatamente isso.
2. **Peça que ele pense em voz alta:** o que está procurando, o que espera que aconteça, o que o deixou em dúvida. Se ele ficar em silêncio por muito tempo, pergunte só "o que você está pensando agora?". Anote as frases mais marcantes.
3. **Só ajude se** ele estiver parado há mais de 5 minutos sem saber o que fazer, se estiver prestes a fazer algo arriscado (colar uma senha no lugar errado, mandar uma senha por mensagem) ou se pedir para desistir daquela parte. Dê a menor ajuda possível e **anote exatamente qual foi**.
4. **Lembre a pausa.** Se ele chegar a um momento do cartão de pausas sem parar de compartilhar, diga só "pausa do cartão". Isso não conta como ajuda.
5. **Se um segredo aparecer na tela** (senha, token, chave, código de verificação ou de recuperação): avise na hora, sem ler o valor em voz alta. O participante troca o segredo no lugar onde ele nasceu (o manual 19 explica, em "As senhas: qual é qual") e o responsável **corta esse trecho da gravação** ou apaga o vídeo. Anote o momento na folha, sem o valor.
6. **Só dados fictícios** no sistema: animais, pessoas e valores inventados, e nenhuma foto com rosto.

## 5. Cartão de pausas (para o participante)

Envie este texto ao participante antes do teste. Ele o deixa aberto ao lado do manual durante a chamada.

> **Quando parar de compartilhar a tela**
>
> A chamada está sendo gravada. Em alguns momentos, aparecem na sua tela senhas, códigos e dados que só você pode ver. Nesses momentos:
>
> 1. Diga "vou pausar" e **pare de compartilhar a tela** (no Meet, clique em **Parar apresentação**).
> 2. Faça o passo e guarde o que for preciso no gerenciador de senhas.
> 3. **Volte a compartilhar** (**Apresentar agora → Sua tela inteira**) e diga "voltei".
>
> | Momento | Parte do manual | Pause antes de | Volte depois de |
> |---|---|---|---|
> | 1. Criar o Gmail do sistema | 1.1, passo 1 | digitar o seu telefone e o código que chega por SMS | entrar no Gmail novo |
> | 2. Verificação em duas etapas | 1.1, passo 2, e 1.2 (cada conta) | ligar a verificação | guardar os códigos de recuperação, se o site mostrar |
> | 3. Senha de app | 1.1, passos 4 a 6 | clicar em **Criar** | guardar as 16 letras e clicar em **Concluído** |
> | 4. Senha do banco | 2, passo 2 | clicar em **Generate a password** | clicar em **Copy** e guardar no gerenciador |
> | 5. Token de acesso | 4.2, passos 6 a 8 | clicar em **Create token** | colar o token na janela do instalador e clicar em **Continuar** |
> | 6. Gerenciador de senhas | a qualquer momento | abrir o gerenciador | fechar o gerenciador |
>
> Nos campos da janela do instalador, as senhas e o token aparecem como pontinhos: ali não é preciso pausar. Se você esquecer de pausar, não tem problema: avise, e o responsável explica como trocar o que apareceu.

## 6. Abertura da chamada

Leia este texto antes de começar:

> Obrigado por participar. Você vai instalar um sistema seguindo um manual, como faria uma pessoa de uma instituição que cuida de animais. **Quem está sendo testado é o manual, não você.** Se algo der errado ou ficar confuso, é exatamente isso que queremos descobrir.
>
> Siga o manual do começo da Parte 1 até o fim da Parte 5. Use só o que está escrito nele. Enquanto faz, fale em voz alta o que está pensando: o que procura, o que esperava ver, o que achou estranho.
>
> Eu vou ficar em silêncio, só observando e anotando. Se você travar por muito tempo, eu ajudo, mas tente sozinho primeiro.
>
> Suas senhas são só suas: guarde-as no gerenciador de senhas e não me mostre nenhuma. Nos momentos do cartão de pausas, pare de compartilhar a tela. Use só dados inventados no sistema.
>
> Você pode parar a qualquer momento. No fim, vou pedir que você responda um formulário curto.
>
> Antes de começar, preciso de duas autorizações suas. Você pode recusar qualquer uma e ainda assim fazer o teste, ou retirá-las depois:
>
> 1. **Gravar a tela e o áudio** desta chamada. O vídeo fica só comigo, fora da internet, serve só para eu rever as anotações e é apagado quando o resultado do teste for registrado.
> 2. **Usar as anotações e as suas respostas**, sem o seu nome, para melhorar o sistema e no relatório do projeto.

Marque antes de começar e só então inicie a gravação:

- Gravação: ( ) autorizada ( ) não autorizada. **Sem autorização, não grave**; anote só na folha.
- Uso das observações: ( ) autorizado ( ) não autorizado. **Sem autorização, a observação e o formulário servem só para corrigir o manual e o instalador; nada dele vai para o relatório.**

## 7. Folha de observação (responsável)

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

## 8. Formulário final (participante)

O formulário pode ser aplicado pelo Google Forms. Nesse caso, em **Configurações → Respostas**, deixe **desligado** "Coletar endereços de e-mail", não exija login e não crie campo de nome; a pergunta da seção 8.5 é obrigatória. As perguntas abaixo são a referência: o Forms deve ter as mesmas, na mesma ordem.

Responda sozinho, sem o responsável olhando. Não existe resposta certa.

### 8.1 Sobre você

1. Com que frequência você usa computador?
   ( ) Quase nunca ( ) Algumas vezes por semana ( ) Todo dia
2. Você já tinha usado o PowerShell, o Prompt de Comando ou outro terminal?
   ( ) Nunca ( ) Uma ou duas vezes ( ) Às vezes ( ) Com frequência
3. Você sabe programar?
   ( ) Não ( ) Um pouco ( ) Sim

### 8.2 Cada parte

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

### 8.3 Sua opinião sobre o manual e o instalador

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

### 8.4 Perguntas abertas

1. Qual foi o momento mais difícil ou confuso? Por quê?
2. Em algum momento você teve medo de errar ou de estragar algo? Quando?
3. Alguma palavra, botão ou instrução do manual você não entendeu?
4. O que você mudaria no manual ou no instalador?
5. Teve alguma parte que você achou boa ou mais fácil do que esperava?
6. Você conseguiria instalar de novo sozinho, sem ninguém acompanhando? ( ) Sim ( ) Talvez ( ) Não. Por quê?
7. Ser observado e gravado atrapalhou você? ( ) Não ( ) Um pouco ( ) Muito. Como?
8. Qualquer outro comentário:

### 8.5 Autorização

( ) Confirmo a autorização que dei antes do teste: minhas respostas e as observações podem ser usadas, **sem meu nome**, para melhorar o sistema e no relatório do projeto. Se não marcar, nada delas vai para o relatório.

## 9. Depois do teste

**Limpeza** (o participante, ainda na chamada, pausando o compartilhamento nos passos com segredo):

- [ ] Apagar o token de acesso do Supabase usado na instalação (Parte 4.3 do manual).
- [ ] Se fez o backup: revogar a chave S3 (manual 20) e decidir o que fazer com o pacote.
- [ ] Responsável: retirar o acesso dele ao repositório no GitHub.
- [ ] O participante decide se apaga as contas e o projeto criados para o teste. Se mantiver, eles ficam só com dados fictícios.

**Gravação** (responsável):

- [ ] Guardar o vídeo só no computador do responsável, fora do repositório e de pastas sincronizadas (OneDrive, Google Drive), sem enviar a ninguém. Se o Meet gravar sozinho, o vídeo vai para o Google Drive do organizador: baixe-o e apague-o do Drive e da lixeira.
- [ ] Rever o vídeo para completar a folha de observação. Se algum segredo aparecer, confirmar que ele foi trocado e cortar o trecho.
- [ ] **Apagar o vídeo** quando o resultado do teste for registrado, ou antes, se o participante retirar a autorização. Nenhuma imagem do vídeo vai para o repositório ou para o relatório.

**Resultados** (responsável):

- [ ] Calcular a nota da seção 8.3 (escala SUS, de 0 a 100): nas frases ímpares, some (nota − 1); nas pares, some (5 − nota); multiplique o total por 2,5. Em geral, acima de 68 é considerado bom.
- [ ] Só se o participante autorizou (seções 6 e 8.5): registrar no relatório (docs/16, ou no relatório da etapa seguinte), sem nomes: o perfil (seção 8.1), o tempo de cada parte, as pausas, as ajudas, as notas, os pontos de travamento e as sugestões.
- [ ] Cada problema encontrado vira um item no [registro de continuidade](registro-continuidade.md) ou uma correção no manual e no instalador, com a referência ao teste.
- [ ] Guardar os formulários preenchidos e a planilha do Forms fora do repositório.

A seção 8.3 adapta a **System Usability Scale** (SUS, John Brooke, 1996), um questionário de usabilidade de uso livre, trocando "sistema" por "manual e instalador". A seção 8.2 segue a ideia da **Single Ease Question** (uma nota de 1 a 7 por tarefa). Por ser uma adaptação, as notas servem para comparar testes deste projeto entre si, não com estudos publicados.
