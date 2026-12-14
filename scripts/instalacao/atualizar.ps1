<#
  Atualização do sistema para uma versão nova. Ver docs/19-manual-instalacao.md.
  FAÇA UM BACKUP ANTES (docs/20-manual-backup.md).

  Para quem atualiza: dê dois cliques em Atualizar.cmd, na pasta do sistema.

  Baixa a versão nova e atualiza o banco, as funções e o site, em seguida e sem pausa: enquanto só
  um estiver atualizado, algumas telas podem recusar envios. As chaves do projeto são lidas pela
  conta conectada; nada é digitado além da confirmação.

  -SemJanela: tudo no terminal, para testes.
#>
param([switch]$SemJanela)

. (Join-Path $PSScriptRoot 'comum.ps1')
. (Join-Path $PSScriptRoot 'janela.ps1')

$etapas = @(
  @{ Id = 'baixar'; Nome = 'Baixar a versão nova' },
  @{ Id = 'bibliotecas'; Nome = 'Bibliotecas do sistema' },
  @{ Id = 'contas'; Nome = 'Entrar no Supabase e na Cloudflare' },
  @{ Id = 'banco'; Nome = 'Banco de dados' },
  @{ Id = 'funcoes'; Nome = 'Funções do servidor' },
  @{ Id = 'site'; Nome = 'Site' }
)
$script:EtapaAtual = $null

function Start-Etapa([string]$Id) {
  if ($script:EtapaAtual) { Set-Etapa $script:EtapaAtual 'ok' }
  $script:EtapaAtual = $Id
  Set-Etapa $Id 'andamento'
}

function Invoke-Atualizacao {
  $script:EtapaAtual = $null
  Start-Etapa 'baixar'
  Test-Pasta
  $estado = Read-Estado
  $ref = Get-EstadoValor $estado 'ref'
  $site = Get-EstadoValor $estado 'site'
  if (-not (Test-Ref $ref) -or -not (Test-NomeSite $site)) {
    Stop-Instalacao 'Não achei os dados da instalação (arquivo .instalacao.json) nesta pasta. Abra o Atualizar.cmd na pasta onde o sistema foi instalado.'
  }
  foreach ($p in @($script:Programas | Where-Object { $_.Essencial })) {
    if (-not (Test-Programa $p)) { Stop-Instalacao "O $($p.Nome) não foi encontrado neste computador. Abra o Instalar.cmd uma vez: ele instala o que falta e não repete o resto." }
  }
  Invoke-Comando 'git' @('pull', '--ff-only') 'Não foi possível baixar a versão nova. Se alguém alterou arquivos nesta pasta, peça ajuda técnica.' | Out-Null

  Start-Etapa 'bibliotecas'
  Install-Bibliotecas -Sempre

  Start-Etapa 'contas'
  $projetos = Connect-Supabase
  $p = @($projetos | Where-Object { $_.Ref -eq $ref })
  if ($p.Count -eq 0) { Stop-Instalacao "A conta do Supabase conectada não tem o projeto $ref, desta instalação. Entre com a conta certa e tente de novo." }
  $nomeProjeto = $p[0].Nome
  Connect-Cloudflare

  Start-Etapa 'banco'
  $chaves = Get-ChavesProjeto $ref
  Update-Banco $ref $nomeProjeto 'Depois de confirmar, o banco, as funções e o site são atualizados em seguida. Esta é a única confirmação.'

  Start-Etapa 'funcoes'
  # Publicar uma função que não mudou não causa problema.
  Publish-Funcoes $ref

  Start-Etapa 'site'
  $endereco = Get-EnderecoSite $site
  if (-not $endereco) { Stop-Instalacao "Não achei o projeto $site na conta da Cloudflare conectada. Entre com a conta certa e tente de novo." }
  Publish-Site $ref $site $chaves.Publicavel
  Set-Etapa 'site' 'ok'
  $script:EtapaAtual = $null
  return @{ Endereco = $endereco; Projeto = "$nomeProjeto ($ref)" }
}

# --- Execução ------------------------------------------------------------------------

$nome = Get-NomeSistema
if (-not $SemJanela) {
  [void](Start-Tela 'Atualização' $etapas)
  $escolha = Show-Inicio "Atualizar o $nome" 'O atualizador baixa a versão nova e atualiza o banco, as funções e o site. Leva de 5 a 15 minutos. Avise a equipe: durante a atualização, algumas telas podem recusar envios.' @(
    'um backup feito agora, pelo manual de backup;',
    'as contas no Supabase e na Cloudflare usadas na instalação.'
  ) 'Se o navegador ou uma janela preta abrirem, siga o que eles pedem; esta janela mostra o que fazer em cada momento.' 'Atualizar' 'Fiz o backup antes desta atualização'
  if ($escolha -ne 'comecar') { exit 0 }
  Show-Pagina 'progresso'
}
else {
  Write-Host "Atualização do $nome" -ForegroundColor Cyan
  if (-not (Confirm-Pergunta 'Você fez o backup antes desta atualização')) { Write-Host 'Faça o backup antes de atualizar.'; exit 1 }
}

while ($true) {
  try {
    if ($script:Tela) { $script:Tela.Ocupado = $true }
    $resultado = Invoke-Atualizacao
    if ($script:Tela) { $script:Tela.Ocupado = $false }
    break
  } catch {
    $ex = $_.Exception
    if ($ex.Data['campuspet']) { $mensagem = $ex.Message }
    else { $mensagem = "Erro inesperado: $($ex.Message) ($($_.InvocationInfo.ScriptName | Split-Path -Leaf):$($_.InvocationInfo.ScriptLineNumber))" }
    if ($script:EtapaAtual) { Set-Etapa $script:EtapaAtual 'erro' }
    Write-Linha ''
    Write-Linha "PAROU: $mensagem" 'Red'
    if (-not $script:Tela) {
      Write-Host 'Corrija o problema e rode de novo. O que já foi feito é conferido e não se repete.' -ForegroundColor Red
      exit 1
    }
    $script:Tela.Ocupado = $false
    if (-not $script:Tela.Form.Visible) { Exit-SemContas 1 }
    $escolha = Show-Erro $mensagem
    if ($escolha -ne 'tentar') { Exit-SemContas 1 }
    Reset-Etapas
    Show-Pagina 'progresso'
  }
}

$saiu = $false
if ($script:Tela) {
  $script:Tela.Ocupado = $true
  try { $saiu = Disconnect-Contas } catch { $saiu = $false }
  $script:Tela.Ocupado = $false
}
Write-Linha ''
Write-Linha '=== Atualização concluída ===' 'Green'
Write-Linha "Endereço do sistema: $($resultado.Endereco)"
if ($script:Tela) {
  Show-Fim 'Atualização concluída' @(
    @{ Rotulo = 'Endereço do sistema'; Valor = $resultado.Endereco; Link = $true },
    @{ Rotulo = 'Projeto no Supabase'; Valor = $resultado.Projeto }
  ) @(
    'Abra o sistema e recarregue a página.',
    'Se aparecer Nova versão disponível, toque em Atualizar. Avise a equipe para fazer o mesmo.',
    (Get-PassoContas $saiu)
  ) '' $resultado.Endereco
  $script:Tela.Form.Close()
}
exit 0
