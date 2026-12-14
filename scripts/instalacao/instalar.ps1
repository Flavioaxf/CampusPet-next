<#
  Instalação do CampusPet, passo a passo, pelo caminho do piloto
  (Supabase Free + Cloudflare Pages). Ver docs/19-manual-instalacao.md.

  Como rodar, dentro da pasta baixada do GitHub (por exemplo C:\CampusPet):
    powershell -ExecutionPolicy Bypass -File .\scripts\instalacao\instalar.ps1

  O script não cria contas, não mexe no painel do Supabase e não cria a pessoa
  gestora: essas partes continuam no manual. Pode ser rodado de novo depois de
  um erro: o que já foi feito é conferido e não se repete.

  Os dados do projeto são pedidos numa janela. -SemJanela pede no terminal.
  -Simular mostra o que seria feito, sem instalar, entrar em contas nem publicar.
#>
param(
  [switch]$Simular,
  [switch]$SemJanela,
  [string]$Ref,
  [string]$Site,
  [string]$ChavePublicavel
)

. (Join-Path $PSScriptRoot 'comum.ps1')
. (Join-Path $PSScriptRoot 'janela.ps1')
$script:Simular = [bool]$Simular

Write-Host 'Instalação do CampusPet' -ForegroundColor Cyan
if ($script:Simular) { Show-Aviso 'modo de simulação: nada será instalado, publicado ou alterado.' }
Test-Pasta

# --- Programas -------------------------------------------------------------
Show-Passo '1' 'Programas do computador'
$programas = @(
  @{ Nome = 'Node.js'; Comando = 'node'; Winget = 'OpenJS.NodeJS.LTS' },
  @{ Nome = 'Git'; Comando = 'git'; Winget = 'Git.Git' },
  @{ Nome = 'Docker Desktop'; Comando = 'docker'; Winget = 'Docker.DockerDesktop' },
  @{ Nome = 'rclone (backup)'; Comando = 'rclone'; Winget = 'Rclone.Rclone' },
  @{ Nome = '7-Zip (backup)'; Comando = '7z'; Winget = '7zip.7zip' }
)
function Test-Programa($p) {
  if (Get-Command $p.Comando -ErrorAction SilentlyContinue) { return $true }
  if ($p.Comando -eq '7z') { return (Test-Path "$env:ProgramFiles\7-Zip\7z.exe") }
  return $false
}
$faltando = @($programas | Where-Object { -not (Test-Programa $_) })
foreach ($p in $programas) {
  if (Test-Programa $p) { Show-Ok "$($p.Nome) instalado." } else { Show-Aviso "$($p.Nome) não encontrado." }
}
if ($faltando.Count -gt 0) {
  if (-not (Get-Command winget -ErrorAction SilentlyContinue)) {
    Stop-Instalacao 'O winget (Instalador de Aplicativos do Windows) não foi encontrado. Atualize o "Instalador de Aplicativos" pela Microsoft Store.'
  }
  Write-Host 'Os programas que faltam serão instalados pelo winget. Leia e aceite os termos de cada um quando aparecerem. O Windows pode pedir permissão de administrador.'
  foreach ($p in $faltando) {
    Invoke-Comando 'winget' @('install', '--id', $p.Winget, '--exact', '--source', 'winget') "A instalação de $($p.Nome) falhou." -Efeito
  }
  Update-Caminhos
  if (-not $script:Simular) {
    $ainda = @($faltando | Where-Object { -not (Test-Programa $_) })
    if ($ainda.Count -gt 0) {
      Write-Host ''
      Show-Aviso "instalado, mas o Windows ainda não reconhece: $(($ainda | ForEach-Object { $_.Nome }) -join ', ')."
      Write-Host 'Reinicie o computador. Se o Docker Desktop foi instalado agora, abra-o uma vez, aceite os termos e espere ele dizer que está rodando.'
      Write-Host 'Depois abra o PowerShell, entre na pasta do sistema e rode o script de novo.'
      exit 0
    }
  }
}
if (-not $script:Simular) {
  $versao = (& node -v).Trim()
  if ($versao -notmatch '^v26\.') {
    Stop-Instalacao "O sistema precisa do Node.js 26; este computador tem $versao. Desinstale o Node.js pelo Windows (Configurações -> Aplicativos) e rode o script de novo."
  }
  Show-Ok "Node.js $versao."
}

# --- Bibliotecas -------------------------------------------------------------
Show-Passo '2' 'Bibliotecas do sistema'
if (Test-Path (Join-Path $script:Raiz 'node_modules\.package-lock.json')) { Show-Ok 'bibliotecas já instaladas.' }
else {
  Write-Host 'Isso leva alguns minutos.'
  Invoke-Comando 'npm.cmd' @('ci') 'A instalação das bibliotecas falhou. Confira a internet e rode o script de novo.' -Efeito
}

# --- Dados do projeto --------------------------------------------------------
Show-Passo '3' 'Dados do projeto (anote na folha de anotações)'
$estado = Read-Estado
if ($Ref -and -not (Test-Ref $Ref)) { Stop-Instalacao 'A ref informada não tem o formato certo (20 letras minúsculas).' }
if ($Site -and -not (Test-NomeSite $Site)) { Stop-Instalacao 'O nome do site informado não tem o formato certo.' }
if ($ChavePublicavel -and -not (Test-ChavePublicavel $ChavePublicavel)) { Stop-Instalacao 'A chave publicável informada não tem o formato certo.' }
if (-not $Ref -and $null -ne $estado -and (Test-Ref $estado.ref)) { $Ref = $estado.ref; $refAnterior = $true } else { $refAnterior = $false }
if (-not $Site -and $null -ne $estado -and (Test-NomeSite $estado.site)) { $Site = $estado.site }
if (-not $SemJanela -and (-not $Ref -or -not $Site -or -not $ChavePublicavel -or $refAnterior)) {
  Write-Host 'Uma janela foi aberta para você digitar os dados. Se ela não aparecer, procure na barra de tarefas.'
  $dados = Show-JanelaDados -Titulo 'CampusPet - dados do projeto' -Ref $Ref -Site $Site -PedirSite
  if ($null -eq $dados) { Stop-Instalacao 'Você cancelou a janela de dados. Nada foi alterado no projeto.' }
  $Ref = $dados.Ref; $Site = $dados.Site; $ChavePublicavel = $dados.Chave
}
if (-not $Ref) {
  $Ref = Read-Valor 'Ref do projeto (Project Settings -> General -> Project ID)' { param($v) Test-Ref $v } 'A ref tem 20 letras minúsculas, sem espaços. Copie de novo pelo botão Copy.'
}
if (-not $Site) {
  $Site = Read-Valor 'Nome do site (por exemplo campuspet-abc; vira o endereço campuspet-abc.pages.dev)' { param($v) Test-NomeSite $v } 'Use só letras minúsculas, números e hífen, sem espaços e sem hífen no começo ou no fim.'
}
if (-not $ChavePublicavel) {
  $ChavePublicavel = Read-Valor 'Chave publicável (Project Settings -> API Keys -> Publishable key; começa com sb_publishable_)' { param($v) Test-ChavePublicavel $v } 'A chave publicável começa com sb_publishable_. Copie de novo pelo botão de copiar, sem acrescentar nada. Não use a chave secreta.'
}
Save-Estado $Ref $Site
$enderecoSite = "https://$Site.pages.dev"
Show-Ok "projeto $Ref, site $enderecoSite."

# --- Banco -------------------------------------------------------------------
Show-Passo '4' 'Banco de dados'
Test-Docker
Connect-Supabase $Ref
Update-Banco
Close-RlsAutomatico

# --- Funções -----------------------------------------------------------------
Publish-Funcoes $Ref

# --- Site --------------------------------------------------------------------
Show-Passo '5' 'Site'
Connect-Cloudflare
New-ProjetoSite $Site
Publish-Site $Ref $Site $ChavePublicavel

# --- Variáveis das funções ---------------------------------------------------
Show-Passo '6' 'Ligar as funções ao endereço do site'
Invoke-Comando 'npx.cmd' @('supabase', 'secrets', 'set', "APP_ALLOWED_ORIGINS=$enderecoSite", "--remote=$Ref") 'Não foi possível gravar APP_ALLOWED_ORIGINS.' -Efeito
Invoke-Comando 'npx.cmd' @('supabase', 'secrets', 'set', "TEAM_ADMIN_SITE_URL=$enderecoSite", "--remote=$Ref") 'Não foi possível gravar TEAM_ADMIN_SITE_URL.' -Efeito
# 2 é obrigatório no Supabase Cloud: com 1, o limite do formulário público não funcionava no piloto.
Invoke-Comando 'npx.cmd' @('supabase', 'secrets', 'set', 'APP_TRUSTED_PROXY_HOPS=2', "--remote=$Ref") 'Não foi possível gravar APP_TRUSTED_PROXY_HOPS.' -Efeito
Show-Ok 'variáveis gravadas.'

Write-Host ''
Write-Host '=== Parte automática concluída ===' -ForegroundColor Green
Write-Host "Site: $enderecoSite (ainda vai dizer que o portal está desligado, o que é o esperado)."
Write-Host 'Agora, no painel do Supabase, siga o manual, nesta ordem:'
Write-Host '  - Parte 3: login e segurança das contas (antes de criar qualquer conta);'
Write-Host '  - Parte 6.2: endereços do login;'
Write-Host '  - Parte 6.3: e-mail (SMTP);'
Write-Host '  - Parte 7: primeira pessoa gestora;'
Write-Host '  - Parte 8: primeiro acesso.'
Write-Host 'A pasta .wrangler criada aqui pode ser apagada.'
if (-not $SemJanela -and -not $script:Simular) {
  Show-JanelaFim -Titulo 'Instalação: parte automática concluída' -Endereco $enderecoSite -Proximos @(
    'Parte 3: login e segurança das contas (antes de criar qualquer conta)',
    'Parte 6.2: endereços do login',
    'Parte 6.3: e-mail (SMTP)',
    'Parte 7: primeira pessoa gestora',
    'Parte 8: primeiro acesso'
  )
}
