@echo off
rem O conhost faz o Windows 11 respeitar a janela escondida (no Terminal, ela aparecia).
rem Atualizador do sistema: de dois cliques neste arquivo. Ver docs/19-manual-instalacao.md.
start "" conhost.exe powershell.exe -NoProfile -STA -ExecutionPolicy Bypass -WindowStyle Hidden -File "%~dp0scripts\instalacao\atualizar.ps1"
