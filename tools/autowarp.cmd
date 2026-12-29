@echo off
setlocal
chcp 65001 >nul
set "AW_NODE=%~dp0..\runtime\node.exe"
if not exist "%AW_NODE%" set "AW_NODE=%LOCALAPPDATA%\Programs\ResenhaCode\runtime\node.exe"
if not exist "%AW_NODE%" for %%N in (node.exe) do if not "%%~$PATH:N"=="" set "AW_NODE=%%~$PATH:N"
if not exist "%AW_NODE%" (
  echo autowarp: nenhum node.exe encontrado ^(nem no runtime do Resenha Code nem no PATH^).
  exit /b 1
)
"%AW_NODE%" "%~dp0autowarp.mjs" %*
exit /b %ERRORLEVEL%
