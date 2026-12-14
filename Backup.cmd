@echo off
rem Backup do sistema: de dois cliques neste arquivo. Ver docs/20-manual-backup.md.
rem O conhost faz o Windows 11 respeitar a janela escondida (no Terminal, ela aparecia).
start "" conhost.exe powershell.exe -NoProfile -STA -ExecutionPolicy Bypass -WindowStyle Hidden -File "%~dp0scripts\instalacao\backup.ps1"
