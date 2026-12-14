# Teste de usabilidade da instalação

Versão 0.1 — 14/12/2026. Roteiro para uma pessoa de fora instalar o CampusPet do zero, num computador limpo, seguindo só o [manual de instalação (19)](19-manual-instalacao.md), enquanto o responsável observa. No fim, ela preenche o formulário deste documento.

O teste mede se o manual e o instalador bastam para quem não conhece o sistema, quanto tempo leva, onde a pessoa trava e o que ela achou. Ele também cobre o que ainda não foi testado (docs/16, P15.26): instalação dos programas do zero, o Docker na primeira vez, o login do GitHub no `git clone` e o token restrito ao projeto.

## 1. Quem participa

- Uma pessoa maior de idade, de preferência **sem** experiência com programação. Se ela souber programar, anote isso: o resultado vale menos para medir a dificuldade.
- Ela participa por vontade própria, pode parar a qualquer momento e sabe que o teste avalia o manual, **não ela**.
- O nome dela não vai para o repositório nem para os relatórios. Use "Participante 1", "Participante 2".

## 2. Antes do teste (responsável)

**Computador:**

- [ ] Windows 11, com acesso de administrador. É o sistema em que o manual 19 e o instalador foram conferidos; no Windows 10, o resultado misturaria falhas de compatibilidade com dificuldades de uso.
- [ ] Sem Node.js, Git, Docker Desktop, rclone e 7-Zip (confira em **Configurações → Aplicativos**). Se algum estiver instalado, anote qual: aquela parte não será testada.
- [ ] Virtualização ligada: **Gerenciador de Tarefas → Desempenho → CPU → Virtualização: Habilitado**. Se estiver desabilitada, o Docker não funciona; anote, porque isso também é um resultado.
- [ ] Pelo menos 20 GB livres e internet estável.
- [ ] De preferência, um computador que não seja de uso diário de outras pessoas: o teste instala programas.

**Autorização (antes de marcar a data):**

- [ ] O teste é um ambiente remoto novo: o projeto Supabase, o site na Cloudflare e o acesso ao repositório criados para a participante. Pelas regras do projeto (CLAUDE.md; docs/08 §1, 07 §3), cada operação remota precisa de autorização explícita do responsável pelo projeto para aquela operação e aquele ambiente. Antes do teste, o responsável dá essa autorização **por escrito, no chat do projeto**, uma para cada item: (1) convidar a participante ao repositório com leitura; (2) a instalação no projeto e na conta dela, com dados só fictícios; (3) se for fazer, o backup nesse projeto. O consentimento da participante **não** substitui essa autorização, e ela não se estende a outro projeto ou a outra operação.
- [ ] O teste é feito pelas pessoas, no computador e nas contas da participante. Nenhuma ferramenta de IA opera esse ambiente.

**Contas:**

- [ ] A participante cria **as próprias contas** (Gmail do sistema, Supabase, Cloudflare e GitHub), seguindo a Parte 1. É o que uma instituição faria, e assim ninguém precisa emprestar senha. Com uma conta nova no Supabase, ela também tem a própria vaga de projeto gratuito.
- [ ] **GitHub:** enquanto o repositório for privado, a participante só consegue baixar o sistema se tiver acesso. Depois que ela criar a conta, convide-a como colaboradora **só com leitura** e retire o acesso no fim do teste. Anote esse passo: no repositório público, ele não existiria.
- [ ] Ela usa um gerenciador de senhas (pode ser o do navegador). Senhas **nunca** em papel, mensagem ou captura de tela.

**Material:**

- [ ] O manual 19 aberto na tela (ou impresso), e mais nada: sem este roteiro, sem ajuda da IA.
- [ ] Um relógio ou cronômetro e a **folha de observação** (seção 5), para o responsável.
- [ ] O **formulário final** (seção 6), para o fim.
- [ ] Reserve de **2 a 3 horas**. O backup (manual 20) é opcional e leva mais uns 30 minutos.

## 3. Regras para quem observa

1. **Não ajude.** Fique ao lado e observe. O objetivo é ver onde o manual falha, e uma ajuda esconde exatamente isso.
2. **Peça que ela pense em voz alta:** o que está procurando, o que espera que aconteça, o que a deixou em dúvida. Anote as frases mais marcantes.
3. **Só ajude se** ela estiver parada há mais de 5 minutos sem saber o que fazer, se estiver prestes a fazer algo arriscado (colar uma senha no lugar errado, mandar uma senha por mensagem) ou se pedir para desistir daquela parte. Dê a menor ajuda possível e **anote exatamente qual foi**.
4. **Não olhe nem anote senhas, tokens e chaves.** Se precisar de uma captura de tela, confira antes que nenhum desses valores aparece.
5. **Só dados fictícios** no sistema: animais, pessoas e valores inventados, e nenhuma foto com rosto.

## 4. Instruções para a participante

Leia ou entregue este texto antes de começar:

> Obrigado por participar. Você vai instalar um sistema seguindo um manual, como faria uma pessoa de uma instituição que cuida de animais. **Quem está sendo testado é o manual, não você.** Se algo der errado ou ficar confuso, é exatamente isso que queremos descobrir.
>
> Siga o manual do começo da Parte 1 até o fim da Parte 5. Use só o que está escrito nele. Enquanto faz, fale em voz alta o que está pensando: o que procura, o que esperava ver, o que achou estranho.
>
> Eu vou só observar e anotar. Se você travar por muito tempo, eu ajudo, mas tente sozinha primeiro.
>
> Suas senhas são só suas: guarde-as no gerenciador de senhas e não me mostre nenhuma. Use só dados inventados no sistema.
>
> Você pode parar a qualquer momento. No fim, vou pedir que você responda um formulário curto.
>
> Antes de começar, preciso da sua autorização para anotar o que acontecer e usar essas anotações e as suas respostas, **sem o seu nome**, para melhorar o sistema e no relatório do projeto. Você pode recusar e ainda assim fazer o teste, ou retirar a autorização depois.

Marque antes de começar: ( ) a participante autorizou ( ) não autorizou. **Sem autorização, a observação e o formulário servem só para corrigir o manual e o instalador; nada dela vai para o relatório.**

## 5. Folha de observação (responsável)

Participante: \_\_\_\_\_\_ (número, sem nome) Data: \_\_\_\_\_\_ Computador: Windows 11, versão \_\_\_\_\_\_

| Parte do manual | Início | Fim | Ajudas (quais) | Erros e travadas (onde, por quê) | Frases marcantes |
|---|---|---|---|---|---|
| 1.1 Gmail e senha de app | | | | | |
| 1.2 Contas nos serviços | | | | | |
| 2 Projeto no Supabase | | | | | |
| 3 Baixar o sistema (Git, `git clone`, login do GitHub) | | | | | |
| 4.1–4.2 Instalador: programas, reinício, Docker | | | | | |
| 4.2 Instalador: token, dados, etapas | | | | | |
| 4.3 Fim e arquivo de dados | | | | | |
| 5 Primeiro acesso (convite, configuração) | | | | | |
| Opcional: backup (manual 20) | | | | | |

Marque também:

- [ ] O computador pediu para reiniciar. Em qual momento? \_\_\_\_\_\_
- [ ] O Docker Desktop pediu algo na primeira vez (termos, WSL, conta, pesquisa)? O quê? \_\_\_\_\_\_
- [ ] O navegador pediu login no GitHub durante o `git clone`? Como foi? \_\_\_\_\_\_
- [ ] Apareceu alguma janela, pergunta ou aviso que o manual não menciona? Qual? \_\_\_\_\_\_
- [ ] A janela do instalador sumiu ou ficou atrás de outra em algum momento? Quando? \_\_\_\_\_\_
- [ ] Algum nome de botão ou campo no manual estava diferente da tela? Qual? \_\_\_\_\_\_

## 6. Formulário final (participante)

Responda sozinha, sem o responsável olhando. Não existe resposta certa.

### 6.1 Sobre você

1. Com que frequência você usa computador?
   ( ) Quase nunca ( ) Algumas vezes por semana ( ) Todo dia
2. Você já tinha usado o PowerShell, o Prompt de Comando ou outro terminal?
   ( ) Nunca ( ) Uma ou duas vezes ( ) Às vezes ( ) Com frequência
3. Você sabe programar?
   ( ) Não ( ) Um pouco ( ) Sim

### 6.2 Cada parte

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

### 6.3 Sua opinião sobre o manual e o instalador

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
| 9. Eu me senti segura durante a instalação. | | | | | |
| 10. Precisei aprender muita coisa antes de conseguir avançar. | | | | | |

### 6.4 Perguntas abertas

1. Qual foi o momento mais difícil ou confuso? Por quê?
2. Em algum momento você teve medo de errar ou de estragar algo? Quando?
3. Alguma palavra, botão ou instrução do manual você não entendeu?
4. O que você mudaria no manual ou no instalador?
5. Teve alguma parte que você achou boa ou mais fácil do que esperava?
6. Você conseguiria instalar de novo sozinha, sem ninguém do lado? ( ) Sim ( ) Talvez ( ) Não. Por quê?
7. Qualquer outro comentário:

### 6.5 Autorização

( ) Confirmo a autorização que dei antes do teste: minhas respostas e as observações podem ser usadas, **sem meu nome**, para melhorar o sistema e no relatório do projeto. Se não marcar, nada delas vai para o relatório.

## 7. Depois do teste

**Limpeza** (a participante, com o responsável ao lado, sem mostrar senhas):

- [ ] Apagar o token de acesso do Supabase usado na instalação (Parte 4.3 do manual).
- [ ] Se fez o backup: revogar a chave S3 (manual 20) e decidir o que fazer com o pacote.
- [ ] Responsável: retirar o acesso dela ao repositório no GitHub.
- [ ] A participante decide se apaga as contas e o projeto criados para o teste. Se mantiver, eles ficam só com dados fictícios.

**Resultados** (responsável):

- [ ] Calcular a nota da seção 6.3 (escala SUS, de 0 a 100): nas frases ímpares, some (nota − 1); nas pares, some (5 − nota); multiplique o total por 2,5. Em geral, acima de 68 é considerado bom.
- [ ] Só se a participante autorizou (seção 4 e 6.5): registrar no relatório (docs/16, ou no relatório da etapa seguinte), sem nomes: o perfil (seção 6.1), o tempo de cada parte, as ajudas, as notas, os pontos de travamento e as sugestões.
- [ ] Cada problema encontrado vira um item no [registro de continuidade](registro-continuidade.md) ou uma correção no manual e no instalador, com a referência ao teste.
- [ ] Guardar os formulários preenchidos fora do repositório, se tiverem qualquer dado pessoal.

A seção 6.3 adapta a **System Usability Scale** (SUS, John Brooke, 1996), um questionário de usabilidade de uso livre, trocando "sistema" por "manual e instalador". A seção 6.2 segue a ideia da **Single Ease Question** (uma nota de 1 a 7 por tarefa). Por ser uma adaptação, as notas servem para comparar testes deste projeto entre si, não com estudos publicados.
