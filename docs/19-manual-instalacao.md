# 19 — Manual de instalação e atualização (para quem não é técnico)

**Versão:** 0.5, 19/12/2026 (B-41, B-53), corrigida com o que apareceu nos testes de instalação com participantes.  
**Para quem:** uma pessoa da instituição, sem formação técnica, que vai instalar e manter a própria instância do CampusPet.  
**Base:** o piloto de 11 e 12/12/2026 (docs/16, Parte 15) e o teste de instalação do zero de 14/12/2026, feitos só com dados fictícios. O guia técnico, para quem mantém o código, continua sendo o [08](08-guia-instalacao.md), e o roteiro completo do piloto é o [18](18-roteiro-piloto.md).

> **Situação.** Este manual descreve o caminho testado com dados fictícios. O sistema ainda **não foi liberado para uso com dados reais**. Antes disso, é preciso a validação do responsável pelo projeto, a análise de privacidade (LGPD) da instituição e a publicação do código com licença.

## Como usar este manual

A instalação tem quatro partes, nesta ordem:

1. **Contas** (Parte 1): um Gmail para o sistema e as contas nos serviços. Uns 30 minutos.
2. **Projeto no Supabase** (Parte 2): um formulário no site do Supabase. Uns 5 minutos.
3. **Baixar o sistema** (Parte 3): dois comandos. Uns 5 minutos.
4. **Instalar** (Parte 4): dois cliques no arquivo `Instalar.cmd`. Uma janela faz o resto e mostra o que fazer em cada momento. De 15 a 30 minutos.

Depois vêm o **primeiro acesso** (Parte 5) e a **atualização** (Parte 6). A Parte 7 explica como **desinstalar**. O backup e a restauração ficam no [manual 20](20-manual-backup.md).

- **Computador:** Windows 10 ou 11.
- **Serviços:** só os testados. Supabase (plano gratuito, região São Paulo) para o banco e as contas, Cloudflare Pages para o site e Gmail para os e-mails. Outros provedores podem funcionar, mas não foram testados. Nesse caso, peça ajuda a alguém técnico.
- **Telas em inglês:** os sites do Supabase e da Cloudflare são em inglês. O manual escreve os nomes dos botões como aparecem na tela. Se um nome estiver diferente, procure um parecido no mesmo lugar: esses sites mudam com frequência.

### As senhas: qual é qual

No teste de 14/12/2026, a maior confusão foi entre senhas. São várias, e **cada uma vai só no lugar dela**:

| Senha | O que é | Onde nasce | Onde você usa |
|---|---|---|---|
| Senha do Gmail do sistema | entra na caixa de e-mail do sistema | você cria, na Parte 1.1 | só para abrir o Gmail |
| **Senha de app** (16 letras) | deixa o sistema enviar e-mails pelo Gmail | Conta Google, na Parte 1.1 | só no campo **Senha de app** da janela do instalador |
| Senha do banco | protege o banco de dados | o Supabase gera, na Parte 2 | o instalador **não** pede. Guarde para o backup e a restauração |
| Senhas das contas Supabase e Cloudflare | entram nesses sites | você cria, na Parte 1.2 | quando o navegador pedir, durante a instalação |
| **Token de acesso** do Supabase (começa com `sbp_`) | deixa o instalador trabalhar na sua conta | você gera na página de tokens do Supabase, durante a instalação (Parte 4.2) | só no campo **Token de acesso** da janela. Apague-o no fim (Parte 4.3) |
| Sua senha no sistema | entra no CampusPet | você escolhe ao abrir o convite, na Parte 5 | todos os dias, para usar o sistema |
| Senha do pacote de backup | tranca o arquivo do backup | você escolhe, no backup ([manual 20](20-manual-backup.md)) | só para abrir um backup |

**Regras:**

1. **Guarde cada senha num gerenciador de senhas** (por exemplo, o do navegador). Nunca em arquivo de texto, e-mail, conversa ou captura de tela.
2. **A senha de app não é a senha do Gmail.** Ela tem 16 letras, é criada à parte e só serve para o sistema enviar e-mails.
3. **Se uma senha foi parar no lugar errado** (numa mensagem, numa captura, no campo errado), troque-a no lugar onde ela nasceu. A antiga deixa de valer.

O instalador lê sozinho as chaves técnicas do projeto (a chave publicável e a chave de servidor). Elas não aparecem na tela e não ficam gravadas no computador.

## Parte 1 — Contas

### 1.1 Gmail do sistema e senha de app

Crie uma conta Gmail **só para o sistema**. É ela que envia os convites e as recuperações de senha.

1. Crie a conta em gmail.com. Use um nome que a equipe reconheça, como o da instituição. O Google pode mostrar um **código QR** para confirmar que você é uma pessoa: aponte a câmera do celular para ele, siga os passos no celular e volte ao computador. Ele pode pedir também um número de telefone. Se não der certo, crie a conta pelo aplicativo do Gmail no celular e depois entre nela no computador.
2. Ligue a **verificação em duas etapas**: em myaccount.google.com, no menu, abra **Segurança e login** e clique em **Verificação em duas etapas**. Sem ela, o Google não deixa criar a senha de app.
3. Abra **myaccount.google.com/apppasswords**, entrando com a conta do sistema. O Google pode mostrar **Confirme que é você** e pedir a senha ou outra verificação, mesmo com a conta já aberta: é normal. Abre a página **Senhas de app**.
4. Em **Nome do app**, digite `CampusPet` e clique em **Criar**.
5. O Google mostra uma senha de 16 letras, em quatro grupos. **Ela aparece uma vez só.** Copie e guarde no gerenciador de senhas, com o nome "senha de app do CampusPet".
6. Clique em **Concluído**.

**Perdeu a senha de app?** Não dá para ver de novo. Na mesma página, apague a antiga (ícone de lixeira) e crie outra.

Atenção: o Gmail limita quantos e-mails a conta envia por dia. Para uma instituição pequena, basta. Se a instituição crescer, converse com alguém técnico sobre outro provedor.

### 1.2 Contas nos serviços

Crie as contas abaixo, com a verificação em duas etapas ligada nas duas. **Já tem conta em algum deles?** Pode usar a sua. Confira só o limite de projetos do Supabase, logo abaixo. Para baixar o sistema, não é preciso ter conta no GitHub.

- **Supabase** (supabase.com), no plano gratuito. É onde ficam o banco de dados e as contas da equipe. Logo depois do cadastro, o Supabase pede para criar uma organização, que agrupa os projetos (tela **Create a new organization**):
  - **Name**: o nome da instituição;
  - **Plan**: deixe **Free - $0/month**;
  - as perguntas de **Help improve Supabase** são opcionais;
  - clique em **Create organization**. O Supabase já abre a tela **Create a new project**: deixe essa aba aberta, crie a conta da Cloudflare em outra aba e volte a ela na Parte 2.

  O plano gratuito permite **2 projetos ativos por conta**, somando todas as organizações. Se a conta já tiver 2, o Supabase não deixa criar o projeto da Parte 2.
- **Cloudflare** (cloudflare.com), no plano gratuito. É onde fica o site.

## Parte 2 — Projeto no Supabase

1. **Se a tela Create a new project já estiver aberta**, vá para o passo 2. Se não, entre no Supabase. A primeira tela, **Your organizations**, lista as organizações: clique na sua. Na tela **Projects**, clique em **New project**. Abre a tela **Create a new project**.
2. Preencha:

   | Campo | O que colocar |
   |---|---|
   | **Organization** | a sua organização (a única da lista, se você acabou de criar a conta) |
   | **GitHub (optional)** | deixe como está, sem conectar |
   | **Project name** | `campuspet-` seguido da sigla da instituição, por exemplo `campuspet-abrigo` |
   | **Database password** | clique em **Generate a password** e depois em **Copy**. Guarde no gerenciador de senhas: é a **senha do banco** |
   | **Region** | **South America (São Paulo)**. O campo começa com um continente, como **Americas**, e não mostra as cidades. Clique em **Need a specific region?**, logo abaixo do campo. Abre a lista de todas as regiões: escolha **South America (São Paulo)** |

3. Em **Data access**, deixe as três opções assim:

   | Opção | Como deixar |
   |---|---|
   | **Enable Data API** | marcada |
   | **Grant API access to new tables automatically** | **desmarcada** (vem marcada: clique para tirar) |
   | **Enable RLS on new tables automatically** | marcada |

   _(imagens da tela de criação, com cada parte destacada, a incluir)_

4. Não mexa em **Advanced configuration**. Clique em **Create new project**.
5. Espere o projeto ficar pronto, uns 2 minutos, até o painel parar de mostrar que está iniciando.

No plano gratuito, o Supabase pode pausar o projeto depois de um tempo sem uso. Para reativar, entre no painel e clique em **Restore**. O instalador só mostra projetos ativos.

## Parte 3 — Baixar o sistema

O sistema precisa ficar numa pasta **fora do OneDrive**. Este manual usa `C:\CampusPet`.

1. Abra o **PowerShell**: menu Iniciar, digite `PowerShell` e tecle Enter.
2. Instale o Git, o programa que baixa e atualiza o sistema. Copie a linha, cole no PowerShell (botão direito do mouse dentro da janela) e tecle **Enter**:

   ```powershell
   winget install --id Git.Git --exact --source winget --accept-package-agreements
   ```

   Se o Windows pedir permissão, clique em **Sim**. Se o Git já estiver instalado, ele avisa e não muda nada.
3. **Feche o PowerShell e abra de novo**, para ele reconhecer o Git.
4. Baixe o sistema:

   ```powershell
   git clone https://github.com/Flavioaxf/CampusPet-next.git C:\CampusPet
   ```

   Não é preciso entrar no GitHub. No fim, o PowerShell volta a mostrar o cursor, sem mensagem de erro.
5. Feche o PowerShell. Você não vai precisar mais dele para instalar.

## Parte 4 — Instalar

### 4.1 Começar

1. Abra o **Explorador de Arquivos** e vá até `C:\CampusPet`.
2. Dê dois cliques em **Instalar.cmd**. Abre a janela do instalador, com o nome e o logotipo do sistema.
3. A primeira tela lista o que ter em mãos. Clique em **Começar**.

A janela mostra as nove etapas, a etapa atual e, embaixo, **o que fazer agora**. Em alguns momentos o navegador abre para você entrar nas contas, e uma janela preta pode abrir para instalar um programa: siga o que a janela do instalador pede. O link **Mostrar detalhes** mostra tudo o que está acontecendo, para quem quiser acompanhar.

_(imagens das telas do instalador a incluir)_

### 4.2 As etapas

**1. Programas do computador.** O instalador confere o Node.js, o Git e os programas do backup (Docker Desktop, rclone e 7-Zip) e instala o que faltar. Para cada um, abre uma janela preta: se ela perguntar se você aceita os termos, digite `Y` e tecle Enter. O Windows pode pedir permissão de administrador: clique em **Sim**. **Se nada aparecer, procure um ícone piscando na barra de tarefas**: o pedido pode estar escondido atrás de outra janela. O Docker Desktop é grande (cerca de 600 MB) e pode levar vários minutos. Se o computador já tiver um **Node.js antigo**, o instalador pergunta se pode atualizá-lo. Se você não usa o Node.js para outra coisa, clique em **Confirmar e continuar**. Se o instalador pedir para **reiniciar o computador**, reinicie e dê dois cliques em `Instalar.cmd` de novo: ele continua de onde parou.

**2. Bibliotecas do sistema.** O instalador baixa as partes do sistema. Leva alguns minutos e não pede nada.

**3. Entrar no Supabase e na Cloudflare.** Tudo pela janela do instalador e pelo navegador.

- **Supabase:** a janela mostra **Entrar no Supabase** e pede um **token de acesso**, uma espécie de senha temporária da sua conta:
  1. Clique em **Abrir a página de tokens**. O navegador abre a página **Access Tokens** do Supabase. Se pedir, entre na sua conta. Se o link não abrir, chegue pelos menus: entre em **supabase.com**, clique na sua foto, no canto superior direito, depois em **Account** e, no menu da esquerda, em **Access Tokens**.
  2. Clique em **Generate new token**. Abre o formulário **Generate token**.
  3. Em **Name**, escreva `CampusPet instalação`. Em **Expires in**, escolha **24 hours**.
  4. Em **Resource access**, deixe marcado **Project**. Logo abaixo, escolha a organização e depois o projeto criado na Parte 2.
  5. Em **Permissions**, troque **Preset - No access** por **Full access**. Clique em **Review access**.
  6. A etapa 2 mostra um resumo com o aviso **High risk**: é esperado, porque o instalador precisa mexer no projeto inteiro. Confira se o resumo mostra o seu projeto e **24 hours**, e clique em **Create token**.
  7. Copie o token, que começa com `sbp_`. Ele só aparece uma vez.
  8. Volte à janela do instalador, cole o token no campo **Token de acesso** e clique em **Continuar**.

  O token fica só na memória enquanto o instalador trabalha: não é gravado no computador. Ele vale só para esse projeto e expira sozinho em 24 horas, mas, até lá, dá acesso total ao projeto. Por isso a tela final lembra de apagá-lo (Parte 4.3).

  _(imagens da página de tokens a incluir)_

- **Cloudflare:** na primeira vez, o instalador baixa a ferramenta da Cloudflare, o que pode levar alguns minutos. Depois, o navegador abre na página da Cloudflare. Se não abrir, clique em **A página não abriu? Clique aqui**, no pé da janela do instalador. Entre na sua conta e clique em **Allow**. A página deve pedir **só três permissões**: conta, usuário e Pages. Se pedir dezenas, clique em **Deny** e peça ajuda. Depois de clicar em **Allow**, volte à janela do instalador: ela continua sozinha.

**4. Seus dados.** Abre um formulário. Os dados são conferidos antes de qualquer mudança:

| Campo | O que colocar | Onde encontrar |
|---|---|---|
| **Projeto do Supabase** | escolha na lista o projeto criado na Parte 2 | a lista mostra os projetos ativos da sua conta |
| **Nome do site** | o nome que vai virar o endereço, como `campuspet-abrigo` | você escolhe: letras minúsculas, números e hífen |
| **Gmail do sistema** | o endereço completo, terminado em `@gmail.com` | Parte 1.1 |
| **Senha de app** | as 16 letras | Parte 1.1. **Não é a senha do Gmail** |
| **Nome que aparece nos e-mails** | o nome que aparece como remetente, como o nome da instituição | você escolhe |
| **Nome completo** e **E-mail** do primeiro gestor | quem vai administrar o sistema. Pode ser você | o convite vai para esse e-mail |

Clique em **Continuar**. Se algum campo estiver errado, ele fica vermelho, com o motivo embaixo.

Se o projeto escolhido **já tiver o sistema instalado**, o instalador para sem mexer nele. Isso protege outra instalação que esteja na mesma conta. Escolha o projeto certo e clique em **Tentar de novo**.

**A confirmação.** Antes de mudar o banco, a janela mostra **Confirme o projeto**, com o nome do projeto. **Confira se é o projeto criado para o sistema.** Esta é a única confirmação: depois dela, o instalador vai até o fim sozinho.

**5 a 9. Banco, funções, site, login e gestor.** O instalador cria as tabelas, publica as funções e o site, configura o login e o e-mail e envia o convite para o primeiro gestor. Não pede nada. Nos detalhes podem aparecer avisos em amarelo da Cloudflare. São esperados e não indicam erro.

### 4.3 Fim: os dados para guardar

A tela **Instalação concluída** mostra:

- o **endereço do sistema**, que é o endereço do site. A Cloudflare pode acrescentar letras ao nome escolhido, se ele já existir: vale o endereço desta tela;
- o **projeto no Supabase**, com a ref (o código de 20 letras do projeto);
- o e-mail do **gestor**.

Cada dado tem um botão **Copiar**. Os mesmos dados, e os próximos passos, ficam no arquivo **`DADOS-DA-INSTALACAO.txt`**, dentro de `C:\CampusPet`. O link **Abrir o arquivo** abre esse arquivo. Ele não tem senhas, e o e-mail do gestor aparece só em parte (como `ma***@exemplo.org`), para o arquivo não guardar o endereço de uma pessoa: anote o e-mail completo no gerenciador de senhas, junto com a senha de gestor. Guarde uma cópia do arquivo junto com os seus documentos. O backup e o suporte usam esses dados.

**O instalador sai das contas sozinho.** Para instalar, você entrou no Supabase e na Cloudflare, e esse acesso fica guardado no computador. Enquanto ele estiver lá, quem usar este computador, ou um programa malicioso que rode nele, consegue ver e apagar os dados da instituição sem digitar senha nenhuma. Por isso, ao terminar, o instalador apaga esse acesso, e a tela final avisa nos **Próximos passos**. O sistema continua funcionando normalmente: isso não muda nada no site nem no banco. Na próxima atualização, o atualizador pede para você entrar de novo.

**Apague o token de acesso do Supabase.** Ele não fica no computador e expira em 24 horas, mas até lá continua valendo na sua conta. Os **Próximos passos** lembram disso:

1. Abra **supabase.com/dashboard/account/tokens**, ou chegue pelos menus, como na Parte 4.2.
2. Na linha **CampusPet instalação**, clique nos três pontos (**⋮**), no fim da linha, depois em **Delete token**, e confirme.

_(imagem a incluir)_

Se a tela disser que **não foi possível sair das contas**, saia à mão. Abra o PowerShell e rode, um por vez:

```powershell
cd C:\CampusPet
```

```powershell
npx.cmd supabase logout
```

```powershell
npx.cmd wrangler@4.173.1 logout
```

### 4.4 Se a instalação parar

A janela mostra **A instalação parou** e o motivo, em português.

- **Tentar de novo:** o que já foi feito fica salvo. O instalador confere cada etapa e continua de onde parou. Se o problema estava num dado do formulário, ele mostra o formulário de novo.
- **Copiar detalhes:** copia o registro da instalação, para enviar a quem ajuda você. O registro não tem senhas nem chaves.
- **Fechar:** fecha a janela na hora e sai das contas neste computador. Para continuar depois, dê dois cliques em `Instalar.cmd` de novo: ele pede para entrar nas contas outra vez e continua de onde parou.

### 4.5 O que o instalador configura

Para quem for conferir. Antes, cada item era um passo manual no painel do Supabase ou um comando:

- tabelas e regras de acesso do banco, e o fechamento da porta aberta pelo RLS automático;
- só o esquema `public` exposto e o Realtime desligado;
- cadastro público desligado (só a gestão convida pessoas) e confirmação de e-mail ligada;
- acesso que expira em 15 minutos e o hook que impede a entrada de quem foi desativado;
- senhas com no mínimo 10 caracteres, com letras e números;
- endereços do login (o do site, e os de convite e de nova senha);
- envio de e-mails pelo Gmail do sistema. O limite de e-mails por hora fica no padrão do Supabase;
- as seis funções do servidor e as três variáveis delas;
- o site, com a chave publicável conferida antes de publicar;
- o convite do primeiro gestor.

No fim, o instalador apaga do computador o acesso às contas do Supabase e da Cloudflare.

## Parte 5 — Primeiro acesso

_(fotos das telas do sistema a incluir)_

### 5.1 Aceitar o convite

1. Abra o e-mail de convite, enviado para o e-mail do gestor. Ele vem do **Nome que aparece nos e-mails** escolhido na instalação e é escrito em inglês, que é o modelo padrão do Supabase. Se não estiver na caixa de entrada, confira o spam.
2. Clique no link do convite. Abre a página do sistema para criar a senha.
3. Crie a sua senha: no mínimo 10 caracteres, com letras e números. Digite a mesma senha em **Confirmar senha**.
4. Clique em **Salvar senha**. Você entra direto no painel.

Se você fechar a página sem criar a senha, abra o sistema de novo no mesmo navegador: ele volta para ela.

O link do convite vale uma vez só. Se ele disser que é inválido ou que expirou, e você ainda não criou a senha, peça a quem fez a instalação para reenviar o convite (veja **Problemas comuns**).

### 5.2 Configurar a instituição

No menu, abra **Configurações**. A tela tem duas abas: **Configurações gerais** e **Modelo e capa**. O que você muda só vale depois de salvar, e cada aba tem o seu botão.

Na aba **Configurações gerais**:

1. **Nome da instituição**, **Descrição** e as cores (**Cor principal** e **Cor secundária**). O sistema recusa cores claras, porque o texto branco dos botões ficaria ilegível: escolha um tom mais escuro.
2. **Fuso horário institucional**: escolha a linha com o seu estado. O Rio Grande do Norte, por exemplo, está em **Fortaleza**. O fuso define a data de hoje para o sistema.
3. **Contatos e doações**: **E-mail geral**, **Telefone geral**, **Endereço ou região de atuação**, **WhatsApp de adoção** e **Informações para doações**. Nos telefones, o Brasil já vem escolhido, com a bandeira: digite só o DDD e o número. Para um número de fora, troque o país na lista.
4. Clique em **Salvar configurações gerais**, no fim da tela.
5. **Logotipo**: em **Enviar novo logotipo**, escolha uma imagem JPEG ou PNG de até 5 MB. Ele é salvo na hora.

Na aba **Modelo e capa**, escolha a aparência do portal público.

As categorias do financeiro ficam em **Financeiro**, na aba **Categorias**.

O manual dentro do sistema (**Ajuda**, no fim do menu) explica cada tela, com imagens.

### 5.3 Testar antes de abrir ao público

O portal público começa **desligado**. Antes de ligar, confira:

1. **Convite:** em **Equipe**, convide uma segunda pessoa (pode ser outro e-mail seu) e confira se o convite chega.
2. **Recuperação de senha:** na tela de entrada, use **Esqueci minha senha** e confira se o e-mail chega. Confira o e-mail digitado e peça uma vez só: há um limite de pedidos por hora, e pedidos para um e-mail errado também contam.
3. **Animal de teste:** cadastre um animal, com uma foto, e veja se a foto abre.

Com tudo certo, em **Configurações**, na parte **Preferências e seções públicas**, marque **Portal público** e as seções que os visitantes vão ver. Depois clique em **Salvar configurações gerais**. Para ver o portal, clique em **Ver o portal**, ao lado da opção ou no topo da **Visão geral**. O endereço para divulgar aos visitantes é o do sistema, sem o `/app` e o que vier depois. Antes de ligar, arquive o animal de teste: abra o animal e, no fim da aba **Dados**, clique em **Arquivar registro**. O sistema não apaga animais, para preservar o histórico.

### 5.4 No celular

Abra o endereço do sistema no celular:

- **Android (Chrome):** menu do navegador (três pontinhos) → **Instalar aplicativo** ou **Adicionar à tela inicial**.
- **iPhone (Safari):** **Compartilhar** → **Adicionar à Tela de Início**.

**Fotos:** confira cada foto antes de enviar. Envie só fotos de animais, sem rostos de pessoas.

## Parte 6 — Atualizar para uma versão nova

Quando o responsável pelo projeto avisar que há uma versão nova:

1. **Faça um backup**: dê dois cliques em **Backup.cmd**, em `C:\CampusPet` ([manual 20](20-manual-backup.md)).
2. Avise a equipe: durante a atualização, algumas telas podem recusar envios.
3. Em `C:\CampusPet`, dê dois cliques em **Atualizar.cmd**.
4. Marque **Fiz o backup antes desta atualização** e clique em **Atualizar**.
5. Entre no Supabase com um token de acesso novo e na Cloudflare, como na instalação (Parte 4.2, etapa 3).

O atualizador confere o Node.js e o Git e instala de novo o que tiver sido desinstalado. Depois baixa a versão nova e atualiza o banco, as funções e o site, em seguida, sem pausa. Leva de 5 a 15 minutos. Se o banco mudar, ele mostra a confirmação do projeto, como na instalação.

No fim, o atualizador sai das contas sozinho, pelo mesmo motivo da instalação (Parte 4.3). Depois abra o sistema e recarregue a página. Se aparecer **Nova versão disponível**, toque em **Atualizar**, e peça à equipe que faça o mesmo.

## Parte 7 — Desinstalar

Serve para tirar do computador o que veio com o sistema, por exemplo quando outra pessoa passa a cuidar dele em outro computador. **O site e os dados continuam no ar.**

1. Se tiver backups na pasta do sistema, copie-os para outro lugar, junto com o arquivo `DADOS-DA-INSTALACAO.txt`.
2. Em `C:\CampusPet`, dê dois cliques em **Desinstalar.cmd**.
3. Escolha o que remover. Vem marcado só o que o instalador colocou no computador. O que já existia antes aparece desmarcado, e o que não tem registro também. **Desmarque o que você usa para outra coisa.** Remover o Docker Desktop apaga tudo o que foi criado nele, inclusive de outros projetos.
4. Clique em **Continuar**, confira a lista e clique em **Confirmar e continuar**. O Windows pode pedir permissão para cada programa.
5. No fim, clique em **Abrir a pasta**, volte um nível e apague a pasta do sistema, se não for mais usá-la. O desinstalador não apaga a pasta sozinho, porque ela pode ter backups.

**Para apagar também o site e os dados**, o que não pode ser desfeito, faça um backup antes e apague cada um no painel dele, conferindo o nome:

- **Supabase:** abra o projeto, depois **Project Settings**, **General** e, no fim da página, **Delete project**.
- **Cloudflare:** em **Workers & Pages**, abra o projeto do site, depois **Settings** e, no fim da página, **Delete project**.

## Problemas comuns

| O que aparece | Causa provável | O que fazer |
|---|---|---|
| O instalador diz que o projeto já tem o sistema | o projeto escolhido é de outra instalação | escolha o projeto criado na Parte 2 e clique em **Tentar de novo** |
| O instalador pede para reiniciar o computador | programas recém-instalados que o Windows ainda não reconhece | reinicie e dê dois cliques em `Instalar.cmd` de novo |
| O instalador diz que precisa do Node.js 26 | o computador tem outra versão do Node.js | aceite a atualização. Se não der certo, desinstale o Node.js em **Configurações → Aplicativos** do Windows e abra o `Instalar.cmd` de novo |
| A página da Cloudflare não abre | o navegador não respondeu ao instalador | clique em **A página não abriu? Clique aqui**, na janela do instalador. Se passar de 5 minutos, ele para: clique em **Tentar de novo** |
| O PowerShell diz que a execução de scripts está desabilitada | o comando foi digitado como `npx` | use `npx.cmd` no lugar de `npx`. Não mude a configuração do Windows |
| "Muitas solicitações" ao recuperar a senha | limite de pedidos por hora, que conta também os feitos para um e-mail errado | espere até uma hora, confira o e-mail e peça uma vez só |
| O projeto não aparece na lista do instalador | projeto pausado, ou ainda iniciando | no painel do Supabase, clique em **Restore**, ou espere ficar pronto |
| Convite ou "Esqueci minha senha" não chegam | e-mail no spam, ou senha de app errada | confira o spam. Se não estiver lá, crie outra senha de app (Parte 1.1) e rode o `Instalar.cmd` de novo, com os mesmos dados e a senha nova |
| Link do convite diz "inválido, expirou ou já foi usado" | o link já foi usado, ou um convite novo invalidou o anterior | se já criou a senha, entre normalmente; senão, use **Esqueci minha senha** na tela de entrada |
| Projeto pausado no Supabase | plano gratuito sem uso | entre no painel e clique em **Restore** |
| Uma senha ou chave foi parar num comando, mensagem ou captura | — | troque-a no lugar onde ela nasceu |

## Lista de imagens

As imagens ficam em `docs/assets/manual-instalacao/`. As de número 01 a 49 mostravam os passos manuais no painel do Supabase que o instalador passou a fazer (Parte 4.5). Elas não são mais usadas e ficam no repositório até a decisão de removê-las. As de número 50 a 53 são do [manual 20](20-manual-backup.md).

A incluir, a partir do teste de instalação do zero: a criação do projeto no Supabase (Parte 2), as telas do instalador (Parte 4) e as telas do primeiro acesso (Parte 5).
