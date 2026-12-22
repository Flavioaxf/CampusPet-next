<#
  Desinstalação: tira do computador o que o instalador colocou, com escolha do que remover.
  Ver docs/19-manual-instalacao.md, Parte 7.

  Para quem usa: dê dois cliques em Desinstalar.cmd, na pasta do sistema.

  Só mexe neste computador. O site, o banco de dados e as contas na internet continuam como estão,
  e a pasta do sistema não é apagada: ela pode ter backups e os dados da instalação.
#>
. (Join-Path $PSScriptRoot 'comum.ps1')
. (Join-Path $PSScriptRoot 'janela.ps1')

$etapas = @(
  @{ Id = 'contas'; Nome = 'Sair das contas neste computador' },
  @{ Id = 'bibliotecas'; Nome = 'Bibliotecas do sistema' },
  @{ Id = 'programas'; Nome = 'Programas do computador' }
)
$notas = @{
  node = 'Roda o instalador e as atualizações.'
  git = 'Baixa as versões novas do sistema. Se você o instalou só para isso (Parte 3 do manual), pode marcar.'
  docker = 'Só para o backup. Remover apaga também tudo o que você criou nele, inclusive de outros projetos.'
  rclone = 'Só para o backup.'
  '7z' = 'Só para o backup. É ele que abre os pacotes de backup.'
}
$bibliotecas = @('node_modules', 'dist') | ForEach-Object { Join-Path $script:Raiz $_ }

# A pasta de desenvolvimento do projeto não é uma instalação: ali, só os programas aparecem.
function Get-ItensRemover {
  $registro = Read-RegistroProgramas
  $itens = @()
  if (@($bibliotecas | Where-Object { Test-Path $_ }).Count -gt 0) {
    $itens += @{ Id = 'bibliotecas'; Nome = 'Bibliotecas do sistema'; Nota = 'Arquivos baixados na instalação, dentro desta pasta. O instalador baixa de novo, se precisar.'; Marcado = (Test-Path $script:ArquivoEstado) }
  }
  foreach ($p in $script:Programas) {
    if (-not (Test-Programa $p)) { continue }
    $origem = if ($registro.ContainsKey($p.Comando)) { $registro[$p.Comando] } else { 'desconhecida' }
    $quem = switch ($origem) {
      'instalado' { 'Instalado com o sistema.' }
      'existia' { 'Já estava no computador antes do sistema.' }
      default { 'Não há registro de quem instalou.' }
    }
    $itens += @{ Id = $p.Comando; Nome = ($p.Nome -replace ' \(backup\)$', ''); Nota = "$quem $($notas[$p.Comando])"; Marcado = ($origem -eq 'instalado') }
  }
  return , $itens
}

function Invoke-Desinstalacao([string[]]$Escolhidos) {
  $falhas = @(); $removidos = @()
  # Antes dos programas: sair das contas depende do Node.js.
  Set-Etapa 'contas' 'andamento'
  $saiu = $true
  if ((Test-Path (Join-Path $script:Raiz 'node_modules\.package-lock.json')) -and (Get-Command 'npx.cmd' -ErrorAction SilentlyContinue)) {
    try { $saiu = Disconnect-Contas } catch { if ($script:Tela.Cancelado) { throw }; $saiu = $false }
  }
  Set-Etapa 'contas' $(if ($saiu) { 'ok' } else { 'erro' })

  Set-Etapa 'bibliotecas' 'andamento'
  $ok = $true
  if ($Escolhidos -contains 'bibliotecas') {
    Show-Passo 'B' 'Remover as bibliotecas do sistema'
    foreach ($pasta in $bibliotecas) {
      if (-not (Test-Path $pasta)) { continue }
      # O rmdir não segue junções nem para em caminhos longos, ao contrário do Remove-Item do 5.1.
      [void](Invoke-Processo 'cmd.exe' @('/d', '/c', 'rmdir', '/s', '/q', $pasta) -Silencioso)
      if (Test-Path $pasta) { $ok = $false }
    }
    if ($ok) { $removidos += 'Bibliotecas do sistema'; Show-Ok 'bibliotecas removidas.' } else { $falhas += 'Bibliotecas do sistema' }
  }
  Set-Etapa 'bibliotecas' $(if ($ok) { 'ok' } else { 'erro' })

  Set-Etapa 'programas' 'andamento'
  $ok = $true
  foreach ($p in @($script:Programas | Where-Object { $_.Comando -in $Escolhidos })) {
    $nomeCurto = $p.Nome -replace ' \(backup\)$', ''
    Show-Passo 'P' "Remover $nomeCurto"
    Show-Instrucao 'Uma janela preta vai abrir. O Windows pode pedir permissão de administrador: se nada aparecer, procure um ícone piscando na barra de tarefas.'
    Write-Linha "> winget uninstall --id $($p.Winget)" 'DarkGray'
    $r = Invoke-Processo 'winget' @('uninstall', '--id', $p.Winget, '--exact', '--source', 'winget') -Visivel
    if ($r.Codigo -eq 0) { $removidos += $nomeCurto; Show-Ok "$nomeCurto removido." }
    else { $ok = $false; $falhas += $nomeCurto; Show-Aviso "o winget terminou com o código $($r.Codigo) ao remover $nomeCurto." }
  }
  Set-Etapa 'programas' $(if ($ok) { 'ok' } else { 'erro' })
  return @{ Removidos = $removidos; Falhas = $falhas; Saiu = $saiu }
}

$nome = Get-NomeSistema
[void](Start-Tela 'Desinstalação' $etapas)
$itens = Get-ItensRemover
$escolhidos = Show-Remover $itens
if ($null -eq $escolhidos) { exit 0 }
$nomes = @($itens | Where-Object { $_.Id -in $escolhidos } | ForEach-Object { $_.Nome })
$lista = if ($nomes.Count) { "Vai ser removido deste computador: $($nomes -join ', ')." } else { 'Nenhum programa vai ser removido.' }
$texto = "$lista`r`n`r`nO computador também sai das contas do Supabase e da Cloudflare, se estiver conectado a elas."
if (-not (Confirm-Pergunta 'Remover agora?' $texto 'O site e os dados na internet continuam funcionando. Remover programas não pode ser desfeito daqui: seria preciso instalar de novo.')) { exit 0 }

try {
  $script:Tela.Ocupado = $true
  $r = Invoke-Desinstalacao $escolhidos
} catch {
  $script:Tela.Ocupado = $false
  Write-Linha "PAROU: $($_.Exception.Message)" 'Red'
  if ($script:Tela.Form.Visible) {
    [void](Show-Erro "$($_.Exception.Message) O que já foi removido não volta. Para continuar, abra o Desinstalar.cmd de novo." -Dica 'Se o erro se repetir, clique em Copiar detalhes e envie para quem ajuda você.')
  }
  exit 1
}
$script:Tela.Ocupado = $false
$passos = @()
if ($r.Falhas.Count) { $passos += "Não foi possível remover: $($r.Falhas -join ', '). Remova pelo Windows, em Configurações, Aplicativos, Aplicativos instalados." }
if (-not $r.Saiu) { $passos += 'Não foi possível sair das contas neste computador: veja no manual de instalação, Parte 4.3, como sair.' }
$passos += 'Se não for mais usar o sistema neste computador, guarde o arquivo DADOS-DA-INSTALACAO.txt e os backups em outro lugar e apague a pasta do sistema.'
$passos += 'O site e o banco de dados continuam no ar. Para apagá-los também, veja no manual de instalação, Parte 7.'
Show-Fim $(if ($r.Falhas.Count) { 'Desinstalação terminada, com pendências' } else { 'Desinstalação concluída' }) @(
  @{ Rotulo = 'Removido'; Valor = $(if ($r.Removidos.Count) { $r.Removidos -join ', ' } else { 'nada' }) },
  @{ Rotulo = 'Pasta do sistema'; Valor = $script:Raiz }
) $passos '' $script:Raiz 'Abrir a pasta' 'Resumo'
$script:Tela.Form.Close()
exit 0
