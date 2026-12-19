# Funções usadas por instalar.ps1 e atualizar.ps1. Não rode este arquivo sozinho.
# Compatível com o Windows PowerShell 5.1, que vem no Windows.
#
# Nenhum segredo passa pela linha de comando nem é escrito em arquivo: a senha de app do Gmail e a
# chave secreta do projeto vão só para o ambiente do programa que as usa, e a saída dos comandos
# que as mostram não é exibida.

Set-StrictMode -Version 2
$ErrorActionPreference = 'Stop'

$script:Raiz = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$script:Wrangler = 'wrangler@4.173.1'
$script:ArquivoEstado = Join-Path $script:Raiz '.instalacao.json'
$script:ArquivoDados = Join-Path $script:Raiz 'DADOS-DA-INSTALACAO.txt'
$script:ArquivoProgramas = Join-Path $script:Raiz '.programas.json'
$script:FuncoesEquipe = @('team-admin', 'animal-photos', 'financial-attachments')
# Só estas três recebem visitantes sem conta e por isso vão sem verificação de JWT.
$script:FuncoesPortal = @('portal-interest', 'portal-photos', 'institution-brand')
# Com janela, $script:Tela é preenchida por janela.ps1; sem ela, tudo sai no terminal.
if (-not (Test-Path variable:script:Tela)) { $script:Tela = $null }

if (-not ('CampusExecucao' -as [type])) {
  Add-Type -TypeDefinition @'
using System;
using System.Diagnostics;
using System.Text;
using System.Collections.Concurrent;
public class CampusExecucao {
  public Process Processo;
  public ConcurrentQueue<string> Fila = new ConcurrentQueue<string>();
  public StringBuilder Saida = new StringBuilder();
  public StringBuilder Erro = new StringBuilder();
  public static CampusExecucao Iniciar(ProcessStartInfo psi, bool mostrar) {
    var e = new CampusExecucao();
    var p = new Process();
    p.StartInfo = psi;
    p.OutputDataReceived += (s, a) => { if (a.Data != null) { lock (e.Saida) { e.Saida.AppendLine(a.Data); } if (mostrar) e.Fila.Enqueue(a.Data); } };
    p.ErrorDataReceived += (s, a) => { if (a.Data != null) { lock (e.Erro) { e.Erro.AppendLine(a.Data); } if (mostrar) e.Fila.Enqueue(a.Data); } };
    p.Start();
    p.BeginOutputReadLine();
    p.BeginErrorReadLine();
    e.Processo = p;
    return e;
  }
}
'@
}

# --- Mensagens -----------------------------------------------------------------

function Write-Linha([string]$Texto, [string]$Cor = 'Gray') {
  Write-Host $Texto -ForegroundColor $Cor
  if ($script:Tela) { & $script:Tela.Detalhe $Texto }
}

function Show-Passo([string]$Numero, [string]$Titulo) {
  Write-Linha ''
  Write-Linha "=== $Titulo ===" 'Cyan'
  if ($script:Tela) { & $script:Tela.Acao $Titulo }
}

function Show-Ok([string]$Texto) { Write-Linha "OK: $Texto" 'Green' }
function Show-Aviso([string]$Texto) { Write-Linha "Atenção: $Texto" 'Yellow' }

# Mostra, na janela, uma instrução para a pessoa (por exemplo, antes de abrir o navegador).
function Show-Instrucao([string]$Texto) {
  Write-Linha $Texto 'Yellow'
  if ($script:Tela) { & $script:Tela.Instrucao $Texto }
}

# Marca uma etapa na lista da janela: andamento, ok ou erro.
function Set-Etapa([string]$Id, [string]$Estado) {
  if ($script:Tela) { & $script:Tela.Etapa $Id $Estado }
}

# Para a instalação com uma mensagem para a pessoa. Quem chama decide como mostrar.
function Stop-Instalacao([string]$Texto, [switch]$Reiniciar) {
  $erro = New-Object System.Exception($Texto)
  $erro.Data['campuspet'] = $true
  if ($Reiniciar) { $erro.Data['reiniciar'] = $true }
  throw $erro
}

function Confirm-Pergunta([string]$Pergunta, [string]$Detalhe = '', [string]$Aviso = 'Confira o nome do projeto. Se não for o projeto criado para o sistema, clique em Cancelar.') {
  if ($script:Tela) { return [bool](& $script:Tela.Confirmar $Pergunta $Detalhe $Aviso) }
  if ($Detalhe) { Write-Host $Detalhe }
  $resposta = Read-Host "$Pergunta (S/N)"
  return ($resposta.Trim() -match '^[sS]')
}

# --- Programas externos -----------------------------------------------------------

# Aspas pelas regras do Windows, para cada argumento chegar inteiro ao programa.
function ConvertTo-Argumento([string]$Valor) {
  if ($Valor -eq '') { return '""' }
  if ($Valor -notmatch '[\s"&|<>^()%!]') { return $Valor }
  $v = [regex]::Replace($Valor, '(\\*)"', { param($m) ($m.Groups[1].Value * 2) + '\"' })
  $v = [regex]::Replace($v, '(\\+)$', { param($m) $m.Groups[1].Value * 2 })
  return '"' + $v + '"'
}

function Remove-Cores([string]$Texto) { return ($Texto -replace '\x1b\[[0-9;?]*[ -/]*[@-~]', '') }

function Clear-Fila($Execucao) {
  $linha = $null
  while ($Execucao.Fila.TryDequeue([ref]$linha)) { Write-Linha ('  ' + (Remove-Cores $linha)) 'DarkGray' }
}

function Wait-Tela([int]$Ms) {
  if ($script:Tela) { [System.Windows.Forms.Application]::DoEvents() }
  Start-Sleep -Milliseconds $Ms
}

function Stop-ArvoreProcesso([int]$Id) {
  try { & taskkill.exe /T /F /PID $Id 2>$null | Out-Null } catch { }
}

# Executa um programa e devolve a saída e o código, sem parar em caso de erro.
#   -Visivel: abre o programa na própria janela preta, para a pessoa interagir (logins, winget).
#   -Silencioso: não mostra a saída (usado quando ela contém chaves).
#   -Ambiente: variáveis só para esse programa; nunca vão para a linha de comando.
#   -Limite: segundos até o programa ser encerrado; devolve o código 1460. Sem ele, não há limite.
#   -AoAndar: chamado a cada volta com a saída recebida até ali (não vale com -Visivel).
function Invoke-Processo {
  param([string]$Programa, [string[]]$Argumentos = @(), [hashtable]$Ambiente = @{}, [switch]$Visivel, [switch]$Silencioso, [switch]$SoSaidaPadrao, [int]$Limite = 0, [scriptblock]$AoAndar)
  # O token de acesso do Supabase vai só para os comandos do Supabase.
  if ($script:TokenAcesso -and $Argumentos.Count -gt 0 -and $Argumentos[0] -eq 'supabase') {
    $Ambiente = $Ambiente.Clone(); $Ambiente['SUPABASE_ACCESS_TOKEN'] = $script:TokenAcesso
  }
  $comando = Get-Command $Programa -ErrorAction SilentlyContinue | Select-Object -First 1
  if (-not $comando) { return [pscustomobject]@{ Texto = "Programa não encontrado: $Programa"; Codigo = 9009 } }
  if ($Visivel -and -not $script:Tela) {
    # No terminal, o programa usa o próprio terminal.
    $anterior = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    try {
      foreach ($k in $Ambiente.Keys) { [Environment]::SetEnvironmentVariable($k, $Ambiente[$k], 'Process') }
      & $comando.Source @Argumentos | Out-Host; $codigo = $LASTEXITCODE
    } finally {
      foreach ($k in $Ambiente.Keys) { [Environment]::SetEnvironmentVariable($k, $null, 'Process') }
      $ErrorActionPreference = $anterior
    }
    return [pscustomobject]@{ Texto = ''; Codigo = $codigo }
  }
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = $comando.Source
  $psi.Arguments = (@($Argumentos | ForEach-Object { ConvertTo-Argumento $_ }) -join ' ')
  $psi.WorkingDirectory = (Get-Location).ProviderPath
  if ($Visivel) {
    $psi.UseShellExecute = $true
    foreach ($k in $Ambiente.Keys) { [Environment]::SetEnvironmentVariable($k, $Ambiente[$k], 'Process') }
    try { $p = [System.Diagnostics.Process]::Start($psi) }
    finally { foreach ($k in $Ambiente.Keys) { [Environment]::SetEnvironmentVariable($k, $null, 'Process') } }
    while (-not $p.HasExited) {
      if ($script:Tela -and $script:Tela.Cancelado) { Stop-ArvoreProcesso $p.Id; Stop-Instalacao 'Você interrompeu a instalação.' }
      Wait-Tela 100
    }
    return [pscustomobject]@{ Texto = ''; Codigo = $p.ExitCode }
  }
  $psi.UseShellExecute = $false
  $psi.CreateNoWindow = $true
  $psi.RedirectStandardOutput = $true
  $psi.RedirectStandardError = $true
  $utf8 = New-Object System.Text.UTF8Encoding($false)
  $psi.StandardOutputEncoding = $utf8
  $psi.StandardErrorEncoding = $utf8
  $psi.EnvironmentVariables['NO_COLOR'] = '1'
  $psi.EnvironmentVariables['WRANGLER_HIDE_BANNER'] = 'true'
  # Sem isto, na primeira vez o npx pergunta "Ok to proceed? (y)" num console que ninguém vê e
  # espera para sempre (B-53: travou a entrada na Cloudflare em dois computadores).
  $psi.EnvironmentVariables['npm_config_yes'] = 'true'
  foreach ($k in $Ambiente.Keys) { $psi.EnvironmentVariables[$k] = $Ambiente[$k] }
  $e = [CampusExecucao]::Iniciar($psi, (-not $Silencioso))
  $relogio = [System.Diagnostics.Stopwatch]::StartNew()
  while (-not $e.Processo.HasExited) {
    Clear-Fila $e
    if ($AoAndar) {
      [System.Threading.Monitor]::Enter($e.Saida)
      try { $parcial = $e.Saida.ToString() } finally { [System.Threading.Monitor]::Exit($e.Saida) }
      & $AoAndar $parcial
    }
    if ($Limite -gt 0 -and $relogio.Elapsed.TotalSeconds -gt $Limite) {
      Stop-ArvoreProcesso $e.Processo.Id
      return [pscustomobject]@{ Texto = 'Tempo esgotado.'; Codigo = 1460 }
    }
    if ($script:Tela -and $script:Tela.Cancelado) { Stop-ArvoreProcesso $e.Processo.Id; Stop-Instalacao 'Você interrompeu a instalação.' }
    Wait-Tela 60
  }
  $e.Processo.WaitForExit()
  Clear-Fila $e
  $texto = $e.Saida.ToString()
  if (-not $SoSaidaPadrao) { $texto += $e.Erro.ToString() }
  return [pscustomobject]@{ Texto = (Remove-Cores $texto).TrimEnd(); Codigo = $e.Processo.ExitCode }
}

# Mostra o comando, executa e para com a mensagem dada se falhar.
function Invoke-Comando {
  param([string]$Programa, [string[]]$Argumentos, [string]$SeFalhar, [hashtable]$Ambiente = @{})
  Write-Linha "> $Programa $($Argumentos -join ' ')" 'DarkGray'
  $r = Invoke-Processo $Programa $Argumentos -Ambiente $Ambiente
  if ($r.Codigo -ne 0) { Stop-Instalacao $SeFalhar }
  return $r
}

function Get-Saida {
  param([string]$Programa, [string[]]$Argumentos, [switch]$SoSaidaPadrao, [switch]$Silencioso, [int]$Limite = 0)
  return (Invoke-Processo $Programa $Argumentos -SoSaidaPadrao:$SoSaidaPadrao -Silencioso:$Silencioso -Limite $Limite)
}

# --- Leitura das respostas ------------------------------------------------------

# Extrai o JSON de uma saída que pode ter outras linhas antes ou depois.
function ConvertFrom-SaidaJson([string]$Texto) {
  $inicio = $Texto.IndexOf('{')
  $fim = $Texto.LastIndexOf('}')
  if ($inicio -lt 0 -or $fim -le $inicio) { return $null }
  try { return ($Texto.Substring($inicio, $fim - $inicio + 1) | ConvertFrom-Json) } catch { return $null }
}

# Lista de uma resposta JSON: uma lista simples ou um objeto com a lista numa propriedade
# (o CLI do Supabase usa "rows" quando detecta um agente). Devolve $null se não for lida.
function Get-ListaJson([string]$Texto, [string[]]$Propriedades = @('rows')) {
  $t = $Texto.Trim()
  $i = $t.IndexOf('['); $o = $t.IndexOf('{')
  try {
    if ($i -ge 0 -and ($o -lt 0 -or $i -lt $o)) {
      $lista = $t.Substring($i, $t.LastIndexOf(']') - $i + 1) | ConvertFrom-Json
      return , @($lista | ForEach-Object { $_ })
    }
    $j = ConvertFrom-SaidaJson $t
    if ($null -ne $j) {
      foreach ($p in $Propriedades) { if ($j.PSObject.Properties.Name -contains $p) { return , @($j.$p | ForEach-Object { $_ }) } }
    }
  } catch { }
  return $null
}

function Get-LinhasConsulta([string]$Texto) {
  $linhas = Get-ListaJson $Texto @('rows')
  if ($null -eq $linhas) { return $null }
  return , $linhas
}

# O CLI do Supabase pode terminar com código 0 e um erro dentro do JSON.
function Test-ErroJson($Json) {
  return ($null -eq $Json -or (($Json.PSObject.Properties.Name -contains '_tag') -and $Json._tag -eq 'Error'))
}

# --- Formatos dos dados ------------------------------------------------------------

# Os formatos terminam em \z: o $ das expressões aceitaria uma quebra de linha no fim.
function Test-Ref([string]$Valor) { return ($Valor -cmatch '^[a-z]{20}\z') }
function Test-NomeSite([string]$Valor) { return ($Valor -cmatch '^[a-z0-9]([a-z0-9-]{0,56}[a-z0-9])?\z') }
function Test-ChavePublicavel([string]$Valor) { return ($Valor -cmatch '^sb_publishable_[A-Za-z0-9_-]+\z') }
function Test-Email([string]$Valor) { return ($Valor -match '^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+\z' -and $Valor -notmatch '\.\.' -and $Valor.Length -le 254) }
function Test-Gmail([string]$Valor) { return ((Test-Email $Valor) -and $Valor -match '@(gmail|googlemail)\.com\z') }
# A senha de app do Google tem 16 letras; o Google mostra em quatro blocos com espaços.
function Format-SenhaApp([string]$Valor) { return ($Valor -replace '\s', '').ToLowerInvariant() }
function Test-SenhaApp([string]$Valor) { return ((Format-SenhaApp $Valor) -cmatch '^[a-z]{16}\z') }
# Nomes vão para o e-mail, para a linha de comando e para o arquivo de configuração: sem aspas,
# barras, símbolos de comando e caracteres de controle (como a quebra de linha).
# Chaves S3 do Supabase: letras e números. A senha do pacote vai como argumento do 7-Zip, sem aspas.
function Test-ChaveS3([string]$Valor) { return ($Valor -cmatch '^[A-Za-z0-9]{16,128}\z') }
function Test-SenhaPacote([string]$Valor) { return ($Valor.Length -ge 12 -and $Valor.Length -le 200 -and $Valor -ceq $Valor.Trim() -and $Valor -notmatch '["\x00-\x1f\x7f]') }
function Test-Nome([string]$Valor) { return ($Valor.Trim().Length -ge 2 -and $Valor.Length -le 120 -and $Valor -notmatch '["\\%^&|<>!`$\x00-\x1f\x7f]') }

# Texto entre aspas no formato TOML, com escape de barra, aspas e caracteres de controle.
function ConvertTo-TomlTexto([string]$Valor) {
  $sb = New-Object System.Text.StringBuilder
  foreach ($c in $Valor.ToCharArray()) {
    $n = [int]$c
    if ($c -eq '\') { [void]$sb.Append('\\') }
    elseif ($c -eq '"') { [void]$sb.Append('\"') }
    elseif ($n -lt 32 -or $n -eq 127) { [void]$sb.Append(('\u{0:X4}' -f $n)) }
    else { [void]$sb.Append($c) }
  }
  return '"' + $sb.ToString() + '"'
}

# --- Estado da instalação ----------------------------------------------------------

function Read-Estado {
  if (Test-Path $script:ArquivoEstado) {
    try { return (Get-Content $script:ArquivoEstado -Raw -Encoding UTF8 | ConvertFrom-Json) } catch { return $null }
  }
  return $null
}

function Get-EstadoValor($Estado, [string]$Nome) {
  if ($null -ne $Estado -and ($Estado.PSObject.Properties.Name -contains $Nome)) { return [string]$Estado.$Nome }
  return ''
}

# Guarda só o que não é segredo, para o instalador e a atualização preencherem a janela.
# Com -SemGestor (depois que o convite sai), o nome e o e-mail do gestor deixam o arquivo: só
# serviam para uma nova tentativa antes do convite.
function Save-Estado([hashtable]$Dados, [switch]$SemGestor) {
  $permitidos = 'ref', 'projeto', 'site', 'endereco', 'gmail', 'remetente', 'gestor_nome', 'gestor_email'
  if ($SemGestor) { $permitidos = @($permitidos | Where-Object { $_ -notlike 'gestor_*' }) }
  $saida = [ordered]@{}
  foreach ($k in $permitidos) { if ($Dados.ContainsKey($k) -and $Dados[$k]) { $saida[$k] = $Dados[$k] } }
  [pscustomobject]$saida | ConvertTo-Json | Set-Content -Path $script:ArquivoEstado -Encoding UTF8
}

# Pergunta um valor no terminal e confere o formato até estar certo.
function Read-Valor([string]$Pergunta, [scriptblock]$Teste, [string]$Explicacao, [string]$Atual = '') {
  if ($Atual -and (& $Teste $Atual)) { return $Atual }
  while ($true) {
    $valor = (Read-Host $Pergunta).Trim()
    if (& $Teste $valor) { return $valor }
    Show-Aviso $Explicacao
  }
}

# Acrescenta ao PATH desta sessão o que os programas recém-instalados registraram no Windows,
# sem tirar o que já estava nele.
function Update-Caminhos {
  $atuais = @($env:Path -split ';' | Where-Object { $_ })
  $novos = @(([Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')) -split ';' |
      Where-Object { $_ -and $_ -notin $atuais })
  $env:Path = (@($atuais) + @($novos)) -join ';'
}

function Test-Pasta {
  if ($script:Raiz -match 'OneDrive') {
    Stop-Instalacao "A pasta do sistema ($script:Raiz) está dentro do OneDrive, que atrapalha a instalação. Mova a pasta para fora, por exemplo para C:\CampusPet, e abra o instalador de novo."
  }
  if (-not (Test-Path (Join-Path $script:Raiz 'supabase\migrations'))) {
    Stop-Instalacao "Não achei a pasta supabase\migrations em $script:Raiz. O instalador precisa estar dentro da pasta baixada do GitHub."
  }
  Set-Location $script:Raiz
}

# --- Programas do computador --------------------------------------------------------

$script:Programas = @(
  @{ Nome = 'Node.js'; Comando = 'node'; Winget = 'OpenJS.NodeJS.LTS'; Essencial = $true },
  @{ Nome = 'Git'; Comando = 'git'; Winget = 'Git.Git'; Essencial = $true },
  @{ Nome = 'Docker Desktop (backup)'; Comando = 'docker'; Winget = 'Docker.DockerDesktop'; Essencial = $false },
  @{ Nome = 'rclone (backup)'; Comando = 'rclone'; Winget = 'Rclone.Rclone'; Essencial = $false },
  @{ Nome = '7-Zip (backup)'; Comando = '7z'; Winget = '7zip.7zip'; Essencial = $false }
)

function Test-Programa($P) {
  if (Get-Command $P.Comando -ErrorAction SilentlyContinue) { return $true }
  if ($P.Comando -eq '7z') { return (Test-Path "$env:ProgramFiles\7-Zip\7z.exe") }
  return $false
}

# O que já existia no computador e o que o instalador instalou, para o Desinstalar.cmd sugerir só
# o que veio com o sistema. O primeiro registro de cada programa vale: 'existia' nunca vira 'instalado'.
function Read-RegistroProgramas {
  $r = @{}
  if (Test-Path $script:ArquivoProgramas) {
    try {
      $j = Get-Content $script:ArquivoProgramas -Raw -Encoding UTF8 | ConvertFrom-Json
      foreach ($p in $j.PSObject.Properties) { if ($p.Value -in 'existia', 'instalado') { $r[$p.Name] = [string]$p.Value } }
    } catch { }
  }
  return $r
}

function Save-RegistroPrograma([string]$Comando, [string]$Origem) {
  $r = Read-RegistroProgramas
  if ($r.ContainsKey($Comando)) { return }
  $r[$Comando] = $Origem
  [pscustomobject]$r | ConvertTo-Json | Set-Content -Path $script:ArquivoProgramas -Encoding UTF8
}

function Get-VersaoNode { return (Invoke-Processo 'node' @('-v') -Silencioso -Limite 30).Texto.Trim() }

# O sistema usa o Node.js 26. Com uma versão anterior, oferece a troca, sem obrigar: outro
# programa da pessoa pode depender dela. A troca substitui a versão antiga.
function Update-Node {
  $versao = Get-VersaoNode
  if ($versao -match '^v26\.') { Show-Ok "Node.js $versao."; return }
  $anterior = $versao -match '^v(\d+)\.' -and [int]$Matches[1] -lt 26
  $manual = 'Desinstale o Node.js pelo Windows (Configurações, Aplicativos, Aplicativos instalados) e abra de novo o mesmo arquivo .cmd: ele instala a versão certa.'
  if (-not $anterior -or -not (Get-Command winget -ErrorAction SilentlyContinue)) {
    Stop-Instalacao "O sistema precisa do Node.js 26, e este computador tem o $versao. $manual"
  }
  $troca = Confirm-Pergunta 'Atualizar o Node.js para a versão 26?' "Este computador tem o Node.js $versao, e o sistema precisa do 26. A atualização substitui a versão antiga. Se você não usa o Node.js para outra coisa, pode atualizar. Se você programa neste computador, confira antes se algum projeto seu depende da versão antiga." 'Se clicar em Cancelar, nada muda no computador e a instalação para aqui.'
  if (-not $troca) { Stop-Instalacao "O Node.js não foi atualizado, e o sistema precisa do 26. Nada mudou no computador. Para continuar, clique em Tentar de novo e aceite a atualização." }
  Show-Instrucao 'Atualizando o Node.js. Uma janela preta vai abrir. O Windows pode pedir permissão de administrador: se nada aparecer, procure um ícone piscando na barra de tarefas.'
  Write-Linha '> winget install --id OpenJS.NodeJS.LTS' 'DarkGray'
  $r = Invoke-Processo 'winget' @('install', '--id', 'OpenJS.NodeJS.LTS', '--exact', '--source', 'winget', '--accept-package-agreements') -Visivel
  Update-Caminhos
  $versao = Get-VersaoNode
  if ($versao -notmatch '^v26\.') {
    Stop-Instalacao "O Node.js não foi atualizado (código $($r.Codigo)): o computador continua com o $versao. $manual"
  }
  Show-Ok "Node.js atualizado para $versao."
}

# Instala o que falta, pelo winget. Sem -Necessarios (instalação): confere todos, e só os
# essenciais impedem de continuar. Com -Necessarios (backup, atualização): confere só esses, e
# todos são obrigatórios; é o porto seguro para um programa desinstalado depois da instalação.
# Se um obrigatório continuar faltando depois de instalar, pede para reiniciar o computador.
# Devolve os nomes dos programas não obrigatórios ainda não reconhecidos.
$script:Instalados = @()
function Install-Programas([string[]]$Necessarios = @()) {
  Show-Passo '1' 'Programas do computador'
  $lista = @($script:Programas | Where-Object { $Necessarios.Count -eq 0 -or $_.Comando -in $Necessarios })
  $obrigatorios = @($lista | Where-Object { $Necessarios.Count -gt 0 -or $_.Essencial })
  $faltando = @($lista | Where-Object { -not (Test-Programa $_) })
  foreach ($p in $lista) {
    if (Test-Programa $p) { Save-RegistroPrograma $p.Comando 'existia'; Show-Ok "$($p.Nome) instalado." } else { Show-Aviso "$($p.Nome) não encontrado." }
  }
  if ($faltando.Count -gt 0) {
    if (-not (Get-Command winget -ErrorAction SilentlyContinue)) {
      Stop-Instalacao 'O Windows não tem o winget (Instalador de Aplicativos). Atualize o "Instalador de Aplicativos" pela Microsoft Store e abra de novo o mesmo arquivo .cmd.'
    }
    foreach ($p in $faltando) {
      Show-Instrucao "Instalando $($p.Nome). Uma janela preta vai abrir: se ela perguntar se você aceita os termos, digite Y e tecle Enter. O Windows pode pedir permissão de administrador: se nada aparecer, procure um ícone piscando na barra de tarefas.$(if ($p.Comando -eq 'docker') { ' O Docker é grande e pode levar vários minutos.' })"
      Write-Linha "> winget install --id $($p.Winget)" 'DarkGray'
      $r = Invoke-Processo 'winget' @('install', '--id', $p.Winget, '--exact', '--source', 'winget', '--accept-package-agreements') -Visivel
      if ($r.Codigo -ne 0) { Show-Aviso "o winget terminou com o código $($r.Codigo) ao instalar $($p.Nome)." }
      else { Save-RegistroPrograma $p.Comando 'instalado' }
      $script:Instalados += $p.Comando
    }
    Update-Caminhos
    $ainda = @($obrigatorios | Where-Object { -not (Test-Programa $_) })
    if ($ainda.Count -gt 0) {
      Stop-Instalacao "Os programas foram instalados, mas o Windows ainda não os reconhece ($(($ainda | ForEach-Object { $_.Nome }) -join ', ')). Reinicie o computador e abra de novo o mesmo arquivo .cmd: o que já foi feito é conferido." -Reiniciar
    }
  }
  if (@($lista | Where-Object { $_.Comando -eq 'node' }).Count -gt 0) {
    Update-Node
  }
  return , @($lista | Where-Object { $_ -notin $obrigatorios -and -not (Test-Programa $_) } | ForEach-Object { $_.Nome })
}

function Install-Bibliotecas([switch]$Sempre) {
  Show-Passo '2' 'Bibliotecas do sistema'
  if (-not $Sempre -and (Test-Path (Join-Path $script:Raiz 'node_modules\.package-lock.json'))) { Show-Ok 'bibliotecas já instaladas.'; return }
  Show-Instrucao 'Instalando as bibliotecas do sistema. Isso leva alguns minutos.'
  Invoke-Comando 'npm.cmd' @('ci', '--no-audit', '--no-fund') 'A instalação das bibliotecas falhou. Confira a internet e tente de novo.' | Out-Null
}

# --- Supabase ---------------------------------------------------------------------

# Projetos da conta, ou $null se o computador não estiver conectado ao Supabase.
function Get-ProjetosSupabase {
  $r = Get-Saida 'npx.cmd' @('supabase', 'projects', 'list', '--agent', 'no', '--output-format', 'json') -SoSaidaPadrao -Silencioso
  if ($r.Codigo -ne 0) { return $null }
  $lista = Get-ListaJson $r.Texto @('projects')
  if ($null -eq $lista) { return $null }
  return , @($lista | ForEach-Object {
      [pscustomobject]@{ Ref = [string]$_.ref; Nome = [string]$_.name; Status = [string]$_.status; Regiao = $(if ($_.PSObject.Properties['region']) { [string]$_.region } else { '' }) }
    })
}

# Na janela, a entrada é por token de acesso colado nela: o login do CLI exige uma janela preta
# própria. O token fica só na memória deste processo e vai, pela variável SUPABASE_ACCESS_TOKEN,
# só para os comandos do Supabase (Invoke-Processo); não é gravado no computador. No terminal,
# continua o login do CLI.
$script:TokenSupabase = $false
$script:TokenAcesso = $null
$script:ContasUsadas = $false
function Connect-Supabase {
  $script:ContasUsadas = $true
  Show-Passo 'S' 'Entrar na conta do Supabase'
  $projetos = Get-ProjetosSupabase
  if ($null -eq $projetos -and $script:Tela) {
    $erro = ''
    while ($null -eq $projetos) {
      Show-Instrucao 'Siga os passos da janela para criar o token de acesso e cole-o nela.'
      $token = Show-Token $erro
      if (-not $token) { Stop-Instalacao 'Você cancelou a entrada no Supabase. Nada foi alterado no projeto.' }
      $script:TokenAcesso = $token
      $token = $null
      $projetos = Get-ProjetosSupabase
      if ($null -eq $projetos) {
        $script:TokenAcesso = $null
        $erro = 'O Supabase não aceitou este token. Copie de novo ou gere outro na página de tokens.'
      }
    }
    $script:TokenSupabase = $true
  } elseif ($null -eq $projetos) {
    Show-Instrucao 'Uma janela preta vai abrir. Tecle Enter nela: o navegador abre na página do Supabase. Entre na sua conta e autorize. Se aparecer um código no navegador, copie e cole na janela preta.'
    Invoke-Processo 'npx.cmd' @('supabase', 'login') -Visivel | Out-Null
    $projetos = Get-ProjetosSupabase
    if ($null -eq $projetos) { Stop-Instalacao 'O Supabase não aceitou o acesso. Tente de novo e autorize no navegador.' }
  }
  Show-Ok 'conta do Supabase conectada.'
  return , $projetos
}


# Apaga deste computador o acesso às contas do Supabase e da Cloudflare, guardado no login.
# Enquanto ele existe, qualquer programa do computador age como a conta. Na janela, isso é feito
# sozinho ao terminar e ao fechar depois de um erro; a próxima vez pede para entrar de novo.
# Devolve $true se as duas contas foram desconectadas.
function Disconnect-Contas([switch]$SoSupabase) {
  Show-Passo 'X' 'Sair das contas neste computador'
  $script:TokenAcesso = $null
  $ok = $true
  $r = Invoke-Processo 'npx.cmd' @('supabase', 'logout', '--yes') -Limite 60
  if ($r.Codigo -ne 0 -and $null -ne (Get-ProjetosSupabase)) { $ok = $false; Show-Aviso 'o Supabase continua conectado.' }
  if (-not $SoSupabase) {
    $r = Invoke-Processo 'npx.cmd' @($script:Wrangler, 'logout') -Limite 180
    $w = Get-Saida 'npx.cmd' @($script:Wrangler, 'whoami') -Silencioso -Limite 60
    if ($w.Texto -notmatch 'not authenticated') { $ok = $false; Show-Aviso 'a Cloudflare continua conectada.' }
  }
  if ($ok) { Show-Ok 'este computador não tem mais acesso às contas.' }
  return $ok
}

# Texto para a tela final, conforme a saída das contas deu certo ou não.
function Get-PassoContas([bool]$Saiu, [switch]$SoSupabase) {
  $contas = if ($SoSupabase) { 'da conta do Supabase' } else { 'das contas do Supabase e da Cloudflare' }
  if ($Saiu) { $texto = "Por segurança, este computador saiu $contas." }
  else { $texto = "Não foi possível sair $contas neste computador: veja no manual de instalação, Parte 4.3, como sair." }
  if ($script:TokenSupabase) { $texto += ' Falta apagar o token de acesso: em supabase.com/dashboard/account/tokens, clique nos três pontos ao lado de CampusPet instalação e em Delete token.' }
  return $texto
}

# Saída da janela depois de um erro: esconde a janela na hora e sai das contas em segundo plano.
# Antes, ela ficava na tela sem responder (B-53). Sem as bibliotecas e sem ter passado pela etapa
# das contas, não há acesso para apagar: termina direto.
function Exit-SemContas([int]$Codigo, [switch]$SoSupabase) {
  if ($script:Tela) { $script:Tela.Ocupado = $false; $script:Tela.Form.Hide(); [System.Windows.Forms.Application]::DoEvents() }
  $script:Tela = $null
  if (-not $script:ContasUsadas -and -not (Test-Path (Join-Path $script:Raiz 'node_modules\.package-lock.json'))) { exit $Codigo }
  try { [void](Disconnect-Contas -SoSupabase:$SoSupabase) } catch { }
  exit $Codigo
}

# Chaves do projeto, lidas pela conta conectada. A saída não é mostrada.
function Get-ChavesProjeto([string]$Ref) {
  $r = Get-Saida 'npx.cmd' @('supabase', 'projects', 'api-keys', "--remote=$Ref", '--reveal', '--agent', 'no', '--output-format', 'json') -SoSaidaPadrao -Silencioso
  $lista = $null
  if ($r.Codigo -eq 0) { $lista = Get-ListaJson $r.Texto @('keys', 'api_keys') }
  if ($null -eq $lista) { Stop-Instalacao 'Não foi possível ler as chaves do projeto no Supabase.' }
  $publicavel = @($lista | Where-Object { $_.type -eq 'publishable' -and (Test-ChavePublicavel ([string]$_.api_key)) } | Select-Object -First 1)
  $secreta = @($lista | Where-Object { $_.type -eq 'secret' -and ([string]$_.api_key) -like 'sb_secret_*' } | Select-Object -First 1)
  if ($publicavel.Count -eq 0 -or $secreta.Count -eq 0) {
    Stop-Instalacao 'O projeto não tem as chaves esperadas (publicável e secreta). No painel do Supabase, em Project Settings, API Keys, confira se as chaves existem.'
  }
  return @{ Publicavel = [string]$publicavel[0].api_key; Secreta = [string]$secreta[0].api_key }
}

function Get-MigracoesRemotas([string]$Ref) {
  $l = Get-Saida 'npx.cmd' @('supabase', 'migration', 'list', "--remote=$Ref", '--agent', 'no', '--output-format', 'json') -SoSaidaPadrao
  $j = ConvertFrom-SaidaJson $l.Texto
  if ($l.Codigo -ne 0 -or (Test-ErroJson $j) -or -not ($j.PSObject.Properties.Name -contains 'migrations')) {
    Stop-Instalacao 'Não foi possível listar as migrações do banco.'
  }
  return , @($j.migrations)
}

# Recusa um projeto que já tem o sistema instalado por outra pasta (por exemplo, um projeto em uso).
function Assert-ProjetoNovo([string]$Ref, [string]$Nome, [string]$RefDestaPasta) {
  if ($Ref -eq $RefDestaPasta) { return }
  $migracoes = Get-MigracoesRemotas $Ref
  $aplicadas = @($migracoes | Where-Object { $_.remote })
  if ($aplicadas.Count -gt 0) {
    Stop-Instalacao "O projeto $Nome já tem o sistema instalado. Para não apagar nem misturar dados, o instalador só usa um projeto novo, criado para esta instalação. Escolha outro projeto. Para atualizar uma instalação que já existe, use o Atualizar.cmd na pasta dela."
  }
}

function Update-Banco([string]$Ref, [string]$Nome, [string]$Contexto) {
  Show-Passo 'B1' 'Conferir o que muda no banco'
  $r = Get-Saida 'npx.cmd' @('supabase', 'db', 'push', "--remote=$Ref", '--dry-run', '--agent', 'no', '--output-format', 'json')
  $j = ConvertFrom-SaidaJson $r.Texto
  if ($r.Codigo -ne 0 -or (Test-ErroJson $j)) { Stop-Instalacao 'A conferência do banco falhou. Confira a internet e tente de novo.' }
  if ($j.upToDate) { Show-Ok 'o banco já está em dia; nada a aplicar.' }
  else {
    $mudancas = @($j.migrations)
    $detalhe = "Projeto: $Nome ($Ref)`nMudanças no banco: $($mudancas.Count)`n`n$Contexto"
    if (-not (Confirm-Pergunta 'Confirme o projeto' $detalhe)) { Stop-Instalacao 'Você não confirmou o projeto. Nada foi alterado no banco.' }
    Show-Passo 'B2' 'Aplicar as mudanças no banco'
    Invoke-Comando 'npx.cmd' @('supabase', 'db', 'push', "--remote=$Ref", '--yes') 'A aplicação das mudanças no banco falhou. Tente de novo; o que já foi aplicado não se repete.' | Out-Null
  }
  Show-Passo 'B3' 'Conferir as migrações'
  $migracoes = Get-MigracoesRemotas $Ref
  $diferentes = @($migracoes | Where-Object { -not $_.local -or -not $_.remote -or $_.local -ne $_.remote })
  if ($migracoes.Count -eq 0 -or $diferentes.Count -gt 0) { Stop-Instalacao 'As migrações do computador e do projeto não batem. Peça ajuda técnica.' }
  Show-Ok "$($migracoes.Count) migrações iguais no computador e no projeto."
}

# Fecha a função criada pelo RLS automático do Supabase e confere.
function Close-RlsAutomatico([string]$Ref) {
  Show-Passo 'B4' 'Fechar a porta aberta pelo RLS automático'
  $f = Get-Saida 'npx.cmd' @('supabase', 'db', 'query', "--remote=$Ref", '--yes', '--agent', 'no', '--output-format', 'json', '--file', (Join-Path $PSScriptRoot 'fechar-rls-auto.sql')) -SoSaidaPadrao
  # O sucesso responde "DO" (banco local) ou "[]" (Supabase Cloud); um erro vem em JSON.
  # O efeito é verificado logo abaixo, pela consulta de conferência.
  $jf = ConvertFrom-SaidaJson $f.Texto
  if ($f.Codigo -ne 0 -or ($null -ne $jf -and (Test-ErroJson $jf))) { Stop-Instalacao 'Não foi possível fechar a função rls_auto_enable.' }
  $c = Get-Saida 'npx.cmd' @('supabase', 'db', 'query', "--remote=$Ref", '--read-only', '--agent', 'no', '--output-format', 'json', '--file', (Join-Path $PSScriptRoot 'conferir-rls-auto.sql')) -SoSaidaPadrao
  $linhas = Get-LinhasConsulta $c.Texto
  # A consulta agrega sem GROUP BY: devolve sempre uma linha, com aberta verdadeiro ou falso.
  $lida = $c.Codigo -eq 0 -and $null -ne $linhas -and $linhas.Count -eq 1 -and ($linhas[0].PSObject.Properties.Name -contains 'aberta') -and ($linhas[0].aberta -is [bool])
  if (-not $lida) { Stop-Instalacao 'Não foi possível conferir a função rls_auto_enable.' }
  if ($linhas[0].aberta) { Stop-Instalacao 'A função rls_auto_enable continua aberta para visitantes.' }
  Show-Ok 'a função rls_auto_enable não pode ser chamada por visitantes nem pela equipe.'
}

function Publish-Funcoes([string]$Ref) {
  Show-Passo 'F' 'Publicar as seis funções do servidor'
  foreach ($f in $script:FuncoesEquipe) {
    Invoke-Comando 'npx.cmd' @('supabase', 'functions', 'deploy', $f, '--use-api', "--remote=$Ref", '--yes') "A publicação da função $f falhou." | Out-Null
  }
  foreach ($f in $script:FuncoesPortal) {
    Invoke-Comando 'npx.cmd' @('supabase', 'functions', 'deploy', $f, '--use-api', '--no-verify-jwt', "--remote=$Ref", '--yes') "A publicação da função $f falhou." | Out-Null
  }
  Show-Ok 'seis funções publicadas.'
}

function Set-VariaveisFuncoes([string]$Ref, [string]$Endereco) {
  Show-Passo 'V' 'Ligar as funções ao endereço do site'
  # 2 proxies é obrigatório no Supabase Cloud: com 1, o limite do formulário público não funcionava no piloto.
  foreach ($v in @("APP_ALLOWED_ORIGINS=$Endereco", "TEAM_ADMIN_SITE_URL=$Endereco", 'APP_TRUSTED_PROXY_HOPS=2')) {
    $nome = $v.Split('=')[0]
    Invoke-Comando 'npx.cmd' @('supabase', 'secrets', 'set', $v, "--remote=$Ref", '--yes') "Não foi possível gravar $nome." | Out-Null
  }
  Show-Ok 'variáveis das funções gravadas.'
}

# Configuração da API, do login e do e-mail do projeto (antes, Partes 2.2, 3, 6.2 e 6.3 do manual), gravada
# pelo CLI a partir de um arquivo temporário. A senha de app vai só no ambiente do CLI.
# O limite de e-mails por hora fica no padrão do Supabase para SMTP próprio (decisão de 14/12/2026).
function Set-ConfigLogin([string]$Ref, [string]$Endereco, [string]$Gmail, [string]$Remetente, [string]$SenhaApp) {
  Show-Passo 'L' 'Configurar o login e o e-mail'
  if (-not (Test-Gmail $Gmail) -or -not (Test-Nome $Remetente) -or $Endereco -cnotmatch '^https://[a-z0-9-]+\.pages\.dev\z') {
    Stop-Instalacao 'Os dados de login e e-mail não têm o formato esperado. Nada foi gravado.'
  }
  $pasta = Join-Path ([System.IO.Path]::GetTempPath()) ('campuspet-config-' + [guid]::NewGuid().ToString('N'))
  New-Item -ItemType Directory -Path (Join-Path $pasta 'supabase') -Force | Out-Null
  $site = ConvertTo-TomlTexto $Endereco
  $retornos = (ConvertTo-TomlTexto "$Endereco/convite") + ', ' + (ConvertTo-TomlTexto "$Endereco/redefinir-senha")
  $usuario = ConvertTo-TomlTexto $Gmail
  $remetenteToml = ConvertTo-TomlTexto $Remetente.Trim()
  $config = @"
project_id = "campuspet-instalacao"

[api]
enabled = true
schemas = ["public"]
extra_search_path = ["public", "extensions"]
max_rows = 1000

[realtime]
enabled = false

[auth]
site_url = $site
additional_redirect_urls = [$retornos]
jwt_expiry = 900
enable_signup = false
minimum_password_length = 10
password_requirements = "letters_digits"

[auth.email]
enable_confirmations = true

[auth.email.smtp]
enabled = true
host = "smtp.gmail.com"
port = 587
user = $usuario
pass = "env(CAMPUSPET_SMTP_PASS)"
admin_email = $usuario
sender_name = $remetenteToml

[auth.hook.custom_access_token]
enabled = true
uri = "pg-functions://postgres/app_private/auth_access_token_hook"
"@
  [System.IO.File]::WriteAllText((Join-Path $pasta 'supabase\config.toml'), $config, (New-Object System.Text.UTF8Encoding($false)))
  $ambiente = @{ CAMPUSPET_SMTP_PASS = (Format-SenhaApp $SenhaApp) }
  try {
    Write-Linha "> npx.cmd supabase config push --remote=$Ref --yes" 'DarkGray'
    $r = Invoke-Processo 'npx.cmd' @('supabase', 'config', 'push', "--remote=$Ref", '--yes', '--agent', 'no', '--workdir', $pasta) -Ambiente $ambiente
    if ($r.Codigo -ne 0) { Stop-Instalacao 'Não foi possível gravar a configuração de login e e-mail no Supabase.' }
    Write-Linha "> npx.cmd supabase config diff --remote=$Ref" 'DarkGray'
    $d = Invoke-Processo 'npx.cmd' @('supabase', 'config', 'diff', "--remote=$Ref", '--agent', 'no', '--workdir', $pasta) -Ambiente $ambiente
    $m = [regex]::Match($d.Texto, '(\d+) update')
    if ($d.Codigo -ne 0 -or -not $m.Success -or $m.Groups[1].Value -ne '0') {
      Stop-Instalacao 'A configuração de login e e-mail não ficou como devia no Supabase. Tente de novo.'
    }
  } finally { Remove-Item -Recurse -Force $pasta -ErrorAction SilentlyContinue }
  Show-Ok 'login seguro e e-mail configurados.'
}

# Cria o primeiro gestor e envia o convite.
function New-Gestor([string]$Ref, [string]$Endereco, [string]$Nome, [string]$Email, [string]$ChaveSecreta) {
  Show-Passo 'G' 'Criar o primeiro gestor'
  $url = "https://$Ref.supabase.co"
  if ($env:INSTALADOR_TESTE_URL_SUPABASE) { $url = Get-UrlTeste }
  $ambiente = @{ SUPABASE_URL = $url; SUPABASE_SERVICE_ROLE_KEY = $ChaveSecreta; SITE_URL = $Endereco }
  # O e-mail e o nome são dados pessoais: ficam fora do registro da janela, que o Copiar detalhes copia.
  Write-Linha '> node scripts/admin/bootstrap-manager.mjs --email (e-mail do gestor)' 'DarkGray'
  $r = Invoke-Processo 'node' @('scripts/admin/bootstrap-manager.mjs', '--email', $Email, '--name', $Nome) -Ambiente $ambiente -Silencioso
  $j = ConvertFrom-SaidaJson $r.Texto
  if ($r.Codigo -ne 0 -or $null -eq $j -or -not ($j.PSObject.Properties.Name -contains 'status')) {
    $motivo = ([regex]::Match($r.Texto, 'Erro: (.*)')).Groups[1].Value
    foreach ($dado in @($Email, $Nome) | Where-Object { $_ }) { $motivo = $motivo.Replace($dado, '(dado do gestor)') }
    if ($motivo -match 'convite recusado') {
      Stop-Instalacao "O Supabase não conseguiu enviar o convite ($motivo). Confira o Gmail do sistema e a senha de app e tente de novo."
    }
    if ($motivo -match 'já possui gestor') {
      Stop-Instalacao 'Este projeto já tem um gestor, com outro e-mail. Entre com a conta dele; novas pessoas são convidadas pela gestão de equipe, no próprio sistema.'
    }
    Stop-Instalacao "Não foi possível criar o gestor. $motivo"
  }
  Show-Ok 'gestor criado; convite enviado para o e-mail informado.'
  return $j
}

# --- Cloudflare ---------------------------------------------------------------------

function Connect-Cloudflare {
  Show-Passo 'C1' 'Entrar na Cloudflare'
  $script:ContasUsadas = $true
  Show-Instrucao 'Preparando a ferramenta da Cloudflare. Na primeira vez, ela é baixada da internet e pode levar alguns minutos.'
  $v = Get-Saida 'npx.cmd' @($script:Wrangler, '--version') -Silencioso -Limite 900
  if ($v.Codigo -ne 0) { Stop-Instalacao 'Não foi possível baixar a ferramenta da Cloudflare. Confira a internet e tente de novo.' }
  $w = Get-Saida 'npx.cmd' @($script:Wrangler, 'whoami') -Silencioso -Limite 120
  if ($w.Codigo -eq 0 -and $w.Texto -notmatch 'not authenticated') { Show-Ok 'já conectado à Cloudflare.'; return }
  Show-Instrucao 'O navegador vai abrir na página da Cloudflare. Entre na sua conta e clique em Allow. Ela deve pedir só as permissões de conta, usuário e Pages; se pedir dezenas, clique em Deny e peça ajuda técnica. Depois de clicar em Allow, volte a esta janela: ela continua sozinha.'
  Write-Linha "> npx.cmd $($script:Wrangler) login" 'DarkGray'
  # Sem janela preta: o login só abre o navegador e espera a autorização. A saída tem o link de
  # autorização desta tentativa e não vai para os detalhes; ele só aparece como botão na janela,
  # para o caso de o navegador não abrir sozinho.
  $mostrarLink = {
    param($Saida)
    if (-not $script:Tela -or $script:Tela.LinkPagina.Visible) { return }
    $m = [regex]::Match($Saida, 'https://dash\.cloudflare\.com/oauth2/auth\?\S+(?=\s)')
    if ($m.Success) { & $script:Tela.Pagina $m.Value }
  }
  try { $r = Invoke-Processo 'npx.cmd' @($script:Wrangler, 'login', '--scopes', 'account:read', 'user:read', 'pages:write') -Silencioso -Limite 300 -AoAndar $mostrarLink }
  finally { if ($script:Tela) { & $script:Tela.Pagina '' } }
  $w = Get-Saida 'npx.cmd' @($script:Wrangler, 'whoami') -Silencioso -Limite 120
  if ($r.Codigo -ne 0 -or $w.Codigo -ne 0 -or $w.Texto -match 'not authenticated') {
    Stop-Instalacao 'A Cloudflare não recebeu a autorização a tempo. Entre na sua conta em dash.cloudflare.com, no navegador, e depois clique em Tentar de novo: a página de autorização abre outra vez. Se ela não abrir sozinha, use o link que aparece nesta janela.'
  }
  Show-Ok 'conectado à Cloudflare.'
}

# Endereço real do site: a Cloudflare acrescenta letras ao nome se ele já for usado por outra pessoa.
# Devolve '' se o projeto não existe e $null se a lista não pôde ser lida.
function Get-EnderecoSite([string]$Site) {
  $l = Get-Saida 'npx.cmd' @($script:Wrangler, 'pages', 'project', 'list', '--json') -SoSaidaPadrao -Silencioso
  if ($l.Codigo -ne 0) { return $null }
  $lista = Get-ListaJson $l.Texto @('projects')
  if ($null -eq $lista) { return $null }
  $p = @($lista | Where-Object { $_.'Project Name' -eq $Site } | Select-Object -First 1)
  if ($p.Count -eq 0) { return '' }
  $dominio = @(([string]$p[0].'Project Domains') -split '[,\s]+' | Where-Object { $_ -match '^[a-z0-9-]+\.pages\.dev$' } | Select-Object -First 1)
  if ($dominio.Count -eq 0) { return $null }
  return "https://$($dominio[0])"
}

function New-ProjetoSite([string]$Site) {
  Show-Passo 'C2' 'Criar o projeto do site na Cloudflare'
  $endereco = Get-EnderecoSite $Site
  if ($null -eq $endereco) { Stop-Instalacao 'Não foi possível listar os projetos da Cloudflare.' }
  if ($endereco) { Show-Ok "o projeto $Site já existe."; return $endereco }
  Invoke-Comando 'npx.cmd' @($script:Wrangler, 'pages', 'project', 'create', $Site, '--production-branch', 'main') "Não foi possível criar o projeto $Site na Cloudflare. Tente de novo com outro nome para o site." | Out-Null
  $endereco = Get-EnderecoSite $Site
  if (-not $endereco) { Stop-Instalacao "O projeto $Site foi criado, mas a Cloudflare não informou o endereço dele. Tente de novo." }
  Show-Ok "projeto criado: $endereco"
  return $endereco
}

# Só para os testes automáticos do instalador: aponta o site e o gestor para um Supabase
# local. Só vale com endereço local e com o npx trocado pelo dublê dos testes; fora disso, para.
function Get-UrlTeste {
  $npx = (Get-Command 'npx.cmd' -ErrorAction SilentlyContinue | Select-Object -First 1).Source
  $dubles = $env:INSTALADOR_TESTE_DUBLES
  $local = $env:INSTALADOR_TESTE_URL_SUPABASE -match '^http://(127\.0\.0\.1|localhost):\d+$'
  $comDuble = $dubles -and $npx -and ([System.IO.Path]::GetFullPath((Split-Path $npx)).TrimEnd('\') -eq [System.IO.Path]::GetFullPath($dubles).TrimEnd('\'))
  if (-not ($local -and $comDuble)) {
    Stop-Instalacao 'A variável INSTALADOR_TESTE_URL_SUPABASE é só para testes e está definida neste computador. Apague-a e abra o instalador de novo.'
  }
  Show-Aviso "TESTE: usando o Supabase local $($env:INSTALADOR_TESTE_URL_SUPABASE), com o npx trocado pelo dublê."
  return $env:INSTALADOR_TESTE_URL_SUPABASE
}

# Confere a chave dentro do site gerado: uma só, igual à do projeto e aceita pelo Supabase.
function Test-ChaveNoSite([string]$Pasta, [string]$Chave, [string]$UrlProjeto) {
  $achadas = @(Get-ChildItem $Pasta -Recurse -File | Select-String -Pattern 'sb_publishable_[A-Za-z0-9_-]+' -AllMatches | ForEach-Object { $_.Matches } | ForEach-Object { $_.Value } | Sort-Object -Unique)
  $status = 0
  if ($achadas.Count -eq 1) {
    try { $status = (Invoke-WebRequest "$UrlProjeto/auth/v1/settings" -Headers @{ apikey = $achadas[0] } -UseBasicParsing).StatusCode }
    catch { if ($_.Exception.Response) { $status = [int]$_.Exception.Response.StatusCode } }
  }
  return [pscustomobject]@{ Quantidade = $achadas.Count; Igual = (($achadas.Count -eq 1) -and ($achadas[0] -ceq $Chave)); Status = $status }
}

function Publish-Site([string]$Ref, [string]$Site, [string]$Chave) {
  Show-Passo 'P1' 'Gerar o site'
  $url = "https://$Ref.supabase.co"
  if ($env:INSTALADOR_TESTE_URL_SUPABASE) { $url = Get-UrlTeste }
  Invoke-Comando 'npm.cmd' @('run', 'build') 'A geração do site falhou.' -Ambiente @{ VITE_SUPABASE_URL = $url; VITE_SUPABASE_PUBLISHABLE_KEY = $Chave } | Out-Null

  Show-Passo 'P2' 'Conferir a chave antes de publicar'
  $t = Test-ChaveNoSite (Join-Path $script:Raiz 'dist') $Chave $url
  Write-Linha "Chaves no site: $($t.Quantidade); igual à do projeto: $($t.Igual); resposta do Supabase: $($t.Status)"
  if ($t.Quantidade -ne 1 -or -not $t.Igual -or $t.Status -ne 200) { Stop-Instalacao 'A chave do site não confere com a do projeto. Nada foi publicado. Tente de novo; se repetir, peça ajuda técnica.' }
  Show-Ok 'chave conferida.'

  Show-Passo 'P3' 'Publicar o site'
  Invoke-Comando 'npx.cmd' @($script:Wrangler, 'pages', 'deploy', 'dist', '--project-name', $Site, '--branch', 'main', '--commit-dirty=true') 'A publicação do site falhou.' | Out-Null
  Show-Ok 'site publicado.'
}

# --- Dados para guardar ---------------------------------------------------------------

function Get-VersaoSistema {
  $versao = (Get-Content (Join-Path $script:Raiz 'package.json') -Raw -Encoding UTF8 | ConvertFrom-Json).version
  $commit = (Invoke-Processo 'git' @('rev-parse', '--short', 'HEAD') -Silencioso -SoSaidaPadrao).Texto.Trim()
  if ($commit -match '^[0-9a-f]{7,}$') { return "$versao (commit $commit)" }
  return $versao
}

# Arquivo de texto com o que a pessoa precisa guardar. Não tem senhas nem chaves.
# Mostra só o começo do e-mail, para o arquivo de dados não guardar o endereço inteiro de uma
# pessoa: "maria.silva@exemplo.org" vira "ma***@exemplo.org". Dá para reconhecer a conta sem expô-la.
function Get-EmailMascarado([string]$Email) {
  $partes = $Email.Split('@')
  if ($partes.Count -ne 2) { return '***' }
  $n = [Math]::Min(2, [Math]::Max(1, $partes[0].Length - 1))
  return $partes[0].Substring(0, $n) + '***@' + $partes[1]
}

function Save-DadosInstalacao([hashtable]$D, [string]$NomeSistema, [string[]]$Pendentes = @()) {
  $agora = Get-Date -Format 'dd/MM/yyyy HH:mm'
  $backup = ''
  if ($Pendentes.Count -gt 0) {
    $backup = "`r`nAntes do primeiro backup, reinicie o computador: o Windows ainda não reconhece $($Pendentes -join ', ').`r`n"
  }
  $texto = @"
$NomeSistema - dados da instalação
Guarde este arquivo. Ele não tem senhas nem chaves.

Instalado em: $agora
Versão: $(Get-VersaoSistema)
Pasta do sistema: $script:Raiz

Endereço do sistema (site): $($D.endereco)
Projeto no Supabase: $($D.projeto) (ref $($D.ref))
Painel do Supabase: https://supabase.com/dashboard/project/$($D.ref)
Projeto do site na Cloudflare: $($D.site)
E-mail que envia as mensagens do sistema: $($D.gmail)
Primeiro gestor: $(Get-EmailMascarado $D.gestor_email) (e-mail do convite, mostrado em parte)

Senhas (não estão aqui; guarde no gerenciador de senhas):
- a senha da conta Google do sistema e a senha de app criada para ele;
- as senhas das contas no Supabase e na Cloudflare;
- a senha de gestor, escolhida por você ao abrir o convite.

Próximos passos:
1. Abra o e-mail de convite enviado para $(Get-EmailMascarado $D.gestor_email). Se não estiver
   na caixa de entrada, confira o spam. Clique no link e escolha a sua senha.
2. Entre no sistema e siga a parte "Primeiro acesso" do manual para configurar a instituição.
$backup
Para fazer um backup: dê dois cliques em Backup.cmd, nesta pasta (docs/20-manual-backup.md).
Para atualizar o sistema: faça um backup antes e dê dois cliques em Atualizar.cmd, nesta pasta.

Segurança: ao terminar, o instalador sai das contas do Supabase e da Cloudflare neste
computador. A próxima atualização pede para entrar de novo.
"@
  Set-Content -Path $script:ArquivoDados -Value $texto -Encoding UTF8
}
