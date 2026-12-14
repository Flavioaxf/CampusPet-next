<#
  Atualização do CampusPet para uma versão nova (Parte 9 do manual).
  FAÇA UM BACKUP ANTES (Parte 10 do manual).

  Como rodar, dentro da pasta do sistema (por exemplo C:\CampusPet):
    powershell -ExecutionPolicy Bypass -File .\scripts\instalacao\atualizar.ps1

  Banco e site são atualizados em seguida, sem pausa: enquanto só um estiver
  atualizado, algumas telas podem recusar envios.

  -SemJanela pede a chave publicável no terminal.
  -Simular mostra o que seria feito, sem baixar, alterar nem publicar.
#>
param(
  [switch]$Simular,
  [switch]$SemJanela,
  [string]$ChavePublicavel
)

. (Join-Path $PSScriptRoot 'comum.ps1')
. (Join-Path $PSScriptRoot 'janela.ps1')
$script:Simular = [bool]$Simular

Write-Host 'Atualização do CampusPet' -ForegroundColor Cyan
if ($script:Simular) { Show-Aviso 'modo de simulação: nada será baixado, alterado ou publicado.' }
Test-Pasta

$estado = Read-Estado
if ($null -eq $estado -or -not (Test-Ref $estado.ref) -or -not (Test-NomeSite $estado.site)) {
  Stop-Instalacao 'Não achei os dados da instalação (arquivo .instalacao.json). Rode o instalar.ps1 uma vez; ele confere o que já está feito e não repete.'
}
$Ref = $estado.ref
$Site = $estado.site
Write-Host "Projeto $Ref, site https://$Site.pages.dev"
if (-not (Confirm-Pergunta 'Você fez o backup (Parte 10 do manual) antes desta atualização')) {
  Stop-Instalacao 'Faça o backup antes de atualizar.'
}

Show-Passo '1' 'Baixar a versão nova'
Invoke-Comando 'git' @('pull', '--ff-only') 'Não foi possível baixar a versão nova. Se você alterou arquivos nesta pasta, peça ajuda técnica.' -Efeito
Invoke-Comando 'npm.cmd' @('ci') 'A instalação das bibliotecas falhou.' -Efeito

Show-Passo '2' 'Chave publicável do site'
if ($ChavePublicavel -and -not (Test-ChavePublicavel $ChavePublicavel)) { Stop-Instalacao 'A chave publicável informada não tem o formato certo.' }
if (-not $ChavePublicavel -and -not $SemJanela) {
  Write-Host 'Uma janela foi aberta para você colar a chave publicável.'
  $dados = Show-JanelaDados -Titulo 'CampusPet - atualização' -Ref $Ref -Site $Site
  if ($null -eq $dados) { Stop-Instalacao 'Você cancelou a janela. Nada foi alterado.' }
  if ($dados.Ref -ne $Ref) { Stop-Instalacao "A ref digitada ($($dados.Ref)) é diferente da instalação ($Ref). Nada foi alterado." }
  $ChavePublicavel = $dados.Chave
}
if (-not $ChavePublicavel) {
  $ChavePublicavel = Read-Valor 'Chave publicável (Project Settings -> API Keys -> Publishable key)' { param($v) Test-ChavePublicavel $v } 'A chave publicável começa com sb_publishable_. Copie de novo, sem acrescentar nada.'
}

Show-Passo '3' 'Banco de dados'
Test-Docker
Connect-Supabase $Ref
Update-Banco

Show-Passo '4' 'Funções do servidor'
Write-Host 'Publicar uma função que não mudou não causa problema.'
if (Confirm-Pergunta 'O aviso da versão nova menciona funções? Publicar as seis de novo') { Publish-Funcoes $Ref }

Show-Passo '5' 'Site'
Connect-Cloudflare
Publish-Site $Ref $Site $ChavePublicavel

Write-Host ''
Write-Host '=== Atualização concluída ===' -ForegroundColor Green
Write-Host "Abra https://$Site.pages.dev e recarregue a página. Se aparecer Nova versão disponível, toque em Atualizar."
if (-not $SemJanela -and -not $script:Simular) {
  Show-JanelaFim -Titulo 'Atualização concluída' -Endereco "https://$Site.pages.dev" -Proximos @(
    'Abra o site e recarregue a página',
    'Se aparecer Nova versão disponível, toque em Atualizar'
  )
}
