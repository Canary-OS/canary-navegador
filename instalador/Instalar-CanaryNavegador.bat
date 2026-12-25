@echo off
chcp 65001 >nul
title Instalar Canary Navegador 1.6.0
rem 1.5.9 (foto de Sergio: Windows/antivirus bloqueaban la
rem carpeta vieja tras 10 intentos). Ahora se instala en carpeta
rem NUEVA versionada al lado (CanaryNavegador-1.6.0), sin renombrar
rem ni borrar la vieja en uso; los accesos apuntan a la nueva y la
rem vieja se limpia despues solo si se puede.
set "AUTO="
if /i "%~1"=="/AUTO" set "AUTO=1"
if exist "%~dp0Instalar-CanaryNavegador.ps1" goto grafico
echo.
echo  Canary Navegador 1.6.0 - instalador
echo  Falta Instalar-CanaryNavegador.ps1 junto a este archivo.
echo  Descomprime el ZIP entero y reintenta.
if not defined AUTO pause
exit /b 1
:grafico
if defined AUTO (
  powershell -NoProfile -STA -ExecutionPolicy Bypass -File "%~dp0Instalar-CanaryNavegador.ps1" -Auto
) else (
  powershell -NoProfile -STA -ExecutionPolicy Bypass -File "%~dp0Instalar-CanaryNavegador.ps1"
)
set "CODIGO=%ERRORLEVEL%"
if not "%CODIGO%"=="0" (
  echo.
  echo  La instalacion no termino bien (codigo %CODIGO%).
  echo  Registro: %LOCALAPPDATA%\Temp\canary-instalador.log
  if not defined AUTO pause
)
exit /b %CODIGO%
