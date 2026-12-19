@echo off
rem Desinstalar: escolha o que tirar deste computador. Ver docs/19-manual-instalacao.md, Parte 7.
rem O conhost faz o Windows 11 respeitar a janela escondida (no Terminal, ela aparecia).
start "" conhost.exe powershell.exe -NoProfile -STA -ExecutionPolicy Bypass -WindowStyle Hidden -File "%~dp0scripts\instalacao\desinstalar.ps1"
