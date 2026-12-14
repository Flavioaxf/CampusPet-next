# 19 — Manual de instalação, atualização e backup (para quem não é técnico)

**Versão:** 0.3, 13/12/2026 (B-41)  
**Para quem:** uma pessoa da instituição, sem formação técnica, que vai instalar e manter a própria instância do CampusPet.  
**Base:** o piloto de 11 e 12/12/2026 (docs/16, Parte 15), feito só com dados fictícios. O guia técnico, para quem mantém o código, continua sendo o [08](08-guia-instalacao.md), e o roteiro completo do piloto é o [18](18-roteiro-piloto.md).

> **Situação.** Este manual descreve o caminho que foi testado no piloto, com dados fictícios. O sistema ainda **não foi liberado para uso com dados reais**. Antes disso, é preciso a validação do responsável pelo projeto, a análise de privacidade (LGPD) da instituição e a publicação do código com licença. Hoje o repositório é privado: para baixar o código, você precisa de acesso concedido pelo responsável.

## Como usar este manual

- **Siga a ordem.** Algumas configurações dependem do endereço do site, que só existe depois da Parte 5. Pular passos é a causa mais comum de erro.
- **Reserve tempo.** Separe pelo menos um dia para as Partes 1 a 8, sem pressa, conferindo cada resultado. No piloto, o backup e o teste de restauração levaram, juntos, cerca de 1 hora.
- **Computador:** Windows 11, com o **PowerShell** (o terminal que já vem no Windows). Os comandos foram conferidos nele.
- **Serviços:** só os do piloto. Supabase (plano gratuito, região São Paulo) para o banco e as contas, Cloudflare Pages para o site e Gmail para os e-mails. Outros provedores podem funcionar, mas não foram testados. Nesse caso, peça ajuda a alguém técnico.
- **Imagens:** as telas do Supabase foram fotografadas no projeto do piloto em 13/12/2026, com a ref, os e-mails, as chaves e o nome do projeto escondidos (o projeto aparece como `campuspet-exemplo`). Cada imagem mostra uma ação, com o lugar de clicar ou digitar destacado. Os painéis desses serviços mudam com frequência. Se uma tela ou o nome de um botão estiver diferente, procure um nome parecido no mesmo menu.

### Como ler os comandos

Os comandos aparecem em caixas assim:

```powershell
node -v
```

Para usar, copie a linha inteira, cole no PowerShell (clique com o botão direito dentro da janela) e tecle **Enter**. Um comando por vez, esperando o anterior terminar.

**Onde aparece algo entre `<` e `>`, troque tudo, inclusive os sinais `<` e `>`, pelo seu valor.** Por exemplo, se a ref do seu projeto é `abcdefghijklmnopqrst`, então `--project-ref <ref>` vira `--project-ref abcdefghijklmnopqrst`. No piloto, uma chave colada com `<`, `>` e um ponto no fim fez o site falhar.

### Segredos: o que é cada um e onde vai

Você vai lidar com vários códigos. Alguns são **segredos**: quem os tiver pode entrar no seu banco ou mandar e-mails em seu nome. Outros são **públicos**: fazem parte do site e qualquer visitante pode vê-los.

| Nome | Tipo | Onde nasce | Onde você usa |
|---|---|---|---|
| Senha do banco | segredo | você cria na Parte 2 | só quando o terminal pedir, ao ligar o computador ao projeto (Parte 2) e no backup |
| Senha de app do Gmail (16 letras) | segredo | Conta Google (Parte 1) | só no campo de senha do SMTP do Supabase (Parte 6) |
| Chave de servidor (`sb_secret_…`) | segredo | painel do Supabase | só no terminal, quando ele pedir, para criar o primeiro gestor (Parte 7). Depois, apague |
| Chaves S3 | segredo | painel do Supabase | só no terminal, no backup (Parte 10). Depois, apague |
| Senha do pacote de backup | segredo | você cria | no 7-Zip (Parte 10) |
| Ref do projeto (20 letras) | pública | painel do Supabase | nos comandos |
| Endereço do projeto (`https://<ref>.supabase.co`) | pública | painel do Supabase | no site (Parte 5) |
| Chave publicável (`sb_publishable_…`) | pública | painel do Supabase | no site (Parte 5) |

**Três regras que evitam os erros do piloto:**

1. **Guarde cada segredo num gerenciador de senhas** (por exemplo, o do navegador). Nunca em arquivo de texto, e-mail, conversa ou captura de tela.
2. **A senha do banco não é a senha de app do Gmail.** No piloto, a senha do banco foi colocada no campo do SMTP por engano, e nenhum e-mail saiu (erro `535`). Cada uma vai só no lugar indicado na tabela.
3. **Digite um segredo só quando o terminal pedir.** Nunca cole um segredo dentro de um comando: ele fica guardado no histórico do PowerShell. Os comandos deste manual que precisam de segredo **param e mostram uma pergunta**, como `Cole a chave secreta:`. Só então cole. Enquanto você cola, nada aparece na tela, e isso é normal.

**Se um segredo foi parar no lugar errado** (num comando, numa mensagem, numa captura): apague-o no painel de onde ele veio e crie outro. O antigo deixa de valer.

### Folha de anotações

Anote, fora do computador ou num documento seu (sem segredos):

- ref do projeto Supabase;
- endereço do site (Parte 5);
- e-mail da primeira pessoa gestora;
- data de cada backup e onde está o pacote.

## Parte 1 — Contas e programas

### 1.1 E-mail para o sistema

Crie uma conta Gmail **só para o sistema** (por exemplo, para enviar convites e recuperações de senha).

1. Na conta Google, ligue a **verificação em duas etapas** (Conta Google → Segurança).
2. Ainda em Segurança, procure **Senhas de app** e crie uma, com o nome "CampusPet". O Google mostra uma senha de 16 letras **uma única vez**. Guarde no gerenciador de senhas.

Atenção: o Gmail limita quantos e-mails a conta envia por dia. Para uma instituição pequena, basta. Se a instituição crescer, converse com alguém técnico sobre outro provedor.

### 1.2 Contas nos serviços

Crie as contas abaixo, com a verificação em duas etapas ligada em todas:

- **GitHub** (para baixar o código; o responsável pelo projeto precisa liberar o acesso ao repositório). Guarde os códigos de recuperação.
- **Supabase** (supabase.com), no plano gratuito.
- **Cloudflare** (cloudflare.com), no plano gratuito.

### 1.3 Programas no computador

Instale, aceitando as opções padrão:

- **Node.js**, versão LTS (nodejs.org);
- **Git** (git-scm.com);
- **Docker Desktop** (docker.com), necessário para o backup;
- **7-Zip** (7-zip.org) e **rclone** (rclone.org), também para o backup.

Depois, abra o PowerShell (menu Iniciar → digite "PowerShell") e confira:

```powershell
node -v
```

```powershell
git --version
```

Cada um deve mostrar um número de versão. Se aparecer "não é reconhecido", feche e abra o PowerShell de novo. Se continuar, reinstale o programa.

### 1.4 Baixar o código

Escolha uma pasta **fora do OneDrive**, por exemplo `C:\CampusPet`. No PowerShell:

```powershell
cd C:\
```

```powershell
git clone https://github.com/Flavioaxf/CampusPet-next.git CampusPet
```

O Git pode abrir o navegador para você entrar no GitHub. Depois:

```powershell
cd C:\CampusPet
```

```powershell
npm ci
```

O `npm ci` baixa as bibliotecas do sistema e leva alguns minutos. **A partir daqui, todos os comandos são rodados dentro de `C:\CampusPet`.** Se fechar o PowerShell, abra de novo e rode `cd C:\CampusPet` antes de continuar.

## Parte 2 — Banco de dados (Supabase)

### 2.1 Criar o projeto

No painel do Supabase, clique em **New project**:

- **Nome:** por exemplo, `campuspet-<sigla da instituição>`;
- **Database password:** clique em **Generate a password** e guarde no gerenciador de senhas. Essa é a **senha do banco**;
- **Region:** São Paulo (South America);
- **Plano:** Free;
- nas opções de segurança: **Data API ligada**, **exposição automática de novas tabelas desligada** e **RLS automático ligado** (ele exige um ajuste no passo 2.5).

No plano gratuito, o Supabase pode pausar o projeto depois de um tempo sem uso. Para reativar, basta entrar no painel e clicar em **Restore** (restaurar).

### 2.2 Ajustes de segurança no painel

Nas imagens, a parte que importa fica clara, com um contorno vermelho e uma etiqueta dizendo o que fazer; o resto da tela fica escurecido. O menu da esquerda, de ícones sem nome, é o mesmo em todas as telas: passe o mouse sobre um ícone para ver o nome dele.

**Cadastro público desligado** (só a gestão convida pessoas):

- No menu de ícones da esquerda, clique em **Authentication** (o ícone de cadeado).

  ![Imagem 1: ícone Authentication no menu da esquerda](assets/manual-instalacao/01.png)

- No menu ao lado, clique em **Sign In / Providers**.

  ![Imagem 2: item Sign In / Providers](assets/manual-instalacao/02.png)

- Em **User Signups**, deixe **Allow new users to sign up** desligado (a chave fica cinza). Deixe **Confirm email** ligado (verde).

  ![Imagem 3: chave Allow new users to sign up desligada](assets/manual-instalacao/03.png)

- Se mudou alguma chave, clique em **Save changes**, logo abaixo. Se o botão estiver apagado, não há nada a salvar.

  ![Imagem 4: botão Save changes do quadro User Signups](assets/manual-instalacao/04.png)

**Realtime desligado** (o sistema não usa):

- No menu de ícones, clique em **Realtime**.

  ![Imagem 5: ícone Realtime no menu da esquerda](assets/manual-instalacao/05.png)

- No menu ao lado, clique em **Settings**.

  ![Imagem 6: item Settings do Realtime](assets/manual-instalacao/06.png)

- Deixe **Enable Realtime service** desligado.

  ![Imagem 7: chave Enable Realtime service desligada](assets/manual-instalacao/07.png)

- Se mudou, clique em **Save changes**.

  ![Imagem 8: botão Save changes do Realtime](assets/manual-instalacao/08.png)

**Só o esquema `public` exposto:**

- No menu de ícones, clique em **Integrations**.

  ![Imagem 9: ícone Integrations no menu da esquerda](assets/manual-instalacao/09.png)

- No menu ao lado, em **Installed**, clique em **Data API**.

  ![Imagem 10: item Data API](assets/manual-instalacao/10.png)

- Clique na aba **Settings**.

  ![Imagem 11: aba Settings da Data API](assets/manual-instalacao/11.png)

- Em **Exposed schemas**, abra a lista e deixe marcado só `public`. Deve aparecer "1 of 3 schemas exposed". Se `graphql_public` estiver marcado, desmarque.

  ![Imagem 12: campo Exposed schemas](assets/manual-instalacao/12.png)

- Mais abaixo, deixe **Automatically expose new tables** desligado.

  ![Imagem 13: chave Automatically expose new tables desligada](assets/manual-instalacao/13.png)

- Se mudou algo, clique em **Save**, no fim do quadro. Se o botão estiver apagado, não há nada a salvar.

  ![Imagem 14: botão Save da Data API](assets/manual-instalacao/14.png)

### 2.3 Anotar a ref e as chaves públicas

- No menu de ícones, clique em **Project Settings** (a engrenagem, embaixo). Abre a tela **General**.

  ![Imagem 15: ícone Project Settings no menu da esquerda](assets/manual-instalacao/15.png)

- Em **Project ID**, clique em **Copy** e anote na folha: essa é a **ref**, um código de 20 letras minúsculas. O endereço do projeto é `https://<ref>.supabase.co`. Logo abaixo, confira a região: `sa-east-1`, South America (São Paulo).

  ![Imagem 16: campo Project ID, que é a ref](assets/manual-instalacao/16.png)

- No menu ao lado, clique em **API Keys**.

  ![Imagem 17: item API Keys](assets/manual-instalacao/17.png)

- Em **Publishable key**, fica a **chave publicável** (começa com `sb_publishable_`). Você vai usá-la na Parte 5. Ela não é segredo, mas copie sempre pelo botão de copiar, ao lado dela, sem acrescentar nada.

  ![Imagem 18: chave publicável](assets/manual-instalacao/18.png)

Mais abaixo, em **Secret keys**, ficam as chaves de servidor, que são segredo. Elas só são usadas na Parte 7.

### 2.4 Ligar o computador ao projeto e criar as tabelas

Abra o Docker Desktop e deixe-o aberto. Depois, no PowerShell, em `C:\CampusPet`:

```powershell
npx supabase login
```

O navegador abre para você autorizar. Depois:

```powershell
npx supabase link --project-ref <ref>
```

Quando o terminal pedir a senha, cole a **senha do banco** (nada aparece enquanto você cola) e tecle Enter.

Antes de criar as tabelas, faça uma simulação, que não muda nada:

```powershell
npx supabase db push --remote --dry-run
```

Confira na saída: `Target: project <nome do seu projeto>` e a lista **Would push these migrations** com os arquivos do sistema. Se o nome do projeto estiver errado, pare e peça ajuda.

**Use sempre `--remote`.** Sem ele, o comando atua num banco de testes do próprio computador, e não no seu projeto.

Agora, para valer:

```powershell
npx supabase db push --remote
```

Confirme com `y` quando perguntar. Para conferir:

```powershell
npx supabase migration list --remote
```

As duas colunas (`local` e `remote`) devem ter os mesmos números, em todas as linhas.

### 2.5 Fechar uma porta aberta pelo RLS automático

A opção de RLS automático cria uma função que qualquer visitante pode chamar. Ela precisa ser fechada. No painel, abra **SQL Editor**, cole e clique em **Run**:

```sql
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
```

Depois, para conferir, cole e rode:

```sql
select r.rolname as papel, count(*) as funcoes
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
cross join (values ('anon'), ('authenticated')) r(rolname)
where n.nspname = 'public'
  and has_function_privilege(r.rolname, p.oid, 'execute')
group by 1 order by 1;
```

O resultado esperado é `anon` com **4** e `authenticated` com **67** (versão de 13/12/2026; versões novas podem mudar o segundo número, nunca o primeiro). Se `anon` mostrar 5, o `revoke` não foi aplicado.

## Parte 3 — Login e segurança das contas

Faça esta parte **antes de criar qualquer conta**. Todos os itens ficam em **Authentication** (o ícone de cadeado no menu da esquerda, imagem 1).

**Hook do token** (sem ele, uma pessoa desativada continuaria entrando):

- No menu ao lado, clique em **Auth Hooks**.

  ![Imagem 20: item Auth Hooks](assets/manual-instalacao/20.png)

- Clique em **Add hook** e escolha **Customize Access Token (JWT) Claims hook**. Na janela que abre, escolha o tipo **Postgres**, o esquema `app_private` e a função `auth_access_token_hook`. Ligue e salve.

  ![Imagem 21: botão Add hook](assets/manual-instalacao/21.png)

- Pronto: o hook aparece na lista com a marca verde **ENABLED**, o tipo **Postgres function**, o esquema `app_private` e a função `auth_access_token_hook`.

  ![Imagem 22: hook ativo, como deve ficar](assets/manual-instalacao/22.png)

**Expiração do acesso em 15 minutos:**

- No menu ao lado, clique em **Sessions**. O quadro **User Sessions**, no alto, só funciona no plano pago: deixe como está.

  ![Imagem 23: item Sessions](assets/manual-instalacao/23.png)

- Desça até **Access Tokens**. Em **Access token expiry time**, digite **900** (segundos).

  ![Imagem 24: campo Access token expiry time](assets/manual-instalacao/24.png)

- Clique em **Save changes**, logo abaixo desse quadro.

  ![Imagem 25: botão Save changes do quadro Access Tokens](assets/manual-instalacao/25.png)

**Senhas fortes:**

- No menu ao lado, clique em **Sign In / Providers** (imagem 2). Desça até **Auth Providers** e clique em **Email**. Abre um painel à direita.

  ![Imagem 26: provedor Email na lista Auth Providers](assets/manual-instalacao/26.png)

- No painel, em **Minimum password length**, digite **10**.

  ![Imagem 27: campo Minimum password length](assets/manual-instalacao/27.png)

- Em **Password requirements**, escolha **Letters and digits**.

  ![Imagem 28: lista Password requirements](assets/manual-instalacao/28.png)

- Clique em **Save**, no pé do painel.

  ![Imagem 29: botão Save do painel Email](assets/manual-instalacao/29.png)

**Limite de e-mails:**

- No menu ao lado, clique em **Rate Limits**.

  ![Imagem 30: item Rate Limits](assets/manual-instalacao/30.png)

- Em **Rate limit for sending emails**, digite **20** (por hora). Os demais, deixe como estão.

  ![Imagem 31: campo Rate limit for sending emails](assets/manual-instalacao/31.png)

- Desça e clique em **Save changes**.

  ![Imagem 32: botão Save changes dos Rate Limits](assets/manual-instalacao/32.png)

Observação: os e-mails de convite e de recuperação saem em inglês, que é o modelo padrão do Supabase.

## Parte 4 — Funções do servidor

São seis pequenos programas que rodam no Supabase: fotos, comprovantes, equipe e o portal público. Publique um por vez. Primeiro, confira se o computador aponta para o projeto certo:

```powershell
npx supabase projects list
```

O seu projeto deve aparecer marcado como vinculado. Depois, as três funções da equipe:

```powershell
npx supabase functions deploy team-admin --use-api --remote=<ref>
```

```powershell
npx supabase functions deploy animal-photos --use-api --remote=<ref>
```

```powershell
npx supabase functions deploy financial-attachments --use-api --remote=<ref>
```

E as três do portal público, que recebem visitantes sem conta e por isso levam `--no-verify-jwt`. **Só estas três:**

```powershell
npx supabase functions deploy portal-interest --use-api --no-verify-jwt --remote=<ref>
```

```powershell
npx supabase functions deploy portal-photos --use-api --no-verify-jwt --remote=<ref>
```

```powershell
npx supabase functions deploy institution-brand --use-api --no-verify-jwt --remote=<ref>
```

Para conferir no painel:

- No menu de ícones, clique em **Edge Functions**.

  ![Imagem 33: ícone Edge Functions no menu da esquerda](assets/manual-instalacao/33.png)

- As seis funções devem aparecer na lista ("Viewing 6 functions in total").

  ![Imagem 34: lista das seis funções](assets/manual-instalacao/34.png)

A verificação de JWT fica **ligada** nas três primeiras e **desligada** só nas três do portal. A lista não mostra isso; para conferir, clique no nome de cada função e veja a configuração dela.

## Parte 5 — Site (Cloudflare Pages)

### 5.1 Ligar o computador à Cloudflare, com permissões mínimas

```powershell
npx wrangler@4.173.1 login --scopes account:read user:read pages:write
```

O navegador abre e pede **só** essas permissões. Se a tela pedir dezenas de permissões, cancele: o comando foi digitado sem a parte `--scopes`.

Crie o projeto do site, uma vez só (troque o nome se quiser; ele vira o endereço):

```powershell
npx wrangler@4.173.1 pages project create campuspet-<sigla> --production-branch main
```

O endereço do site será `https://campuspet-<sigla>.pages.dev`. Anote na folha.

### 5.2 Gerar o site

O site precisa de duas informações públicas: o endereço do projeto e a chave publicável. Troque `<ref>`:

```powershell
$env:VITE_SUPABASE_URL = "https://<ref>.supabase.co"
```

Para a chave, use o comando abaixo e cole a chave publicável **quando ele pedir**, copiada direto do painel:

```powershell
$env:VITE_SUPABASE_PUBLISHABLE_KEY = Read-Host "Cole a chave publicavel"
```

Gere o site:

```powershell
npm run build
```

Deve terminar com `built in`. Se aparecer um erro sobre a chave ou o endereço, confira o que foi colado e repita os três comandos.

### 5.3 Conferir antes de publicar

Este trecho procura a chave dentro do site gerado e testa se o Supabase a aceita. Copie as três linhas juntas:

```powershell
$achadas = @(Get-ChildItem dist -Recurse -File | Select-String -Pattern 'sb_publishable_[A-Za-z0-9_-]+' -AllMatches | ForEach-Object { $_.Matches } | ForEach-Object { $_.Value } | Sort-Object -Unique)
"Chaves no site: $($achadas.Count)"; "Igual a que voce colou: $(($achadas.Count -eq 1) -and ($achadas[0] -ceq $env:VITE_SUPABASE_PUBLISHABLE_KEY))"
"Resposta do Supabase: $((Invoke-WebRequest "$env:VITE_SUPABASE_URL/auth/v1/settings" -Headers @{ apikey = $achadas[0] } -UseBasicParsing).StatusCode)"
```

O esperado é: `Chaves no site: 1`, `Igual a que voce colou: True` e `Resposta do Supabase: 200`. Qualquer outro resultado: **não publique**. Copie a chave de novo do painel e volte ao 5.2.

### 5.4 Publicar

```powershell
npx wrangler@4.173.1 pages deploy dist --project-name campuspet-<sigla> --branch main
```

Ao terminar, aparece `Deployment complete`. Abra `https://campuspet-<sigla>.pages.dev` no navegador: deve aparecer a página do portal. Ela ainda vai dizer que o portal está desligado, o que é o esperado.

O comando cria uma pasta `.wrangler` dentro de `C:\CampusPet`. Ela pode ser apagada.

## Parte 6 — Ligar o banco ao endereço do site

Agora que o site existe, três configurações recebem o endereço dele. Use o endereço **exato**, com `https://` e sem barra no fim.

### 6.1 Variáveis das funções

```powershell
npx supabase secrets set APP_ALLOWED_ORIGINS=https://campuspet-<sigla>.pages.dev --remote=<ref>
```

```powershell
npx supabase secrets set TEAM_ADMIN_SITE_URL=https://campuspet-<sigla>.pages.dev --remote=<ref>
```

```powershell
npx supabase secrets set APP_TRUSTED_PROXY_HOPS=2 --remote=<ref>
```

O valor **2** é obrigatório no Supabase Cloud. No piloto, com 1, o limite de envios do formulário público não funcionava. Essas três variáveis não são segredos. Para conferir os nomes:

```powershell
npx supabase secrets list --remote=<ref>
```

### 6.2 Endereços do login

Em **Authentication** (ícone de cadeado, imagem 1):

- No menu ao lado, clique em **URL Configuration**.

  ![Imagem 35: item URL Configuration](assets/manual-instalacao/35.png)

- Em **Site URL**, digite o endereço do site: `https://campuspet-<sigla>.pages.dev`.

  ![Imagem 36: campo Site URL](assets/manual-instalacao/36.png)

- Clique em **Save changes**, logo abaixo.

  ![Imagem 37: botão Save changes da Site URL](assets/manual-instalacao/37.png)

- Em **Redirect URLs**, clique em **Add URL** e acrescente um endereço por vez: `https://campuspet-<sigla>.pages.dev/convite` e `https://campuspet-<sigla>.pages.dev/redefinir-senha`.

  ![Imagem 38: botão Add URL](assets/manual-instalacao/38.png)

- No fim, a lista deve ter só esses dois endereços. Se houver outro, apague.

  ![Imagem 39: os dois endereços de retorno](assets/manual-instalacao/39.png)

### 6.3 E-mail (SMTP)

Em **Authentication** (ícone de cadeado, imagem 1):

- No menu ao lado, em **Notifications**, clique em **Emails**.

  ![Imagem 40: item Emails](assets/manual-instalacao/40.png)

- Clique na aba **SMTP Settings**.

  ![Imagem 41: aba SMTP Settings](assets/manual-instalacao/41.png)

- Ligue **Enable custom SMTP**. Os campos abaixo aparecem.

  ![Imagem 42: chave Enable custom SMTP ligada](assets/manual-instalacao/42.png)

- Em **Sender email address**, digite o Gmail do sistema (1.1).

  ![Imagem 43: campo Sender email address](assets/manual-instalacao/43.png)

- Em **Sender name**, digite o nome que aparece para quem recebe, por exemplo o nome da instituição.

  ![Imagem 44: campo Sender name](assets/manual-instalacao/44.png)

- Em **Host**, digite `smtp.gmail.com`. Vai aparecer um aviso amarelo, **Check your SMTP provider**, lembrando que o Gmail é feito para e-mail pessoal. É esperado; no piloto, os e-mails chegaram normalmente.

  ![Imagem 45: campo Host](assets/manual-instalacao/45.png)

- Em **Port number**, digite `587`.

  ![Imagem 46: campo Port number](assets/manual-instalacao/46.png)

- Em **Username**, digite o Gmail do sistema de novo.

  ![Imagem 47: campo Username](assets/manual-instalacao/47.png)

- Em **Password**, cole a **senha de app** de 16 letras (1.1). **Não é a senha do banco.** Depois de salva, ela aparece só como pontinhos; para trocar, digite a nova por cima.

  ![Imagem 48: campo Password](assets/manual-instalacao/48.png)

- Clique em **Save changes**, no fim da página.

  ![Imagem 49: botão Save changes do SMTP](assets/manual-instalacao/49.png)

Sem esse passo, o Supabase envia só 2 e-mails por hora, e apenas para os membros da conta do Supabase, e não para a equipe da instituição.

## Parte 7 — Primeira pessoa gestora

O primeiro acesso é criado por um comando, com uma **chave de servidor temporária**.

1. No painel: **Project Settings → API Keys**, em **Secret keys**, clique em **New secret key**, com o nome `bootstrap`.

   ![Imagem 19: botão New secret key](assets/manual-instalacao/19.png)

   Copie o valor (começa com `sb_secret_`). **É um segredo.**
2. No PowerShell, em `C:\CampusPet`, rode **sem colar nada ainda**:

   ```powershell
   $s = Read-Host "Cole a chave secreta" -AsSecureString; $env:SUPABASE_SERVICE_ROLE_KEY = [System.Net.NetworkCredential]::new('', $s).Password; Remove-Variable s
   ```

   Espere aparecer `Cole a chave secreta:`. **Só então** cole a chave e tecle Enter. Nada aparece enquanto você cola.

   No piloto, a chave foi colada dentro do comando, no lugar do texto da pergunta, e foi para o histórico. Foi preciso apagá-la e criar outra.
3. Os outros dados, que não são segredos (troque os valores):

   ```powershell
   $env:SUPABASE_URL = "https://<ref>.supabase.co"
   ```

   ```powershell
   $env:SITE_URL = "https://campuspet-<sigla>.pages.dev"
   ```

4. Crie a pessoa gestora (troque o e-mail e o nome):

   ```powershell
   npm run admin:bootstrap -- --email <e-mail da gestora> --name "<Nome da gestora>"
   ```

   O resultado esperado tem `"status": "bootstrapped"`, e um convite chega no e-mail informado.
5. **Apague a chave**, no terminal e no painel:

   ```powershell
   Remove-Item Env:SUPABASE_SERVICE_ROLE_KEY
   ```

   No painel, em **API Keys**, apague a chave `bootstrap`.

**Se o convite não chegar:** confira a caixa de spam. Repetir o comando com o mesmo e-mail não envia outro convite. Para reenviar, acrescente `--reenviar-convite` (com a chave temporária no terminal de novo). O link anterior deixa de valer.

**Se aparecer erro 500:** quase sempre é o SMTP. Confira, na Parte 6.3, se a senha é a de app do Gmail.

## Parte 8 — Primeiro acesso e configuração

1. A pessoa gestora abre o convite, define a senha (mínimo 10 caracteres, com letras e números) e entra no painel.
2. Em **Configurações**, preenche a identidade da instituição, o fuso horário e as categorias. O manual dentro do sistema (**Ajuda**, no menu) explica cada tela.
3. O portal público começa **desligado**. Ligue as seções em **Configurações → Seções públicas** só depois de conferir que tudo funciona: convite, recuperação de senha e o cadastro de um animal de teste.
4. **No celular:** abra o endereço do site no Chrome (Android) e toque em **Instalar aplicativo** no menu do painel. No iPhone, no Safari: **Compartilhar → Adicionar à Tela de Início**.
5. **Fotos:** confira cada foto antes de enviar. Envie só fotos de animais, sem rostos de pessoas.

## Parte 9 — Atualizar para uma versão nova

Quando o responsável pelo projeto avisar que há uma versão nova, faça nesta ordem. **Faça um backup antes (Parte 10).**

1. Baixe a versão nova:

   ```powershell
   cd C:\CampusPet
   ```

   ```powershell
   git pull
   ```

   ```powershell
   npm ci
   ```

2. Banco: primeiro a simulação, depois para valer, como na Parte 2.4.

   ```powershell
   npx supabase db push --remote --dry-run
   ```

   Se a lista **Would push these migrations** vier vazia, a versão não muda o banco: siga para o passo 3. Se tiver arquivos, aplique:

   ```powershell
   npx supabase db push --remote
   ```

   Confira com `npx supabase migration list --remote`: as duas colunas devem ser iguais.
3. Funções: se o aviso da versão nova mencionar funções, publique as seis de novo, como na Parte 4. Publicar uma função que não mudou não causa problema.
4. Site: repita os passos 5.2, 5.3 e 5.4. Use a mesma chave publicável de antes.
5. Faça os passos 2 e 4 **em seguida**, sem pausa. Enquanto só um estiver feito, o site e o banco podem discordar, e algumas telas podem recusar envios.
6. Abra o site e recarregue a página. Se aparecer **Nova versão disponível**, toque em **Atualizar**.

## Parte 10 — Backup

O backup guarda o banco (contas, animais, financeiro, histórico) e os arquivos (fotos e comprovantes). Ele contém **todos os dados da instituição e segredos internos do sistema**. Trate o pacote como um documento sigiloso.

**Onde guardar:** numa pasta **fora do OneDrive e fora de `C:\CampusPet`**, por exemplo `C:\BackupCampusPet\<data>`. Se o sistema tiver **qualquer dado pessoal real**, grave direto numa unidade criptografada (por exemplo, BitLocker), e não numa pasta comum.

### 10.1 Pausa no uso

1. Avise a equipe e peça que ninguém use o sistema durante o backup.
2. Em **Configurações → Seções públicas**, desligue o portal. Anote quais seções estavam ligadas.
3. Abra o Docker Desktop. **Sem ele, o backup do banco falha.**

### 10.2 Banco

Crie a pasta e troque `<pasta>` pelo caminho completo dela, como `C:\BackupCampusPet\2026-12-20`:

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

Se o terminal pedir, cole a senha do banco. Registre também a lista de migrações:

```powershell
npx supabase migration list --remote > <pasta>\migracoes.txt
```

### 10.3 Arquivos (fotos e comprovantes)

1. No painel:

   - No menu de ícones, clique em **Storage**.

     ![Imagem 50: ícone Storage no menu da esquerda](assets/manual-instalacao/50.png)

   - No menu ao lado, em **Configuration**, clique em **S3**.

     ![Imagem 51: item S3](assets/manual-instalacao/51.png)

   - Confira se **S3 protocol connection** está ligado (verde). Se não estiver, ligue e clique em **Save**. Na mesma tela aparecem o **Endpoint** e a **Region** usados no passo 2.

     ![Imagem 52: chave S3 protocol connection ligada](assets/manual-instalacao/52.png)

   - Em **Access keys**, clique em **New access key**. Copie o **Access key ID** e o **Secret access key**. São segredos.

     ![Imagem 53: botão New access key](assets/manual-instalacao/53.png)

2. No PowerShell, os dados que não são segredo (troque `<ref>`):

   ```powershell
   $env:RCLONE_CONFIG_BACKUP_TYPE = 's3'; $env:RCLONE_CONFIG_BACKUP_PROVIDER = 'Other'; $env:RCLONE_CONFIG_BACKUP_REGION = 'sa-east-1'; $env:RCLONE_CONFIG_BACKUP_FORCE_PATH_STYLE = 'true'
   ```

   ```powershell
   $env:RCLONE_CONFIG_BACKUP_ENDPOINT = 'https://<ref>.storage.supabase.co/storage/v1/s3'
   ```

3. As duas chaves, **quando o terminal pedir** (um comando por vez):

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

   Repita trocando `animal-photos` por `financial-attachments` e por `institution-brand`. Guarde a saída na folha de anotações.

### 10.4 Fim da pausa

1. Religue as seções do portal que estavam ligadas e avise a equipe.
2. Apague as chaves S3: no terminal, feche o PowerShell; no painel, apague a access key criada no 10.3.

### 10.5 Fechar o pacote com senha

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

## Parte 11 — Restaurar um backup

A restauração foi ensaiada uma vez, no piloto, num ambiente separado; do início do backup ao fim da conferência da restauração, foram cerca de 1 hora (docs/16, P15.4). Ela exige comandos de banco de dados e ajustes de configuração que dependem de conhecimento técnico. **Faça com alguém técnico ao lado**, seguindo o guia técnico (08 §7.1) e o roteiro (18, fase 8).

O que você precisa ter em mãos:

- o pacote do backup e a senha dele;
- o arquivo `migracoes.txt` do backup;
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
| "Esqueci minha senha" ou convite não chega | SMTP com a senha errada, ou e-mail no spam | Parte 6.3: a senha é a de app do Gmail. Confira o spam |
| Erro `535` nos registros do Supabase | senha do banco colocada no SMTP | crie outra senha de app no Google e coloque no SMTP. Se a senha do banco foi exposta, troque-a em **Project Settings → Database** |
| Site abre, mas nada funciona ou o login falha | chave publicável errada no site | refaça 5.2 a 5.4, copiando a chave direto do painel |
| Envio pelo portal nunca é limitado, ou todo envio recebe "muitas tentativas" | `APP_TRUSTED_PROXY_HOPS` diferente de 2 | Parte 6.1 |
| Erro de CORS ou "origem não permitida" | endereço do site diferente nas variáveis | Parte 6.1, com o endereço exato |
| Link do convite diz "inválido, expirou ou já foi usado" | o link já foi usado, ou um convite novo invalidou o anterior | se já definiu a senha, entre normalmente; senão, use **Solicitar novo link** |
| Backup do banco falha logo no início | Docker Desktop fechado | abra o Docker e repita |
| Projeto pausado no Supabase | plano gratuito sem uso | entre no painel e clique em **Restore** |
| Segredo colado num comando, mensagem ou captura | — | apague no painel de origem e crie outro |

## Lista de imagens

As imagens ficam em `docs/assets/manual-instalacao/`, numeradas de 01 a 53 (a 19 fica na Parte 7; as demais seguem a ordem do texto). Foram feitas no projeto do piloto em 13/12/2026, sem alterar nenhuma configuração, com a ref, os e-mails, as chaves e o nome do projeto escondidos antes da captura. Cada uma mostra uma ação, com o lugar dela destacado.

| Imagens | Parte | Assunto |
|---|---|---|
| 01 a 04 | 2.2 | Cadastro público desligado |
| 05 a 08 | 2.2 | Realtime desligado |
| 09 a 14 | 2.2 | Data API: só `public` |
| 15 a 18 | 2.3 | Ref e chave publicável |
| 19 | 7 | Nova chave secreta |
| 20 a 22 | 3 | Hook do token |
| 23 a 25 | 3 | Expiração do acesso |
| 26 a 29 | 3 | Senhas fortes |
| 30 a 32 | 3 | Limite de e-mails |
| 33 e 34 | 4 | Funções publicadas |
| 35 a 39 | 6.2 | Endereços do login |
| 40 a 49 | 6.3 | SMTP |
| 50 a 53 | 10.3 | Chave S3 do backup |

Não há imagens das telas do Google, da criação do projeto no Supabase nem do Cloudflare: fotografá-las exigiria criar algo novo ou entrar em outras contas.
