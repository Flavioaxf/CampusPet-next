<#
  Instalação do sistema pelo caminho do piloto (Supabase Free + Cloudflare Pages).
  Ver docs/19-manual-instalacao.md.

  Para quem instala: dê dois cliques em Instalar.cmd, na pasta baixada do GitHub.

  Antes, a pessoa cria as contas e o projeto no Supabase e a senha de app do Gmail. O instalador
  faz o resto: programas, banco, funções, site, configuração de login e e-mail e o convite da
  primeira pessoa gestora. Pode ser aberto de novo depois de um erro: o que já foi feito é
  conferido e não se repete.

  -SemJanela: tudo no terminal, para testes. Os dados vêm dos parâmetros e a senha de app da
  variável CAMPUSPET_SENHA_APP (ou é pedida no terminal).
#>
param(
  [switch]$SemJanela,
  [string]$Projeto,
  [string]$Site,
  [string]$Gmail,
  [string]$Remetente,
  [string]$GestoraNome,
  [string]$GestoraEmail
)

. (Join-Path $PSScriptRoot 'comum.ps1')
. (Join-Path $PSScriptRoot 'janela.ps1')

$etapas = @(
  @{ Id = 'programas'; Nome = 'Programas do computador' },
  @{ Id = 'bibliotecas'; Nome = 'Bibliotecas do sistema' },
  @{ Id = 'contas'; Nome = 'Entrar no Supabase e na Cloudflare' },
  @{ Id = 'dados'; Nome = 'Seus dados' },
  @{ Id = 'banco'; Nome = 'Banco de dados' },
  @{ Id = 'funcoes'; Nome = 'Funções do servidor' },
  @{ Id = 'site'; Nome = 'Site' },
  @{ Id = 'login'; Nome = 'Login seguro e e-mail' },
  @{ Id = 'gestora'; Nome = 'Primeira pessoa gestora' }
)
$script:Dados = $null
$script:EtapaAtual = $null

function Start-Etapa([string]$Id) {
  if ($script:EtapaAtual) { Set-Etapa $script:EtapaAtual 'ok' }
  $script:EtapaAtual = $Id
  Set-Etapa $Id 'andamento'
}

# Dados pela janela ou, sem ela, pelos parâmetros e pelo terminal.
function Get-DadosInstalacao([object[]]$Projetos, $Estado) {
  $atual = @{}
  foreach ($k in 'ref', 'site', 'gmail', 'remetente', 'gestora_nome', 'gestora_email') { $atual[$k] = Get-EstadoValor $Estado $k }
  $ativos = @($Projetos | Where-Object { $_.Status -eq 'ACTIVE_HEALTHY' })
  if ($script:Tela) {
    if ($ativos.Count -eq 0) {
      Stop-Instalacao 'A sua conta do Supabase não tem nenhum projeto ativo. Crie o projeto (Parte 2.1 do manual), espere ele ficar pronto e tente de novo.'
    }
    $d = Show-Dados $ativos $atual
    if ($null -eq $d) { Stop-Instalacao 'Você cancelou a janela de dados. Nada foi alterado no projeto.' }
    Show-Pagina 'progresso'
    return $d
  }
  $ref = Read-Valor 'Ref do projeto' { param($v) Test-Ref $v } 'A ref tem 20 letras minúsculas.' $(if ($Projeto) { $Projeto } else { $atual.ref })
  $p = @($ativos | Where-Object { $_.Ref -eq $ref })
  if ($p.Count -eq 0) { Stop-Instalacao "O projeto $ref não aparece entre os projetos ativos da sua conta do Supabase." }
  $senha = $env:CAMPUSPET_SENHA_APP
  if (-not $senha) {
    $seguro = Read-Host 'Senha de app do Gmail (16 letras)' -AsSecureString
    $senha = [System.Net.NetworkCredential]::new('', $seguro).Password
  }
  if (-not (Test-SenhaApp $senha)) { Stop-Instalacao 'A senha de app tem 16 letras.' }
  return @{
    ref = $ref; projeto = $p[0].Nome
    site = (Read-Valor 'Nome do site' { param($v) Test-NomeSite $v } 'Use letras minúsculas, números e hífen.' $(if ($Site) { $Site } else { $atual.site }))
    gmail = (Read-Valor 'Gmail do sistema' { param($v) Test-Gmail $v } 'Digite um endereço do Gmail.' $(if ($Gmail) { $Gmail } else { $atual.gmail }))
    senha_app = (Format-SenhaApp $senha)
    remetente = (Read-Valor 'Nome nos e-mails' { param($v) Test-Nome $v } 'Nome de 2 a 120 caracteres, sem símbolos.' $(if ($Remetente) { $Remetente } else { $atual.remetente }))
    gestora_nome = (Read-Valor 'Nome da pessoa gestora' { param($v) Test-Nome $v } 'Nome sem símbolos.' $(if ($GestoraNome) { $GestoraNome } else { $atual.gestora_nome }))
    gestora_email = (Read-Valor 'E-mail da pessoa gestora' { param($v) Test-Email $v } 'E-mail válido.' $(if ($GestoraEmail) { $GestoraEmail } else { $atual.gestora_email })).ToLowerInvariant()
  }
}

function Invoke-Instalacao {
  $script:EtapaAtual = $null
  Start-Etapa 'programas'
  Test-Pasta
  $pendentes = Install-Programas

  Start-Etapa 'bibliotecas'
  Install-Bibliotecas

  Start-Etapa 'contas'
  $projetos = Connect-Supabase
  Connect-Cloudflare

  Start-Etapa 'dados'
  $estado = Read-Estado
  if ($null -eq $script:Dados) {
    $d = Get-DadosInstalacao $projetos $estado
    # Antes de guardar os dados: se o projeto for recusado, a janela de dados volta na próxima tentativa.
    Assert-ProjetoNovo $d.ref $d.projeto (Get-EstadoValor $estado 'ref')
    $script:Dados = $d
  }
  $d = $script:Dados
  Save-Estado $d
  Show-Ok "projeto $($d.projeto) ($($d.ref)), site $($d.site)."

  Start-Etapa 'banco'
  $chaves = Get-ChavesProjeto $d.ref
  Update-Banco $d.ref $d.projeto 'Depois de confirmar, o instalador cria as tabelas, publica as funções e o site, configura o login e o e-mail e convida a pessoa gestora. Esta é a única confirmação.'
  Close-RlsAutomatico $d.ref

  Start-Etapa 'funcoes'
  Publish-Funcoes $d.ref

  Start-Etapa 'site'
  # Se o nome do site for recusado, a janela de dados volta na próxima tentativa.
  try { $d.endereco = New-ProjetoSite $d.site }
  catch { $script:Dados = $null; throw }
  Save-Estado $d
  Publish-Site $d.ref $d.site $chaves.Publicavel
  Set-VariaveisFuncoes $d.ref $d.endereco

  Start-Etapa 'login'
  Set-ConfigLogin $d.ref $d.endereco $d.gmail $d.remetente $d.senha_app

  Start-Etapa 'gestora'
  [void](New-Gestora $d.ref $d.endereco $d.gestora_nome $d.gestora_email $chaves.Secreta)
  Set-Etapa 'gestora' 'ok'
  $script:EtapaAtual = $null

  Save-DadosInstalacao $d (Get-NomeSistema) $pendentes
  return @{ Dados = $d; Pendentes = $pendentes }
}

# --- Execução ------------------------------------------------------------------------

$nome = Get-NomeSistema
if (-not $SemJanela) {
  [void](Start-Tela 'Instalação' $etapas)
  $escolha = Show-Inicio "Vamos instalar o $nome" 'O instalador prepara o computador, o banco de dados e o site e envia o convite para a primeira pessoa gestora. Leva de 15 a 30 minutos.' @(
    'as contas no Supabase e na Cloudflare (Parte 1.2 do manual);',
    'o projeto criado no Supabase (Parte 2.1);',
    'o Gmail do sistema e a senha de app dele, de 16 letras (Parte 1.1);',
    'o nome e o e-mail da primeira pessoa gestora.'
  ) 'Em alguns momentos o navegador ou uma janela preta vão abrir para você entrar nas contas ou aceitar termos. Siga o que eles pedem; esta janela mostra o que fazer em cada momento.'
  if ($escolha -ne 'comecar') { exit 0 }
  Show-Pagina 'progresso'
}
else { Write-Host "Instalação do $nome" -ForegroundColor Cyan }

while ($true) {
  try {
    if ($script:Tela) { $script:Tela.Ocupado = $true }
    $resultado = Invoke-Instalacao
    if ($script:Tela) { $script:Tela.Ocupado = $false }
    break
  } catch {
    $ex = $_.Exception
    if ($ex.Data['campuspet']) { $mensagem = $ex.Message }
    else { $mensagem = "Erro inesperado: $($ex.Message) ($($_.InvocationInfo.ScriptName | Split-Path -Leaf):$($_.InvocationInfo.ScriptLineNumber))" }
    $reiniciar = [bool]$ex.Data['reiniciar']
    if ($script:EtapaAtual) { Set-Etapa $script:EtapaAtual 'erro' }
    Write-Linha ''
    Write-Linha "PAROU: $mensagem" 'Red'
    if (-not $script:Tela) {
      Write-Host 'Corrija o problema e rode de novo. O que já foi feito é conferido e não se repete.' -ForegroundColor Red
      exit 1
    }
    $script:Tela.Ocupado = $false
    if (-not $script:Tela.Form.Visible) { Exit-SemContas 1 }
    $escolha = Show-Erro $mensagem -Reiniciar:$reiniciar
    if ($escolha -ne 'tentar') { Exit-SemContas 1 }
    Reset-Etapas
    Show-Pagina 'progresso'
  }
}

$d = $resultado.Dados
$passos = @(
  "Abra o e-mail de convite enviado para $($d.gestora_email). Se não estiver na caixa de entrada, confira o spam. Clique no link e escolha a sua senha.",
  'Entre no sistema e siga a parte Primeiro acesso do manual para configurar a instituição.'
)
if ($resultado.Pendentes.Count -gt 0) { $passos += "Antes do primeiro backup, reinicie o computador: o Windows ainda não reconhece $($resultado.Pendentes -join ', ')." }
if ($script:Tela) {
  $script:Tela.Ocupado = $true
  try { $saiu = Disconnect-Contas } catch { $saiu = $false }
  $script:Tela.Ocupado = $false
  $passos += Get-PassoContas $saiu
}
Write-Linha ''
Write-Linha '=== Instalação concluída ===' 'Green'
Write-Linha "Endereço do sistema: $($d.endereco)"
Write-Linha "Dados para guardar: $script:ArquivoDados"
if ($script:Tela) {
  Show-Fim 'Instalação concluída' @(
    @{ Rotulo = 'Endereço do sistema'; Valor = $d.endereco; Link = $true },
    @{ Rotulo = 'Projeto no Supabase'; Valor = "$($d.projeto) ($($d.ref))" },
    @{ Rotulo = 'Pessoa gestora'; Valor = $d.gestora_email }
  ) $passos $script:ArquivoDados $d.endereco
  $script:Tela.Form.Close()
}
exit 0
