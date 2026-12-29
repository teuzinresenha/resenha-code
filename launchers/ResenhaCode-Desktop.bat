@echo off
setlocal
set "RESENHA_INSTALL_ROOT=%~dp0.."
for %%I in ("%RESENHA_INSTALL_ROOT%") do set "RESENHA_INSTALL_ROOT=%%~fI"
start "" "%RESENHA_INSTALL_ROOT%\electron\ResenhaCode.exe"
