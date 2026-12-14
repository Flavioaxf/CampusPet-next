<#
  Backup do sistema: banco, fotos e comprovantes num pacote com senha. Ver docs/20-manual-backup.md.

  Para quem faz o backup: dê dois cliques em Backup.cmd, na pasta do sistema.

  Faz, pela conta conectada, o que o manual fazia por comandos: a cópia do banco (papéis, estrutura
  e dados) e a lista de migrações, a cópia das fotos e comprovantes pelo protocolo S3, conferida
  arquivo por arquivo em número e tamanho, e o pacote 7z com senha e nomes ocultos, testado antes
  de apagar a pasta aberta. Só o banco precisa do Docker Desktop aberto.

  Dois cuidados que não dependem do script:
  - a chave S3 é criada pela pessoa no painel (o Supabase não a cria por comando) e precisa ser
    apagada no fim, porque dá acesso a todos os arquivos;
  - a senha do pacote vai para o 7-Zip como argumento: ele não a lê de forma confiável quando a
    entrada é redirecionada. Ela fica visível só para programas do mesmo usuário, enquanto o 7-Zip
    trabalha, e nunca é mostrada nos detalhes.

  Se parar no meio, a pasta aberta (sem senha) é apagada.

  -Destino: pasta onde os backups ficam (padrão C:\BackupCampusPet).
  -SemJanela: só para testes; o backup pede a janela.
#>
param([string]$Destino = 'C:\BackupCampusPet', [switch]$SemJanela)

. (Join-Path $PSScriptRoot 'comum.ps1')
. (Join-Path $PSScriptRoot 'janela.ps1')

$etapas = @(
  @{ Id = 'programas'; Nome = 'Programas do backup' },
  @{ Id = 'contas'; Nome = 'Entrar no Supabase' },
  @{ Id = 'banco'; Nome = 'Cópia do banco' },
  @{ Id = 'arquivos'; Nome = 'Cópia das fotos e comprovantes' },
  @{ Id = 'pacote'; Nome = 'Pacote com senha' }
)
$script:Buckets = @('animal-photos', 'financial-attachments', 'institution-brand')
$script:EtapaAtual = $null
$script:PastaAberta = $null
$script:ChavesS3 = $null

function Start-Etapa([string]$Id) {
  if ($script:EtapaAtual) { Set-Etapa $script:EtapaAtual 'ok' }
  $script:EtapaAtual = $Id
  Set-Etapa $Id 'andamento'
}

# Apaga a pasta aberta, sem senha, de um backup que não chegou ao pacote testado.
# Apaga a pasta aberta, sem senha. Tenta algumas vezes, porque um antivírus ou o Explorador de
# Arquivos podem segurar um arquivo por um instante. Devolve $false se ela continuar no disco: nesse
# caso o caminho fica guardado, e nenhum backup novo começa nem termina enquanto ela existir.
function Remove-PastaAberta {
  if (-not $script:PastaAberta) { return $true }
  for ($i = 1; $i -le 5 -and (Test-Path -LiteralPath $script:PastaAberta); $i++) {
    Remove-Item -LiteralPath $script:PastaAberta -Recurse -Force -ErrorAction SilentlyContinue
    if (Test-Path -LiteralPath $script:PastaAberta) { Wait-Tela 1000 | Out-Null }
  }
  if (Test-Path -LiteralPath $script:PastaAberta) {
    Show-Aviso "não consegui apagar a pasta aberta, sem senha: $($script:PastaAberta)" | Out-Null
    return $false
  }
  Write-Linha "Pasta aberta apagada: $($script:PastaAberta)" 'DarkGray' | Out-Null
  $script:PastaAberta = $null
  return $true
}

function Get-AvisoPastaPresa {
  return "A pasta aberta, sem senha, NÃO foi apagada: $($script:PastaAberta)"
}

function Get-Programa7z {
  $c = Get-Command '7z' -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($c) { return $c.Source }
  return "$env:ProgramFiles\7-Zip\7z.exe"
}

# O backup do banco roda o pg_dump dentro do Docker. Se o Docker Desktop estiver fechado, abre e espera.
function Start-Docker {
  if ((Invoke-Processo 'docker' @('info') -Silencioso).Codigo -eq 0) { Show-Ok 'Docker Desktop aberto.'; return }
  $docker = (Get-Command 'docker' -ErrorAction SilentlyContinue | Select-Object -First 1).Source
  $app = $null
  if ($docker) { $app = Join-Path (Split-Path (Split-Path (Split-Path $docker))) 'Docker Desktop.exe' }
  if (-not $app -or -not (Test-Path $app)) { $app = "$env:ProgramFiles\Docker\Docker\Docker Desktop.exe" }
  if (-not (Test-Path $app)) {
    if ($script:Instalados -contains 'docker') { Stop-Instalacao 'O Docker Desktop acabou de ser instalado e precisa que o computador reinicie. Depois, dê dois cliques no Backup.cmd de novo.' -Reiniciar }
    Stop-Instalacao 'Abra o Docker Desktop, espere ele terminar de iniciar e clique em Tentar de novo.'
  }
  Show-Instrucao 'Abrindo o Docker Desktop. Espere: ele leva até 2 minutos para iniciar. Se ele pedir para aceitar termos, aceite.'
  Start-Process $app
  $limite = (Get-Date).AddMinutes(3)
  while ((Get-Date) -lt $limite) {
    Wait-Tela 3000
    if ((Invoke-Processo 'docker' @('info') -Silencioso).Codigo -eq 0) {
      # A janela do Docker Desktop abre por cima; a do backup volta para a frente.
      if ($script:Tela) { Show-NaFrente }
      Show-Ok 'Docker Desktop aberto.'; return
    }
  }
  if ($script:Instalados -contains 'docker') {
    Stop-Instalacao 'O Docker Desktop acabou de ser instalado e precisa que o computador reinicie. Depois, abra o Docker Desktop uma vez, aceite os termos e dê dois cliques no Backup.cmd de novo.' -Reiniciar
  }
  Stop-Instalacao 'O Docker Desktop não terminou de iniciar. Espere ele mostrar que está pronto (Engine running) e clique em Tentar de novo.'
}

function Save-Banco([string]$Ref, [string]$Pasta) {
  Show-Instrucao 'Copiando o banco. Leva de 1 a 5 minutos, conforme o tamanho.'
  $partes = @(
    @{ Arquivo = 'roles.sql'; Extra = @('--role-only'); Nome = 'os papéis do banco' },
    @{ Arquivo = 'schema.sql'; Extra = @(); Nome = 'a estrutura do banco' },
    @{ Arquivo = 'data.sql'; Extra = @('--data-only', '--use-copy'); Nome = 'os dados' }
  )
  foreach ($p in $partes) {
    $arquivo = Join-Path $Pasta $p.Arquivo
    Write-Linha "> supabase db dump $($p.Extra -join ' ') -f $($p.Arquivo)" 'DarkGray'
    # A saída não é mostrada: pode trazer o endereço de conexão com a credencial temporária.
    $r = Invoke-Processo 'npx.cmd' (@('supabase', 'db', 'dump', "--remote=$Ref") + $p.Extra + @('-f', $arquivo, '--agent', 'no')) -Silencioso
    if ($r.Codigo -ne 0 -or -not (Test-Path $arquivo) -or (Get-Item $arquivo).Length -eq 0) {
      if ($r.Texto -match '(?i)docker') { Stop-Instalacao "Não foi possível copiar $($p.Nome): o Docker Desktop parou de responder. Abra o Docker Desktop e clique em Tentar de novo." }
      Stop-Instalacao "Não foi possível copiar $($p.Nome). Confira a internet e clique em Tentar de novo."
    }
    Show-Ok "$($p.Nome) copiados ($([Math]::Round((Get-Item $arquivo).Length / 1KB)) KB)."
  }
  # Os dados precisam trazer o sistema, as contas da equipe (auth.users) e os registros dos arquivos
  # (storage.objects): sem eles, a restauração perde os logins e o vínculo das fotos e comprovantes.
  # Conferido no dump da CLI 3.5 e no ensaio do piloto (docs/16, 8.1.2 e 8.2.6).
  $dados = Get-Content (Join-Path $Pasta 'data.sql') -Raw -Encoding UTF8
  foreach ($tabela in @('"app_private"\.', '"auth"\."users"', '"storage"\."objects"')) {
    if ($dados -notmatch ('(?m)^COPY ' + $tabela)) {
      Stop-Instalacao 'A cópia dos dados veio incompleta: faltam os dados do sistema, as contas da equipe ou os registros dos arquivos. Clique em Tentar de novo; se repetir, peça ajuda técnica.'
    }
  }
  $m = Get-Saida 'npx.cmd' @('supabase', 'migration', 'list', "--remote=$Ref", '--agent', 'no') -SoSaidaPadrao -Silencioso
  if ($m.Codigo -ne 0 -or $m.Texto -notmatch '\d{14}') { Stop-Instalacao 'Não foi possível ler a lista de migrações do banco. Clique em Tentar de novo.' }
  Set-Content (Join-Path $Pasta 'migracoes.txt') $m.Texto -Encoding UTF8
  Show-Ok 'lista de migrações registrada.'
}

# Variáveis do rclone para o S3 do projeto. As chaves vão só no ambiente do rclone.
function Get-AmbienteS3([string]$Ref, [string]$Regiao) {
  $endpoint = "https://$Ref.storage.supabase.co/storage/v1/s3"
  if ($env:INSTALADOR_TESTE_URL_SUPABASE) { $endpoint = (Get-UrlTeste) + '/storage/v1/s3' }
  return @{
    RCLONE_CONFIG_BACKUP_TYPE = 's3'; RCLONE_CONFIG_BACKUP_PROVIDER = 'Other'
    RCLONE_CONFIG_BACKUP_REGION = $Regiao; RCLONE_CONFIG_BACKUP_FORCE_PATH_STYLE = 'true'
    RCLONE_CONFIG_BACKUP_ENDPOINT = $endpoint
    RCLONE_CONFIG_BACKUP_ACCESS_KEY_ID = $script:ChavesS3.Id
    RCLONE_CONFIG_BACKUP_SECRET_ACCESS_KEY = $script:ChavesS3.Segredo
  }
}

function Get-TamanhoRclone([string]$Alvo, [hashtable]$Ambiente) {
  $r = Invoke-Processo 'rclone' @('size', '--json', $Alvo) -Ambiente $Ambiente -SoSaidaPadrao -Silencioso
  if ($r.Codigo -ne 0) { return $null }
  return (ConvertFrom-SaidaJson $r.Texto)
}

function Save-Arquivos([string]$Ref, [string]$Regiao, [string]$Pasta) {
  # Pede as chaves até o S3 aceitá-las.
  $erro = ''
  while ($true) {
    if (-not $script:ChavesS3) {
      Show-Instrucao 'Siga os passos da janela para criar a chave S3 e cole-a nela.'
      $script:ChavesS3 = Show-ChavesS3 $Ref $erro
      if (-not $script:ChavesS3) { Stop-Instalacao 'Você cancelou a cópia das fotos. O backup não foi concluído.' }
    }
    $ambiente = Get-AmbienteS3 $Ref $Regiao
    $r = Invoke-Processo 'rclone' @('lsd', 'backup:') -Ambiente $ambiente -Silencioso
    if ($r.Codigo -eq 0) { break }
    $script:ChavesS3 = $null
    $erro = 'Chaves recusadas. Copie de novo ou crie outra.'
  }
  Show-Ok 'chave S3 aceita.'
  $resumo = @()
  foreach ($b in $script:Buckets) {
    $local = Join-Path $Pasta "storage\$b"
    # O rclone não cria a pasta quando o bucket está vazio; sem ela, a conferência falharia.
    New-Item -ItemType Directory -Force $local | Out-Null
    Show-Instrucao "Copiando $b. Leva alguns minutos se houver muitas fotos."
    Write-Linha "> rclone copy backup:$b storage\$b" 'DarkGray'
    $r = Invoke-Processo 'rclone' @('copy', "backup:$b", $local) -Ambiente $ambiente -Silencioso
    if ($r.Codigo -ne 0) { Stop-Instalacao "Não foi possível copiar os arquivos de $b. Confira a internet e clique em Tentar de novo." }
    $origem = Get-TamanhoRclone "backup:$b" $ambiente
    $copia = Get-TamanhoRclone $local $ambiente
    if ($null -eq $origem -or $null -eq $copia) { Stop-Instalacao "Não foi possível conferir a cópia de $b. Clique em Tentar de novo." }
    if ([long]$origem.count -ne [long]$copia.count -or [long]$origem.bytes -ne [long]$copia.bytes) {
      Stop-Instalacao "A cópia de $b não ficou igual ao Supabase ($($origem.count) arquivos lá, $($copia.count) aqui). Clique em Tentar de novo."
    }
    Show-Ok "$b`: $($copia.count) arquivos, iguais ao Supabase."
    $resumo += "$($copia.count) em $b"
  }
  return ($resumo -join ', ')
}

function Save-Pacote([string]$Pasta) {
  $pacote = "$Pasta.7z"
  # O 7-Zip acrescentaria a um pacote existente; o nome da pasta já evita isso, e aqui se confere de novo.
  if (Test-Path -LiteralPath $pacote) { Stop-Instalacao "Já existe um pacote com o nome $(Split-Path $pacote -Leaf). Clique em Tentar de novo." }
  $senha = Show-SenhaPacote
  if (-not $senha) { Stop-Instalacao 'Você cancelou o pacote. A pasta aberta, sem senha, foi apagada; o backup não foi concluído.' }
  $z = Get-Programa7z
  # O pacote só fica no disco depois do teste com a senha. Qualquer outra saída (erro, teste que
  # falha, janela fechada no meio, que interrompe o 7-Zip) apaga o que tiver sido escrito, para não
  # sobrar um pacote pela metade com cara de backup.
  $testado = $false
  try {
    Show-Instrucao 'Fechando o pacote com senha.'
    Write-Linha '> 7z a -t7z -mhe=on (senha) pacote.7z' 'DarkGray'
    $r = Invoke-Processo $z @('a', '-t7z', '-mhe=on', "-p$senha", $pacote, (Join-Path $Pasta '*')) -Silencioso
    if ($r.Codigo -ne 0) { Stop-Instalacao 'O 7-Zip não conseguiu criar o pacote. Confira o espaço livre no disco e clique em Tentar de novo.' }
    Write-Linha '> 7z t (senha) pacote.7z' 'DarkGray'
    $r = Invoke-Processo $z @('t', "-p$senha", $pacote) -Silencioso
    if ($r.Codigo -ne 0 -or $r.Texto -notmatch 'Everything is Ok') { Stop-Instalacao 'O teste do pacote falhou. Clique em Tentar de novo.' }
    $testado = $true
  } finally {
    $senha = $null
    if (-not $testado) {
      foreach ($resto in @($pacote, "$pacote.tmp")) {
        Remove-Item -LiteralPath $resto -Force -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $resto) { Show-Aviso "não consegui apagar o pacote incompleto $resto. Apague-o à mão: ele não é um backup válido." | Out-Null }
      }
    }
  }
  Show-Ok 'pacote testado com a senha: Everything is Ok.'
  return $pacote
}

function Invoke-Backup {
  $script:EtapaAtual = $null
  Start-Etapa 'programas'
  Test-Pasta
  $estado = Read-Estado
  $ref = Get-EstadoValor $estado 'ref'
  if (-not (Test-Ref $ref)) {
    Stop-Instalacao 'Não achei os dados da instalação (arquivo .instalacao.json) nesta pasta. Abra o Backup.cmd na pasta onde o sistema foi instalado.'
  }
  # Normalmente o Instalar.cmd já instalou tudo; se algo foi desinstalado depois, instala agora.
  [void](Install-Programas @('node', 'docker', 'rclone', '7z'))
  Install-Bibliotecas
  if ($Destino -match 'OneDrive' -or $Destino.StartsWith($script:Raiz, [System.StringComparison]::OrdinalIgnoreCase)) {
    Stop-Instalacao "A pasta dos backups ($Destino) não pode ficar dentro do OneDrive nem dentro da pasta do sistema."
  }
  Start-Docker

  Start-Etapa 'contas'
  $projetos = Connect-Supabase
  $p = @($projetos | Where-Object { $_.Ref -eq $ref })
  if ($p.Count -eq 0) { Stop-Instalacao "A conta do Supabase conectada não tem o projeto $ref, desta instalação. Entre com a conta certa e tente de novo." }
  $nomeProjeto = $p[0].Nome
  $regiao = if ($p[0].Regiao) { $p[0].Regiao } else { 'sa-east-1' }

  Start-Etapa 'banco'
  if (-not (Remove-PastaAberta)) { Stop-Instalacao (Get-AvisoPastaPresa) }
  # Nome que nunca reaproveita um backup anterior: dois backups no mesmo minuto ganham _2, _3...
  # A pasta é criada sem -Force, e só ela, criada agora, pode ser apagada se o backup parar.
  $base = Join-Path $Destino ("$(Get-Date -Format 'yyyy-MM-dd_HHmm')_$ref")
  $pasta = $base; $n = 1
  while ((Test-Path -LiteralPath $pasta) -or (Test-Path -LiteralPath "$pasta.7z")) { $n++; $pasta = "${base}_$n" }
  New-Item -ItemType Directory $pasta -ErrorAction Stop | Out-Null
  $script:PastaAberta = $pasta
  Set-Content (Join-Path $pasta 'LEIA-ME.txt') -Encoding UTF8 -Value @(
    "Backup do $(Get-NomeSistema), feito em $(Get-Date -Format 'dd/MM/yyyy HH:mm').",
    "Projeto no Supabase: $nomeProjeto ($ref).",
    "Versão do sistema: $(Get-VersaoSistema).",
    'Para restaurar, siga o manual de backup (docs/20-manual-backup.md), Parte 2, com alguém técnico.'
  )
  Save-Banco $ref $pasta

  Start-Etapa 'arquivos'
  $resumo = Save-Arquivos $ref $regiao $pasta

  Start-Etapa 'pacote'
  $pacote = Save-Pacote $pasta
  if (-not (Remove-PastaAberta)) {
    Stop-Instalacao "O pacote ficou pronto ($(Split-Path $pacote -Leaf)), mas falta um passo. $(Get-AvisoPastaPresa)"
  }
  $bytes = (Get-Item $pacote).Length
  $tamanho = if ($bytes -lt 1MB) { '{0:N0} KB' -f [Math]::Max(1, [Math]::Ceiling($bytes / 1KB)) } else { '{0:N1} MB' -f ($bytes / 1MB) }
  Set-Etapa 'pacote' 'ok'
  $script:EtapaAtual = $null
  return @{ Pacote = $pacote; Tamanho = $tamanho; Projeto = "$nomeProjeto ($ref)"; Resumo = $resumo; Ref = $ref }
}

# --- Execução ------------------------------------------------------------------------

if ($SemJanela) { Write-Host 'O backup usa a janela. Dê dois cliques em Backup.cmd.'; exit 1 }
$nome = Get-NomeSistema
[void](Start-Tela 'Backup' $etapas)
$escolha = Show-Inicio "Backup do $nome" 'O backup copia o banco, as fotos e os comprovantes para um pacote com senha, nesta máquina. Leva de 10 a 30 minutos.' @(
  'a equipe avisada para não usar o sistema durante o backup;',
  'o Portal público desligado, em Configurações (anote as seções que estavam ligadas);',
  'a conta do Supabase usada na instalação;',
  "espaço livre em $Destino para o pacote."
) 'O navegador vai abrir para você criar um token e uma chave do Supabase. A janela mostra cada passo. O Docker Desktop abre sozinho, se estiver fechado.' 'Fazer o backup' 'Avisei a equipe e desliguei o Portal público'
if ($escolha -ne 'comecar') { exit 0 }
Show-Pagina 'progresso'

while ($true) {
  try {
    $script:Tela.Ocupado = $true
    $resultado = Invoke-Backup
    $script:Tela.Ocupado = $false
    break
  } catch {
    $ex = $_.Exception
    if ($ex.Data['campuspet']) { $mensagem = $ex.Message }
    else { $mensagem = "Erro inesperado: $($ex.Message) ($($_.InvocationInfo.ScriptName | Split-Path -Leaf):$($_.InvocationInfo.ScriptLineNumber))" }
    if ($script:EtapaAtual) { Set-Etapa $script:EtapaAtual 'erro' }
    $apagada = Remove-PastaAberta
    Write-Linha ''
    Write-Linha "PAROU: $mensagem" 'Red'
    $script:Tela.Ocupado = $false
    $temChave = [bool]$script:ChavesS3
    $script:ChavesS3 = $null
    if (-not $script:Tela.Form.Visible) { Exit-SemContas 1 -SoSupabase }
    if ($temChave) { $mensagem += ' Se você não for tentar de novo, apague a chave S3 criada agora (Storage, S3, Access keys, três pontos, Revoke key).' }
    if (-not $apagada -and $mensagem -notmatch 'NÃO foi apagada') { $mensagem += ' ' + (Get-AvisoPastaPresa) }
    if ($ex.Data['reiniciar']) { $escolha = Show-Erro $mensagem -Reiniciar }
    elseif ($apagada) { $escolha = Show-Erro $mensagem -Dica 'A pasta aberta, sem senha, foi apagada. Tentar de novo recomeça o backup numa pasta nova. Se o erro se repetir, clique em Copiar detalhes e envie para quem ajuda você.' }
    else { $escolha = Show-Erro $mensagem -Dica 'Essa pasta tem uma cópia dos dados sem proteção. Feche o que estiver usando-a (como o Explorador de Arquivos), clique nela, aperte Shift+Delete e confirme. Depois clique em Tentar de novo: o backup só recomeça quando ela não existir mais.' }
    if ($escolha -ne 'tentar') { Exit-SemContas 1 -SoSupabase }
    Reset-Etapas
    Show-Pagina 'progresso'
  }
}

$script:ChavesS3 = $null
$script:Tela.Ocupado = $true
try { $saiu = Disconnect-Contas -SoSupabase } catch { $saiu = $false }
$script:Tela.Ocupado = $false
Write-Linha ''
Write-Linha '=== Backup concluído ===' 'Green'
Write-Linha "Pacote: $($resultado.Pacote)"
Show-Fim 'Backup concluído' @(
  @{ Rotulo = 'Pacote'; Valor = "$(Split-Path $resultado.Pacote -Leaf) ($($resultado.Tamanho))" },
  @{ Rotulo = 'Pasta'; Valor = (Split-Path $resultado.Pacote) },
  @{ Rotulo = 'Projeto no Supabase'; Valor = $resultado.Projeto }
) @(
  'Guarde a senha do pacote no gerenciador de senhas. Para abrir o pacote, use o 7-Zip (botão direito, 7-Zip): dois cliques não abrem.',
  'Copie o pacote para um disco externo guardado com cuidado. Não o envie por e-mail nem o coloque no OneDrive.',
  'Apague a chave S3, que dá acesso a todas as fotos: no painel do Supabase, em Storage, S3, Access keys, clique nos três pontos da chave e em Revoke key.',
  'Religue o Portal público e as seções que estavam ligadas, em Configurações, e avise a equipe.',
  (Get-PassoContas $saiu -SoSupabase)
) '' (Split-Path $resultado.Pacote) 'Abrir a pasta'
$script:Tela.Form.Close()
exit 0
