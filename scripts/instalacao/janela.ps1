# Janela para digitar os dados do projeto. Usada por instalar.ps1 e atualizar.ps1.
# Só pede dados que não são segredo; as senhas continuam no terminal.

function Show-JanelaDados {
  param([string]$Titulo, [string]$Ref, [string]$Site, [switch]$PedirSite)

  Add-Type -AssemblyName System.Windows.Forms
  Add-Type -AssemblyName System.Drawing
  [System.Windows.Forms.Application]::EnableVisualStyles()

  $fonte = New-Object System.Drawing.Font('Segoe UI', 10)
  $fonteAjuda = New-Object System.Drawing.Font('Segoe UI', 9)
  $vermelho = [System.Drawing.Color]::FromArgb(165, 64, 36)

  $form = New-Object System.Windows.Forms.Form
  $form.Text = $Titulo
  $form.Font = $fonte
  $form.AutoScaleMode = 'Dpi'
  $form.FormBorderStyle = 'FixedDialog'
  $form.MaximizeBox = $false
  $form.MinimizeBox = $false
  $form.StartPosition = 'CenterScreen'
  $form.ClientSize = New-Object System.Drawing.Size(620, 10)
  $form.TopMost = $true

  $y = 16
  $intro = New-Object System.Windows.Forms.Label
  $intro.Text = 'Copie cada dado do painel do Supabase (supabase.com) e cole aqui. Nenhum destes dados é senha.'
  $intro.SetBounds(16, $y, 588, 40)
  $form.Controls.Add($intro)
  $y += 48

  $campos = @{}
  function Add-Campo([string]$Chave, [string]$Rotulo, [string]$Ajuda, [string]$Valor) {
    $l = New-Object System.Windows.Forms.Label
    $l.Text = $Rotulo
    $l.Font = New-Object System.Drawing.Font('Segoe UI', 10, [System.Drawing.FontStyle]::Bold)
    $l.SetBounds(16, $script:yJanela, 588, 22)
    $form.Controls.Add($l)
    $t = New-Object System.Windows.Forms.TextBox
    $t.Text = $Valor
    $t.SetBounds(16, $script:yJanela + 24, 588, 26)
    $form.Controls.Add($t)
    $a = New-Object System.Windows.Forms.Label
    $a.Text = $Ajuda
    $a.Font = $fonteAjuda
    $a.ForeColor = [System.Drawing.Color]::DimGray
    $a.SetBounds(16, $script:yJanela + 54, 588, 34)
    $form.Controls.Add($a)
    $e = New-Object System.Windows.Forms.Label
    $e.Font = $fonteAjuda
    $e.ForeColor = $vermelho
    $e.SetBounds(16, $script:yJanela + 88, 588, 20)
    $form.Controls.Add($e)
    $campos[$Chave] = @{ Caixa = $t; Erro = $e }
    $script:yJanela += 116
  }

  $script:yJanela = $y
  Add-Campo 'ref' 'Ref do projeto' 'No painel: Project Settings (engrenagem) → General → Project ID → botão Copy. São 20 letras minúsculas. Imagens 15 e 16 do manual.' $Ref
  if ($PedirSite) {
    Add-Campo 'site' 'Nome do site' 'Você escolhe: letras minúsculas, números e hífen. Vira o endereço do site. Exemplo: campuspet-abc vira https://campuspet-abc.pages.dev' $Site
  }
  Add-Campo 'chave' 'Chave publicável' 'No painel: Project Settings → API Keys → Publishable key → botão de copiar. Começa com sb_publishable_. Não use a chave secreta. Imagens 17 e 18.' ''
  $y = $script:yJanela

  $ok = New-Object System.Windows.Forms.Button
  $ok.Text = 'Começar'
  $ok.SetBounds(384, $y, 108, 34)
  $cancelar = New-Object System.Windows.Forms.Button
  $cancelar.Text = 'Cancelar'
  $cancelar.SetBounds(500, $y, 104, 34)
  $cancelar.DialogResult = 'Cancel'
  $form.Controls.AddRange(@($ok, $cancelar))
  $form.AcceptButton = $ok
  $form.CancelButton = $cancelar
  $form.ClientSize = New-Object System.Drawing.Size(620, ($y + 50))

  $ok.Add_Click({
      $tudoCerto = $true
      $regras = @(
        @{ Chave = 'ref'; Teste = { param($v) Test-Ref $v }; Msg = 'A ref tem 20 letras minúsculas, sem espaços. Copie de novo pelo botão Copy.' },
        @{ Chave = 'site'; Teste = { param($v) Test-NomeSite $v }; Msg = 'Use só letras minúsculas, números e hífen, sem espaços e sem hífen no começo ou no fim.' },
        @{ Chave = 'chave'; Teste = { param($v) Test-ChavePublicavel $v }; Msg = 'A chave publicável começa com sb_publishable_. Copie de novo, sem acrescentar nada.' }
      )
      foreach ($r in $regras) {
        if (-not $campos.ContainsKey($r.Chave)) { continue }
        $c = $campos[$r.Chave]
        $c.Caixa.Text = $c.Caixa.Text.Trim()
        if (& $r.Teste $c.Caixa.Text) { $c.Erro.Text = '' } else { $c.Erro.Text = $r.Msg; $tudoCerto = $false }
      }
      if ($tudoCerto) { $form.DialogResult = 'OK'; $form.Close() }
    })

  $resultado = $form.ShowDialog()
  if ($resultado -ne 'OK') { return $null }
  $saida = @{ Ref = $campos['ref'].Caixa.Text; Chave = $campos['chave'].Caixa.Text; Site = $Site }
  if ($PedirSite) { $saida.Site = $campos['site'].Caixa.Text }
  $form.Dispose()
  return $saida
}

function Show-JanelaFim([string]$Texto) {
  Add-Type -AssemblyName System.Windows.Forms
  [void][System.Windows.Forms.MessageBox]::Show($Texto, 'CampusPet', 'OK', 'Information')
}
