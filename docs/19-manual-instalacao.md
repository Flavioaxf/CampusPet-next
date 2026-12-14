# 19 — Manual de instalação, atualização e backup (para quem não é técnico)

**Versão:** 0.4, 14/12/2026 (B-41), em revisão: ajustada a cada teste de instalação do zero.  
**Para quem:** uma pessoa da instituição, sem formação técnica, que vai instalar e manter a própria instância do CampusPet.  
**Base:** o piloto de 11 e 12/12/2026 (docs/16, Parte 15) e o teste de instalação do zero de 14/12/2026, feitos só com dados fictícios. O guia técnico, para quem mantém o código, continua sendo o [08](08-guia-instalacao.md), e o roteiro completo do piloto é o [18](18-roteiro-piloto.md).

> **Situação.** Este manual descreve o caminho testado com dados fictícios. O sistema ainda **não foi liberado para uso com dados reais**. Antes disso, é preciso a validação do responsável pelo projeto, a análise de privacidade (LGPD) da instituição e a publicação do código com licença. Hoje o repositório é privado: para baixar o código, você precisa de acesso concedido pelo responsável.

## Como usar este manual

A instalação tem quatro partes, nesta ordem:

1. **Contas** (Parte 1): um Gmail para o sistema e as contas nos serviços. Uns 30 minutos.
2. **Projeto no Supabase** (Parte 2): um formulário no site do Supabase. Uns 5 minutos.
3. **Baixar o sistema** (Parte 3): dois comandos. Uns 5 minutos.
4. **Instalar** (Parte 4): dois cliques no arquivo `Instalar.cmd`. Uma janela faz o resto e mostra o que fazer em cada momento. De 15 a 30 minutos.

Depois vêm o **primeiro acesso** (Parte 5), a **atualização** (Parte 6) e o **backup** (Parte 7).

- **Computador:** Windows 11. O instalador foi conferido nele.
- **Serviços:** só os testados. Supabase (plano gratuito, região São Paulo) para o banco e as contas, Cloudflare Pages para o site e Gmail para os e-mails. Outros provedores podem funcionar, mas não foram testados. Nesse caso, peça ajuda a alguém técnico.
- **Telas em inglês:** os sites do Supabase, da Cloudflare e do GitHub são em inglês. O manual escreve os nomes dos botões como aparecem na tela. Se um nome estiver diferente, procure um parecido no mesmo lugar: esses sites mudam com frequência.

### As senhas: qual é qual

No teste de 14/12/2026, a maior confusão foi entre senhas. São várias, e **cada uma vai só no lugar dela**:

| Senha | O que é | Onde nasce | Onde você usa |
|---|---|---|---|
| Senha do Gmail do sistema | entra na caixa de e-mail do sistema | você cria, na Parte 1.1 | só para abrir o Gmail |
| **Senha de app** (16 letras) | deixa o sistema enviar e-mails pelo Gmail | Conta Google, na Parte 1.1 | só no campo **Senha de app** da janela do instalador |
| Senha do banco | protege o banco de dados | o Supabase gera, na Parte 2 | o instalador **não** pede. Guarde para o backup e a restauração |
| Senhas das contas Supabase, Cloudflare e GitHub | entram nesses sites | você cria, na Parte 1.2 | quando o navegador pedir, durante a instalação |
| Sua senha no sistema | entra no CampusPet | você escolhe ao abrir o convite, na Parte 5 | todos os dias, para usar o sistema |
| Senha do pacote de backup | tranca o arquivo do backup | você escolhe, na Parte 7 | só para abrir um backup |

**Regras:**

1. **Guarde cada senha num gerenciador de senhas** (por exemplo, o do navegador). Nunca em arquivo de texto, e-mail, conversa ou captura de tela.
2. **A senha de app não é a senha do Gmail.** Ela tem 16 letras, é criada à parte e só serve para o sistema enviar e-mails.
3. **Se uma senha foi parar no lugar errado** (numa mensagem, numa captura, no campo errado), troque-a no lugar onde ela nasceu. A antiga deixa de valer.

O instalador lê sozinho as chaves técnicas do projeto (a chave publicável e a chave de servidor). Elas não aparecem na tela e não ficam gravadas no computador.

## Parte 1 — Contas

### 1.1 Gmail do sistema e senha de app

Crie uma conta Gmail **só para o sistema**. É ela que envia os convites e as recuperações de senha.

1. Crie a conta em gmail.com. Use um nome que a equipe reconheça, como o da instituição.
2. Ligue a **verificação em duas etapas**: na conta Google, abra **Segurança** e siga **Verificação em duas etapas**. Sem ela, o Google não deixa criar a senha de app.
3. Abra **myaccount.google.com/apppasswords**, entrando com a conta do sistema.
4. Em **Nome do app**, digite `CampusPet` e clique em **Criar**.
5. O Google mostra uma senha de 16 letras, em quatro grupos. **Ela aparece uma vez só.** Copie e guarde no gerenciador de senhas, com o nome "senha de app do CampusPet".
6. Clique em **Concluído**.

**Perdeu a senha de app?** Não dá para ver de novo. Na mesma página, apague a antiga (ícone de lixeira) e crie outra.

Atenção: o Gmail limita quantos e-mails a conta envia por dia. Para uma instituição pequena, basta. Se a instituição crescer, converse com alguém técnico sobre outro provedor.

### 1.2 Contas nos serviços

Crie as contas abaixo, com a verificação em duas etapas ligada em todas:

- **GitHub** (github.com), para baixar o sistema. O responsável pelo projeto precisa liberar o seu acesso ao repositório. Guarde os códigos de recuperação.
- **Supabase** (supabase.com), no plano gratuito. É onde ficam o banco de dados e as contas da equipe.
- **Cloudflare** (cloudflare.com), no plano gratuito. É onde fica o site.

## Parte 2 — Projeto no Supabase

1. Entre no Supabase e clique em **New project**.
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

   O navegador pode abrir para você entrar no GitHub. Entre e autorize. No fim, o PowerShell volta a mostrar o cursor, sem mensagem de erro.
5. Feche o PowerShell. Você não vai precisar mais dele para instalar.

## Parte 4 — Instalar

### 4.1 Começar

1. Abra o **Explorador de Arquivos** e vá até `C:\CampusPet`.
2. Dê dois cliques em **Instalar.cmd**. Abre a janela do instalador, com o nome e o logotipo do sistema.
3. A primeira tela lista o que ter em mãos. Clique em **Começar**.

A janela mostra as nove etapas, a etapa atual e, embaixo, **o que fazer agora**. Em alguns momentos o navegador ou uma janela preta abrem para você entrar nas contas: siga o que a janela do instalador pede. O link **Mostrar detalhes** mostra tudo o que está acontecendo, para quem quiser acompanhar.

_(imagens das telas do instalador a incluir)_

### 4.2 As etapas

**1. Programas do computador.** O instalador confere o Node.js, o Git e os programas do backup (Docker Desktop, rclone e 7-Zip) e instala o que faltar. Para cada um, abre uma janela preta: se ela perguntar se você aceita os termos, digite `Y` e tecle Enter. O Windows pode pedir permissão de administrador: clique em **Sim**. Se o instalador pedir para **reiniciar o computador**, reinicie e dê dois cliques em `Instalar.cmd` de novo: ele continua de onde parou.

**2. Bibliotecas do sistema.** O instalador baixa as partes do sistema. Leva alguns minutos e não pede nada.

**3. Entrar no Supabase e na Cloudflare.** Só acontece na primeira vez neste computador.

- **Supabase:** abre uma janela preta. Tecle **Enter** nela, e o navegador abre na página do Supabase. Entre na sua conta e autorize. Se o navegador mostrar um código, copie e cole na janela preta.
- **Cloudflare:** o navegador abre na página da Cloudflare. Entre na sua conta e clique em **Allow**. A página deve pedir **só três permissões**: conta, usuário e Pages. Se pedir dezenas, clique em **Deny** e peça ajuda.

**4. Seus dados.** Abre um formulário. Os dados são conferidos antes de qualquer mudança:

| Campo | O que colocar | Onde encontrar |
|---|---|---|
| **Projeto do Supabase** | escolha na lista o projeto criado na Parte 2 | a lista mostra os projetos ativos da sua conta |
| **Nome do site** | o nome que vai virar o endereço, como `campuspet-abrigo` | você escolhe: letras minúsculas, números e hífen |
| **Gmail do sistema** | o endereço completo, terminado em `@gmail.com` | Parte 1.1 |
| **Senha de app** | as 16 letras | Parte 1.1. **Não é a senha do Gmail** |
| **Nome nos e-mails** | o nome que aparece como remetente, como o nome da instituição | você escolhe |
| **Nome** e **E-mail** da primeira pessoa gestora | quem vai administrar o sistema. Pode ser você | o convite vai para esse e-mail |

Clique em **Continuar**. Se algum campo estiver errado, ele fica vermelho, com o motivo embaixo.

Se o projeto escolhido **já tiver o sistema instalado**, o instalador para sem mexer nele. Isso protege outra instalação que esteja na mesma conta. Escolha o projeto certo e clique em **Tentar de novo**.

**A confirmação.** Antes de mudar o banco, a janela mostra **Confirme o projeto**, com o nome do projeto. **Confira se é o projeto criado para o sistema.** Esta é a única confirmação: depois dela, o instalador vai até o fim sozinho.

**5 a 9. Banco, funções, site, login e gestora.** O instalador cria as tabelas, publica as funções e o site, configura o login e o e-mail e envia o convite para a primeira pessoa gestora. Não pede nada. Nos detalhes podem aparecer avisos em amarelo da Cloudflare. São esperados e não indicam erro.

### 4.3 Fim: os dados para guardar

A tela **Instalação concluída** mostra:

- o **endereço do sistema**, que é o endereço do site. A Cloudflare pode acrescentar letras ao nome escolhido, se ele já existir: vale o endereço desta tela;
- o **projeto no Supabase**, com a ref (o código de 20 letras do projeto);
- o e-mail da **pessoa gestora**.

Cada dado tem um botão **Copiar**. Os mesmos dados, e os próximos passos, ficam no arquivo **`DADOS-DA-INSTALACAO.txt`**, dentro de `C:\CampusPet`. O link **Abrir o arquivo** abre esse arquivo. Ele não tem senhas: guarde uma cópia junto com os seus documentos. O backup e o suporte usam esses dados.

**O instalador sai das contas sozinho.** Para instalar, você entrou no Supabase e na Cloudflare, e esse acesso fica guardado no computador. Enquanto ele estiver lá, quem usar este computador, ou um programa malicioso que rode nele, consegue ver e apagar os dados da instituição sem digitar senha nenhuma. Por isso, ao terminar, o instalador apaga esse acesso, e a tela final avisa nos **Próximos passos**. O sistema continua funcionando normalmente: isso não muda nada no site nem no banco. Na próxima atualização, o atualizador pede para você entrar de novo.

Se a tela disser que **não foi possível sair das contas**, saia à mão. Abra o PowerShell e rode, um por vez:

```powershell
cd C:\CampusPet
```

```powershell
npx supabase logout
```

```powershell
npx wrangler logout
```

### 4.4 Se a instalação parar

A janela mostra **A instalação parou** e o motivo, em português.

- **Tentar de novo:** o que já foi feito fica salvo. O instalador confere cada etapa e continua de onde parou. Se o problema estava num dado do formulário, ele mostra o formulário de novo.
- **Copiar detalhes:** copia o registro da instalação, para enviar a quem ajuda você. O registro não tem senhas nem chaves.
- **Fechar:** fecha o instalador e sai das contas neste computador. Para continuar depois, dê dois cliques em `Instalar.cmd` de novo: ele pede para entrar nas contas outra vez e continua de onde parou.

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
- o convite da primeira pessoa gestora.

No fim, o instalador apaga do computador o acesso às contas do Supabase e da Cloudflare.

## Parte 5 — Primeiro acesso

_(fotos das telas do sistema a incluir)_

### 5.1 Aceitar o convite

1. Abra o e-mail de convite, enviado para o e-mail da pessoa gestora. Ele vem do **Nome nos e-mails** escolhido na instalação e é escrito em inglês, que é o modelo padrão do Supabase. Se não estiver na caixa de entrada, confira o spam.
2. Clique no link do convite. Abre a página do sistema para criar a senha.
3. Crie a sua senha: no mínimo 10 caracteres, com letras e números. Digite a mesma senha em **Confirmar senha**.
4. Clique em **Salvar senha**. Você entra direto no painel.

O link do convite vale uma vez só. Se ele disser que é inválido ou que expirou, e você ainda não criou a senha, peça a quem fez a instalação para reenviar o convite (veja **Problemas comuns**).

### 5.2 Configurar a instituição

No menu, abra **Configurações**. A tela tem duas abas: **Configurações gerais** e **Modelo e capa**. O que você muda só vale depois de salvar, e cada aba tem o seu botão.

Na aba **Configurações gerais**:

1. **Nome da instituição**, **Descrição** e as cores (**Cor principal** e **Cor secundária**).
2. **Fuso horário institucional**: o fuso da cidade da instituição. Ele define a data de hoje para o sistema.
3. **Contatos e doações**: **E-mail geral**, **Telefone geral**, **Endereço ou região de atuação**, **WhatsApp de adoção** e **Informações para doações**.
4. Clique em **Salvar configurações gerais**, no fim da tela.
5. **Logotipo**: em **Enviar novo logotipo**, escolha uma imagem JPEG ou PNG de até 5 MB. Ele é salvo na hora.

Na aba **Modelo e capa**, escolha a aparência do portal público.

As categorias do financeiro ficam em **Financeiro**, na parte **Categorias**.

O manual dentro do sistema (**Ajuda**, no fim do menu) explica cada tela, com imagens.

### 5.3 Testar antes de abrir ao público

O portal público começa **desligado**. Antes de ligar, confira:

1. **Convite:** em **Equipe**, convide uma segunda pessoa (pode ser outro e-mail seu) e confira se o convite chega.
2. **Recuperação de senha:** na tela de entrada, use **Esqueci a senha** e confira se o e-mail chega.
3. **Animal de teste:** cadastre um animal, com uma foto, e veja se a foto abre.

Com tudo certo, em **Configurações**, na parte **Preferências e seções públicas**, marque **Portal público** e as seções que os visitantes vão ver. Depois clique em **Salvar configurações gerais**. Apague o animal de teste antes, ou arquive-o.

### 5.4 No celular

Abra o endereço do sistema no celular:

- **Android (Chrome):** menu do navegador (três pontinhos) → **Instalar aplicativo** ou **Adicionar à tela inicial**.
- **iPhone (Safari):** **Compartilhar** → **Adicionar à Tela de Início**.

**Fotos:** confira cada foto antes de enviar. Envie só fotos de animais, sem rostos de pessoas.

## Parte 6 — Atualizar para uma versão nova

Quando o responsável pelo projeto avisar que há uma versão nova:

1. **Faça um backup** (Parte 7).
2. Avise a equipe: durante a atualização, algumas telas podem recusar envios.
3. Em `C:\CampusPet`, dê dois cliques em **Atualizar.cmd**.
4. Marque **Fiz o backup antes desta atualização** e clique em **Atualizar**.

O atualizador baixa a versão nova e atualiza o banco, as funções e o site, em seguida, sem pausa. Leva de 5 a 15 minutos. Se o banco mudar, ele mostra a confirmação do projeto, como na instalação.

No fim, o atualizador sai das contas sozinho, pelo mesmo motivo da instalação (Parte 4.3). Depois abra o sistema e recarregue a página. Se aparecer **Nova versão disponível**, toque em **Atualizar**, e peça à equipe que faça o mesmo.

## Parte 7 — Backup

O backup guarda o banco (contas, animais, financeiro, histórico) e os arquivos (fotos e comprovantes). Ele contém **todos os dados da instituição e segredos internos do sistema**. Trate o pacote como um documento sigiloso.

O backup ainda é feito por comandos. Eles usam dois valores:

- **`<ref>`**: a ref do projeto, o código de 20 letras. Está no arquivo `DADOS-DA-INSTALACAO.txt`, na linha **Projeto no Supabase**;
- **`<pasta>`**: o caminho completo da pasta do backup, como `C:\BackupCampusPet\2026-12-20`.

**Onde aparece algo entre `<` e `>`, troque tudo, inclusive os sinais `<` e `>`, pelo seu valor.** Por exemplo, com a ref `abcdefghijklmnopqrst`, `--remote=<ref>` vira `--remote=abcdefghijklmnopqrst`.

Os comandos são rodados no PowerShell, dentro da pasta do sistema. Abra o PowerShell e entre nela:

```powershell
cd C:\CampusPet
```

**Onde guardar:** numa pasta **fora do OneDrive e fora de `C:\CampusPet`**, por exemplo `C:\BackupCampusPet\<data>`. Se o sistema tiver **qualquer dado pessoal real**, grave direto numa unidade criptografada (por exemplo, BitLocker), e não numa pasta comum.

### 7.1 Pausa no uso

1. Avise a equipe e peça que ninguém use o sistema durante o backup.
2. Em **Configurações**, desligue o **Portal público**. Anote quais seções estavam ligadas.
3. Abra o Docker Desktop. **Sem ele, o backup do banco falha.**

### 7.2 Banco

Crie a pasta:

```powershell
New-Item -ItemType Directory -Force <pasta>
```

Os três arquivos do banco. Use **sempre o caminho completo** da pasta:

```powershell
npx supabase db dump --remote=<ref> --role-only -f <pasta>\roles.sql
```

```powershell
npx supabase db dump --remote=<ref> -f <pasta>\schema.sql
```

```powershell
npx supabase db dump --remote=<ref> --data-only --use-copy -f <pasta>\data.sql
```

Se o terminal pedir uma senha, cole a **senha do banco** (Parte 2). Nada aparece enquanto você cola, e isso é normal. Registre também a lista de migrações:

```powershell
npx supabase migration list --remote=<ref> > <pasta>\migracoes.txt
```

### 7.3 Arquivos (fotos e comprovantes)

1. No painel do Supabase:

   - No menu de ícones, clique em **Storage**.

     ![Imagem 50: ícone Storage no menu da esquerda](assets/manual-instalacao/50.png)

   - No menu ao lado, em **Configuration**, clique em **S3**.

     ![Imagem 51: item S3](assets/manual-instalacao/51.png)

   - Confira se **S3 protocol connection** está ligado (verde). Se não estiver, ligue e clique em **Save**. Na mesma tela aparecem o **Endpoint** e a **Region** usados no passo 2.

     ![Imagem 52: chave S3 protocol connection ligada](assets/manual-instalacao/52.png)

   - Em **Access keys**, clique em **New access key**. Copie o **Access key ID** e o **Secret access key**. São segredos.

     ![Imagem 53: botão New access key](assets/manual-instalacao/53.png)

2. No PowerShell, os dados que não são segredo:

   ```powershell
   $env:RCLONE_CONFIG_BACKUP_TYPE = 's3'; $env:RCLONE_CONFIG_BACKUP_PROVIDER = 'Other'; $env:RCLONE_CONFIG_BACKUP_REGION = 'sa-east-1'; $env:RCLONE_CONFIG_BACKUP_FORCE_PATH_STYLE = 'true'
   ```

   ```powershell
   $env:RCLONE_CONFIG_BACKUP_ENDPOINT = 'https://<ref>.storage.supabase.co/storage/v1/s3'
   ```

3. As duas chaves, **quando o terminal pedir**, um comando por vez. Rode o comando **sem colar nada**, espere aparecer a pergunta e **só então** cole a chave e tecle Enter. Nunca cole uma chave dentro do comando: ela ficaria guardada no histórico do PowerShell.

   ```powershell
   $s = Read-Host "Cole o Access key ID" -AsSecureString; $env:RCLONE_CONFIG_BACKUP_ACCESS_KEY_ID = [System.Net.NetworkCredential]::new('', $s).Password; Remove-Variable s
   ```

   ```powershell
   $s = Read-Host "Cole o Secret access key" -AsSecureString; $env:RCLONE_CONFIG_BACKUP_SECRET_ACCESS_KEY = [System.Net.NetworkCredential]::new('', $s).Password; Remove-Variable s
   ```

4. Copie os três grupos de arquivos:

   ```powershell
   rclone copy backup:animal-photos <pasta>\storage\animal-photos
   ```

   ```powershell
   rclone copy backup:financial-attachments <pasta>\storage\financial-attachments
   ```

   ```powershell
   rclone copy backup:institution-brand <pasta>\storage\institution-brand
   ```

5. Confira: para cada grupo, o número de arquivos e o tamanho no Supabase e na cópia devem ser iguais.

   ```powershell
   rclone size backup:animal-photos; rclone size <pasta>\storage\animal-photos
   ```

   Repita trocando `animal-photos` por `financial-attachments` e por `institution-brand`. Anote o resultado.

### 7.4 Fim da pausa

1. Religue as seções do portal que estavam ligadas e avise a equipe.
2. Apague as chaves S3: no terminal, feche o PowerShell; no painel, apague a access key criada no 7.3.

### 7.5 Fechar o pacote com senha

Com o 7-Zip, crie o pacote com criptografia e nomes ocultos. O `-p` sem valor faz o 7-Zip **pedir** a senha (digite duas vezes):

```powershell
& "C:\Program Files\7-Zip\7z.exe" a -t7z -mhe=on -p <pasta>.7z <pasta>\*
```

Teste o pacote (o 7-Zip pede a senha de novo):

```powershell
& "C:\Program Files\7-Zip\7z.exe" t -p <pasta>.7z
```

O esperado é `Everything is Ok`. **Só depois disso**, apague a pasta aberta, que está sem senha:

```powershell
Remove-Item -Recurse -Force <pasta>
```

Guarde a senha do pacote no gerenciador de senhas e o pacote num lugar seguro, de preferência também fora do computador (por exemplo, um disco externo guardado com cuidado). Sem a senha, o pacote não abre.

**Se o backup for interrompido** antes do pacote testado, apague a pasta aberta no mesmo dia e faça um backup novo depois.

## Parte 8 — Restaurar um backup

A restauração foi ensaiada uma vez, no piloto, num ambiente separado; do início do backup ao fim da conferência da restauração, foram cerca de 1 hora (docs/16, P15.4). Ela exige comandos de banco de dados e ajustes de configuração que dependem de conhecimento técnico. **Faça com alguém técnico ao lado**, seguindo o guia técnico (08 §7.1) e o roteiro (18, fase 8).

O que você precisa ter em mãos:

- o pacote do backup e a senha dele;
- o arquivo `migracoes.txt` do backup;
- o arquivo `DADOS-DA-INSTALACAO.txt`;
- a versão do código da data do backup (o responsável pelo projeto informa qual);
- o Docker Desktop aberto.

O que a pessoa técnica vai fazer, em resumo:

1. Abrir o pacote numa pasta protegida.
2. Preparar um banco vazio, separado do sistema em uso, para não apagar nada por engano.
3. Importar os três arquivos do banco, com dois ajustes manuais descobertos no piloto (permissões e modo de carga).
4. Recompor a lista de migrações igual à de `migracoes.txt`.
5. Enviar as fotos e comprovantes de volta, com as opções `--ignore-times --no-update-modtime` do rclone, sem as quais os arquivos não são enviados.
6. Conferir: contagens, fotos abrindo, comprovantes baixando para quem tem permissão e recusados para quem não tem.
7. Ao terminar, apagar o banco de teste e a pasta aberta.

**Nunca** use o comando `db reset` com `--remote`: ele apaga o banco do sistema em uso.

## Problemas comuns

| O que aparece | Causa provável | O que fazer |
|---|---|---|
| O instalador diz que o projeto já tem o sistema | o projeto escolhido é de outra instalação | escolha o projeto criado na Parte 2 e clique em **Tentar de novo** |
| O instalador pede para reiniciar o computador | programas recém-instalados que o Windows ainda não reconhece | reinicie e dê dois cliques em `Instalar.cmd` de novo |
| O projeto não aparece na lista do instalador | projeto pausado, ou ainda iniciando | no painel do Supabase, clique em **Restore**, ou espere ficar pronto |
| Convite ou "Esqueci a senha" não chegam | e-mail no spam, ou senha de app errada | confira o spam. Se não estiver lá, crie outra senha de app (Parte 1.1) e rode o `Instalar.cmd` de novo, com os mesmos dados e a senha nova |
| Link do convite diz "inválido, expirou ou já foi usado" | o link já foi usado, ou um convite novo invalidou o anterior | se já criou a senha, entre normalmente; senão, use **Esqueci a senha** na tela de entrada |
| Backup do banco falha logo no início | Docker Desktop fechado | abra o Docker e repita |
| Projeto pausado no Supabase | plano gratuito sem uso | entre no painel e clique em **Restore** |
| Uma senha ou chave foi parar num comando, mensagem ou captura | — | troque-a no lugar onde ela nasceu |

## Lista de imagens

As imagens ficam em `docs/assets/manual-instalacao/`. Foram feitas no projeto do piloto em 13/12/2026, sem alterar nenhuma configuração, com a ref, os e-mails, as chaves e o nome do projeto escondidos antes da captura.

| Imagens | Parte | Assunto |
|---|---|---|
| 50 a 53 | 7.3 | Chave S3 do backup |

As imagens 01 a 49 mostravam os passos manuais no painel do Supabase que o instalador passou a fazer (Parte 4.5). Elas não são mais usadas neste manual e ficam no repositório até a decisão de removê-las.

A incluir, a partir do teste de instalação do zero: a criação do projeto no Supabase (Parte 2), as telas do instalador (Parte 4) e as telas do primeiro acesso (Parte 5).
