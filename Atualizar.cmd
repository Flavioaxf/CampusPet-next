@echo off
rem Atualizador do sistema: de dois cliques neste arquivo. Ver docs/19-manual-instalacao.md.
start "" powershell.exe -NoProfile -STA -ExecutionPolicy Bypass -WindowStyle Hidden -File "%~dp0scripts\instalacao\atualizar.ps1"
