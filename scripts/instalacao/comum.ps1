# Funções usadas por instalar.ps1 e atualizar.ps1. Não rode este arquivo sozinho.
# Compatível com o Windows PowerShell 5.1, que vem no Windows.

Set-StrictMode -Version 2
$ErrorActionPreference = 'Stop'

$script:Raiz = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$script:Wrangler = 'wrangler@4.173.1'
$script:ArquivoEstado = Join-Path $script:Raiz '.instalacao.json'
$script:FuncoesEquipe = @('team-admin', 'animal-photos', 'financial-attachments')
# Só estas três recebem visitantes sem conta e por isso vão sem verificação de JWT.
$script:FuncoesPortal = @('portal-interest', 'portal-photos', 'institution-brand')
if (-not (Test-Path variable:script:Simular)) { $script:Simular = $false }

function Show-Passo([string]$Numero, [string]$Titulo) {
  Write-Host ''
  Write-Host "=== Passo $Numero - $Titulo ===" -ForegroundColor Cyan
}

function Show-Ok([string]$Texto) { Write-Host "OK: $Texto" -ForegroundColor Green }

function Show-Aviso([string]$Texto) { Write-Host "Atenção: $Texto" -ForegroundColor Yellow }

function Stop-Instalacao([string]$Texto) {
  Write-Host ''
  Write-Host "PAROU: $Texto" -ForegroundColor Red
  Write-Host 'Corrija o problema e rode o script de novo. O que já foi feito é conferido e não se repete.' -ForegroundColor Red
  exit 1
}

# Mostra o comando e o executa. Com -Efeito, na simulação só mostra.
function Invoke-Comando {
  param([string]$Programa, [string[]]$Argumentos, [string]$SeFalhar, [switch]$Efeito)
  Write-Host "> $Programa $($Argumentos -join ' ')" -ForegroundColor DarkGray
  if ($Efeito -and $script:Simular) { Write-Host '  (simulação: não executado)' -ForegroundColor DarkYellow; return }
  & $Programa @Argumentos
  if ($LASTEXITCODE -ne 0) { Stop-Instalacao $SeFalhar }
}

# Executa e devolve a saída (texto) e o código de saída, sem parar em caso de erro.
function Get-Saida {
  param([string]$Programa, [string[]]$Argumentos, [switch]$SoSaidaPadrao)
  $anterior = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'
  try {
    if ($SoSaidaPadrao) { $linhas = & $Programa @Argumentos 2>$null }
    else { $linhas = & $Programa @Argumentos 2>&1 | ForEach-Object { "$_" } }
    $codigo = $LASTEXITCODE
  } finally { $ErrorActionPreference = $anterior }
  return [pscustomobject]@{ Texto = (@($linhas) -join "`n"); Codigo = $codigo }
}

# Extrai o JSON de uma saída que pode ter outras linhas antes ou depois.
function ConvertFrom-SaidaJson([string]$Texto) {
  $inicio = $Texto.IndexOf('{')
  $fim = $Texto.LastIndexOf('}')
  if ($inicio -lt 0 -or $fim -le $inicio) { return $null }
  try { return ($Texto.Substring($inicio, $fim - $inicio + 1) | ConvertFrom-Json) } catch { return $null }
}

# Linhas de uma consulta "db query". O CLI responde uma lista JSON no modo normal (--agent no)
# e um objeto com "rows" quando detecta um agente. Devolve $null se a resposta não for lida.
function Get-LinhasConsulta([string]$Texto) {
  $t = $Texto.Trim()
  $i = $t.IndexOf('['); $o = $t.IndexOf('{')
  try {
    if ($i -ge 0 -and ($o -lt 0 -or $i -lt $o)) {
      $lista = $t.Substring($i, $t.LastIndexOf(']') - $i + 1) | ConvertFrom-Json
      return , @($lista | ForEach-Object { $_ })
    }
    $j = ConvertFrom-SaidaJson $t
    if ($null -ne $j -and ($j.PSObject.Properties.Name -contains 'rows')) { return , @($j.rows) }
  } catch { }
  return $null
}

# O CLI do Supabase pode terminar com código 0 e um erro dentro do JSON.
function Test-ErroJson($Json) {
  return ($null -eq $Json -or (($Json.PSObject.Properties.Name -contains '_tag') -and $Json._tag -eq 'Error'))
}

function Confirm-Pergunta([string]$Pergunta) {
  if ($script:Simular) { Write-Host "$Pergunta (S/N): S  (simulação)"; return $true }
  $resposta = Read-Host "$Pergunta (S/N)"
  return ($resposta.Trim() -match '^[sS]')
}

function Update-Caminhos {
  $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
}

function Test-Ref([string]$Valor) { return ($Valor -cmatch '^[a-z]{20}$') }
function Test-NomeSite([string]$Valor) { return ($Valor -cmatch '^[a-z0-9]([a-z0-9-]{0,56}[a-z0-9])?$') }
function Test-ChavePublicavel([string]$Valor) { return ($Valor -cmatch '^sb_publishable_[A-Za-z0-9_-]+$') }

function Read-Estado {
  if (Test-Path $script:ArquivoEstado) {
    try { return (Get-Content $script:ArquivoEstado -Raw | ConvertFrom-Json) } catch { return $null }
  }
  return $null
}

function Save-Estado([string]$Ref, [string]$Site) {
  if ($script:Simular) { return }
  # Só dados que não são segredo: a ref e o nome do site.
  [pscustomobject]@{ ref = $Ref; site = $Site } | ConvertTo-Json | Set-Content -Path $script:ArquivoEstado -Encoding UTF8
}

# Pergunta um valor e confere o formato até estar certo.
function Read-Valor([string]$Pergunta, [scriptblock]$Teste, [string]$Explicacao) {
  while ($true) {
    $valor = (Read-Host $Pergunta).Trim()
    if (& $Teste $valor) { return $valor }
    Show-Aviso $Explicacao
  }
}

function Test-Pasta {
  if ($script:Raiz -match 'OneDrive') {
    Stop-Instalacao "A pasta do sistema ($script:Raiz) está dentro do OneDrive. Mova para fora, por exemplo C:\CampusPet."
  }
  if (-not (Test-Path (Join-Path $script:Raiz 'supabase\migrations'))) {
    Stop-Instalacao "Não achei a pasta supabase\migrations em $script:Raiz. O script precisa estar dentro da pasta baixada do GitHub."
  }
  Set-Location $script:Raiz
}

function Test-Docker {
  if ($script:Simular) { return }
  while ($true) {
    $r = Get-Saida 'docker' @('info')
    if ($r.Codigo -eq 0) { return }
    Show-Aviso 'O Docker Desktop não está aberto. Abra o Docker Desktop, espere ele dizer que está rodando e tecle Enter aqui.'
    [void](Read-Host 'Enter para tentar de novo')
  }
}

function Connect-Supabase([string]$Ref) {
  Show-Passo 'S1' 'Entrar no Supabase'
  $lista = $null
  if (-not $script:Simular) { $lista = Get-Saida 'npx.cmd' @('supabase', 'projects', 'list', '--agent', 'no', '--output-format', 'json') -SoSaidaPadrao }
  if ($script:Simular -or $lista.Codigo -ne 0) {
    Write-Host 'O navegador vai abrir para você autorizar o acesso.'
    Invoke-Comando 'npx.cmd' @('supabase', 'login') 'Não foi possível entrar no Supabase.' -Efeito
    if (-not $script:Simular) { $lista = Get-Saida 'npx.cmd' @('supabase', 'projects', 'list', '--agent', 'no', '--output-format', 'json') -SoSaidaPadrao }
  }
  if (-not $script:Simular) {
    if ($lista.Codigo -ne 0) { Stop-Instalacao 'O Supabase não aceitou o acesso. Rode o script de novo e autorize no navegador.' }
    if ($lista.Texto -notmatch $Ref) { Stop-Instalacao "O projeto $Ref não aparece na sua conta do Supabase. Confira a ref (Project Settings -> General -> Project ID)." }
  }
  Show-Ok 'conta do Supabase com acesso ao projeto.'

  Show-Passo 'S2' 'Ligar a pasta ao projeto'
  $ligado = Join-Path $script:Raiz 'supabase\.temp\project-ref'
  if ((Test-Path $ligado) -and ((Get-Content $ligado -Raw).Trim() -eq $Ref)) { Show-Ok 'a pasta já está ligada a este projeto.'; return }
  Write-Host 'Quando pedir a senha, cole a SENHA DO BANCO (nada aparece enquanto você cola) e tecle Enter.'
  Invoke-Comando 'npx.cmd' @('supabase', 'link', '--project-ref', $Ref) 'Não foi possível ligar ao projeto. Confira a senha do banco.' -Efeito
  Show-Ok 'pasta ligada ao projeto.'
}

# Simulação, confirmação e criação das tabelas, como na Parte 2.4 do manual.
function Update-Banco {
  Show-Passo 'B1' 'Conferir o que muda no banco (simulação, não muda nada)'
  if ($script:Simular) {
    Invoke-Comando 'npx.cmd' @('supabase', 'db', 'push', '--remote', '--dry-run') '' -Efeito
    Invoke-Comando 'npx.cmd' @('supabase', 'db', 'push', '--remote', '--yes') '' -Efeito
    Invoke-Comando 'npx.cmd' @('supabase', 'migration', 'list', '--remote') '' -Efeito
    return
  }
  $r = Get-Saida 'npx.cmd' @('supabase', 'db', 'push', '--remote', '--dry-run', '--agent', 'no', '--output-format', 'json')
  $j = ConvertFrom-SaidaJson $r.Texto
  if ($r.Codigo -ne 0 -or (Test-ErroJson $j)) { Write-Host $r.Texto; Stop-Instalacao 'A simulação do banco falhou.' }
  if ($j.upToDate) { Show-Ok 'o banco já está em dia; nada a aplicar.' }
  else {
    Write-Host 'Projeto de destino:'
    Write-Host ($j.target | ConvertTo-Json -Compress)
    Write-Host 'Mudanças que serão aplicadas:'
    @($j.migrations) | ForEach-Object { Write-Host "  $_" }
    if (-not (Confirm-Pergunta 'O projeto de destino é o seu? Aplicar estas mudanças')) { Stop-Instalacao 'Você não confirmou o projeto. Nada foi aplicado.' }
    Show-Passo 'B2' 'Aplicar as mudanças no banco'
    Invoke-Comando 'npx.cmd' @('supabase', 'db', 'push', '--remote', '--yes') 'A aplicação das mudanças falhou.'
  }
  Show-Passo 'B3' 'Conferir as migrações'
  $l = Get-Saida 'npx.cmd' @('supabase', 'migration', 'list', '--remote', '--agent', 'no', '--output-format', 'json')
  $jl = ConvertFrom-SaidaJson $l.Texto
  if ($l.Codigo -ne 0 -or (Test-ErroJson $jl)) { Write-Host $l.Texto; Stop-Instalacao 'Não foi possível listar as migrações.' }
  $diferentes = @(@($jl.migrations) | Where-Object { -not $_.local -or -not $_.remote -or $_.local -ne $_.remote })
  if (@($jl.migrations).Count -eq 0 -or $diferentes.Count -gt 0) { Stop-Instalacao 'As migrações do computador e do projeto não batem. Peça ajuda técnica.' }
  Show-Ok "$(@($jl.migrations).Count) migrações iguais no computador e no projeto."
}

# Parte 2.5: fecha a função criada pelo RLS automático e confere.
function Close-RlsAutomatico {
  Show-Passo 'B4' 'Fechar a porta aberta pelo RLS automático'
  $argumentos = @('supabase', 'db', 'query', '--remote', '--yes', '--agent', 'no', '--output-format', 'json', '--file', (Join-Path $PSScriptRoot 'fechar-rls-auto.sql'))
  if ($script:Simular) { Invoke-Comando 'npx.cmd' $argumentos '' -Efeito; return }
  Write-Host "> npx.cmd $($argumentos -join ' ')" -ForegroundColor DarkGray
  $f = Get-Saida 'npx.cmd' $argumentos -SoSaidaPadrao
  # O sucesso responde "DO" (banco local) ou "[]" (Supabase Cloud); um erro vem em JSON.
  # O efeito é verificado logo abaixo, pela consulta de conferência.
  $jf = ConvertFrom-SaidaJson $f.Texto
  if ($f.Codigo -ne 0 -or ($null -ne $jf -and (Test-ErroJson $jf))) { Write-Host $f.Texto; Stop-Instalacao 'Não foi possível fechar a função rls_auto_enable.' }
  $c = Get-Saida 'npx.cmd' @('supabase', 'db', 'query', '--remote', '--read-only', '--agent', 'no', '--output-format', 'json', '--file', (Join-Path $PSScriptRoot 'conferir-rls-auto.sql')) -SoSaidaPadrao
  $linhas = Get-LinhasConsulta $c.Texto
  # A consulta agrega sem GROUP BY: devolve sempre uma linha, com aberta verdadeiro ou falso.
  $lida = $c.Codigo -eq 0 -and $null -ne $linhas -and $linhas.Count -eq 1 -and ($linhas[0].PSObject.Properties.Name -contains 'aberta') -and ($linhas[0].aberta -is [bool])
  if (-not $lida) { Write-Host $c.Texto; Stop-Instalacao 'Não foi possível conferir a função rls_auto_enable.' }
  if ($linhas[0].aberta) { Stop-Instalacao 'A função rls_auto_enable continua aberta para visitantes.' }
  Show-Ok 'a função rls_auto_enable não pode ser chamada por visitantes nem pela equipe.'
}

function Publish-Funcoes([string]$Ref) {
  Show-Passo 'F' 'Publicar as seis funções do servidor'
  foreach ($f in $script:FuncoesEquipe) {
    Invoke-Comando 'npx.cmd' @('supabase', 'functions', 'deploy', $f, '--use-api', "--remote=$Ref") "A publicação da função $f falhou." -Efeito
  }
  foreach ($f in $script:FuncoesPortal) {
    Invoke-Comando 'npx.cmd' @('supabase', 'functions', 'deploy', $f, '--use-api', '--no-verify-jwt', "--remote=$Ref") "A publicação da função $f falhou." -Efeito
  }
  Show-Ok 'seis funções publicadas.'
}

function Connect-Cloudflare {
  Show-Passo 'C1' 'Entrar na Cloudflare, com permissões mínimas'
  if (-not $script:Simular) {
    $w = Get-Saida 'npx.cmd' @($script:Wrangler, 'whoami')
    if ($w.Codigo -eq 0 -and $w.Texto -notmatch 'not authenticated') { Show-Ok 'já conectado à Cloudflare.'; return }
  }
  Write-Host 'O navegador vai abrir. Ele deve pedir SÓ as permissões de conta, usuário e Pages. Se pedir dezenas, cancele e avise.'
  Invoke-Comando 'npx.cmd' @($script:Wrangler, 'login', '--scopes', 'account:read', 'user:read', 'pages:write') 'Não foi possível entrar na Cloudflare.' -Efeito
}

function New-ProjetoSite([string]$Site) {
  Show-Passo 'C2' 'Criar o projeto do site na Cloudflare'
  if (-not $script:Simular) {
    $l = Get-Saida 'npx.cmd' @($script:Wrangler, 'pages', 'project', 'list')
    if ($l.Codigo -eq 0 -and $l.Texto -match "(^|[^a-z0-9-])$([regex]::Escape($Site))([^a-z0-9-]|$)") { Show-Ok "o projeto $Site já existe."; return }
  }
  Invoke-Comando 'npx.cmd' @($script:Wrangler, 'pages', 'project', 'create', $Site, '--production-branch', 'main') "Não foi possível criar o projeto $Site. Se o nome já for usado por outra pessoa, escolha outro." -Efeito
}

# Confere a chave dentro do site gerado (Parte 5.3).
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
  $env:VITE_SUPABASE_URL = "https://$Ref.supabase.co"
  # Só para os testes automáticos do instalador: aponta o site para um Supabase local. Só vale com
  # endereço local e com o npx trocado pelo dublê dos testes (INSTALADOR_TESTE_DUBLES), para que
  # nada seja publicado de verdade; fora disso, o script para.
  if ($env:INSTALADOR_TESTE_URL_SUPABASE) {
    $npx = (Get-Command 'npx.cmd' -ErrorAction SilentlyContinue | Select-Object -First 1).Source
    $dubles = $env:INSTALADOR_TESTE_DUBLES
    $local = $env:INSTALADOR_TESTE_URL_SUPABASE -match '^http://(127\.0\.0\.1|localhost):\d+$'
    $comDuble = $dubles -and $npx -and ([System.IO.Path]::GetFullPath((Split-Path $npx)).TrimEnd('\') -eq [System.IO.Path]::GetFullPath($dubles).TrimEnd('\'))
    if (-not ($local -and $comDuble)) {
      Stop-Instalacao 'A variável INSTALADOR_TESTE_URL_SUPABASE é só para testes e está definida neste computador. Apague-a (Remove-Item Env:INSTALADOR_TESTE_URL_SUPABASE) e rode o script de novo.'
    }
    Show-Aviso "TESTE: o site vai apontar para $($env:INSTALADOR_TESTE_URL_SUPABASE), com o npx trocado pelo dublê."
    $env:VITE_SUPABASE_URL = $env:INSTALADOR_TESTE_URL_SUPABASE
  }
  $env:VITE_SUPABASE_PUBLISHABLE_KEY = $Chave
  Invoke-Comando 'npm.cmd' @('run', 'build') 'A geração do site falhou.' -Efeito

  Show-Passo 'P2' 'Conferir a chave antes de publicar'
  if (-not $script:Simular) {
    $t = Test-ChaveNoSite (Join-Path $script:Raiz 'dist') $Chave $env:VITE_SUPABASE_URL
    Write-Host "Chaves no site: $($t.Quantidade); igual à que você colou: $($t.Igual); resposta do Supabase: $($t.Status)"
    if ($t.Quantidade -ne 1 -or -not $t.Igual -or $t.Status -ne 200) { Stop-Instalacao 'A chave do site não confere. Nada foi publicado. Copie a chave publicável de novo do painel (Project Settings -> API Keys).' }
    Show-Ok 'chave conferida.'
  }

  Show-Passo 'P3' 'Publicar o site'
  Invoke-Comando 'npx.cmd' @($script:Wrangler, 'pages', 'deploy', 'dist', '--project-name', $Site, '--branch', 'main') 'A publicação do site falhou.' -Efeito
  Show-Ok "site publicado em https://$Site.pages.dev"
}
