# 20 — Manual de backup e restauração (para quem não é técnico)

**Versão:** 0.1, 14/12/2026 (B-41), separado do [manual 19](19-manual-instalacao.md), que cuida da instalação e da atualização.
**Para quem:** a pessoa da instituição que cuida da própria instância do CampusPet, sem formação técnica.
**Base:** o backup e o ensaio de restauração do piloto de 11 e 12/12/2026 (docs/16, Parte 15), feitos só com dados fictícios. O guia técnico é o [08](08-guia-instalacao.md), e o roteiro completo do piloto é o [18](18-roteiro-piloto.md).

> **Situação.** Este manual descreve o caminho testado com dados fictícios. O sistema ainda **não foi liberado para uso com dados reais**.

## Antes de começar

- **Quando fazer:** antes de cada atualização (manual 19, Parte 6) e com regularidade, por exemplo uma vez por semana. No piloto, o backup e o teste de restauração levaram, juntos, cerca de 1 hora.
- **O que precisa estar instalado:** Docker Desktop, rclone e 7-Zip. O instalador do sistema já instala os três (manual 19, Parte 4).
- **Onde estão os dados que os comandos pedem:** no arquivo `DADOS-DA-INSTALACAO.txt`, na pasta do sistema, criado pelo instalador.
- **Comandos:** copie a linha inteira, cole no PowerShell (botão direito do mouse dentro da janela) e tecle **Enter**. Um comando por vez, esperando o anterior terminar.

## Parte 1 — Fazer o backup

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

### 1.1 Pausa no uso

1. Avise a equipe e peça que ninguém use o sistema durante o backup.
2. Em **Configurações**, desligue o **Portal público**. Anote quais seções estavam ligadas.
3. Abra o Docker Desktop. **Sem ele, o backup do banco falha.**

### 1.2 Banco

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

Se o terminal pedir uma senha, cole a **senha do banco** (manual 19, Parte 2). Nada aparece enquanto você cola, e isso é normal. Registre também a lista de migrações:

```powershell
npx supabase migration list --remote=<ref> > <pasta>\migracoes.txt
```

### 1.3 Arquivos (fotos e comprovantes)

1. No painel do Supabase:

   - No menu de ícones, clique em **Storage**.

     ![Imagem 50: ícone Storage no menu da esquerda](assets/manual-instalacao/50.png)

   - No menu ao lado, em **Configuration**, clique em **S3**.

     ![Imagem 51: item S3](assets/manual-instalacao/51.png)

   - Confira se **S3 protocol connection** está ligado (verde). Se não estiver, ligue e clique em **Save**. Na mesma tela aparecem o **Endpoint** e a **Region** usados no passo 2.

     ![Imagem 52: chave S3 protocol connection ligada](assets/manual-instalacao/52.png)

   - Em **Access keys**, clique em **New access key**. Abre a janela **Create new access key**: em **Name**, escreva `backup` e a data de hoje, como `backup 2026-12-14`, e clique em **Create**. Copie o **Access key ID** e o **Secret access key**. São segredos.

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

### 1.4 Fim da pausa

1. Religue as seções do portal que estavam ligadas e avise a equipe.
2. Apague as chaves S3: no terminal, feche o PowerShell; no painel, apague a access key criada no 1.3.

### 1.5 Fechar o pacote com senha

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

## Parte 2 — Restaurar um backup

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
| Backup do banco falha logo no início | Docker Desktop fechado | abra o Docker e repita |
| O terminal pede uma senha no backup do banco | acesso ao banco | cole a **senha do banco**, guardada na criação do projeto (manual 19, Parte 2) |
| `rclone` ou o 7-Zip "não é reconhecido" | programa instalado há pouco | feche e abra o PowerShell. Se continuar, reinicie o computador |
| Uma chave S3 foi parar num comando, mensagem ou captura | — | apague a access key no painel do Supabase e crie outra |

## Lista de imagens

As imagens ficam em `docs/assets/manual-instalacao/`. Foram feitas no projeto do piloto em 13/12/2026, sem alterar nenhuma configuração, com a ref, os e-mails, as chaves e o nome do projeto escondidos antes da captura.

| Imagens | Parte | Assunto |
|---|---|---|
| 50 a 53 | 1.3 | Chave S3 do backup |
