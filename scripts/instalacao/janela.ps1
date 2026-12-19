# Janela do instalador e da atualização: boas-vindas, dados, andamento, confirmação, erro e fim.
# Nome e ícone vêm do próprio sistema (src/lib/product.tsx e public/icons), para acompanhar uma troca de nome.
#
# A janela não usa outra thread: enquanto um programa roda, o motor (comum.ps1) chama DoEvents,
# e a janela continua respondendo. $script:Tela guarda os controles e as funções que o motor chama.

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()
# Um erro dentro de um evento da janela (pintura, clique) vai para os detalhes, em vez de abrir a
# caixa de erro do Windows, que pararia a instalação esperando um clique.
[System.Windows.Forms.Application]::add_ThreadException({
    param($s, $e)
    try { Write-Linha "Erro na janela: $($e.Exception.Message)" 'Red' } catch { }
  })

function New-Cor([string]$Hex) { return [System.Drawing.ColorTranslator]::FromHtml($Hex) }
$script:CorFundo = New-Cor '#faf8f1'
$script:CorCartao = New-Cor '#ffffff'
$script:CorBorda = New-Cor '#e6dfd3'
$script:CorTexto = New-Cor '#1f1a17'
$script:CorAjuda = New-Cor '#6b625b'
$script:CorMarca = New-Cor '#a54024'
$script:CorMarcaEscura = New-Cor '#7d2f1a'
$script:CorMarcaClara = New-Cor '#f8ece6'
$script:CorErro = New-Cor '#b42318'
$script:CorErroClaro = New-Cor '#fdeceb'
$script:CorOk = New-Cor '#2f7a4b'
$script:CorOkClaro = New-Cor '#e9f5ee'
$script:CorAviso = New-Cor '#fff6dd'
$script:CorAvisoBorda = New-Cor '#e8c766'
$script:LarguraJanela = 720
$script:AlturaJanela = 660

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
  $rotulo.UseMnemonic = $false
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
  $b.Add_EnabledChanged({ param($s, $e) $s.Invalidate() })
  $b.Add_Paint({
      param($s, $e)
      $g = $e.Graphics
      $g.SmoothingMode = 'AntiAlias'
      $g.Clear($s.Parent.BackColor)
      if ($s.Parent.BackColor -eq [System.Drawing.Color]::Transparent) { $g.Clear($script:CorFundo) }
      $r = New-Object System.Drawing.RectangleF(0.5, 0.5, ($s.Width - 1.5), ($s.Height - 1.5))
      $p = New-Arredondado $r 8
      if ($s.Tag.Principal) {
        $cor = if (-not $s.Enabled) { New-Cor '#d9b8ad' } elseif ($s.Tag.Sobre) { $script:CorMarcaEscura } else { $script:CorMarca }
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

function New-Link([string]$Texto, [int]$X, [int]$Y, [int]$L, [int]$A, [scriptblock]$AoClicar) {
  $link = New-Object System.Windows.Forms.LinkLabel
  $link.Text = $Texto
  $link.Font = New-Fonte 10
  $link.LinkColor = $script:CorMarca
  $link.ActiveLinkColor = $script:CorMarcaEscura
  $link.BackColor = [System.Drawing.Color]::Transparent
  $link.UseMnemonic = $false
  $link.SetBounds($X, $Y, $L, $A)
  $link.Add_LinkClicked($AoClicar)
  return $link
}

# Círculo com número ou símbolo, desenhado na cor do estado.
function New-Circulo([string]$Texto, [int]$X, [int]$Y, [int]$Tamanho, [string]$Estado = 'numero') {
  $c = New-Object System.Windows.Forms.Label
  $c.SetBounds($X, $Y, $Tamanho, $Tamanho)
  $c.Text = $Texto
  $c.Font = New-Fonte ([Math]::Max(8, $Tamanho / 2.8)) 'Bold'
  $c.BackColor = [System.Drawing.Color]::Transparent
  $c.Tag = @{ Estado = $Estado; Numero = $Texto }
  $c.Add_Paint({
      param($s, $e)
      $g = $e.Graphics
      $g.SmoothingMode = 'AntiAlias'
      $fundoPai = if ($s.Tag.ContainsKey('Fundo')) { $s.Tag.Fundo } else { $script:CorCartao }
      $g.Clear($fundoPai)
      $r = New-Object System.Drawing.RectangleF(1, 1, ($s.Width - 3), ($s.Height - 3))
      switch ($s.Tag.Estado) {
        'ok' { $cor = $script:CorOk; $texto = '✓'; $cheio = $true }
        'erro' { $cor = $script:CorErro; $texto = '✕'; $cheio = $true }
        'andamento' { $cor = $script:CorMarca; $texto = $s.Tag.Numero; $cheio = $true }
        'espera' { $cor = (New-Cor '#c9bfb2'); $texto = $s.Tag.Numero; $cheio = $false }
        default { $cor = $script:CorMarca; $texto = $s.Tag.Numero; $cheio = $true }
      }
      if ($cheio) {
        $p = New-Object System.Drawing.SolidBrush($cor); $g.FillEllipse($p, $r); $p.Dispose()
        $corTexto = [System.Drawing.Color]::White
      } else {
        $caneta = New-Object System.Drawing.Pen($cor, 1.6); $g.DrawEllipse($caneta, $r); $caneta.Dispose()
        $corTexto = $script:CorAjuda
      }
      [System.Windows.Forms.TextRenderer]::DrawText($g, $texto, $s.Font, [System.Drawing.Rectangle]::new(0, 0, $s.Width, $s.Height), $corTexto, ([System.Windows.Forms.TextFormatFlags]'HorizontalCenter, VerticalCenter'))
    })
  return $c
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
  $faixa.Controls.Add((New-Rotulo (Get-NomeSistema) 104 16 560 40 (New-Fonte 21 'Bold') ([System.Drawing.Color]::White)))
  $faixa.Controls.Add((New-Rotulo $Subtitulo 106 56 560 24 (New-Fonte 10.5) (New-Cor '#f6e3d9')))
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
  $form.ClientSize = New-Object System.Drawing.Size($script:LarguraJanela, $Altura)
  $favicon = Join-Path $script:Raiz 'public\icons\favicon-32.png'
  if (Test-Path $favicon) {
    $bmp = New-Object System.Drawing.Bitmap($favicon)
    $form.Icon = [System.Drawing.Icon]::FromHandle($bmp.GetHicon())
  }
  return $form
}

# --- Janela principal --------------------------------------------------------------

# Cria a janela e a página de andamento. $Etapas: lista de @{ Id; Nome }.
function Start-Tela([string]$Subtitulo, [object[]]$Etapas) {
  $nome = Get-NomeSistema
  $form = New-Janela "$nome - $Subtitulo" $script:AlturaJanela
  Add-Cabecalho $form $Subtitulo
  $areaAltura = $script:AlturaJanela - 96
  $t = @{
    Form = $form; Paginas = @{}; Etapas = @{}; Ordem = @(); Cancelado = $false; Ocupado = $false
    Escolha = $null; Log = (New-Object System.Text.StringBuilder); Subtitulo = $Subtitulo
  }
  foreach ($p in 'inicio', 'dados', 'progresso', 'confirmar', 'token', 'chaves', 'senha', 'remover', 'erro', 'fim') {
    $painel = New-Object System.Windows.Forms.Panel
    $painel.SetBounds(0, 96, $script:LarguraJanela, $areaAltura)
    $painel.BackColor = $script:CorFundo
    $painel.Visible = $false
    $form.Controls.Add($painel)
    $t.Paginas[$p] = $painel
  }

  # Página de andamento: lista de etapas, ação atual, instrução e detalhes.
  $pg = $t.Paginas['progresso']
  $alturaLista = 20 + $Etapas.Count * 34
  $lista = New-Cartao 24 20 ($script:LarguraJanela - 48) $alturaLista $script:CorCartao $script:CorBorda 12
  $y = 12; $n = 1
  foreach ($e in $Etapas) {
    $circulo = New-Circulo "$n" 18 $y 26 'espera'
    $rotulo = New-Rotulo $e.Nome 56 ($y + 2) 560 24 (New-Fonte 10.5) $script:CorAjuda
    $lista.Controls.AddRange(@($circulo, $rotulo))
    $t.Etapas[$e.Id] = @{ Circulo = $circulo; Rotulo = $rotulo }
    $t.Ordem += $e.Id
    $y += 34; $n++
  }
  $pg.Controls.Add($lista)
  $detalhes = New-Object System.Windows.Forms.TextBox
  $detalhes.Multiline = $true
  $detalhes.ReadOnly = $true
  $detalhes.ScrollBars = 'Vertical'
  $detalhes.WordWrap = $true
  $detalhes.Font = New-Fonte 9 'Regular' 'Consolas'
  $detalhes.BackColor = New-Cor '#1f1a17'
  $detalhes.ForeColor = New-Cor '#e8e2d9'
  $detalhes.SetBounds(24, 20, ($script:LarguraJanela - 48), $alturaLista)
  $detalhes.Visible = $false
  $pg.Controls.Add($detalhes)

  $yAgora = 20 + $alturaLista + 16
  $agora = New-Cartao 24 $yAgora ($script:LarguraJanela - 48) 150 $script:CorCartao $script:CorBorda 12
  $acao = New-Rotulo 'Preparando...' 20 14 620 24 (New-Fonte 11 'Bold') $script:CorTexto
  $barra = New-Object System.Windows.Forms.ProgressBar
  $barra.Style = 'Marquee'
  $barra.MarqueeAnimationSpeed = 30
  $barra.SetBounds(20, 44, 632, 8)
  $instrucao = New-Rotulo '' 20 62 632 80 (New-Fonte 10) $script:CorMarcaEscura
  $agora.Controls.AddRange(@($acao, $barra, $instrucao))
  $pg.Controls.Add($agora)
  # Só aparece enquanto o instalador espera uma autorização no navegador.
  $linkPagina = New-Link 'A página não abriu? Clique aqui' 400 ($yAgora + 162) 296 22 { param($s, $e) if ($s.Tag) { Start-Process $s.Tag } }
  $linkPagina.TextAlign = 'TopRight'
  $linkPagina.Visible = $false
  $pg.Controls.Add($linkPagina)
  $verDetalhes = New-Link 'Mostrar detalhes' 26 ($yAgora + 162) 300 22 {
    $d = $script:Tela.CaixaDetalhe
    $d.Visible = -not $d.Visible
    $script:Tela.ListaEtapas.Visible = -not $d.Visible
    $script:Tela.LinkDetalhes.Text = if ($d.Visible) { 'Mostrar etapas' } else { 'Mostrar detalhes' }
    if ($d.Visible) { $d.SelectionStart = $d.TextLength; $d.ScrollToCaret() }
  }
  $pg.Controls.Add($verDetalhes)
  $t.CaixaDetalhe = $detalhes; $t.ListaEtapas = $lista; $t.LinkDetalhes = $verDetalhes
  $t.RotuloAcao = $acao; $t.RotuloInstrucao = $instrucao; $t.Barra = $barra; $t.LinkPagina = $linkPagina

  # Funções chamadas pelo motor (comum.ps1).
  $t.Detalhe = {
    param($Texto)
    [void]$script:Tela.Log.AppendLine($Texto)
    $d = $script:Tela.CaixaDetalhe
    if ($d.TextLength -gt 400000) { $d.Text = $d.Text.Substring($d.TextLength - 200000) }
    $d.AppendText($Texto + "`r`n")
  }
  $t.Acao = { param($Texto) $script:Tela.RotuloAcao.Text = $Texto; $script:Tela.RotuloInstrucao.Text = '' }
  $t.Instrucao = { param($Texto) $script:Tela.RotuloInstrucao.Text = $Texto }
  $t.Pagina = { param($Url) $script:Tela.LinkPagina.Tag = $Url; $script:Tela.LinkPagina.Visible = [bool]$Url }
  $t.Etapa = {
    param($Id, $Estado)
    $item = $script:Tela.Etapas[$Id]
    if ($null -eq $item) { return }
    $item.Circulo.Tag.Estado = $Estado
    $item.Circulo.Invalidate()
    $item.Rotulo.ForeColor = if ($Estado -eq 'espera') { $script:CorAjuda } elseif ($Estado -eq 'erro') { $script:CorErro } else { $script:CorTexto }
    $item.Rotulo.Font = if ($Estado -eq 'andamento') { New-Fonte 10.5 'Bold' } else { New-Fonte 10.5 }
    if ($Estado -ne 'andamento') { $script:Tela.RotuloInstrucao.Text = '' }
  }
  $t.Confirmar = { param($Pergunta, $Detalhe, $Aviso) return (Show-Confirmacao $Pergunta $Detalhe $Aviso) }

  $form.Add_FormClosing({
      param($s, $e)
      if ($script:Tela.Ocupado -and -not $script:Tela.Cancelado) {
        $r = [System.Windows.Forms.MessageBox]::Show($s, 'Interromper agora? O que já foi feito fica salvo, e ao abrir o instalador de novo ele continua de onde parou.', 'Interromper', 'YesNo', 'Question')
        if ($r -eq 'Yes') { $script:Tela.Cancelado = $true }
        $e.Cancel = $true
      }
    })
  $script:Tela = $t
  $form.Show()
  $form.Activate()
  return $t
}

# Traz a janela de volta se ela foi minimizada ou ficou atrás de outra, como a do Docker Desktop,
# que abre por cima. O TopMost por um instante põe a janela na frente sem depender do foco, que o
# Windows só entrega ao programa que está em primeiro plano.
function Show-NaFrente {
  $form = $script:Tela.Form
  if (-not $form.Visible) { return }
  if ($form.WindowState -eq 'Minimized') { $form.WindowState = 'Normal' }
  $form.TopMost = $true
  [System.Windows.Forms.Application]::DoEvents()
  $form.TopMost = $false
  $form.Activate()
}

# Mostra uma página. A escolha anterior é apagada antes, para um clique rápido na página nova não se perder.
# As páginas que pedem algo à pessoa vêm para a frente, para ela não esperar uma janela escondida.
function Show-Pagina([string]$Nome) {
  $script:Tela.Escolha = $null
  foreach ($k in $script:Tela.Paginas.Keys) { $script:Tela.Paginas[$k].Visible = ($k -eq $Nome) }
  if ($Nome -ne 'progresso') { Show-NaFrente }
  [System.Windows.Forms.Application]::DoEvents()
}

# Espera um botão da página atual e consome a escolha. Devolve 'fechar' se a janela for fechada.
function Wait-Escolha {
  $ocupado = $script:Tela.Ocupado
  $script:Tela.Ocupado = $false
  try {
    while (-not $script:Tela.Escolha) {
      if (-not $script:Tela.Form.Visible) { return 'fechar' }
      [System.Windows.Forms.Application]::DoEvents()
      Start-Sleep -Milliseconds 30
    }
    $escolha = $script:Tela.Escolha
    $script:Tela.Escolha = $null
    return $escolha
  } finally { $script:Tela.Ocupado = $ocupado }
}

function Clear-Pagina([string]$Nome) {
  $p = $script:Tela.Paginas[$Nome]
  foreach ($c in @($p.Controls)) { $p.Controls.Remove($c); $c.Dispose() }
  return $p
}

# Botões no pé da página. $Botoes: lista de @{ Texto; Escolha; Principal; Largura }.
function Add-Botoes($Pagina, [object[]]$Botoes) {
  $x = $script:LarguraJanela - 24
  $y = $Pagina.Height - 60
  $criados = @{}
  for ($i = $Botoes.Count - 1; $i -ge 0; $i--) {
    $b = $Botoes[$i]
    $largura = if ($b.ContainsKey('Largura')) { $b.Largura } else { 140 }
    $x -= $largura
    $botao = New-Botao $b.Texto $x $y $largura -Principal:([bool]$b['Principal'])
    $botao.Tag.Escolha = $b.Escolha
    $botao.Add_Click({ param($s, $e) $script:Tela.Escolha = $s.Tag.Escolha })
    $Pagina.Controls.Add($botao)
    $criados[$b.Escolha] = $botao
    $x -= 12
  }
  return $criados
}

# Altura que um texto ocupa numa largura, com quebra de linha.
function Get-AlturaTexto([string]$Texto, $Fonte, [int]$Largura) {
  $tamanho = [System.Windows.Forms.TextRenderer]::MeasureText($Texto, $Fonte, (New-Object System.Drawing.Size($Largura, 0)), [System.Windows.Forms.TextFormatFlags]'WordBreak')
  return [int]$tamanho.Height + 2
}

# Lista com marcadores dentro de um cartão. Devolve a altura usada.
function Add-Itens($Cartao, [string[]]$Itens, [int]$Y, [int]$Largura, [switch]$Numerada) {
  $n = 1
  foreach ($item in $Itens) {
    $marca = if ($Numerada) { "$n." } else { '•' }
    $Cartao.Controls.Add((New-Rotulo $marca 22 $Y 24 22 (New-Fonte 10 'Bold') $script:CorMarca))
    $fonte = New-Fonte 10
    $altura = [Math]::Max(22, (Get-AlturaTexto $item $fonte ($Largura - 70)))
    $Cartao.Controls.Add((New-Rotulo $item 46 $Y ($Largura - 70) $altura $fonte $script:CorTexto))
    $Y += $altura + 8; $n++
  }
  return $Y
}

# Boas-vindas: o que ter em mãos e como funciona. Com -Confirmacao, exige marcar a caixa.
function Show-Inicio([string]$Titulo, [string]$Texto, [string[]]$Itens, [string]$Rodape, [string]$Botao = 'Começar', [string]$Confirmacao = '') {
  $pg = Clear-Pagina 'inicio'
  $pg.Controls.Add((New-Rotulo $Titulo 26 18 660 32 (New-Fonte 15 'Bold') $script:CorTexto))
  $pg.Controls.Add((New-Rotulo $Texto 26 56 660 44 (New-Fonte 10) $script:CorAjuda))
  $cartao = New-Cartao 24 108 ($script:LarguraJanela - 48) 10 $script:CorCartao $script:CorBorda 12
  $cartao.Controls.Add((New-Rotulo 'Tenha em mãos:' 20 16 600 24 (New-Fonte 11 'Bold') $script:CorTexto))
  $y = Add-Itens $cartao $Itens 48 ($script:LarguraJanela - 48)
  $cartao.Height = $y + 8
  $pg.Controls.Add($cartao)
  $yRodape = 108 + $cartao.Height + 14
  $alturaRodape = Get-AlturaTexto $Rodape (New-Fonte 10) 630
  $aviso = New-Cartao 24 $yRodape ($script:LarguraJanela - 48) ($alturaRodape + 24) $script:CorMarcaClara (New-Cor '#ecd3c8') 12
  $aviso.Controls.Add((New-Rotulo $Rodape 18 12 630 $alturaRodape (New-Fonte 10) $script:CorMarcaEscura))
  $pg.Controls.Add($aviso)
  $botoes = Add-Botoes $pg @(@{ Texto = 'Cancelar'; Escolha = 'fechar' }, @{ Texto = $Botao; Escolha = 'comecar'; Principal = $true })
  if ($Confirmacao) {
    $caixa = New-Object System.Windows.Forms.CheckBox
    $caixa.Text = $Confirmacao
    $caixa.Font = New-Fonte 10 'Bold'
    $caixa.ForeColor = $script:CorTexto
    $caixa.SetBounds(26, ($yRodape + $aviso.Height + 14), 660, 26)
    $botoes['comecar'].Enabled = $false
    $caixa.Tag = $botoes['comecar']
    $caixa.Add_CheckedChanged({ param($s, $e) $s.Tag.Enabled = $s.Checked })
    $pg.Controls.Add($caixa)
  }
  $script:Tela.Form.AcceptButton = $botoes['comecar']
  Show-Pagina 'inicio'
  return (Wait-Escolha)
}

# Campo com título, moldura arredondada, ajuda e aviso de erro. Devolve @{ Caixa; Moldura; Aviso }.
function Add-Campo($Pai, [int]$X, [int]$Y, [int]$L, [string]$Titulo, [string]$Ajuda, [string]$Valor = '', [switch]$Senha, [object[]]$Opcoes) {
  $Pai.Controls.Add((New-Rotulo $Titulo $X $Y $L 22 (New-Fonte 10 'Bold') $script:CorTexto))
  $moldura = New-Cartao $X ($Y + 24) $L 36 $script:CorCartao $script:CorBorda 8
  if ($Opcoes) {
    $caixa = New-Object System.Windows.Forms.ComboBox
    $caixa.DropDownStyle = 'DropDownList'
    $caixa.FlatStyle = 'Flat'
    $caixa.Font = New-Fonte 10.5
    $caixa.SetBounds(8, 5, ($L - 16), 26)
    foreach ($o in $Opcoes) { [void]$caixa.Items.Add($o) }
  } else {
    $caixa = New-Object System.Windows.Forms.TextBox
    $caixa.BorderStyle = 'None'
    $caixa.Font = New-Fonte 11 'Regular' 'Consolas'
    $caixa.SetBounds(12, 9, ($L - 24), 20)
    $caixa.Text = $Valor
    if ($Senha) { $caixa.UseSystemPasswordChar = $true }
  }
  $caixa.BackColor = $script:CorCartao
  $caixa.ForeColor = $script:CorTexto
  $caixa.Add_Enter({ param($s, $e) if ($s.Parent.Tag.Borda -ne $script:CorErro) { $s.Parent.Tag.Borda = $script:CorMarca }; $s.Parent.Invalidate() })
  $caixa.Add_Leave({ param($s, $e) if ($s.Parent.Tag.Borda -ne $script:CorErro) { $s.Parent.Tag.Borda = $script:CorBorda }; $s.Parent.Invalidate() })
  $moldura.Controls.Add($caixa)
  $Pai.Controls.Add($moldura)
  $Pai.Controls.Add((New-Rotulo $Ajuda $X ($Y + 64) $L 34 (New-Fonte 8.5) $script:CorAjuda))
  $aviso = New-Rotulo '' $X ($Y + 98) $L 18 (New-Fonte 8.5 'Bold') $script:CorErro
  $Pai.Controls.Add($aviso)
  return @{ Caixa = $caixa; Moldura = $moldura; Aviso = $aviso }
}

function Add-TituloGrupo($Pai, [int]$Y, [string]$Numero, [string]$Titulo, [string]$Texto) {
  $Pai.Controls.Add((New-Circulo $Numero 24 $Y 28 'numero'))
  $Pai.Controls[$Pai.Controls.Count - 1].Tag.Fundo = $script:CorFundo
  $Pai.Controls.Add((New-Rotulo $Titulo 62 ($Y + 2) 600 24 (New-Fonte 12 'Bold') $script:CorTexto))
  if ($Texto) { $Pai.Controls.Add((New-Rotulo $Texto 62 ($Y + 28) 620 20 (New-Fonte 9) $script:CorAjuda)) }
}

# Dados da instalação. $Projetos: projetos ativos da conta. Devolve um hashtable ou $null.
function Show-Dados([object[]]$Projetos, [hashtable]$Atual) {
  $pg = Clear-Pagina 'dados'
  $rolagem = New-Object System.Windows.Forms.Panel
  $rolagem.SetBounds(0, 0, $script:LarguraJanela, ($pg.Height - 76))
  $rolagem.AutoScroll = $true
  $rolagem.BackColor = $script:CorFundo
  $pg.Controls.Add($rolagem)
  $linhaFim = New-Object System.Windows.Forms.Panel
  $linhaFim.SetBounds(0, ($pg.Height - 77), $script:LarguraJanela, 1)
  $linhaFim.BackColor = $script:CorBorda
  $pg.Controls.Add($linhaFim)

  $L = $script:LarguraJanela - 48 - 20
  $meia = [int](($L - 20) / 2)
  $x2 = 24 + $meia + 20
  $rolagem.Controls.Add((New-Rotulo 'Preencha os dados abaixo. Eles são conferidos antes de qualquer mudança.' 24 14 ($L) 22 (New-Fonte 10) $script:CorAjuda))

  Add-TituloGrupo $rolagem 48 '1' 'Projeto' ''
  $opcoes = @($Projetos | ForEach-Object { "$($_.Nome)   ($($_.Ref))" })
  $cProjeto = Add-Campo $rolagem 24 88 $L 'Projeto do Supabase' 'O projeto que você criou para o sistema (Parte 2 do manual). Projetos pausados não aparecem na lista.' -Opcoes $opcoes
  $indice = -1
  for ($i = 0; $i -lt $Projetos.Count; $i++) { if ($Projetos[$i].Ref -eq $Atual.ref) { $indice = $i } }
  if ($indice -lt 0 -and $Projetos.Count -eq 1) { $indice = 0 }
  $cProjeto.Caixa.SelectedIndex = $indice
  $cSite = Add-Campo $rolagem 24 208 $L 'Nome do site' 'Você escolhe. Use letras minúsculas, números e hífen. Ele vira o endereço do sistema: campuspet-abc fica campuspet-abc.pages.dev.' $Atual.site

  Add-TituloGrupo $rolagem 340 '2' 'E-mail do sistema' 'O Gmail que envia os convites e as recuperações de senha (Parte 1.1 do manual).'
  $cGmail = Add-Campo $rolagem 24 400 $meia 'Gmail do sistema' 'O endereço completo, terminado em @gmail.com.' $Atual.gmail
  $cSenha = Add-Campo $rolagem $x2 400 $meia 'Senha de app (16 letras)' 'Não é a senha do Gmail. É a senha de app criada para o sistema (Parte 1.1).' -Senha
  $cRemetente = Add-Campo $rolagem 24 520 $L 'Nome que aparece nos e-mails' 'Quem recebe o convite vê este nome como remetente. Por exemplo, o nome da instituição.' $Atual.remetente

  Add-TituloGrupo $rolagem 652 '3' 'Primeiro gestor' 'Recebe um convite por e-mail e escolhe a própria senha.'
  $cNome = Add-Campo $rolagem 24 712 $meia 'Nome completo' 'Como vai aparecer no sistema.' $Atual.gestor_nome
  $cEmail = Add-Campo $rolagem $x2 712 $meia 'E-mail' 'Use um e-mail que a pessoa abre: o convite chega nele.' $Atual.gestor_email
  $rolagem.Controls.Add((New-Rotulo '' 24 840 10 10 (New-Fonte 8) $script:CorFundo))

  $regras = @(
    @{ Campo = $cProjeto; Teste = { param($c) $c.SelectedIndex -ge 0 }; Erro = 'Escolha o projeto na lista.' },
    @{ Campo = $cSite; Teste = { param($c) Test-NomeSite $c.Text.Trim() }; Erro = 'Use só letras minúsculas, números e hífen, sem espaços e sem hífen no começo ou no fim.' },
    @{ Campo = $cGmail; Teste = { param($c) Test-Gmail $c.Text.Trim() }; Erro = 'Digite um endereço do Gmail, terminado em @gmail.com.' },
    @{ Campo = $cSenha; Teste = { param($c) Test-SenhaApp $c.Text }; Erro = 'A senha de app tem 16 letras. Copie de novo.' },
    @{ Campo = $cRemetente; Teste = { param($c) Test-Nome $c.Text }; Erro = 'Digite um nome de 2 a 120 caracteres, sem aspas nem símbolos.' },
    @{ Campo = $cNome; Teste = { param($c) Test-Nome $c.Text }; Erro = 'Digite o nome, sem aspas nem símbolos.' },
    @{ Campo = $cEmail; Teste = { param($c) Test-Email $c.Text.Trim() }; Erro = 'Digite um e-mail válido.' }
  )
  $botoes = Add-Botoes $pg @(@{ Texto = 'Cancelar'; Escolha = 'fechar' }, @{ Texto = 'Continuar'; Escolha = 'ok'; Principal = $true })
  $script:Tela.Form.AcceptButton = $botoes['ok']
  Show-Pagina 'dados'
  if ($cProjeto.Caixa.SelectedIndex -lt 0) { [void]$cProjeto.Caixa.Focus() } else { [void]$cSite.Caixa.Focus() }
  while ($true) {
    $escolha = Wait-Escolha
    if ($escolha -ne 'ok') { return $null }
    $primeiro = $null
    foreach ($r in $regras) {
      $c = $r.Campo
      if (& $r.Teste $c.Caixa) { $c.Aviso.Text = ''; $c.Moldura.Tag.Borda = $script:CorBorda }
      else {
        $c.Aviso.Text = "⚠  $($r.Erro)"; $c.Moldura.Tag.Borda = $script:CorErro
        if ($null -eq $primeiro) { $primeiro = $c }
      }
      $c.Moldura.Invalidate()
    }
    if ($null -eq $primeiro) { break }
    $rolagem.ScrollControlIntoView($primeiro.Moldura)
    [void]$primeiro.Caixa.Focus()
  }
  $projeto = $Projetos[$cProjeto.Caixa.SelectedIndex]
  return @{
    ref = $projeto.Ref; projeto = $projeto.Nome; site = $cSite.Caixa.Text.Trim(); gmail = $cGmail.Caixa.Text.Trim()
    senha_app = (Format-SenhaApp $cSenha.Caixa.Text); remetente = $cRemetente.Caixa.Text.Trim()
    gestor_nome = $cNome.Caixa.Text.Trim(); gestor_email = $cEmail.Caixa.Text.Trim().ToLowerInvariant()
  }
}

# Confirmação única antes de mudar o projeto. Volta para a página de andamento.
function Show-Confirmacao([string]$Pergunta, [string]$Detalhe, [string]$TextoAviso) {
  $pg = Clear-Pagina 'confirmar'
  $pg.Controls.Add((New-Rotulo $Pergunta 26 18 660 32 (New-Fonte 15 'Bold') $script:CorTexto))
  $alturaDetalhe = [Math]::Min(300, (Get-AlturaTexto $Detalhe (New-Fonte 10.5) 630))
  $cartao = New-Cartao 24 64 ($script:LarguraJanela - 48) ($alturaDetalhe + 36) $script:CorCartao $script:CorBorda 12
  $cartao.Controls.Add((New-Rotulo $Detalhe 20 18 630 $alturaDetalhe (New-Fonte 10.5) $script:CorTexto))
  $pg.Controls.Add($cartao)
  $aviso = New-Cartao 24 (64 + $cartao.Height + 16) ($script:LarguraJanela - 48) 70 $script:CorAviso $script:CorAvisoBorda 12
  $aviso.Controls.Add((New-Rotulo $TextoAviso 18 12 630 48 (New-Fonte 10 'Bold') (New-Cor '#6b4e00')))
  $pg.Controls.Add($aviso)
  $botoes = Add-Botoes $pg @(@{ Texto = 'Cancelar'; Escolha = 'nao' }, @{ Texto = 'Confirmar e continuar'; Escolha = 'sim'; Principal = $true; Largura = 200 })
  $script:Tela.Form.AcceptButton = $null
  Show-Pagina 'confirmar'
  $escolha = Wait-Escolha
  if ($script:Tela.Form.Visible) { Show-Pagina 'progresso' }
  return ($escolha -eq 'sim')
}

# Entrada no Supabase por token de acesso, colado na janela. Devolve o token, ou $null se a pessoa
# cancelar. $Erro: motivo da recusa anterior. O token não é mostrado nem gravado, e sai da área de
# transferência depois de lido.
function Show-Token([string]$Erro = '') {
  $pg = Clear-Pagina 'token'
  $pg.Controls.Add((New-Rotulo 'Entrar no Supabase' 26 18 660 32 (New-Fonte 15 'Bold') $script:CorTexto))
  $pg.Controls.Add((New-Rotulo 'O instalador precisa de um token de acesso da sua conta no Supabase, uma espécie de senha temporária. Faça assim:' 26 54 660 40 (New-Fonte 10) $script:CorAjuda))
  $cartao = New-Cartao 24 100 ($script:LarguraJanela - 48) 10 $script:CorCartao $script:CorBorda 12
  $y = Add-Itens $cartao @(
    'Clique em Abrir a página de tokens, logo abaixo, e depois em Generate new token.',
    'Em Name, escreva CampusPet instalação. Em Expires in, escolha 24 hours.',
    'Em Resource access, deixe Project e escolha a organização e o projeto do CampusPet.',
    'Em Permissions, escolha Full access. Clique em Review access e depois em Create token.',
    'Copie o token, que começa com sbp_ e só aparece uma vez. Cole abaixo e clique em Continuar.'
  ) 16 ($script:LarguraJanela - 48) -Numerada
  $abrir = New-Link 'Abrir a página de tokens' 46 ($y + 2) 300 22 { param($s, $e) Start-Process 'https://supabase.com/dashboard/account/tokens' }
  $cartao.Controls.Add($abrir)
  # Caminho pelos menus, para quando o link não abrir ou mudar.
  $caminho = 'Se o link não abrir: entre em supabase.com, clique na sua foto, no canto superior direito, depois em Account e, no menu da esquerda, em Access Tokens.'
  $fonteCaminho = New-Fonte 9
  $larguraCaminho = $script:LarguraJanela - 48 - 62
  $alturaCaminho = Get-AlturaTexto $caminho $fonteCaminho ($larguraCaminho - 12)
  $cartao.Controls.Add((New-Rotulo $caminho 46 ($y + 28) $larguraCaminho $alturaCaminho $fonteCaminho $script:CorAjuda))
  $cartao.Height = $y + 28 + $alturaCaminho + 12
  $pg.Controls.Add($cartao)
  $yCampo = 100 + $cartao.Height + 16
  $campo = Add-Campo $pg 24 $yCampo ($script:LarguraJanela - 48) 'Token de acesso' 'Ele fica só na memória enquanto o instalador trabalha e expira em 24 horas. No fim, o instalador lembra você de apagá-lo.' '' -Senha
  if ($Erro) { $campo.Aviso.Text = "⚠  $Erro"; $campo.Moldura.Tag.Borda = $script:CorErro; $campo.Moldura.Invalidate() }
  $botoes = Add-Botoes $pg @(@{ Texto = 'Cancelar'; Escolha = 'cancelar' }, @{ Texto = 'Continuar'; Escolha = 'continuar'; Principal = $true })
  $script:Tela.Form.AcceptButton = $botoes['continuar']
  Show-Pagina 'token'
  [void]$campo.Caixa.Focus()
  try {
    while ($true) {
      $escolha = Wait-Escolha
      if ($escolha -ne 'continuar') { return $null }
      $token = ($campo.Caixa.Text -replace '\s', '')
      if ($token -cmatch '^sbp_[A-Za-z0-9_]{20,200}\z') {
        try { if ([System.Windows.Forms.Clipboard]::GetText().Trim() -ceq $token) { [System.Windows.Forms.Clipboard]::Clear() } } catch { }
        $campo.Caixa.Text = ''
        return $token
      }
      $campo.Aviso.Text = '⚠  O token começa com sbp_. Copie de novo na página de tokens, sem espaços.'
      $campo.Moldura.Tag.Borda = $script:CorErro; $campo.Moldura.Invalidate()
    }
  } finally {
    $script:Tela.Form.AcceptButton = $null
    if ($script:Tela.Form.Visible) { Show-Pagina 'progresso' }
  }
}

# Chaves S3 do backup, criadas pela pessoa no painel. Devolve @{ Id; Segredo } ou $null se cancelar.
function Show-ChavesS3([string]$Ref, [string]$Erro = '') {
  $pg = Clear-Pagina 'chaves'
  $pg.Controls.Add((New-Rotulo 'Chave para copiar as fotos' 26 18 660 32 (New-Fonte 15 'Bold') $script:CorTexto))
  $pg.Controls.Add((New-Rotulo 'Para copiar as fotos e os comprovantes, o backup precisa de uma chave S3 do projeto. O Supabase não deixa criá-la por comando. Faça assim:' 26 54 660 40 (New-Fonte 10) $script:CorAjuda))
  $cartao = New-Cartao 24 100 ($script:LarguraJanela - 48) 10 $script:CorCartao $script:CorBorda 12
  $y = Add-Itens $cartao @(
    'Clique em Abrir a página S3, logo abaixo. Confira se S3 protocol connection está ligado (verde). Se não estiver, ligue e clique em Save.',
    'Em Access keys, clique em New access key. Em Name, escreva backup e a data de hoje e clique em Create.',
    'Copie o Access key ID e o Secret access key para os campos abaixo e clique em Continuar.'
  ) 16 ($script:LarguraJanela - 48) -Numerada
  $abrir = New-Link 'Abrir a página S3' 46 ($y + 2) 300 22 { param($s, $e) Start-Process $s.Tag }
  $abrir.Tag = "https://supabase.com/dashboard/project/$Ref/storage/s3"
  $cartao.Controls.Add($abrir)
  $caminho = 'Se o link não abrir: no painel do projeto, clique em Storage, no menu de ícones, e depois em S3, em Configuration.'
  $fonteCaminho = New-Fonte 9
  $larguraCaminho = $script:LarguraJanela - 48 - 62
  $alturaCaminho = Get-AlturaTexto $caminho $fonteCaminho ($larguraCaminho - 12)
  $cartao.Controls.Add((New-Rotulo $caminho 46 ($y + 28) $larguraCaminho $alturaCaminho $fonteCaminho $script:CorAjuda))
  $cartao.Height = $y + 28 + $alturaCaminho + 12
  $pg.Controls.Add($cartao)
  $yCampo = 100 + $cartao.Height + 16
  $metade = [int](($script:LarguraJanela - 48 - 16) / 2)
  $id = Add-Campo $pg 24 $yCampo $metade 'Access key ID' 'São segredos: ficam só na memória enquanto o backup trabalha.' '' -Senha
  $segredo = Add-Campo $pg (24 + $metade + 16) $yCampo $metade 'Secret access key' 'No fim, a janela lembra você de apagar a chave.' '' -Senha
  if ($Erro) { $id.Aviso.Text = "⚠  $Erro"; foreach ($c in $id, $segredo) { $c.Moldura.Tag.Borda = $script:CorErro; $c.Moldura.Invalidate() } }
  $botoes = Add-Botoes $pg @(@{ Texto = 'Cancelar'; Escolha = 'cancelar' }, @{ Texto = 'Continuar'; Escolha = 'continuar'; Principal = $true })
  $script:Tela.Form.AcceptButton = $botoes['continuar']
  Show-Pagina 'chaves'
  [void]$id.Caixa.Focus()
  try {
    while ($true) {
      $escolha = Wait-Escolha
      if ($escolha -ne 'continuar') { return $null }
      $v1 = ($id.Caixa.Text -replace '\s', ''); $v2 = ($segredo.Caixa.Text -replace '\s', '')
      if ((Test-ChaveS3 $v1) -and (Test-ChaveS3 $v2) -and $v1 -cne $v2) {
        try { if ([System.Windows.Forms.Clipboard]::GetText().Trim() -in @($v1, $v2)) { [System.Windows.Forms.Clipboard]::Clear() } } catch { }
        $id.Caixa.Text = ''; $segredo.Caixa.Text = ''
        return @{ Id = $v1; Segredo = $v2 }
      }
      $id.Aviso.Text = '⚠  Cole cada chave no seu campo.'
      foreach ($c in $id, $segredo) { $c.Moldura.Tag.Borda = $script:CorErro; $c.Moldura.Invalidate() }
    }
  } finally {
    $script:Tela.Form.AcceptButton = $null
    if ($script:Tela.Form.Visible) { Show-Pagina 'progresso' }
  }
}

# Senha do pacote, digitada duas vezes. Devolve a senha ou $null se cancelar.
function Show-SenhaPacote {
  $pg = Clear-Pagina 'senha'
  $pg.Controls.Add((New-Rotulo 'Senha do pacote' 26 18 660 32 (New-Fonte 15 'Bold') $script:CorTexto))
  $pg.Controls.Add((New-Rotulo 'O banco e as fotos já foram copiados. Agora eles vão para um pacote trancado com senha. Escolha a senha:' 26 54 660 40 (New-Fonte 10) $script:CorAjuda))
  $cartao = New-Cartao 24 100 ($script:LarguraJanela - 48) 10 $script:CorAviso $script:CorAvisoBorda 12
  $y = Add-Itens $cartao @(
    'Use no mínimo 12 caracteres. Uma frase com quatro palavras é fácil de lembrar e difícil de adivinhar.',
    'Guarde a senha no gerenciador de senhas antes de continuar. Sem ela, o pacote não abre, e ninguém consegue recuperá-la.',
    'Use uma senha só para os backups, diferente das senhas das contas.'
  ) 16 ($script:LarguraJanela - 48)
  $cartao.Height = $y + 4
  $pg.Controls.Add($cartao)
  $yCampo = 100 + $cartao.Height + 16
  $metade = [int](($script:LarguraJanela - 48 - 16) / 2)
  $s1 = Add-Campo $pg 24 $yCampo $metade 'Senha do pacote' 'Não use aspas (").' '' -Senha
  $s2 = Add-Campo $pg (24 + $metade + 16) $yCampo $metade 'Repita a senha' 'Para conferir que não houve erro de digitação.' '' -Senha
  $botoes = Add-Botoes $pg @(@{ Texto = 'Cancelar'; Escolha = 'cancelar' }, @{ Texto = 'Fechar o pacote'; Escolha = 'continuar'; Principal = $true; Largura = 170 })
  $script:Tela.Form.AcceptButton = $botoes['continuar']
  Show-Pagina 'senha'
  [void]$s1.Caixa.Focus()
  try {
    while ($true) {
      $escolha = Wait-Escolha
      if ($escolha -ne 'continuar') { return $null }
      $a = $s1.Caixa.Text; $b = $s2.Caixa.Text
      $erro = ''
      if (-not (Test-SenhaPacote $a)) { $erro = 'A senha precisa de no mínimo 12 caracteres, sem aspas e sem espaços no começo ou no fim.' }
      elseif ($a -cne $b) { $erro = 'As duas senhas não são iguais. Digite de novo.' }
      if (-not $erro) { $s1.Caixa.Text = ''; $s2.Caixa.Text = ''; return $a }
      $s1.Aviso.Text = "⚠  $erro"; $s2.Caixa.Text = ''
      foreach ($c in $s1, $s2) { $c.Moldura.Tag.Borda = $script:CorErro; $c.Moldura.Invalidate() }
    }
  } finally {
    $script:Tela.Form.AcceptButton = $null
    if ($script:Tela.Form.Visible) { Show-Pagina 'progresso' }
  }
}

# Desinstalar: escolha do que remover. $Itens: lista de @{ Id; Nome; Nota; Marcado }.
# Devolve os Ids escolhidos, ou $null se a pessoa cancelar.
function Show-Remover([object[]]$Itens) {
  $pg = Clear-Pagina 'remover'
  $pg.Controls.Add((New-Rotulo 'Escolha o que remover' 26 14 660 32 (New-Fonte 15 'Bold') $script:CorTexto))
  $pg.Controls.Add((New-Rotulo 'Vem marcado só o que o instalador do sistema colocou neste computador. Desmarque o que você usa para outra coisa.' 26 48 660 40 (New-Fonte 10) $script:CorAjuda))
  $cartao = New-Cartao 24 92 ($script:LarguraJanela - 48) 10 $script:CorCartao $script:CorBorda 12
  $y = 12; $caixas = @()
  foreach ($i in $Itens) {
    $caixa = New-Object System.Windows.Forms.CheckBox
    $caixa.Text = $i.Nome
    $caixa.Font = New-Fonte 10.5 'Bold'
    $caixa.ForeColor = $script:CorTexto
    $caixa.BackColor = $script:CorCartao
    $caixa.UseMnemonic = $false
    $caixa.Checked = [bool]$i.Marcado
    $caixa.Tag = $i.Id
    $caixa.SetBounds(20, $y, 620, 24)
    $cartao.Controls.Add($caixa); $caixas += $caixa
    $altura = Get-AlturaTexto $i.Nota (New-Fonte 9) 596
    $cartao.Controls.Add((New-Rotulo $i.Nota 40 ($y + 25) 600 $altura (New-Fonte 9) $script:CorAjuda))
    $y += 25 + $altura + 9
  }
  $cartao.Height = $y + 4
  $pg.Controls.Add($cartao)
  [void](Add-Botoes $pg @(@{ Texto = 'Cancelar'; Escolha = 'fechar' }, @{ Texto = 'Continuar'; Escolha = 'continuar'; Principal = $true }))
  $script:Tela.Form.AcceptButton = $null
  Show-Pagina 'remover'
  if ((Wait-Escolha) -ne 'continuar') { return $null }
  return , @($caixas | Where-Object { $_.Checked } | ForEach-Object { [string]$_.Tag })
}

# Erro ou pedido para reiniciar. Devolve 'tentar' ou 'fechar'.
function Show-Erro([string]$Mensagem, [switch]$Reiniciar, [string]$Dica = '') {
  $pg = Clear-Pagina 'erro'
  if ($Reiniciar) {
    $titulo = 'Reinicie o computador'; $cor = $script:CorMarca; $fundo = $script:CorMarcaClara
    $textoDica = 'Depois de reiniciar, dê dois cliques de novo no mesmo arquivo .cmd.'
  } else {
    $artigo = if ($script:Tela.Subtitulo -eq 'Backup') { 'O' } else { 'A' }
    $titulo = "$artigo $($script:Tela.Subtitulo.ToLowerInvariant()) parou"; $cor = $script:CorErro; $fundo = $script:CorErroClaro
    $textoDica = 'O que já foi feito fica salvo. Ao tentar de novo, cada etapa é conferida e o trabalho continua de onde parou. Se o erro se repetir, clique em Copiar detalhes e envie para quem ajuda você.'
  }
  if ($Dica) { $textoDica = $Dica }
  $pg.Controls.Add((New-Rotulo $titulo 26 18 660 32 (New-Fonte 15 'Bold') $cor))
  # Caminhos longos não têm espaço onde quebrar a linha: um espaço de largura zero depois de cada \
  # deixa o caminho continuar na linha de baixo. Só na tela; o registro guarda o caminho exato.
  $mostrada = $Mensagem.Replace('\', '\' + [char]0x200B)
  $alturaMensagem = [Math]::Min(300, (Get-AlturaTexto $mostrada (New-Fonte 10.5) 630))
  $cartao = New-Cartao 24 64 ($script:LarguraJanela - 48) ($alturaMensagem + 36) $fundo $cor 12
  $cartao.Controls.Add((New-Rotulo $mostrada 20 18 630 $alturaMensagem (New-Fonte 10.5) $script:CorTexto))
  $pg.Controls.Add($cartao)
  $pg.Controls.Add((New-Rotulo $textoDica 26 (64 + $cartao.Height + 16) 660 70 (New-Fonte 10) $script:CorAjuda))
  if ($Reiniciar) { $lista = @(@{ Texto = 'Fechar'; Escolha = 'fechar'; Principal = $true }) }
  else {
    $lista = @(@{ Texto = 'Copiar detalhes'; Escolha = 'copiar'; Largura = 160 }, @{ Texto = 'Fechar'; Escolha = 'fechar' }, @{ Texto = 'Tentar de novo'; Escolha = 'tentar'; Principal = $true; Largura = 160 })
  }
  [void](Add-Botoes $pg $lista)
  Show-Pagina 'erro'
  while ($true) {
    $escolha = Wait-Escolha
    if ($escolha -ne 'copiar') { return $escolha }
    $texto = $script:Tela.Log.ToString()
    if ($texto) { [System.Windows.Forms.Clipboard]::SetText($texto) }
    [void][System.Windows.Forms.MessageBox]::Show($script:Tela.Form, 'Os detalhes foram copiados. Cole numa mensagem para quem ajuda você.', 'Copiado')
  }
}

# Fim: dados para guardar (com botão de copiar) e próximos passos.
function Show-Fim([string]$Titulo, [object[]]$Dados, [string[]]$Passos, [string]$Arquivo, [string]$Endereco, [string]$TextoBotao = 'Abrir o sistema', [string]$TituloDados = 'Guarde estes dados') {
  $pg = Clear-Pagina 'fim'
  $pg.Controls.Add((New-Rotulo "✓  $Titulo" 26 14 660 32 (New-Fonte 15 'Bold') $script:CorOk))
  $cartao = New-Cartao 24 56 ($script:LarguraJanela - 48) 10 $script:CorCartao $script:CorBorda 12
  $cartao.Controls.Add((New-Rotulo $TituloDados 20 14 600 24 (New-Fonte 11 'Bold') $script:CorTexto))
  $y = 46
  foreach ($d in $Dados) {
    $cartao.Controls.Add((New-Rotulo $d.Rotulo 20 $y 190 22 (New-Fonte 9.5 'Bold') $script:CorAjuda))
    if ($d.ContainsKey('Link') -and $d.Link) {
      $cartao.Controls.Add((New-Link $d.Valor 210 $y 340 22 { param($s, $e) Start-Process $s.Text }))
    } else {
      $cartao.Controls.Add((New-Rotulo $d.Valor 210 $y 340 22 (New-Fonte 10) $script:CorTexto))
    }
    $copiar = New-Link 'Copiar' 590 $y 60 22 { param($s, $e) [System.Windows.Forms.Clipboard]::SetText($s.Tag); $s.Text = 'Copiado' }
    $copiar.Tag = $d.Valor
    $cartao.Controls.Add($copiar)
    $y += 30
  }
  if ($Arquivo -and (Test-Path $Arquivo)) {
    $cartao.Controls.Add((New-Rotulo 'Estes dados e os próximos passos também estão no arquivo DADOS-DA-INSTALACAO.txt, na pasta do sistema. Ele não tem senhas.' 20 ($y + 4) 630 40 (New-Fonte 9.5) $script:CorAjuda))
    $abrir = New-Link 'Abrir o arquivo' 20 ($y + 46) 200 22 { param($s, $e) Start-Process 'notepad.exe' -ArgumentList ('"' + $s.Tag + '"') }
    $abrir.Tag = $Arquivo
    $cartao.Controls.Add($abrir)
    $y += 74
  }
  $cartao.Height = $y + 4
  $pg.Controls.Add($cartao)
  $yPassos = 56 + $cartao.Height + 14
  $passosCartao = New-Cartao 24 $yPassos ($script:LarguraJanela - 48) 10 $script:CorOkClaro (New-Cor '#bfe0cb') 12
  $passosCartao.Controls.Add((New-Rotulo 'Próximos passos' 20 12 600 24 (New-Fonte 11 'Bold') $script:CorTexto))
  $yp = Add-Itens $passosCartao $Passos 42 ($script:LarguraJanela - 48) -Numerada
  $passosCartao.Height = $yp + 6
  $pg.Controls.Add($passosCartao)
  $lista = @(@{ Texto = 'Fechar'; Escolha = 'fechar' })
  if ($Endereco) { $lista += @{ Texto = $TextoBotao; Escolha = 'abrir'; Principal = $true; Largura = 170 } }
  [void](Add-Botoes $pg $lista)
  Show-Pagina 'fim'
  while ($true) {
    $escolha = Wait-Escolha
    if ($escolha -eq 'abrir') { Start-Process $Endereco; continue }
    return
  }
}

function Reset-Etapas {
  foreach ($id in $script:Tela.Ordem) { & $script:Tela.Etapa $id 'espera' }
  $script:Tela.Cancelado = $false
  $script:Tela.RotuloAcao.Text = 'Preparando...'
}
