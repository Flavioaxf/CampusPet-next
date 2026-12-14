# Janelas do instalador: dados do projeto e mensagem final. Usadas por instalar.ps1 e atualizar.ps1.
# Só pedem dados que não são segredo; as senhas continuam no terminal.
# Nome e ícone vêm do próprio sistema (src/lib/product.tsx e public/icons), para acompanhar uma troca de nome.

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()

function New-Cor([string]$Hex) { return [System.Drawing.ColorTranslator]::FromHtml($Hex) }
$script:CorFundo = New-Cor '#faf8f1'
$script:CorCartao = New-Cor '#ffffff'
$script:CorBorda = New-Cor '#e6dfd3'
$script:CorTexto = New-Cor '#1f1a17'
$script:CorAjuda = New-Cor '#6b625b'
$script:CorMarca = New-Cor '#a54024'
$script:CorMarcaEscura = New-Cor '#7d2f1a'
$script:CorErro = New-Cor '#b42318'
$script:CorOk = New-Cor '#2f7a4b'

function Get-NomeSistema {
  $arquivo = Join-Path $script:Raiz 'src\lib\product.tsx'
  if (Test-Path $arquivo) {
    $m = [regex]::Match((Get-Content $arquivo -Raw -Encoding UTF8), "PRODUCT_NAME\s*=\s*'([^']+)'")
    if ($m.Success) { return $m.Groups[1].Value }
  }
  return 'CampusPet'
}

function New-Fonte([float]$Tamanho, [string]$Estilo = 'Regular', [string]$Familia = 'Segoe UI') {
  return New-Object System.Drawing.Font($Familia, $Tamanho, [System.Drawing.FontStyle]$Estilo)
}

# Retângulo de cantos arredondados, para desenhar cartões, campos e botões.
function New-Arredondado([System.Drawing.RectangleF]$R, [float]$Raio) {
  $p = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $Raio * 2
  $p.AddArc($R.X, $R.Y, $d, $d, 180, 90)
  $p.AddArc($R.Right - $d, $R.Y, $d, $d, 270, 90)
  $p.AddArc($R.Right - $d, $R.Bottom - $d, $d, $d, 0, 90)
  $p.AddArc($R.X, $R.Bottom - $d, $d, $d, 90, 90)
  $p.CloseFigure()
  return $p
}

# Painel que se desenha como cartão arredondado. Tag: @{ Fundo; Borda; Raio }
function New-Cartao([int]$X, [int]$Y, [int]$L, [int]$A, $Fundo, $Borda, [float]$Raio = 10) {
  $c = New-Object System.Windows.Forms.Panel
  $c.SetBounds($X, $Y, $L, $A)
  $c.BackColor = [System.Drawing.Color]::Transparent
  $c.Tag = @{ Fundo = $Fundo; Borda = $Borda; Raio = $Raio }
  $c.Add_Paint({
      param($s, $e)
      $e.Graphics.SmoothingMode = 'AntiAlias'
      $r = New-Object System.Drawing.RectangleF(0.5, 0.5, ($s.Width - 1.5), ($s.Height - 1.5))
      $p = New-Arredondado $r $s.Tag.Raio
      $b = New-Object System.Drawing.SolidBrush($s.Tag.Fundo)
      $e.Graphics.FillPath($b, $p)
      $caneta = New-Object System.Drawing.Pen($s.Tag.Borda, 1.2)
      $e.Graphics.DrawPath($caneta, $p)
      $b.Dispose(); $caneta.Dispose(); $p.Dispose()
    })
  return $c
}

function New-Rotulo([string]$Texto, [int]$X, [int]$Y, [int]$L, [int]$A, $Fonte, $Cor) {
  $rotulo = New-Object System.Windows.Forms.Label
  $rotulo.Text = $Texto
  $rotulo.Font = $Fonte
  $rotulo.ForeColor = $Cor
  $rotulo.BackColor = [System.Drawing.Color]::Transparent
  $rotulo.SetBounds($X, $Y, $L, $A)
  return $rotulo
}

# Botão plano arredondado, na cor da marca (principal) ou com contorno (secundário).
function New-Botao([string]$Texto, [int]$X, [int]$Y, [int]$L, [switch]$Principal) {
  $b = New-Object System.Windows.Forms.Button
  $b.Text = $Texto
  $b.SetBounds($X, $Y, $L, 40)
  $b.FlatStyle = 'Flat'
  $b.FlatAppearance.BorderSize = 0
  $b.Cursor = [System.Windows.Forms.Cursors]::Hand
  $b.Font = New-Fonte 10.5 'Bold'
  $b.Tag = @{ Principal = [bool]$Principal; Sobre = $false }
  $b.BackColor = $script:CorFundo
  $b.FlatAppearance.MouseOverBackColor = $script:CorFundo
  $b.FlatAppearance.MouseDownBackColor = $script:CorFundo
  $b.Add_MouseEnter({ param($s, $e) $s.Tag.Sobre = $true; $s.Invalidate() })
  $b.Add_MouseLeave({ param($s, $e) $s.Tag.Sobre = $false; $s.Invalidate() })
  $b.Add_Paint({
      param($s, $e)
      $g = $e.Graphics
      $g.SmoothingMode = 'AntiAlias'
      $g.Clear($s.Parent.BackColor)
      $r = New-Object System.Drawing.RectangleF(0.5, 0.5, ($s.Width - 1.5), ($s.Height - 1.5))
      $p = New-Arredondado $r 8
      if ($s.Tag.Principal) {
        $cor = if ($s.Tag.Sobre) { $script:CorMarcaEscura } else { $script:CorMarca }
        $pincel = New-Object System.Drawing.SolidBrush($cor)
        $g.FillPath($pincel, $p); $pincel.Dispose()
        $corTexto = [System.Drawing.Color]::White
      } else {
        $fundo = if ($s.Tag.Sobre) { New-Cor '#f1ebe1' } else { $script:CorCartao }
        $pincel = New-Object System.Drawing.SolidBrush($fundo)
        $g.FillPath($pincel, $p); $pincel.Dispose()
        $caneta = New-Object System.Drawing.Pen($script:CorBorda, 1.2)
        $g.DrawPath($caneta, $p); $caneta.Dispose()
        $corTexto = $script:CorTexto
      }
      [System.Windows.Forms.TextRenderer]::DrawText($g, $s.Text, $s.Font, [System.Drawing.Rectangle]::new(0, 0, $s.Width, $s.Height), $corTexto, ([System.Windows.Forms.TextFormatFlags]'HorizontalCenter, VerticalCenter'))
      $p.Dispose()
    })
  return $b
}

# Faixa do alto: ícone, nome do sistema e subtítulo.
function Add-Cabecalho($Form, [string]$Subtitulo) {
  $faixa = New-Object System.Windows.Forms.Panel
  $faixa.SetBounds(0, 0, $Form.ClientSize.Width, 96)
  $faixa.BackColor = $script:CorMarca
  $faixa.Anchor = 'Top, Left, Right'
  $icone = Join-Path $script:Raiz 'public\icons\icon-192.png'
  if (Test-Path $icone) {
    $img = New-Object System.Windows.Forms.PictureBox
    $img.Image = [System.Drawing.Image]::FromFile($icone)
    $img.SizeMode = 'Zoom'
    $img.SetBounds(28, 18, 60, 60)
    $img.BackColor = [System.Drawing.Color]::Transparent
    $faixa.Controls.Add($img)
  }
  $faixa.Controls.Add((New-Rotulo (Get-NomeSistema) 104 16 480 40 (New-Fonte 21 'Bold') ([System.Drawing.Color]::White)))
  $faixa.Controls.Add((New-Rotulo $Subtitulo 106 56 480 24 (New-Fonte 10.5) (New-Cor '#f6e3d9')))
  $Form.Controls.Add($faixa)
}

function New-Janela([string]$Titulo, [int]$Altura) {
  $form = New-Object System.Windows.Forms.Form
  $form.Text = $Titulo
  $form.Font = New-Fonte 10
  $form.AutoScaleMode = 'Dpi'
  $form.FormBorderStyle = 'FixedSingle'
  $form.MaximizeBox = $false
  $form.StartPosition = 'CenterScreen'
  $form.BackColor = $script:CorFundo
  $form.ClientSize = New-Object System.Drawing.Size(640, $Altura)
  $form.TopMost = $true
  $favicon = Join-Path $script:Raiz 'public\icons\favicon-32.png'
  if (Test-Path $favicon) {
    $bmp = New-Object System.Drawing.Bitmap($favicon)
    $form.Icon = [System.Drawing.Icon]::FromHandle($bmp.GetHicon())
  }
  return $form
}

function Show-JanelaDados {
  param([string]$Titulo, [string]$Ref, [string]$Site, [switch]$PedirSite)

  $nome = Get-NomeSistema
  $campos = @(
    @{ Chave = 'ref'; Titulo = 'Ref do projeto'; Valor = $Ref
      Ajuda = 'No painel do Supabase: Project Settings (engrenagem) → General → Project ID → botão Copy. São 20 letras minúsculas. Imagens 15 e 16 do manual.'
      Teste = { param($v) Test-Ref $v }; Erro = 'A ref tem 20 letras minúsculas, sem espaços. Copie de novo pelo botão Copy.' }
  )
  if ($PedirSite) {
    $campos += @{ Chave = 'site'; Titulo = 'Nome do site'; Valor = $Site
      Ajuda = 'Você escolhe. Use letras minúsculas, números e hífen. Ele vira o endereço: campuspet-abc fica https://campuspet-abc.pages.dev'
      Teste = { param($v) Test-NomeSite $v }; Erro = 'Use só letras minúsculas, números e hífen, sem espaços e sem hífen no começo ou no fim.' }
  }
  $campos += @{ Chave = 'chave'; Titulo = 'Chave publicável'; Valor = ''
    Ajuda = 'No painel: Project Settings → API Keys → Publishable key → botão de copiar. Começa com sb_publishable_. Nunca use a chave secreta. Imagens 17 e 18.'
    Teste = { param($v) Test-ChavePublicavel $v }; Erro = 'A chave publicável começa com sb_publishable_. Copie de novo, sem acrescentar nada.' }

  $alturaCartao = 168
  $topo = 96 + 76
  $altura = $topo + $campos.Count * ($alturaCartao + 14) + 76
  $form = New-Janela "$nome - $Titulo" $altura
  Add-Cabecalho $form $Titulo

  $form.Controls.Add((New-Rotulo 'Copie cada dado do painel do Supabase (supabase.com) e cole aqui. Nenhum destes dados é senha: as senhas são pedidas depois, no terminal.' 28 112 584 44 (New-Fonte 10) $script:CorTexto))

  $y = $topo
  $n = 1
  foreach ($c in $campos) {
    $cartao = New-Cartao 24 $y 592 $alturaCartao $script:CorCartao $script:CorBorda 12
    # Número do passo num círculo da cor da marca.
    $circulo = New-Object System.Windows.Forms.Label
    $circulo.SetBounds(18, 16, 30, 30)
    $circulo.Text = "$n"
    $circulo.BackColor = [System.Drawing.Color]::Transparent
    $circulo.Font = New-Fonte 11 'Bold'
    $circulo.Add_Paint({
        param($s, $e)
        $e.Graphics.SmoothingMode = 'AntiAlias'
        $e.Graphics.Clear($script:CorCartao)
        $p = New-Object System.Drawing.SolidBrush($script:CorMarca)
        $e.Graphics.FillEllipse($p, 0, 0, ($s.Width - 1), ($s.Height - 1)); $p.Dispose()
        [System.Windows.Forms.TextRenderer]::DrawText($e.Graphics, $s.Text, $s.Font, [System.Drawing.Rectangle]::new(0, 0, $s.Width, $s.Height), [System.Drawing.Color]::White, ([System.Windows.Forms.TextFormatFlags]'HorizontalCenter, VerticalCenter'))
      })
    $cartao.Controls.Add($circulo)
    $cartao.Controls.Add((New-Rotulo $c.Titulo 60 18 500 26 (New-Fonte 12 'Bold') $script:CorTexto))

    # Campo de texto dentro de uma moldura arredondada que muda de cor com o foco e o erro.
    $moldura = New-Cartao 60 50 512 38 $script:CorCartao $script:CorBorda 8
    $caixa = New-Object System.Windows.Forms.TextBox
    $caixa.BorderStyle = 'None'
    $caixa.Font = New-Fonte 11.5 'Regular' 'Consolas'
    $caixa.BackColor = $script:CorCartao
    $caixa.ForeColor = $script:CorTexto
    $caixa.SetBounds(12, 9, 488, 22)
    $caixa.Text = $c.Valor
    $caixa.Add_Enter({ param($s, $e) if ($s.Parent.Tag.Borda -ne $script:CorErro) { $s.Parent.Tag.Borda = $script:CorMarca }; $s.Parent.Invalidate() })
    $caixa.Add_Leave({ param($s, $e) if ($s.Parent.Tag.Borda -ne $script:CorErro) { $s.Parent.Tag.Borda = $script:CorBorda }; $s.Parent.Invalidate() })
    $moldura.Controls.Add($caixa)
    $cartao.Controls.Add($moldura)

    $cartao.Controls.Add((New-Rotulo $c.Ajuda 60 94 516 34 (New-Fonte 9) $script:CorAjuda))
    $erro = New-Rotulo '' 60 126 516 38 (New-Fonte 9 'Bold') $script:CorErro
    $cartao.Controls.Add($erro)
    $form.Controls.Add($cartao)

    $c.Caixa = $caixa; $c.Moldura = $moldura; $c.Aviso = $erro
    $y += $alturaCartao + 14
    $n++
  }

  $cancelar = New-Botao 'Cancelar' 372 ($y + 14) 108
  $cancelar.DialogResult = 'Cancel'
  $ok = New-Botao 'Continuar' 492 ($y + 14) 124 -Principal
  $form.Controls.AddRange(@($cancelar, $ok))
  $form.AcceptButton = $ok
  $form.CancelButton = $cancelar

  $ok.Add_Click({
      $tudoCerto = $true
      foreach ($c in $campos) {
        $c.Caixa.Text = $c.Caixa.Text.Trim()
        if (& $c.Teste $c.Caixa.Text) {
          $c.Aviso.Text = ''
          $c.Moldura.Tag.Borda = $script:CorBorda
        } else {
          $c.Aviso.Text = "⚠  $($c.Erro)"
          $c.Moldura.Tag.Borda = $script:CorErro
          if ($tudoCerto) { $c.Caixa.Focus() | Out-Null }
          $tudoCerto = $false
        }
        $c.Moldura.Invalidate()
      }
      if ($tudoCerto) { $form.DialogResult = 'OK'; $form.Close() }
    })

  $form.Add_Shown({ $form.Activate(); $vazio = @($campos | Where-Object { -not $_.Caixa.Text })[0]; if ($vazio) { $vazio.Caixa.Focus() | Out-Null } })
  $resultado = $form.ShowDialog()
  $saida = $null
  if ($resultado -eq 'OK') {
    $saida = @{ Site = $Site }
    foreach ($c in $campos) {
      switch ($c.Chave) { 'ref' { $saida.Ref = $c.Caixa.Text } 'site' { $saida.Site = $c.Caixa.Text } 'chave' { $saida.Chave = $c.Caixa.Text } }
    }
  }
  $form.Dispose()
  return $saida
}

# Mensagem final: o que foi feito e o que falta, com o endereço do site clicável.
function Show-JanelaFim {
  param([string]$Titulo, [string]$Endereco, [string[]]$Proximos)

  $altura = 96 + 150 + $Proximos.Count * 34 + 80
  $form = New-Janela "$(Get-NomeSistema) - $Titulo" $altura
  Add-Cabecalho $form $Titulo

  $cartao = New-Cartao 24 116 592 ($altura - 116 - 76) $script:CorCartao $script:CorBorda 12
  $cartao.Controls.Add((New-Rotulo '✓  Tudo certo nesta parte' 22 18 540 28 (New-Fonte 13 'Bold') $script:CorOk))
  $cartao.Controls.Add((New-Rotulo 'Site:' 24 56 50 24 (New-Fonte 10 'Bold') $script:CorTexto))
  $link = New-Object System.Windows.Forms.LinkLabel
  $link.Text = $Endereco
  $link.Font = New-Fonte 10
  $link.LinkColor = $script:CorMarca
  $link.ActiveLinkColor = $script:CorMarcaEscura
  $link.BackColor = [System.Drawing.Color]::Transparent
  $link.SetBounds(74, 56, 490, 24)
  $link.Add_LinkClicked({ param($s, $e) Start-Process $s.Text })
  $cartao.Controls.Add($link)
  $cartao.Controls.Add((New-Rotulo 'Agora, siga o manual:' 24 94 540 24 (New-Fonte 10 'Bold') $script:CorTexto))
  $y = 124
  foreach ($p in $Proximos) {
    $cartao.Controls.Add((New-Rotulo "•  $p" 30 $y 540 30 (New-Fonte 10) $script:CorTexto))
    $y += 34
  }
  $form.Controls.Add($cartao)

  $fechar = New-Botao 'Fechar' 508 ($altura - 60) 108 -Principal
  $fechar.DialogResult = 'OK'
  $form.Controls.Add($fechar)
  $form.AcceptButton = $fechar
  $form.CancelButton = $fechar
  [void]$form.ShowDialog()
  $form.Dispose()
}
